import json
from datetime import date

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


def _scripted_post(provider, plan_id, captured, final="[OP_1] è in malattia", turns=None):
    """Falso `_post`: turni di tool di lettura, poi la risposta; cattura i corpi veri."""
    if turns is None:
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


@pytest.mark.parametrize("provider", ["anthropic", "google"])
def test_today_date_reaches_provider(client, monkeypatch, provider):
    client.put("/api/settings/assistant", json={
        "provider": provider, "api_key": "k", "base_url": "", "model": ""})
    captured = []

    async def fake_post(url, headers, body):
        captured.append(body)
        if provider == "anthropic":
            return {"content": [{"type": "text", "text": "ok"}]}
        return {"choices": [{"message": {"content": "ok"}}]}

    monkeypatch.setattr("app.assistant.providers._post", fake_post)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "ciao"}]})
    assert res.status_code == 200
    today_iso = date.today().isoformat()
    if provider == "anthropic":
        assert today_iso in captured[0]["system"]
    else:
        assert captured[0]["messages"][0]["role"] == "system"
        assert today_iso in captured[0]["messages"][0]["content"]


def _call_read_tool(client, monkeypatch, name: str, args: dict):
    captured = {}

    async def fake_chat(settings, messages, tools):
        tool_msgs = [m for m in messages if m.get("role") == "tool"]
        if not tool_msgs:
            return {"text": None, "tool_calls": [{"id": "t1", "name": name, "input": args}]}
        captured["result"] = json.loads(tool_msgs[-1]["content"])
        return {"text": "ok", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    res = client.post("/api/assistant/chat", json={"messages": [{"role": "user", "content": "leggi"}]})
    assert res.status_code == 200
    return captured["result"]


def test_list_operators_filters_by_team_and_operator(client, monkeypatch):
    configure(client)
    t1 = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    t2 = client.post("/api/teams", json={"name": "Sales"}).json()["id"]
    op1 = client.post("/api/operators", json={"name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [t1]}).json()["id"]
    op2 = client.post("/api/operators", json={"name": "Anna Bianchi", "daily_hours": 6, "team_ids": [t2]}).json()["id"]
    op3 = client.post("/api/operators", json={"name": "Marco Neri", "daily_hours": 4, "team_ids": [t1, t2]}).json()["id"]

    all_ops = _call_read_tool(client, monkeypatch, "list_operators", {})
    assert {o["id"] for o in all_ops} == {op1, op2, op3}
    assert {o["name"] for o in all_ops} == {f"[OP_{op1}]", f"[OP_{op2}]", f"[OP_{op3}]"}

    team1_ops = _call_read_tool(client, monkeypatch, "list_operators", {"team_id": t1})
    assert {o["id"] for o in team1_ops} == {op1, op3}
    assert all(o["name"] == f"[OP_{o['id']}]" for o in team1_ops)

    only_op2 = _call_read_tool(client, monkeypatch, "list_operators", {"operator_id": op2})
    assert [(o["id"], o["name"]) for o in only_op2] == [(op2, f"[OP_{op2}]")]

    empty = _call_read_tool(client, monkeypatch, "list_operators", {"team_id": t1, "operator_id": op2})
    assert empty == []


def test_list_absences_filters_by_team_operator_and_period(client, monkeypatch):
    configure(client)
    t1 = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    t2 = client.post("/api/teams", json={"name": "Sales"}).json()["id"]
    op1 = client.post("/api/operators", json={"name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [t1]}).json()["id"]
    op2 = client.post("/api/operators", json={"name": "Anna Bianchi", "daily_hours": 8, "team_ids": [t2]}).json()["id"]
    a1 = client.post("/api/absences", json={
        "operator_id": op1, "type": "sick", "start_date": "2026-08-01", "end_date": "2026-08-10"}).json()["id"]
    a2 = client.post("/api/absences", json={
        "operator_id": op2, "type": "vacation", "start_date": "2026-08-15", "end_date": "2026-08-16"}).json()["id"]

    by_op = _call_read_tool(client, monkeypatch, "list_absences", {"operator_id": op2})
    assert [a["id"] for a in by_op] == [a2]

    by_team = _call_read_tool(client, monkeypatch, "list_absences", {"team_id": t1})
    assert [a["id"] for a in by_team] == [a1]

    t_empty = client.post("/api/teams", json={"name": "Empty"}).json()["id"]
    assert _call_read_tool(client, monkeypatch, "list_absences", {"team_id": t_empty}) == []

    overlap = _call_read_tool(client, monkeypatch, "list_absences", {
        "date_from": "2026-08-03", "date_to": "2026-08-07"})
    assert [a["id"] for a in overlap] == [a1]

    from_only = _call_read_tool(client, monkeypatch, "list_absences", {"date_from": "2026-08-11"})
    assert [a["id"] for a in from_only] == [a2]

    to_only = _call_read_tool(client, monkeypatch, "list_absences", {"date_to": "2026-08-10"})
    assert [a["id"] for a in to_only] == [a1]

    for row in overlap + from_only:
        assert "type" not in row
        assert row["stato"] == "assente"
        assert row["operator_name"] == f"[OP_{row['operator_id']}]"


def test_read_tools_reject_invalid_filter_values_without_500(client, monkeypatch):
    configure(client)
    bad_calls = [
        ("list_operators", {"team_id": "Support"}),
        ("list_operators", {"operator_id": True}),
        ("list_operators", {"team_id": 10**30}),
        ("list_absences", {"date_from": "domani"}),
        ("list_absences", {"date_from": "2026-08-10", "date_to": "2026-08-01"}),
        ("get_plan_alerts", {"plan_id": True}),
        ("get_plan_alerts", {"plan_id": None}),
        ("get_plan_alerts", {"plan_id": "uno"}),
        ("get_plan_alerts", {"plan_id": 10**30}),
        ("get_plan_alerts", {"plan_id": 999}),
        ("get_plan_shifts", {"plan_id": 10**30}),
        ("list_coverage", {"team_id": 10**30}),
    ]
    for name, args in bad_calls:
        res = _call_read_tool(client, monkeypatch, name, args)
        assert isinstance(res, dict) and isinstance(res.get("error"), str) and res["error"]

    # Verifica localizzazione inglese di "piano non trovato" su get_plan_alerts
    async def fake_en(settings, messages, tools):
        tool_msgs = [m for m in messages if m.get("role") == "tool"]
        if not tool_msgs:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "get_plan_alerts", "input": {"plan_id": 999}}]}
        return {"text": tool_msgs[-1]["content"], "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_en)
    en_res = client.post(
        "/api/assistant/chat",
        headers={"Accept-Language": "en"},
        json={"messages": [{"role": "user", "content": "alerts?"}]},
    )
    assert en_res.status_code == 200 and "Plan not found" in en_res.json()["reply"]


def test_list_plans_includes_team_ids(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    client.post("/api/plans", json={"name": "P1", "team_ids": [team_id],
                "start_date": "2026-08-03", "end_date": "2026-08-03"})
    plans = _call_read_tool(client, monkeypatch, "list_plans", {})
    assert plans[0]["team_ids"] == [team_id]


def test_get_plan_shifts_reads_and_filters_shifts(client, monkeypatch):
    configure(client)
    t1 = client.post("/api/teams", json={"name": "Support", "service_hours": {"mon": [8, 20], "tue": [8, 20]}}).json()["id"]
    t2 = client.post("/api/teams", json={"name": "Sales", "service_hours": {"mon": [8, 20], "tue": [8, 20]}}).json()["id"]
    op1 = client.post("/api/operators", json={"name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [t1]}).json()["id"]
    op2 = client.post("/api/operators", json={"name": "Anna Bianchi", "daily_hours": 6, "team_ids": [t2]}).json()["id"]
    pid = client.post("/api/plans", json={
        "name": "W32", "team_ids": [t1, t2], "start_date": "2026-08-03", "end_date": "2026-08-04"}).json()["id"]
    put = client.put(f"/api/plans/{pid}/assignments", json=[
        {"operator_id": op2, "team_id": t2, "date": "2026-08-04", "start_hour": 14, "end_hour": 20, "break_hour": None},
        {"operator_id": op1, "team_id": t1, "date": "2026-08-03", "start_hour": 9, "end_hour": 18, "break_hour": 13},
        {"operator_id": op1, "team_id": t1, "date": "2026-08-04", "start_hour": 9, "end_hour": 18, "break_hour": 13},
    ])
    assert put.status_code == 200

    all_shifts = _call_read_tool(client, monkeypatch, "get_plan_shifts", {"plan_id": pid})
    assert [(s["date"], s["operator_id"], s["operator_name"], s["team_id"], s["start_hour"], s["end_hour"], s["break_hour"])
            for s in all_shifts] == [
        ("2026-08-03", op1, f"[OP_{op1}]", t1, 9, 18, 13),
        ("2026-08-04", op1, f"[OP_{op1}]", t1, 9, 18, 13),
        ("2026-08-04", op2, f"[OP_{op2}]", t2, 14, 20, None),
    ]
    dumped = json.dumps(all_shifts, ensure_ascii=False)
    assert "Nicolò" not in dumped and "Anna" not in dumped

    tuesday = _call_read_tool(client, monkeypatch, "get_plan_shifts", {
        "plan_id": pid, "date_from": "2026-08-04", "date_to": "2026-08-04"})
    assert [s["operator_id"] for s in tuesday] == [op1, op2]

    by_team = _call_read_tool(client, monkeypatch, "get_plan_shifts", {"plan_id": pid, "team_id": t2})
    assert len(by_team) == 1 and by_team[0]["operator_id"] == op2

    by_op = _call_read_tool(client, monkeypatch, "get_plan_shifts", {"plan_id": pid, "operator_id": op1})
    assert [s["date"] for s in by_op] == ["2026-08-03", "2026-08-04"]

    from_only = _call_read_tool(client, monkeypatch, "get_plan_shifts", {"plan_id": pid, "date_from": "2026-08-04"})
    assert [s["operator_id"] for s in from_only] == [op1, op2]

    to_only = _call_read_tool(client, monkeypatch, "get_plan_shifts", {"plan_id": pid, "date_to": "2026-08-03"})
    assert [s["operator_id"] for s in to_only] == [op1]

    for bad in ({"plan_id": 999}, {}, {"plan_id": "uno"}, {"plan_id": pid, "date_from": "2026-08-05", "date_to": "2026-08-03"}):
        err = _call_read_tool(client, monkeypatch, "get_plan_shifts", bad)
        assert isinstance(err, dict) and err.get("error")


def test_list_coverage_reads_and_filters(client, monkeypatch):
    configure(client)
    t1 = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    t2 = client.post("/api/teams", json={"name": "Sales"}).json()["id"]
    client.post("/api/coverage", json={
        "team_id": t2, "date": "2026-08-04", "hour": 10, "required": 3, "required_skill": 1, "skill": "english"})
    client.post("/api/coverage", json={
        "team_id": t1, "date": "2026-08-03", "hour": 11, "required": 2, "required_skill": 0})
    client.post("/api/coverage", json={
        "team_id": t1, "date": "2026-08-03", "hour": 9, "required": 4, "required_skill": 2, "skill": "english"})

    all_cov = _call_read_tool(client, monkeypatch, "list_coverage", {})
    assert [(c["date"], c["team_id"], c["hour"], c["required"], c["required_skill"], c["skill"]) for c in all_cov] == [
        ("2026-08-03", t1, 9, 4, 2, "english"),
        ("2026-08-03", t1, 11, 2, 0, "english"),
        ("2026-08-04", t2, 10, 3, 1, "english"),
    ]

    only_t2 = _call_read_tool(client, monkeypatch, "list_coverage", {"team_id": t2})
    assert len(only_t2) == 1 and only_t2[0]["team_id"] == t2

    day1 = _call_read_tool(client, monkeypatch, "list_coverage", {
        "date_from": "2026-08-03", "date_to": "2026-08-03"})
    assert len(day1) == 2 and all(c["date"] == "2026-08-03" for c in day1)

    cov_from = _call_read_tool(client, monkeypatch, "list_coverage", {"date_from": "2026-08-04"})
    assert len(cov_from) == 1 and cov_from[0]["date"] == "2026-08-04"

    cov_to = _call_read_tool(client, monkeypatch, "list_coverage", {"date_to": "2026-08-03"})
    assert len(cov_to) == 2 and all(c["date"] == "2026-08-03" for c in cov_to)

    for bad in ({"team_id": "Support"}, {"date_from": "2026-08-05", "date_to": "2026-08-03"}):
        err = _call_read_tool(client, monkeypatch, "list_coverage", bad)
        assert isinstance(err, dict) and err.get("error")


@pytest.mark.parametrize("provider", ["anthropic", "google"])
def test_new_read_tools_never_leak_operator_names(client, monkeypatch, provider):
    client.put("/api/settings/assistant", json={
        "provider": provider, "api_key": "k", "base_url": "", "model": ""})
    team_id = client.post("/api/teams", json={
        "name": "Support Nicolò Verdi", "service_hours": {"mon": [9, 18], "tue": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1})
    plan_id = client.post("/api/plans", json={
        "name": "Turni Nicolò Verdi", "team_ids": [team_id],
        "start_date": "2026-08-03", "end_date": "2026-08-04"}).json()["id"]
    run_res = client.post(f"/api/plans/{plan_id}/run")
    assert run_res.status_code == 200 and run_res.json()["assignments"] == 1

    captured = []
    turns = [
        [("get_plan_shifts", {"plan_id": plan_id}),
         ("list_coverage", {"team_id": team_id}),
         ("list_operators", {"team_id": team_id}),
         ("list_absences", {"team_id": team_id})],
    ]
    final = f"[OP_{op_id}] lavora dalle 9 alle 18"
    monkeypatch.setattr("app.assistant.providers._post",
                        _scripted_post(provider, plan_id, captured, final=final, turns=turns))
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "turni di Nicolò Verdi?"}]}).json()
    sent = json.dumps([b["messages"] for b in captured])
    for banned in ("Nicolò", "Nicol\\u00f2", "Nicolo", "Verdi"):
        assert banned not in sent
    assert f"[OP_{op_id}]" in sent
    assert "start_hour" in sent and "required" in sent
    assert res["reply"] == "Nicolò Verdi lavora dalle 9 alle 18"
    assert res["reply_masked"] == f"[OP_{op_id}] lavora dalle 9 alle 18"


def _db_pending_action(client, action_id: int):
    from app.db import get_db
    from app.models import PendingAction
    db_gen = client.app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        return db.get(PendingAction, action_id)
    finally:
        db.close()


def test_sanitize_write_result_and_action_payload():
    from app.assistant.tools import sanitize_action_payload, sanitize_write_result

    op_out = sanitize_write_result("create_operator", {
        "created": {"id": 4, "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [1]}})
    assert op_out == {"created": {"id": 4, "name": "[OP_4]", "daily_hours": 8, "team_ids": [1]}}

    ext_out = sanitize_write_result("extend_plan", {
        "status": "OPTIMAL",
        "assignments": 5,
        "alerts": [{"type": "COVERAGE_GAP", "date": "2026-08-03", "hour": 9, "missing": 1,
                    "reasons": [{"operator_id": 4, "name": "Nicolò Verdi", "reason": "absent"}]}],
        "soft_report": {"weekend_spread": 2},
        "extended_to": "2026-08-10",
        "coverage_copied": 3,
        "unpinned": 1,
        "dropped": [{"operator_id": 4, "name": "Nicolò Verdi", "team_id": 1,
                     "date": "2026-08-03", "start_hour": 9, "end_hour": 18, "break_hour": 13}],
    })
    dumped = json.dumps(ext_out, ensure_ascii=False)
    assert "Nicolò" not in dumped and "soft_report" not in dumped
    assert ext_out["dropped"][0]["name"] == "[OP_4]"
    assert ext_out["alerts"][0]["reasons"][0]["nome"] == "[OP_4]"
    assert ext_out["extended_to"] == "2026-08-10" and ext_out["n_alerts"] == 1

    assert sanitize_write_result("create_absence", {"created": "absence"}) == {"created": "absence"}
    assert sanitize_write_result("set_coverage", {"updated": "coverage"}) == {"updated": "coverage"}
    assert sanitize_write_result("custom", {"ok": True, "soft_report": {"x": 1}}) == {"ok": True}

    assert sanitize_action_payload("create_absence", {
        "operator_id": 4, "type": "sick", "start_date": "2026-08-03", "end_date": "2026-08-04",
    }) == {"operator_id": 4, "start_date": "2026-08-03", "end_date": "2026-08-04"}
    assert sanitize_action_payload("create_operator", {
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [1],
    }) == {"daily_hours": 8, "team_ids": [1]}
    assert sanitize_action_payload("set_coverage", {"team_id": 1, "required": 2}) == {"team_id": 1, "required": 2}


def test_pending_actions_share_batch_id_and_store_sanitized_outcomes(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18], "tue": [9, 18]}}).json()["id"]
    plan_id = client.post("/api/plans", json={
        "name": "W32", "team_ids": [team_id], "start_date": "2026-08-03", "end_date": "2026-08-04"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [
            {"id": "t1", "name": "create_operator", "input": {
                "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}},
            {"id": "t2", "name": "run_plan", "input": {"plan_id": plan_id}},
            {"id": "t3", "name": "set_coverage", "input": {
                "team_id": 999, "date": "2026-08-03", "hour": 9, "required": 1}},
            {"id": "t4", "name": "set_coverage", "input": {
                "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1}},
        ]},
        {"text": "Conferma.", "tool_calls": []},
    ]))
    res = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "prepara"}]}).json()
    a1, a2, a3, a4 = (a["id"] for a in res["pending_actions"])

    batches = {_db_pending_action(client, aid).batch_id for aid in (a1, a2, a3, a4)}
    assert len(batches) == 1 and next(iter(batches)) is not None

    c1 = client.post(f"/api/assistant/actions/{a1}/confirm")
    assert c1.status_code == 200 and c1.json()["result"]["created"]["name"] == "Nicolò Verdi"
    row1 = _db_pending_action(client, a1)
    assert row1.outcome["created"]["name"] == f"[OP_{c1.json()['result']['created']['id']}]"

    c2 = client.post(f"/api/assistant/actions/{a2}/confirm")
    assert c2.status_code == 200
    row2 = _db_pending_action(client, a2)
    assert "soft_report" not in row2.outcome and row2.outcome["assignments"] >= 0

    c3 = client.post(f"/api/assistant/actions/{a3}/confirm")
    assert c3.status_code == 400
    assert "error" in _db_pending_action(client, a3).outcome

    r4 = client.post(f"/api/assistant/actions/{a4}/reject")
    assert r4.status_code == 200
    assert _db_pending_action(client, a4).outcome == {"status": "rejected"}


def test_resume_after_confirm_proposes_next_step_with_own_confirmation(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18], "tue": [9, 18]}}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    client.post("/api/coverage", json={
        "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1})
    plan_id = client.post("/api/plans", json={
        "name": "W32", "team_ids": [team_id], "start_date": "2026-08-03", "end_date": "2026-08-04"}).json()["id"]

    seen = []

    async def fake_chat(settings, messages, tools):
        seen.append(list(messages))
        n = len(seen)
        if n == 1:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "create_absence", "input": {
                "operator_id": op_id, "type": "sick", "start_date": "2026-08-03", "end_date": "2026-08-03"}}]}
        if n == 2:
            return {"text": "Conferma l'assenza.", "tool_calls": []}
        if n == 3:
            return {"text": None, "tool_calls": [{"id": "t2", "name": "run_plan", "input": {"plan_id": plan_id}}]}
        if n == 4:
            return {"text": "Ora conferma la rigenerazione del piano.", "tool_calls": []}
        return {"text": "Fatto: assenza inserita e piano rigenerato.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)

    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "registra ferie a Nicolò Verdi e poi rigenera il piano"}]}).json()
    a1 = c1["pending_actions"][0]["id"]
    assert client.post(f"/api/assistant/actions/{a1}/confirm").status_code == 200
    assert len(client.get("/api/absences").json()) == 1

    msgs = [
        {"role": "user", "content": c1["user_masked"]},
        {"role": "assistant", "content": c1["reply_masked"]},
    ]
    r1 = client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [a1]})
    assert r1.status_code == 200
    r1_data = r1.json()
    resume_blob = json.dumps(seen[2], ensure_ascii=False)
    for banned in ("sick", "Nicolò", "Verdi"):
        assert banned not in resume_blob
    assert "CONFERMATA" in resume_blob
    assert client.get(f"/api/plans/{plan_id}").json()["plan"]["status"] == "draft"
    assert len(r1_data["pending_actions"]) == 1
    a2 = r1_data["pending_actions"][0]["id"]
    assert a2 != a1
    assert _db_pending_action(client, a2).batch_id != _db_pending_action(client, a1).batch_id

    assert client.post(f"/api/assistant/actions/{a2}/confirm").status_code == 200
    assert client.get(f"/api/plans/{plan_id}").json()["plan"]["status"] == "solved"

    msgs.extend([
        {"role": "user", "content": r1_data["resume_masked"]},
        {"role": "assistant", "content": r1_data["reply_masked"]},
    ])
    r2 = client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [a2]})
    assert r2.status_code == 200
    assert r2.json()["pending_actions"] == []
    assert "piano rigenerato" in r2.json()["reply"]
    resume2_blob = json.dumps(seen[4], ensure_ascii=False)
    assert "soft_report" not in resume2_blob and "Nicolò" not in resume2_blob


