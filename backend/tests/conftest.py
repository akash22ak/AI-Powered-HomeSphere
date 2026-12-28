import os
import tempfile
from pathlib import Path

# Must be set before the app is imported. Every test wipes this database, so
# TEST_DATABASE_URL must never point at one you care about.
_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL") or f"sqlite:///{Path(_tmp.name).as_posix()}/test.db"
os.environ["JWT_SECRET_KEY"] = "test-secret"
os.environ["OLLAMA_URL"] = ""  # tests use a stand-in for Ollama
os.environ["SMTP_HOST"] = ""  # tests never send email
os.environ["UPLOAD_DIR"] = str(Path(_tmp.name) / "uploads")

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app import auth, models
from app.database import SessionLocal, engine
from app.main import app
from app.routers.agent_router import assign_unassigned_listings

PASSWORD = "password123"


@pytest.fixture(scope="session", autouse=True)
def schema():
    command.upgrade(Config(str(Path(__file__).parents[1] / "alembic.ini")), "head")
    yield
    engine.dispose()


@pytest.fixture
def client():
    with SessionLocal() as db:
        for table in reversed(models.Base.metadata.sorted_tables):
            db.execute(table.delete())
        db.commit()
    return TestClient(app)


class Account:
    """A logged-in user: acc.get(...), acc.post(...), acc.delete(...)."""

    def __init__(self, client, role, name):
        self.email = f"{name}@example.com"
        with SessionLocal() as db:
            user = models.User(
                role=models.UserRole(role), name=name, email=self.email, password_hash=auth.hash_password(PASSWORD)
            )
            db.add(user)
            db.commit()
            self.id = user.user_id
        token = client.post("/auth/login", json={"email": self.email, "password": PASSWORD}).json()["access_token"]
        self._client, self._headers = client, {"Authorization": f"Bearer {token}"}

    def __getattr__(self, method):
        return lambda url, **kw: getattr(self._client, method)(url, headers=self._headers, **kw)


def post_listing(seller, listing, live=True):
    response = seller.post("/properties", json=listing)
    assert response.status_code == 201, response.text
    property_id = response.json()["property_id"]
    if live:  # what an admin's approval does
        with SessionLocal() as db:
            db.get(models.Property, property_id).review_status = models.ReviewStatus.live
            assign_unassigned_listings(db)
            db.commit()
    return property_id


@pytest.fixture
def account(client):
    return lambda role, name: Account(client, role, name)
