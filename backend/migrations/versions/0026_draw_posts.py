"""пост с основной сеткой для Telegram-канала: черновики, канал и текст, кому писать в бот

Revision ID: 0026_draw_posts
Revises: 0025_schedule_sheet
Create Date: 2027-01-01 00:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0026_draw_posts'
down_revision: Union[str, Sequence[str], None] = '0025_schedule_sheet'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("notify_draws", sa.Boolean, nullable=False, server_default=sa.false()))
    op.execute("UPDATE users SET notify_draws = notify_schedule")  # кто просил писать о расписании, ждёт и сетки
    op.create_table(
        "draw_posts",
        sa.Column("tournament_id", sa.Integer, sa.ForeignKey("tournaments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("version", sa.String(40), nullable=False),
        sa.Column("token", sa.String(16), nullable=False),
        sa.Column("card", sa.JSON, nullable=False),
        sa.Column("state", sa.String(10), nullable=False, server_default="new"),
        sa.Column("drafts", sa.JSON, nullable=False, server_default="{}"),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("tries", sa.Integer, nullable=False, server_default="0"),
        sa.Column("tried_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error", sa.String(300), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_by", sa.BigInteger, nullable=True),
        sa.Column("sheet_rows", sa.JSON, nullable=False, server_default="[]"),
        sa.Column("sheet_tried_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sheet_error", sa.String(300), nullable=True),
    )
    op.create_table(
        "draw_post_settings",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("channel", sa.String(64), nullable=True),
        sa.Column("channel_title", sa.String(200), nullable=True),
        sa.Column("template", sa.Text, nullable=True),
    )


def downgrade() -> None:
    op.drop_table("draw_post_settings")
    op.drop_table("draw_posts")
    op.drop_column("users", "notify_draws")
