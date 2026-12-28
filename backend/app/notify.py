"""Tells people that something happened: in the site's bell, and by email."""
from typing import Iterable, Optional

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from . import mailer, models


def notify(db: Session, tasks: BackgroundTasks, user_ids: Iterable[Optional[int]], text: str, link: str) -> None:
    """The caller commits. The emails go out afterwards, and not at all if the request fails."""
    text = " ".join(text.split())[:400]
    users = db.query(models.User).filter(
        models.User.user_id.in_({i for i in user_ids if i is not None}), models.User.is_active
    )
    for user in users:
        db.add(models.Notification(user_id=user.user_id, text=text, link=link))
        tasks.add_task(
            mailer.send, user.email, "News from HomeSphere", f"Hi {user.name},\n\n{text}\n\nSee it here: {mailer.SITE_URL}{link}\n"
        )


def notify_admins(db: Session, tasks: BackgroundTasks, text: str) -> None:
    admins = db.query(models.User.user_id).filter(models.User.role == models.UserRole.admin)
    notify(db, tasks, [i for (i,) in admins], text, "/dashboard/admin")


def rupees(amount: float) -> str:
    for size, name in ((1e7, "crore"), (1e5, "lakh")):
        if amount >= size:
            return f"₹{amount / size:.4g} {name}"
    return f"₹{amount:.0f}"


def title(prop: models.Property) -> str:
    """"2 BHK villa in Wakad, Pune", worded as on the site."""
    kind = (prop.property_type or "property").replace("_", " ")
    size = f"{prop.bhk} BHK " if prop.bhk and prop.property_type != "plot" else ""
    return f"{size}{kind} in {', '.join(filter(None, [prop.locality, prop.city]))}"