def test_resume_after_reject_informs_model(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Maria Rossi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]

    seen = []

    async def fake_chat(settings, messages, tools):
        seen.append(list(messages))
        n = len(seen)
        if n == 1:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "create_absence", "input": {
                "operator_id": op_id, "type": "vacation", "start_date": "2026-08-03", "end_date": "2026-08-03"}}]}
        if n == 2:
            return {"text": "Conferma l'assenza.", "tool_calls": []}
        if n == 3:
            return {"text": None, "tool_calls": [{"id": "t2", "name": "set_coverage", "input": {
                "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1}}]}
        return {"text": "Va bene, ho proposto invece la copertura.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)

    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "ferie a Maria Rossi"}]}).json()
    a1 = c1["pending_actions"][0]["id"]
    assert client.post(f"/api/assistant/actions/{a1}/reject").status_code == 200
    assert client.get("/api/absences").json() == []

    r1 = client.post("/api/assistant/resume", json={
        "messages": [
            {"role": "user", "content": c1["user_masked"]},
            {"role": "assistant", "content": c1["reply_masked"]},
        ],
        "action_ids": [a1],
    })
    assert r1.status_code == 200
    data = r1.json()
    assert "RIFIUTATA" in seen[2][-1]["content"]
    assert "vacation" not in seen[2][-1]["content"]
    assert len(data["pending_actions"]) == 1
    assert data["pending_actions"][0]["tool_name"] == "set_coverage"
    assert client.get("/api/coverage").json() == []


@pytest.mark.parametrize("provider", ["anthropic", "google"])
def test_resume_create_operator_passes_placeholder_and_id_never_real_name(client, monkeypatch, provider):
    client.put("/api/settings/assistant", json={
        "provider": provider, "api_key": "k", "base_url": "", "model": ""})
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    captured = []

    async def fake_post(url, headers, body):
        captured.append(body)
        n = len(captured)
        if n == 1:
            args = {"name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}
            if provider == "anthropic":
                return {"content": [{"type": "tool_use", "id": "t1", "name": "create_operator", "input": args}]}
            return {"choices": [{"message": {"content": None, "tool_calls": [{
                "id": "t1", "type": "function",
                "function": {"name": "create_operator", "arguments": json.dumps(args)}}]}}]}
        if n == 2:
            txt = "Conferma la creazione."
        else:
            txt = f"Operatore [OP_{created_op_id}] creato."
        if provider == "anthropic":
            return {"content": [{"type": "text", "text": txt}]}
        return {"choices": [{"message": {"content": txt}}]}

    monkeypatch.setattr("app.assistant.providers._post", fake_post)
    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "aggiungi operatore"}]}).json()
    a1 = c1["pending_actions"][0]["id"]
    conf = client.post(f"/api/assistant/actions/{a1}/confirm").json()
    created_op_id = conf["result"]["created"]["id"]

    res = client.post("/api/assistant/resume", json={
        "messages": [
            {"role": "user", "content": c1["user_masked"]},
            {"role": "assistant", "content": c1["reply_masked"]},
        ],
        "action_ids": [a1],
    })
    assert res.status_code == 200
    data = res.json()
    sent = json.dumps(captured[-1]["messages"])
    for banned in ("Nicolò", "Nicol\\u00f2", "Nicolo", "Verdi"):
        assert banned not in sent
    assert f"[OP_{created_op_id}]" in sent and str(created_op_id) in sent
    assert data["reply"] == "Operatore Nicolò Verdi creato."
    assert data["reply_masked"] == f"Operatore [OP_{created_op_id}] creato."


