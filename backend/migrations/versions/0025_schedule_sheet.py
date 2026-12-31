"""расписание в Google-таблице админов: какая таблица, что в неё записано, имена с листа Players

Revision ID: 0025_schedule_sheet
Revises: 0024_schedule_etag
Create Date: 2026-12-30 22:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0025_schedule_sheet'
down_revision: Union[str, Sequence[str], None] = '0024_schedule_etag'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "schedule_sheet",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("spreadsheet_id", sa.String(120), nullable=False),
        sa.Column("tab", sa.String(100), nullable=False),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("written", sa.JSON, nullable=False, server_default="{}"),
        sa.Column("players", sa.JSON, nullable=False, server_default="[]"),
        sa.Column("missing", sa.JSON, nullable=False, server_default="[]"),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error", sa.String(300), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("schedule_sheet")
