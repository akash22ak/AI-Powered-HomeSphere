"""
Keeps old listings from lingering: after 30 days the seller is asked whether the home is still
available, and a week later an unanswered listing is hidden until they confirm it.
The backend runs this every hour by itself.

    python -m app.freshness        runs the check now
    python -m app.freshness 12     for testing: makes listing 12 look 31 days older first
"""
import logging
import sys
import time
from datetime import datetime, timedelta

from fastapi import BackgroundTasks

from . import models
from .database import SessionLocal
from .notify import notify, title

ASK_AFTER = timedelta(days=30)
HIDE_AFTER = timedelta(days=7)  # counted from the reminder, so nobody is hidden without one

log = logging.getLogger("uvicorn.error")
P = models.Property


def check() -> tuple[int, int]:
    """Returns how many sellers were asked and how many listings were hidden."""
    now, tasks = datetime.utcnow(), BackgroundTasks()
    with SessionLocal() as db:
        listed = db.query(P).filter(
            P.review_status == models.ReviewStatus.live, P.status == models.PropertyStatus.available
        )
        # The lock (Postgres) keeps two servers from both sending the same reminder.
        hide = listed.filter(P.reminded_at <= now - HIDE_AFTER).with_for_update(of=P, skip_locked=True).all()
        ask = (
            listed.filter(P.reminded_at.is_(None), P.confirmed_at <= now - ASK_AFTER)
            .with_for_update(of=P, skip_locked=True).all()
        )
        for prop in hide:
            prop.review_status = models.ReviewStatus.expired
            notify(db, tasks, [prop.owner_id], f"We've hidden your {title(prop)}, as you didn't confirm it's still available. "
                   "One click puts it back.", "/dashboard/seller")
        for prop in ask:
            prop.reminded_at = now
            notify(db, tasks, [prop.owner_id], f"Is your {title(prop)} still available? Please confirm within "
                   f"{HIDE_AFTER.days} days to keep it on the site.", "/dashboard/seller")
        db.commit()
        counts = len(ask), len(hide)
    for task in tasks.tasks:
        task.func(*task.args)
    return counts


def check_hourly() -> None:
    while True:
        try:
            check()
        except Exception:
            log.exception("The check for old listings failed; trying again in an hour")
        time.sleep(3600)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        with SessionLocal() as session:
            listing = session.get(P, int(sys.argv[1]))
            if not listing:
                raise SystemExit("There is no such listing.")
            for field in ("confirmed_at", "reminded_at"):
                if getattr(listing, field):
                    setattr(listing, field, getattr(listing, field) - timedelta(days=31))
            session.commit()
    asked, hidden = check()
    print(f"Asked about {asked} listing(s), hid {hidden}.")
