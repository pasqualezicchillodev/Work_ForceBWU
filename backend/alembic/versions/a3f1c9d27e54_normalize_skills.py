"""normalize skills

Revision ID: a3f1c9d27e54
Revises: 87c4bb53e297
Create Date: 2026-12-10 12:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'a3f1c9d27e54'
down_revision: Union[str, Sequence[str], None] = '87c4bb53e297'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Skill in minuscolo e senza spazi ai bordi, come fa l'API al salvataggio."""
    conn = op.get_bind()
    for op_id, skills in conn.exec_driver_sql("SELECT id, skills FROM operators").fetchall():
        old = json.loads(skills) if isinstance(skills, str) else skills
        new = list(dict.fromkeys(s for s in (x.strip().lower() for x in old) if s))
        if new != old:
            conn.exec_driver_sql("UPDATE operators SET skills = ? WHERE id = ?", (json.dumps(new), op_id))
    conn.exec_driver_sql("UPDATE coverage_requirements SET skill = lower(trim(skill))")


def downgrade() -> None:
    """Niente da fare: i valori normalizzati non si possono riportare alla forma originale."""
