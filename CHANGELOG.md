# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security

- Minimum Node.js raised to releases with the Node2Shell fix (CVE-2026-111497):
  22.23.4, 24.22.1 or 26.12.1. `npm` warns on older versions.

### Changed

- Frontend tooling upgraded to Vite 7, Vitest 5 and React Router 7; `npm audit` reports no
  vulnerabilities.

## [0.1.0] - 2026-12-09

First public release.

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

[Unreleased]: https://github.com/pasqualezicchillodev/Work_ForceBWU/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/pasqualezicchillodev/Work_ForceBWU/releases/tag/v0.1.0
