from datetime import datetime
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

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


@router.get("/listings", response_model=List[schemas.AdminListingOut])
def listings_to_review(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """Listings waiting for approval, oldest first."""
    return (
        db.query(models.Property)
        .options(
            joinedload(models.Property.sale_detail),
            joinedload(models.Property.rental_detail),
            joinedload(models.Property.owner),
        )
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
        had_agent = bool(prop.agent_assignments)
        assign_unassigned_listings(db)
        notify(db, tasks, [prop.owner_id], f"Your {title(prop)} is approved and live.", f"/property/{property_id}")
        if not had_agent:
            db.flush()
            agent_ids = db.query(models.AgentAssignment.agent_id).filter(models.AgentAssignment.property_id == property_id)
            notify(db, tasks, [i for (i,) in agent_ids], f"New listing for you: {title(prop)}.", "/dashboard/agent")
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
def open_reports(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return (
        db.query(models.ListingReport)
        .options(joinedload(models.ListingReport.property), joinedload(models.ListingReport.user))
        .filter(models.ListingReport.resolved_at.is_(None))
        .order_by(models.ListingReport.created_at)
        .all()
    )


@router.post("/reports/{report_id}/resolve", status_code=status.HTTP_204_NO_CONTENT)
def resolve_report(
    report_id: int,
    payload: schemas.ReportDecision,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """Closes a report. Taking the listing down sends it back to the seller and closes every report on it."""
    R = models.ListingReport
    report = db.query(R).filter(R.report_id == report_id, R.resolved_at.is_(None)).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    report.resolved_at = datetime.utcnow()
    if payload.take_down:
        prop = report.property
        if prop.status not in OPEN_LISTING:
            raise HTTPException(status_code=400, detail=f"This property is already {prop.status.value}")
        prop.review_status = models.ReviewStatus.rejected
        prop.review_note = payload.note
        db.query(R).filter(R.property_id == prop.property_id, R.resolved_at.is_(None)).update(
            {R.resolved_at: report.resolved_at}
        )
        notify(db, tasks, [prop.owner_id], f"We took down your {title(prop)} after a report: {payload.note}", "/dashboard/seller")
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
