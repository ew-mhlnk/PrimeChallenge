"""h2h.error: почему не удался последний запрос

Revision ID: 0023_h2h_error
Revises: 0022_schedule_post
Create Date: 2026-12-30 13:50:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0023_h2h_error'
down_revision: Union[str, Sequence[str], None] = '0022_schedule_post'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("h2h", sa.Column("error", sa.String(300), nullable=True))


def downgrade() -> None:
    op.drop_column("h2h", "error")
