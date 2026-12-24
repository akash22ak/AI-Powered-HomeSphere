"""Add users.is_active, and repair listings and leads that never got an agent."""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()))

    conn = op.get_bind()

    # Leads left open on a property that has already been sold or rented.
    conn.execute(sa.text(
        "UPDATE interests SET status = 'rejected' WHERE status IN ('pending', 'contacted') "
        "AND property_id IN (SELECT property_id FROM properties WHERE status IN ('sold', 'rented'))"
    ))

    # Give each open, unassigned listing to the agent with the fewest open ones.
    load = {
        agent_id: count for agent_id, count in conn.execute(sa.text(
            "SELECT u.user_id, COUNT(p.property_id) FROM users u "
            "LEFT JOIN agent_assignments a ON a.agent_id = u.user_id "
            "LEFT JOIN properties p ON p.property_id = a.property_id AND p.status IN ('available', 'held') "
            "WHERE u.role = 'agent' GROUP BY u.user_id"
        ))
    }
    if load:
        unassigned = conn.execute(sa.text(
            "SELECT property_id FROM properties WHERE status IN ('available', 'held') "
            "AND property_id NOT IN (SELECT property_id FROM agent_assignments) ORDER BY property_id"
        )).scalars().all()
        for property_id in unassigned:
            agent_id = min(load, key=lambda a: (load[a], a))
            load[agent_id] += 1
            conn.execute(
                sa.text("INSERT INTO agent_assignments (agent_id, property_id) VALUES (:a, :p)"),
                {"a": agent_id, "p": property_id},
            )

    conn.execute(sa.text(
        "UPDATE interests SET agent_id = (SELECT MIN(a.agent_id) FROM agent_assignments a "
        "WHERE a.property_id = interests.property_id) WHERE agent_id IS NULL"
    ))


def downgrade():
    op.drop_column("users", "is_active")
