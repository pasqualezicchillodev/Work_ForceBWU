from datetime import date as Date


def seed(client):
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "skills": ["english"],
        "max_days_per_week": 7, "team_ids": [team_id]}).json()["id"]
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1})
    return team_id, op_id


def make_plan(client, team_id):
    return client.post("/api/plans", json={
        "name": "W32", "team_ids": [team_id],
        "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()


def test_create_plan_merges_default_rules(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    assert plan["status"] == "draft"
    assert plan["rules"]["max_days_per_week"] == 5


def test_run_plan_survives_mvp_era_rules_without_homogeneity_weight(client):
    # MVP-era plans snapshotted rules before weight_week_homogeneity existed.
    # Running such a plan must not KeyError/500 at the solver objective.
    from app.db import get_db
    from app.main import app
    from app.models import Plan

    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)

    db = next(app.dependency_overrides[get_db]())
    row = db.get(Plan, plan["id"])
    row.rules = {k: v for k, v in row.rules.items() if k != "weight_week_homogeneity"}
    db.commit()
    db.close()

    res = client.post(f"/api/plans/{plan['id']}/run")
    assert res.status_code == 200
    assert res.json()["assignments"] == 1


def test_run_plan_generates_assignments(client):
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    res = client.post(f"/api/plans/{plan['id']}/run").json()
    assert res["assignments"] == 1
    assert res["alerts"] == []
    detail = client.get(f"/api/plans/{plan['id']}").json()
    assert detail["plan"]["status"] == "solved"
    assert detail["assignments"][0]["operator_id"] == op_id


def test_run_plan_reports_gap_alert(client):
    team_id, op_id = seed(client)
    client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-03"})
    plan = make_plan(client, team_id)
    res = client.post(f"/api/plans/{plan['id']}/run").json()
    assert res["assignments"] == 0
    assert res["alerts"][0]["type"] == "COVERAGE_GAP"
    assert res["alerts"][0]["reasons"][0]["reason"] == "absent"


def test_manual_edit_validation(client):
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    bad = [
        {"operator_id": op_id, "team_id": team_id, "date": "2026-08-03", "start_hour": 9, "end_hour": 13},
        {"operator_id": op_id, "team_id": team_id, "date": "2026-08-03", "start_hour": 14, "end_hour": 18},
    ]
    res = client.put(f"/api/plans/{plan['id']}/assignments", json=bad).json()
    assert any(v["code"] == "double_booking" for v in res["violations"])


def test_manual_edit_unknown_operator(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    bad = [
        {"operator_id": 999, "team_id": team_id, "date": "2026-08-03", "start_hour": 9, "end_hour": 17},
    ]
    res = client.put(f"/api/plans/{plan['id']}/assignments", json=bad)
    assert res.status_code == 200
    assert any(v["code"] == "unknown_operator" for v in res.json()["violations"])


def test_delete_plan(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    assert client.delete(f"/api/plans/{plan['id']}").status_code == 204
    assert client.get("/api/plans").json() == []


def test_run_plan_stores_break_hour_for_eight_hour_shift(client):
    team_id = client.post("/api/teams", json={
        "name": "T8", "service_hours": {"mon": [8, 20]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Otto", "daily_hours": 8, "max_days_per_week": 7,
        "team_ids": [team_id]}).json()["id"]
    for h in range(8, 16):
        client.post("/api/coverage", json={"team_id": team_id, "date": "2026-08-03",
                                            "hour": h, "required": 1})
    plan = client.post("/api/plans", json={"name": "P8", "team_ids": [team_id],
        "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()
    client.post(f"/api/plans/{plan['id']}/run")
    detail = client.get(f"/api/plans/{plan['id']}").json()
    a = detail["assignments"][0]
    assert a["end_hour"] - a["start_hour"] == 9
    assert a["break_hour"] is not None
    assert a["start_hour"] < a["break_hour"] < a["end_hour"]


def _infeasible(monkeypatch):
    from app.routers import plans as plans_router
    from app.solver.engine import SolveResult
    monkeypatch.setattr(plans_router, "solve_plan",
                        lambda *a, **k: SolveResult(status="INFEASIBLE"))


def test_run_infeasible_plan_returns_422_and_keeps_assignments(client, monkeypatch):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    assert client.post(f"/api/plans/{plan['id']}/run").json()["assignments"] == 1

    _infeasible(monkeypatch)
    res = client.post(f"/api/plans/{plan['id']}/run")
    assert res.status_code == 422
    assert "ore da contratto" in res.json()["detail"]
    detail = client.get(f"/api/plans/{plan['id']}").json()
    assert len(detail["assignments"]) == 1
    assert detail["plan"]["status"] == "solved"


def test_extend_infeasible_plan_returns_422_and_saves_nothing(client, monkeypatch):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")

    _infeasible(monkeypatch)
    res = client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})
    assert res.status_code == 422
    detail = client.get(f"/api/plans/{plan['id']}").json()
    assert detail["plan"]["end_date"] == "2026-08-03"
    assert len(detail["assignments"]) == 1
    rows = client.get(
        f"/api/coverage?team_id={team_id}&date_from=2026-08-10&date_to=2026-08-10").json()
    assert rows == []


def test_validate_reports_contract_days_after_manual_removal(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")
    res = client.put(f"/api/plans/{plan['id']}/assignments", json=[]).json()
    v = [x for x in res["violations"] if x["code"] == "contract_days"]
    assert v and v[0]["severity"] == "error"
    assert v[0]["detail"] == "0 giorni < 1 da contratto"


def test_deleted_plan_id_not_reused(client):
    # un'azione in attesa dell'assistente (run_plan/extend_plan) punta a un plan_id:
    # se l'id venisse riusato, confermarla agirebbe sul piano nuovo.
    team_id, _ = seed(client)
    old = make_plan(client, team_id)["id"]
    assert client.delete(f"/api/plans/{old}").status_code == 204
    assert make_plan(client, team_id)["id"] != old


def test_create_plan_rejects_end_before_start(client):
    team_id, _ = seed(client)
    res = client.post("/api/plans", json={
        "name": "Rovesciato", "team_ids": [team_id],
        "start_date": "2026-08-10", "end_date": "2026-08-03"})
    assert res.status_code == 422
    assert client.get("/api/plans").json() == []


def test_list_plans_survives_legacy_plan_with_end_before_start(client):
    # piani creati prima del controllo sulle date: la lista non deve diventare un 500,
    # sennò non si possono nemmeno vedere ed eliminare dall'interfaccia
    from app.db import get_db
    from app.main import app
    from app.models import Plan

    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    db = next(app.dependency_overrides[get_db]())
    row = db.get(Plan, plan["id"])
    row.start_date, row.end_date = row.end_date, row.start_date.replace(day=1)
    db.commit()
    db.close()

    assert client.get("/api/plans").status_code == 200
    assert client.get(f"/api/plans/{plan['id']}").status_code == 200


def test_create_plan_rejects_invalid_rules(client):
    # regole libere: {"min_rest_hours_between_shifts": null} passava e poi /run faceva 500
    team_id, _ = seed(client)
    base = {"name": "R", "team_ids": [team_id], "start_date": "2026-08-03", "end_date": "2026-08-03"}
    for rules in [{"min_rest_hours_between_shifts": None}, {"min_rest_hours_between_shifts": -1},
                  {"min_rest_days_per_week": 8}, {"evening_start_hour": 30},
                  {"solver_timeout_seconds": 0}, {"weight_shortfall": "molto"},
                  {"shift_durations": []}, {"min_rest_hour_between_shifts": 8}]:
        assert client.post("/api/plans", json={**base, "rules": rules}).status_code == 422, rules
    assert client.get("/api/plans").json() == []

    res = client.post("/api/plans", json={**base, "rules": {"min_rest_hours_between_shifts": 8}})
    assert res.status_code == 200
    assert res.json()["rules"]["min_rest_hours_between_shifts"] == 8
    assert res.json()["rules"]["weight_week_homogeneity"] == 3  # default riempito
    assert client.post(f"/api/plans/{res.json()['id']}/run").status_code == 200


def test_manual_edit_covering_gap_clears_stale_alert(client):
    # il solver lascia un buco (2 richiesti, 1 operatore); l'utente aggiunge un
    # secondo operatore a mano e salva: l'alert COVERAGE_GAP non deve restare.
    team_id, op_id = seed(client)
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 2})
    plan = make_plan(client, team_id)
    res = client.post(f"/api/plans/{plan['id']}/run").json()
    assert any(a["type"] == "COVERAGE_GAP" and a["hour"] == 9 for a in res["alerts"])
    bob = client.post("/api/operators", json={
        "name": "Bob", "daily_hours": 8, "max_days_per_week": 7,
        "team_ids": [team_id]}).json()["id"]
    anna = client.get(f"/api/plans/{plan['id']}").json()["assignments"][0]
    body = [{k: anna[k] for k in ("operator_id", "team_id", "date", "start_hour",
                                  "end_hour", "break_hour")},
            {"operator_id": bob, "team_id": team_id, "date": "2026-08-03",
             "start_hour": 9, "end_hour": 18, "break_hour": 13}]

    val = client.put(f"/api/plans/{plan['id']}/assignments", json=body).json()
    assert val["gaps"] == []

    alerts = client.get(f"/api/plans/{plan['id']}").json()["plan"]["alerts"]
    assert not [a for a in alerts if a["type"] == "COVERAGE_GAP" and a["hour"] == 9], alerts
    assert client.get("/api/plans").json()[0]["alerts"] == alerts


def _write_db(change):
    """Scrive direttamente nel DB, come i dati salvati prima dei controlli d'ingresso."""
    from app.db import get_db
    from app.main import app

    db = next(app.dependency_overrides[get_db]())
    change(db)
    db.commit()
    db.close()


def test_run_with_invalid_stored_rules_returns_422_not_500(client):
    # regole salvate prima di PlanRules: il piano non ha un PUT, quindi l'errore deve
    # dire quale piano e cosa non va, non diventare un 500 a /run, /validate e PUT
    from app.models import Plan

    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18], "tue": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "max_days_per_week": 7, "team_ids": [team_id]}).json()["id"]
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": [team_id],
                                           "start_date": "2026-08-03",
                                           "end_date": "2026-08-04"}).json()["id"]
    _write_db(lambda db: setattr(db.get(Plan, plan), "rules",
                                 {**db.get(Plan, plan).rules, "min_rest_hours_between_shifts": None}))
    shifts = [{"operator_id": op_id, "team_id": team_id, "date": d, "start_hour": 9,
               "end_hour": 18, "break_hour": 13} for d in ("2026-08-03", "2026-08-04")]

    for res in (client.post(f"/api/plans/{plan}/run"),
                client.post(f"/api/plans/{plan}/validate"),
                client.put(f"/api/plans/{plan}/assignments", json=shifts)):
        assert res.status_code == 422, res.text
        assert "W32" in res.json()["detail"] and "min_rest_hours_between_shifts" in res.json()["detail"]


