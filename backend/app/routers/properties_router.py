from datetime import datetime
from typing import Literal, Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/properties", tags=["properties"])


@router.post("", response_model=schemas.PropertyOut, status_code=status.HTTP_201_CREATED)
def create_property(
    payload: schemas.PropertyCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.seller)),
):
    """Starts out waiting for an admin; it gets an agent once it is approved."""
    prop = models.Property(
        owner_id=current_user.user_id,
        listing_type=payload.listing_type,
        city=payload.city,
        locality=payload.locality,
        address=payload.address,
        bhk=payload.bhk,
        area_sqft=payload.area_sqft,
        property_type=payload.property_type,
        description=payload.description,
    )
    db.add(prop)
    db.flush()  # get property_id before committing

    if payload.listing_type == models.ListingType.sale:
        db.add(models.SaleDetail(property_id=prop.property_id, **payload.sale_detail.model_dump()))
    else:
        db.add(models.RentalDetail(property_id=prop.property_id, **payload.rental_detail.model_dump()))

    db.commit()
    db.refresh(prop)
    return prop


@router.get("", response_model=schemas.PropertyPage)
def search_properties(
    q: Optional[str] = Query(default=None, description="City and/or locality, e.g. 'Whitefield, Bangalore'"),
    city: Optional[str] = None,
    locality: Optional[str] = None,
    listing_type: Optional[models.ListingType] = None,
    property_type: Optional[str] = None,
    bhk: Optional[int] = None,
    bhk_min: Optional[int] = None,
    price_min: Optional[float] = None,
    price_max: Optional[float] = None,
    status_filter: Optional[models.PropertyStatus] = Query(default=models.PropertyStatus.available, alias="status"),
    sort: Literal["newest", "price_low", "price_high", "area"] = "newest",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    # Sale prices and monthly rents aren't comparable, so a range needs a type.
    uses_price = price_min is not None or price_max is not None or sort in ("price_low", "price_high")
    if listing_type is None and uses_price:
        raise HTTPException(status_code=400, detail="Choose sale or rent to filter or sort by price")

    query = db.query(models.Property).options(
        joinedload(models.Property.sale_detail),
        joinedload(models.Property.rental_detail),
    ).filter(models.Property.review_status == models.ReviewStatus.live)

    # Every word has to match somewhere in the city or locality.
    for word in (q or "").replace(",", " ").split():
        query = query.filter(or_(
            models.Property.city.icontains(word, autoescape=True),
            models.Property.locality.icontains(word, autoescape=True),
        ))
    if property_type:
        query = query.filter(models.Property.property_type == property_type)
    if city:
        query = query.filter(models.Property.city.ilike(f"%{city}%"))
    if locality:
        query = query.filter(models.Property.locality.ilike(f"%{locality}%"))
    if listing_type:
        query = query.filter(models.Property.listing_type == listing_type)
    if bhk:
        query = query.filter(models.Property.bhk == bhk)
    if bhk_min is not None:
        query = query.filter(models.Property.bhk >= bhk_min)
    if status_filter:
        query = query.filter(models.Property.status == status_filter)

    order = [models.Property.created_at.desc()]
    if uses_price:
        # Price lives in a different table for each listing type.
        if listing_type == models.ListingType.rent:
            query, price = query.join(models.RentalDetail), models.RentalDetail.monthly_rent
        else:
            query, price = query.join(models.SaleDetail), models.SaleDetail.sale_price
        if price_min is not None:
            query = query.filter(price >= price_min)
        if price_max is not None:
            query = query.filter(price <= price_max)
        if sort == "price_low":
            order = [price.asc()]
        elif sort == "price_high":
            order = [price.desc()]
    if sort == "area":
        order = [func.coalesce(models.Property.area_sqft, 0).desc()]

    total = query.count()
    # The id breaks ties, so no listing repeats or goes missing between pages.
    items = (
        query.order_by(*order, models.Property.property_id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {"items": items, "total": total}


@router.get("/cities", response_model=List[str])
def list_cities(db: Session = Depends(get_db)):
    """Cities with available listings, busiest first."""
    rows = (
        db.query(models.Property.city)
        .filter(
            models.Property.status == models.PropertyStatus.available,
            models.Property.review_status == models.ReviewStatus.live,
        )
        .group_by(models.Property.city)
        .order_by(func.count().desc(), models.Property.city)
    )
    return [city for (city,) in rows]


@router.get("/{property_id}", response_model=schemas.PropertyOut)
def get_property(
    property_id: int,
    db: Session = Depends(get_db),
    viewer: Optional[models.User] = Depends(auth.get_optional_user),
):
    prop = (
        db.query(models.Property)
        .options(joinedload(models.Property.sale_detail), joinedload(models.Property.rental_detail))
        .filter(models.Property.property_id == property_id)
        .first()
    )
    if not prop or not _can_view(prop, viewer):
        raise HTTPException(status_code=404, detail="Property not found")
    return prop


def _can_view(prop: models.Property, viewer: Optional[models.User]) -> bool:
    """Anyone can see live listings; others only their seller, their agent and admins."""
    if prop.review_status == models.ReviewStatus.live:
        return True
    return viewer is not None and (
        viewer.role == models.UserRole.admin
        or viewer.user_id == prop.owner_id
        or any(a.agent_id == viewer.user_id for a in prop.agent_assignments)
    )


@router.post("/{property_id}/interest", response_model=schemas.InterestOut, status_code=status.HTTP_201_CREATED)
def request_call(
    property_id: int,
    payload: schemas.CallRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    prop = db.query(models.Property).filter(models.Property.property_id == property_id).first()
    if not prop or prop.review_status != models.ReviewStatus.live:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status != models.PropertyStatus.available:
        raise HTTPException(status_code=400, detail=f"Property is not available (status={prop.status.value})")

    existing = (
        db.query(models.Interest)
        .filter(models.Interest.property_id == property_id, models.Interest.buyer_id == current_user.user_id)
        .first()
    )
    if existing and existing.status != models.InterestStatus.rejected:
        raise HTTPException(status_code=400, detail="You have already requested a call for this property")

    # Assign whichever agent currently manages this property, if any.
    assignment = (
        db.query(models.AgentAssignment)
        .filter(models.AgentAssignment.property_id == property_id)
        .first()
    )

    # Asking again after a rejection reopens the same request.
    interest = existing or models.Interest(buyer_id=current_user.user_id, property_id=property_id)
    interest.agent_id = assignment.agent_id if assignment else None
    interest.contact_name = payload.name
    interest.contact_phone = payload.phone
    interest.status = models.InterestStatus.pending
    interest.created_at = datetime.utcnow()
    interest.visit_at = interest.visit_status = None
    db.add(interest)
    db.commit()
    db.refresh(interest)
    return interest
