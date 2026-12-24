"""Baseline: the schema as it was before migrations were introduced.

create_all skips tables that already exist, so this is safe on both an empty
database and one the app created itself.
"""
from alembic import op
import sqlalchemy as sa

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

metadata = sa.MetaData()
listing_type = sa.Enum("sale", "rent", name="listingtype", metadata=metadata)

sa.Table(
    "users", metadata,
    sa.Column("user_id", sa.Integer, primary_key=True, index=True),
    sa.Column("role", sa.Enum("buyer", "seller", "agent", "admin", name="userrole"), nullable=False, index=True),
    sa.Column("name", sa.String(120), nullable=False),
    sa.Column("email", sa.String(150), unique=True, nullable=False, index=True),
    sa.Column("phone", sa.String(20)),
    sa.Column("password_hash", sa.String(255), nullable=False),
    sa.Column("created_at", sa.DateTime),
)
sa.Table(
    "properties", metadata,
    sa.Column("property_id", sa.Integer, primary_key=True, index=True),
    sa.Column("owner_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
    sa.Column("listing_type", listing_type, nullable=False, index=True),
    sa.Column("city", sa.String(100), nullable=False, index=True),
    sa.Column("locality", sa.String(150), index=True),
    sa.Column("address", sa.String(255)),
    sa.Column("bhk", sa.Integer, index=True),
    sa.Column("area_sqft", sa.Float),
    sa.Column("property_type", sa.String(50)),
    sa.Column("status", sa.Enum("available", "held", "sold", "rented", name="propertystatus"), index=True),
    sa.Column("description", sa.Text),
    sa.Column("created_at", sa.DateTime),
    sa.Column("updated_at", sa.DateTime),
)
sa.Table(
    "sale_details", metadata,
    sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), primary_key=True),
    sa.Column("sale_price", sa.Float, nullable=False),
    sa.Column("price_per_sqft", sa.Float),
    sa.Column("year_of_construction", sa.Integer),
)
sa.Table(
    "rental_details", metadata,
    sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), primary_key=True),
    sa.Column("monthly_rent", sa.Float, nullable=False),
    sa.Column("security_deposit", sa.Float),
    sa.Column("furnishing_status", sa.String(30)),
    sa.Column("available_from", sa.DateTime),
)
sa.Table(
    "agent_assignments", metadata,
    sa.Column("id", sa.Integer, primary_key=True, index=True),
    sa.Column("agent_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
    sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
    sa.UniqueConstraint("agent_id", "property_id", name="uq_agent_property"),
)
sa.Table(
    "interests", metadata,
    sa.Column("interest_id", sa.Integer, primary_key=True, index=True),
    sa.Column("buyer_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
    sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
    sa.Column("agent_id", sa.Integer, sa.ForeignKey("users.user_id")),
    sa.Column("status", sa.Enum("pending", "contacted", "closed", "rejected", name="intereststatus"), index=True),
    sa.Column("created_at", sa.DateTime),
)
sa.Table(
    "transactions", metadata,
    sa.Column("transaction_id", sa.Integer, primary_key=True, index=True),
    sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
    sa.Column("buyer_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
    sa.Column("agent_id", sa.Integer, sa.ForeignKey("users.user_id")),
    sa.Column("final_price", sa.Float, nullable=False),
    sa.Column("transaction_type", listing_type, nullable=False),
    sa.Column("transaction_date", sa.DateTime),
)


def upgrade():
    metadata.create_all(op.get_bind())


def downgrade():
    metadata.drop_all(op.get_bind())