def test_run_with_legacy_rule_key_still_works(client):
    # weight_stability è stata tolta dalle regole: i piani vecchi la hanno ancora
    from app.models import Plan

    team_id, _ = seed(client)
    plan = make_plan(client, team_id)["id"]
    _write_db(lambda db: setattr(db.get(Plan, plan), "rules",
                                 {**db.get(Plan, plan).rules, "weight_stability": 2}))
    assert client.post(f"/api/plans/{plan}/run").status_code == 200


def test_run_with_invalid_stored_service_hours_returns_422_not_500(client):
    # la vecchia UI accettava "9-30" e "9": turni oltre le 24 (poi 500 sul GET) o 500 a /run
    from app.models import Team

    team_id, _ = seed(client)
    plan = make_plan(client, team_id)["id"]
    for hours in ({"mon": [9, 30]}, {"mon": [9]}):
        _write_db(lambda db: setattr(db.get(Team, team_id), "service_hours", hours))
        res = client.post(f"/api/plans/{plan}/run")
        assert res.status_code == 422, (hours, res.text)
        assert "Support" in res.json()["detail"]
        assert client.get(f"/api/plans/{plan}").json()["assignments"] == []


def test_run_with_invalid_stored_absence_returns_422_not_500(client):
    from app.models import Absence

    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)["id"]
    _write_db(lambda db: db.add(Absence(operator_id=op_id, type="permit", start_hour=9,
                                        start_date=Date(2026, 8, 3), end_date=Date(2026, 8, 3))))
    res = client.post(f"/api/plans/{plan}/run")
    assert res.status_code == 422, res.text
    assert "Anna" in res.json()["detail"]


