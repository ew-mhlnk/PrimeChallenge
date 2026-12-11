"""user_identities: вход на сайте через Telegram и Яндекс

Revision ID: 0011_user_identities
Revises: 0010_month_format
Create Date: 2026-12-11 21:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0011_user_identities'
down_revision: Union[str, Sequence[str], None] = '0010_month_format'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Каким способом человек входит. Telegram-пользователь — это users.user_id = его Telegram ID,
    # отдельная строка тут для него не обязательна. Пользователи без Telegram (Яндекс) получают
    # отрицательный user_id из последовательности: с Telegram ID он никогда не совпадёт.
    op.create_table(
        "user_identities",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.BigInteger, sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("provider", sa.String, nullable=False),
        sa.Column("provider_uid", sa.String, nullable=False),
        sa.Column("email", sa.String, nullable=True),
        sa.Column("avatar_url", sa.String, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("last_login_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("provider", "provider_uid", name="uq_identity_provider_uid"),
    )
    op.execute("CREATE SEQUENCE IF NOT EXISTS site_user_id_seq INCREMENT BY -1 START WITH -1 MAXVALUE -1")


def downgrade() -> None:
    op.drop_table("user_identities")
    op.execute("DROP SEQUENCE IF EXISTS site_user_id_seq")
