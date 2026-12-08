"""tournament card locked

Revision ID: 0007_card_locked
Revises: 0006_player_aliases
Create Date: 2026-12-08 16:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0007_card_locked'
down_revision: Union[str, Sequence[str], None] = '0006_player_aliases'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('tournaments', sa.Column('card_locked', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    op.drop_column('tournaments', 'card_locked')