def test_resume_waits_for_all_pending_in_batch(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Maria Rossi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]

    calls = []

    async def fake_chat(settings, messages, tools):
        calls.append(list(messages))
        if len(calls) == 1:
            return {"text": None, "tool_calls": [
                {"id": "t1", "name": "create_absence", "input": {
                    "operator_id": op_id, "type": "vacation", "start_date": "2026-08-03", "end_date": "2026-08-03"}},
                {"id": "t2", "name": "set_coverage", "input": {
                    "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1}},
            ]}
        if len(calls) == 2:
            return {"text": "Conferma entrambe.", "tool_calls": []}
        return {"text": "Ricevuti entrambi gli esiti.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)

    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "fai entrambe"}]}).json()
    a1, a2 = (a["id"] for a in c1["pending_actions"])
    msgs = [
        {"role": "user", "content": c1["user_masked"]},
        {"role": "assistant", "content": c1["reply_masked"]},
    ]

    assert client.post(f"/api/assistant/actions/{a1}/confirm").status_code == 200
    calls_before = len(calls)
    partial = client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [a1]})
    assert partial.status_code == 409
    assert len(calls) == calls_before

    assert client.post(f"/api/assistant/actions/{a2}/reject").status_code == 200
    both = client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [a1, a2]})
    assert both.status_code == 200
    last_msg = calls[-1][-1]["content"]
    assert "CONFERMATA" in last_msg and "RIFIUTATA" in last_msg


