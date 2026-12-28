from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import listing_search, mailer, matching, models, schemas, auth
from ..database import get_db
from ..notify import notify, title
from .agent_router import OPEN_LEAD, OPEN_LISTING, assign_unassigned_listings, reject_lead, rejected_leads
from .auth_router import accounts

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
    if accounts(db, payload.email):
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

    news = payload.approve and prop.first_live_at is None
    if payload.approve:
        prop.review_status = models.ReviewStatus.live
        prop.first_live_at = prop.first_live_at or datetime.utcnow()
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
    if news:
        tasks.add_task(listing_search.alert_buyers, property_id)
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
    if payload.take_down:
        if prop.status not in OPEN_LISTING:
            raise HTTPException(status_code=400, detail=f"This property is already {prop.status.value}")
        _take_down(db, tasks, prop, payload.reply)
        news = f"{title(prop)} was taken down after a report: {payload.reply}"
        notify(db, tasks, [prop.owner_id], f"Your {news}", "/dashboard/seller")
        notify(db, tasks, [a.agent_id for a in prop.agent_assignments], f"The {news}", "/dashboard/agent")
    else:
        _close_report(db, tasks, report, False, payload.reply)
    db.commit()


def _close_report(db: Session, tasks: BackgroundTasks, report: models.ListingReport, taken_down: bool, reply: str) -> None:
    report.resolved_at, report.taken_down, report.reply = datetime.utcnow(), taken_down, reply
    outcome = "We took it down" if taken_down else "We checked it and it stays on the site"
    notify(db, tasks, [report.user_id], f"You reported the {title(report.property)}. {outcome}: {reply}",
           f"/dashboard/{report.user.role.value}")


def _take_down(db: Session, tasks: BackgroundTasks, prop: models.Property, reason: str) -> None:
    """Also answers the open reports on it, and tells the buyers still waiting. The caller tells the seller and the agent."""
    R = models.ListingReport
    reports = db.query(R).options(joinedload(R.user)).filter(R.property_id == prop.property_id, R.resolved_at.is_(None)).all()
    for report in reports:
        _close_report(db, tasks, report, True, reason)
    prop.review_status = models.ReviewStatus.taken_down
    prop.review_note = reason
    prop.taken_down_at = datetime.utcnow()
    waiting = {lead.buyer_id for lead in prop.interests if lead.status in OPEN_LEAD} - {r.user_id for r in reports}
    notify(db, tasks, waiting, f"The {title(prop)} you asked about was taken down: {reason}", "/dashboard/buyer")


# What blocking a seller takes down. Listings sent back to them aren't on the site anyway.
UP = (models.ReviewStatus.live, models.ReviewStatus.pending, models.ReviewStatus.expired)


def _open_listings(db: Session, owner_ids: List[int]):
    P = models.Property
    return db.query(P).filter(P.owner_id.in_(owner_ids), P.status.in_(OPEN_LISTING), P.review_status.in_(UP))


def _with_listings(users: List[models.User], db: Session) -> List[schemas.AdminUserOut]:
    P = models.Property
    counts = dict(
        _open_listings(db, [u.user_id for u in users]).with_entities(P.owner_id, func.count()).group_by(P.owner_id).all()
    )
    return [
        schemas.AdminUserOut.model_validate(u).model_copy(update={"open_listings": counts.get(u.user_id, 0)}) for u in users
    ]


@router.get("/users", response_model=List[schemas.AdminUserOut])
def find_users(
    q: Optional[str] = None,
    blocked: bool = False,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """Buyers and sellers by name, email or phone, newest first; or everyone who is blocked."""
    U = models.User
    query = db.query(U).filter(U.role.in_((models.UserRole.buyer, models.UserRole.seller)))
    if blocked:
        query = query.filter(~U.is_active)
    if q and q.strip():
        query = query.filter(or_(*(field.icontains(q.strip(), autoescape=True) for field in (U.name, U.email, U.phone))))
    return _with_listings(query.order_by(U.user_id.desc()).limit(50).all(), db)


def _buyer_or_seller(user_id: int, db: Session, active: bool) -> models.User:
    user = db.get(models.User, user_id)
    if not user or user.role not in (models.UserRole.buyer, models.UserRole.seller):
        raise HTTPException(status_code=404, detail="There is no such buyer or seller")
    if user.is_active != active:
        raise HTTPException(status_code=400, detail=f"{user.name} is {'already blocked' if active else 'not blocked'}")
    return user


@router.post("/users/{user_id}/block", response_model=schemas.AdminUserOut)
def block_user(
    user_id: int,
    payload: schemas.BlockUser,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """
    Logs them out everywhere. A seller's listings are taken down, and a buyer's open requests are closed.
    Finished deals and history stay.
    """
    user = _buyer_or_seller(user_id, db, active=True)
    user.is_active = False
    user.block_reason, user.blocked_at = payload.reason, datetime.utcnow()
    db.flush()  # so the notices below skip them; they get this email instead
    tasks.add_task(
        mailer.send, user.email, "Your HomeSphere account is blocked",
        f"Hi {user.name},\n\nYour account has been blocked. Reason: {payload.reason}\n\nYou can't log in, and any listings you had are taken down.\n",
    )

    listings = _open_listings(db, [user_id]).all()
    for prop in listings:
        _take_down(db, tasks, prop, payload.reason)
    agents = {a.agent_id for prop in listings for a in prop.agent_assignments}
    notify(db, tasks, agents, f"The listings of {user.name} that you look after were taken down: {payload.reason}", "/dashboard/agent")

    requests = db.query(models.Interest).filter(
        models.Interest.buyer_id == user_id, models.Interest.status.in_(OPEN_LEAD)
    ).all()
    for lead in requests:
        reject_lead(lead, "The buyer's account was blocked")
    notify(db, tasks, [lead.agent_id for lead in requests], f"The requests of {user.name} are closed, as their account was blocked.",
           "/dashboard/agent")
    db.commit()
    return _with_listings([user], db)[0]


@router.post("/users/{user_id}/unblock", response_model=schemas.AdminUserOut)
def unblock_user(
    user_id: int,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """They can log in again. A seller's listings stay down until they send them for approval."""
    user = _buyer_or_seller(user_id, db, active=False)
    user.is_active = True
    user.block_reason = user.blocked_at = None
    db.flush()
    extra = " To put a listing back, send it for approval from your dashboard." if user.role == models.UserRole.seller else ""
    notify(db, tasks, [user_id], f"Your account works again.{extra}", f"/dashboard/{user.role.value}")
    db.commit()
    return _with_listings([user], db)[0]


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
