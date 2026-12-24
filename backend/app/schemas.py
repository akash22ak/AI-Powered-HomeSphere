import re
from datetime import datetime
from typing import Literal, Optional, List
from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator

from .models import UserRole, ListingType, PropertyStatus, InterestStatus


# ---------- Auth / Users ----------

class UserCreate(BaseModel):
    role: UserRole
    name: str
    email: EmailStr
    phone: Optional[str] = None
    password: str = Field(min_length=8)


class SignupRequest(UserCreate):
    """Public signup. Agents are added by an admin; admins are never self-made."""
    role: Literal[UserRole.buyer, UserRole.seller]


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

class CallRequest(BaseModel):
    name: str = Field(max_length=120)
    phone: str

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter your name")
        return value

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str) -> str:
        value = re.sub(r"[\s\-()]", "", value)
        if not re.fullmatch(r"\+?[0-9]{10,15}", value):
            raise ValueError("Enter a valid phone number with at least 10 digits")
        return value


class PropertySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    property_id: int
    listing_type: ListingType
    property_type: Optional[str] = None
    bhk: Optional[int] = None
    city: str
    locality: Optional[str] = None


class InterestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    interest_id: int
    buyer_id: int
    property_id: int
    agent_id: Optional[int] = None
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    status: InterestStatus
    created_at: datetime
    property: PropertySummary


# ---------- Transactions ----------

class TransactionCreate(BaseModel):
    property_id: int
    buyer_id: int
    final_price: float = Field(gt=0)


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    transaction_id: int
    property_id: int
    buyer_id: int
    agent_id: Optional[int] = None
    final_price: float
    transaction_type: ListingType
    transaction_date: datetime
    property: PropertySummary


class AgentDealOut(BaseModel):
    """What an agent sees of their own closed deals; the admin view has more."""
    model_config = ConfigDict(from_attributes=True)
    transaction_id: int
    buyer_name: Optional[str] = None
    final_price: float
    transaction_type: ListingType
    transaction_date: datetime
    property: PropertySummary


class AdminPropertySummary(PropertySummary):
    owner: UserOut


class AdminDealOut(TransactionOut):
    buyer_name: Optional[str] = None
    buyer_phone: Optional[str] = None
    buyer: UserOut
    agent: Optional[UserOut] = None
    property: AdminPropertySummary


# ---------- Agent assignment (admin) ----------

class AgentAssignmentCreate(BaseModel):
    agent_id: int
    property_id: int
