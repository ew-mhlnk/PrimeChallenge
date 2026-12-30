"""пост с расписанием: русские написания, кому писать в бот, о чём бот уже написал

Revision ID: 0022_schedule_post
Revises: 0021_schedule_players
Create Date: 2026-12-30 13:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0022_schedule_post'
down_revision: Union[str, Sequence[str], None] = '0021_schedule_players'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("notify_schedule", sa.Boolean, nullable=False, server_default=sa.false()))
    op.create_table(
        "schedule_terms",
        sa.Column("key", sa.String(120), primary_key=True),
        sa.Column("ru", sa.String(120), nullable=False),
    )
    op.create_table(
        "schedule_notices",
        sa.Column("tournament_id", sa.Integer, sa.ForeignKey("tournaments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("matches", sa.JSON, nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("schedule_notices")
    op.drop_table("schedule_terms")
    op.drop_column("users", "notify_schedule")
