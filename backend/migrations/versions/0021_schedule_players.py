"""schedule_matches: игроки по отдельности (со страной и ID), стадия, «не раньше», расчётное время

Revision ID: 0021_schedule_players
Revises: 0020_draw_feed
Create Date: 2026-12-30 13:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0021_schedule_players'
down_revision: Union[str, Sequence[str], None] = '0020_draw_feed'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("schedule_matches", sa.Column("side1", sa.JSON, nullable=False, server_default="[]"))
    op.add_column("schedule_matches", sa.Column("side2", sa.JSON, nullable=False, server_default="[]"))
    op.add_column("schedule_matches", sa.Column("stage", sa.String(8), nullable=True))
    op.add_column("schedule_matches", sa.Column("not_before", sa.Boolean, nullable=False, server_default=sa.false()))
    op.add_column("schedule_matches", sa.Column("expected_at", sa.DateTime(timezone=True), nullable=True))
    # Ближайшая проверка перечитает все дни, а не только сегодня и завтра, и заполнит новые колонки
    op.execute("UPDATE tournaments SET schedule_full_at = NULL")


def downgrade() -> None:
    for name in ("expected_at", "not_before", "stage", "side2", "side1"):
        op.drop_column("schedule_matches", name)
