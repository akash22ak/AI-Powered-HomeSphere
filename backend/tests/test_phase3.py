import json

import pytest

from app import ai, matching
from app.search_words import read_with_ai, understand
from conftest import post_listing


class FakeOllama:
    """Answers like Ollama does. `answers` maps an answer's schema to what the model replies."""

    def __init__(self):
        self.answers, self.sent = {}, []
        self.models = {"qwen3:8b", "qwen3-embedding:8b"}

    def post(self, path, body, timeout=120):
        self.sent.append(body)
        if path == "/api/embed":
            # Two made-up meanings are enough: how quiet and how busy a text is.
            return {"embeddings": [[t.lower().count("quiet") + 0.01, t.lower().count("busy") + 0.01] for t in body["input"]]}
        reply = self.answers.get(body["format"]["title"])
        if reply is None:
            raise ai.AIUnavailable
        return {"message": {"content": reply if isinstance(reply, str) else json.dumps(reply)}}


@pytest.fixture
def ollama(monkeypatch):
    fake = FakeOllama()
    monkeypatch.setattr(ai, "installed_models", lambda: fake.models)
    monkeypatch.setattr(ai, "_post", fake.post)
    monkeypatch.setattr(ai, "_recent", ai.defaultdict(list))
    ai.embed_wish.cache_clear()
    return fake


def sale(price, area=1000, **extra):
    return {
        "listing_type": "sale", "city": "Pune", "locality": "Wakad", "property_type": "apartment",
        "bhk": 2, "area_sqft": area, "sale_detail": {"sale_price": price}, **extra,
    }


HOME = {"listing_type": "sale", "city": "pune", "locality": "wakad", "property_type": "apartment", "area_sqft": 1000}


def test_everything_else_works_without_ollama(client, account):
    seller = account("seller", "s")
    assert client.get("/ai/status").json() == {"enabled": False}
    assert client.post("/ai/search", json={"text": "2bhk under 50k"}).json()["price_max"] == 50000
    assert seller.post("/ai/description", json={"listing_type": "sale", "city": "Pune"}).status_code == 503
    for price in (5e6, 6e6, 7e6, 8e6):
        post_listing(seller, sale(price))
    guide = seller.post("/ai/price-guidance", json=HOME).json()
    assert (guide["low"], guide["mid"], guide["high"], guide["count"]) == (5750000, 6500000, 7250000, 4)
    assert "4 apartment listings in wakad" in guide["explanation"]


def test_price_guidance_compares_like_with_like(client, account):
    seller = account("seller", "s")
    ask = lambda **change: seller.post("/ai/price-guidance", json={**HOME, **change}).json()
    own = post_listing(seller, sale(99e6))
    for price in (5e6, 6e6, 7e6):
        post_listing(seller, sale(price))
    post_listing(seller, sale(80e6, property_type="plot", bhk=None))
    post_listing(seller, sale(80e6, area=5000))
    post_listing(seller, sale(80e6), live=False)
    post_listing(seller, sale(80e6, city="Mumbai"))

    # Plots, other sizes, other cities, unapproved listings and the property itself don't count.
    assert ask(property_id=own) == {"count": 3, "low": None, "mid": None, "high": None, "explanation": None}
    # Too few in the locality, so it widens to the city.
    post_listing(seller, sale(8e6, locality="Kothrud"))
    guide = ask(property_id=own)
    assert guide["count"] == 4 and "across pune" in guide["explanation"]
    assert ask(property_type="plot")["count"] == 1
    assert ask(listing_type="rent")["count"] == 0

    assert seller.post("/ai/price-guidance", json={**HOME, "area_sqft": 0}).status_code == 422
    assert account("buyer", "b").post("/ai/price-guidance", json=HOME).status_code == 403


def test_price_explanation_comes_from_ai_when_it_can(client, account, ollama):
    seller = account("seller", "s")
    for price in (5e6, 6e6, 7e6, 8e6):
        post_listing(seller, sale(price))
    explain = lambda **kw: seller.post("/ai/price-guidance", json={**HOME, "explain": True, **kw}).json()["explanation"]

    assert explain().startswith("Based on what 4")  # the model gave nothing usable
    ollama.answers["PriceExplanation"] = {"explanation": "Homes here ask ₹57.5 lakh to ₹72.5 lakh."}
    assert explain() == "Homes here ask ₹57.5 lakh to ₹72.5 lakh."
    assert explain(explain=False).startswith("Based on what 4")  # quick answer, no AI
    ollama.answers["PriceExplanation"] = {"explanation": "It should sell for ₹99 lakh."}
    assert explain().startswith("Based on what 4")  # a made-up figure