def test_resume_rejects_pending_or_missing_action(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    monkeypatch.setattr("app.routers.assistant.providers.chat", make_fake_chat([
        {"text": None, "tool_calls": [{"id": "t1", "name": "set_coverage", "input": {
            "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1}}]},
        {"text": "Conferma.", "tool_calls": []},
    ]))
    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "copertura"}]}).json()
    a1 = c1["pending_actions"][0]["id"]
    msgs = [{"role": "user", "content": "copertura"}, {"role": "assistant", "content": c1["reply_masked"]}]

    assert client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [a1]}).status_code == 409
    assert client.post("/api/assistant/resume", json={"messages": msgs, "action_ids": [9999]}).status_code == 404


def test_resume_after_error_explains_without_retrying(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={
        "name": "Support", "service_hours": {"mon": [9, 18]}}).json()["id"]
    anna_id = client.post("/api/operators", json={
        "name": "Anna", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    plan_id = client.post("/api/plans", json={
        "name": "W32", "team_ids": [team_id], "start_date": "2026-08-03", "end_date": "2026-08-03"}).json()["id"]

    seen_tools = []
    seen_msgs = []

    async def fake_chat(settings, messages, tools):
        seen_tools.append(tools)
        seen_msgs.append(list(messages))
        n = len(seen_msgs)
        if n == 1:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "run_plan", "input": {"plan_id": plan_id}}]}
        if n == 2:
            return {"text": "Conferma.", "tool_calls": []}
        if n == 3:
            # Anche se il modello provasse comunque a ritentare run_plan, il loop non deve creare nuove azioni
            return {"text": None, "tool_calls": [{"id": "t2", "name": "run_plan", "input": {"plan_id": plan_id}}]}
        return {"text": f"[OP_{anna_id}] non riesce a coprire il piano: regola impossibile.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "genera il piano"}]}).json()
    a1 = c1["pending_actions"][0]["id"]

    from app.assistant.tools import ToolError
    monkeypatch.setattr("app.routers.assistant.execute_write",
                        lambda *a, **k: (_ for _ in ()).throw(ToolError("Impossibile generare turni per Anna")))
    assert client.post(f"/api/assistant/actions/{a1}/confirm").status_code == 400

    r1 = client.post("/api/assistant/resume", json={
        "messages": [
            {"role": "user", "content": c1["user_masked"]},
            {"role": "assistant", "content": c1["reply_masked"]},
        ],
        "action_ids": [a1],
    })
    assert r1.status_code == 200
    data = r1.json()
    assert all(not tool["write"] for tool in seen_tools[2])
    assert data["pending_actions"] == []
    assert "Anna" not in seen_msgs[2][-1]["content"]
    assert f"[OP_{anna_id}]" in seen_msgs[2][-1]["content"]
    assert "error" in json.loads(seen_msgs[3][-1]["content"])
    assert "Anna" in data["reply"]


def test_resume_keeps_step_limit(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    calls = 0

    async def fake_chat(settings, messages, tools):
        nonlocal calls
        calls += 1
        if calls == 1:
            return {"text": None, "tool_calls": [{"id": "t1", "name": "set_coverage", "input": {
                "team_id": team_id, "date": "2026-08-03", "hour": 9, "required": 1}}]}
        if calls == 2:
            return {"text": "Conferma.", "tool_calls": []}
        return {"text": None, "tool_calls": [{"id": f"r{calls}", "name": "list_teams", "input": {}}]}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "imposta"}]}).json()
    a1 = c1["pending_actions"][0]["id"]
    assert client.post(f"/api/assistant/actions/{a1}/confirm").status_code == 200

    calls_before_resume = calls
    res = client.post("/api/assistant/resume", json={
        "messages": [
            {"role": "user", "content": c1["user_masked"]},
            {"role": "assistant", "content": c1["reply_masked"]},
        ],
        "action_ids": [a1],
    })
    assert res.status_code == 200
    assert calls - calls_before_resume == 5
    assert "limite di passi" in res.json()["reply"]


