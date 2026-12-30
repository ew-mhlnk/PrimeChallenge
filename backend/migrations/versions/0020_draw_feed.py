"""tournaments: сетка из API-Tennis

Revision ID: 0020_draw_feed
Revises: 0018_site_schedule
Create Date: 2026-12-30 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0020_draw_feed'
down_revision: Union[str, Sequence[str], None] = '0018_site_schedule'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("tournaments", sa.Column("draw_feed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("tournaments", sa.Column("draw_feed", sa.JSON, nullable=True))


def downgrade() -> None:
    op.drop_column("tournaments", "draw_feed")
    op.drop_column("tournaments", "draw_feed_at")
