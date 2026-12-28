"""
Phase 1 seed script.

Populates the database with a small, realistic set of demo data across
tier-1/tier-2 Indian cities so the app is immediately browsable after setup.

This is a *starter* seed (hand-curated, small) — swapping in the full Kaggle
sale/rental datasets is a follow-up step once Phase 1's schema is confirmed
stable, since real datasets need column-mapping/cleaning work first.

Safe to re-run: existing demo users and listings are kept. Demo listings from an
older version get realistic prices (once), similar listings to compare with, and
the newer property-page details.

Run `alembic upgrade head` in backend/ first, then:
    DATABASE_URL=postgresql://... python3 seed.py
"""
import os
import sys
import random
from datetime import date, datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import SessionLocal
from app import models, auth
from app.routers.agent_router import assign_unassigned_listings

random.seed(42)

CITIES = {
    # tier-1
    "Bangalore": ["Whitefield", "Koramangala", "Indiranagar", "Electronic City"],
    "Mumbai": ["Andheri", "Powai", "Malad", "Thane"],
    "Hyderabad": ["Gachibowli", "Madhapur", "Kondapur", "Kukatpally"],
    "Pune": ["Hinjewadi", "Wakad", "Kothrud", "Viman Nagar"],
    # tier-2
    "Jaipur": ["Malviya Nagar", "Vaishali Nagar", "C-Scheme"],
    "Lucknow": ["Gomti Nagar", "Hazratganj", "Indira Nagar"],
    "Coimbatore": ["RS Puram", "Saibaba Colony", "Peelamedu"],
    "Nagpur": ["Dharampeth", "Sadar", "Manish Nagar"],
}

# Rough demo prices per sqft, only meant to look believable. Not market data.
RATES = {
    "Whitefield": 9000, "Koramangala": 15000, "Indiranagar": 16500, "Electronic City": 6500,
    "Andheri": 24000, "Powai": 26000, "Malad": 19000, "Thane": 14500,
    "Gachibowli": 9500, "Madhapur": 10500, "Kondapur": 9000, "Kukatpally": 7500,
    "Hinjewadi": 7500, "Wakad": 8000, "Kothrud": 12000, "Viman Nagar": 11500,
    "Malviya Nagar": 7000, "Vaishali Nagar": 6500, "C-Scheme": 11000,
    "Gomti Nagar": 7000, "Hazratganj": 9500, "Indira Nagar": 6000,
    "RS Puram": 8500, "Saibaba Colony": 7500, "Peelamedu": 6000,
    "Dharampeth": 8500, "Sadar": 7500, "Manish Nagar": 5000,
}
MONTHLY_RENT_SHARE = 0.0027  # a month's rent as a share of the sale price
AREAS = {1: (450, 700), 2: (850, 1250), 3: (1300, 1900), 4: (2000, 2900)}

PROPERTY_TYPES = ["apartment", "villa", "independent_house"]
FURNISHING = ["unfurnished", "semi_furnished", "furnished"]


AMENITIES = [
    "Power Backup", "Water Supply", "Car Parking", "Children's Play Area", "Club House", "Fire Fighting Systems",
    "Gymnasium", "Lift", "Intercom", "Community Hall", "Multipurpose Hall", "CCTV", "Gated Community",
    "Security Cabin", "Indoor Games", "Swimming Pool", "Yoga/Meditation Area", "Rain Water Harvesting",
]
LIKES = ["Good Public Transport", "Good Schools are nearby", "Markets at a walkable distance", "Well-maintained Roads"]
DISLIKES = ["No Metro Connectivity", "No Parks/Parks not maintained", "Traffic Jams"]
SEED_TEXT = "Well-connected, close to markets and schools."
SIMILAR_TEXT = "One of several demo homes in this locality."


def price_for(prop, rng):
    """(price per sqft, sale price or monthly rent) for a demo listing."""
    rate = RATES[prop.locality] * rng.uniform(0.88, 1.12)
    if prop.listing_type == models.ListingType.sale:
        return round(rate), round(rate * prop.area_sqft, -4)
    return None, round(rate * prop.area_sqft * MONTHLY_RENT_SHARE, -2)


