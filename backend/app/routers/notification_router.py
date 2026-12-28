from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..database import get_db

router = APIRouter(prefix="/notifications", tags=["notifications"])

N = models.Notification


@router.get("", response_model=schemas.NotificationList)
def my_notifications(db: Session = Depends(get_db), user: models.User = Depends(auth.get_current_user)):
    """The latest 20, newest first."""
    mine = db.query(N).filter(N.user_id == user.user_id)
    return {
        "unread": mine.filter(~N.is_read).count(),
        "items": mine.order_by(N.notification_id.desc()).limit(20).all(),
    }


@router.post("/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_read(up_to: int, db: Session = Depends(get_db), user: models.User = Depends(auth.get_current_user)):
    """Marks everything up to the newest one shown, so one that arrives meanwhile stays unread."""
    db.query(N).filter(N.user_id == user.user_id, N.notification_id <= up_to, ~N.is_read).update({N.is_read: True})
    db.commit()
