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


def test_extend_moves_end_date(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")

    res = client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})
    assert res.status_code == 200
    assert res.json()["extended_to"] == "2026-08-10"
    assert client.get(f"/api/plans/{plan['id']}").json()["plan"]["end_date"] == "2026-08-10"


def test_extend_copies_last_week_coverage(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")

    client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})

    rows = client.get(
        f"/api/coverage?team_id={team_id}&date_from=2026-08-10&date_to=2026-08-10"
    ).json()
    assert len(rows) == 1
    assert rows[0]["hour"] == 9 and rows[0]["required"] == 1


def test_extend_does_not_overwrite_manually_set_coverage(client):
    team_id, _ = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")
    # l'utente ha già configurato a mano la copertura sulla data che verrebbe
    # coperta dalla copia automatica: non deve essere sovrascritta.
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-10", "hour": 9, "required": 5})

    client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})

    rows = client.get(
        f"/api/coverage?team_id={team_id}&date_from=2026-08-10&date_to=2026-08-10"
    ).json()
    assert len(rows) == 1
    assert rows[0]["required"] == 5


def test_extend_freezes_existing_assignments(client):
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")
    before = client.get(f"/api/plans/{plan['id']}").json()["assignments"]
    assert len(before) == 1 and before[0]["date"] == "2026-08-03"

    client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})

    after = client.get(f"/api/plans/{plan['id']}").json()["assignments"]
    old_week = [a for a in after if a["date"] == "2026-08-03"]
    new_week = [a for a in after if a["date"] == "2026-08-10"]
    assert len(old_week) == 1
    assert old_week[0]["operator_id"] == before[0]["operator_id"]
    assert old_week[0]["start_hour"] == before[0]["start_hour"]
    assert old_week[0]["end_hour"] == before[0]["end_hour"]
    assert len(new_week) == 1
    assert new_week[0]["operator_id"] == op_id


def test_extend_unknown_plan_404(client):
    res = client.post("/api/plans/999/extend", json={"weeks": 1})
    assert res.status_code == 404


def test_extend_solver_sees_copied_coverage(client):
    # con una sessione senza autoflush (come in produzione) la copertura copiata
    # deve comunque contare: required=2 con un solo operatore lascia un buco
    # anche nella settimana nuova.
    team_id, _ = seed(client)
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 2})
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")

    res = client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})

    assert res.status_code == 200
    assert any(a.get("date") == "2026-08-10" for a in res.json()["alerts"]), res.json()["alerts"]


def test_extend_lists_shifts_it_could_not_keep(client):
    # dopo il run le ore giornaliere di Anna passano da 8 a 6: il suo turno da 8h
    # non entra più nel catalogo e la rigenerazione lo cancella. L'estensione
    # deve dire quali turni non ha potuto tenere, non solo "fatto".
    team_id, op_id = seed(client)
    plan = make_plan(client, team_id)
    client.post(f"/api/plans/{plan['id']}/run")
    old = client.get(f"/api/plans/{plan['id']}").json()["assignments"][0]
    client.put(f"/api/operators/{op_id}", json={
        "name": "Anna", "daily_hours": 6, "skills": ["english"],
        "max_days_per_week": 7, "team_ids": [team_id]})

    res = client.post(f"/api/plans/{plan['id']}/extend", json={"weeks": 1})

    assert res.status_code == 200
    assert res.json()["dropped"] == [{
        "operator_id": op_id, "name": "Anna", "team_id": team_id, "date": "2026-08-03",
        "start_hour": old["start_hour"], "end_hour": old["end_hour"],
        "break_hour": old["break_hour"]}]
