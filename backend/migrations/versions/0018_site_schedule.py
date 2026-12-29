"""tournaments: ссылки на сайт тура; schedule_matches: расписание по кортам

Revision ID: 0018_site_schedule
Revises: 0017_task_rooms
Create Date: 2026-12-29 07:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0018_site_schedule'
down_revision: Union[str, Sequence[str], None] = '0017_task_rooms'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = (("draw_url", sa.String), ("schedule_url", sa.String),
           ("schedule_checked_at", sa.DateTime(timezone=True)), ("schedule_full_at", sa.DateTime(timezone=True)),
           ("schedule_error", sa.String), ("draw_checked_at", sa.DateTime(timezone=True)),
           ("draw_error", sa.String), ("draw_diff", sa.JSON))


def upgrade() -> None:
    for name, kind in COLUMNS:
        op.add_column("tournaments", sa.Column(name, kind, nullable=True))
    op.create_table(
        "schedule_matches",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("tournament_id", sa.Integer, sa.ForeignKey("tournaments.id", ondelete="CASCADE"),
                  nullable=False, index=True),
        sa.Column("key", sa.String(120), nullable=False),
        sa.Column("day", sa.Date, nullable=False),
        sa.Column("court", sa.String, nullable=False),
        sa.Column("court_order", sa.Integer, nullable=False),
        sa.Column("position", sa.Integer, nullable=False),
        sa.Column("round", sa.String, nullable=True),
        sa.Column("player1", sa.String, nullable=False),
        sa.Column("player2", sa.String, nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("time_text", sa.String, nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("changes", sa.JSON, nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("tournament_id", "key", name="uq_schedule_match"),
    )


def downgrade() -> None:
    op.drop_table("schedule_matches")
    for name, _ in reversed(COLUMNS):
        op.drop_column("tournaments", name)
