"""Fuller property pages, locality reviews, and reasons for rejected requests."""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

# (name, type, extra options)
PROPERTY_COLUMNS = [
    ("project_name", sa.String(150), {}),
    ("builder_name", sa.String(150), {}),
    ("highlights", sa.JSON, {"nullable": False, "server_default": "[]"}),
    ("amenities", sa.JSON, {"nullable": False, "server_default": "[]"}),
    ("possession_status", sa.String(20), {}),
    ("possession_date", sa.Date, {}),
    ("rera_number", sa.String(50), {}),
    ("no_brokerage", sa.Boolean, {"nullable": False, "server_default": sa.false()}),
]


def upgrade():
    for name, type_, options in PROPERTY_COLUMNS:
        op.add_column("properties", sa.Column(name, type_, **options))
    op.add_column("interests", sa.Column("close_reason", sa.String(300)))
    op.add_column("interests", sa.Column("closed_at", sa.DateTime))

    op.create_table(
        "floor_plans",
        sa.Column("plan_id", sa.Integer, primary_key=True),
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
        sa.Column("bedrooms", sa.Integer, nullable=False),
        sa.Column("area_sqft", sa.Float, nullable=False),
        sa.Column("price", sa.Float, nullable=False),
        sa.Column("filename", sa.String(60)),
    )
    op.create_index("ix_floor_plans_property_id", "floor_plans", ["property_id"])
    op.create_table(
        "locality_reviews",
        sa.Column("review_id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
        sa.Column("city", sa.String(100), nullable=False),
        sa.Column("locality", sa.String(150), nullable=False),
        sa.Column("connectivity", sa.Integer, nullable=False),
        sa.Column("lifestyle", sa.Integer, nullable=False),
        sa.Column("safety", sa.Integer, nullable=False),
        sa.Column("green_area", sa.Integer, nullable=False),
        sa.Column("likes", sa.JSON, nullable=False),
        sa.Column("dislikes", sa.JSON, nullable=False),
        sa.Column("comment", sa.Text),
        sa.Column("created_at", sa.DateTime),
        sa.UniqueConstraint("user_id", "city", "locality", name="uq_review_user_locality"),
    )
    op.create_index("ix_locality_reviews_city", "locality_reviews", ["city"])
    op.create_index("ix_locality_reviews_locality", "locality_reviews", ["locality"])


def downgrade():
    op.drop_table("locality_reviews")
    op.drop_table("floor_plans")
    op.drop_column("interests", "closed_at")
    op.drop_column("interests", "close_reason")
    for name, _, _ in reversed(PROPERTY_COLUMNS):
        op.drop_column("properties", name)
