import io
from datetime import datetime, timedelta, timezone

from PIL import Image

from conftest import post_listing

SALE = {
    "listing_type": "sale", "city": "Pune", "bhk": 2, "area_sqft": 1000, "property_type": "apartment",
    "sale_detail": {"sale_price": 5000000},
}


def photo(size=(3000, 2000), fmt="JPEG", **save):
    out = io.BytesIO()
    Image.new("RGB", size, "teal").save(out, fmt, **save)
    return ("files", (f"p.{fmt.lower()}", out.getvalue()))


def request_call(buyer, prop):
    return buyer.post(f"/properties/{prop}/interest", json={"name": "Ravi", "phone": "9876543210"})


def total(client, **params):
    return client.get("/properties", params=params).json()["total"]


def mine(seller):
    return seller.get("/seller/properties").json()[0]


def test_listing_is_hidden_until_approved(client, account):
    admin, agent = account("admin", "root"), account("agent", "a")
    seller, buyer, other = account("seller", "s"), account("buyer", "b"), account("seller", "s2")
    prop = post_listing(seller, SALE, live=False)

    assert total(client) == 0
    assert client.get("/properties/cities").json() == []
    assert client.get(f"/properties/{prop}").status_code == 404
    assert other.get(f"/properties/{prop}").status_code == 404
    assert seller.get(f"/properties/{prop}").status_code == 200
    assert request_call(buyer, prop).status_code == 404
    assert buyer.put(f"/buyer/shortlist/{prop}").status_code == 404

    url = f"/admin/listings/{prop}/review"
    assert seller.post(url, json={"approve": True}).status_code == 403
    assert admin.post(url, json={"approve": False}).status_code == 422
    assert admin.post(url, json={"approve": False, "note": "Add photos"}).status_code == 200
    assert (mine(seller)["review_status"], mine(seller)["review_note"]) == ("rejected", "Add photos")
    assert admin.get("/admin/listings").json() == []

    assert seller.post(f"/seller/properties/{prop}/relist").status_code == 200
    assert [x["property_id"] for x in admin.get("/admin/listings").json()] == [prop]
    assert admin.post(url, json={"approve": True}).status_code == 200
    assert total(client) == 1
    assert [x["property_id"] for x in agent.get("/agent/properties").json()] == [prop]


def test_edit_rules(client, account):
    seller, other = account("seller", "s"), account("seller", "s2")
    prop = post_listing(seller, SALE)
    url = f"/seller/properties/{prop}"
    assert mine(seller)["sale_detail"]["price_per_sqft"] == 5000

    cheaper = {**SALE, "sale_detail": {"sale_price": 4000000}}
    edited = seller.put(url, json=cheaper).json()
    assert (edited["review_status"], edited["sale_detail"]["price_per_sqft"]) == ("live", 4000)
    assert seller.put(url, json={**cheaper, "city": "Mumbai"}).json()["review_status"] == "pending"

    assert other.put(url, json=cheaper).status_code == 404
    assert seller.put(url, json={**SALE, "bhk": 0}).status_code == 422
    rent = {"listing_type": "rent", "city": "Pune", "rental_detail": {"monthly_rent": 1}}
    assert seller.put(url, json=rent).status_code == 400


def test_withdraw_rejects_leads_and_buyer_can_ask_again(client, account):
    agent, seller, buyer = account("agent", "a"), account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller, SALE)
    request_call(buyer, prop)
    assert mine(seller)["open_leads"] == 1

    assert seller.post(f"/seller/properties/{prop}/withdraw").json()["open_leads"] == 0
    assert total(client) == 0
    assert agent.get("/agent/interests").json() == []
    assert buyer.get("/buyer/interests").json()[0]["status"] == "rejected"

    from app import models
    from app.database import SessionLocal
    with SessionLocal() as db:
        db.get(models.Property, prop).review_status = models.ReviewStatus.live
        db.commit()
    assert request_call(buyer, prop).status_code == 201
    assert len(agent.get("/agent/interests").json()) == 1
    assert {i["status"] for i in buyer.get("/buyer/interests").json()} == {"pending", "rejected"}
    assert request_call(buyer, prop).status_code == 400


