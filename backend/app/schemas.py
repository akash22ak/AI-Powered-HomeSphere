from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, ConfigDict

from .models import UserRole, ListingType, PropertyStatus, InterestStatus


# ---------- Auth / Users ----------

class UserCreate(BaseModel):
    role: UserRole
    name: str
    email: EmailStr
    phone: Optional[str] = None
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    user_id: int
    role: UserRole
    name: str
    email: EmailStr
    phone: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Properties ----------

class SaleDetailIn(BaseModel):
    sale_price: float
    price_per_sqft: Optional[float] = None
    year_of_construction: Optional[int] = None


class RentalDetailIn(BaseModel):
    monthly_rent: float
    security_deposit: Optional[float] = None
    furnishing_status: Optional[str] = None
    available_from: Optional[datetime] = None


class PropertyCreate(BaseModel):
    listing_type: ListingType
    city: str
    locality: Optional[str] = None
    address: Optional[str] = None
    bhk: Optional[int] = None
    area_sqft: Optional[float] = None
    property_type: Optional[str] = None
    description: Optional[str] = None

    sale_detail: Optional[SaleDetailIn] = None
    rental_detail: Optional[RentalDetailIn] = None


class SaleDetailOut(SaleDetailIn):
    model_config = ConfigDict(from_attributes=True)


class RentalDetailOut(RentalDetailIn):
    model_config = ConfigDict(from_attributes=True)


class PropertyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    property_id: int
    owner_id: int
    listing_type: ListingType
    city: str
    locality: Optional[str] = None
    address: Optional[str] = None
    bhk: Optional[int] = None
    area_sqft: Optional[float] = None
    property_type: Optional[str] = None
    status: PropertyStatus
    description: Optional[str] = None
    created_at: datetime

    sale_detail: Optional[SaleDetailOut] = None
    rental_detail: Optional[RentalDetailOut] = None


# ---------- Interests ----------

class InterestCreate(BaseModel):
    property_id: int


class InterestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    interest_id: int
    buyer_id: int
    property_id: int
    agent_id: Optional[int] = None
    status: InterestStatus
    created_at: datetime


# ---------- Transactions ----------

class TransactionCreate(BaseModel):
    property_id: int
    buyer_id: int
    final_price: float
    transaction_type: ListingType


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    transaction_id: int
    property_id: int
    buyer_id: int
    agent_id: Optional[int] = None
    final_price: float
    transaction_type: ListingType
    transaction_date: datetime


# ---------- Agent assignment (admin) ----------

class AgentAssignmentCreate(BaseModel):
    agent_id: int
    property_id: int
