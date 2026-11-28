# ADR-001: Technology Stack

Status: Accepted (user-approved 2026-11-28, Phase 1 decisions #0, #21; migrated 2026-11-29)

## Context
Phase 1 needed a web stack for a commerce platform with a future learning product.

## Decision
- Backend: Laravel (installed ^13.17, PHP ^8.3) in `backend/`.
- Frontend: React (installed ^19.3) + TypeScript + Vite in `frontend/`.
- Database: see ADR-007.
- Web first. Future mobile: React Native is the planned direction but is NOT yet an approved implementation decision; no mobile code exists.
- AI coding environment: Claude Code.

## Alternatives Considered
Not recorded in the original decision.

## Consequences
- Versions are read from `backend/composer.json` and `frontend/package.json`; context files must not hardcode other versions.
- Dependency additions follow ADR-009.
