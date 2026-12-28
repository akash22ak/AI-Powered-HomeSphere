import enum
from datetime import datetime

from sqlalchemy import (
    LargeBinary, Column, Integer, String, Float, Boolean, ForeignKey, Date, DateTime,
    Enum, JSON, Text, UniqueConstraint, false, true
)
from sqlalchemy.orm import relationship

from .database import Base


class UserRole(str, enum.Enum):
    buyer = "buyer"
    seller = "seller"
    agent = "agent"
    admin = "admin"


class ListingType(str, enum.Enum):
    sale = "sale"
    rent = "rent"


class PropertyStatus(str, enum.Enum):
    available = "available"
    held = "held"
    sold = "sold"
    rented = "rented"


class ReviewStatus(str, enum.Enum):
    pending = "pending"      # waiting for an admin
    live = "live"            # approved and public
    rejected = "rejected"    # sent back to the seller with a note
    withdrawn = "withdrawn"  # taken down by the seller
    expired = "expired"      # hidden until the seller confirms it is still available
    taken_down = "taken_down"  # taken down by an admin


class VisitStatus(str, enum.Enum):
    requested = "requested"
    confirmed = "confirmed"
    declined = "declined"


class InterestStatus(str, enum.Enum):
    pending = "pending"
    contacted = "contacted"
    closed = "closed"
    rejected = "rejected"


class User(Base):
    __tablename__ = "users"

    user_id = Column(Integer, primary_key=True, index=True)
    role = Column(Enum(UserRole), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(150), unique=True, nullable=False, index=True)
    phone = Column(String(20))
    password_hash = Column(String(255), nullable=False)
    # Removed agents and blocked users are deactivated, never deleted, so past deals keep their people.
    is_active = Column(Boolean, nullable=False, default=True, server_default=true())
    block_reason = Column(String(300))  # given by an admin; the blocked person sees it
    blocked_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)

    properties_owned = relationship("Property", back_populates="owner", foreign_keys="Property.owner_id")


class Property(Base):
    __tablename__ = "properties"

    property_id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    listing_type = Column(Enum(ListingType), nullable=False, index=True)

    city = Column(String(100), nullable=False, index=True)
    locality = Column(String(150), index=True)
    address = Column(String(255))

    bhk = Column(Integer, index=True)
    area_sqft = Column(Float)
    property_type = Column(String(50))  # apartment / villa / independent_house / plot

    status = Column(Enum(PropertyStatus), default=PropertyStatus.available, index=True)
    description = Column(Text)

    # Shown on the property page; all optional.
    project_name = Column(String(150))
    builder_name = Column(String(150))
    highlights = Column(JSON, nullable=False, default=list, server_default="[]")
    amenities = Column(JSON, nullable=False, default=list, server_default="[]")
    possession_status = Column(String(20))  # ready / under_construction
    possession_date = Column(Date)
    rera_number = Column(String(50))  # as given by the seller, not checked with RERA
    no_brokerage = Column(Boolean, nullable=False, default=False, server_default=false())

    review_status = Column(
        Enum(ReviewStatus, native_enum=False, length=20),
        nullable=False, default=ReviewStatus.pending, server_default="pending", index=True,
    )
    review_note = Column(String(300))  # why an admin sent it back or took it down
    taken_down_at = Column(DateTime)  # by the seller or an admin; empty once it is sent for approval again
    confirmed_at = Column(DateTime, default=datetime.utcnow)  # when the seller last said it is available
    reminded_at = Column(DateTime)  # when they were asked again; empty once they answer
    first_live_at = Column(DateTime)  # buyers with a matching saved search are told once, at this moment

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    owner = relationship("User", back_populates="properties_owned", foreign_keys=[owner_id], lazy="selectin")
    sale_detail = relationship("SaleDetail", back_populates="property", uselist=False, cascade="all, delete-orphan")
    rental_detail = relationship("RentalDetail", back_populates="property", uselist=False, cascade="all, delete-orphan")
    agent_assignments = relationship("AgentAssignment", back_populates="property", cascade="all, delete-orphan")
    interests = relationship("Interest", back_populates="property", cascade="all, delete-orphan")
    photos = relationship(
        "PropertyPhoto", cascade="all, delete-orphan", order_by="PropertyPhoto.photo_id", lazy="selectin"
    )
    floor_plans = relationship(
        "FloorPlan", cascade="all, delete-orphan", order_by="FloorPlan.plan_id", lazy="selectin"
    )

    @property
    def posted_by(self) -> str:
        return self.owner.name

    @property
    def agent(self):
        return self.agent_assignments[0].agent if self.agent_assignments else None

    @property
    def taken_down_note(self):
        """The admin's reply, for the buyers waiting on this listing."""
        return self.review_note if self.review_status == ReviewStatus.taken_down else None


class PropertyPhoto(Base):
    __tablename__ = "property_photos"

    photo_id = Column(Integer, primary_key=True)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False, index=True)
    filename = Column(String(60), nullable=False)

    @property
    def url(self) -> str:
        return f"/uploads/{self.filename}"


class FloorPlan(Base):
    __tablename__ = "floor_plans"

    plan_id = Column(Integer, primary_key=True)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False, index=True)
    bedrooms = Column(Integer, nullable=False)
    area_sqft = Column(Float, nullable=False)
    price = Column(Float, nullable=False)  # monthly rent on a rental
    filename = Column(String(60))

    @property
    def url(self):
        return f"/uploads/{self.filename}" if self.filename else None


