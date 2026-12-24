import re
from datetime import datetime, timezone
from typing import Annotated, Literal, Optional, List
from pydantic import AfterValidator, AwareDatetime, BaseModel, EmailStr, ConfigDict, Field, field_validator, model_validator

from .models import UserRole, ListingType, PropertyStatus, InterestStatus, ReviewStatus, VisitStatus

# The database stores UTC without saying so; label it, or browsers read it as local time.
UTCDateTime = Annotated[datetime, AfterValidator(lambda d: d if d.tzinfo else d.replace(tzinfo=timezone.utc))]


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
    sale_price: float = Field(gt=0)
    price_per_sqft: Optional[float] = None  # worked out from price and area when left out
    year_of_construction: Optional[int] = None


class RentalDetailIn(BaseModel):
    monthly_rent: float = Field(gt=0)
    security_deposit: Optional[float] = None
    furnishing_status: Optional[str] = None
    available_from: Optional[datetime] = None


class PropertyCreate(BaseModel):
    listing_type: ListingType
    city: str = Field(min_length=1, max_length=100)
    locality: Optional[str] = Field(default=None, max_length=150)
    address: Optional[str] = Field(default=None, max_length=255)
    bhk: Optional[int] = Field(default=None, ge=1, le=20)
    area_sqft: Optional[float] = Field(default=None, gt=0)
    property_type: Optional[str] = None
    description: Optional[str] = None

    sale_detail: Optional[SaleDetailIn] = None
    rental_detail: Optional[RentalDetailIn] = None

    @model_validator(mode="after")
    def check_details(self):
        if self.listing_type == ListingType.sale:
            if not self.sale_detail:
                raise ValueError("sale_detail is required for a sale listing")
            if self.sale_detail.price_per_sqft is None and self.area_sqft:
                self.sale_detail.price_per_sqft = round(self.sale_detail.sale_price / self.area_sqft, 2)
        elif not self.rental_detail:
            raise ValueError("rental_detail is required for a rent listing")
        return self


# The Out models drop the input limits, so older rows can always be read.
class SaleDetailOut(SaleDetailIn):
    model_config = ConfigDict(from_attributes=True)
    sale_price: float


class RentalDetailOut(RentalDetailIn):
    model_config = ConfigDict(from_attributes=True)
    monthly_rent: float


class PhotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    photo_id: int
    url: str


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
    review_status: ReviewStatus
    description: Optional[str] = None
    created_at: UTCDateTime
    photos: List[PhotoOut] = []

    sale_detail: Optional[SaleDetailOut] = None
    rental_detail: Optional[RentalDetailOut] = None


class PropertyPage(BaseModel):
    items: List[PropertyOut]
    total: int


class SellerPropertyOut(PropertyOut):
    review_note: Optional[str] = None
    open_leads: int = 0


class AdminListingOut(PropertyOut):
    owner: UserOut


class ReviewDecision(BaseModel):
    approve: bool
    note: Optional[str] = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def note_when_rejecting(self):
        if not self.approve and not (self.note or "").strip():
            raise ValueError("Tell the seller what to fix")
        return self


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
    visit_at: Optional[UTCDateTime] = None
    visit_status: Optional[VisitStatus] = None
    created_at: UTCDateTime
    property: PropertySummary


class LeadUpdate(BaseModel):
    status: Literal[InterestStatus.contacted, InterestStatus.rejected]


class VisitRequest(BaseModel):
    visit_at: AwareDatetime


class VisitDecision(BaseModel):
    status: Literal[VisitStatus.confirmed, VisitStatus.declined]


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
    transaction_date: UTCDateTime
    property: PropertySummary


class AgentDealOut(BaseModel):
    """What an agent sees of their own closed deals; the admin view has more."""
    model_config = ConfigDict(from_attributes=True)
    transaction_id: int
    buyer_name: Optional[str] = None
    final_price: float
    transaction_type: ListingType
    transaction_date: UTCDateTime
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
