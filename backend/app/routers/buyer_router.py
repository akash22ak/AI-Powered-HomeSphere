from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/buyer", tags=["buyer"])


@router.get("/transactions", response_model=List[schemas.TransactionOut])
def my_transactions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    return (
        db.query(models.Transaction)
        .filter(models.Transaction.buyer_id == current_user.user_id)
        .order_by(models.Transaction.transaction_date.desc())
        .all()
    )


@router.get("/interests", response_model=List[schemas.InterestOut])
def my_interests(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    return (
        db.query(models.Interest)
        .filter(models.Interest.buyer_id == current_user.user_id)
        .order_by(models.Interest.created_at.desc())
        .all()
    )
