"""Daily view counts, for the seller's dashboard."""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "listing_views",
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("views", sa.Integer, nullable=False),
    )


def downgrade():
    op.drop_table("listing_views")
