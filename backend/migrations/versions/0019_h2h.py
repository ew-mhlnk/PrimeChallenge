"""h2h: личные встречи пар игроков из API-Tennis

Revision ID: 0019_h2h
Revises: 0018_site_schedule
Create Date: 2026-12-30 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0019_h2h'
down_revision: Union[str, Sequence[str], None] = '0018_site_schedule'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "h2h",
        sa.Column("key1", sa.String(20), primary_key=True),
        sa.Column("key2", sa.String(20), primary_key=True),
        sa.Column("wins1", sa.Integer, nullable=False, server_default="0"),
        sa.Column("wins2", sa.Integer, nullable=False, server_default="0"),
        sa.Column("matches", sa.JSON, nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=True, index=True),
        sa.Column("failed_at", sa.DateTime(timezone=True), nullable=True, index=True),
    )


def downgrade() -> None:
    op.drop_table("h2h")
