"""A vector for each listing, for search by meaning."""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "listing_vectors",
        sa.Column("property_id", sa.Integer, sa.ForeignKey("properties.property_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("model", sa.String(100), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("vector", sa.LargeBinary, nullable=False),
    )


def downgrade():
    op.drop_table("listing_vectors")
