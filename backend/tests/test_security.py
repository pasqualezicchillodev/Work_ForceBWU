def test_write_from_foreign_origin_is_rejected(client):
    res = client.post("/api/plans/1/run", headers={"Origin": "https://evil.example"})
    assert res.status_code == 403


def test_write_from_frontend_origin_is_allowed(client):
    res = client.post("/api/plans/1/run", headers={"Origin": "http://localhost:5173"})
    assert res.status_code != 403


def test_read_with_foreign_host_is_rejected(client):
    # DNS rebinding: una pagina su evil.example:8000 che poi risolve a 127.0.0.1 fa GET
    # same-origin senza Origin; solo l'header Host dice che non è il nostro server
    res = client.get("/api/operators", headers={"Host": "evil.example:8000"})
    assert res.status_code == 400
    assert client.get("/api/operators", headers={"Host": "localhost:8000"}).status_code == 200
    assert client.get("/api/operators", headers={"Host": "127.0.0.1:8000"}).status_code == 200
