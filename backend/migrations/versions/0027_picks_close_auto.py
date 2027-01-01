"""время закрытия прогнозов ставит сервер по первому матчу основной сетки

Revision ID: 0027_picks_close_auto
Revises: 0026_draw_posts
Create Date: 2027-01-01 08:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0027_picks_close_auto'
down_revision: Union[str, Sequence[str], None] = '0026_draw_posts'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Всё, что уже проставлено, поставил админ: false
    op.add_column("tournaments", sa.Column("picks_close_auto", sa.Boolean, nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("tournaments", "picks_close_auto")
