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
