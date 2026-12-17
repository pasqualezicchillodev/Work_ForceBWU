def test_team_crud(client):
    res = client.post("/api/teams", json={"name": "Support", "service_hours": {"mon": [7, 21]}})
    assert res.status_code == 200
    team_id = res.json()["id"]
    res = client.put(f"/api/teams/{team_id}", json={"name": "Support", "service_hours": {"mon": [9, 23]}})
    assert res.json()["service_hours"]["mon"] == [9, 23]
    assert len(client.get("/api/teams").json()) == 1
    assert client.delete(f"/api/teams/{team_id}").status_code == 204
    assert client.get("/api/teams").json() == []


def test_operator_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 6, "skills": ["english"], "team_ids": [team_id]})
    assert res.status_code == 200
    body = res.json()
    assert body["max_days_per_week"] == 5
    assert body["daily_hours"] == 6
    assert body["weekly_hours"] == 30  # derivato 6*5


def test_operator_rejects_bad_daily_hours(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={
        "name": "X", "daily_hours": 5, "team_ids": [team_id]})
    assert res.status_code == 422


def test_absence_requires_existing_operator(client):
    res = client.post("/api/absences", json={
        "operator_id": 999, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-07"})
    assert res.status_code == 404


def test_absence_end_before_start_rejected(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    res = client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-07", "end_date": "2026-08-03"})
    assert res.status_code == 422


def test_absence_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    res = client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-07"})
    assert res.status_code == 200
    assert len(client.get("/api/absences").json()) == 1


def test_assign_team_batch(client):
    t1 = client.post("/api/teams", json={"name": "A"}).json()["id"]
    t2 = client.post("/api/teams", json={"name": "B"}).json()["id"]
    a = client.post("/api/operators", json={"name": "Uno", "team_ids": [t2]}).json()["id"]
    b = client.post("/api/operators", json={"name": "Due", "team_ids": [t1]}).json()["id"]
    c = client.post("/api/operators", json={"name": "Tre"}).json()["id"]

    res = client.post("/api/operators/assign-team", json={"operator_ids": [a, b], "team_id": t1})
    assert res.status_code == 200
    by_id = {o["id"]: o["team_ids"] for o in client.get("/api/operators").json()}
    assert sorted(by_id[a]) == sorted([t1, t2])
    assert by_id[b] == [t1]  # già nel team: nessun duplicato
    assert by_id[c] == []

    client.post("/api/operators/assign-team", json={"operator_ids": [a, b], "team_id": t1, "remove": True})
    by_id = {o["id"]: o["team_ids"] for o in client.get("/api/operators").json()}
    assert by_id[a] == [t2] and by_id[b] == []


def test_assign_team_batch_is_all_or_nothing(client):
    t = client.post("/api/teams", json={"name": "A"}).json()["id"]
    a = client.post("/api/operators", json={"name": "Uno"}).json()["id"]
    res = client.post("/api/operators/assign-team", json={"operator_ids": [a, 9999], "team_id": t})
    assert res.status_code == 404
    assert client.get("/api/operators").json()[0]["team_ids"] == []
    assert client.post("/api/operators/assign-team", json={"operator_ids": [a], "team_id": 9999}).status_code == 404
    assert client.post("/api/operators/assign-team", json={"operator_ids": [], "team_id": t}).status_code == 422


def test_deleted_operator_data_not_inherited_by_new_operator(client):
    # SQLite senza AUTOINCREMENT riusa l'id più alto cancellato: il nuovo operatore
    # ereditava assenze e turni del vecchio.
    team = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    client.post("/api/operators", json={"name": "Anna", "team_ids": [team]})
    old = client.post("/api/operators", json={"name": "Bruno", "team_ids": [team]}).json()["id"]
    client.post("/api/absences", json={"operator_id": old, "type": "vacation",
                                       "start_date": "2027-01-04", "end_date": "2027-01-08"})
    plan = client.post("/api/plans", json={"name": "Gen", "team_ids": [team],
                                           "start_date": "2027-01-04", "end_date": "2027-01-15"}).json()["id"]
    client.put(f"/api/plans/{plan}/assignments", json=[{
        "operator_id": old, "team_id": team, "date": "2027-01-11", "start_hour": 9, "end_hour": 17}])

    assert client.delete(f"/api/operators/{old}").status_code == 204
    new = client.post("/api/operators", json={"name": "New", "team_ids": [team]}).json()["id"]

    assert new != old
    assert client.get("/api/absences").json() == []
    assert client.get(f"/api/plans/{plan}").json()["assignments"] == []


def test_deleted_team_data_not_inherited_by_new_team(client):
    keep = client.post("/api/teams", json={"name": "A"}).json()["id"]
    old = client.post("/api/teams", json={"name": "B"}).json()["id"]
    client.post("/api/coverage", json={"team_id": old, "date": "2027-01-04", "hour": 9, "required": 2})
    op = client.post("/api/operators", json={"name": "Anna", "team_ids": [keep, old]}).json()["id"]
    plan = client.post("/api/plans", json={"name": "Gen", "team_ids": [keep, old],
                                           "start_date": "2027-01-04", "end_date": "2027-01-08"}).json()["id"]
    client.put(f"/api/plans/{plan}/assignments", json=[{
        "operator_id": op, "team_id": old, "date": "2027-01-04", "start_hour": 9, "end_hour": 17}])

    assert client.delete(f"/api/teams/{old}").status_code == 204
    new = client.post("/api/teams", json={"name": "Nuovo"}).json()["id"]

    assert new != old
    assert client.get("/api/coverage").json() == []
    assert client.get("/api/operators").json()[0]["team_ids"] == [keep]
    detail = client.get(f"/api/plans/{plan}").json()
    assert detail["plan"]["team_ids"] == [keep]
    assert detail["assignments"] == []


def test_duplicate_team_name_returns_409(client):
    first = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    other = client.post("/api/teams", json={"name": "Sales"}).json()["id"]

    res = client.post("/api/teams", json={"name": "Support"})
    assert res.status_code == 409
    assert res.json()["detail"] == "Team già esistente"

    res = client.put(f"/api/teams/{other}", json={"name": "Support"})
    assert res.status_code == 409
    assert res.json()["detail"] == "Team già esistente"

    # rinominare un team con il proprio nome resta ammesso, e la sessione è ancora usabile
    assert client.put(f"/api/teams/{first}", json={"name": "Support"}).status_code == 200
    assert sorted(t["name"] for t in client.get("/api/teams").json()) == ["Sales", "Support"]


def test_team_rejects_invalid_service_hours(client):
    # orari che il solver non sa usare: un solo numero faceva 500 a /run, 9-30 creava
    # turni oltre le 24 (poi 500 su GET del piano), 18-9 chiudeva il giorno in silenzio
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    bad = [{"mon": [9]}, {"mon": [9, 30]}, {"mon": [18, 9]}, {"mon": [9, 18, 20]},
           {"mon": [-1, 8]}, {"monday": [9, 18]}]
    for hours in bad:
        res = client.post("/api/teams", json={"name": f"X{hours}", "service_hours": hours})
        assert res.status_code == 422, hours
        res = client.put(f"/api/teams/{team_id}", json={"name": "Support", "service_hours": hours})
        assert res.status_code == 422, hours

    ok = {"mon": [0, 24], "tue": None, "sun": [9, 18]}
    res = client.put(f"/api/teams/{team_id}", json={"name": "Support", "service_hours": ok})
    assert res.status_code == 200
    assert res.json()["service_hours"] == ok


def test_absence_rejects_partial_or_invalid_hours_and_unknown_type(client):
    # un'assenza con solo start_hour passava e poi /run faceva 500 (confronto con None)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    base = {"operator_id": op_id, "type": "permit",
            "start_date": "2026-08-03", "end_date": "2026-08-03"}

    for extra in [{"start_hour": 9}, {"end_hour": 13}, {"start_hour": 9, "end_hour": 30},
                  {"start_hour": 13, "end_hour": 9}, {"start_hour": -1, "end_hour": 9},
                  {"type": "boh"}]:
        assert client.post("/api/absences", json={**base, **extra}).status_code == 422, extra

    res = client.post("/api/absences", json={**base, "start_hour": 9, "end_hour": 13})
    assert res.status_code == 200
    abs_id = res.json()["id"]
    assert client.put(f"/api/absences/{abs_id}", json={**base, "start_hour": 9}).status_code == 422
    assert client.get("/api/absences").json()[0]["end_hour"] == 13


def _solved_plan_without_gaps(client, team_ids):
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": team_ids,
                                           "start_date": "2026-08-03",
                                           "end_date": "2026-08-03"}).json()["id"]
    res = client.post(f"/api/plans/{plan}/run").json()
    assert not [a for a in res["alerts"] if a["type"] == "COVERAGE_GAP"], res["alerts"]
    return plan


