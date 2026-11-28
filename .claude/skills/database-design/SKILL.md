---
name: database-design
description: Designs and reviews MySQL schemas, relationships, constraints, indexes, and Laravel migrations. Use when creating or changing database structures, data models, migrations, or database queries.
---

# Database Design Workflow

## Purpose

Design the smallest sufficient database change that supports
approved product requirements.

Use MySQL and the database conventions already established by the project.

## Step 1: Understand the Data Requirement

Identify:

- Business entities.
- Data ownership.
- Entity lifecycle.
- Relationships.
- Required queries.
- Data integrity requirements.
- Retention or deletion requirements when applicable.

Read the relevant feature specification and domain model.

Do not create tables solely because a feature might need them in the future.

## Step 2: Inspect the Existing Database

Inspect:

- Existing migrations.
- Models and relationships.
- Table and column naming conventions.
- Existing constraints.
- Indexes.
- Relevant queries.
- MySQL version and configuration.

Determine whether the required data is already represented.

Prefer extending the existing schema when appropriate.

## Step 3: Design the Schema

Define only necessary:

- Tables.
- Columns.
- Primary keys.
- Foreign keys.
- Unique constraints.
- Indexes.
- Relationships.
- Nullability and defaults.

Use appropriate MySQL data types.

Avoid redundant fields and unnecessary lookup tables.

Do not over-normalize or denormalize without a concrete reason.

## Step 4: Evaluate Query Requirements

Consider actual query patterns:

- User-specific retrieval.
- Filtering and sorting.
- Pagination.
- Relationship lookups.
- Aggregation.
- Reporting.

Add indexes only when justified by query requirements.

Do not add indexes speculatively.

## Step 5: Design Migrations

When migrations are assigned:

- Follow the existing Laravel migration conventions.
- Prefer incremental changes.
- Consider existing data.
- Consider migration rollback behavior.
- Identify potentially destructive operations.
- Avoid unnecessary data transformation.

Never silently drop tables, columns, or existing data.

Do not run destructive operations against shared or production databases
without explicit approval.

## Step 6: Validate Data Integrity

Check relevant cases:

- Duplicate records.
- Missing relationships.
- Invalid references.
- Null values.
- Deletion behavior.
- Concurrent updates.
- Transaction requirements.

Consider indexes and uniqueness constraints as data-integrity tools
where appropriate.

## Step 7: Verification

Run relevant existing checks:

- Migration tests.
- Database tests.
- Model relationship tests.
- Query tests.
- Relevant application tests.

Do not run production migrations as part of ordinary verification.

## Step 8: Documentation

Update `docs/database/` or the existing relevant domain documentation
when a meaningful schema decision changes.

Do not create a separate document for every table.

## Expected Result

Report:

1. Schema changes.
2. Relationships and constraints.
3. Indexes and their justification.
4. Migration details.
5. Data migration risks.
6. Verification results.
7. Unresolved data requirements.
