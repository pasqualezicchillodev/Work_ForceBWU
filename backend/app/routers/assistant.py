import json
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.assistant import names, providers
from app.assistant.tools import (READ_TOOLS, TOOLS, ToolError, execute_read, execute_write,
                                  is_write, payload_labels, sanitize_action_payload,
                                  sanitize_write_result)
from app.db import get_db
from app.i18n import t
from app.models import Operator, PendingAction, Setting
from app.routers.settings import DEFAULTS, effective_key

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

MAX_STEPS = 5


class ChatMessage(BaseModel):
    role: str
    content: str
    # parole che l'utente ha dichiarato "non è un operatore" per questo messaggio soltanto
    ignored_words: list[str] = []


class ChatIn(BaseModel):
    messages: list[ChatMessage]


class ResumeIn(BaseModel):
    messages: list[ChatMessage]
    action_ids: list[int] = Field(min_length=1)


def _mask_history(messages: list[ChatMessage], operators: list[Operator]) -> list[dict]:
    return [{"role": m.role, "content": names.mask(m.content, operators, m.ignored_words)}
            for m in messages]


def _validation_reason(e: ValidationError) -> str:
    reasons = []
    for err in e.errors():
        field = ".".join(str(x) for x in err["loc"])
        if "error" in err.get("ctx", {}):
            reasons.append(str(err["ctx"]["error"]))
        else:
            reasons.append(f"{field}: {err['msg']}" if field else err["msg"])
    return "; ".join(reasons)


def _load_settings(db: Session) -> dict:
    setting = db.get(Setting, "assistant")
    settings = {**(setting.value if setting else DEFAULTS)}
    settings["api_key"] = effective_key(settings)
    if not settings["api_key"]:
        raise HTTPException(400, t("assistant_not_configured"))
    return settings


async def _run_loop(settings: dict, history: list[dict], operators: list[Operator],
                    db: Session, allow_writes: bool = True) -> tuple[str, str, list[dict]]:
    batch_id = uuid4().hex
    active_tools = TOOLS if allow_writes else READ_TOOLS
    pending = []
    reply = reply_masked = ""
    for _ in range(MAX_STEPS):
        try:
            resp = await providers.chat(settings, history, active_tools)
        except httpx.HTTPStatusError as e:
            raise HTTPException(502, t("provider_http_error", status=e.response.status_code,
                                           detail=_provider_error(e.response)))
        except httpx.TimeoutException:
            raise HTTPException(504, t("provider_timeout"))
        except httpx.HTTPError:
            raise HTTPException(502, t("provider_network"))
        except providers.ProviderResponseError as e:
            raise HTTPException(502, str(e))
        if not resp["tool_calls"]:
            reply_masked = resp["text"] or ""
            reply = names.unmask(reply_masked, operators)
            break
        history.append({"role": "assistant", "content": resp["text"],
                        "tool_calls": resp["tool_calls"]})
        for tc in resp["tool_calls"]:
            if is_write(tc["name"]):
                if not allow_writes:
                    result = {"error": "Non ritentare modifiche automaticamente dopo un errore: spiega prima il problema all'utente."}
                else:
                    payload = _map_strings(tc["input"], lambda v: names.unmask(v, operators))
                    action = PendingAction(tool_name=tc["name"], payload=payload, batch_id=batch_id)
                    db.add(action)
                    db.commit()
                    db.refresh(action)
                    pending.append({"id": action.id, "tool_name": action.tool_name,
                                    "payload": action.payload,
                                    "labels": payload_labels(action.payload, db),
                                    "batch_id": action.batch_id})
                    result = {"status": "pending_confirmation", "action_id": action.id}
            else:
                result = execute_read(tc["name"], tc["input"], db)
            # rete di sicurezza per i nomi nei testi liberi (team, piani): prima del dumps,
            # che altrimenti scrive "Nicolò" come "Nicol\u00f2"
            result = _map_strings(result, lambda v: names.mask(v, operators, full_only=True))
            history.append({"role": "tool", "tool_call_id": tc["id"],
                            "content": json.dumps(result, default=str, ensure_ascii=False)})
    else:
        reply = reply_masked = t("step_limit")
    return reply, reply_masked, pending


@router.post("/chat")
async def chat_endpoint(body: ChatIn, db: Session = Depends(get_db)):
    settings = _load_settings(db)
    operators = db.query(Operator).all()
    last = body.messages[-1] if body.messages else None
    if last and last.role == "user":
        _, doubts = names.find(last.content, operators, last.ignored_words)
        if doubts:  # nulla parte verso il provider finché l'utente non ha detto chi intende
            return {"reply": "", "reply_masked": "", "user_masked": "", "pending_actions": [],
                    "name_doubts": names.parts(last.content, doubts)}
    history = _mask_history(body.messages, operators)
    # il client salva questo al posto del testo scritto: un nome già in chat resta coperto
    # anche se l'operatore poi cambia nome o viene cancellato
    user_masked = history[-1]["content"] if last and last.role == "user" else ""
    reply, reply_masked, pending = await _run_loop(settings, history, operators, db)
    return {"reply": reply, "reply_masked": reply_masked, "user_masked": user_masked,
            "pending_actions": pending, "name_doubts": []}


