from collections import Counter

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/localities", tags=["localities"])

FEATURES = ("connectivity", "lifestyle", "safety", "green_area")


def _in_locality(model, city: str, locality: str):
    return (func.lower(model.city) == city.strip().lower(), func.lower(model.locality) == locality.strip().lower())


@router.get("", response_model=schemas.LocalityOut)
def get_locality(city: str, locality: str, db: Session = Depends(get_db)):
    live = (
        *_in_locality(models.Property, city, locality),
        models.Property.status == models.PropertyStatus.available,
        models.Property.review_status == models.ReviewStatus.live,
    )
    for_sale, avg_sqft = (
        db.query(func.count(), func.avg(models.SaleDetail.price_per_sqft))
        .select_from(models.Property).join(models.SaleDetail).filter(*live).one()
    )
    for_rent, avg_rent = (
        db.query(func.count(), func.avg(models.RentalDetail.monthly_rent))
        .select_from(models.Property).join(models.RentalDetail).filter(*live).one()
    )

    reviews = (
        db.query(models.LocalityReview)
        .filter(*_in_locality(models.LocalityReview, city, locality))
        .order_by(models.LocalityReview.created_at.desc(), models.LocalityReview.review_id.desc())
        .all()
    )
    result = {
        "listings_for_sale": for_sale, "listings_for_rent": for_rent,
        "avg_price_per_sqft": avg_sqft, "avg_rent": avg_rent, "reviews": reviews,
    }
    if reviews:
        def tags(field):
            counts = Counter(tag for r in reviews for tag in getattr(r, field))
            return [{"tag": tag, "count": count} for tag, count in counts.most_common(8)]

        result.update(
            rating=sum(r.rating for r in reviews) / len(reviews),
            features={f: sum(getattr(r, f) for r in reviews) / len(reviews) for f in FEATURES},
            stars=Counter(int(r.rating + 0.5) for r in reviews),
            likes=tags("likes"),
            dislikes=tags("dislikes"),
        )
    return result


@router.post("/reviews", response_model=schemas.ReviewOut, status_code=status.HTTP_201_CREATED)
def save_review(
    payload: schemas.ReviewCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.buyer, models.UserRole.seller)),
):
    """One review per person per locality; posting again replaces it."""
    place = (
        db.query(models.Property.city, models.Property.locality)
        .filter(
            *_in_locality(models.Property, payload.city, payload.locality),
            models.Property.review_status == models.ReviewStatus.live,
        )
        .first()
    )
    if not place:
        raise HTTPException(status_code=404, detail="There are no listings in this locality yet")

    review = (
        db.query(models.LocalityReview)
        .filter(
            *_in_locality(models.LocalityReview, payload.city, payload.locality),
            models.LocalityReview.user_id == current_user.user_id,
        )
        .first()
    )
    if not review:
        review = models.LocalityReview(user_id=current_user.user_id, city=place.city, locality=place.locality)
        db.add(review)
    for key, value in payload.model_dump(exclude={"city", "locality"}).items():
        setattr(review, key, list(dict.fromkeys(value)) if isinstance(value, list) else value)
    db.commit()
    db.refresh(review)
    return review


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_review(
    review_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)
):
    review = db.get(models.LocalityReview, review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    if current_user.role != models.UserRole.admin and review.user_id != current_user.user_id:
        raise HTTPException(status_code=403, detail="You can only delete your own review")
    db.delete(review)
    db.commit()
