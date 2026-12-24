import os
import tempfile
from pathlib import Path

# Must be set before the app is imported. Every test wipes this database, so
# TEST_DATABASE_URL must never point at one you care about.
_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL") or f"sqlite:///{Path(_tmp.name).as_posix()}/test.db"
os.environ["JWT_SECRET_KEY"] = "test-secret"

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app import auth, models
from app.database import SessionLocal, engine
from app.main import app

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


@pytest.fixture
def account(client):
    return lambda role, name: Account(client, role, name)
