"""
Checks your Ollama models with real questions. Changes nothing in the database.

    cd backend
    python check_ai.py
"""
import sys
import time
from operator import mul

from app import ai, schemas
from app.routers.ai_router import write_description
from app.search_words import read_with_ai

sys.stdout.reconfigure(encoding="utf-8")

PLACES = {
    "Bangalore": ["Electronic City", "Indiranagar", "Koramangala", "Whitefield"],
    "Hyderabad": ["Gachibowli", "Kondapur", "Kukatpally", "Madhapur"],
    "Jaipur": ["C-Scheme", "Malviya Nagar", "Vaishali Nagar"],
    "Mumbai": ["Andheri", "Malad", "Powai", "Thane"],
    "Pune": ["Hinjewadi", "Kothrud", "Viman Nagar", "Wakad"],
}
SEARCHES = [
    ("2 BHK for rent in Pune under 30k", dict(listing_type="rent", city="Pune", bhk=2, price_max=30000)),
    ("3 bhk flat in Whitefield under 1.5 crore", dict(listing_type="sale", property_type="apartment", city="Bangalore", locality="Whitefield", bhk=3, price_max=15000000)),
    ("buy a villa in Hyderabad", dict(listing_type="sale", property_type="villa", city="Hyderabad", bhk=None, price_max=None)),
    ("flat in Bengaluru 80 lakh to 1.2 crore", dict(listing_type="sale", city="Bangalore", price_min=8000000, price_max=12000000)),
    ("40-60 lakh 2bhk jaipur", dict(listing_type="sale", city="Jaipur", bhk=2, price_min=4000000, price_max=6000000)),
    ("Mumbai me 2 bhk kiraye par 50 hazar tak", dict(listing_type="rent", city="Mumbai", bhk=2, price_max=50000)),
    ("Pune mein sasta ghar kiraye pe chahiye", dict(listing_type="rent", city="Pune", sort="price_low")),
    ("plot in Jaipur under 50 lakh", dict(listing_type="sale", property_type="plot", city="Jaipur", bhk=None, price_max=5000000)),
    ("at least 3 bhk in Powai to buy", dict(listing_type="sale", city="Mumbai", locality="Powai", bhk=3, bhk_or_more=True)),
    ("4+ bhk independent house Gachibowli", dict(property_type="independent_house", city="Hyderabad", locality="Gachibowli", bhk=4, bhk_or_more=True)),
    ("cheapest 1 bhk for rent in Andheri", dict(listing_type="rent", locality="Andheri", bhk=1, sort="price_low")),
    ("newest flats in Pune", dict(listing_type=None, city="Pune", sort="newest")),
    ("rent above 40000 in Koramangala", dict(listing_type="rent", locality="Koramangala", price_min=40000, price_max=None)),
    ("house for sale in Kothrud 2 cr", dict(listing_type="sale", locality="Kothrud", price_max=20000000)),
    ("2 bhk in whitfield for rent", dict(listing_type="rent", locality="Whitefield", bhk=2)),
    ("biggest flat in Thane under 2 crore", dict(locality="Thane", price_max=20000000, sort="area")),
    ("flat in Delhi for rent", dict(listing_type="rent", city="Delhi")),
    ("quiet flat with a garden in Pune", dict(city="Pune", listing_type=None, wishes=True)),
    ("3 bhk near metro in Madhapur for rent", dict(listing_type="rent", locality="Madhapur", bhk=3, wishes=True)),
    ("hello", dict(city=None, locality=None, listing_type=None, bhk=None, price_max=None)),
]
FACTS = {
    "listing_type": "sale", "city": "Bangalore", "locality": "Whitefield", "property_type": "apartment", "bhk": 3,
    "area_sqft": 1500, "amenities": ["Lift", "Power Backup", "Car Parking"], "possession_status": "ready",
    "description": "corner flat, morning sun in the balcony",
}


def main():
    names = ai.installed_models()
    print(f"Ollama at {ai.OLLAMA_URL or '(not set)'}: {', '.join(sorted(names)) or 'not running, or no models'}")
    if not ai.enabled():
        raise SystemExit(f"{ai.CHAT_MODEL} is missing. Start Ollama, then run: ollama pull {ai.CHAT_MODEL}")

    print(f"\nSEARCHES ({ai.CHAT_MODEL}); the first one is slow while the model loads")
    passed = 0
    for text, expected in SEARCHES:
        started = time.monotonic()
        try:
            got = read_with_ai(text, PLACES).model_dump()
        except ai.AIUnavailable:
            print(f"  FAILED  {text}: no usable answer")
            continue
        wrong = {k: got[k] for k, v in expected.items() if (bool(got[k]) if v is True and k == "wishes" else got[k]) != v}
        passed += not wrong
        print(f"  {'ok     ' if not wrong else 'WRONG  '} {time.monotonic() - started:5.1f}s  {text}" + (f"\n            got {wrong}" if wrong else ""))
    print(f"  {passed} of {len(SEARCHES)} right")

    print("\nDESCRIPTION. Check that it says nothing that isn't in these facts:")
    print(" ", {k: v for k, v in FACTS.items() if k != "listing_type"})
    try:
        started = time.monotonic()
        print(f"\n{write_description(schemas.ListingFacts(**FACTS))}\n({time.monotonic() - started:.1f}s)")
    except ai.AIUnavailable:
        print("  FAILED: no usable answer")

    print(f"\nSEARCH BY MEANING ({ai.EMBED_MODEL})")
    if not ai.can_match():
        print(f"  Not installed. Run: ollama pull {ai.EMBED_MODEL}")
        return
    try:
        wish = ai.embed_wish("a peaceful home with lots of greenery")
        close, far = ai.embed(["Quiet lane beside a large park, with a garden", "On the main road above a busy market"])
    except ai.AIUnavailable:
        print("  FAILED: no usable answer")
        return
    a, b = (sum(map(mul, v, wish)) for v in (close, far))
    print(f"  {'ok' if a > b else 'WRONG'}: quiet home by a park {a:.2f}, home above a market {b:.2f} (the first should be higher)")


if __name__ == "__main__":
    main()