class ListingVector(Base):
    """What a listing means, as numbers. Made by matching.py; can be rebuilt at any time."""
    __tablename__ = "listing_vectors"

    property_id = Column(Integer, ForeignKey("properties.property_id", ondelete="CASCADE"), primary_key=True)
    model = Column(String(100), nullable=False)
    digest = Column(String(64), nullable=False)  # changes when the listing's text or the model does
    vector = Column(LargeBinary, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    notification_id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False, index=True)
    text = Column(String(400), nullable=False)
    link = Column(String(200), nullable=False)  # a page of the site
    is_read = Column(Boolean, nullable=False, default=False, server_default=false())
    created_at = Column(DateTime, default=datetime.utcnow)


class ListingReport(Base):
    """Someone says a listing is wrong. Open until an admin resolves it, then kept as history."""
    __tablename__ = "listing_reports"

    report_id = Column(Integer, primary_key=True)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    reason = Column(String(20), nullable=False)
    details = Column(String(500))
    created_at = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime)
    taken_down = Column(Boolean)  # the decision; empty while open, and on reports closed before it was recorded
    reply = Column(String(300))

    property = relationship("Property")
    user = relationship("User")


class LocalityReview(Base):
    __tablename__ = "locality_reviews"

    review_id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    city = Column(String(100), nullable=False, index=True)
    locality = Column(String(150), nullable=False, index=True)
    connectivity = Column(Integer, nullable=False)
    lifestyle = Column(Integer, nullable=False)
    safety = Column(Integer, nullable=False)
    green_area = Column(Integer, nullable=False)
    likes = Column(JSON, nullable=False, default=list)
    dislikes = Column(JSON, nullable=False, default=list)
    comment = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (UniqueConstraint("user_id", "city", "locality", name="uq_review_user_locality"),)

    user = relationship("User", lazy="selectin")

    @property
    def rating(self) -> float:
        return (self.connectivity + self.lifestyle + self.safety + self.green_area) / 4

    @property
    def reviewer(self) -> str:
        return self.user.name


class Shortlist(Base):
    __tablename__ = "shortlists"

    buyer_id = Column(Integer, ForeignKey("users.user_id"), primary_key=True)
    property_id = Column(Integer, ForeignKey("properties.property_id"), primary_key=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ListingView(Base):
    """How often a listing's page was opened on one day (UTC). Nothing about who opened it."""
    __tablename__ = "listing_views"

    property_id = Column(Integer, ForeignKey("properties.property_id"), primary_key=True)
    day = Column(Date, primary_key=True)
    views = Column(Integer, nullable=False)


class SavedSearch(Base):
    """A buyer is told when a new listing fits it."""
    __tablename__ = "saved_searches"

    search_id = Column(Integer, primary_key=True)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False, index=True)
    filters = Column(JSON, nullable=False)  # the ones given, as in schemas.ListingFilters
    created_at = Column(DateTime, default=datetime.utcnow)


class SaleDetail(Base):
    __tablename__ = "sale_details"

    property_id = Column(Integer, ForeignKey("properties.property_id"), primary_key=True)
    sale_price = Column(Float, nullable=False)
    price_per_sqft = Column(Float)
    year_of_construction = Column(Integer)

    property = relationship("Property", back_populates="sale_detail")


class RentalDetail(Base):
    __tablename__ = "rental_details"

    property_id = Column(Integer, ForeignKey("properties.property_id"), primary_key=True)
    monthly_rent = Column(Float, nullable=False)
    security_deposit = Column(Float)
    furnishing_status = Column(String(30))  # unfurnished / semi_furnished / furnished
    available_from = Column(DateTime)

    property = relationship("Property", back_populates="rental_detail")


class AgentAssignment(Base):
    __tablename__ = "agent_assignments"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False)

    __table_args__ = (UniqueConstraint("agent_id", "property_id", name="uq_agent_property"),)

    property = relationship("Property", back_populates="agent_assignments")
    agent = relationship("User", foreign_keys=[agent_id])


class Interest(Base):
    __tablename__ = "interests"

    interest_id = Column(Integer, primary_key=True, index=True)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False)
    agent_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)
    # Who to call, as typed on the request; may differ from the buyer's account.
    contact_name = Column(String(120))
    contact_phone = Column(String(20))
    status = Column(Enum(InterestStatus), default=InterestStatus.pending, index=True)
    close_reason = Column(String(300))  # why it was rejected; for agents and admins only
    closed_at = Column(DateTime)
    visit_at = Column(DateTime)  # UTC
    visit_status = Column(Enum(VisitStatus, native_enum=False, length=20))
    created_at = Column(DateTime, default=datetime.utcnow)

    property = relationship("Property", back_populates="interests")
    buyer = relationship("User", foreign_keys=[buyer_id])
    agent = relationship("User", foreign_keys=[agent_id])


class Transaction(Base):
    __tablename__ = "transactions"

    transaction_id = Column(Integer, primary_key=True, index=True)
    property_id = Column(Integer, ForeignKey("properties.property_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    agent_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)

    # Copied from the winning call request when the deal closes.
    buyer_name = Column(String(120))
    buyer_phone = Column(String(20))

    final_price = Column(Float, nullable=False)
    transaction_type = Column(Enum(ListingType), nullable=False)
    transaction_date = Column(DateTime, default=datetime.utcnow)

    property = relationship("Property")
    buyer = relationship("User", foreign_keys=[buyer_id])
    agent = relationship("User", foreign_keys=[agent_id])
