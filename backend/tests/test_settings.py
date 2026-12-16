def test_settings_default(client):
    res = client.get("/api/settings/assistant")
    assert res.status_code == 200
    assert res.json()["provider"] == "anthropic"
    assert res.json()["has_key"] is False
    assert "api_key" not in res.json()


def test_settings_roundtrip(client):
    body = {"provider": "openai", "api_key": "sk-test", "base_url": "https://api.openai.com/v1",
            "model": "gpt-4o"}
    assert client.put("/api/settings/assistant", json=body).status_code == 200
    assert client.get("/api/settings/assistant").json() == {
        "provider": "openai", "base_url": "https://api.openai.com/v1", "model": "gpt-4o",
        "has_key": True, "key_source": "db", "api_key_hint": "••••"}  #chiave corta: nessun carattere in chiaro


def test_settings_never_return_the_key_and_empty_put_keeps_it(client, monkeypatch):
    body = {"provider": "anthropic", "api_key": "sk-secret-1234", "base_url": "", "model": ""}
    put = client.put("/api/settings/assistant", json=body)
    assert "sk-secret" not in put.text
    got = client.get("/api/settings/assistant")
    assert "sk-secret" not in got.text
    assert got.json()["has_key"] is True
    assert got.json()["api_key_hint"] == "••••1234"

    # Salvare senza chiave (campo vuoto o assente) lascia quella già salvata.
    client.put("/api/settings/assistant", json={**body, "api_key": "", "model": "m1"})
    client.put("/api/settings/assistant", json={"provider": "anthropic", "base_url": "", "model": "m2"})
    assert client.get("/api/settings/assistant").json()["has_key"] is True

    seen = {}

    async def fake_chat(settings, messages, tools):
        seen.update(settings)
        return {"text": "ok", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 200
    assert seen["api_key"] == "sk-secret-1234" and seen["model"] == "m2"


def test_settings_default_base_url_prefilled(client):
    assert client.get("/api/settings/assistant").json()["base_url"] == "https://api.anthropic.com"


def test_settings_rejects_unknown_provider(client):
    body = {"provider": "foo", "api_key": "k", "base_url": "", "model": ""}
    assert client.put("/api/settings/assistant", json=body).status_code == 422


def test_google_provider_uses_gemini_openai_endpoint(monkeypatch):
    import asyncio
    from app.assistant import providers
    seen = {}

    async def fake_post(url, headers, body):
        seen.update(url=url, headers=headers, model=body["model"])
        return {"choices": [{"message": {"content": "ok"}}]}

    monkeypatch.setattr(providers, "_post", fake_post)
    out = asyncio.run(providers.chat({"provider": "google", "api_key": "g-key", "base_url": "", "model": ""},
                                     [{"role": "user", "content": "ciao"}], []))
    assert out == {"text": "ok", "tool_calls": []}
    assert seen["url"] == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert seen["headers"]["Authorization"] == "Bearer g-key"
    assert seen["model"] == "gemini-3.5-flash-lite"


def test_openai_path_returns_thought_signature_to_gemini(monkeypatch):
    import asyncio
    from app.assistant import providers
    sig = {"google": {"thought_signature": "abc"}}
    sent = []

    async def fake_post(url, headers, body):
        sent.append(body["messages"])
        return {"choices": [{"message": {"content": None, "tool_calls": [{
            "id": "c1", "type": "function", "extra_content": sig,
            "function": {"name": "list_teams", "arguments": "{}"}}]}}]}

    monkeypatch.setattr(providers, "_post", fake_post)
    settings = {"provider": "google", "api_key": "k", "base_url": "", "model": ""}
    out = asyncio.run(providers.chat(settings, [{"role": "user", "content": "team?"}], []))
    history = [{"role": "user", "content": "team?"},
               {"role": "assistant", "content": None, "tool_calls": out["tool_calls"]},
               {"role": "tool", "tool_call_id": "c1", "content": "[]"}]
    asyncio.run(providers.chat(settings, history, []))
    assert sent[1][2]["tool_calls"][0]["extra_content"] == sig


def test_settings_clear_key_removes_saved_key(client):
    # il campo vuoto tiene la chiave: per toglierla (compromessa, o per non usare più
    # Frenk) serve una richiesta esplicita
    body = {"provider": "anthropic", "api_key": "sk-secret-1234", "base_url": "", "model": ""}
    client.put("/api/settings/assistant", json=body)

    res = client.put("/api/settings/assistant", json={**body, "api_key": "", "clear_key": True})
    assert res.status_code == 200
    assert res.json()["has_key"] is False and res.json()["api_key_hint"] == ""
    assert client.get("/api/settings/assistant").json()["has_key"] is False

    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 400
    assert res.json()["detail"].startswith("Assistente non configurato")


def test_key_source_values(client, monkeypatch):
    monkeypatch.delenv("WORKFORCE_API_KEY", raising=False)
    assert client.get("/api/settings/assistant").json()["key_source"] == ""
    client.put("/api/settings/assistant", json={"api_key": "sk-secret-1234"})
    assert client.get("/api/settings/assistant").json()["key_source"] == "db"
    monkeypatch.setenv("WORKFORCE_API_KEY", "  env-secret-9876  ")
    got = client.get("/api/settings/assistant").json()
    assert got["key_source"] == "env" and got["has_key"] is True and got["api_key_hint"] == "••••9876"


def test_env_key_wins_over_db_and_never_leaks(client, monkeypatch):
    client.put("/api/settings/assistant", json={"api_key": "sk-db-key-1111"})
    monkeypatch.setenv("WORKFORCE_API_KEY", "env-secret-9876")
    seen = {}

    async def fake_chat(settings, messages, tools):
        seen.update(settings)
        return {"text": "ok", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 200 and seen["api_key"] == "env-secret-9876"
    assert "env-secret" not in res.text
    assert "env-secret" not in client.get("/api/settings/assistant").text


def test_chat_works_with_env_key_and_no_saved_settings(client, monkeypatch):
    monkeypatch.setenv("WORKFORCE_API_KEY", "env-secret-9876")

    async def fake_chat(settings, messages, tools):
        return {"text": "ok", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 200


def test_put_with_env_set_does_not_save_body_key(client, monkeypatch):
    client.put("/api/settings/assistant", json={"api_key": "sk-db-key-1111"})
    monkeypatch.setenv("WORKFORCE_API_KEY", "env-secret-9876")
    res = client.put("/api/settings/assistant", json={"api_key": "sk-other-2222", "model": "m1"})
    assert res.json()["key_source"] == "env" and res.json()["model"] == "m1"
    assert "env-secret" not in res.text and "sk-other" not in res.text

    # senza la variabile resta la chiave del database, non quella del corpo né quella dell'ambiente
    monkeypatch.delenv("WORKFORCE_API_KEY")
    got = client.get("/api/settings/assistant").json()
    assert got["key_source"] == "db" and got["api_key_hint"] == "••••1111"


def test_clear_key_with_env_set_clears_only_db_key(client, monkeypatch):
    client.put("/api/settings/assistant", json={"api_key": "sk-db-key-1111"})
    monkeypatch.setenv("WORKFORCE_API_KEY", "env-secret-9876")
    res = client.put("/api/settings/assistant", json={"clear_key": True})
    assert res.json()["key_source"] == "env"
    monkeypatch.delenv("WORKFORCE_API_KEY")
    assert client.get("/api/settings/assistant").json()["has_key"] is False
