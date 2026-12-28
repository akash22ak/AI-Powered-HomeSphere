import os
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Thread

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import ai, freshness
from .routers import auth_router, properties_router, agent_router, buyer_router, admin_router, seller_router, locality_router, ai_router, notification_router

# The schema is managed by Alembic: run `alembic upgrade head` before starting.
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Thread(target=ai.get_ready, daemon=True).start()  # not waited for: the site works without the AI
    Thread(target=freshness.check_hourly, daemon=True).start()
    yield


app = FastAPI(title="HomeSphere API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CORS_ORIGINS.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(properties_router.router)
app.include_router(agent_router.router)
app.include_router(buyer_router.router)
app.include_router(admin_router.router)
app.include_router(seller_router.router)
app.include_router(locality_router.router)
app.include_router(ai_router.router)
app.include_router(notification_router.router)

Path(seller_router.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=seller_router.UPLOAD_DIR), name="uploads")


@app.get("/health")
def health_check():
    return {"status": "ok"}
