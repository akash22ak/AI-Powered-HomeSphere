import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Read from environment so Docker Compose / local dev can override easily.
# Falls back to local defaults for running outside Docker.
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://homesphere:homesphere@localhost:5432/homesphere",
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI dependency: yields a DB session and always closes it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
