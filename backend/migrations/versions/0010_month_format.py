"""tournaments.month in 'MM.YYYY' for admin-made tournaments

Revision ID: 0010_month_format
Revises: 0009_user_created_at
Create Date: 2026-12-09 20:40:00

"""
from typing import Sequence, Union

from alembic import op


revision: str = '0010_month_format'
down_revision: Union[str, Sequence[str], None] = '0009_user_created_at'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Турниры из админки получали месяц словом («Январь»), а календарь мини-аппа ждёт 'MM.YYYY'
    # и такие турниры не показывал. Пересчитываем по дате начала.
    op.execute("UPDATE tournaments SET month = to_char(start_date, 'MM.YYYY') WHERE start_date IS NOT NULL")


def downgrade() -> None:
    pass
