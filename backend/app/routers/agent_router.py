from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/agent", tags=["agent"])


@router.get("/properties", response_model=List[schemas.PropertyOut])
def my_managed_properties(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return (
        db.query(models.Property)
        .join(models.AgentAssignment)
        .options(joinedload(models.Property.sale_detail), joinedload(models.Property.rental_detail))
        .filter(models.AgentAssignment.agent_id == current_user.user_id)
        .all()
    )


@router.get("/interests", response_model=List[schemas.InterestOut])
def my_interest_queue(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    return (
        db.query(models.Interest)
        .filter(
            models.Interest.agent_id == current_user.user_id,
            models.Interest.status == models.InterestStatus.pending,
        )
        .all()
    )


@router.post("/transactions", response_model=schemas.TransactionOut, status_code=status.HTTP_201_CREATED)
def finalize_transaction(
    payload: schemas.TransactionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.agent)),
):
    prop = db.query(models.Property).filter(models.Property.property_id == payload.property_id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in (models.PropertyStatus.available, models.PropertyStatus.held):
        raise HTTPException(status_code=400, detail=f"Property cannot be closed (status={prop.status.value})")

    txn = models.Transaction(
        property_id=payload.property_id,
        buyer_id=payload.buyer_id,
        agent_id=current_user.user_id,
        final_price=payload.final_price,
        transaction_type=payload.transaction_type,
    )
    db.add(txn)

    prop.status = models.PropertyStatus.sold if payload.transaction_type == models.ListingType.sale else models.PropertyStatus.rented

    # Mark the corresponding interest (if any) as closed.
    interest = (
        db.query(models.Interest)
        .filter(models.Interest.property_id == payload.property_id, models.Interest.buyer_id == payload.buyer_id)
        .first()
    )
    if interest:
        interest.status = models.InterestStatus.closed

    db.commit()
    db.refresh(txn)
    return txn
