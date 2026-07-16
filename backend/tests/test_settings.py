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
