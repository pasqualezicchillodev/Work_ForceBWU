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


@router.get("/assistant")
def get_assistant_settings(db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    return s.value if s else DEFAULTS


@router.put("/assistant")
def put_assistant_settings(data: AssistantSettings, db: Session = Depends(get_db)):
    s = db.get(Setting, "assistant")
    if s:
        s.value = data.model_dump()
    else:
        db.add(Setting(key="assistant", value=data.model_dump()))
    db.commit()
    return data.model_dump()
