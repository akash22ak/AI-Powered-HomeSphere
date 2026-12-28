import io
import os
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from PIL import Image, ImageOps
from sqlalchemy import case, func
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models, schemas, auth
from ..database import get_db
from ..notify import notify, notify_admins, title
from .agent_router import OPEN_LEAD, OPEN_LISTING, assign_unassigned_listings, reject_lead

router = APIRouter(prefix="/seller/properties", tags=["seller"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR") or str(Path(__file__).resolve().parents[2] / "uploads")
MAX_PHOTOS = 10
MAX_FLOOR_PLANS = 10
MAX_PHOTO_BYTES = 8 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 50_000_000  # Pillow refuses anything over twice this

Review = models.ReviewStatus
seller_only = auth.require_role(models.UserRole.seller)


def _my_listing(property_id: int, db: Session, seller: models.User) -> models.Property:
    prop = (
        db.query(models.Property)
        .filter(models.Property.property_id == property_id, models.Property.owner_id == seller.user_id)
        .first()
    )
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in OPEN_LISTING:
        raise HTTPException(status_code=400, detail=f"This property is already {prop.status.value}")
    return prop


def _send_for_review(prop: models.Property, db: Session, tasks: BackgroundTasks) -> None:
    if prop.review_status != Review.pending:
        notify_admins(db, tasks, f"Listing to approve again: {title(prop)}.")
    prop.review_status = Review.pending
    prop.review_note = prop.taken_down_at = None


def _changed(prop: models.Property, db: Session, tasks: BackgroundTasks) -> None:
    """Changed listings go back to an admin. Withdrawn ones wait until they are relisted."""
    if prop.review_status != Review.withdrawn:
        _send_for_review(prop, db, tasks)


def _saved(prop: models.Property, db: Session) -> schemas.SellerPropertyOut:
    db.commit()
    db.refresh(prop)
    return _with_leads([prop], db)[0]


def _with_leads(props: List[models.Property], db: Session) -> List[schemas.SellerPropertyOut]:
    ids = [p.property_id for p in props]

    def per_listing(model, *numbers) -> dict:
        rows = db.query(model.property_id, *numbers).filter(model.property_id.in_(ids)).group_by(model.property_id)
        return {property_id: values for property_id, *values in rows}

    I, V, week = models.Interest, models.ListingView, datetime.utcnow().date() - timedelta(days=6)
    leads = per_listing(I, func.sum(case((I.status.in_(OPEN_LEAD), 1), else_=0)), func.count(I.buyer_id.distinct()))
    views = per_listing(V, func.sum(V.views), func.sum(case((V.day >= week, V.views), else_=0)))
    hearts = per_listing(models.Shortlist, func.count())
    T = models.Transaction
    deals = {t.property_id: t for t in db.query(T).join(T.property).filter(models.Property.owner_id.in_({p.owner_id for p in props}))}
    return [
        schemas.SellerPropertyOut.model_validate(p).model_copy(update={
            **dict(zip(("open_leads", "callers"), leads.get(p.property_id, (0, 0)))),
            **dict(zip(("views", "views_week"), views.get(p.property_id, (0, 0)))),
            "shortlisted": hearts.get(p.property_id, (0,))[0],
            "deal": schemas.SellerDealOut.model_validate(deals[p.property_id]) if p.property_id in deals else None,
        })
        for p in props
    ]


@router.get("", response_model=List[schemas.SellerPropertyOut])
def my_listings(db: Session = Depends(get_db), current_user: models.User = Depends(seller_only)):
    props = (
        db.query(models.Property)
        .options(
            joinedload(models.Property.sale_detail),
            joinedload(models.Property.rental_detail),
            selectinload(models.Property.agent_assignments).joinedload(models.AgentAssignment.agent),
        )
        .filter(models.Property.owner_id == current_user.user_id)
        .order_by(models.Property.created_at.desc(), models.Property.property_id.desc())
        .all()
    )
    return _with_leads(props, db)


@router.put("/{property_id}", response_model=schemas.SellerPropertyOut)
def edit_listing(
    property_id: int,
    payload: schemas.PropertyCreate,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(seller_only),
):
    """A live listing stays live if only its price or deposit changed."""
    prop = _my_listing(property_id, db, current_user)
    if payload.listing_type != prop.listing_type:
        raise HTTPException(status_code=400, detail="A listing can't switch between sale and rent")

    changed = set()

    def apply(target, values):
        for key, value in values.items():
            if (getattr(target, key) or None) != (value or None):  # "" and None both mean not given
                setattr(target, key, value)
                changed.add(key)

    apply(prop, payload.model_dump(exclude={"listing_type", "sale_detail", "rental_detail"}))
    if prop.listing_type == models.ListingType.sale:
        apply(prop.sale_detail, payload.sale_detail.model_dump())
    else:
        apply(prop.rental_detail, payload.rental_detail.model_dump())

    price_fields = {"sale_price", "price_per_sqft", "monthly_rent", "security_deposit"}
    if prop.review_status in (Review.rejected, Review.taken_down) or changed - price_fields:
        _changed(prop, db, tasks)
    elif prop.review_status == Review.expired:
        prop.review_status = Review.live
    prop.confirmed_at, prop.reminded_at = datetime.utcnow(), None  # someone who edits it still has it
    return _saved(prop, db)


@router.post("/{property_id}/confirm", response_model=schemas.SellerPropertyOut)
def confirm_available(property_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(seller_only)):
    """"Still available". Puts a hidden listing back without a new approval, as nothing in it changed."""
    prop = _my_listing(property_id, db, current_user)
    if prop.review_status not in (Review.live, Review.expired):
        raise HTTPException(status_code=400, detail="This listing isn't live")
    prop.review_status = Review.live
    prop.confirmed_at, prop.reminded_at = datetime.utcnow(), None
    assign_unassigned_listings(db)
    return _saved(prop, db)


@router.post("/{property_id}/withdraw", response_model=schemas.SellerPropertyOut)
def withdraw_listing(
    property_id: int, tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: models.User = Depends(seller_only)
):
    """Takes the listing down and turns away the buyers still waiting on it."""
    prop = _my_listing(property_id, db, current_user)
    if prop.review_status in (Review.withdrawn, Review.taken_down):
        raise HTTPException(status_code=400, detail="This listing is already taken down")
    prop.review_status = Review.withdrawn
    prop.review_note = None
    prop.taken_down_at = datetime.utcnow()
    waiting = [lead for lead in prop.interests if lead.status in OPEN_LEAD]
    for lead in waiting:
        reject_lead(lead, "Listing taken down by the seller")
    notify(db, tasks, [lead.buyer_id for lead in waiting], f"The {title(prop)} you asked about is no longer available.",
           f"/browse?q={quote(prop.city)}")
    notify(db, tasks, [a.agent_id for a in prop.agent_assignments], f"The seller took down the {title(prop)}.", "/dashboard/agent")
    return _saved(prop, db)


@router.post("/{property_id}/relist", response_model=schemas.SellerPropertyOut)
def relist_listing(
    property_id: int, tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: models.User = Depends(seller_only)
):
    prop = _my_listing(property_id, db, current_user)
    if prop.review_status not in (Review.withdrawn, Review.rejected, Review.taken_down):
        raise HTTPException(status_code=400, detail="This listing is already live or waiting for approval")
    _send_for_review(prop, db, tasks)
    return _saved(prop, db)


@router.post("/{property_id}/photos", response_model=schemas.SellerPropertyOut, status_code=status.HTTP_201_CREATED)
def add_photos(
    property_id: int,
    tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(seller_only),
):
    prop = _my_listing(property_id, db, current_user)
    if len(prop.photos) + len(files) > MAX_PHOTOS:
        raise HTTPException(status_code=400, detail=f"A listing can have up to {MAX_PHOTOS} photos")

    images = [_clean_photo(f) for f in files]  # check them all before saving any
    for data in images:
        prop.photos.append(models.PropertyPhoto(filename=_store(data)))
    _changed(prop, db, tasks)
    return _saved(prop, db)


def _store(data: bytes) -> str:
    filename = f"{uuid.uuid4().hex}.jpg"
    (Path(UPLOAD_DIR) / filename).write_bytes(data)
    return filename


def _clean_photo(upload: UploadFile) -> bytes:
    """Re-encodes to a web-sized JPEG, which also drops metadata such as GPS location."""
    raw = upload.file.read(MAX_PHOTO_BYTES + 1)
    if len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=400, detail=f"{upload.filename} is larger than 8 MB")
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as image:
            image = ImageOps.exif_transpose(image).convert("RGB")
            image.thumbnail((1600, 1600))
            out = io.BytesIO()
            # A fresh image carries no metadata over.
            clean = Image.new("RGB", image.size)
            clean.paste(image)
            clean.save(out, "JPEG", quality=82)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(status_code=400, detail=f"{upload.filename} is not a usable JPG, PNG or WebP photo")
    return out.getvalue()


@router.delete("/{property_id}/photos/{photo_id}", response_model=schemas.SellerPropertyOut)
def delete_photo(
    property_id: int,
    photo_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(seller_only),
):
    prop = _my_listing(property_id, db, current_user)
    photo = next((p for p in prop.photos if p.photo_id == photo_id), None)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    prop.photos.remove(photo)
    result = _saved(prop, db)
    (Path(UPLOAD_DIR) / photo.filename).unlink(missing_ok=True)
    return result


@router.post("/{property_id}/floor-plans", response_model=schemas.SellerPropertyOut, status_code=status.HTTP_201_CREATED)
def add_floor_plan(
    property_id: int,
    tasks: BackgroundTasks,
    bedrooms: int = Form(ge=1, le=20),
    area_sqft: float = Form(gt=0),
    price: float = Form(gt=0),
    file: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(seller_only),
):
    prop = _my_listing(property_id, db, current_user)
    if len(prop.floor_plans) >= MAX_FLOOR_PLANS:
        raise HTTPException(status_code=400, detail=f"A listing can have up to {MAX_FLOOR_PLANS} floor plans")
    filename = _store(_clean_photo(file)) if file else None
    prop.floor_plans.append(
        models.FloorPlan(bedrooms=bedrooms, area_sqft=area_sqft, price=price, filename=filename)
    )
    _changed(prop, db, tasks)
    return _saved(prop, db)


@router.delete("/{property_id}/floor-plans/{plan_id}", response_model=schemas.SellerPropertyOut)
def delete_floor_plan(
    property_id: int,
    plan_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(seller_only),
):
    prop = _my_listing(property_id, db, current_user)
    plan = next((p for p in prop.floor_plans if p.plan_id == plan_id), None)
    if not plan:
        raise HTTPException(status_code=404, detail="Floor plan not found")
    prop.floor_plans.remove(plan)
    result = _saved(prop, db)
    if plan.filename:
        (Path(UPLOAD_DIR) / plan.filename).unlink(missing_ok=True)
    return result
