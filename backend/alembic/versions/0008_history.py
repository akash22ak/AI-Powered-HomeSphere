"""Report history: what was decided and what the admin replied; listings an admin took down."""
from datetime import timedelta

from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("properties", sa.Column("taken_down_at", sa.DateTime))
    op.add_column("listing_reports", sa.Column("taken_down", sa.Boolean))
    op.add_column("listing_reports", sa.Column("reply", sa.String(300)))

    db = op.get_bind()
    properties = sa.table(
        "properties", sa.column("property_id", sa.Integer), sa.column("review_status", sa.String),
        sa.column("review_note", sa.String), sa.column("updated_at", sa.DateTime), sa.column("taken_down_at", sa.DateTime),
    )
    reports = sa.table(
        "listing_reports", sa.column("property_id", sa.Integer), sa.column("resolved_at", sa.DateTime),
        sa.column("taken_down", sa.Boolean), sa.column("reply", sa.String),
    )
    P, R = properties.c, reports.c
    # The date it was last changed is the closest we have.
    db.execute(properties.update().where(P.review_status == "withdrawn").values(taken_down_at=P.updated_at))

    # Until now a listing taken down after a report looked like one sent back at approval. The two
    # were saved together, so a report closed at the moment the listing changed took it down.
    # Other closed reports keep an empty decision, as it wasn't recorded.
    sent_back = db.execute(sa.select(P.property_id, P.review_note, P.updated_at).where(P.review_status == "rejected")).all()
    for property_id, note, changed in sent_back:
        closed = db.execute(sa.select(sa.func.max(R.resolved_at)).where(R.property_id == property_id)).scalar()
        if closed and changed and abs(closed - changed) < timedelta(seconds=5):
            db.execute(reports.update().where(R.property_id == property_id, R.resolved_at == closed).values(taken_down=True, reply=note))
            db.execute(
                properties.update().where(P.property_id == property_id).values(review_status="taken_down", taken_down_at=closed)
            )


def downgrade():
    # The old code doesn't know "taken_down"; it used "rejected".
    op.execute("UPDATE properties SET review_status = 'rejected' WHERE review_status = 'taken_down'")
    op.drop_column("listing_reports", "reply")
    op.drop_column("listing_reports", "taken_down")
    op.drop_column("properties", "taken_down_at")
