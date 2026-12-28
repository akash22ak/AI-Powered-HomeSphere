import hashlib
import os
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from . import models
from .database import get_db

SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")
if SECRET_KEY in ("", "change-me-in-prod"):
    raise RuntimeError(
        "JWT_SECRET_KEY is not set. Copy .env.example to .env and set it to a random value, e.g. from: "
        'python -c "import secrets; print(secrets.token_hex(32))"'
    )
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 12  # 12 hours
RESET_MINUTES = 30

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


def password_mark(user: models.User) -> str:
    """Goes into every token. It changes with the password, which ends old logins and used reset links."""
    return hashlib.sha256(user.password_hash.encode()).hexdigest()[:16]


def login_token(user: models.User) -> str:
    return create_access_token({"sub": str(user.user_id), "role": user.role.value, "pw": password_mark(user)})


def reset_token(user: models.User) -> str:
    return create_access_token(
        {"sub": str(user.user_id), "pw": password_mark(user), "use": "reset"}, timedelta(minutes=RESET_MINUTES)
    )


def user_from_token(token: str, db: Session, use: Optional[str] = None) -> Optional[models.User]:
    """The active user a token belongs to, or None if it is invalid, too old or for another use."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    if payload.get("sub") is None or payload.get("use") != use:
        return None
    user = db.query(models.User).filter(models.User.user_id == int(payload["sub"])).first()
    if user is None or not user.is_active or payload.get("pw") != password_mark(user):
        return None
    return user


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> models.User:
    user = user_from_token(token, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_optional_user(
    token: Optional[str] = Depends(optional_oauth2_scheme), db: Session = Depends(get_db)
) -> Optional[models.User]:
    """For public pages that show more to some users. A bad token counts as logged out."""
    if not token:
        return None
    try:
        return get_current_user(token, db)
    except HTTPException:
        return None


def require_role(*allowed_roles: models.UserRole):
    """Dependency factory: restricts an endpoint to specific roles."""
    def checker(current_user: models.User = Depends(get_current_user)) -> models.User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of roles: {[r.value for r in allowed_roles]}",
            )
        return current_user
    return checker
