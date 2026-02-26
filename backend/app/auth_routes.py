from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from datetime import datetime, timedelta
import hashlib
import secrets

router = APIRouter(prefix="/auth", tags=["Authentication"])

# Mock admin credentials (in production, use proper hashing and database storage)
ADMIN_CREDENTIALS = {
    "admin": "admin123"  # username: password
}

# Simple token store (in production, use Redis or JWT)
active_tokens: dict = {}


class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    token: str
    username: str
    expires_at: str


class TokenValidation(BaseModel):
    valid: bool
    username: str | None = None


def generate_token() -> str:
    """Generate a secure random token."""
    return secrets.token_hex(32)


@router.post("/login", response_model=LoginResponse)
def admin_login(credentials: LoginRequest):
    """Admin login endpoint."""
    username = credentials.username
    password = credentials.password
    
    if username not in ADMIN_CREDENTIALS:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    if ADMIN_CREDENTIALS[username] != password:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Generate token
    token = generate_token()
    expires_at = datetime.utcnow() + timedelta(hours=24)
    
    # Store token
    active_tokens[token] = {
        "username": username,
        "expires_at": expires_at
    }
    
    return LoginResponse(
        token=token,
        username=username,
        expires_at=expires_at.isoformat()
    )


@router.post("/validate", response_model=TokenValidation)
def validate_token(token: str):
    """Validate an admin token."""
    if token not in active_tokens:
        return TokenValidation(valid=False)
    
    token_data = active_tokens[token]
    if datetime.utcnow() > token_data["expires_at"]:
        del active_tokens[token]
        return TokenValidation(valid=False)
    
    return TokenValidation(valid=True, username=token_data["username"])


@router.post("/logout")
def admin_logout(token: str):
    """Admin logout endpoint."""
    if token in active_tokens:
        del active_tokens[token]
    return {"message": "Logged out successfully"}
