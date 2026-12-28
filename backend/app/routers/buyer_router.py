from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas, auth
from ..database import get_db
from ..listing_search import filtered
from ..notify import notify, title
from .agent_router import OPEN_LEAD

router = APIRouter(prefix="/buyer", tags=["buyer"])

MAX_SEARCHES = 20


@router.get("/transactions", response_model=List[schemas.TransactionOut])
def my_transactions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    return (
        db.query(models.Transaction)
        .options(joinedload(models.Transaction.property))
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
        .options(joinedload(models.Interest.property))
        .filter(models.Interest.buyer_id == current_user.user_id)
        .order_by(models.Interest.created_at.desc())
        .all()
    )


@router.put("/interests/{interest_id}/visit", response_model=schemas.InterestOut)
def request_visit(
    interest_id: int,
    payload: schemas.VisitRequest,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    """Asks for a site visit, or proposes a new time. The agent has to confirm either way."""
    lead = (
        db.query(models.Interest)
        .filter(models.Interest.interest_id == interest_id, models.Interest.buyer_id == current_user.user_id)
        .first()
    )
    if not lead:
        raise HTTPException(status_code=404, detail="Call request not found")
    if lead.status not in OPEN_LEAD:
        raise HTTPException(status_code=400, detail=f"This request is already {lead.status.value}")
    if lead.property.review_status == models.ReviewStatus.taken_down:
        raise HTTPException(status_code=400, detail="This property was taken down")

    now = datetime.now(timezone.utc)
    if not now < payload.visit_at <= now + timedelta(days=90):
        raise HTTPException(status_code=400, detail="Choose a time within the next 90 days")

    lead.visit_at = payload.visit_at.astimezone(timezone.utc).replace(tzinfo=None)
    lead.visit_status = models.VisitStatus.requested
    notify(db, tasks, [lead.agent_id], f"{lead.contact_name or current_user.name} asks to visit the {title(lead.property)}. "
           "Please confirm the time.", "/dashboard/agent")
    db.commit()
    return lead


@router.get("/searches", response_model=List[schemas.SavedSearchOut])
def my_searches(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    S = models.SavedSearch
    return db.query(S).filter(S.buyer_id == current_user.user_id).order_by(S.search_id.desc()).all()


@router.post("/searches", response_model=schemas.SavedSearchOut, status_code=status.HTTP_201_CREATED)
def save_search(
    payload: schemas.ListingFilters,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    """From now on the buyer is told when a new listing fits it."""
    filtered(db, payload)  # refuses what a search would refuse
    filters = payload.model_dump(mode="json", exclude_defaults=True)
    if not filters.keys() - {"listing_type"}:
        raise HTTPException(status_code=400, detail="Choose at least a place, a type or a budget first")
    mine = my_searches(db, current_user)
    if any(s.filters == filters for s in mine):
        raise HTTPException(status_code=400, detail="You have already saved this search")
    if len(mine) >= MAX_SEARCHES:
        raise HTTPException(status_code=400, detail=f"You can save up to {MAX_SEARCHES} searches. Remove one from your dashboard first.")
    search = models.SavedSearch(buyer_id=current_user.user_id, filters=filters)
    db.add(search)
    db.commit()
    return search


@router.delete("/searches/{search_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_search(
    search_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    db.query(models.SavedSearch).filter(
        models.SavedSearch.buyer_id == current_user.user_id, models.SavedSearch.search_id == search_id
    ).delete()
    db.commit()


@router.get("/shortlist", response_model=List[schemas.PropertyOut])
def my_shortlist(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    return (
        db.query(models.Property)
        .join(models.Shortlist, models.Shortlist.property_id == models.Property.property_id)
        .options(joinedload(models.Property.sale_detail), joinedload(models.Property.rental_detail))
        .filter(
            models.Shortlist.buyer_id == current_user.user_id,
            models.Property.review_status == models.ReviewStatus.live,
        )
        .order_by(models.Shortlist.created_at.desc())
        .all()
    )


@router.put("/shortlist/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def add_to_shortlist(
    property_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    prop = db.get(models.Property, property_id)
    if not prop or prop.review_status != models.ReviewStatus.live:
        raise HTTPException(status_code=404, detail="Property not found")
    db.merge(models.Shortlist(buyer_id=current_user.user_id, property_id=property_id))
    db.commit()


@router.delete("/shortlist/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_from_shortlist(
    property_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    db.query(models.Shortlist).filter(
        models.Shortlist.buyer_id == current_user.user_id, models.Shortlist.property_id == property_id
    ).delete()
    db.commit()