def test_delete_operator_refreshes_alerts_of_solved_plans(client):
    # la cancellazione toglie i turni dell'operatore: il buco che lasciano deve
    # comparire negli alert salvati (badge, tab Alert, Frenk), non solo in /validate
    team = client.post("/api/teams", json={"name": "T", "service_hours": {"mon": [9, 18]}}).json()["id"]
    anna = client.post("/api/operators", json={"name": "Anna", "daily_hours": 8,
                                               "max_days_per_week": 7, "team_ids": [team]}).json()["id"]
    client.post("/api/coverage", json={"team_id": team, "date": "2026-08-03", "hour": 9, "required": 1})
    plan = _solved_plan_without_gaps(client, [team])

    assert client.delete(f"/api/operators/{anna}").status_code == 204

    alerts = client.get(f"/api/plans/{plan}").json()["plan"]["alerts"]
    gaps = [a for a in alerts if a["type"] == "COVERAGE_GAP" and a["hour"] == 9]
    assert gaps, alerts
    assert all(r["operator_id"] != anna for g in gaps for r in g["reasons"])
    assert client.get("/api/plans").json()[0]["alerts"] == alerts


def test_delete_team_drops_its_alerts_from_solved_plans(client):
    keep = client.post("/api/teams", json={"name": "A", "service_hours": {"mon": [9, 18]}}).json()["id"]
    old = client.post("/api/teams", json={"name": "B", "service_hours": {"mon": [9, 18]}}).json()["id"]
    client.post("/api/operators", json={"name": "Anna", "daily_hours": 8,
                                        "max_days_per_week": 7, "team_ids": [keep]})
    client.post("/api/coverage", json={"team_id": keep, "date": "2026-08-03", "hour": 9, "required": 1})
    # nessuno sul team B: il suo buco alle 10 è nell'alert del piano
    client.post("/api/coverage", json={"team_id": old, "date": "2026-08-03", "hour": 10, "required": 1})
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": [keep, old],
                                           "start_date": "2026-08-03",
                                           "end_date": "2026-08-03"}).json()["id"]
    res = client.post(f"/api/plans/{plan}/run").json()
    assert [a for a in res["alerts"] if a["type"] == "COVERAGE_GAP" and a["team_id"] == old]

    assert client.delete(f"/api/teams/{old}").status_code == 204

    alerts = client.get(f"/api/plans/{plan}").json()["plan"]["alerts"]
    assert not [a for a in alerts if a.get("team_id") == old], alerts


