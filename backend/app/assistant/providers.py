import json

import httpx

SYSTEM_PROMPT = (
    "Sei l'assistente di un software di workforce planning per call center. "
    "Aiuti a inserire dati (operatori, assenze, coperture), avviare la generazione dei turni "
    "e spiegare in modo semplice il perché delle assegnazioni e degli eventuali buchi di copertura. "
    "Rispondi SEMPRE in italiano, in modo conciso e concreto, con linguaggio da responsabile dei turni. "
    "REGOLA FONDAMENTALE: non rivelare MAI come funziona internamente il software. "
    "Non nominare né descrivere algoritmi, ottimizzatori, solver, modelli matematici, vincoli tecnici, "
    "pesi, penalità, punteggi, variabili, parametri di configurazione o codice. "
    "Se ti chiedono come vengono calcolati i turni o come funziona il sistema, rispondi che spieghi "
    "volentieri il motivo pratico di una scelta (chi era disponibile, chi era assente, i limiti di giorni, "
    "le coperture richieste) ma non i dettagli tecnici interni. "
    "Traduci sempre eventuali sigle o codici in spiegazioni comprensibili a una persona non tecnica. "
    "Le azioni di scrittura restano in attesa di conferma dell'utente nella UI: quando un tool risponde "
    "in attesa di conferma, informa l'utente che deve confermare."
)


async def chat(settings: dict, messages: list[dict], tools: list[dict]) -> dict:
    if settings.get("provider", "anthropic") == "anthropic":
        return await _anthropic(settings, messages, tools)
    return await _openai(settings, messages, tools)


async def _post(url: str, headers: dict, body: dict) -> dict:
    async with httpx.AsyncClient(timeout=60) as http:
        res = await http.post(url, headers=headers, json=body)
    res.raise_for_status()
    return res.json()


async def _anthropic(settings, messages, tools):
    api_messages = []
    for m in messages:
        if m["role"] == "tool":
            api_messages.append({"role": "user", "content": [{
                "type": "tool_result", "tool_use_id": m["tool_call_id"], "content": m["content"]}]})
        elif m.get("tool_calls"):
            content = [{"type": "text", "text": m["content"]}] if m.get("content") else []
            content += [{"type": "tool_use", "id": tc["id"], "name": tc["name"], "input": tc["input"]}
                        for tc in m["tool_calls"]]
            api_messages.append({"role": "assistant", "content": content})
        else:
            api_messages.append({"role": m["role"], "content": m["content"]})
    body = {
        "model": settings.get("model") or "claude-sonnet-5",
        "max_tokens": 1024,
        "system": SYSTEM_PROMPT,
        "messages": api_messages,
        "tools": [{"name": t["name"], "description": t["description"],
                   "input_schema": t["parameters"]} for t in tools],
    }
    base = settings.get("base_url") or "https://api.anthropic.com"
    data = await _post(f"{base}/v1/messages",
                       {"x-api-key": settings["api_key"], "anthropic-version": "2023-06-01"},
                       body)
    text = "".join(b["text"] for b in data["content"] if b["type"] == "text") or None
    tool_calls = [{"id": b["id"], "name": b["name"], "input": b["input"]}
                  for b in data["content"] if b["type"] == "tool_use"]
    return {"text": text, "tool_calls": tool_calls}


async def _openai(settings, messages, tools):
    api_messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for m in messages:
        if m["role"] == "tool":
            api_messages.append({"role": "tool", "tool_call_id": m["tool_call_id"],
                                 "content": m["content"]})
        elif m.get("tool_calls"):
            api_messages.append({"role": "assistant", "content": m.get("content"),
                "tool_calls": [{"id": tc["id"], "type": "function", "function": {
                    "name": tc["name"], "arguments": json.dumps(tc["input"])}}
                    for tc in m["tool_calls"]]})
        else:
            api_messages.append({"role": m["role"], "content": m["content"]})
    body = {
        "model": settings.get("model") or "gpt-4o",
        "messages": api_messages,
        "tools": [{"type": "function", "function": {"name": t["name"],
                   "description": t["description"], "parameters": t["parameters"]}}
                  for t in tools],
    }
    base = settings.get("base_url") or "https://api.openai.com/v1"
    data = await _post(f"{base}/chat/completions",
                       {"Authorization": f"Bearer {settings['api_key']}"}, body)
    msg = data["choices"][0]["message"]
    tool_calls = [{"id": tc["id"], "name": tc["function"]["name"],
                   "input": json.loads(tc["function"]["arguments"])}
                  for tc in msg.get("tool_calls") or []]
    return {"text": msg.get("content"), "tool_calls": tool_calls}
