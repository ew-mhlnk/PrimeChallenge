"""player aliases

Revision ID: 0006_player_aliases
Revises: 0005_player_tour
Create Date: 2026-12-08 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0006_player_aliases'
down_revision: Union[str, Sequence[str], None] = '0005_player_tour'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'player_aliases',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('alias', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['player_id'], ['players.id'], name='fk_player_aliases_player', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('alias'),
    )
    op.create_index(op.f('ix_player_aliases_player_id'), 'player_aliases', ['player_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_player_aliases_player_id'), table_name='player_aliases')
    op.drop_table('player_aliases')
