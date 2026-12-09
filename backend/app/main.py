from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

app = FastAPI(title="Workforce Planning")

from app.routers import absences, assistant, coverage, operators, plans, settings, teams

app.include_router(teams.router)
app.include_router(operators.router)
app.include_router(absences.router)
app.include_router(coverage.router)
app.include_router(plans.router)
app.include_router(settings.router)
app.include_router(assistant.router)

ALLOWED_ORIGINS = ["http://localhost:5173"]
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@app.middleware("http")
async def reject_cross_origin_writes(request: Request, call_next):
    # CORS impedisce solo di leggere la risposta: un POST "semplice" (form, multipart)
    # da un'altra pagina aperta nel browser arriverebbe comunque. Le richieste senza
    # Origin (test, curl) restano ammesse.
    origin = request.headers.get("origin")
    if request.method not in SAFE_METHODS and origin is not None and origin not in ALLOWED_ORIGINS:
        return JSONResponse({"detail": "Origine della richiesta non consentita"}, status_code=403)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
# DNS rebinding: una pagina su un dominio che poi risolve a 127.0.0.1 legge le API
# same-origin, senza Origin. L'header Host resta quello del dominio: si rifiuta.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.get("/api/health")
def health():
    return {"status": "ok"}
