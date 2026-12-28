"""Notifications, "still available?" checks and listing reports."""
from datetime import datetime

from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("properties", sa.Column("confirmed_at", sa.DateTime))
    op.add_column("properties", sa.Column("reminded_at", sa.DateTime))
    # Every listing starts with a full 30 days, so none is hidden by the upgrade.
    properties = sa.table("properties", sa.column("confirmed_at", sa.DateTime))
    op.execute(properties.update().values(confirmed_at=datetime.utcnow()))

    op.create_table(
        "notifications",
        sa.Column("notification_id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
        sa.Column("text", sa.String(400), nullable=False),
        sa.Column("link", sa.String(200), nullable=False),
        sa.Column("is_read", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_table(
        "listing_reports",
        sa.Column("report_id", sa.Integer, primary_key=True),
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.user_id"), nullable=False),
        sa.Column("reason", sa.String(20), nullable=False),
        sa.Column("details", sa.String(500)),
        sa.Column("created_at", sa.DateTime),
        sa.Column("resolved_at", sa.DateTime),
    )
    op.create_index("ix_listing_reports_property_id", "listing_reports", ["property_id"])


def downgrade():
    op.drop_table("listing_reports")
    op.drop_table("notifications")
    # The old code doesn't know "expired"; its nearest meaning is taken down.
    op.execute("UPDATE properties SET review_status = 'withdrawn' WHERE review_status = 'expired'")
    op.drop_column("properties", "reminded_at")
    op.drop_column("properties", "confirmed_at")
