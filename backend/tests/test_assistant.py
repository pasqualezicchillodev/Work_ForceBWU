import json

import pytest
import httpx

from app.solver.engine import SolveResult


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
            "name": "Maria", "daily_hours": 8, "skills": ["english"], "team_ids": [team_id]}}]},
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


def test_provider_error_shows_provider_message(client, monkeypatch):
    configure(client)
    req = httpx.Request("POST", "http://x")
    body = [{"error": {"code": 404, "message": "This model is no longer available"}}]

    async def boom(settings, messages, tools):
        raise httpx.HTTPStatusError("nf", request=req, response=httpx.Response(404, json=body, request=req))

    monkeypatch.setattr("app.routers.assistant.providers.chat", boom)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.json()["detail"] == "Errore dal provider AI (HTTP 404): This model is no longer available"


def test_provider_timeout_returns_504(client, monkeypatch):
    configure(client)

    async def slow(settings, messages, tools):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr("app.routers.assistant.providers.chat", slow)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 504
    assert "non ha risposto in tempo" in res.json()["detail"]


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
    assert confirmed.status_code == 400            # non più un finto 200
    assert "inesistente" in confirmed.json()["detail"]
    assert client.get("/api/coverage").json() == []
    # l'azione è fallita, non "pending": una seconda conferma non la ri-esegue
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409


def test_write_tool_missing_required_field_is_400(client, monkeypatch):
    # Un payload a cui manca un campo obbligatorio è un payload non valido (400),
    # non un errore interno generico (500 da KeyError).
    configure(client)
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [
            {"id": "t1", "name": "set_coverage", "input": {
                "date": "2026-08-03", "hour": 9, "required": 2}},
            {"id": "t2", "name": "run_plan", "input": {}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "fai"}]}).json()
    no_team, no_plan = (a["id"] for a in res["pending_actions"])
    for action_id, field in ((no_team, "team_id"), (no_plan, "plan_id")):
        confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
        assert confirmed.status_code == 400
        assert field in confirmed.json()["detail"]
        assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409


def test_read_tool_missing_required_field_answers_error(client, monkeypatch):
    # Un tool di lettura senza un campo obbligatorio non deve far cadere la chat:
    # il modello riceve un errore leggibile e può correggersi.
    configure(client)
    captured = {}

    async def fake_chat(settings, messages, tools):
        tool_msgs = [m for m in messages if m.get("role") == "tool"]
        if not tool_msgs:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "get_plan_alerts", "input": {}}]}
        captured["content"] = tool_msgs[-1]["content"]
        return {"text": "Mi serve l'id del piano.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "alert?"}]})
    assert res.status_code == 200
    assert "plan_id" in captured["content"]


def test_create_absence_via_assistant_is_validated(client, monkeypatch):
    # Un'assenza creata dall'assistente passa per la stessa validazione della route
    # REST: date invertite, tipo sconosciuto o operatore inesistente non devono
    # finire nel DB.
    configure(client)
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [
            {"id": "t1", "name": "create_absence", "input": {
                "operator_id": 999, "type": "boh",
                "start_date": "2027-02-10", "end_date": "2027-02-01"}},
            {"id": "t2", "name": "create_absence", "input": {
                "operator_id": 999, "type": "vacation",
                "start_date": "2027-02-01", "end_date": "2027-02-10"}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "metti ferie"}]}).json()
    bad_dates, no_operator = (a["id"] for a in res["pending_actions"])

    confirmed = client.post(f"/api/assistant/actions/{bad_dates}/confirm")
    assert confirmed.status_code == 400
    assert "end_date" in confirmed.json()["detail"]
    again = client.post(f"/api/assistant/actions/{bad_dates}/confirm")
    assert again.status_code == 409 and "failed" in again.json()["detail"]

    confirmed = client.post(f"/api/assistant/actions/{no_operator}/confirm")
    assert confirmed.status_code == 404
    assert confirmed.json()["detail"] == "Operatore non trovato"

    absences = client.get("/api/absences")
    assert absences.status_code == 200
    assert absences.json() == []


