import json
import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config

ALEMBIC_DIR = Path(__file__).resolve().parents[1] / "alembic"
BEFORE_AUTOINCREMENT = "57e8c6fd86be"


def alembic_config(monkeypatch, db_path: Path) -> Config:
    # env.py prende l'URL da app.db.DATABASE_URL: lo si punta a un file temporaneo
    monkeypatch.setattr("app.db.DATABASE_URL", f"sqlite:///{db_path.as_posix()}")
    cfg = Config()  # senza alembic.ini: env.py non riconfigura il logging di pytest
    cfg.set_main_option("script_location", str(ALEMBIC_DIR))
    return cfg


def test_upgrade_stops_id_reuse_and_drops_orphans_of_old_deletes(tmp_path, monkeypatch):
    db = tmp_path / "upgrade.db"
    cfg = alembic_config(monkeypatch, db)
    command.upgrade(cfg, BEFORE_AUTOINCREMENT)

    # stato lasciato dalle vecchie DELETE: team 3 e operatore 3 cancellati, i loro dati no
    con = sqlite3.connect(db)
    con.executescript("""
        INSERT INTO teams (id, name, service_hours) VALUES (1, 'A', '{}'), (2, 'B', '{}');
        INSERT INTO operators (id, name, daily_hours, max_days_per_week, overtime_allowed, skills, team_ids)
            VALUES (1, 'Anna', 8, 5, 0, '[]', '[1, 3]'), (2, 'Bruno', 8, 5, 0, '[]', '[2]');
        INSERT INTO plans (id, name, team_ids, start_date, end_date, status, rules, alerts, soft_report)
            VALUES (1, 'Gen', '[1, 3]', '2027-01-04', '2027-01-08', 'solved', '{}', '[]', '{}');
        INSERT INTO absences (id, operator_id, type, start_date, end_date) VALUES
            (1, 1, 'vacation', '2027-01-04', '2027-01-04'),
            (2, 3, 'vacation', '2027-01-04', '2027-01-08');
        INSERT INTO coverage_requirements (id, team_id, date, hour, required, required_skill, skill) VALUES
            (1, 1, '2027-01-04', 9, 1, 0, 'english'),
            (2, 3, '2027-01-04', 9, 2, 0, 'english');
        INSERT INTO assignments (id, plan_id, operator_id, team_id, date, start_hour, end_hour) VALUES
            (1, 1, 1, 1, '2027-01-05', 9, 17),
            (2, 1, 3, 1, '2027-01-05', 9, 17),
            (3, 1, 1, 3, '2027-01-06', 9, 17);
    """)
    con.commit()
    con.close()

    command.upgrade(cfg, "head")

    con = sqlite3.connect(db)
    q = lambda sql: con.execute(sql).fetchall()  # noqa: E731
    assert q("SELECT id, operator_id FROM absences") == [(1, 1)]
    assert q("SELECT id, team_id FROM coverage_requirements") == [(1, 1)]
    assert q("SELECT id FROM assignments") == [(1,)]
    assert [(i, json.loads(t)) for i, t in q("SELECT id, team_ids FROM operators")] == [(1, [1]), (2, [2])]
    assert json.loads(q("SELECT team_ids FROM plans")[0][0]) == [1]

    for table in ("teams", "operators", "plans"):
        con.execute(f"DELETE FROM {table} WHERE id = (SELECT max(id) FROM {table})")
    con.execute("INSERT INTO teams (name, service_hours) VALUES ('Nuovo', '{}')")
    con.execute("INSERT INTO operators (name, daily_hours, max_days_per_week, overtime_allowed, skills, team_ids)"
                " VALUES ('New', 8, 5, 0, '[]', '[]')")
    con.execute("INSERT INTO plans (name, team_ids, start_date, end_date, status, rules, alerts, soft_report)"
                " VALUES ('Nuovo', '[]', '2027-01-11', '2027-01-15', 'draft', '{}', '[]', '{}')")
    assert q("SELECT max(id) FROM teams") == [(3,)]
    assert q("SELECT max(id) FROM operators") == [(3,)]
    assert q("SELECT max(id) FROM plans") == [(2,)]
    con.close()

    command.downgrade(cfg, BEFORE_AUTOINCREMENT)  # il downgrade deve almeno girare


def test_upgrade_normalizes_existing_skills(tmp_path, monkeypatch):
    db = tmp_path / "skills.db"
    cfg = alembic_config(monkeypatch, db)
    command.upgrade(cfg, "87c4bb53e297")
    con = sqlite3.connect(db)
    con.executescript("""
        INSERT INTO teams (id, name, service_hours) VALUES (1, 'A', '{}');
        INSERT INTO operators (id, name, daily_hours, max_days_per_week, overtime_allowed, skills, team_ids)
            VALUES (1, 'Anna', 8, 5, 0, '["English", " french "]', '[]'), (2, 'Bruno', 8, 5, 0, '[]', '[]');
        INSERT INTO coverage_requirements (id, team_id, date, hour, required, required_skill, skill)
            VALUES (1, 1, '2027-01-04', 9, 1, 1, ' English');
    """)
    con.commit()
    con.close()

    command.upgrade(cfg, "head")

    con = sqlite3.connect(db)
    skills = [json.loads(s) for (s,) in con.execute("SELECT skills FROM operators ORDER BY id")]
    assert skills == [["english", "french"], []]
    assert con.execute("SELECT skill FROM coverage_requirements").fetchall() == [("english",)]
    con.close()
    command.downgrade(cfg, "87c4bb53e297")  # i dati restano normalizzati


def test_upgrade_adds_pending_action_batch_and_outcome(tmp_path, monkeypatch):
    db = tmp_path / "pending.db"
    cfg = alembic_config(monkeypatch, db)
    command.upgrade(cfg, "a3f1c9d27e54")

    con = sqlite3.connect(db)
    con.execute(
        "INSERT INTO pending_actions (id, tool_name, payload, status)"
        " VALUES (1, 'run_plan', '{\"plan_id\": 1}', 'confirmed')"
    )
    con.commit()
    con.close()

    command.upgrade(cfg, "head")

    con = sqlite3.connect(db)
    rows = con.execute("SELECT id, tool_name, status, batch_id, outcome FROM pending_actions").fetchall()
    assert rows == [(1, "run_plan", "confirmed", None, None)]
    con.execute(
        "INSERT INTO pending_actions (id, tool_name, payload, status, batch_id, outcome)"
        " VALUES (2, 'create_absence', '{}', 'confirmed', 'b1', '{\"created\": \"absence\"}')"
    )
    added = con.execute("SELECT batch_id, outcome FROM pending_actions WHERE id = 2").fetchone()
    assert added[0] == "b1" and json.loads(added[1]) == {"created": "absence"}
    con.close()

    command.downgrade(cfg, "a3f1c9d27e54")
    con = sqlite3.connect(db)
    cols = [r[1] for r in con.execute("PRAGMA table_info(pending_actions)").fetchall()]
    con.close()
    assert "batch_id" not in cols and "outcome" not in cols
