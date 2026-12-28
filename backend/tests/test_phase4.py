from datetime import datetime, timedelta

import pytest
from conftest import PASSWORD, post_listing

from app import freshness, mailer, models
from app.database import SessionLocal
from app.routers import auth_router


def sale(**kw):
    return {"listing_type": "sale", "city": "Pune", "locality": "Wakad", "property_type": "apartment", "bhk": 2,
            "area_sqft": 1000, "sale_detail": {"sale_price": 5e6}, **kw}


@pytest.fixture
def emails(monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "send", lambda to, subject, body: sent.append((to, body)))
    monkeypatch.setattr(auth_router, "_resets", auth_router.defaultdict(list))
    return sent


def news(who):
    return [n["text"] for n in who.get("/notifications").json()["items"]]


def call(buyer, prop):
    response = buyer.post(f"/properties/{prop}/interest", json={"name": "Asha", "phone": "9876543210"})
    assert response.status_code == 201, response.text
    return response.json()["interest_id"]


def test_everyone_hears_about_their_part(client, account, emails):
    admin, agent, seller = account("admin", "root"), account("agent", "a"), account("seller", "s")
    asha, ravi = account("buyer", "asha"), account("buyer", "ravi")

    prop = post_listing(seller, sale(), live=False)
    assert news(admin) == ["New listing to approve: 2 BHK apartment in Wakad, Pune."]
    admin.post(f"/admin/listings/{prop}/review", json={"approve": False, "note": "Add photos"})
    assert "Add photos" in news(seller)[0]
    seller.post(f"/seller/properties/{prop}/relist")
    assert news(admin)[0].startswith("Listing to approve again")
    admin.post(f"/admin/listings/{prop}/review", json={"approve": True})
    assert "approved and live" in news(seller)[0]
    assert news(agent) == ["New listing for you: 2 BHK apartment in Wakad, Pune."]

    lead = call(asha, prop)
    call(ravi, prop)
    assert news(agent)[1].startswith("Asha asked for a call")
    when = (datetime.utcnow() + timedelta(days=2)).isoformat() + "Z"
    asha.put(f"/buyer/interests/{lead}/visit", json={"visit_at": when})
    assert "asks to visit" in news(agent)[0]
    agent.patch(f"/agent/interests/{lead}/visit", json={"status": "confirmed"})
    assert "is confirmed" in news(asha)[0]
    agent.post("/agent/transactions", json={"property_id": prop, "buyer_id": asha.id, "final_price": 5e6})
    assert "is complete" in news(asha)[0] and "no longer available" in news(ravi)[0] and "is now sold" in news(seller)[0]
    assert len([to for to, _ in emails if to == agent.email]) == len(news(agent)) == 4


def test_reading_notifications(client, account, emails):
    admin, seller = account("admin", "root"), account("seller", "s")
    for _ in range(3):
        post_listing(seller, sale(), live=False)
    first = admin.get("/notifications").json()
    assert first["unread"] == 3
    post_listing(seller, sale(), live=False)  # arrives while the list is open
    admin.post("/notifications/read", params={"up_to": first["items"][0]["notification_id"]})
    assert admin.get("/notifications").json()["unread"] == 1
    assert seller.get("/notifications").json() == {"unread": 0, "items": []}
    assert client.get("/notifications").status_code == 401


def test_a_failed_request_tells_nobody(client, account, emails):
    agent, seller, buyer = account("agent", "a"), account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller, sale())
    call(buyer, prop)
    assert buyer.post(f"/properties/{prop}/interest", json={"name": "A", "phone": "9876543210"}).status_code == 400
    assert len(news(agent)) == 1 and len(emails) == 1


def test_forgot_password(client, account, emails):
    buyer = account("buyer", "b")
    forgot = lambda email: client.post("/auth/forgot-password", json={"email": email}).status_code
    login = lambda password: client.post("/auth/login", json={"email": buyer.email, "password": password}).status_code
    reset = lambda token: client.post("/auth/reset-password", json={"token": token, "new_password": "new-password"}).status_code

    assert forgot("nobody@example.com") == forgot(buyer.email) == 204  # the answer gives nothing away
    [(to, body)] = emails
    token = body.split("/reset-password#")[1].split()[0]
    assert to == buyer.email
    assert client.get("/buyer/interests", headers={"Authorization": f"Bearer {token}"}).status_code == 401  # not a login
    old_login = buyer._headers["Authorization"].split()[1]
    assert reset(old_login) == 400 and reset("rubbish") == 400
    assert reset(token) == 204
    assert (login(PASSWORD), login("new-password")) == (401, 200)
    assert reset(token) == 400  # works once
    assert buyer.get("/buyer/interests").status_code == 401  # old logins end
    for _ in range(5):
        forgot(buyer.email)
    assert len(emails) == auth_router.RESETS_PER_HOUR