def test_photos(client, account):
    seller, other = account("seller", "s"), account("seller", "s2")
    prop = post_listing(seller, SALE)
    url = f"/seller/properties/{prop}/photos"

    exif = Image.Exif()
    exif[0x010E] = "secret place"
    result = seller.post(url, files=[photo(exif=exif), photo(fmt="PNG"), photo(fmt="WEBP")])
    assert result.status_code == 201, result.text
    assert result.json()["review_status"] == "pending"
    photos = result.json()["photos"]
    assert len(photos) == 3

    served = client.get(photos[0]["url"])
    image = Image.open(io.BytesIO(served.content))
    assert (image.format, max(image.size), len(image.getexif())) == ("JPEG", 1600, 0)

    assert other.post(url, files=[photo()]).status_code == 404
    svg = ("files", ("x.jpg", b"<svg onload='alert(1)'/>"))
    assert seller.post(url, files=[photo((9, 9)), svg]).status_code == 400
    assert seller.post(url, files=[("files", ("big.jpg", b"x" * (8 * 1024 * 1024 + 1)))]).status_code == 400
    assert seller.post(url, files=[photo((9, 9))] * 8).status_code == 400
    assert len(mine(seller)["photos"]) == 3

    left = seller.delete(f"{url}/{photos[0]['photo_id']}").json()["photos"]
    assert left == photos[1:]
    assert client.get(photos[0]["url"]).status_code == 404


def test_lead_status_and_site_visit(account):
    agent, other = account("agent", "a"), account("agent", "a2")
    seller, buyer = account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller, SALE)
    lead = request_call(buyer, prop).json()["interest_id"]
    agent_url, buyer_url = f"/agent/interests/{lead}", f"/buyer/interests/{lead}/visit"

    assert other.patch(agent_url, json={"status": "contacted"}).status_code == 404
    assert agent.patch(agent_url, json={"status": "closed"}).status_code == 422
    assert agent.patch(agent_url, json={"status": "contacted"}).json()["status"] == "contacted"
    assert len(agent.get("/agent/interests").json()) == 1

    assert agent.patch(f"{agent_url}/visit", json={"status": "confirmed"}).status_code == 400
    ist = timezone(timedelta(hours=5, minutes=30))
    when = (datetime.now(ist) + timedelta(days=2)).replace(microsecond=0)
    assert buyer.put(buyer_url, json={"visit_at": (when - timedelta(days=3)).isoformat()}).status_code == 400
    asked = buyer.put(buyer_url, json={"visit_at": when.isoformat()}).json()
    assert asked["visit_status"] == "requested"
    assert datetime.fromisoformat(asked["visit_at"]) == when
    assert agent.patch(f"{agent_url}/visit", json={"status": "confirmed"}).json()["visit_status"] == "confirmed"
    # A new time needs confirming again.
    assert buyer.put(buyer_url, json={"visit_at": (when + timedelta(days=1)).isoformat()}).json()["visit_status"] == "requested"

    assert agent.patch(agent_url, json={"status": "rejected"}).status_code == 422
    assert agent.patch(agent_url, json={"status": "rejected", "reason": "Budget too low"}).status_code == 200
    assert agent.get("/agent/interests").json() == []
    assert buyer.put(buyer_url, json={"visit_at": when.isoformat()}).status_code == 400


def test_shortlist(account):
    seller, buyer, other = account("seller", "s"), account("buyer", "b"), account("buyer", "b2")
    prop = post_listing(seller, SALE)
    for _ in range(2):
        assert buyer.put(f"/buyer/shortlist/{prop}").status_code == 204
    assert [p["property_id"] for p in buyer.get("/buyer/shortlist").json()] == [prop]
    assert other.get("/buyer/shortlist").json() == []
    assert buyer.delete(f"/buyer/shortlist/{prop}").status_code == 204
    assert buyer.get("/buyer/shortlist").json() == []


def test_sort_and_pages(client, account):
    seller = account("seller", "s")
    ids = [
        post_listing(seller, {**SALE, "area_sqft": area, "sale_detail": {"sale_price": price}})
        for price, area in [(300, 10), (100, 30), (200, 20)]
    ]

    def page(**params):
        return [p["property_id"] for p in client.get("/properties", params=params).json()["items"]]

    assert page() == ids[::-1]
    assert page(sort="area") == [ids[1], ids[2], ids[0]]
    assert page(sort="price_low", listing_type="sale") == [ids[1], ids[2], ids[0]]
    assert page(sort="price_high", listing_type="sale", price_max=250) == [ids[2], ids[1]]
    assert client.get("/properties", params={"sort": "price_low"}).status_code == 400
    assert page(page=1, page_size=2) + page(page=2, page_size=2) == ids[::-1]
    assert total(client, page_size=2) == 3


