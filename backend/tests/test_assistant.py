import httpx


def configure(client):
    client.put("/api/settings/assistant", json={
        "provider": "anthropic", "api_key": "test-key", "base_url": "", "model": ""})


def make_fake_chat(responses):
    async def fake_chat(settings, messages, tools):
        return responses.pop(0)
    return fake_chat


def test_chat_requires_config(client):
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 400


def test_chat_read_tool_loop(client, monkeypatch):
    configure(client)
    client.post("/api/teams", json={"name": "Support"})
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "list_teams", "input": {}}]},
        {"text": "C'è un team: Support", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "che team ci sono?"}]})
    assert res.status_code == 200
    assert res.json()["reply"] == "C'è un team: Support"
    assert res.json()["pending_actions"] == []


def test_write_tool_needs_confirmation(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "weekly_hours": 40, "skills": ["english"], "team_ids": [team_id]}}]},
        {"text": "Ho preparato l'inserimento di Maria: conferma per procedere.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria, 40h, inglese"}]}).json()
    assert len(res["pending_actions"]) == 1
    assert client.get("/api/operators").json() == []          # non eseguito prima della conferma
    action_id = res["pending_actions"][0]["id"]
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 200
    ops = client.get("/api/operators").json()
    assert ops[0]["name"] == "Maria" and ops[0]["skills"] == ["english"]


def test_provider_http_error_returns_502(client, monkeypatch):
    configure(client)

    async def boom(settings, messages, tools):
        raise httpx.HTTPStatusError(
            "unauthorized",
            request=httpx.Request("POST", "http://x"),
            response=httpx.Response(401, request=httpx.Request("POST", "http://x")),
        )

    monkeypatch.setattr("app.routers.assistant.providers.chat", boom)
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 502
    assert "provider AI" in res.json()["detail"]
    assert "HTTP 401" in res.json()["detail"]


def test_set_coverage_nonexistent_team(client, monkeypatch):
    configure(client)
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "set_coverage", "input": {
            "team_id": 999, "date": "2026-08-03", "hour": 9, "required": 2}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "imposta copertura"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 200
    assert "error" in confirmed.json()["result"]
    assert client.get("/api/coverage").json() == []


def test_reject_action(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "weekly_hours": 40, "skills": [], "team_ids": [team_id]}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    client.post(f"/api/assistant/actions/{action_id}/reject")
    assert client.get("/api/operators").json() == []
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409