def test_description_uses_facts_only(client, account, ollama):
    ollama.answers["DescriptionDraft"] = {"description": "A calm 2 BHK flat. It is 5 minutes from the metro. It has a lift."}
    seller = account("seller", "s")
    form = sale(5e6, address="12 Secret Lane", rera_number="R1", amenities=["Lift"], description="Sunny")
    assert seller.post("/ai/description", json=form).json() == {"description": "A calm 2 BHK flat. It has a lift."}
    assert json.loads(ollama.sent[-1]["messages"][1]["content"].removeprefix("JSON: ")) == {
        "listing_type": "sale", "city": "Pune", "locality": "Wakad", "property_type": "apartment",
        "bhk": 2, "area_sqft": 1000, "amenities": ["Lift"], "seller_notes": "Sunny",
    }
    ollama.answers["DescriptionDraft"] = "not json"
    assert seller.post("/ai/description", json=form).status_code == 503
    assert client.post("/ai/description", json=form).status_code == 401
    assert account("buyer", "b").post("/ai/description", json=form).status_code == 403


def test_search_endpoint(client, account, ollama):
    seller = account("seller", "s")
    post_listing(seller, sale(5e6))
    post_listing(seller, sale(5e6, locality="Hidden"), live=False)
    ask = lambda text: client.post("/ai/search", json={"text": text})

    assert client.get("/ai/status").json() == {"enabled": True}
    assert ask("2 bhk in pune under 50k").json()["price_max"] == 50000
    assert not ollama.sent  # ordinary searches don't wait for the model
    assert ask("quiet 2 bhk in pune").json()["wishes"] == ["quiet"]
    assert not ollama.sent  # nor do words the rules can pass on as wishes
    assert ask("somewhere quiet").json()["wishes"] == []  # the model gave nothing usable
    ollama.answers["SearchReading"] = {"city": "Pune", "bhk": 2, "wishes": ["quiet"]}
    found = ask("somewhere quiet").json()
    assert (found["city"], found["bhk"], found["wishes"], found["listing_type"]) == (None, None, ["quiet"], None)
    sent = ollama.sent[-1]
    assert 'PLACES: {"Pune": ["Wakad"]}' in sent["messages"][1]["content"]
    assert sent["think"] is False and "price_max" in sent["format"]["required"]

    assert ask("   ").status_code == 422
    assert ask("x" * 301).status_code == 422
    ollama.models = set()
    assert client.get("/ai/status").json() == {"enabled": False}


PLACES = {"Pune": ["Wakad", "Kothrud"], "Bangalore": ["Whitefield"], "Jaipur": ["C-Scheme", None]}


@pytest.mark.parametrize("text, model_said, expected", [
    # Lost zeros and units are put right from the text.
    ("flat in pune under 1.5 crore", {"city": "Pune", "price_max": 1500000}, {"price_max": 15000000, "listing_type": "sale"}),
    ("2bhk 40-60 lakh jaipur", {"bhk": 2, "price_min": 40, "price_max": 60}, {"price_min": 4000000, "price_max": 6000000}),
    ("pune 2 bhk under 30k", {"city": "Pune", "price_max": 30000}, {"price_max": 30000, "listing_type": "rent", "bhk": 2}),
    ("rent above 40000 in pune", {"price_min": 40000, "price_max": 40000}, {"price_min": 40000, "price_max": None}),
    ("home in pune 50 lakh", {"city": "Pune"}, {"price_max": 5000000}),
    # Nothing the text doesn't say.
    ("villa to buy", {"city": "Pune", "locality": "Wakad", "bhk": 2, "price_max": 30000, "listing_type": "rent"},
     {"city": None, "locality": None, "bhk": None, "price_max": None, "listing_type": "sale"}),
    ("1500 sqft flat in pune", {"city": "Pune", "price_max": 1500}, {"price_max": None}),
    # Places: other names, typos, a locality given as the city, and cities without listings.
    ("flat in bengaluru", {"city": "Bengaluru"}, {"city": "Bangalore"}),
    ("flat in whitfield", {"city": "Whitefield"}, {"city": "Bangalore", "locality": "Whitefield"}),
    ("flat in c scheme", {"city": "Pune", "locality": "c-scheme"}, {"city": "Jaipur", "locality": "C-Scheme"}),
    ("flat in delhi", {"city": "Delhi"}, {"city": "Delhi"}),
    # Bedrooms.
    ("at least 3 bhk in pune", {"bhk": 3}, {"bhk": 3, "bhk_or_more": True}),
    ("4+ bhk", {"bhk": 4}, {"bhk": 4, "bhk_or_more": True}),
    ("plot in pune", {"property_type": "plot", "bhk": 2}, {"bhk": None}),
    # Sorting: by date needs no Buy or Rent, by price does.
    ("newest flats in pune", {"sort": "newest", "listing_type": "sale"}, {"sort": "newest", "listing_type": None, "note": None}),
    ("cheapest flats in pune", {"sort": "price_low"}, {"sort": None, "note": "To sort by price, choose Buy or Rent first."}),
    ("पुणे में किराये पर घर", {"city": "Pune", "listing_type": "rent"}, {"city": "Pune", "listing_type": "rent"}),
])
def test_model_mistakes_are_corrected(ollama, text, model_said, expected):
    ollama.answers["SearchReading"] = model_said
    got = read_with_ai(text, PLACES).model_dump()
    assert {key: got[key] for key in expected} == expected


