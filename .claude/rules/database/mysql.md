---
paths:
  - "backend/database/**/*"
  - "backend/app/Models/**/*"
  - "backend/app/**/Repositories/**/*"
  - "backend/app/**/Queries/**/*"
  - "backend/tests/**/*"
  - "docs/database/**/*"
---

# MySQL Rules

- MySQL 8.4 is the only database engine in every environment (`docs/decisions/ADR-007-database-engine.md`). Do not add SQLite connections, files or SQLite-specific code.
- Verify the configured MySQL version, storage engine, character set, collation, and SQL mode before using version-specific features.
- Use InnoDB unless a documented requirement justifies another engine.
- Use utf8mb4 and the project's approved collation consistently.
- Choose column types according to actual domain meaning and required precision.
- Store money as integers in minor units (accepted ADR-004). Use DECIMAL for other data that needs exact decimal precision. Never use FLOAT or DOUBLE for money.
- Store enums as strings backed by PHP enums, not as database ENUM types.
- Define appropriate primary keys, foreign keys, unique constraints, nullability, and defaults.
- Add indexes based on actual query patterns and access paths; avoid redundant indexes.
- Use transactions when multiple database operations must succeed or fail together.
- Store timestamps consistently in UTC at the application boundary and handle timezone conversion explicitly.
- Use JSON only for genuinely flexible attributes, not as a substitute for relational data that requires querying, constraints, or relationships.
- Prevent N+1 queries and inspect expensive queries before optimizing.
- Make migrations safe. The project convention is forward-only migrations (empty `down()`); add a new migration to change anything.
- Do not edit migrations already applied to shared or deployed environments; create a new migration.
- Never run destructive operations against production without explicit authorization.
