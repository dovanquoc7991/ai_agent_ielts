---
name: database-design
description: Design or review MySQL schemas, relationships, constraints, indexes, Laravel migrations, and data integrity
---
# Database Design Workflow

## Purpose

Design the smallest sufficient schema change for approved requirements using MySQL and established project conventions.

## 1. Understand the data requirement

Identify entities, ownership, lifecycle, relationships, required queries, integrity, and retention/deletion needs. Read relevant approved feature/domain docs. Do not create tables for hypothetical future needs.

## 2. Inspect the existing database

Inspect relevant migrations, models/relationships, naming, constraints, indexes, queries, MySQL version, and configuration. Determine whether the data is already represented; prefer extending existing schema when appropriate.

## 3. Design the schema and queries

Define only necessary tables, columns, keys, constraints, indexes, relationships, nullability, and defaults. Use appropriate MySQL types; avoid redundant fields, unnecessary lookup tables, over-normalization/denormalization, and speculative indexes. Base indexes on actual query patterns.

## 4. Design safe migrations

Follow Laravel conventions and incremental changes. Consider existing data, migration behavior, destructive operations, and transformation risks. Never silently drop tables, columns, or data; do not edit migrations already applied to shared/deployed environments. Migrations in this project are forward-only (empty `down()`). Never run destructive operations against shared or production databases without explicit authorization.

## 5. Validate and verify

Consider duplicates, missing relationships, invalid references, nulls, deletion behavior, concurrent updates, and transaction needs. Run relevant migration, database, model, query, and application tests; never run production migrations for ordinary verification. Ensure schema changes work with MySQL 8.4 strict mode.

## 6. Document and report

Update existing `docs/database/` or domain docs for meaningful schema decisions; do not create a document per table. Report schema changes, relationships/constraints, justified indexes, migration details, data risks, verification, and unresolved requirements to the Orchestrator.