def test_rejected_buyers_are_kept_with_a_reason(account):
    admin, agent, other = account("admin", "root"), account("agent", "a"), account("agent", "a2")
    seller, b1, b2, b3 = account("seller", "s"), account("buyer", "b1"), account("buyer", "b2"), account("buyer", "b3")
    prop = post_listing(seller, SALE)
    lead = request_call(b1, prop).json()["interest_id"]
    agent.patch(f"/agent/interests/{lead}", json={"status": "rejected", "reason": "Budget too low"})
    # Asking again must not wipe the earlier reason.
    request_call(b1, prop)
    request_call(b2, prop)
    agent.post("/agent/transactions", json={"property_id": prop, "buyer_id": b2.id, "final_price": 5})

    mine = agent.get("/agent/interests/rejected").json()
    assert [r["close_reason"] for r in mine] == ["Property sold to another buyer", "Budget too low"]
    assert (mine[1]["contact_name"], mine[1]["contact_phone"]) == ("Ravi", "9876543210")
    assert other.get("/agent/interests/rejected").json() == []
    full = admin.get("/admin/interests/rejected").json()
    assert (full[1]["agent"]["name"], full[1]["buyer"]["email"]) == ("a", b1.email)
    assert "close_reason" not in b1.get("/buyer/interests").json()[0]


def test_page_details_and_floor_plans(client, account):
    seller = account("seller", "s")
    details = {
        "project_name": "Lake View", "highlights": ["Near metro"], "amenities": ["Lift"], "no_brokerage": True,
        "possession_status": "ready", "possession_date": "2025-10-01", "rera_number": " ",
    }
    prop = post_listing(seller, {**SALE, **details})
    page = client.get(f"/properties/{prop}").json()
    assert {k: page[k] for k in details} == {**details, "rera_number": None}
    assert page["posted_by"] == "s"

    url = f"/seller/properties/{prop}"
    assert seller.put(url, json={**SALE, **details, "address": ""}).json()["review_status"] == "live"
    assert seller.put(url, json={**SALE, "highlights": ["x"] * 6}).status_code == 422

    plan = {"bedrooms": 3, "area_sqft": 1577.5, "price": 7095000}
    assert seller.post(f"{url}/floor-plans", data={**plan, "price": 0}).status_code == 422
    with_image = seller.post(f"{url}/floor-plans", data=plan, files=[("file", photo()[1])])
    assert with_image.status_code == 201, with_image.text
    assert with_image.json()["review_status"] == "pending"
    saved = seller.post(f"{url}/floor-plans", data=plan).json()["floor_plans"]
    assert client.get(saved[0]["url"]).status_code == 200
    assert saved[1]["url"] is None
    assert len(seller.delete(f"{url}/floor-plans/{saved[0]['plan_id']}").json()["floor_plans"]) == 1
    assert client.get(saved[0]["url"]).status_code == 404


def test_similar_properties(client, account):
    seller = account("seller", "s")
    here = {**SALE, "locality": "Kothrud"}
    prop = post_listing(seller, here)
    far = post_listing(seller, {**SALE, "locality": "Wakad"})
    near = post_listing(seller, here)
    post_listing(seller, {**here, "city": "Mumbai"})
    post_listing(seller, here, live=False)
    assert [p["property_id"] for p in client.get(f"/properties/{prop}/similar").json()] == [near, far]


def test_locality_reviews(client, account):
    seller, b1, b2 = account("seller", "s"), account("buyer", "b1"), account("buyer", "b2")
    agent, admin = account("agent", "a"), account("admin", "root")
    post_listing(seller, {**SALE, "locality": "Kothrud"})
    where = {"city": "Pune", "locality": "Kothrud"}
    empty = client.get("/localities", params=where).json()
    assert (empty["rating"], empty["reviews"], empty["listings_for_sale"], empty["avg_price_per_sqft"]) == (None, [], 1, 5000)

    marks = {"connectivity": 5, "lifestyle": 4, "safety": 4, "green_area": 3}
    body = {"city": "pune", "locality": "kothrud", **marks, "likes": ["Good roads"], "comment": "Nice"}
    assert client.post("/localities/reviews", json=body).status_code == 401
    assert agent.post("/localities/reviews", json=body).status_code == 403
    assert b1.post("/localities/reviews", json={**body, "safety": 6}).status_code == 422
    assert b1.post("/localities/reviews", json={**body, "locality": "Nowhere"}).status_code == 404
    first = b1.post("/localities/reviews", json=body).json()["review_id"]
    assert b1.post("/localities/reviews", json={**body, "comment": "Still nice"}).json()["review_id"] == first
    b2.post("/localities/reviews", json={**body, **dict.fromkeys(marks, 2), "likes": [], "dislikes": ["Traffic"]})

    got = client.get("/localities", params=where).json()
    assert (got["rating"], got["features"]["connectivity"], got["stars"]) == (3.0, 3.5, {"2": 1, "4": 1})
    assert (got["likes"], got["dislikes"]) == ([{"tag": "Good roads", "count": 1}], [{"tag": "Traffic", "count": 1}])
    assert b2.delete(f"/localities/reviews/{first}").status_code == 403
    assert admin.delete(f"/localities/reviews/{first}").status_code == 204
    assert len(client.get("/localities", params=where).json()["reviews"]) == 1
