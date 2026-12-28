import io

import pytest
from conftest import PASSWORD, post_listing
from PIL import Image

from app import mailer, models
from app.database import SessionLocal
from app.routers import auth_router
from app.search_words import understand

PUNE = {"Pune": ["Wakad"]}


@pytest.fixture(autouse=True)
def emails(monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "send", lambda to, subject, body: sent.append((to, body)))
    monkeypatch.setattr(auth_router, "_resets", auth_router.defaultdict(list))
    monkeypatch.setattr(auth_router, "_wrong", {})
    return sent


def sale(**kw):
    return {"listing_type": "sale", "city": "Pune", "locality": "Wakad", "property_type": "apartment", "bhk": 2,
            "area_sqft": 1000, "sale_detail": {"sale_price": 5e6}, **kw}


def rent(amount=30000, furnishing=None, **kw):
    return {**sale(**kw), "listing_type": "rent", "sale_detail": None,
            "rental_detail": {"monthly_rent": amount, "furnishing_status": furnishing}}


def news(who):
    return [n["text"] for n in who.get("/notifications").json()["items"]]


def call(buyer, prop):
    response = buyer.post(f"/properties/{prop}/interest", json={"name": "Asha", "phone": "9876543210"})
    assert response.status_code == 201, response.text
    return response.json()["interest_id"]


def signup(client, **kw):
    return client.post("/auth/signup", json={
        "role": "buyer", "name": "Asha", "email": "asha@x.com", "phone": "98765 43210", "password": PASSWORD, **kw,
    })


def login(client, email, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


# ---------- Fixes ----------

def test_no_deal_on_a_listing_that_is_not_approved(client, account):
    admin, agent, seller, buyer = account("admin", "root"), account("agent", "a"), account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller, sale())
    lead = call(buyer, prop)
    buyer.post(f"/properties/{prop}/report", json={"reason": "fake"})
    report = admin.get("/admin/reports").json()[0]["report_id"]
    admin.post(f"/admin/reports/{report}/resolve", json={"take_down": True, "reply": "Fake"})

    deal = {"property_id": prop, "buyer_id": buyer.id, "final_price": 5e6}
    assert agent.post("/agent/transactions", json=deal).status_code == 400
    assert buyer.put(f"/buyer/interests/{lead}/visit", json={"visit_at": "2099-01-01T10:00:00Z"}).json()["detail"] == "This property was taken down"
    seller.post(f"/seller/properties/{prop}/relist")  # waiting for approval isn't enough
    assert agent.post("/agent/transactions", json=deal).status_code == 400
    admin.post(f"/admin/listings/{prop}/review", json={"approve": True})
    assert agent.post("/agent/transactions", json=deal).status_code == 201


def test_capitals_in_an_email_do_not_matter(client, account, emails):
    assert signup(client, email="Asha@X.com").json()["email"] == "asha@x.com"
    assert signup(client, email="ASHA@x.com").status_code == 400
    assert login(client, "aSHA@x.com").status_code == 200
    admin = account("admin", "root")
    agent = {"role": "agent", "name": "A", "email": "Asha@x.com", "password": PASSWORD}
    assert admin.post("/admin/agents", json=agent).status_code == 400

    with SessionLocal() as db:  # two accounts from before
        db.add(models.User(role="buyer", name="Old", email="ASHA@x.com", password_hash=auth_router.auth.hash_password("old-password")))
        db.commit()
    assert login(client, "asha@x.com", "old-password").json()["user"]["name"] == "Old"
    assert login(client, "asha@x.com").json()["user"]["name"] == "Asha"
    client.post("/auth/forgot-password", json={"email": "Asha@x.com"})
    assert sorted(to for to, _ in emails) == ["ASHA@x.com", "asha@x.com"]


@pytest.mark.parametrize("wrong", [
    {"name": "  "}, {"name": "n" * 121}, {"phone": "hello"}, {"phone": "9" * 30}, {"email": f"{'a' * 60}@{'b' * 60}.{'c' * 60}.com"},
])
def test_signup_checks_what_is_typed(client, wrong):
    assert signup(client, **wrong).status_code == 422