def test_change_password(client, account):
    buyer = account("buyer", "b")
    change = lambda current, new: buyer.post("/auth/change-password", json={"current_password": current, "new_password": new})
    assert change("wrong-one", "new-password").status_code == 400
    assert change(PASSWORD, "short").status_code == 422
    token = change(PASSWORD, "new-password").json()["access_token"]
    assert buyer.get("/buyer/interests").status_code == 401
    assert client.get("/buyer/interests", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def age(prop, **days):
    with SessionLocal() as db:
        for field, n in days.items():
            setattr(db.get(models.Property, prop), field, datetime.utcnow() - timedelta(days=n))
        db.commit()


def test_still_available(client, account, emails):
    account("agent", "a")
    seller = account("seller", "s")
    fresh, old = post_listing(seller, sale()), post_listing(seller, sale())
    shown = lambda: {p["property_id"] for p in client.get("/properties").json()["items"]}
    status = lambda: next(p for p in seller.get("/seller/properties").json() if p["property_id"] == old)

    age(old, confirmed_at=100)  # even after a long gap, the seller is asked before anything is hidden
    assert freshness.check() == (1, 0) and freshness.check() == (0, 0)
    assert "still available?" in news(seller)[0] and len(emails) == 1
    assert shown() == {fresh, old} and status()["reminded_at"]
    age(old, reminded_at=8)
    assert freshness.check() == (0, 1)
    assert shown() == {fresh} and status()["review_status"] == "expired"
    assert client.get(f"/properties/{old}").status_code == 404

    assert seller.post(f"/seller/properties/{old}/confirm").json()["review_status"] == "live"
    assert shown() == {fresh, old} and not status()["reminded_at"] and freshness.check() == (0, 0)
    assert account("seller", "other").post(f"/seller/properties/{old}/confirm").status_code == 404

    # Changing only the price also says it is still for sale.
    age(old, confirmed_at=40, reminded_at=8)
    freshness.check()
    seller.put(f"/seller/properties/{old}", json=sale(sale_detail={"sale_price": 4e6}))
    assert shown() == {fresh, old}
    seller.post(f"/seller/properties/{old}/withdraw")
    assert seller.post(f"/seller/properties/{old}/confirm").status_code == 400


def test_reports(client, account, emails):
    admin, seller, a, b = account("admin", "root"), account("seller", "s"), account("buyer", "a"), account("buyer", "b")
    prop = post_listing(seller, sale())
    report = lambda who, **kw: who.post(f"/properties/{prop}/report", json={"reason": "sold", **kw}).status_code
    decide = lambda n, **kw: admin.post(f"/admin/reports/{n}/resolve", json=kw).status_code

    assert client.post(f"/properties/{prop}/report", json={"reason": "sold"}).status_code == 401
    assert report(seller) == 400 and report(a, reason="other") == 422
    assert report(a) == 204 and report(a) == 400 and report(b, reason="other", details="Fake address") == 204
    assert "reported" in news(admin)[0]
    first, second = admin.get("/admin/reports").json()
    assert (second["details"], second["user"]["email"], first["property"]["owner"]["email"]) == ("Fake address", b.email, seller.email)
    assert a.get("/admin/reports").status_code == 403

    assert decide(first["report_id"], take_down=False) == 204
    assert client.get(f"/properties/{prop}").status_code == 200
    assert report(a) == 204  # a new report is fine once the old one is closed
    assert decide(second["report_id"], take_down=True) == 422
    assert decide(second["report_id"], take_down=True, note="Fix the address") == 204
    assert admin.get("/admin/reports").json() == []  # every report on it is closed
    assert client.get(f"/properties/{prop}").status_code == 404 and "Fix the address" in news(seller)[0]


def test_mail_failures_stay_quiet(monkeypatch):
    monkeypatch.setattr(mailer, "SMTP_HOST", "127.0.0.1")
    monkeypatch.setattr(mailer, "SMTP_PORT", 9)
    monkeypatch.setattr(mailer, "MAIL_FROM", "a@example.com")
    mailer.send("b@example.com", "Hi", "Hello")
