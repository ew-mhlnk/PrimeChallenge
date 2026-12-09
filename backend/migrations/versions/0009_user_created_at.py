"""users.created_at

Revision ID: 0009_user_created_at
Revises: 0008_draw_locked
Create Date: 2026-12-09 10:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0009_user_created_at'
down_revision: Union[str, Sequence[str], None] = '0008_draw_locked'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('created_at', sa.DateTime(timezone=True), nullable=True))
    # Старым пользователям — дата первого прогноза (точной даты регистрации нет). Без прогнозов остаётся пусто.
    op.execute("""
        UPDATE users u SET created_at = f.first FROM (
            SELECT user_id, min(ts) AS first FROM (
                SELECT user_id, created_at AS ts FROM user_picks
                UNION ALL SELECT user_id, created_at FROM bracket_picks
                UNION ALL SELECT user_id, updated_at FROM finals_picks
                UNION ALL SELECT user_id, created_at FROM daily_picks) a
            WHERE ts IS NOT NULL GROUP BY user_id) f
        WHERE f.user_id = u.user_id
    """)
    # Новым — момент, когда запись появилась в базе
    op.alter_column('users', 'created_at', server_default=sa.func.now())


def downgrade() -> None:
    op.drop_column('users', 'created_at')
