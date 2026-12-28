from datetime import datetime
from typing import List
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas, auth
from ..database import get_db
from ..notify import notify, notify_admins, title

router = APIRouter(prefix="/agent", tags=["agent"])

OPEN_LISTING = (models.PropertyStatus.available, models.PropertyStatus.held)
WITH_AGENT = (models.ReviewStatus.pending, models.ReviewStatus.live)  # listings that need an agent
APPROVED = (models.ReviewStatus.live, models.ReviewStatus.expired)  # hidden ones only wait for the seller
OPEN_LEAD = (models.InterestStatus.pending, models.InterestStatus.contacted)


def assign_unassigned_listings(db: Session) -> None:
    """
    Gives every new or live listing without an agent to the active agent with the
    fewest of them, along with any leads already waiting on it.
    Does nothing while there are no active agents. The caller commits.
    """
    db.flush()
    load = {
        agent_id: count
        for agent_id, count in db.query(models.User.user_id, func.count(models.Property.property_id))
        .outerjoin(models.AgentAssignment, models.AgentAssignment.agent_id == models.User.user_id)
        .outerjoin(
            models.Property,
            (models.Property.property_id == models.AgentAssignment.property_id)
            & models.Property.status.in_(OPEN_LISTING)
            & models.Property.review_status.in_(WITH_AGENT),
        )
        .filter(models.User.role == models.UserRole.agent, models.User.is_active)
        .group_by(models.User.user_id)
    }
    if not load:
        return

    unassigned = (
        db.query(models.Property)
        .filter(
            models.Property.status.in_(OPEN_LISTING),
            models.Property.review_status.in_(WITH_AGENT),
            ~models.Property.agent_assignments.any(),
        )
        .order_by(models.Property.property_id)
        .all()
    )
    for prop in unassigned:
        agent_id = min(load, key=lambda a: (load[a], a))
        load[agent_id] += 1
        db.add(models.AgentAssignment(agent_id=agent_id, property_id=prop.property_id))
        db.query(models.Interest).filter(
            models.Interest.property_id == prop.property_id, models.Interest.agent_id.is_(None)
        ).update({models.Interest.agent_id: agent_id})


