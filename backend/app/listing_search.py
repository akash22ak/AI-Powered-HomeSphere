"""The search filters, and telling buyers about new listings that fit a search they saved."""
import json
import logging

from fastapi import BackgroundTasks, HTTPException
from sqlalchemy import String, cast, or_
from sqlalchemy.orm import Query, Session

from . import models, schemas
from .database import SessionLocal
from .notify import notify, rupees, title

log = logging.getLogger("uvicorn.error")
P = models.Property


def filtered(db: Session, f: schemas.ListingFilters) -> Query:
    """Live listings that fit the filters."""
    if f.listing_type is None and (f.price_min is not None or f.price_max is not None):
        # Sale prices and monthly rents aren't comparable, so a range needs a type.
        raise HTTPException(status_code=400, detail="Choose sale or rent to filter or sort by price")

    query = db.query(P).filter(P.review_status == models.ReviewStatus.live)
    # Every word has to match somewhere in the city or locality.
    for word in (f.q or "").replace(",", " ").split():
        query = query.filter(or_(P.city.icontains(word, autoescape=True), P.locality.icontains(word, autoescape=True)))
    if f.city:
        query = query.filter(P.city.icontains(f.city, autoescape=True))
    if f.locality:
        query = query.filter(P.locality.icontains(f.locality, autoescape=True))
    if f.listing_type:
        query = query.filter(P.listing_type == f.listing_type)
    if f.property_type:
        query = query.filter(P.property_type == f.property_type)
    if f.bhk:
        query = query.filter(P.bhk == f.bhk)
    if f.bhk_min is not None:
        query = query.filter(P.bhk >= f.bhk_min)
    if f.area_min is not None:
        query = query.filter(P.area_sqft >= f.area_min)
    if f.area_max is not None:
        query = query.filter(P.area_sqft <= f.area_max)

    # The price lives in a different table for each listing type.
    detail, price = (
        (P.rental_detail, models.RentalDetail.monthly_rent) if f.listing_type == models.ListingType.rent
        else (P.sale_detail, models.SaleDetail.sale_price)
    )
    if f.price_min is not None:
        query = query.filter(detail.has(price >= f.price_min))
    if f.price_max is not None:
        query = query.filter(detail.has(price <= f.price_max))

    if f.furnishing:
        query = query.filter(P.rental_detail.has(models.RentalDetail.furnishing_status == f.furnishing))
    if f.possession:
        query = query.filter(P.possession_status == f.possession)
    if f.no_brokerage:
        query = query.filter(P.no_brokerage)
    if f.with_photos:
        query = query.filter(P.photos.any())
    for name in filter(None, map(str.strip, (f.amenities or "").split(","))):
        # The list is stored as JSON text; the quotes keep "Lift" from matching part of another name.
        query = query.filter(cast(P.amenities, String).contains(json.dumps(name), autoescape=True))
    return query


def alert_buyers(property_id: int) -> None:
    """Runs in the background, once, when a listing goes live for the first time."""
    tasks = BackgroundTasks()
    try:
        with SessionLocal() as db:
            prop = db.get(P, property_id)
            buyers = {
                s.buyer_id for s in db.query(models.SavedSearch)
                if filtered(db, schemas.ListingFilters(**s.filters)).filter(P.property_id == property_id).first()
            }
            rent = prop.rental_detail
            price = f"{rupees(rent.monthly_rent)} a month" if rent else rupees(prop.sale_detail.sale_price)
            notify(db, tasks, buyers, f"New for a search you saved: {title(prop)}, {price}.", f"/property/{property_id}")
            db.commit()
        for task in tasks.tasks:
            task.func(*task.args)
    except Exception:
        log.exception("Could not tell buyers about listing %s", property_id)
