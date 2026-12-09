# work_force

Progetto personale, non del team IT.

- Non usa il SecondBrain aziendale su Google Drive: non cercare né creare una cartella di
  progetto lì, non leggere `_README` o ADR per questo repository e non scriverci nulla.
- Non ha una wiki nel vault Obsidian.
- Gli handoff e i materiali di sessione restano in `C:\Users\giuse\Documents\handoff\work_force\`,
  come da regola globale.

- Il `README.md` (in inglese, per chi arriva al progetto open source) spiega a cosa serve l'app
  e come si usa. Quando una modifica lo rende falso o incompleto (una funzione, un comando, un
  formato, un provider), aggiornalo nella stessa PR.

## Avvio in locale (Windows, PowerShell)

Il backend è Python (FastAPI + SQLite), il frontend è React + Vite. `npm` si usa solo in
`frontend/`.

Backend, prima volta:
```
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # se bloccato: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements.txt
alembic upgrade head              # crea backend/workforce.db: il backend non crea le tabelle da solo
```

Backend, ogni volta (deve girare sulla porta 8000, il frontend chiama `http://localhost:8000/api`):
```
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```
Dopo un `git pull` con nuove migrazioni, rilancia `alembic upgrade head`.

Frontend (porta 5173; aprilo da `http://localhost:5173`, non da `127.0.0.1`, per il CORS):
```
cd frontend
npm ci
npm run dev
```

Test:
```
cd backend; .\.venv\Scripts\python.exe -m pytest -q
cd frontend; npm test; npx tsc -b
```

«Failed to fetch» nel browser di solito vuol dire backend spento o frontend aperto da
un'origine diversa da `http://localhost:5173`.
