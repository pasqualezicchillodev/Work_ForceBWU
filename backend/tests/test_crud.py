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
