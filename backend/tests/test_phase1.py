import pytest

SALE = {"listing_type": "sale", "city": "Pune", "bhk": 2, "sale_detail": {"sale_price": 5000000}}
RENT = {"listing_type": "rent", "city": "Pune", "bhk": 6, "rental_detail": {"monthly_rent": 25000}}


def signup(client, **changes):
    body = {"role": "buyer", "name": "New", "email": "new@example.com", "password": "password123", **changes}
    return client.post("/auth/signup", json=body)


def post_listing(seller, listing=SALE):
    response = seller.post("/properties", json=listing)
    assert response.status_code == 201, response.text
    return response.json()["property_id"]


def close(agent, property_id, buyer, price=100):
    return agent.post(
        "/agent/transactions", json={"property_id": property_id, "buyer_id": buyer.id, "final_price": price}
    )


@pytest.mark.parametrize("role,status", [("buyer", 201), ("seller", 201), ("agent", 422), ("admin", 422)])
def test_signup_roles(client, role, status):
    assert signup(client, role=role).status_code == status


def test_signup_rejects_short_password(client):
    assert signup(client, password="short").status_code == 422


def test_new_listing_goes_to_least_loaded_agent_and_lead_reaches_them(account):
    a1, a2 = account("agent", "a1"), account("agent", "a2")
    seller, buyer = account("seller", "s"), account("buyer", "b")
    first, second = post_listing(seller), post_listing(seller)

    assert [p["property_id"] for p in a1.get("/agent/properties").json()] == [first]
    assert [p["property_id"] for p in a2.get("/agent/properties").json()] == [second]

    buyer.post(f"/properties/{second}/interest")
    assert [i["buyer_id"] for i in a2.get("/agent/interests").json()] == [buyer.id]
    assert a1.get("/agent/interests").json() == []


def test_listing_and_lead_from_before_any_agent_are_picked_up(client, account):
    admin, seller, buyer = account("admin", "root"), account("seller", "s"), account("buyer", "b")
    prop = post_listing(seller)
    buyer.post(f"/properties/{prop}/interest")

    body = {"role": "agent", "name": "A", "email": "a@example.com", "password": "password123"}
    agent_id = admin.post("/admin/agents", json=body).json()["user_id"]
    token = client.post("/auth/login", json={"email": "a@example.com", "password": "password123"}).json()
    leads = client.get("/agent/interests", headers={"Authorization": f"Bearer {token['access_token']}"}).json()
    assert [(i["property_id"], i["agent_id"]) for i in leads] == [(prop, agent_id)]


def test_closing_a_deal(account):
    agent, other_agent = account("agent", "a1"), account("agent", "a2")
    seller, winner, loser = account("seller", "s"), account("buyer", "b1"), account("buyer", "b2")
    stranger = account("buyer", "b3")
    prop = post_listing(seller, RENT)
    for buyer in (winner, loser):
        buyer.post(f"/properties/{prop}/interest")

    assert close(other_agent, prop, winner).status_code == 403
    assert close(agent, prop, stranger).status_code == 400
    assert close(agent, prop, winner, price=0).status_code == 422

    deal = close(agent, prop, winner)
    assert deal.status_code == 201
    assert deal.json()["transaction_type"] == "rent"
    assert agent.get(f"/properties/{prop}").json()["status"] == "rented"
    assert winner.get("/buyer/interests").json()[0]["status"] == "closed"
    assert loser.get("/buyer/interests").json()[0]["status"] == "rejected"
    assert close(agent, prop, winner).status_code == 400


def test_removing_an_agent_with_closed_deals(client, account):
    admin, leaving = account("admin", "root"), account("agent", "a1")
    seller, buyer = account("seller", "s"), account("buyer", "b")
    sold, still_open = post_listing(seller), post_listing(seller)
    for prop in (sold, still_open):
        buyer.post(f"/properties/{prop}/interest")
    assert close(leaving, sold, buyer).status_code == 201
    staying = account("agent", "a2")

    url = f"/admin/agents/{leaving.id}"
    assert admin.delete(url, params={"reassign_to_agent_id": leaving.id}).status_code == 400
    assert admin.delete(url, params={"reassign_to_agent_id": staying.id}).status_code == 204

    assert [a["user_id"] for a in admin.get("/admin/agents").json()] == [staying.id]
    assert [i["property_id"] for i in staying.get("/agent/interests").json()] == [still_open]
    assert admin.get("/admin/transactions").json()[0]["agent_id"] == leaving.id
    assert leaving.get("/agent/properties").status_code == 401
    login = client.post("/auth/login", json={"email": leaving.email, "password": "password123"})
    assert login.status_code == 403


def test_search_filters(client, account):
    seller = account("seller", "s")
    sale, rent = post_listing(seller), post_listing(seller, RENT)

    def ids(**params):
        return {p["property_id"] for p in client.get("/properties", params=params).json()}

    assert ids(bhk_min=5) == {rent}
    assert ids(bhk=2) == {sale}
    assert ids(listing_type="rent", price_max=30000) == {rent}
    assert client.get("/properties", params={"price_max": 30000}).status_code == 400
