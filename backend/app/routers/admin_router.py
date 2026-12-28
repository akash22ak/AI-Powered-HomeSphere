from datetime import datetime
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import matching, models, schemas, auth
from ..database import get_db
from ..notify import notify, title
from .agent_router import OPEN_LEAD, OPEN_LISTING, assign_unassigned_listings, rejected_leads

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/agents", response_model=List[schemas.UserOut])
def list_agents(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return (
        db.query(models.User)
        .filter(models.User.role == models.UserRole.agent, models.User.is_active)
        .order_by(models.User.user_id)
        .all()
    )


@router.post("/agents", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def add_agent(
    payload: schemas.UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    if payload.role != models.UserRole.agent:
        raise HTTPException(status_code=400, detail="role must be 'agent' for this endpoint")
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    agent = models.User(
        role=models.UserRole.agent,
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        password_hash=auth.hash_password(payload.password),
    )
    db.add(agent)
    assign_unassigned_listings(db)  # picks up listings posted while there was no agent
    db.commit()
    db.refresh(agent)
    return agent


@router.delete("/agents/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_agent(
    agent_id: int,
    reassign_to_agent_id: int,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """
    Deactivates an agent (they can no longer log in) and moves their properties
    and open leads to another agent. The user row is kept because closed deals
    still refer to it.
    """
    agent = db.query(models.User).filter(
        models.User.user_id == agent_id, models.User.role == models.UserRole.agent, models.User.is_active
    ).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    if reassign_to_agent_id == agent_id:
        raise HTTPException(status_code=400, detail="Choose a different agent to reassign to")

    replacement = db.query(models.User).filter(
        models.User.user_id == reassign_to_agent_id,
        models.User.role == models.UserRole.agent,
        models.User.is_active,
    ).first()
    if not replacement:
        raise HTTPException(status_code=400, detail="reassign_to_agent_id must be an active agent")

    db.query(models.AgentAssignment).filter(models.AgentAssignment.agent_id == agent_id).update(
        {models.AgentAssignment.agent_id: reassign_to_agent_id}
    )
    db.query(models.Interest).filter(
        models.Interest.agent_id == agent_id, models.Interest.status.in_(OPEN_LEAD)
    ).update({models.Interest.agent_id: reassign_to_agent_id})

    agent.is_active = False
    notify(db, tasks, [reassign_to_agent_id], f"You now look after the listings and buyers of {agent.name}.", "/dashboard/agent")
    db.commit()
    return None


def _listings(db: Session):
    return db.query(models.Property).options(
        joinedload(models.Property.sale_detail),
        joinedload(models.Property.rental_detail),
        joinedload(models.Property.owner),
        selectinload(models.Property.agent_assignments).joinedload(models.AgentAssignment.agent),
    )


@router.get("/listings/latest", response_model=List[schemas.AdminListingOut])
def latest_listings(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """The newest 20, whatever became of them."""
    return _listings(db).order_by(models.Property.created_at.desc(), models.Property.property_id.desc()).limit(20).all()


@router.get("/listings/taken-down", response_model=List[schemas.AdminListingOut])
def taken_down_listings(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """By their sellers or by an admin, latest first."""
    return (
        _listings(db)
        .filter(
            models.Property.review_status.in_((models.ReviewStatus.withdrawn, models.ReviewStatus.taken_down)),
            models.Property.status.in_(OPEN_LISTING),
        )
        .order_by(models.Property.taken_down_at.desc())
        .all()
    )


@router.get("/listings", response_model=List[schemas.AdminListingOut])
def listings_to_review(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """Listings waiting for approval, oldest first."""
    return (
        _listings(db)
        .filter(models.Property.review_status == models.ReviewStatus.pending)
        .order_by(models.Property.updated_at)
        .all()
    )


@router.post("/listings/{property_id}/review", response_model=schemas.AdminListingOut)
def review_listing(
    property_id: int,
    payload: schemas.ReviewDecision,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    prop = db.get(models.Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.review_status != models.ReviewStatus.pending:
        raise HTTPException(status_code=400, detail=f"This listing is already {prop.review_status.value}")

    if payload.approve:
        prop.review_status = models.ReviewStatus.live
        prop.review_note = None
        prop.confirmed_at, prop.reminded_at = datetime.utcnow(), None
        assign_unassigned_listings(db)  # a listing posted while there was no agent
        db.flush()
        db.refresh(prop, ["agent_assignments"])
        notify(db, tasks, [prop.owner_id], f"Your {title(prop)} is approved and live.", f"/property/{property_id}")
        notify(db, tasks, [a.agent_id for a in prop.agent_assignments], f"The {title(prop)} you look after is approved and live.",
               "/dashboard/agent")
    else:
        prop.review_status = models.ReviewStatus.rejected
        prop.review_note = payload.note.strip()
        notify(db, tasks, [prop.owner_id], f"Your {title(prop)} needs a change before it can go live: {prop.review_note}",
               "/dashboard/seller")
    db.commit()
    db.refresh(prop)
    if payload.approve:
        tasks.add_task(matching.refresh_quietly, property_id)
    return prop


@router.get("/reports", response_model=List[schemas.ReportOut])
def reports(
    closed: bool = False,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """The open ones, oldest first; or the history, latest decision first."""
    R = models.ListingReport
    query = db.query(R).options(joinedload(R.property), joinedload(R.user))
    if closed:
        return query.filter(R.resolved_at.is_not(None)).order_by(R.resolved_at.desc(), R.report_id.desc()).all()
    return query.filter(R.resolved_at.is_(None)).order_by(R.created_at).all()


@router.post("/reports/{report_id}/resolve", status_code=status.HTTP_204_NO_CONTENT)
def resolve_report(
    report_id: int,
    payload: schemas.ReportDecision,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """
    Closes a report and tells whoever sent it. Taking the listing down also closes every other report on it,
    and tells the seller, the agent and the buyers still waiting on it.
    """
    R = models.ListingReport
    report = db.query(R).filter(R.report_id == report_id, R.resolved_at.is_(None)).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    prop = report.property
    closing = [report]
    if payload.take_down:
        if prop.status not in OPEN_LISTING:
            raise HTTPException(status_code=400, detail=f"This property is already {prop.status.value}")
        closing = db.query(R).options(joinedload(R.user)).filter(R.property_id == prop.property_id, R.resolved_at.is_(None)).all()
    now = datetime.utcnow()
    for r in closing:
        r.resolved_at, r.taken_down, r.reply = now, payload.take_down, payload.reply

    outcome = "We took it down" if payload.take_down else "We checked it and it stays on the site"
    for r in closing:
        notify(db, tasks, [r.user_id], f"You reported the {title(prop)}. {outcome}: {payload.reply}", f"/dashboard/{r.user.role.value}")
    if payload.take_down:
        prop.review_status = models.ReviewStatus.taken_down
        prop.review_note = payload.reply
        prop.taken_down_at = now
        news = f"{title(prop)} was taken down after a report: {payload.reply}"
        notify(db, tasks, [prop.owner_id], f"Your {news}", "/dashboard/seller")
        notify(db, tasks, [a.agent_id for a in prop.agent_assignments], f"The {news}", "/dashboard/agent")
        reporters = {r.user_id for r in closing}
        waiting = {lead.buyer_id for lead in prop.interests if lead.status in OPEN_LEAD}
        notify(db, tasks, waiting - reporters, f"The {title(prop)} you asked about was taken down: {payload.reply}", "/dashboard/buyer")
    db.commit()


@router.get("/interests/rejected", response_model=List[schemas.AdminClosedLeadOut])
def all_rejected_leads(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return rejected_leads(db).options(joinedload(models.Interest.buyer), joinedload(models.Interest.agent)).all()


@router.get("/transactions", response_model=List[schemas.AdminDealOut])
def all_transactions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return (
        db.query(models.Transaction)
        .options(
            joinedload(models.Transaction.property).joinedload(models.Property.owner),
            joinedload(models.Transaction.buyer),
            joinedload(models.Transaction.agent),
        )
        .order_by(models.Transaction.transaction_date.desc())
        .all()
    )
