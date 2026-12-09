import io


def make_team(client, name="Support"):
    return client.post("/api/teams", json={"name": name}).json()["id"]


def test_coverage_upsert(client):
    team_id = make_team(client)
    body = {"team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 3, "required_skill": 1}
    assert client.post("/api/coverage", json=body).status_code == 200
    body["required"] = 5
    client.post("/api/coverage", json=body)
    rows = client.get("/api/coverage", params={"team_id": team_id}).json()
    assert len(rows) == 1
    assert rows[0]["required"] == 5


def test_csv_import(client):
    team_id = make_team(client)
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "Support,2026-08-03,09:00,3,1\n"
        "Support,2026-08-03,10,4,2\n"
        "Ghost,2026-08-03,11,1,0\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode()), "text/csv")})
    assert res.status_code == 200
    assert res.json()["imported"] == 2
    assert "Ghost" in res.json()["errors"][0]
    rows = client.get("/api/coverage", params={"team_id": team_id}).json()
    assert {r["hour"]: r["required"] for r in rows} == {9: 3, 10: 4}


def test_csv_import_out_of_range_hour(client):
    make_team(client)
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "Support,2026-08-03,09:00,3,1\n"
        "Support,2026-08-03,25,4,2\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode()), "text/csv")})
    assert res.status_code == 200
    assert res.json()["imported"] == 1
    assert len(res.json()["errors"]) == 1


def test_csv_import_malformed_row(client):
    team_id = make_team(client)
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "Support,2026-08-03,09:00,3,1\n"
        "Support,2026-08-03\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode()), "text/csv")})
    assert res.status_code == 200
    assert res.json()["imported"] == 1
    assert len(res.json()["errors"]) == 1


def test_csv_import_duplicate_rows_last_wins(client):
    team_id = make_team(client, "A")
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "A,2027-01-04,9:00,3,0\n"
        "A,2027-01-04,9:00,5,1\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode()), "text/csv")})
    assert res.status_code == 200
    rows = client.get("/api/coverage", params={"team_id": team_id}).json()
    assert len(rows) == 1
    assert rows[0]["required"] == 5
    assert rows[0]["required_skill"] == 1


def test_csv_import_not_utf8_is_400(client):
    make_team(client, "Assistenza Più")
    csv_data = (
        "team,data,fascia,richiesti,richiesti_bilingue\n"
        "Assistenza Più,2027-01-04,9:00,3,0\n"
    )
    res = client.post("/api/coverage/import",
                      files={"file": ("forecast.csv", io.BytesIO(csv_data.encode("latin-1")), "text/csv")})
    assert res.status_code == 400
    assert "UTF-8" in res.json()["detail"]
