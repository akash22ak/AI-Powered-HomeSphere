"""Photos, shortlists, listing approval and site visits."""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("properties", sa.Column("review_status", sa.String(20), nullable=False, server_default="pending"))
    op.add_column("properties", sa.Column("review_note", sa.String(300)))
    op.create_index("ix_properties_review_status", "properties", ["review_status"])
    # Everything listed before approval existed is already public.
    op.execute("UPDATE properties SET review_status = 'live'")

    op.add_column("interests", sa.Column("visit_at", sa.DateTime))
    op.add_column("interests", sa.Column("visit_status", sa.String(20)))

    op.create_table(
        "property_photos",
        sa.Column("photo_id", sa.Integer, primary_key=True),
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), nullable=False),
        sa.Column("filename", sa.String(60), nullable=False),
    )
    op.create_index("ix_property_photos_property_id", "property_photos", ["property_id"])
    op.create_table(
        "shortlists",
        sa.Column("buyer_id", sa.Integer, sa.ForeignKey("users.user_id"), primary_key=True),
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id"), primary_key=True),
        sa.Column("created_at", sa.DateTime),
    )


def downgrade():
    op.drop_table("shortlists")
    op.drop_table("property_photos")
    op.drop_column("interests", "visit_status")
    op.drop_column("interests", "visit_at")
    op.drop_index("ix_properties_review_status", "properties")
    op.drop_column("properties", "review_note")
    op.drop_column("properties", "review_status")
