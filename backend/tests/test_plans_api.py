def seed(client):
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 17]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "weekly_hours": 40, "skills": ["english"],
        "team_ids": [team_id]}).json()["id"]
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
