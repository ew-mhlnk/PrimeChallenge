"""rooms: жалобы на комнаты

Revision ID: 0014_room_reports
Revises: 0013_room_privacy
Create Date: 2026-12-12 17:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0014_room_reports'
down_revision: Union[str, Sequence[str], None] = '0013_room_privacy'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Жалобы на комнату: одна от человека, видны в админке
    op.create_table(
        "room_reports",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("room_id", sa.Integer, sa.ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("reporter_id", sa.BigInteger, sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("reason", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("room_id", "reporter_id", name="uq_room_report"),
    )


def downgrade() -> None:
    op.drop_table("room_reports")
