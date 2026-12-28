from typing import Literal, Optional, List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session, joinedload

from .. import ai, matching, models, schemas, auth
from ..database import get_db
from ..notify import notify, notify_admins, title
from .agent_router import assign_unassigned_listings

router = APIRouter(prefix="/properties", tags=["properties"])


@router.post("", response_model=schemas.PropertyOut, status_code=status.HTTP_201_CREATED)
def create_property(
    payload: schemas.PropertyCreate,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.seller)),
):
    """Gets an agent straight away, and goes live once an admin approves it."""
    prop = models.Property(
        owner_id=current_user.user_id,
        **payload.model_dump(exclude={"sale_detail", "rental_detail"}),
    )
    db.add(prop)
    db.flush()  # get property_id before committing

    if payload.listing_type == models.ListingType.sale:
        db.add(models.SaleDetail(property_id=prop.property_id, **payload.sale_detail.model_dump()))
    else:
        db.add(models.RentalDetail(property_id=prop.property_id, **payload.rental_detail.model_dump()))

    assign_unassigned_listings(db)
    db.flush()
    notify_admins(db, tasks, f"New listing to approve: {title(prop)}.")
    notify(db, tasks, [a.agent_id for a in prop.agent_assignments],
           f"New listing for you: {title(prop)}. It goes live once an admin approves it.", "/dashboard/agent")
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
    like: Optional[str] = Query(default=None, max_length=300, description="Wishes in words, for sort=match"),
    sort: Literal["newest", "price_low", "price_high", "area", "match"] = "newest",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    wish = None
    if sort == "match" and like and like.strip():
        try:
            wish = ai.embed_wish(like.strip().lower())  # before the database is used, as it can take a while
        except ai.AIUnavailable:
            pass  # newest first, and `matched` says so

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
    query = query.order_by(*order, models.Property.property_id.desc())
    if wish:
        ids = matching.rank(db, [i for (i,) in query.with_entities(models.Property.property_id)], wish)
        page_ids = ids[(page - 1) * page_size:page * page_size]
        found = {p.property_id: p for p in query.filter(models.Property.property_id.in_(page_ids))}
        return {"items": [found[i] for i in page_ids], "total": total, "matched": True}
    items = (
        query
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


@router.get("/my-reports", response_model=List[schemas.MyReportOut])
def my_reports(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    """What this user reported, and what an admin replied."""
    R = models.ListingReport
    return (
        db.query(R).options(joinedload(R.property)).filter(R.user_id == current_user.user_id).order_by(R.report_id.desc()).all()
    )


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


@router.get("/{property_id}/similar", response_model=List[schemas.PropertyOut])
def similar_properties(property_id: int, db: Session = Depends(get_db)):
    """Available listings of the same kind in the same city, closest matches first."""
    prop = db.get(models.Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    P = models.Property
    return (
        db.query(P)
        .options(joinedload(P.sale_detail), joinedload(P.rental_detail))
        .filter(
            P.property_id != property_id,
            P.city == prop.city,
            P.listing_type == prop.listing_type,
            P.status == models.PropertyStatus.available,
            P.review_status == models.ReviewStatus.live,
        )
        .order_by(
            case((P.locality == prop.locality, 0), else_=1),
            case((P.property_type == prop.property_type, 0), else_=1),
            func.abs(func.coalesce(P.bhk, 0) - (prop.bhk or 0)),
            P.property_id.desc(),
        )
        .limit(8)
        .all()
    )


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
    tasks: BackgroundTasks,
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
        .filter(
            models.Interest.property_id == property_id,
            models.Interest.buyer_id == current_user.user_id,
            models.Interest.status != models.InterestStatus.rejected,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="You have already requested a call for this property")

    # Assign whichever agent currently manages this property, if any.
    assignment = (
        db.query(models.AgentAssignment)
        .filter(models.AgentAssignment.property_id == property_id)
        .first()
    )

    # Asking again after a rejection is a new request, so the old one keeps its reason.
    interest = models.Interest(
        buyer_id=current_user.user_id,
        property_id=property_id,
        agent_id=assignment.agent_id if assignment else None,
        contact_name=payload.name,
        contact_phone=payload.phone,
    )
    db.add(interest)
    news = f"{payload.name} asked for a call about the {title(prop)}."
    if assignment:
        notify(db, tasks, [assignment.agent_id], news, "/dashboard/agent")
    else:
        notify_admins(db, tasks, f"{news} There is no agent to call them: please add one.")
    db.commit()
    db.refresh(interest)
    return interest


@router.post("/{property_id}/report", status_code=status.HTTP_204_NO_CONTENT)
def report_listing(
    property_id: int,
    payload: schemas.ReportCreate,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    prop = db.get(models.Property, property_id)
    if not prop or prop.review_status != models.ReviewStatus.live:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.owner_id == current_user.user_id:
        raise HTTPException(status_code=400, detail="This is your own listing. You can edit it from your dashboard.")
    R = models.ListingReport
    if db.query(R).filter(R.property_id == property_id, R.user_id == current_user.user_id, R.resolved_at.is_(None)).first():
        raise HTTPException(status_code=400, detail="You have already reported this listing. We are looking into it.")
    db.add(R(property_id=property_id, user_id=current_user.user_id, reason=payload.reason, details=payload.details))
    notify_admins(db, tasks, f"Someone reported the {title(prop)}.")
    db.commit()
