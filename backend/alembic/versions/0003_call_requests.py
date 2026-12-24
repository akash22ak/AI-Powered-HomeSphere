"""Store who to call on each request, and the buyer's contact on each deal."""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

COLUMNS = {"interests": ("contact_name", "contact_phone"), "transactions": ("buyer_name", "buyer_phone")}


def upgrade():
    for table, (name, phone) in COLUMNS.items():
        op.add_column(table, sa.Column(name, sa.String(120)))
        op.add_column(table, sa.Column(phone, sa.String(20)))
        # Older rows never asked, so use the buyer's account details.
        op.execute(
            f"UPDATE {table} SET "
            f"{name} = (SELECT u.name FROM users u WHERE u.user_id = {table}.buyer_id), "
            f"{phone} = (SELECT u.phone FROM users u WHERE u.user_id = {table}.buyer_id)"
        )


def downgrade():
    for table, columns in COLUMNS.items():
        for column in columns:
            op.drop_column(table, column)