def test_signup_tidies_the_phone(client):
    assert signup(client, name=" Asha ").json() | {"user_id": 0} == {
        "user_id": 0, "role": "buyer", "name": "Asha", "email": "asha@x.com", "phone": "9876543210",
    }


def test_listing_choices_are_checked(client, account):
    seller = account("seller", "s")
    assert seller.post("/properties", json=sale(property_type="x" * 80)).status_code == 422
    assert seller.post("/properties", json=rent(furnishing="x" * 80)).status_code == 422
    assert seller.post("/properties", json=sale(property_type="")).status_code == 201


def test_password_guessing_is_stopped(client, account, emails, monkeypatch):
    asha, ravi = account("buyer", "asha"), account("buyer", "ravi")
    for _ in range(9):
        assert login(client, asha.email, "nope").status_code == 401
    assert login(client, asha.email).status_code == 200  # a right one starts the count again
    for _ in range(10):
        assert login(client, asha.email.upper(), "nope").status_code == 401
    assert login(client, asha.email).status_code == 429
    assert login(client, ravi.email).status_code == 200  # nobody else is held up
    assert asha.get("/notifications").status_code == 200  # nor someone already logged in

    client.post("/auth/forgot-password", json={"email": asha.email})
    token = emails[-1][1].split("#")[1].split()[0]
    client.post("/auth/reset-password", json={"token": token, "new_password": "new-password"})
    assert login(client, asha.email, "new-password").status_code == 200

    for _ in range(11):
        last = login(client, ravi.email, "nope")
    assert last.status_code == 429
    later = auth_router.time.monotonic() + 15 * 60 + 1
    monkeypatch.setattr(auth_router.time, "monotonic", lambda: later)
    assert login(client, ravi.email).status_code == 200
    assert not auth_router._wrong


# ---------- More filters ----------

def test_more_filters(client, account):
    seller = account("seller", "s")
    a = post_listing(seller, sale(area_sqft=800, amenities=["Lift", "Children's Play Area"], possession_status="ready", no_brokerage=True))
    b = post_listing(seller, sale(area_sqft=1500, amenities=["Lift", "Car Parking"], possession_status="under_construction"))
    c = post_listing(seller, rent(furnishing="furnished", amenities=["Lifts"]))
    d = post_listing(seller, rent(furnishing="semi_furnished", area_sqft=None))
    photo = io.BytesIO()
    Image.new("RGB", (50, 50)).save(photo, "PNG")
    seller.post(f"/seller/properties/{b}/photos", files={"files": ("a.png", photo.getvalue(), "image/png")})
    with SessionLocal() as db:
        db.get(models.Property, b).review_status = models.ReviewStatus.live
        db.commit()

    def ids(**params):
        response = client.get("/properties", params=params)
        assert response.status_code == 200, response.text
        found = {p["property_id"] for p in response.json()["items"]}
        assert response.json()["total"] == len(found)
        return found

    assert ids() == {a, b, c, d}
    assert ids(area_min=1000) == {b, c}
    assert ids(area_min=700, area_max=1000) == {a, c}
    assert ids(amenities="Lift") == {a, b}
    assert ids(amenities="Lift, Car Parking") == {b}
    assert ids(amenities="Children's Play Area") == {a}
    assert ids(amenities="%") == set()
    assert ids(possession="ready") == {a}
    assert ids(no_brokerage=True) == {a}
    assert ids(with_photos="true") == {b}
    assert ids(furnishing="furnished") == {c}
    assert ids(furnishing="semi_furnished", listing_type="rent", price_max=30000, sort="price_low") == {d}
    assert ids(listing_type="sale", price_min=1, sort="price_high", amenities="Lift", page_size=50) == {a, b}
    assert client.get("/properties", params={"furnishing": "nice"}).status_code == 422
    assert client.get("/properties", params={"price_max": 5}).status_code == 400
    assert client.get("/properties", params={"sort": "price_low"}).status_code == 400


