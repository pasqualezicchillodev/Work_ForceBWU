import os
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.assistant.providers import DEFAULT_BASE_URLS
from app.db import get_db
from app.models import Setting

router = APIRouter(prefix="/api/settings", tags=["settings"])

DEFAULTS = {"provider": "anthropic", "api_key": "", "base_url": DEFAULT_BASE_URLS["anthropic"], "model": ""}


class AssistantSettings(BaseModel):
    provider: Literal["anthropic", "openai", "google"] = "anthropic"
    api_key: str = ""
    base_url: str = ""
    model: str = ""
    # api_key vuota tiene la chiave salvata: per toglierla serve questa richiesta esplicita
    clear_key: bool = False


def env_key() -> str:
    return os.environ.get("WORKFORCE_API_KEY", "").strip()


def effective_key(value: dict) -> str:
    """La chiave da usare: WORKFORCE_API_KEY se impostata, altrimenti quella salvata nel database."""
    return env_key() or value.get("api_key", "")


def _public(value: dict) -> dict:
    """Le impostazioni come le vede il client: mai la chiave, solo se c'è e gli ultimi 4 caratteri."""
    key = effective_key(value)
    out = {k: v for k, v in value.items() if k != "api_key"}
    out["has_key"] = bool(key)
    # da dove viene la chiave: "env" (variabile d'ambiente), "db" (salvata dalla pagina) o ""
    out["key_source"] = "env" if env_key() else "db" if key else ""
    # Una chiave corta si rivelerebbe quasi tutta: in quel caso niente caratteri in chiaro.
    out["api_key_hint"] = ("••••" + key[-4:] if len(key) >= 8 else "••••") if key else ""
    return out


@router.get("/assistant")
def get_assistant_settings(db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    return _public(s.value if s else DEFAULTS)


@router.put("/assistant")
def put_assistant_settings(data: AssistantSettings, db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    value = data.model_dump(exclude={"clear_key"})
    if data.clear_key:
        value["api_key"] = ""
    elif env_key() or not value["api_key"]:
        # Il client non riceve la chiave salvata: un campo vuoto vuol dire "lasciala com'è".
        # Con WORKFORCE_API_KEY impostata la chiave del corpo si ignora allo stesso modo.
        value["api_key"] = s.value.get("api_key", "") if s else ""
    if s:
        s.value = value
    else:
        db.add(Setting(key="assistant", value=value))
    db.commit()
    return _public(value)
