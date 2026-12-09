"""ids never reused

Revision ID: 87c4bb53e297
Revises: 57e8c6fd86be
Create Date: 2026-12-09 10:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '87c4bb53e297'
down_revision: Union[str, Sequence[str], None] = '57e8c6fd86be'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# tabelle i cui id sono cancellabili e restano citati altrove (assenze, turni,
# copertura, team_ids, azioni in attesa dell'assistente)
TABLES = ("teams", "operators", "plans")


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    # Dati orfani lasciati dalle vecchie DELETE. Vanno tolti prima: la sequenza
    # AUTOINCREMENT parte dall'id più alto rimasto, quindi l'id di un record già
    # cancellato può ancora essere dato al prossimo, che li erediterebbe.
    conn.execute(sa.text(
        "DELETE FROM absences WHERE operator_id NOT IN (SELECT id FROM operators)"))
    conn.execute(sa.text(
        "DELETE FROM coverage_requirements WHERE team_id NOT IN (SELECT id FROM teams)"))
    conn.execute(sa.text(
        "DELETE FROM assignments WHERE operator_id NOT IN (SELECT id FROM operators)"
        " OR team_id NOT IN (SELECT id FROM teams) OR plan_id NOT IN (SELECT id FROM plans)"))
    team_ids = {row[0] for row in conn.execute(sa.text("SELECT id FROM teams"))}
    for table in ("operators", "plans"):
        for row_id, raw in conn.execute(sa.text(f"SELECT id, team_ids FROM {table}")).all():
            ids = json.loads(raw) or []
            kept = [t for t in ids if t in team_ids]
            if kept != ids:
                conn.execute(sa.text(f"UPDATE {table} SET team_ids = :ids WHERE id = :id"),
                             {"ids": json.dumps(kept), "id": row_id})

    for table in TABLES:
        with op.batch_alter_table(table, recreate="always",
                                  table_kwargs={"sqlite_autoincrement": True}):
            pass


def downgrade() -> None:
    """Downgrade schema."""
    # i dati orfani tolti dall'upgrade non tornano
    for table in TABLES:
        with op.batch_alter_table(table, recreate="always",
                                  table_kwargs={"sqlite_autoincrement": False}):
            pass
