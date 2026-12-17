from datetime import date

from app import i18n
from app.assistant import providers

EN = {"Accept-Language": "en-US,en;q=0.9"}
BAD_PLAN = {"name": "p", "team_ids": [], "start_date": "2026-02-10", "end_date": "2026-02-01"}
BAD_CSV = b"\xff\xfe nome"


def test_plan_not_found_language(client):
    assert client.get("/api/plans/999").json()["detail"] == "Piano non trovato"
    assert client.get("/api/plans/999", headers={"Accept-Language": "it"}).json()["detail"] == "Piano non trovato"
    assert client.get("/api/plans/999", headers=EN).json()["detail"] == "Plan not found"


def test_operator_not_found_language(client):
    body = {"operator_id": 999, "start_date": "2026-02-01", "end_date": "2026-02-02", "type": "vacation"}
    assert client.post("/api/absences", json=body).json()["detail"] == "Operatore non trovato"
    assert client.post("/api/absences", json=body, headers=EN).json()["detail"] == "Operator not found"


def test_validator_message_language(client):
    it = client.post("/api/plans", json=BAD_PLAN)
    en = client.post("/api/plans", json=BAD_PLAN, headers=EN)
    assert it.status_code == en.status_code == 422
    assert "La data di fine non può precedere la data di inizio" in str(it.json())
    assert "The end date cannot be before the start date" in str(en.json())


def test_csv_encoding_language(client):
    files = {"file": ("o.csv", BAD_CSV, "text/csv")}
    assert "codifica UTF-8" in client.post("/api/operators/import", files=files).json()["detail"]
    assert "UTF-8 encoding" in client.post("/api/operators/import", files=files, headers=EN).json()["detail"]


def test_csv_row_error_language(client):
    files = {"file": ("o.csv", b"nome,cognome,daily_hours\nA,B,7\n", "text/csv")}
    assert "non valido (ammessi 4, 6, 8)" in client.post("/api/operators/import", files=files).json()["errors"][0]
    err = client.post("/api/operators/import", files=files, headers=EN).json()["errors"][0]
    assert err.startswith("row 2:") and "not valid (allowed: 4, 6, 8)" in err


def test_system_prompt_language():
    it_prompt = providers.system_prompt("it")
    en_prompt = providers.system_prompt("en")
    assert "Rispondi SEMPRE in italiano" in it_prompt
    assert "Rispondi SEMPRE in italiano" in providers.system_prompt()
    assert "Always reply in English" in en_prompt
    assert "Rispondi SEMPRE in italiano" not in en_prompt
    assert "solver" in en_prompt
    assert "motivo pratico" in en_prompt
    assert "REGOLA FONDAMENTALE" not in it_prompt


def test_lang_from_header():
    assert i18n.parse_lang("en") == i18n.parse_lang("EN-gb,it;q=0.5") == "en"
    assert i18n.parse_lang("it") == i18n.parse_lang(None) == i18n.parse_lang("fr") == "it"


def test_same_keys_in_both_languages():
    assert i18n.MESSAGES["it"].keys() == i18n.MESSAGES["en"].keys()


def test_system_prompt_includes_today_date():
    monday = date(2026, 8, 3)
    it_prompt = providers.system_prompt("it", today=monday)
    en_prompt = providers.system_prompt("en", today=monday)
    assert "2026-08-03" in it_prompt and "lunedì" in it_prompt
    assert "2026-08-03" in en_prompt
    assert date.today().isoformat() in providers.system_prompt()
