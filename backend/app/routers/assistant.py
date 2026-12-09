import json

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.assistant import providers
from app.assistant.tools import (TOOLS, ToolError, execute_read, execute_write, is_write,
                                  payload_labels)
from app.db import get_db
from app.models import PendingAction, Setting

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

MAX_STEPS = 5


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatIn(BaseModel):
    messages: list[ChatMessage]


@router.post("/chat")
async def chat_endpoint(body: ChatIn, db: Session = Depends(get_db)):
    setting = db.get(Setting, "assistant")
    if not setting or not setting.value.get("api_key"):
        raise HTTPException(400, "Assistente non configurato: imposta la API key nelle Impostazioni")
    settings = setting.value
    history: list[dict] = [m.model_dump() for m in body.messages]
    pending = []
    reply = ""
    for _ in range(MAX_STEPS):
        try:
            resp = await providers.chat(settings, history, TOOLS)
        except httpx.HTTPStatusError as e:
            raise HTTPException(502, f"Errore dal provider AI (HTTP {e.response.status_code}): "
                                     f"{_provider_error(e.response)}")
        except httpx.TimeoutException:
            raise HTTPException(504, "Il provider AI non ha risposto in tempo: riprova o scegli un modello più veloce")
        except httpx.HTTPError:
            raise HTTPException(502, "Errore di rete verso il provider AI")
        except providers.ProviderResponseError as e:
            raise HTTPException(502, str(e))
        if not resp["tool_calls"]:
            reply = resp["text"] or ""
            break
        history.append({"role": "assistant", "content": resp["text"],
                        "tool_calls": resp["tool_calls"]})
        for tc in resp["tool_calls"]:
            if is_write(tc["name"]):
                action = PendingAction(tool_name=tc["name"], payload=tc["input"])
                db.add(action)
                db.commit()
                db.refresh(action)
                pending.append({"id": action.id, "tool_name": action.tool_name,
                                "payload": action.payload,
                                "labels": payload_labels(action.payload, db)})
                result = {"status": "pending_confirmation", "action_id": action.id}
            else:
                result = execute_read(tc["name"], tc["input"], db)
            history.append({"role": "tool", "tool_call_id": tc["id"],
                            "content": json.dumps(result, default=str)})
    else:
        reply = "Ho raggiunto il limite di passi per questa richiesta."
    return {"reply": reply, "pending_actions": pending}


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
    return msg or "verifica API key e modello nelle Impostazioni"


def _get_pending(db: Session, action_id: int) -> PendingAction:
    action = db.get(PendingAction, action_id)
    if not action:
        raise HTTPException(404, "Azione non trovata")
    if action.status != "pending":
        raise HTTPException(409, f"Azione già {action.status}")
    return action


def _fail(db: Session, action: PendingAction, message: str, code: int) -> None:
    """Segna l'azione come fallita invece di lasciarla 'pending' o marcarla
    'confirmed' su un'esecuzione che in realtà non è riuscita."""
    db.rollback()
    db.refresh(action)
    action.status = "failed"
    db.commit()
    raise HTTPException(code, message)


@router.post("/actions/{action_id}/confirm")
def confirm_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    try:
        result = execute_write(action.tool_name, action.payload, db)
    except ValidationError as e:
        _fail(db, action, f"Payload azione non valido: {e}", 400)
    except ToolError as e:
        _fail(db, action, str(e), 400)
    except HTTPException as e:  # es. 422 di solve_and_store: il messaggio va all'utente
        _fail(db, action, e.detail, e.status_code)
    except Exception:
        _fail(db, action, "Errore durante l'esecuzione dell'azione", 500)
    action.status = "confirmed"
    db.commit()
    return {"result": result}


@router.post("/actions/{action_id}/reject")
def reject_action(action_id: int, db: Session = Depends(get_db)):
    action = _get_pending(db, action_id)
    action.status = "rejected"
    db.commit()
    return {"status": "rejected"}
