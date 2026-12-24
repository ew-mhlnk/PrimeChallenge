"""season_predictions: предикты на сезон

Revision ID: 0015_season_predictions
Revises: 0014_room_reports
Create Date: 2026-12-24 19:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0015_season_predictions'
down_revision: Union[str, Sequence[str], None] = '0014_room_reports'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Ответы на опрос перед сезоном: одна запись на игрока и год
    op.create_table(
        "season_predictions",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.BigInteger, sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("season", sa.Integer, nullable=False),
        sa.Column("code", sa.String(16), nullable=False, unique=True),
        sa.Column("answers", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "season", name="uq_season_prediction"),
    )


def downgrade() -> None:
    op.drop_table("season_predictions")
