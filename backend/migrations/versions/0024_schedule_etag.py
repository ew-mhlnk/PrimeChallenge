"""tournaments.schedule_etag: метка последнего прочитанного PDF с расписанием

Revision ID: 0024_schedule_etag
Revises: 0023_h2h_error
Create Date: 2026-12-30 22:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0024_schedule_etag'
down_revision: Union[str, Sequence[str], None] = '0023_h2h_error'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("tournaments", sa.Column("schedule_etag", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("tournaments", "schedule_etag")