@router.get("/properties", response_model=List[schemas.ManagedListingOut])
def my_managed_properties(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return (
        db.query(models.Property)
        .join(models.AgentAssignment)
        .options(joinedload(models.Property.sale_detail), joinedload(models.Property.rental_detail))
        .filter(models.AgentAssignment.agent_id == current_user.user_id)
        .order_by(models.Property.created_at.desc(), models.Property.property_id.desc())
        .all()
    )


@router.get("/interests", response_model=List[schemas.InterestOut])
def my_interest_queue(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return (
        db.query(models.Interest)
        .options(joinedload(models.Interest.property))
        .filter(
            models.Interest.agent_id == current_user.user_id,
            models.Interest.status.in_(OPEN_LEAD),
        )
        .order_by(models.Interest.created_at)
        .all()
    )


def reject_lead(lead: models.Interest, reason: str) -> None:
    lead.status = models.InterestStatus.rejected
    lead.close_reason = reason
    lead.closed_at = datetime.utcnow()


def rejected_leads(db: Session):
    return (
        db.query(models.Interest)
        .options(joinedload(models.Interest.property))
        .filter(models.Interest.status == models.InterestStatus.rejected)
        .order_by(func.coalesce(models.Interest.closed_at, models.Interest.created_at).desc())
    )


@router.get("/interests/rejected", response_model=List[schemas.ClosedLeadOut])
def my_rejected_leads(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return rejected_leads(db).filter(models.Interest.agent_id == current_user.user_id).all()


def _my_open_lead(interest_id: int, db: Session, agent: models.User) -> models.Interest:
    lead = (
        db.query(models.Interest)
        .filter(models.Interest.interest_id == interest_id, models.Interest.agent_id == agent.user_id)
        .first()
    )
    if not lead:
        raise HTTPException(status_code=404, detail="Call request not found")
    if lead.status not in OPEN_LEAD:
        raise HTTPException(status_code=400, detail=f"This request is already {lead.status.value}")
    return lead


@router.patch("/interests/{interest_id}", response_model=schemas.InterestOut)
def update_lead(
    interest_id: int,
    payload: schemas.LeadUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    lead = _my_open_lead(interest_id, db, current_user)
    if payload.status == models.InterestStatus.rejected:
        reject_lead(lead, payload.reason)
    else:
        lead.status = models.InterestStatus.contacted
    db.commit()
    return lead


@router.patch("/interests/{interest_id}/visit", response_model=schemas.InterestOut)
def answer_visit(
    interest_id: int,
    payload: schemas.VisitDecision,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    lead = _my_open_lead(interest_id, db, current_user)
    if lead.visit_status is None:
        raise HTTPException(status_code=400, detail="The buyer has not asked for a visit")
    confirmed = payload.status == models.VisitStatus.confirmed
    if confirmed and lead.property.review_status == models.ReviewStatus.taken_down:
        raise HTTPException(status_code=400, detail="This property was taken down")
    lead.visit_status = models.VisitStatus(payload.status)
    notify(db, tasks, [lead.buyer_id], f"Your visit to the {title(lead.property)} is confirmed." if confirmed else
           f"The agent can't make your visit to the {title(lead.property)}. Please suggest another time.", "/dashboard/buyer")
    db.commit()
    return lead


@router.get("/transactions", response_model=List[schemas.AgentDealOut])
def my_closed_deals(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return (
        db.query(models.Transaction)
        .options(joinedload(models.Transaction.property))
        .filter(models.Transaction.agent_id == current_user.user_id)
        .order_by(models.Transaction.transaction_date.desc())
        .all()
    )


@router.post("/transactions", response_model=schemas.TransactionOut, status_code=status.HTTP_201_CREATED)
def finalize_transaction(
    payload: schemas.TransactionCreate,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    # Row lock (Postgres) so two requests can't close the same property twice.
    prop = (
        db.query(models.Property)
        .filter(models.Property.property_id == payload.property_id)
        .with_for_update()
        .first()
    )
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if not any(a.agent_id == current_user.user_id for a in prop.agent_assignments):
        raise HTTPException(status_code=403, detail="This property is not assigned to you")
    if prop.status not in OPEN_LISTING:
        raise HTTPException(status_code=400, detail=f"Property cannot be closed (status={prop.status.value})")
    if prop.review_status not in APPROVED:
        raise HTTPException(status_code=400, detail="This listing is taken down or waiting for approval, so a deal can't be closed on it")

    open_leads = (
        db.query(models.Interest)
        .filter(models.Interest.property_id == prop.property_id, models.Interest.status.in_(OPEN_LEAD))
        .all()
    )
    winner = next((lead for lead in open_leads if lead.buyer_id == payload.buyer_id), None)
    if not winner:
        raise HTTPException(status_code=400, detail="This buyer has no open call request for the property")

    txn = models.Transaction(
        property_id=payload.property_id,
        buyer_id=payload.buyer_id,
        agent_id=current_user.user_id,
        buyer_name=winner.contact_name,
        buyer_phone=winner.contact_phone,
        final_price=payload.final_price,
        transaction_type=prop.listing_type,
    )
    db.add(txn)

    prop.status = models.PropertyStatus.sold if prop.listing_type == models.ListingType.sale else models.PropertyStatus.rented

    # The winning lead is closed; everyone else's is rejected.
    for lead in open_leads:
        if lead is winner:
            lead.status = models.InterestStatus.closed
            lead.closed_at = datetime.utcnow()
        else:
            reject_lead(lead, f"Property {prop.status.value} to another buyer")

    notify(db, tasks, [prop.owner_id], f"Your {title(prop)} is now {prop.status.value}.", "/dashboard/seller")
    notify_admins(db, tasks, f"{current_user.name} closed a deal: the {title(prop)} is {prop.status.value}.")
    notify(db, tasks, [winner.buyer_id], f"Your deal for the {title(prop)} is complete.", "/dashboard/buyer")
    notify(db, tasks, [lead.buyer_id for lead in open_leads if lead is not winner],
           f"The {title(prop)} you asked about is no longer available.", f"/browse?q={quote(prop.city)}")

    db.commit()
    db.refresh(txn)
    return txn