def test_resume_after_validation_error_never_leaks_type_or_name(client, monkeypatch):
    configure(client)
    team_id = client.post("/api/teams", json={"name": "Support"}).json()["id"]
    op_id = client.post("/api/operators", json={
        "name": "Nicolò Verdi", "daily_hours": 8, "team_ids": [team_id]}).json()["id"]
    seen = []

    async def fake_chat(settings, messages, tools):
        seen.append(list(messages))
        n = len(seen)
        if n == 1:
            return {"text": None, "tool_calls": [
                {"id": "t1", "name": "create_absence", "input": {
                    "operator_id": op_id, "type": "sick",
                    "start_date": "2027-02-10", "end_date": "2027-02-01"}},
                {"id": "t2", "name": "create_operator", "input": {
                    "name": "Giulia Bianchi", "daily_hours": 5, "team_ids": [team_id]}},
            ]}
        if n == 2:
            return {"text": "Conferma.", "tool_calls": []}
        return {"text": "Le date e le ore non erano valide.", "tool_calls": []}

    monkeypatch.setattr("app.routers.assistant.providers.chat", fake_chat)
    c1 = client.post("/api/assistant/chat", json={"messages": [
        {"role": "user", "content": "fai"}]}).json()
    a1, a2 = (a["id"] for a in c1["pending_actions"])

    r_abs = client.post(f"/api/assistant/actions/{a1}/confirm")
    assert r_abs.status_code == 400 and r_abs.json().get("action_status") == "failed"
    r_op = client.post(f"/api/assistant/actions/{a2}/confirm")
    assert r_op.status_code == 400 and r_op.json().get("action_status") == "failed"

    res = client.post("/api/assistant/resume", json={
        "messages": [
            {"role": "user", "content": c1["user_masked"]},
            {"role": "assistant", "content": c1["reply_masked"]},
        ],
        "action_ids": [a1, a2],
    })
    assert res.status_code == 200
    sent_blob = json.dumps(seen[-1], ensure_ascii=False)
    for banned in ("sick", "Giulia", "Bianchi", "Nicolò", "Verdi", "input_value"):
        assert banned not in sent_blob
        assert banned not in res.json()["resume_masked"]
