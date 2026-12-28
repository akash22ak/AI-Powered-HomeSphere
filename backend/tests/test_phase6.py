from datetime import datetime, timedelta

from conftest import post_listing

from app import models
from app.database import SessionLocal

SALE = {"listing_type": "sale", "city": "Pune", "locality": "Wakad", "property_type": "apartment", "bhk": 2,
        "area_sqft": 1000, "sale_detail": {"sale_price": 5e6}}


def stats(seller, prop):
    listing = next(p for p in seller.get("/seller/properties").json() if p["property_id"] == prop)
    return {key: listing[key] for key in ("views", "views_week", "shortlisted", "callers", "open_leads")}


def test_views_count_buyers_and_visitors_only(client, account):
    admin, agent, seller = account("admin", "root"), account("agent", "a"), account("seller", "s")
    buyer, other = account("buyer", "b"), account("seller", "other")
    prop, quiet = post_listing(seller, SALE), post_listing(seller, SALE)
    assert stats(seller, prop) == {"views": 0, "views_week": 0, "shortlisted": 0, "callers": 0, "open_leads": 0}

    for who in (client, buyer, other):
        assert who.post(f"/properties/{prop}/view").status_code == 204
    for who in (admin, agent, seller):
        assert who.post(f"/properties/{prop}/view").status_code == 204
    assert stats(seller, prop)["views"] == 3 and stats(seller, quiet)["views"] == 0

    today = datetime.utcnow().date()
    with SessionLocal() as db:
        db.add(models.ListingView(property_id=prop, day=today - timedelta(days=6), views=10))
        db.add(models.ListingView(property_id=prop, day=today - timedelta(days=7), views=100))
        db.commit()
    assert (stats(seller, prop)["views"], stats(seller, prop)["views_week"]) == (113, 13)

    seller.post(f"/seller/properties/{prop}/withdraw")
    assert client.post(f"/properties/{prop}/view").status_code == 404
    assert client.post("/properties/99999/view").status_code == 404
    assert stats(seller, prop)["views"] == 113


def test_shortlists_and_calls(client, account):
    agent, seller, asha, ravi = account("agent", "a"), account("seller", "s"), account("buyer", "asha"), account("buyer", "ravi")
    prop = post_listing(seller, SALE)
    ask = lambda who: who.post(f"/properties/{prop}/interest", json={"name": "A", "phone": "9876543210"}).json()["interest_id"]
    asha.put(f"/buyer/shortlist/{prop}")
    ravi.put(f"/buyer/shortlist/{prop}")
    lead = ask(asha)
    ask(ravi)
    agent.patch(f"/agent/interests/{lead}", json={"status": "rejected", "reason": "Not reachable"})
    assert stats(seller, prop) == {"views": 0, "views_week": 0, "shortlisted": 2, "callers": 2, "open_leads": 1}
    ask(asha)  # the same buyer again
    ravi.delete(f"/buyer/shortlist/{prop}")
    assert stats(seller, prop) == {"views": 0, "views_week": 0, "shortlisted": 1, "callers": 2, "open_leads": 2}

    # Every answer about a listing carries them, and nobody else gets them.
    assert seller.post(f"/seller/properties/{prop}/confirm").json()["callers"] == 2
    assert "views" not in client.get(f"/properties/{prop}").json()
