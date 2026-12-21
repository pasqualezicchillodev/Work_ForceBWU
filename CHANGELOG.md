# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Replaced the placeholder navbar mark and favicon with the new Roster Cascade logo.
- Raised the minimum Pydantic version in `backend/requirements.txt` to 2.14.4.
- Raised the minimum versions of backend dependencies in `backend/requirements.txt`: FastAPI 0.168.1, Uvicorn 0.58.0, SQLAlchemy 2.1.10 and OR-Tools 9.15.6755.
- Updated the frontend toolchain in `frontend/package.json`: Vite 8, @vitejs/plugin-react 6, TypeScript 7 and @types/node 26.
- Translated `PRODUCT.md` (product and design principles) into English and updated it for the Italian and English interface.

## [0.2.0] - 2026-12-17

### Added

- The assistant now knows today's date, can read a plan's shifts and required coverage, and can filter operators, absences, shifts and coverage by team, operator and date range.
- After confirming, rejecting or hitting an error on a proposed change, the assistant receives the outcome (once all pending proposals are resolved) and can propose the next step, still requiring confirmation for each change and explaining errors without retrying on its own.

### Changed

- Raised the minimum versions of backend dependencies in `backend/requirements.txt` (Starlette 1.10.0, Alembic 1.20.1, Uvicorn 0.57.0, HTTPX 0.29.0) and `backend/requirements-dev.txt` (pytest 9.2.0); updated frontend and CI dependencies.

## [0.1.0] - 2026-12-17

### Added

- Teams with service hours per weekday.
- Operators with 4, 6 or 8-hour contracts, skills and multiple teams; CSV import.
- Absences: vacation, permit and sick leave, by day or by hours.
- Coverage requirements per team, day and hour, with skilled headcount; CSV import.
- Shift plans solved with Google OR-Tools CP-SAT: contract hours, rest days, rest between
  shifts, absences and lunch breaks as hard rules; coverage, fair weekends and evenings and
  regular weekly hours as goals.
- Plan view with schedule grid, coverage heatmap and alerts that explain each gap.
- Manual shift editing checked against the same rules, and plan extension by whole weeks.
- AI assistant (Anthropic, OpenAI-compatible or Google Gemini, with your own API key) that
  reads the data and proposes changes you confirm.
- Interface in Italian and English: the browser language picks the first one, an IT/EN
  switch in the top bar changes it, and the choice is saved. Dates follow the language, and
  every API request carries an `Accept-Language` header.
- API error messages and assistant answers in Italian or English, chosen by the `Accept-Language` request header (Italian by default).
- The assistant no longer sends operator names or absence reasons to the AI provider: names become placeholders and doubtful names in the chat are asked about first.

### Fixed

- Skills are saved in lowercase without surrounding spaces, so an operator with `English` now counts as skilled; a migration fixes existing data.

### Changed

- The Inter font is now bundled with the app (`@fontsource/inter`, SIL Open Font License 1.1)
  instead of being downloaded from Google Fonts.
- Removed the unused Vite template files and replaced the Vite favicon with the project's own icon.
- The assistant can now explain in broad terms how plans are built (a solver balancing hard rules and goals), still giving the practical reason first and avoiding unrequested internal details.

### Security

- The assistant's API key is read from the `WORKFORCE_API_KEY` environment variable when set (shell or `backend/.env`); the key saved from the Settings page is the fallback.
- Requires a Node.js release with the Node2Shell fix (CVE-2026-111497): 22.23.4, 24.22.1
  or 26.12.1. `npm` warns on older versions.
- Frontend tooling on Vite 7, Vitest 5 and React Router 7; `npm audit` reports no
  vulnerabilities.
- Python lower bounds raised above versions with known vulnerabilities: FastAPI 0.133,
  Starlette 1.3.1, python-multipart 0.0.31. CI runs `pip-audit` on the newest versions and
  on the lower bounds.
- CI actions pinned to full commit SHAs.

[Unreleased]: https://github.com/pasqualezicchillodev/Work_ForceBWU/compare/v0.2.0...develop
[0.2.0]: https://github.com/pasqualezicchillodev/Work_ForceBWU/releases/tag/v0.2.0
[0.1.0]: https://github.com/pasqualezicchillodev/Work_ForceBWU/releases/tag/v0.1.0