def test_confirm_unknown_tool_fails_loudly(client, monkeypatch):
    # is_write() filtra sui nomi in TOOLS, quindi il chat-loop non crea mai una
    # pending_action per un tool_name non riconosciuto. Il caso da coprire è una
    # PendingAction già presente con un tool_name disallineato dalla TOOLS list
    # (es. dopo un deploy che rinomina/rimuove un tool) che arriva a /confirm.
    configure(client)
    from app.db import get_db
    from app.models import PendingAction
    db_gen = client.app.dependency_overrides[get_db]()
    db = next(db_gen)
    action = PendingAction(tool_name="add_week", payload={"plan_id": 1})
    db.add(action)
    db.commit()
    action_id = action.id
    db.close()

    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 400
    assert "sconosciuto" in confirmed.json()["detail"]


def test_confirm_unexpected_error_does_not_mark_confirmed(client, monkeypatch):
    # Un'eccezione che non sia né ValidationError né ToolError (es. un errore DB
    # inatteso) deve comunque risultare in un fallimento visibile, non in un
    # "confirmed" silenzioso: copre il ramo `except Exception` di _fail.
    configure(client)
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "daily_hours": 8, "skills": ["english"], "team_ids": []}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria"}]}).json()
    action_id = res["pending_actions"][0]["id"]

    def boom(name, args, db):
        raise RuntimeError("db esploso")
    monkeypatch.setattr("app.routers.assistant.execute_write", boom)

    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 500
    assert client.get("/api/operators").json() == []
    # l'azione è "failed", non più "pending": una nuova conferma non la ri-esegue
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409


def test_reject_action(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "daily_hours": 8, "skills": [], "team_ids": [team_id]}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    client.post(f"/api/assistant/actions/{action_id}/reject")
    assert client.get("/api/operators").json() == []
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409


def test_list_plans_hides_internal_config(client, monkeypatch):
    client.put("/api/settings/assistant", json={
        "provider": "anthropic", "api_key": "k", "base_url": "", "model": ""})
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    client.post("/api/plans", json={"name": "P1", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"})
    captured = {}
    async def fake_chat(settings, messages, tools):
        # cattura il tool-result che verrebbe rimandato al modello
        for m in messages:
            if m.get("role") == "tool":
                captured["content"] = m["content"]
        if "content" not in captured:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "list_plans", "input": {}}]}
        return {"text": "ok", "tool_calls": []}
    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "che piani?"}]})
    blob = captured["content"]
    for banned in ["weight_shortfall", "weight_fairness", "soft_report",
                   "weekend_spread", "solver_timeout", "rules"]:
        assert banned not in blob


def test_extend_plan_via_assistant(client, monkeypatch):
    # Riproduce il bug report: "aggiungi una settimana a un piano esistente"
    # deve davvero spostare end_date, non solo dichiararlo fatto.
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18]}}).json()["id"]
    client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "skills": ["english"], "team_ids": [team_id]})
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1})
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()
    client.post(f"/api/plans/{plan['id']}/run")

    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "extend_plan",
                                       "input": {"plan_id": plan["id"], "weeks": 1}}]},
        {"text": "Ho preparato l'estensione del piano: conferma per procedere.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "aggiungi una settimana al piano W32"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    # prima della conferma il piano non è ancora cambiato
    assert client.get(f"/api/plans/{plan['id']}").json()["plan"]["end_date"] == "2026-08-03"

    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 200
    assert client.get(f"/api/plans/{plan['id']}").json()["plan"]["end_date"] == "2026-08-10"


def test_confirm_run_plan_infeasible_returns_422(client, monkeypatch):
    # il 422 di solve_and_store (ore da contratto impossibili) non deve diventare
    # un 500 generico: il messaggio deve arrivare all'utente.
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18]}}).json()["id"]
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "run_plan",
                                       "input": {"plan_id": plan["id"]}}]},
        {"text": "Conferma per procedere.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "genera il piano"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    monkeypatch.setattr("app.routers.plans.solve_plan",
                        lambda *a, **k: SolveResult(status="INFEASIBLE"))

    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 422
    assert "ore da contratto" in confirmed.json()["detail"]
    assert client.post(f"/api/assistant/actions/{action_id}/confirm").status_code == 409