def test_run_with_stored_absence_of_unknown_type_still_works(client):
    # prima dei controlli il tipo era libero ("holiday", "ferie"): il solver non lo
    # legge, quindi un tipo sconosciuto non deve bloccare /run, /validate e PUT
    from app.models import Absence

    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)["id"]
    _write_db(lambda db: db.add(Absence(operator_id=op_id, type="holiday",
                                        start_date=Date(2026, 8, 10), end_date=Date(2026, 8, 10))))
    res = client.post(f"/api/plans/{plan}/run")
    assert res.status_code == 200, res.text
    assert client.post(f"/api/plans/{plan}/validate").status_code == 200
    shifts = client.get(f"/api/plans/{plan}").json()["assignments"]
    body = [{k: s[k] for k in ("operator_id", "team_id", "date", "start_hour", "end_hour",
                               "break_hour")} for s in shifts]
    assert client.put(f"/api/plans/{plan}/assignments", json=body).status_code == 200


def test_get_plan_survives_stored_shift_past_midnight(client):
    # turni generati da un team "9-30" prima dei controlli: il piano deve restare
    # leggibile per poterli correggere
    from app.models import Assignment

    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)["id"]
    _write_db(lambda db: db.add(Assignment(plan_id=plan, operator_id=op_id, team_id=team_id,
                                           date=Date(2026, 8, 3), start_hour=21, end_hour=30,
                                           break_hour=25)))
    res = client.get(f"/api/plans/{plan}")
    assert res.status_code == 200
    assert res.json()["assignments"][0]["end_hour"] == 30