@pytest.mark.parametrize("text, selected, expected", [
    ("2BHK in Pune under 50K", "sale", {"city": "Pune", "bhk": 2, "price_max": 50000, "listing_type": "rent", "wishes": []}),
    ("cheapest flats in banglore", "sale", {"city": "Bangalore", "property_type": "apartment", "sort": "price_low", "listing_type": "sale"}),
    ("Pune me 2 bhk kiraye par 50 hazar tak", None, {"city": "Pune", "price_max": 50000, "listing_type": "rent", "wishes": []}),
    ("3 bhk and above, 40-60 lakh, whitefield", None, {"locality": "Whitefield", "bhk": 3, "bhk_or_more": True, "price_min": 4000000, "price_max": 6000000}),
    ("2 bhk min 50 lakh", None, {"bhk_or_more": False, "price_min": 5000000, "price_max": None}),
    ("quiet 2 bhk in pune", None, {"city": "Pune", "bhk": 2, "wishes": ["quiet"]}),
    ("white", None, {"city": None, "locality": None, "wishes": []}),  # left to the normal place search
])
def test_sentences_work_without_ai(text, selected, expected):
    got = understand(text, PLACES, selected).model_dump()
    assert {key: got[key] for key in expected} == expected


def test_best_match_order(client, account, ollama):
    admin, seller = account("admin", "root"), account("seller", "s")

    def approve(description):
        prop = post_listing(seller, sale(5e6, description=description), live=False)
        assert admin.post(f"/admin/listings/{prop}/review", json={"approve": True}).status_code == 200
        return prop

    quiet = approve("A quiet lane")  # approving a listing also reads it
    busy = approve("On a busy road")
    ollama.models = {"qwen3:8b"}
    unread = approve("Quiet too, but the model was off")

    def search(**params):
        page = client.get("/properties", params={"like": "quiet home", "sort": "match", **params}).json()
        return page["matched"], [p["property_id"] for p in page["items"]], page["total"]

    assert search() == (False, [unread, busy, quiet], 3)  # newest first without the model
    ollama.models.add("qwen3-embedding:8b")
    assert search() == (True, [quiet, busy, unread], 3)
    assert matching.refresh() == 1  # picks up the one it missed, and only that
    assert matching.refresh() == 0
    assert search()[1][-1] == busy
    assert search(page_size=1, page=3) == (True, [busy], 3)
    assert search(city="Mumbai") == (True, [], 0)

    # A changed listing is read again when it is approved again.
    seller.put(f"/seller/properties/{quiet}", json=sale(5e6, description="Busy, busy, busy"))
    admin.post(f"/admin/listings/{quiet}/review", json={"approve": True})
    assert matching.refresh() == 0
    assert search()[1] == [unread, busy, quiet]


def test_hourly_limit_is_per_person(client, account, ollama, monkeypatch):
    monkeypatch.setattr(ai, "HOURLY_LIMIT", 2)
    ollama.answers["SearchReading"] = {"wishes": ["calm"]}
    wishes = [client.post("/ai/search", json={"text": "somewhere quiet"}).json()["wishes"] for _ in range(3)]
    assert wishes == [["calm"], ["calm"], []]  # over the limit, search goes on without the model
    assert account("buyer", "b").post("/ai/search", json={"text": "somewhere quiet"}).json()["wishes"] == ["calm"]
