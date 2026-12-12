"""rooms: открытые и закрытые комнаты, заявки на вступление, жалобы

Revision ID: 0013_room_privacy
Revises: 0012_rooms
Create Date: 2026-12-12 16:50:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0013_room_privacy'
down_revision: Union[str, Sequence[str], None] = '0012_rooms'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Закрытая комната: вступление только после одобрения создателем, в каталоге её нет
    op.add_column("rooms", sa.Column("is_private", sa.Boolean, nullable=False, server_default=sa.false()))
    # member — в комнате, pending — заявка ждёт создателя
    op.add_column("room_members", sa.Column("status", sa.String(10), nullable=False, server_default="member"))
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
    op.drop_column("room_members", "status")
    op.drop_column("rooms", "is_private")
