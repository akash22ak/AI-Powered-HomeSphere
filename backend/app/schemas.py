import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal, Optional, List
from pydantic import AfterValidator, AwareDatetime, BaseModel, BeforeValidator, EmailStr, ConfigDict, Field, field_validator, model_validator

from .models import UserRole, ListingType, PropertyStatus, InterestStatus, ReviewStatus, VisitStatus

# The database stores UTC without saying so; label it, or browsers read it as local time.
UTCDateTime = Annotated[datetime, AfterValidator(lambda d: d if d.tzinfo else d.replace(tzinfo=timezone.utc))]


# Blank form fields are stored as "not given".
def _blank_to_none(value):
    return (value.strip() or None) if isinstance(value, str) else value


def OptionalText(max_length: int):
    return Annotated[Optional[Annotated[str, Field(max_length=max_length)]], BeforeValidator(_blank_to_none)]


def _clean_name(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Enter your name")
    return value


def _clean_phone(value: str) -> str:
    value = re.sub(r"[\s\-()]", "", value)
    if not re.fullmatch(r"\+?[0-9]{10,15}", value):
        raise ValueError("Enter a valid phone number with at least 10 digits")
    return value


Name = Annotated[str, Field(max_length=120), AfterValidator(_clean_name)]
Phone = Annotated[str, AfterValidator(_clean_phone)]
OptionalPhone = Annotated[Optional[Phone], BeforeValidator(_blank_to_none)]
# Capitals don't matter in an email address, so they are saved and compared in small letters.
Email = Annotated[EmailStr, Field(max_length=150), AfterValidator(str.lower)]
PropertyType = Literal["apartment", "villa", "independent_house", "plot"]
Furnishing = Literal["unfurnished", "semi_furnished", "furnished"]


# ---------- Auth / Users ----------

class UserCreate(BaseModel):
    role: UserRole
    name: Name
    email: Email
    phone: OptionalPhone = None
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
    email: Email
    password: str


class ProfileUpdate(BaseModel):
    name: Name
    phone: OptionalPhone = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class ForgotPassword(BaseModel):
    email: Email


class PasswordReset(BaseModel):
    token: str
    new_password: str = Field(min_length=8)


class BlockUser(BaseModel):
    reason: OptionalText(300) = None

    @model_validator(mode="after")
    def reason_given(self):
        if not self.reason:
            raise ValueError("Give a reason")
        return self


class AdminUserOut(UserOut):
    is_active: bool
    block_reason: Optional[str] = None
    blocked_at: Optional[UTCDateTime] = None
    created_at: Optional[UTCDateTime] = None
    open_listings: int = 0  # what blocking them would take down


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
    furnishing_status: Annotated[Optional[Furnishing], BeforeValidator(_blank_to_none)] = None
    available_from: Optional[datetime] = None


class PropertyCreate(BaseModel):
    listing_type: ListingType
    city: str = Field(min_length=1, max_length=100)
    locality: OptionalText(150) = None
    address: OptionalText(255) = None
    bhk: Optional[int] = Field(default=None, ge=1, le=20)
    area_sqft: Optional[float] = Field(default=None, gt=0)
    property_type: Annotated[Optional[PropertyType], BeforeValidator(_blank_to_none)] = None
    description: OptionalText(5000) = None

    project_name: OptionalText(150) = None
    builder_name: OptionalText(150) = None
    highlights: List[Annotated[str, Field(min_length=1, max_length=120)]] = Field(default=[], max_length=5)
    amenities: List[Annotated[str, Field(min_length=1, max_length=60)]] = Field(default=[], max_length=50)
    possession_status: Optional[Literal["ready", "under_construction"]] = None
    possession_date: Optional[date] = None
    rera_number: OptionalText(50) = None
    no_brokerage: bool = False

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
    furnishing_status: Optional[str] = None


class PhotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    photo_id: int
    url: str


class FloorPlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    plan_id: int
    bedrooms: int
    area_sqft: float
    price: float
    url: Optional[str] = None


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
    posted_by: str
    project_name: Optional[str] = None
    builder_name: Optional[str] = None
    highlights: List[str] = []
    amenities: List[str] = []
    possession_status: Optional[str] = None
    possession_date: Optional[date] = None
    rera_number: Optional[str] = None
    no_brokerage: bool = False
    photos: List[PhotoOut] = []
    floor_plans: List[FloorPlanOut] = []

    sale_detail: Optional[SaleDetailOut] = None
    rental_detail: Optional[RentalDetailOut] = None


class ListingFilters(BaseModel):
    """What a search can ask for, and what a buyer can save."""
    q: OptionalText(300) = Field(default=None, description="City and/or locality, e.g. 'Whitefield, Bangalore'")
    city: OptionalText(100) = None
    locality: OptionalText(150) = None
    listing_type: Optional[ListingType] = None
    property_type: Optional[PropertyType] = None
    bhk: Optional[int] = None
    bhk_min: Optional[int] = None
    price_min: Optional[float] = None
    price_max: Optional[float] = None
    area_min: Optional[float] = None
    area_max: Optional[float] = None
    furnishing: Optional[Furnishing] = Field(default=None, description="Rentals only; sales don't record it")
    possession: Optional[Literal["ready", "under_construction"]] = None
    amenities: OptionalText(500) = Field(default=None, description="Has all of these, e.g. 'Lift,Car Parking'")
    no_brokerage: bool = False
    with_photos: bool = False


class ListingQuery(ListingFilters):
    """The whole query string of a search."""
    status_filter: Optional[PropertyStatus] = Field(default=PropertyStatus.available, alias="status")
    like: Optional[str] = Field(default=None, max_length=300, description="Wishes in words, for sort=match")
    sort: Literal["newest", "price_low", "price_high", "area", "match"] = "newest"
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=12, ge=1, le=50)


class SavedSearchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    search_id: int
    filters: dict
    created_at: UTCDateTime


class PropertyPage(BaseModel):
    items: List[PropertyOut]
    total: int
    matched: bool = False  # sorted by how well they fit `like`


class SellerDealOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    buyer_name: Optional[str] = None
    final_price: float
    transaction_date: UTCDateTime


class SellerPropertyOut(PropertyOut):
    review_note: Optional[str] = None
    taken_down_at: Optional[UTCDateTime] = None
    agent: Optional[UserOut] = None
    deal: Optional[SellerDealOut] = None  # once sold or rented
    reminded_at: Optional[UTCDateTime] = None  # set while we wait for "still available"
    open_leads: int = 0
    # How buyers respond to it.
    views: int = 0
    views_week: int = 0  # today and the six days before
    shortlisted: int = 0
    callers: int = 0  # buyers who ever asked for a call


class ManagedListingOut(PropertyOut):
    """What the listing's agent and admins see."""
    owner: UserOut
    review_note: Optional[str] = None
    taken_down_at: Optional[UTCDateTime] = None


class AdminListingOut(ManagedListingOut):
    agent: Optional[UserOut] = None


class ReviewDecision(BaseModel):
    approve: bool
    note: Optional[str] = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def note_when_rejecting(self):
        if not self.approve and not (self.note or "").strip():
            raise ValueError("Tell the seller what to fix")
        return self


# ---------- Reports ----------

class ReportCreate(BaseModel):
    reason: Literal["sold", "wrong_price", "wrong_details", "fake", "other"]
    details: OptionalText(500) = None

    @model_validator(mode="after")
    def details_for_other(self):
        if self.reason == "other" and not self.details:
            raise ValueError("Tell us what is wrong")
        return self


class ReportBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    report_id: int
    reason: str
    details: Optional[str] = None
    created_at: UTCDateTime
    resolved_at: Optional[UTCDateTime] = None
    taken_down: Optional[bool] = None
    reply: Optional[str] = None


class ReportOut(ReportBase):
    user: UserOut
    property: AdminListingOut


class ReportDecision(BaseModel):
    take_down: bool
    reply: OptionalText(300) = None  # for whoever reported it, and for everyone concerned if it is taken down

    @model_validator(mode="after")
    def reply_given(self):
        if not self.reply:
            raise ValueError("Write a reply")
        return self


# ---------- Notifications ----------

class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    notification_id: int
    text: str
    link: str
    is_read: bool
    created_at: UTCDateTime


class NotificationList(BaseModel):
    unread: int
    items: List[NotificationOut]


# ---------- Interests ----------

class CallRequest(BaseModel):
    name: Name
    phone: Phone


class PropertySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    property_id: int
    listing_type: ListingType
    property_type: Optional[str] = None
    bhk: Optional[int] = None
    city: str
    locality: Optional[str] = None


class PropertyState(PropertySummary):
    """For the buyers concerned, who can't open the page of a listing that isn't live."""
    review_status: ReviewStatus
    taken_down_note: Optional[str] = None


class MyReportOut(ReportBase):
    property: PropertyState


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
    property: PropertyState


class LeadUpdate(BaseModel):
    status: Literal[InterestStatus.contacted, InterestStatus.rejected]
    reason: OptionalText(300) = None

    @model_validator(mode="after")
    def reason_when_rejecting(self):
        if self.status == InterestStatus.rejected and not self.reason:
            raise ValueError("Give a reason for not going ahead")
        return self


