"""Saved searches with alerts, and blocked users."""
from alembic import op
import sqlalchemy as sa

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("block_reason", sa.String(300)))
    op.add_column("users", sa.Column("blocked_at", sa.DateTime))
    op.add_column("properties", sa.Column("first_live_at", sa.DateTime))
    # Listings that were already approved are not news. Those still waiting for a first approval are.
    op.execute("UPDATE properties SET first_live_at = COALESCE(created_at, CURRENT_TIMESTAMP) WHERE review_status NOT IN ('pending', 'rejected')")

    op.create_table(
        "saved_searches",
        sa.Column("search_id", sa.Integer, primary_key=True),
        sa.Column("buyer_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
        sa.Column("filters", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime),
    )
    op.create_index("ix_saved_searches_buyer_id", "saved_searches", ["buyer_id"])


def downgrade():
    op.drop_table("saved_searches")
    op.drop_column("properties", "first_live_at")
    op.drop_column("users", "blocked_at")
    op.drop_column("users", "block_reason")
