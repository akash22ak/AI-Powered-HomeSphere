import time
from collections import defaultdict

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import mailer, models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])

RESETS_PER_HOUR = 3  # emails to one address, so nobody's inbox can be flooded
_resets: dict[str, list[float]] = defaultdict(list)

WRONG_PASSWORDS, WAIT_MINUTES = 10, 15
_wrong: dict[tuple[str, str], list[float]] = {}  # by email and address, so a stranger can't lock someone out


def accounts(db: Session, email: str) -> list[models.User]:
    """Usually one or none. Accounts from before capitals were ignored can share an address."""
    return db.query(models.User).filter(func.lower(models.User.email) == email).order_by(models.User.user_id).all()


def _count_attempt(email: str, address: str) -> None:
    """Kept in memory, so a restart clears it. Counted before the check, so attempts at the same moment count too."""
    now = time.monotonic()
    for key in [k for k, times in list(_wrong.items()) if now - times[-1] > WAIT_MINUTES * 60]:
        _wrong.pop(key, None)
    recent = [t for t in _wrong.get((email, address), []) if now - t < WAIT_MINUTES * 60]
    if len(recent) >= WRONG_PASSWORDS:
        raise HTTPException(
            status_code=429,
            detail=f"Too many wrong passwords. Try again in {WAIT_MINUTES} minutes, or reset your password.",
        )
    _wrong[email, address] = recent + [now]


def _forget_attempts(email: str) -> None:
    for key in [k for k in list(_wrong) if k[0] == email.lower()]:
        _wrong.pop(key, None)


@router.post("/signup", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def signup(payload: schemas.SignupRequest, db: Session = Depends(get_db)):
    if accounts(db, payload.email):
        raise HTTPException(status_code=400, detail="Email already registered")

    user = models.User(
        role=payload.role,
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        password_hash=auth.hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=schemas.Token)
def login(payload: schemas.LoginRequest, request: Request, db: Session = Depends(get_db)):
    address = request.client.host if request.client else ""
    _count_attempt(payload.email, address)
    user = next((u for u in accounts(db, payload.email) if auth.verify_password(payload.password, u.password_hash)), None)
    if not user:
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    _wrong.pop((payload.email, address), None)
    if not user.is_active:
        raise HTTPException(status_code=403, detail=f"This account has been blocked. Reason: {user.block_reason}"
                            if user.block_reason else "This account has been deactivated")

    return schemas.Token(access_token=auth.login_token(user), user=user)


@router.put("/me", response_model=schemas.UserOut)
def edit_profile(
    payload: schemas.ProfileUpdate,
    db: Session = Depends(get_db),
    user: models.User = Depends(auth.get_current_user),
):
    """The email stays, as it is what they log in with."""
    user.name, user.phone = payload.name, payload.phone
    db.commit()
    return user


@router.post("/change-password", response_model=schemas.Token)
def change_password(
    payload: schemas.PasswordChange,
    db: Session = Depends(get_db),
    user: models.User = Depends(auth.get_current_user),
):
    """Logs out every other device; the new token keeps this one logged in."""
    if not auth.verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Your current password is not right")
    user.password_hash = auth.hash_password(payload.new_password)
    db.commit()
    return schemas.Token(access_token=auth.login_token(user), user=user)


@router.post("/forgot-password", status_code=status.HTTP_204_NO_CONTENT)
def forgot_password(payload: schemas.ForgotPassword, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Answers the same whether or not the account exists, so nobody can find out who has one."""
    for user in accounts(db, payload.email):
        now = time.monotonic()
        _resets[user.email] = [t for t in _resets[user.email] if now - t < 3600]
        if not user.is_active or len(_resets[user.email]) >= RESETS_PER_HOUR:
            continue
        _resets[user.email].append(now)
        # After the #, so the token isn't sent to the web server or kept in its logs.
        link = f"{mailer.SITE_URL}/reset-password#{auth.reset_token(user)}"
        tasks.add_task(
            mailer.send, user.email, "Reset your HomeSphere password",
            f"Hi {user.name},\n\nChoose a new password here within {auth.RESET_MINUTES} minutes:\n{link}\n\n"
            "If you didn't ask for this, ignore this email. Your password stays the same.\n",
        )


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(payload: schemas.PasswordReset, db: Session = Depends(get_db)):
    user = auth.user_from_token(payload.token, db, use="reset")
    if not user:
        raise HTTPException(status_code=400, detail="This link has been used or is too old. Please ask for a new one.")
    user.password_hash = auth.hash_password(payload.new_password)
    db.commit()
    _forget_attempts(user.email)
