from typing import Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas, auth
from ..database import get_db
from .agent_router import assign_unassigned_listings

router = APIRouter(prefix="/properties", tags=["properties"])


@router.post("", response_model=schemas.PropertyOut, status_code=status.HTTP_201_CREATED)
def create_property(
    payload: schemas.PropertyCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.seller)),
):
    if payload.listing_type == models.ListingType.sale and not payload.sale_detail:
        raise HTTPException(status_code=400, detail="sale_detail is required for a sale listing")
    if payload.listing_type == models.ListingType.rent and not payload.rental_detail:
        raise HTTPException(status_code=400, detail="rental_detail is required for a rent listing")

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

    assign_unassigned_listings(db)
    db.commit()
    db.refresh(prop)
    return prop


@router.get("", response_model=List[schemas.PropertyOut])
def search_properties(
    city: Optional[str] = None,
    locality: Optional[str] = None,
    listing_type: Optional[models.ListingType] = None,
    bhk: Optional[int] = None,
    bhk_min: Optional[int] = None,
    price_min: Optional[float] = None,
    price_max: Optional[float] = None,
    status_filter: Optional[models.PropertyStatus] = Query(default=models.PropertyStatus.available, alias="status"),
    db: Session = Depends(get_db),
):
    # Sale prices and monthly rents aren't comparable, so a range needs a type.
    if listing_type is None and (price_min is not None or price_max is not None):
        raise HTTPException(status_code=400, detail="Choose sale or rent to filter by price")

    q = db.query(models.Property).options(
        joinedload(models.Property.sale_detail),
        joinedload(models.Property.rental_detail),
    )

    if city:
        q = q.filter(models.Property.city.ilike(f"%{city}%"))
    if locality:
        q = q.filter(models.Property.locality.ilike(f"%{locality}%"))
    if listing_type:
        q = q.filter(models.Property.listing_type == listing_type)
    if bhk:
        q = q.filter(models.Property.bhk == bhk)
    if bhk_min is not None:
        q = q.filter(models.Property.bhk >= bhk_min)
    if status_filter:
        q = q.filter(models.Property.status == status_filter)

    # Price filtering depends on listing_type since price lives in different tables.
    if price_min is not None or price_max is not None:
        if listing_type == models.ListingType.rent:
            q = q.join(models.RentalDetail)
            if price_min is not None:
                q = q.filter(models.RentalDetail.monthly_rent >= price_min)
            if price_max is not None:
                q = q.filter(models.RentalDetail.monthly_rent <= price_max)
        elif listing_type == models.ListingType.sale:
            q = q.join(models.SaleDetail)
            if price_min is not None:
                q = q.filter(models.SaleDetail.sale_price >= price_min)
            if price_max is not None:
                q = q.filter(models.SaleDetail.sale_price <= price_max)

    return q.order_by(models.Property.created_at.desc()).all()


@router.get("/{property_id}", response_model=schemas.PropertyOut)
def get_property(property_id: int, db: Session = Depends(get_db)):
    prop = (
        db.query(models.Property)
        .options(joinedload(models.Property.sale_detail), joinedload(models.Property.rental_detail))
        .filter(models.Property.property_id == property_id)
        .first()
    )
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    return prop


@router.post("/{property_id}/interest", response_model=schemas.InterestOut, status_code=status.HTTP_201_CREATED)
def express_interest(
    property_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer)),
):
    prop = db.query(models.Property).filter(models.Property.property_id == property_id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status != models.PropertyStatus.available:
        raise HTTPException(status_code=400, detail=f"Property is not available (status={prop.status.value})")

    existing = (
        db.query(models.Interest)
        .filter(models.Interest.property_id == property_id, models.Interest.buyer_id == current_user.user_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="You have already expressed interest in this property")

    # Assign whichever agent currently manages this property, if any.
    assignment = (
        db.query(models.AgentAssignment)
        .filter(models.AgentAssignment.property_id == property_id)
        .first()
    )

    interest = models.Interest(
        buyer_id=current_user.user_id,
        property_id=property_id,
        agent_id=assignment.agent_id if assignment else None,
    )
    db.add(interest)
    db.commit()
    db.refresh(interest)
    return interest
