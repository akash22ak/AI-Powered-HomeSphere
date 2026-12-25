"""
Search by meaning: a vector for each live listing, compared with what someone wishes for.

    python -m app.matching      fills in the listings that don't have one yet (safe to re-run)
"""
import hashlib
import logging
from array import array
from operator import mul
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from . import ai, models
from .database import SessionLocal

log = logging.getLogger(__name__)
# BATCH = 8
BATCH = 2


def listing_text(p: models.Property) -> str:
    """What the listing says about itself. No address, names or RERA number."""
    kind = (p.property_type or "property").replace("_", " ")
    rent = p.rental_detail
    parts = [
        f"{f'{p.bhk} BHK ' if p.bhk else ''}{kind} for {p.listing_type.value} in {p.locality or ''} {p.city}".replace("  ", " "),
        p.project_name,
        rent and rent.furnishing_status and rent.furnishing_status.replace("_", " "),
        {"ready": "Ready to move", "under_construction": "Under construction"}.get(p.possession_status),
        p.no_brokerage and "No brokerage",
        "; ".join(p.highlights or []),
        p.amenities and "Amenities: " + ", ".join(p.amenities),
        p.description,
    ]
    return ". ".join(part for part in parts if part)[:6000]


def refresh(property_ids: Optional[Iterable[int]] = None, progress=None) -> int:
    """Brings the vectors of these live listings (or all) up to date. Returns how many changed."""
    if not ai.can_match():
        return 0
    with SessionLocal() as db:
        query = db.query(models.Property).filter(models.Property.review_status == models.ReviewStatus.live)
        if property_ids is not None:
            query = query.filter(models.Property.property_id.in_(list(property_ids)))
        saved = dict(db.query(models.ListingVector.property_id, models.ListingVector.digest).all())
        todo = []
        for prop in query.order_by(models.Property.property_id):
            text = listing_text(prop)
            digest = hashlib.sha256(f"{ai.EMBED_MODEL}\n{text}".encode()).hexdigest()
            if saved.get(prop.property_id) != digest:
                todo.append((prop.property_id, digest, text))
        for start in range(0, len(todo), BATCH):
            batch = todo[start:start + BATCH]
            for (property_id, digest, _), vector in zip(batch, ai.embed([text for *_, text in batch])):
                db.merge(models.ListingVector(
                    property_id=property_id, digest=digest, model=ai.EMBED_MODEL, vector=array("f", vector).tobytes()
                ))
            db.commit()  # so stopping halfway keeps what is done
            if progress:
                progress(start + len(batch), len(todo))
        return len(todo)


def refresh_quietly(property_id: int) -> None:
    """After an approval. If it fails, the command above picks the listing up later."""
    try:
        refresh([property_id])
    except ai.AIUnavailable:
        log.warning("Listing %s has no search vector yet", property_id)


def rank(db: Session, property_ids: list[int], wish_vector: tuple[float, ...]) -> list[int]:
    """The same ids, best match first. Listings without a vector keep their order at the end."""
    scores = {}
    for row in db.query(models.ListingVector).filter(
        models.ListingVector.property_id.in_(property_ids), models.ListingVector.model == ai.EMBED_MODEL
    ):
        scores[row.property_id] = sum(map(mul, array("f", row.vector), wish_vector))
    return sorted(property_ids, key=lambda i: -scores.get(i, -2))


if __name__ == "__main__":
    if not ai.can_match():
        raise SystemExit(f"Ollama isn't running at {ai.OLLAMA_URL or '(not set)'}, or it doesn't have {ai.EMBED_MODEL}.")
    try:
        changed = refresh(progress=lambda done, total: print(f"  {done} of {total}", flush=True))
    except ai.AIUnavailable:
        raise SystemExit("Ollama stopped answering. What was done is saved; run this again to finish.")
    print(f"Done. {changed} listings updated.")
