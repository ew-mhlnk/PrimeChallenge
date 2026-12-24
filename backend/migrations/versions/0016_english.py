"""english: название и описание турнира на английском, язык игрока

Revision ID: 0016_english
Revises: 0015_season_predictions
Create Date: 2026-12-24 22:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0016_english'
down_revision: Union[str, Sequence[str], None] = '0015_season_predictions'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("tournaments", sa.Column("name_en", sa.String(), nullable=True))
    op.add_column("tournaments", sa.Column("description_en", sa.String(), nullable=True))
    op.add_column("users", sa.Column("lang", sa.String(2), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "lang")
    op.drop_column("tournaments", "description_en")
    op.drop_column("tournaments", "name_en")
