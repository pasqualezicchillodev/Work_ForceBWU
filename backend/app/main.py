from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Workforce Planning")

from app.routers import absences, assistant, coverage, operators, plans, settings, teams

app.include_router(teams.router)
app.include_router(operators.router)
app.include_router(absences.router)
app.include_router(coverage.router)
app.include_router(plans.router)
app.include_router(settings.router)
app.include_router(assistant.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}