def test_sanitize_alerts_translates_reason_codes():
    import json as _json
    from app.assistant.tools import sanitize_alerts
    alerts = [{"type": "COVERAGE_GAP", "team_id": 1, "date": "2026-08-03",
               "hour": 9, "missing": 1, "missing_skill": 0, "skill": "english",
               "reasons": [{"operator_id": 1, "name": "Anna", "reason": "available_tradeoff"}]},
              {"type": "SOFT_VIOLATION", "kind": "week_homogeneity", "excess": 1}]
    out = sanitize_alerts(alerts)
    dumped = _json.dumps(out, ensure_ascii=False)
    assert "available_tradeoff" not in dumped
    assert "week_homogeneity" not in dumped
    assert out[0]["reasons"][0]["motivo"]  # frase italiana presente
    assert "Anna" not in dumped and out[0]["reasons"][0]["nome"] == "[OP_1]"


def test_pending_action_shows_names_not_only_ids(client, monkeypatch):
    # La card di conferma deve far vedere a chi/cosa si applica l'azione: con il
    # solo "Operatore: 7" un id sbagliato (o iniettato) passa inosservato.
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Maria Rossi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    plan_id = client.post("/api/plans", json={"name": "W32", "team_ids": [team_id],
                          "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [
            {"id": "t1", "name": "create_absence", "input": {
                "operator_id": op_id, "type": "vacation",
                "start_date": "2027-02-01", "end_date": "2027-02-10"}},
            {"id": "t2", "name": "create_operator", "input": {
                "name": "Luca", "daily_hours": 8, "team_ids": [team_id, 999, 10**30]}},
            {"id": "t3", "name": "set_coverage", "input": {
                "team_id": 999, "date": "2026-08-03", "hour": 9, "required": 1}},
            {"id": "t4", "name": "run_plan", "input": {"plan_id": plan_id}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "fai"}]}).json()
    absence, operator, coverage, run = res["pending_actions"]
    assert absence["labels"] == {"operator_id": "Maria Rossi"}
    assert operator["labels"] == {"team_ids": ["Support", "inesistente", "inesistente"]}
    assert coverage["labels"] == {"team_id": "inesistente"}
    assert run["labels"] == {"plan_id": "W32"}
    assert absence["payload"]["operator_id"] == op_id   # l'id resta disponibile


def test_malformed_tool_arguments_from_provider_is_502(client, monkeypatch):
    # Un provider compatibile OpenAI che manda argomenti del tool non JSON non deve
    # far cadere la chat con un 500 generico: è una risposta difettosa del provider.
    client.put("/api/settings/assistant", json={
        "provider": "openai", "api_key": "test-key", "base_url": "", "model": ""})

    async def fake_post(url, headers, body):
        return {"choices": [{"message": {"content": None, "tool_calls": [{
            "id": "c1", "type": "function",
            "function": {"name": "list_teams", "arguments": "{"}}]}}]}

    monkeypatch.setattr("app.assistant.providers._post", fake_post)
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "che team ci sono?"}]})
    assert res.status_code == 502
    assert "list_teams" in res.json()["detail"]
    assert "non valid" in res.json()["detail"]


def test_confirm_create_operator_with_deleted_team_fails(client, monkeypatch):
    # Frenk propone l'operatore nel team 5, l'utente cancella il team e poi conferma:
    # l'operatore non deve nascere con il riferimento al team cancellato
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": "Maria", "daily_hours": 8, "team_ids": [team_id]}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "aggiungi Maria"}]}).json()
    action_id = res["pending_actions"][0]["id"]
    assert client.delete(f"/api/teams/{team_id}").status_code == 204

    confirmed = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert confirmed.status_code == 404
    assert confirmed.json()["detail"] == f"Team non trovati: [{team_id}]"
    assert client.get("/api/operators").json() == []
    again = client.post(f"/api/assistant/actions/{action_id}/confirm")
    assert again.status_code == 409 and "failed" in again.json()["detail"]


