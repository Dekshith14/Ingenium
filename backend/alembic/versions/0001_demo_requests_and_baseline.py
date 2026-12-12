"""Create demo_requests table baseline

Revision ID: 0001_demo_requests
Revises:
Create Date: 2026-12-12 19:25:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_demo_requests"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "demo_requests" not in inspector.get_table_names():
        op.create_table(
            "demo_requests",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("full_name", sa.Text(), nullable=False),
            sa.Column("work_email", sa.String(), nullable=False),
            sa.Column("company", sa.Text(), nullable=False),
            sa.Column("team_size", sa.String(), nullable=False, server_default="20-50"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="scheduled"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
            sa.CheckConstraint(
                "status IN ('scheduled','contacted','completed','archived')",
                name="demo_requests_status_check",
            ),
        )
        op.create_index("idx_demo_requests_work_email", "demo_requests", ["work_email"])
        op.create_index("idx_demo_requests_created_at", "demo_requests", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "demo_requests" in inspector.get_table_names():
        op.drop_index("idx_demo_requests_created_at", table_name="demo_requests")
        op.drop_index("idx_demo_requests_work_email", table_name="demo_requests")
        op.drop_table("demo_requests")
