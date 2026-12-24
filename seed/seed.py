"""
Phase 1 seed script.

Populates the database with a small, realistic set of demo data across
tier-1/tier-2 Indian cities so the app is immediately browsable after setup.

This is a *starter* seed (hand-curated, small) — swapping in the full Kaggle
sale/rental datasets is a follow-up step once Phase 1's schema is confirmed
stable, since real datasets need column-mapping/cleaning work first.

Safe to re-run: existing demo users and listings are left alone.

Run `alembic upgrade head` in backend/ first, then:
    DATABASE_URL=postgresql://... python3 seed.py
"""
import os
import sys
import random

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import SessionLocal
from app import models, auth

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

PROPERTY_TYPES = ["apartment", "villa", "independent_house"]
FURNISHING = ["unfurnished", "semi_furnished", "furnished"]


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
        print("Demo properties already exist, nothing to add.")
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
                    review_status=models.ReviewStatus.live,
                    description=(
                        f"Spacious {bhk}BHK {ptype.replace('_', ' ')} in {locality}, {city}. "
                        f"Well-connected, close to markets and schools."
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

    db.commit()
    print(f"  created {created} properties across {len(CITIES)} cities")
    db.close()
    print("Seed complete.")
    print("\nSample login: admin@homesphere.dev / password123 (same password for all seeded users)")


if __name__ == "__main__":
    main()