def test_confirm_rejects_ids_that_are_not_real_ints(client, monkeypatch):
    # la card mostra "inesistente" per un id 1.0 o true: la conferma non deve
    # eseguirlo comunque (pydantic e db.get li coerciscono a 1)
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    plan = client.post("/api/plans", json={"name": "W32", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()
    assert op_id == 1 and plan["id"] == 1
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [
            {"id": "t1", "name": "run_plan", "input": {"plan_id": 1.0}},
            {"id": "t2", "name": "create_absence", "input": {
                "operator_id": True, "type": "vacation",
                "start_date": "2027-02-01", "end_date": "2027-02-10"}}]},
        {"text": "In attesa di conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat",
                      json={"messages": [{"role": "user", "content": "fai cose"}]}).json()
    assert [a["labels"] for a in res["pending_actions"]] == [
        {"plan_id": "inesistente"}, {"operator_id": "inesistente"}]
    for action in res["pending_actions"]:
        confirmed = client.post(f"/api/assistant/actions/{action['id']}/confirm")
        assert confirmed.status_code == 400
        again = client.post(f"/api/assistant/actions/{action['id']}/confirm")
        assert again.status_code == 409 and "failed" in again.json()["detail"]
    assert client.get("/api/plans/1").json()["plan"]["status"] == "draft"
    assert client.get("/api/absences").json() == []


def _seed_privacy(client):
    # piano risolto con un buco vero: l'unico operatore è in malattia il lunedì
    team_id = client.post("/api/teams", json={"name": "Support",
                                              "service_hours": {"mon": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    client.post("/api/absences", json={
        "operator_id": op_id, "type": "sick", "start_date": "2026-08-03", "end_date": "2026-08-04"})
    client.post("/api/coverage", json={"team_id": team_id, "date": "2026-08-03", "hour": 9,
                                       "required": 1})
    plan_id = client.post("/api/plans", json={"name": "Turni Nicolò Verdi", "team_ids": [team_id],
                          "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()["id"]
    alerts = client.post(f"/api/plans/{plan_id}/run").json()["alerts"]
    assert any(r["operator_id"] == op_id for a in alerts if a["type"] == "COVERAGE_GAP"
               for r in a["reasons"]), alerts
    return op_id, plan_id


def _scripted_post(provider, plan_id, captured, final="[OP_1] è in malattia"):
    """Falso `_post`: tre turni di tool di lettura, poi la risposta; cattura i corpi veri."""
    turns = [[("list_teams", {}), ("list_plans", {})],
             [("list_operators", {}), ("list_absences", {})],
             [("get_plan_alerts", {"plan_id": plan_id})]]

    async def fake_post(url, headers, body):
        captured.append(body)
        n = len(captured) - 1
        if n < len(turns):
            ids = [(f"t{n}{k}", name, args) for k, (name, args) in enumerate(turns[n])]
            if provider == "anthropic":
                return {"content": [{"type": "tool_use", "id": i, "name": name, "input": args}
                                    for i, name, args in ids]}
            return {"choices": [{"message": {"content": None, "tool_calls": [{
                "id": i, "type": "function",
                "function": {"name": name, "arguments": json.dumps(args)}}
                for i, name, args in ids]}}]}
        if provider == "anthropic":
            return {"content": [{"type": "text", "text": final}]}
        return {"choices": [{"message": {"content": final}}]}
    return fake_post


@pytest.mark.parametrize("provider", ["anthropic", "google"])
def test_provider_never_sees_names_or_absence_type(client, monkeypatch, provider):
    client.put("/api/settings/assistant", json={
        "provider": provider, "api_key": "k", "base_url": "", "model": ""})
    op_id, plan_id = _seed_privacy(client)
    captured = []
    monkeypatch.setattr("app.assistant.providers._post", _scripted_post(provider, plan_id, captured))
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "chi è assente? Nicolo Verdi"}]}).json()
    assert len(captured) == 4
    sent = json.dumps([b["messages"] for b in captured])
    for banned in ("Nicolò", "Nicol\\u00f2", "Nicolo", "Verdi", "sick"):
        assert banned not in sent
    assert f"[OP_{op_id}]" in sent and "assente" in sent
    assert "buco_copertura" in sent and "Support" in sent  # gli strumenti hanno risposto davvero
    assert res["reply"] == "Nicolò Verdi è in malattia"
    assert res["reply_masked"] == "[OP_1] è in malattia"
    assert res["name_doubts"] == []


def test_name_doubt_calls_no_provider(client, monkeypatch):
    configure(client)
    for name in ("Anna Bianchi", "Anna Neri"):
        client.post("/api/operators", json={"name": name, "daily_hours": 8, "team_ids": []})

    async def boom(*a, **k):
        raise AssertionError("il provider non va chiamato")
    monkeypatch.setattr("app.assistant.providers._post", boom)
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "turni di Anna"}]}).json()
    assert res["reply"] == "" and res["pending_actions"] == []
    assert res["name_doubts"][0] == "turni di "
    assert [c["name"] for c in res["name_doubts"][1]["candidates"]] == ["Anna Bianchi", "Anna Neri"]
    # dichiarata "non è un operatore", la parola non blocca più
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": "ok", "tool_calls": []}]))
    ok = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "turni di Anna", "ignored_words": ["Anna"]}]}).json()
    assert ok["reply"] == "ok" and ok["name_doubts"] == []