def add_similar_listings(db, sellers):
    """Realistic prices, and enough listings in each locality for price guidance. Runs once."""
    seller_ids = [s.user_id for s in sellers]
    demo = db.query(models.Property).filter(
        models.Property.owner_id.in_(seller_ids), models.Property.description.like(f"%{SEED_TEXT}")
    )
    if demo.filter(models.Property.description.like(f"%{SIMILAR_TEXT}%")).first():
        return
    rng = random.Random(23)

    # The first version priced these at random. Leave alone any that already have a buyer or a deal.
    repriced = 0
    for prop in demo.filter(models.Property.status == models.PropertyStatus.available).order_by(models.Property.property_id):
        if prop.locality not in RATES or not prop.area_sqft or prop.interests:
            continue
        rate, amount = price_for(prop, rng)
        if prop.sale_detail:
            old = prop.sale_detail.sale_price
            prop.sale_detail.sale_price, prop.sale_detail.price_per_sqft = amount, rate
            for plan in prop.floor_plans:
                plan.price = round(plan.price * amount / old)
        elif prop.rental_detail:
            prop.rental_detail.monthly_rent, prop.rental_detail.security_deposit = amount, amount * 2
        repriced += 1

    added = 0
    for city, localities in CITIES.items():
        for locality in localities:
            for listing_type in (models.ListingType.sale, models.ListingType.rent):
                for bhk in (1, 2, 2, 3, 3):
                    ptype = rng.choice(["apartment", "apartment", "independent_house", "villa"])
                    prop = models.Property(
                        owner_id=rng.choice(seller_ids), listing_type=listing_type, city=city, locality=locality,
                        address=f"{rng.randint(1, 999)}, {locality}, {city}", bhk=bhk,
                        area_sqft=rng.randint(*AREAS[bhk]), property_type=ptype,
                        review_status=models.ReviewStatus.live, first_live_at=datetime.utcnow(),
                        created_at=datetime.utcnow() - timedelta(days=rng.randint(1, 60)),
                        description=f"{bhk} BHK {ptype.replace('_', ' ')} in {locality}, {city}. {SIMILAR_TEXT} {SEED_TEXT}",
                    )
                    rate, amount = price_for(prop, rng)
                    if listing_type == models.ListingType.sale:
                        prop.sale_detail = models.SaleDetail(
                            sale_price=amount, price_per_sqft=rate, year_of_construction=rng.randint(2005, 2023)
                        )
                    else:
                        prop.rental_detail = models.RentalDetail(
                            monthly_rent=amount, security_deposit=amount * 2, furnishing_status=rng.choice(FURNISHING)
                        )
                    db.add(prop)
                    added += 1
    assign_unassigned_listings(db)
    print(f"  gave {repriced} demo listings realistic prices and added {added} similar ones")


def add_page_details(db, seller_ids):
    """Fills in the property-page fields on untouched demo listings (also ones seeded by older versions)."""
    rng = random.Random(7)
    props = (
        db.query(models.Property)
        .filter(
            models.Property.owner_id.in_(seller_ids),
            models.Property.project_name.is_(None),
            models.Property.description.like(f"%{SEED_TEXT}"),
        )
        .order_by(models.Property.property_id)
        .all()
    )
    for prop in props:
        ready = rng.random() < 0.7
        prop.project_name = f"{prop.locality} {rng.choice(['Heights', 'Residency', 'Greens', 'Enclave'])}"
        prop.builder_name = rng.choice(["Demo Homes", "Sample Developers", "Example Estates"])
        prop.highlights = [f"{prop.bhk} BHK in {prop.locality}", "Close to markets and schools", "Planned for daylight and air flow"]
        prop.amenities = sorted(rng.sample(AMENITIES, rng.randint(7, 14)), key=AMENITIES.index)
        prop.possession_status = "ready" if ready else "under_construction"
        prop.possession_date = date(rng.randint(2020, 2025) if ready else 2028, rng.randint(1, 12), 1)
        prop.rera_number = f"DEMO/2024/{prop.property_id:04d}" if rng.random() < 0.6 else None
        prop.no_brokerage = rng.random() < 0.5
        if prop.sale_detail and prop.area_sqft and not prop.floor_plans:
            for scale in (1, 1.12):
                area = round(prop.area_sqft * scale)
                prop.floor_plans.append(models.FloorPlan(
                    bedrooms=prop.bhk, area_sqft=area, price=round(prop.sale_detail.sale_price * scale),
                ))
    print(f"  filled in page details on {len(props)} demo listings")


