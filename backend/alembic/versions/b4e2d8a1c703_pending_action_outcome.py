"""pending action batch_id and outcome

Revision ID: b4e2d8a1c703
Revises: a3f1c9d27e54
Create Date: 2026-12-17 17:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b4e2d8a1c703"
down_revision: Union[str, Sequence[str], None] = "a3f1c9d27e54"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Aggiunge batch_id e outcome per riprendere la chat dopo conferma o rifiuto."""
    op.add_column("pending_actions", sa.Column("batch_id", sa.String(), nullable=True))
    op.add_column("pending_actions", sa.Column("outcome", sa.JSON(), nullable=True))


def downgrade() -> None:
    """Rimuove batch_id e outcome da pending_actions."""
    with op.batch_alter_table("pending_actions") as batch_op:
        batch_op.drop_column("outcome")
        batch_op.drop_column("batch_id")