def _format_resume_message(actions: list[PendingAction], operators: list[Operator]) -> str:
    lines = []
    for a in actions:
        params = _map_strings(sanitize_action_payload(a.tool_name, a.payload),
                              lambda v: names.mask(v, operators, full_only=True))
        head = f"- {a.tool_name} (id={a.id}, parametri={json.dumps(params, default=str, ensure_ascii=False)})"
        if a.status == "confirmed":
            outcome = _map_strings(a.outcome or {}, lambda v: names.mask(v, operators, full_only=True))
            lines.append(f"{head}: CONFERMATA ed eseguita. Risultato: {json.dumps(outcome, default=str, ensure_ascii=False)}")
        elif a.status == "rejected":
            lines.append(f"{head}: RIFIUTATA dall'utente.")
        else:
            err = names.mask((a.outcome or {}).get("error", ""), operators)
            if a.tool_name == "create_operator":
                raw_name = a.payload.get("name")
                if isinstance(raw_name, str) and raw_name.strip():
                    err = err.replace(raw_name, "[OP_?]")
            lines.append(f"{head}: FALLITA con errore: {err}. Spiega l'errore all'utente senza ritentare la modifica da solo.")
    return "Esito delle azioni proposte:\n" + "\n".join(lines)


@router.post("/resume")
async def resume_endpoint(body: ResumeIn, db: Session = Depends(get_db)):
    settings = _load_settings(db)
    ids = list(dict.fromkeys(body.action_ids))
    actions = []
    for aid in ids:
        action = db.get(PendingAction, aid)
        if not action:
            raise HTTPException(404, t("action_not_found"))
        if action.status == "pending":
            raise HTTPException(409, t("action_still_pending"))
        actions.append(action)
    batches = {a.batch_id for a in actions if a.batch_id}
    if batches:
        still_pending = (db.query(PendingAction)
                         .filter(PendingAction.batch_id.in_(batches), PendingAction.status == "pending")
                         .first())
        if still_pending:
            raise HTTPException(409, t("actions_batch_pending"))
    operators = db.query(Operator).all()
    history = _mask_history(body.messages, operators)
    resume_masked = _format_resume_message(actions, operators)
    history.append({"role": "user", "content": resume_masked})
    has_failure = any(a.status == "failed" for a in actions)
    reply, reply_masked, pending = await _run_loop(
        settings, history, operators, db, allow_writes=not has_failure)
    return {"reply": reply, "reply_masked": reply_masked, "resume_masked": resume_masked,
            "pending_actions": pending, "name_doubts": []}


def _map_strings(value, fn):
    if isinstance(value, str):
        return fn(value)
    if isinstance(value, list):
        return [_map_strings(v, fn) for v in value]
    if isinstance(value, dict):
        return {k: _map_strings(v, fn) for k, v in value.items()}
    return value


def _provider_error(res: httpx.Response) -> str:
    """Il messaggio del provider dice la causa vera (modello ritirato, chiave non valida...)."""
    try:
        data = res.json()
    except ValueError:
        data = None
    if isinstance(data, list) and data:  # Gemini avvolge l'errore in una lista
        data = data[0]
    err = data.get("error") if isinstance(data, dict) else None
    msg = err.get("message") if isinstance(err, dict) else None
    return msg or t("provider_check_settings")


def _get_pending(db: Session, action_id: int) -> PendingAction:
    action = db.get(PendingAction, action_id)
    if not action:
        raise HTTPException(404, t("action_not_found"))
    if action.status != "pending":
        raise HTTPException(409, t("action_already", status=action.status))
    return action


def _fail(db: Session, action: PendingAction, message: str, code: int) -> JSONResponse:
    """Segna l'azione come fallita invece di lasciarla 'pending' o marcarla
    'confirmed' su un'esecuzione che in realtà non è riuscita."""
    db.rollback()
    db.refresh(action)
    action.status = "failed"
    action.outcome = {"error": message}
    db.commit()
    return JSONResponse(status_code=code, content={"detail": message, "action_status": "failed"})


@router.post("/actions/{action_id}/confirm")
def confirm_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    try:
        result = execute_write(action.tool_name, action.payload, db)
    except ValidationError as e:
        return _fail(db, action, t("action_payload_invalid", error=_validation_reason(e)), 400)
    except ToolError as e:
        return _fail(db, action, str(e), 400)
    except HTTPException as e:  # es. 422 di solve_and_store: il messaggio va all'utente
        return _fail(db, action, e.detail, e.status_code)
    except Exception:
        return _fail(db, action, t("action_failed"), 500)
    action.status = "confirmed"
    action.outcome = sanitize_write_result(action.tool_name, result)
    db.commit()
    return {"result": result}


@router.post("/actions/{action_id}/reject")
def reject_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    action.status = "rejected"
    action.outcome = {"status": "rejected"}
    db.commit()
    return {"status": "rejected"}
