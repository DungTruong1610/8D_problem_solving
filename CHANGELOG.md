# Changelog

## Unreleased — 8D Healthcare Copilot (2026-12-26)

### Added
- Hospital incidents with sources and sourced time observations; downtime computed by code.
- Conflict detection and resolution with a recorded reason; effectiveness verification.
- VNPT SmartReader and SmartVoice adapters with LIVE, MOCK and UNAVAILABLE modes; mock SOP lookup.
- Role-based login, new web app, synthetic hospital dataset, end-to-end checks.

### Changed
- Manufacturing data model, prompts, stop rules and precedent weights replaced for hospital operations.
- Local database is `db.healthcare.sqlite`; ports 4018 and 5554.

### Security
- Removed the unauthenticated verify harness; CORS limited to known origins.
- Server-side guards for browser writes, evidence files, navigation paths, reruns and repeat approvals.

### Removed
- HANA graph engine, offline benchmark, manufacturing screens, sample service and mock data.