@pytest.mark.parametrize("text, expected", [
    ("fully furnished 2 bhk for rent in wakad", {"furnishing": "furnished", "wishes": []}),
    ("semi-furnished flat on rent in pune", {"furnishing": "semi_furnished", "wishes": []}),
    ("unfurnished flat pune under 30k", {"furnishing": "unfurnished", "listing_type": "rent", "wishes": []}),
    ("furnished flat to buy in pune", {"furnishing": None, "wishes": ["furnished"]}),
    ("ready to move 3 bhk in pune without brokerage", {"possession": "ready", "no_brokerage": True, "bhk": 3, "wishes": []}),
    ("ready to move in flats", {"possession": "ready", "property_type": "apartment", "wishes": []}),
])
def test_sentences_use_the_new_filters(text, expected):
    found = understand(text, PUNE).model_dump()
    assert {key: found[key] for key in expected} == expected


# ---------- Saved searches ----------

def test_saved_search_alerts_once_for_a_new_listing(client, account, emails):
    admin, seller = account("admin", "root"), account("seller", "s")
    asha, ravi = account("buyer", "asha"), account("buyer", "ravi")
    old = post_listing(seller, rent())
    with SessionLocal() as db:
        db.get(models.Property, old).first_live_at = models.datetime.utcnow()
        db.commit()

    wakad = {"q": "Wakad, Pune", "listing_type": "rent", "bhk": 2, "price_max": 50000}
    saved = asha.post("/buyer/searches", json={**wakad, "city": "", "no_brokerage": False})
    assert saved.status_code == 201 and saved.json()["filters"] == wakad
    assert asha.post("/buyer/searches", json={"q": "Pune"}).status_code == 201  # two that fit, one alert
    ravi.post("/buyer/searches", json={**wakad, "price_max": 20000})

    def approve(prop):
        assert admin.post(f"/admin/listings/{prop}/review", json={"approve": True}).status_code == 200

    new = post_listing(seller, rent(45000), live=False)
    assert news(asha) == []  # not before it is approved
    approve(new)
    text = "New for a search you saved: 2 BHK apartment in Wakad, Pune, ₹45000 a month."
    assert news(asha) == [text] and news(ravi) == []
    assert asha.get("/notifications").json()["items"][0]["link"] == f"/property/{new}"
    assert len([body for to, body in emails if to == asha.email and text in body]) == 1

    # An approval after an edit is not news, for this one or for one that was there before.
    for prop in (new, old):
        seller.put(f"/seller/properties/{prop}", json=rent(45000, description="Edited"))
        approve(prop)
    assert len(news(asha)) == 1

    for search in asha.get("/buyer/searches").json():
        ravi.delete(f"/buyer/searches/{search['search_id']}")  # not theirs
        assert len(asha.get("/buyer/searches").json()) > 0
        asha.delete(f"/buyer/searches/{search['search_id']}")
    assert asha.get("/buyer/searches").json() == []
    approve(post_listing(seller, rent(), live=False))
    assert len(news(asha)) == 1


def test_what_can_be_saved(client, account, monkeypatch):
    buyer = account("buyer", "b")
    save = lambda **filters: buyer.post("/buyer/searches", json=filters).status_code
    assert save() == save(listing_type="sale") == 400  # would mean every new listing
    assert save(q="Pune", price_max=5) == 400
    assert save(furnishing="nice") == 422
    assert save(q="Pune") == 201 and save(q=" Pune ") == 400  # saved already
    monkeypatch.setattr("app.routers.buyer_router.MAX_SEARCHES", 1)
    assert save(q="Mumbai") == 400
    assert account("seller", "s").post("/buyer/searches", json={"q": "Pune"}).status_code == 403


# ---------- Blocked users ----------

