from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models
from .database import engine
from .routers import auth_router, properties_router, agent_router, buyer_router, admin_router

# Phase 1: create tables directly from models on startup.
# (A real Alembic migration chain can replace this once the schema stabilizes.)
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="HomeSphere API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten this before any real deployment
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(properties_router.router)
app.include_router(agent_router.router)
app.include_router(buyer_router.router)
app.include_router(admin_router.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}
