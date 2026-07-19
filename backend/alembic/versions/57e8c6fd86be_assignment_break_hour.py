"""assignment break hour

Revision ID: 57e8c6fd86be
Revises: 49b0506ac703
Create Date: 2026-07-19 09:20:03.034846

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '57e8c6fd86be'
down_revision: Union[str, Sequence[str], None] = '49b0506ac703'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("assignments") as b:
        b.add_column(sa.Column("break_hour", sa.Integer(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("assignments") as b:
        b.drop_column("break_hour")
