import io


def post_csv(client, csv_data):
    return client.post(
        "/api/operators/import",
        files={"file": ("operators.csv", io.BytesIO(csv_data.encode()), "text/csv")},
    )


def make_operator(client, **overrides):
    body = {"name": "Mario Rossi", "daily_hours": 8, "max_days_per_week": 5,
            "overtime_allowed": False, "skills": [], "team_ids": []}
    body.update(overrides)
    return client.post("/api/operators", json=body).json()


def test_import_creates_operators(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,8,english\n"
        "Anna,Bianchi,6,\n"
    )
    res = post_csv(client, csv_data)
    assert res.status_code == 200
    assert res.json() == {"imported": 2, "errors": []}
    ops = {o["name"]: o for o in client.get("/api/operators").json()}
    assert ops["Mario Rossi"]["daily_hours"] == 8
    assert ops["Mario Rossi"]["skills"] == ["english"]
    assert ops["Mario Rossi"]["max_days_per_week"] == 5
    assert ops["Mario Rossi"]["overtime_allowed"] is False
    assert ops["Mario Rossi"]["team_ids"] == []
    assert ops["Anna Bianchi"]["skills"] == []


def test_import_upserts_by_name_case_insensitive(client):
    make_operator(client, daily_hours=4, max_days_per_week=4,
                  overtime_allowed=True, skills=["spanish"])
    res = post_csv(client, "nome,cognome,daily_hours,skill\nmario,ROSSI,8,english\n")
    assert res.json() == {"imported": 1, "errors": []}
    ops = client.get("/api/operators").json()
    assert len(ops) == 1
    op = ops[0]
    assert op["daily_hours"] == 8
    assert op["skills"] == ["english"]        # sostituita, non merged
    assert op["max_days_per_week"] == 4       # conservato
    assert op["overtime_allowed"] is True     # conservato
    assert op["name"] == "Mario Rossi"        # casing esistente conservato


def test_import_homonyms_error(client):
    make_operator(client)
    make_operator(client)
    res = post_csv(client, "nome,cognome,daily_hours,skill\nMario,Rossi,8,\n")
    body = res.json()
    assert body["imported"] == 0
    assert len(body["errors"]) == 1
    assert "riga 2" in body["errors"][0]
    assert len(client.get("/api/operators").json()) == 2  # nessuno toccato


def test_import_invalid_rows_partial(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,5,\n"
        ",Bianchi,8,\n"
        "Anna,Verdi,8,english\n"
    )
    res = post_csv(client, csv_data)
    body = res.json()
    assert body["imported"] == 1
    assert len(body["errors"]) == 2
    assert "riga 2" in body["errors"][0]
    assert "riga 3" in body["errors"][1]
    ops = client.get("/api/operators").json()
    assert [o["name"] for o in ops] == ["Anna Verdi"]


def test_import_duplicate_rows_same_file(client):
    csv_data = (
        "nome,cognome,daily_hours,skill\n"
        "Mario,Rossi,8,english\n"
        "Mario,Rossi,6,\n"
    )
    res = post_csv(client, csv_data)
    assert res.json() == {"imported": 2, "errors": []}
    ops = client.get("/api/operators").json()
    assert len(ops) == 1
    assert ops[0]["daily_hours"] == 6  # l'ultima riga vince


def test_import_non_numeric_daily_hours_italian_error(client):
    res = post_csv(client, "nome,cognome,daily_hours,skill\nMario,Rossi,otto,\n")
    body = res.json()
    assert body["imported"] == 0
    assert len(body["errors"]) == 1
    assert "riga 2" in body["errors"][0]
    assert "non è un numero" in body["errors"][0]


def test_import_missing_column_italian_error(client):
    res = post_csv(client, "Nome,cognome,daily_hours,skill\nMario,Rossi,8,\n")
    body = res.json()
    assert body["imported"] == 0
    assert len(body["errors"]) == 1
    assert "riga 2" in body["errors"][0]
    assert "colonna mancante" in body["errors"][0]
    assert "nome" in body["errors"][0]


def test_import_non_utf8_file_returns_400(client):
    res = client.post(
        "/api/operators/import",
        files={
            "file": (
                "ops.csv",
                io.BytesIO(
                    "nome,cognome,daily_hours,skill\nNicolò,Rossi,8,\n".encode("latin-1")
                ),
                "text/csv",
            )
        },
    )
    assert res.status_code == 400
    assert "codifica UTF-8" in res.json()["detail"]


def test_import_short_row_italian_error(client):
    res = post_csv(client, "nome,cognome,daily_hours,skill\nMario\n")
    body = res.json()
    assert body["imported"] == 0
    assert len(body["errors"]) == 1
    assert "riga 2" in body["errors"][0]
    assert "riga incompleta" in body["errors"][0]


def test_import_team_column_assigns_teams(client):
    a = client.post("/api/teams", json={"name": "Assistenza"}).json()["id"]
    v = client.post("/api/teams", json={"name": "Vendite"}).json()["id"]
    res = post_csv(client, (
        "nome,cognome,daily_hours,skill,team\n"
        "Mario,Rossi,8,,assistenza\n"
        "Anna,Bianchi,6,, Assistenza ; Vendite ;Assistenza\n"
        "Luca,Verdi,8,,\n"
    ))
    assert res.json() == {"imported": 3, "errors": []}
    ops = {o["name"]: o for o in client.get("/api/operators").json()}
    assert ops["Mario Rossi"]["team_ids"] == [a]
    assert ops["Anna Bianchi"]["team_ids"] == [a, v]
    assert ops["Luca Verdi"]["team_ids"] == []


def test_import_team_column_update_replaces_or_keeps(client):
    a = client.post("/api/teams", json={"name": "Assistenza"}).json()["id"]
    v = client.post("/api/teams", json={"name": "Vendite"}).json()["id"]
    make_operator(client, name="Mario Rossi", team_ids=[a])
    make_operator(client, name="Anna Bianchi", team_ids=[a])
    res = post_csv(client, (
        "nome,cognome,daily_hours,skill,team\n"
        "Mario,Rossi,8,,Vendite\n"
        "Anna,Bianchi,8,,\n"
    ))
    assert res.json() == {"imported": 2, "errors": []}
    ops = {o["name"]: o for o in client.get("/api/operators").json()}
    assert ops["Mario Rossi"]["team_ids"] == [v]
    assert ops["Anna Bianchi"]["team_ids"] == [a]


def test_import_team_column_unknown_team_is_row_error(client):
    client.post("/api/teams", json={"name": "Assistenza"})
    res = post_csv(client, (
        "nome,cognome,daily_hours,skill,team\n"
        "Mario,Rossi,8,,Assistenza;Marketing\n"
        "Anna,Bianchi,8,,Assistenza\n"
    ))
    body = res.json()
    assert body["imported"] == 1
    assert body["errors"] == ["riga 2: team inesistente: Marketing"]
    assert [o["name"] for o in client.get("/api/operators").json()] == ["Anna Bianchi"]


def test_import_normalizes_skill_case_and_spaces(client):
    res = post_csv(client, "nome,cognome,daily_hours,skill\nMario,Rossi,8, English \n")
    assert res.json() == {"imported": 1, "errors": []}
    assert client.get("/api/operators").json()[0]["skills"] == ["english"]


def test_create_and_update_normalize_skills(client):
    op = make_operator(client, skills=["English", "  FRENCH "])
    assert op["skills"] == ["english", "french"]
    body = {k: v for k, v in op.items() if k not in ("id", "weekly_hours")} | {"skills": [" English"]}
    assert client.put(f"/api/operators/{op['id']}", json=body).json()["skills"] == ["english"]