def add_reviews(db, buyers):
    buyer_ids = [b.user_id for b in buyers]
    if db.query(models.LocalityReview).filter(models.LocalityReview.user_id.in_(buyer_ids)).first():
        return
    rng = random.Random(11)
    count = 0
    for city, localities in CITIES.items():
        for locality in localities:
            for buyer_id in rng.sample(buyer_ids, rng.randint(2, 6)):
                db.add(models.LocalityReview(
                    user_id=buyer_id, city=city, locality=locality,
                    connectivity=rng.randint(3, 5), lifestyle=rng.randint(3, 5),
                    safety=rng.randint(2, 5), green_area=rng.randint(2, 5),
                    likes=rng.sample(LIKES, rng.randint(1, 3)), dislikes=rng.sample(DISLIKES, rng.randint(0, 1)),
                    comment="Demo review added by the seed script.",
                ))
                count += 1
    print(f"  added {count} demo locality reviews")


def make_user(db, role, name, email, phone):
    existing = db.query(models.User).filter(models.User.email == email).first()
    if existing:
        return existing
    user = models.User(
        role=role, name=name, email=email, phone=phone,
        password_hash=auth.hash_password("password123"),
    )
    db.add(user)
    db.flush()
    return user


def main():
    db = SessionLocal()

    print("Seeding users...")
    admin = make_user(db, models.UserRole.admin, "Platform Admin", "admin@homesphere.dev", "9999900000")
    agents = [
        make_user(db, models.UserRole.agent, f"Agent {i}", f"agent{i}@homesphere.dev", f"98765400{i:02d}")
        for i in range(1, 6)
    ]
    sellers = [
        make_user(db, models.UserRole.seller, f"Seller {i}", f"seller{i}@homesphere.dev", f"98765300{i:02d}")
        for i in range(1, 11)
    ]
    buyers = [
        make_user(db, models.UserRole.buyer, f"Buyer {i}", f"buyer{i}@homesphere.dev", f"98765200{i:02d}")
        for i in range(1, 11)
    ]
    db.commit()
    print(f"  admin=1 agents={len(agents)} sellers={len(sellers)} buyers={len(buyers)}")

    seller_ids = [s.user_id for s in sellers]
    if db.query(models.Property).filter(models.Property.owner_id.in_(seller_ids)).first():
        print("Demo properties already exist.")
        add_similar_listings(db, sellers)
        add_page_details(db, seller_ids)
        add_reviews(db, buyers)
        db.commit()
        db.close()
        return

    print("Seeding properties...")
    created = 0
    for city, localities in CITIES.items():
        for locality in localities:
            for listing_type in [models.ListingType.sale, models.ListingType.rent]:
                seller = random.choice(sellers)
                agent = random.choice(agents)
                bhk = random.choice([1, 2, 2, 3, 3, 4])
                area = random.randint(500, 2500)
                ptype = random.choice(PROPERTY_TYPES)

                prop = models.Property(
                    owner_id=seller.user_id,
                    listing_type=listing_type,
                    city=city,
                    locality=locality,
                    address=f"{random.randint(1,999)}, {locality}, {city}",
                    bhk=bhk,
                    area_sqft=area,
                    property_type=ptype,
                    review_status=models.ReviewStatus.live, first_live_at=datetime.utcnow(),
                    description=(
                        f"Spacious {bhk}BHK {ptype.replace('_', ' ')} in {locality}, {city}. "
                        f"{SEED_TEXT}"
                    ),
                )
                db.add(prop)
                db.flush()

                if listing_type == models.ListingType.sale:
                    price_per_sqft = random.randint(3500, 9000)
                    db.add(models.SaleDetail(
                        property_id=prop.property_id,
                        sale_price=price_per_sqft * area,
                        price_per_sqft=price_per_sqft,
                        year_of_construction=random.randint(2005, 2023),
                    ))
                else:
                    rent = random.randint(12000, 60000)
                    db.add(models.RentalDetail(
                        property_id=prop.property_id,
                        monthly_rent=rent,
                        security_deposit=rent * random.choice([2, 3]),
                        furnishing_status=random.choice(FURNISHING),
                    ))

                db.add(models.AgentAssignment(agent_id=agent.user_id, property_id=prop.property_id))
                created += 1

    db.flush()
    add_similar_listings(db, sellers)
    add_page_details(db, seller_ids)
    add_reviews(db, buyers)
    db.commit()
    print(f"  created {created} properties across {len(CITIES)} cities")
    db.close()
    print("Seed complete.")
    print("\nSample login: admin@homesphere.dev / password123 (same password for all seeded users)")


if __name__ == "__main__":
    main()
