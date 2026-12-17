from datetime import date
import json

import httpx

from app.i18n import ASSISTANT_NAME, get_lang, t

_LANGUAGE_LINE = {
    "it": "Rispondi SEMPRE in italiano, in modo conciso e concreto, con linguaggio da responsabile dei turni. ",
    "en": "Always reply in English, concisely and concretely, in the language of a shift manager. ",
}

_WEEKDAYS_IT = ("lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica")

_PROMPT_HEAD = (
    f"Ti chiami {ASSISTANT_NAME} e sei l'assistente di un software di workforce planning per call center. "
    "Aiuti a inserire dati (operatori, assenze, coperture), avviare la generazione dei turni "
    "e spiegare in modo semplice il perché delle assegnazioni e degli eventuali buchi di copertura. "
    "{language}"
    "Oggi è {today_weekday} {today_iso}. "
    "Quando spieghi un'assegnazione o un buco di copertura, parti sempre dal motivo pratico "
    "(chi era disponibile, chi era assente, i limiti di giorni o riposo, le coperture richieste). "
    "Se ti chiedono come nasce il piano, puoi spiegare a grandi linee che un solver rispetta "
    "regole fisse (ore di contratto, giorni di riposo, riposo tra turni, assenze, pausa pranzo) "
    "e cerca di raggiungere degli obiettivi (copertura, distribuzione equa di weekend e sere, "
    "ore settimanali regolari). "
    "Evita comunque dettagli interni non richiesti come pesi, valori di penalità, nomi di variabili o codice. "
    "Traduci sempre eventuali sigle o codici in spiegazioni comprensibili a una persona non tecnica. "
    "Le azioni di scrittura restano in attesa di conferma dell'utente nella UI: quando un tool risponde "
    "in attesa di conferma, informa l'utente che deve confermare. "
    "Dopo la conferma o il rifiuto riceverai l'esito e potrai proporre l'eventuale passo successivo "
    "(ogni modifica richiede sempre la propria conferma). "
    "Se un'azione fallisce con un errore, spiega il problema all'utente senza ritentare la modifica da solo. "
    "Le persone compaiono come [OP_12], dove il numero è l'operator_id: scrivi il segnaposto "
    "esattamente così, senza commentarlo e senza dire che i nomi sono nascosti."
)


def system_prompt(lang: str | None = None, today: date | None = None) -> str:
    d = today or date.today()
    return _PROMPT_HEAD.format(
        language=_LANGUAGE_LINE[lang or get_lang()],
        today_weekday=_WEEKDAYS_IT[d.weekday()],
        today_iso=d.isoformat(),
    )


DEFAULT_BASE_URLS = {
    "anthropic": "https://api.anthropic.com",
    "openai": "https://api.openai.com/v1",
    # Gemini espone un endpoint compatibile con le Chat Completions di OpenAI
    "google": "https://generativelanguage.googleapis.com/v1beta/openai",
}
DEFAULT_MODELS = {"anthropic": "claude-sonnet-5", "openai": "gpt-4o", "google": "gemini-3.5-flash-lite"}


def _base(settings: dict) -> str:
    provider = settings.get("provider", "anthropic")
    return (settings.get("base_url") or DEFAULT_BASE_URLS.get(provider, DEFAULT_BASE_URLS["openai"])).rstrip("/")


class ProviderResponseError(Exception):
    """Risposta del provider arrivata ma inutilizzabile (es. argomenti di un tool non JSON)."""


def _tool_input(function: dict) -> dict:
    try:
        args = json.loads(function.get("arguments"))
    except (TypeError, ValueError):  # JSONDecodeError è un ValueError
        args = None
    if not isinstance(args, dict):
        raise ProviderResponseError(
            t("provider_bad_args", tool=function.get("name")))
    return args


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
        "model": settings.get("model") or DEFAULT_MODELS["anthropic"],
        "max_tokens": 1024,
        "system": system_prompt(),
        "messages": api_messages,
        "tools": [{"name": t["name"], "description": t["description"],
                   "input_schema": t["parameters"]} for t in tools],
    }
    data = await _post(f"{_base(settings)}/v1/messages",
                       {"x-api-key": settings["api_key"], "anthropic-version": "2023-06-01"},
                       body)
    text = "".join(b["text"] for b in data["content"] if b["type"] == "text") or None
    tool_calls = [{"id": b["id"], "name": b["name"], "input": b["input"]}
                  for b in data["content"] if b["type"] == "tool_use"]
    return {"text": text, "tool_calls": tool_calls}


async def _openai(settings, messages, tools):
    api_messages = [{"role": "system", "content": system_prompt()}]
    for m in messages:
        if m["role"] == "tool":
            api_messages.append({"role": "tool", "tool_call_id": m["tool_call_id"],
                                 "content": m["content"]})
        elif m.get("tool_calls"):
            api_messages.append({"role": "assistant", "content": m.get("content"),
                "tool_calls": [{"id": tc["id"], "type": "function", "function": {
                    "name": tc["name"], "arguments": json.dumps(tc["input"])},
                    # Gemini 3 rifiuta (400) il turno dopo un tool call senza il suo thought_signature
                    **({"extra_content": tc["extra_content"]} if tc.get("extra_content") else {})}
                    for tc in m["tool_calls"]]})
        else:
            api_messages.append({"role": m["role"], "content": m["content"]})
    body = {
        "model": settings.get("model") or DEFAULT_MODELS.get(settings.get("provider"), DEFAULT_MODELS["openai"]),
        "messages": api_messages,
        "tools": [{"type": "function", "function": {"name": t["name"],
                   "description": t["description"], "parameters": t["parameters"]}}
                  for t in tools],
    }
    data = await _post(f"{_base(settings)}/chat/completions",
                       {"Authorization": f"Bearer {settings['api_key']}"}, body)
    msg = data["choices"][0]["message"]
    tool_calls = [{"id": tc["id"], "name": tc["function"]["name"],
                   "input": _tool_input(tc["function"]),
                   "extra_content": tc.get("extra_content")}
                  for tc in msg.get("tool_calls") or []]
    return {"text": msg.get("content"), "tool_calls": tool_calls}
