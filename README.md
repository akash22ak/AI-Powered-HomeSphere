# HomeSphere

A rebuild of the original Java Swing HomeSphere project as a proper client-server
web app: **FastAPI** backend + **PostgreSQL** + **React** frontend.

It covers search, listings, buyer requests and deal-closing end to end, plus a few
optional AI features.

## AI features (optional)
They run on [Ollama](https://ollama.com) on your own computer: no key, no cost, and nothing
is sent anywhere.
```bash
ollama pull qwen3:8b
ollama pull qwen3-embedding:8b
cd backend
python -m app.matching      # reads the existing listings for search by meaning; safe to re-run
python check_ai.py          # optional: tries both models on sample questions
```
With Docker: `docker compose exec api python -m app.matching`. On Linux, Ollama must also
listen outside localhost (`OLLAMA_HOST=0.0.0.0`).

- **Plain-language search:** the search box takes a place or a sentence. Rules read the usual
  ones ("2 BHK in Pune under 50k") at once, without AI. The chat model is asked only when the rules
  understand nothing.
- **Search by meaning:** wishes without a filter ("quiet, lots of greenery") put the
  best-fitting listings first, going by what each listing says. New listings are read when
  an admin approves them.
- **Listing writer:** drafts a description from the facts on the form. The seller edits
  it before posting, and an admin still approves the listing.
- **Price guidance:** the range is calculated from similar listings on the site (the middle
  half of their asking prices per sqft). The AI only words the explanation.

Without Ollama, the writer is hidden and everything else works, including sentence search and
the price range. The backend window says at startup whether the AI is on, and if not, why. Models and address are set in `.env` (see `.env.example`).

## What's included
- Role-based auth (buyer / seller / agent / admin) with hashed passwords + JWT.
  Buyers and sellers sign up themselves; agents are added by an admin.
- A new listing goes automatically to the agent with the fewest open listings, and
  goes live once an admin approves it. Edits other than price need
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
- Notifications in the site's bell and by email: new listings, approvals, call requests, visits,
  closed deals and reports. Without an email account in `.env` (see `.env.example`), emails
  are shown in the backend window instead.
- A profile menu in the top bar: edit profile, change password and log out, plus adding and
  removing agents for admins.
- Forgot and change password. A reset link works once, for 30 minutes; a new password logs out
  every other device.
- After 30 days a seller is asked whether a home is still available; a week later an
  unanswered listing is hidden until they confirm. The backend checks this every hour.
- Anyone logged in can report a listing; an admin keeps it or takes it down, with a reply. If it
  stays, only the person who reported it sees the reply. If it is taken down, the seller, the agent
  and the buyers concerned see it too. Admins keep a history of every report.
- Taken-down properties and closed deals are listed for the seller, the agent and admins, and
  deals for the buyer.
- Buyers can save a search and get an alert, in the bell and by email, the first time a new listing
  that fits it goes live.
- Sellers see how each listing is doing: views in total and in the last 7 days, shortlists and call
  requests. A browser counts once a day per listing; the seller, agents and admins aren't counted.
- Buyers can compare two or three shortlisted homes side by side, on a page that can be shared.
- Admins can block a buyer or seller, with a reason the person sees. They are logged out at once; a
  seller's open listings are taken down and a buyer's open requests are closed. Unblocking lets them
  log in again, but listings need a new approval.
- After 10 wrong passwords for an account from one address, logging in waits 15 minutes or for a
  password reset. Capitals in an email address don't matter.
- EMI, stamp duty and move-in costs on each property page, and sharing on WhatsApp.
- Separate `sale_details` / `rental_details` tables (rent and sale are modeled
  as genuinely different flows, not one flag on a shared price column).
- Structured property search/filter (city, locality, BHK, listing type, price range, area, furnishing,
  possession, amenities, no brokerage, with photos), with sorting and pages.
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
- Seed script populating ~336 demo listings across 8 tier-1/tier-2 Indian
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
│   │   ├── ai.py              # the only code that calls Ollama
│   │   ├── search_words.py    # a search in words → checked filters
│   │   ├── matching.py        # search by meaning
│   │   ├── listing_search.py  # the search filters, and alerts for saved searches
│   │   ├── notify.py          # the bell and its emails
│   │   ├── mailer.py          # sends email
│   │   ├── freshness.py       # asks sellers whether old listings are still available
│   │   ├── auth.py            # password hashing, JWT, role-based access
│   │   └── routers/
│   │       ├── auth_router.py
│   │       ├── properties_router.py
│   │       ├── agent_router.py
│   │       ├── buyer_router.py
│   │       ├── locality_router.py
│   │       ├── ai_router.py       # listing writer, search in words, price guidance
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
- API docs (Swagger): http://localhost:8001/docs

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
# DATABASE_URL is read from the same file. Needs Python 3.11 to 3.13.
cd backend
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head            # also upgrades a database made by an older version
uvicorn app.main:app --reload --port 8001

# Seed (separate terminal, same venv; safe to re-run)
cd seed
python seed.py

# Frontend (separate terminal)
cd frontend
npm ci
cp .env.example .env   # set VITE_API_BASE_URL=http://localhost:8001
npm run dev
```

(Requires a local Postgres instance with a `homesphere` DB/user matching the
`DATABASE_URL` above — or swap in a SQLite URL like
`sqlite:///./homesphere.db` for a zero-setup local run.)

## Tests

```bash
cd backend
pip install pytest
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
