def test_settings_default(client):
    res = client.get("/api/settings/assistant")
    assert res.status_code == 200
    assert res.json()["provider"] == "anthropic"
    assert res.json()["api_key"] == ""


def test_settings_roundtrip(client):
    body = {"provider": "openai", "api_key": "sk-test", "base_url": "https://api.openai.com/v1",
            "model": "gpt-4o"}
    assert client.put("/api/settings/assistant", json=body).status_code == 200
    assert client.get("/api/settings/assistant").json() == body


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