def test_history_is_resent_masked(client, monkeypatch):
    configure(client)
    client.post("/api/operators", json={"name": "Nicolò Verdi", "daily_hours": 8, "team_ids": []})
    client.post("/api/operators", json={"name": "Anna Bianchi", "daily_hours": 8, "team_ids": []})
    client.post("/api/operators", json={"name": "Anna Neri", "daily_hours": 8, "team_ids": []})
    seen = []

    async def fake_chat(settings, messages, tools):
        seen.append(messages)
        return {"text": "ok", "tool_calls": []}
    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "e [OP_1]?"},
        {"role": "assistant", "content": "Nicolò Verdi e Anna sono liberi"},
        {"role": "user", "content": "grazie"}]})
    assert [m["content"] for m in seen[0]] == ["e [OP_1]?", "[OP_1] e [OP_?] sono liberi", "grazie"]


def test_write_payload_is_unmasked_for_pending_action(client, monkeypatch):
    configure(client)
    op_id = client.post("/api/operators", json={
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": []}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "create_operator", "input": {
            "name": f"[OP_{op_id}] junior", "daily_hours": 8, "team_ids": []}}]},
        {"text": "ok", "tool_calls": []}]))
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "crea"}]}).json()
    assert res["pending_actions"][0]["payload"]["name"] == "Nicolò Verdi junior"


def test_ignored_words_apply_only_to_their_message(client, monkeypatch):
    # «rosa non è un operatore» detto per un messaggio non scopre l'operatrice Rosa negli altri
    configure(client)
    rosa = client.post("/api/operators", json={"name": "Rosa", "daily_hours": 8,
                                               "team_ids": []}).json()["id"]
    seen = []

    async def fake_chat(settings, messages, tools):
        seen.append(messages)
        return {"text": "ok", "tool_calls": []}
    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "Rosa lavora domani?"},
        {"role": "assistant", "content": "sì"},
        {"role": "user", "content": "la rosa è bella", "ignored_words": ["rosa"]}]}).json()
    assert res["name_doubts"] == []
    assert [m["content"] for m in seen[0]] == [f"[OP_{rosa}] lavora domani?", "sì", "la rosa è bella"]


def test_reply_returns_user_message_masked(client, monkeypatch):
    # il client salva il messaggio mascherato: se l'operatore poi cambia nome o viene
    # cancellato, il vecchio messaggio non riparte in chiaro
    configure(client)
    op = client.post("/api/operators", json={"name": "Mario Rossi", "daily_hours": 8,
                                             "team_ids": []}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": "ok", "tool_calls": []}]))
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "ferie a Mario Rossi"}]}).json()
    assert res["user_masked"] == f"ferie a [OP_{op}]"
