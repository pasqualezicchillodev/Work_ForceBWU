"""operator daily hours

Revision ID: 49b0506ac703
Revises: c608ba4f2271
Create Date: 2026-07-18 00:04:00.698615

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '49b0506ac703'
down_revision: Union[str, Sequence[str], None] = 'c608ba4f2271'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("operators") as b:
        b.add_column(sa.Column("daily_hours", sa.Integer(), nullable=False, server_default="8"))
    with op.batch_alter_table("operators") as b:
        b.drop_column("weekly_hours")
        b.drop_column("max_overtime_hours")


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("operators") as b:
        b.add_column(sa.Column("weekly_hours", sa.Integer(), nullable=False, server_default="40"))
        b.add_column(sa.Column("max_overtime_hours", sa.Integer(), nullable=False, server_default="0"))
    with op.batch_alter_table("operators") as b:
        b.drop_column("daily_hours")
