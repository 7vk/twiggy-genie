"""Passwords (bcrypt) and bearer tokens (signed JWT, HS256).

The same token works for the web app, the REST API and the MCP server. The user id always comes
from a verified token, never from a request body or tool argument.
"""

from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import User

ALGO = "HS256"
ISSUER = "twiggy"


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_token(user_id: int, kind: str = "access", ttl_hours: int | None = None) -> str:
    s = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "iss": ISSUER,
        "typ": kind,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ttl_hours or s.jwt_ttl_hours)).timestamp()),
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGO)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGO], issuer=ISSUER,
                          options={"require": ["sub", "exp", "iss"]})
    except jwt.PyJWTError:
        return None


def user_from_token(s: Session, token: str) -> User | None:
    claims = decode_token(token)
    if not claims:
        return None
    try:
        return s.get(User, int(claims["sub"]))
    except (TypeError, ValueError):
        return None


_bearer = HTTPBearer(auto_error=False)


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db, scope="function"),
) -> User:
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token", headers={"WWW-Authenticate": "Bearer"})
    user = user_from_token(db, creds.credentials)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})
    return user
