"""rooms: комнаты со входом за задания, описание комнаты

Revision ID: 0017_task_rooms
Revises: 0016_english
Create Date: 2026-12-26 21:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0017_task_rooms'
down_revision: Union[str, Sequence[str], None] = '0016_english'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("rooms", sa.Column("by_tasks", sa.Boolean, nullable=False, server_default=sa.false()))
    op.add_column("rooms", sa.Column("description", sa.String(500), nullable=True))
    op.add_column("rooms", sa.Column("description_en", sa.String(500), nullable=True))


def downgrade() -> None:
    op.drop_column("rooms", "description_en")
    op.drop_column("rooms", "description")
    op.drop_column("rooms", "by_tasks")
