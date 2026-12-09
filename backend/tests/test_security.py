def test_write_from_foreign_origin_is_rejected(client):
    res = client.post("/api/plans/1/run", headers={"Origin": "https://evil.example"})
    assert res.status_code == 403


def test_write_from_frontend_origin_is_allowed(client):
    res = client.post("/api/plans/1/run", headers={"Origin": "http://localhost:5173"})
    assert res.status_code != 403