def test_delete_operator_not_blocked_by_other_plan_with_invalid_stored_rules(client):
    # un piano salvato con regole non valide non si può ricalcolare (422), ma non deve
    # impedire di cancellare un operatore del suo team
    from app.db import get_db
    from app.main import app
    from app.models import Plan

    team = client.post("/api/teams", json={"name": "T", "service_hours": {"mon": [9, 18]}}).json()["id"]
    anna = client.post("/api/operators", json={"name": "Anna", "daily_hours": 8,
                                               "max_days_per_week": 7, "team_ids": [team]}).json()["id"]
    client.post("/api/coverage", json={"team_id": team, "date": "2026-08-03", "hour": 9, "required": 1})
    plan = _solved_plan_without_gaps(client, [team])
    db = next(app.dependency_overrides[get_db]())
    db.get(Plan, plan).rules = {"min_rest_hours_between_shifts": None}
    db.commit()
    db.close()

    assert client.delete(f"/api/operators/{anna}").status_code == 204
    assert client.get("/api/operators").json() == []
    assert client.get(f"/api/plans/{plan}").json()["assignments"] == []


def test_operator_and_plan_reject_unknown_team_ids(client):
    # un team inesistente è il riferimento orfano che delete_team toglie: non deve
    # rientrare da create/update dell'operatore o dalla creazione di un piano
    team = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    res = client.post("/api/operators", json={"name": "X", "team_ids": [team, 999]})
    assert res.status_code == 404
    assert res.json()["detail"] == "Team non trovati: [999]"
    assert client.get("/api/operators").json() == []

    op = client.post("/api/operators", json={"name": "X", "team_ids": [team]}).json()["id"]
    assert client.put(f"/api/operators/{op}", json={"name": "X", "team_ids": [999]}).status_code == 404
    assert client.get("/api/operators").json()[0]["team_ids"] == [team]

    res = client.post("/api/plans", json={"name": "P", "team_ids": [999],
                                          "start_date": "2026-08-03", "end_date": "2026-08-03"})
    assert res.status_code == 404
    assert client.get("/api/plans").json() == []


def test_operator_and_plan_with_team_id_beyond_sqlite_integers_return_404(client):
    # un id oltre 2**63 fa alzare a sqlite3 un OverflowError: l'id non può esistere,
    # va trattato come team mancante e non diventare un 500
    huge = 10**30
    res = client.post("/api/operators", json={"name": "X", "team_ids": [huge]})
    assert res.status_code == 404, res.text
    assert res.json()["detail"] == f"Team non trovati: [{huge}]"

    op = client.post("/api/operators", json={"name": "X"}).json()["id"]
    assert client.put(f"/api/operators/{op}", json={"name": "X", "team_ids": [huge]}).status_code == 404

    res = client.post("/api/plans", json={"name": "P", "team_ids": [huge, -(2**63) - 1],
                                          "start_date": "2026-08-03", "end_date": "2026-08-03"})
    assert res.status_code == 404, res.text
    assert client.get("/api/plans").json() == []
