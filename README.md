# HomeSphere — Phase 1 (Python Rebuild)

A rebuild of the original Java Swing HomeSphere project as a proper client-server
web app: **FastAPI** backend + **PostgreSQL** + **React** frontend.

Phase 1 = the core platform loop, with **no AI features yet** — those come in
later phases (see `docs/` in the parent project notes). This phase focuses on
getting search, listings, interest, and deal-closing working end-to-end,
securely, on real seeded data.

## What's included in Phase 1
- Role-based auth (buyer / seller / agent / admin) with hashed passwords + JWT.
  Buyers and sellers sign up themselves; agents are added by an admin.
- An admin approves each listing before it goes live. It then goes automatically
  to the agent with the fewest open listings. Edits other than price need
  approval again.
- Listing photos (up to 10), stored in `backend/uploads/` or wherever
  `UPLOAD_DIR` points. They are resized and stripped of metadata such as location.
- Sellers can edit, take down and relist their properties.
- Property pages with highlights, floor plans, amenities, possession and RERA details
  (as given by the seller), similar properties, and locality averages.
- Locality reviews written by buyers and sellers, one each per locality.
- When a buyer doesn't go ahead, the agent records why; agents and admins keep the
  buyer's details and the reason. The buyer isn't shown it.
- Buyers can shortlist properties and request site visits, which the agent confirms.
- Separate `sale_details` / `rental_details` tables (rent and sale are modeled
  as genuinely different flows, not one flag on a shared price column).
- Structured property search/filter (city, locality, BHK, listing type, price range),
  with sorting and pages.
- Buyer "Request Call" flow: saves a name and number for the listing's agent.
  Visitors are sent to log in and brought back to the same property.
- Agent dashboard: managed properties, call requests, closed deals, finalize a deal
  (writes a `transaction`, flips the property's status, rejects the other leads).
- Admin dashboard: add/remove agents (removal deactivates the account and moves
  its properties and open leads to another agent), view all transactions.
- **React frontend (Vite + Tailwind + React Router)** — real component architecture, client-side routing, JWT persisted
  in localStorage, role-protected routes, and a production Docker build served
  via nginx with SPA fallback routing.
- All queries parameterized via SQLAlchemy — no raw string-concatenated SQL.
- Seed script populating ~56 realistic listings across 8 tier-1/tier-2 Indian
  cities (Bangalore, Mumbai, Hyderabad, Pune, Jaipur, Lucknow, Coimbatore, Nagpur).

## Project structure

```
homesphere/
├── backend/                  # FastAPI app
│   ├── app/
│   │   ├── main.py            # app entrypoint, router wiring
│   │   ├── database.py        # SQLAlchemy engine/session
│   │   ├── models.py          # ORM models (users, properties, sale/rental details,
│   │   │                        agent_assignments, interests, transactions)
│   │   ├── schemas.py         # Pydantic request/response models
│   │   ├── auth.py            # password hashing, JWT, role-based access
│   │   └── routers/
│   │       ├── auth_router.py
│   │       ├── properties_router.py
│   │       ├── agent_router.py
│   │       ├── buyer_router.py
│   │       ├── locality_router.py
│   │       ├── seller_router.py
│   │       └── admin_router.py
│   ├── alembic/               # database migrations
│   ├── tests/                 # API tests
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                  # React (Vite + Tailwind) frontend
│   ├── src/
│   │   ├── api/client.js       # axios client wrapping all backend REST calls
│   │   ├── context/AuthContext.jsx
│   │   ├── components/         # Navbar, PropertyCard, Badge, ProtectedRoute
│   │   ├── pages/               # Home, Login, Browse, PropertyDetail,
│   │   │                          SellerDashboard, AgentDashboard,
│   │   │                          BuyerDashboard, AdminDashboard
│   │   └── App.jsx              # routes
│   ├── package.json
│   ├── tailwind.config.js
│   ├── .env.example
│   └── Dockerfile               # multi-stage: Vite build → served by nginx
├── seed/
│   ├── seed.py                 # populates demo users + properties
│   └── Dockerfile
├── docker-compose.yml
├── .env.example
└── README.md
```

## How to run (Docker — recommended)

```bash
# 1. Create .env, then set JWT_SECRET_KEY in it to a random value
cp .env.example .env

# 2. Start Postgres + API + React (migrations run automatically)
docker compose up --build

# 3. In a separate terminal, seed the database (one-off job)
docker compose run --rm seed
```

Then open:
- React app: http://localhost:5173
- API docs (Swagger): http://localhost:8000/docs

**Demo login** (all seeded users share the same password):
```
admin@homesphere.dev / password123
agent1@homesphere.dev / password123
seller1@homesphere.dev / password123
buyer1@homesphere.dev / password123
```

## How to run (local, without Docker)

```bash
# Backend
# First: cp .env.example .env, then set JWT_SECRET_KEY in it to a random value.
# DATABASE_URL is read from the same file.
cd backend
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head            # also upgrades a database made by an older version
uvicorn app.main:app --reload

# Seed (separate terminal, same venv; safe to re-run)
cd seed
python seed.py

# Frontend (separate terminal)
cd frontend
npm ci
cp .env.example .env   # set VITE_API_BASE_URL=http://localhost:8000
npm run dev
```

(Requires a local Postgres instance with a `homesphere` DB/user matching the
`DATABASE_URL` above — or swap in a SQLite URL like
`sqlite:///./homesphere.db` for a zero-setup local run.)

## Tests

```bash
cd backend
pip install pytest httpx
python -m pytest
```

Uses a temporary SQLite database. Set `TEST_DATABASE_URL` to run against Postgres
instead, but only an empty one: every test wipes it.

## Core flows
- Signup + login for all 4 roles, JWT-protected role-restricted endpoints.
- Seller creates a listing → admin approves it → appears in search.
- Buyer requests a call → agent sees their name and number.
- Agent finalizes a deal → transaction created, property status updates,
  property disappears from "available" search results.
- Buyer sees the completed transaction in their dashboard.
- Admin adds/removes agents (with reassignment) and views all transactions.
- Seed script populates realistic multi-city data, verified queryable through
  the real search/filter/agent endpoints.

## Next: Phase 2
Grounded AI features on top of this same data — seller price suggestions from
comparable listings, AI-assisted (human-approved) description writing, an
NL-to-SQL admin assistant, and buyer-side shortlist comparison/summarization.
None of these require new tables — they're built entirely on what Phase 1
already stores.
