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
        "name": "Anna", "weekly_hours": 40, "team_ids": [team_id]}).json()["id"]
    res = client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-07", "end_date": "2026-08-03"})
    assert res.status_code == 422


def test_absence_crud(client):
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "weekly_hours": 40, "team_ids": [team_id]}).json()["id"]
    res = client.post("/api/absences", json={
        "operator_id": op_id, "type": "vacation",
        "start_date": "2026-08-03", "end_date": "2026-08-07"})
    assert res.status_code == 200
    assert len(client.get("/api/absences").json()) == 1
