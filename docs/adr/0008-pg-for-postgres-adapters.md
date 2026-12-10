# 8. pg for Postgres adapters

## Context

A driven port whose data must outlive the process needs a Postgres adapter next to its in-memory one. The repo had no Postgres client in the API. The dev seed already uses Bun's built-in `SQL`, but the API runs under Node in production (`node dist/index.js`, ADR 1) and its tests run on vitest under Node (ADR 3), where `bun:sql` does not exist.

## Decision

- `pg` (node-postgres), pinned with its types (ADR 7). No ORM and no query builder: an adapter is plain parameterised SQL in one class that implements its port, which is also the shape `hex-postgres-adapter` generates.
- Each API lib owns its schema as versioned files, `libs/api/<lib>/sql/NNNN-<name>.sql`, written to be idempotent (`CREATE TABLE IF NOT EXISTS`). The dev seed applies them in lib then version order on every new worktree database and on `bun run dev:seed`. No migration framework until a change needs one that `IF NOT EXISTS` cannot express.
- `composition.ts` picks the Postgres adapter when `DATABASE_URL` is set and the in-memory one otherwise. `bun run dev` sets it for the api container; tests and plain `docker compose` leave it unset.
- One contract spec per port runs every implementation: in memory always, Postgres when `DATABASE_URL` points at a database.

## Consequences

- CI has no database, so the Postgres side of a contract spec runs only where `DATABASE_URL` is set; the in-memory side always runs.
- A schema change that is not additive (drop, rename, type change, backfill) needs a migration tool first.