def test_blocking_a_seller(client, account, emails):
    admin, agent, seller = account("admin", "root"), account("agent", "a"), account("seller", "s")
    asha, ravi = account("buyer", "asha"), account("buyer", "ravi")
    live, waiting = post_listing(seller, sale()), post_listing(seller, sale(), live=False)
    sold, withdrawn = post_listing(seller, sale()), post_listing(seller, sale())
    call(asha, sold)
    agent.post("/agent/transactions", json={"property_id": sold, "buyer_id": asha.id, "final_price": 5e6})
    seller.post(f"/seller/properties/{withdrawn}/withdraw")
    call(asha, live)
    ravi.post(f"/properties/{live}/report", json={"reason": "fake"})
    emails.clear()

    assert [(u["name"], u["open_listings"]) for u in admin.get("/admin/users", params={"q": "S@EXAMPLE"}).json()] == [("s", 2)]
    assert admin.post(f"/admin/users/{seller.id}/block", json={"reason": " "}).status_code == 422
    blocked = admin.post(f"/admin/users/{seller.id}/block", json={"reason": "Fake listings"})
    assert blocked.json()["open_listings"] == 0 and blocked.json()["block_reason"] == "Fake listings"
    assert admin.post(f"/admin/users/{seller.id}/block", json={"reason": "Again"}).status_code == 400

    assert seller.get("/seller/properties").status_code == 401  # logged out at once
    assert login(client, seller.email).json()["detail"] == "This account has been blocked. Reason: Fake listings"
    assert login(client, seller.email, "nope").status_code == 401  # a stranger learns nothing
    client.post("/auth/forgot-password", json={"email": seller.email})
    assert [body.count("Fake listings") for to, body in emails if to == seller.email] == [1]

    assert client.get(f"/properties/{live}").status_code == 404
    assert admin.get("/admin/listings").json() == [] and admin.get("/admin/reports").json() == []
    assert {p["property_id"] for p in admin.get("/admin/listings/taken-down").json()} == {live, waiting, withdrawn}
    assert "was taken down: Fake listings" in news(asha)[0]
    assert "We took it down: Fake listings" in news(ravi)[0]
    assert news(agent)[0] == "The listings of s that you look after were taken down: Fake listings"
    assert len(asha.get("/buyer/transactions").json()) == 1  # finished deals stay

    assert [u["user_id"] for u in admin.get("/admin/users", params={"blocked": True}).json()] == [seller.id]
    assert admin.post(f"/admin/users/{seller.id}/unblock").json()["is_active"] is True
    assert admin.post(f"/admin/users/{seller.id}/unblock").status_code == 400
    assert login(client, seller.email).status_code == 200
    assert news(seller)[0].startswith("Your account works again.")
    assert client.get(f"/properties/{live}").status_code == 404  # until it is approved again
    assert seller.post(f"/seller/properties/{live}/relist").json()["review_status"] == "pending"


def test_blocking_a_buyer(client, account):
    admin, agent, seller, buyer = account("admin", "root"), account("agent", "a"), account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller, sale())
    call(buyer, prop)
    buyer.post("/buyer/searches", json={"q": "Pune"})
    assert admin.post(f"/admin/users/{buyer.id}/block", json={"reason": "Spam"}).status_code == 200
    assert agent.get("/agent/interests").json() == []
    assert agent.get("/agent/interests/rejected").json()[0]["close_reason"] == "The buyer's account was blocked"
    assert news(agent)[0] == "The requests of b are closed, as their account was blocked."
    assert client.get(f"/properties/{prop}").status_code == 200
    admin.post(f"/admin/listings/{post_listing(seller, sale(), live=False)}/review", json={"approve": True})
    admin.post(f"/admin/users/{buyer.id}/unblock")
    assert len(news(buyer)) == 1  # no alert while blocked


def test_only_admins_block_and_only_buyers_and_sellers(client, account):
    admin, agent, seller = account("admin", "root"), account("agent", "a"), account("seller", "s")
    for user in (admin, agent):
        assert admin.post(f"/admin/users/{user.id}/block", json={"reason": "x"}).status_code == 404
    assert seller.post(f"/admin/users/{seller.id}/block", json={"reason": "x"}).status_code == 403
    assert seller.get("/admin/users").status_code == 403
    assert {u["name"] for u in admin.get("/admin/users").json()} == {"s"}