class ClosedLeadOut(BaseModel):
    """A buyer who didn't go ahead. The reason is not shown to the buyer."""
    model_config = ConfigDict(from_attributes=True)
    interest_id: int
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    close_reason: Optional[str] = None
    created_at: UTCDateTime
    closed_at: Optional[UTCDateTime] = None
    property: PropertySummary


class AdminClosedLeadOut(ClosedLeadOut):
    buyer: UserOut
    agent: Optional[UserOut] = None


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


# ---------- AI help ----------

class ListingFacts(BaseModel):
    """What the description writer may use. Address, RERA number and price are left out on purpose."""
    listing_type: ListingType
    city: str = Field(min_length=1, max_length=100)
    locality: OptionalText(150) = None
    property_type: OptionalText(50) = None
    bhk: Optional[int] = None
    area_sqft: Optional[float] = None
    project_name: OptionalText(150) = None
    builder_name: OptionalText(150) = None
    highlights: List[Annotated[str, Field(max_length=300)]] = Field(default=[], max_length=20)
    amenities: List[Annotated[str, Field(max_length=60)]] = Field(default=[], max_length=50)
    possession_status: Optional[Literal["ready", "under_construction"]] = None
    possession_date: Optional[date] = None
    no_brokerage: bool = False
    furnishing_status: OptionalText(50) = None
    year_of_construction: Optional[int] = None
    seller_notes: OptionalText(5000) = Field(default=None, validation_alias="description")


class DescriptionDraft(BaseModel):
    description: str


class SearchText(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    listing_type: Optional[ListingType] = None  # Buy or Rent, if already chosen on the page

    @field_validator("text")
    @classmethod
    def clean_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Say what you are looking for")
        return value.strip()


class SearchReading(BaseModel):
    """What the model fills in."""
    listing_type: Optional[Literal["sale", "rent"]] = None
    property_type: Optional[Literal["apartment", "villa", "independent_house", "plot"]] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    bhk: Optional[int] = None
    bhk_or_more: bool = False
    price_min: Optional[float] = None
    price_max: Optional[float] = None
    sort: Optional[Literal["newest", "price_low", "price_high", "area"]] = None
    wishes: List[str] = []  # what no filter covers, such as "quiet"


class SearchFilters(SearchReading):
    # Read by the rules only.
    furnishing: Optional[Furnishing] = None
    possession: Optional[Literal["ready", "under_construction"]] = None
    no_brokerage: bool = False
    note: Optional[str] = None


class PriceQuestion(BaseModel):
    listing_type: ListingType
    city: str = Field(min_length=1, max_length=100)
    locality: OptionalText(150) = None
    property_type: OptionalText(50) = None
    bhk: Optional[int] = None
    area_sqft: float = Field(gt=0)
    furnishing_status: OptionalText(50) = None
    year_of_construction: Optional[int] = None
    property_id: Optional[int] = None  # when editing, so a listing isn't compared with itself
    explain: bool = False  # let the AI word the explanation, which takes longer


class PriceExplanation(BaseModel):
    explanation: str


class PriceGuidance(BaseModel):
    count: int
    low: Optional[float] = None  # empty when there are too few similar listings
    mid: Optional[float] = None
    high: Optional[float] = None
    explanation: Optional[str] = None


# ---------- Locality reviews ----------

Rating = Annotated[int, Field(ge=1, le=5)]
Tags = Annotated[List[Annotated[str, Field(min_length=1, max_length=60)]], Field(max_length=10)]


class ReviewCreate(BaseModel):
    city: str
    locality: str
    connectivity: Rating
    lifestyle: Rating
    safety: Rating
    green_area: Rating
    likes: Tags = []
    dislikes: Tags = []
    comment: OptionalText(1000) = None


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    review_id: int
    user_id: int
    reviewer: str
    rating: float
    connectivity: int
    lifestyle: int
    safety: int
    green_area: int
    likes: List[str]
    dislikes: List[str]
    comment: Optional[str] = None
    created_at: UTCDateTime


class TagCount(BaseModel):
    tag: str
    count: int


class LocalityOut(BaseModel):
    """What HomeSphere knows about a locality: its own listings and user reviews."""
    listings_for_sale: int
    listings_for_rent: int
    avg_price_per_sqft: Optional[float] = None
    avg_rent: Optional[float] = None
    rating: Optional[float] = None
    features: dict[str, float] = {}
    stars: dict[int, int] = {}
    likes: List[TagCount] = []
    dislikes: List[TagCount] = []
    reviews: List[ReviewOut] = []
