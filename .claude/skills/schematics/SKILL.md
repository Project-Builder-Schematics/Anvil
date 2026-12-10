---
name: schematics
description: Use for ANY request to create or generate an Angular or Nest artifact in this repo - an API bounded context, subdomain slice, use case, driven port, adapter, route or controller, a web context, an Angular component, service or directive, or a shared web lib. Picks the right Project Builder schematic in schematics/ and runs it, or says to hand-write and log a miss when none fits. Wins over `nx g`, `ng g` and `nest g`, which are never used here.
---

# Schematics

Run a schematic from `schematics/` whenever one fits, and never use `nx g`, `ng g` or `nest g`.

When none fits, write the code by hand and log a `miss`. A shape is promoted to a schematic only at its third `miss`, extracted from the real copies (see "Schematics" in AGENTS.md).

For how pbuilder itself works (router, hazards, `builder` commands), read [the pbuilder skill](../pbuilder/SKILL.md); this skill only says which schematic to run here and with what.

## Run it

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:<schematic> --<input>=<value>
```

- One `execute` per shell call, never chained. There is no working dry-run: it writes for real.
- Afterwards run `bunx prettier --write` on the files it lists and read them before moving on.
- Inputs below are `required` or _optional_. `builder info default:<schematic>` shows the full labels.

## Which schematic

Being rebuilt on `@pbuilder/sdk` 0.36.1 (branch `demo/modern-schematics`); each schematic returns to this table as it lands. The SDK 0.3.1 versions are at the local tag `schematics-sdk-0.3.1`.

| Situation | Schematic |
| --------- | --------- |

## Backend workflow: docs first

1. `hex-bounded-context` writes `docs/<ctx>/` (README, glossary, a `domain-model.md` and `flows.md` per subdomain) and the lib. It is the only schematic that writes docs.
2. A human fills `domain-model.md` (tables `Business rules`, `Use cases`, `Driven ports`, `Driving adapters`) and writes each use case's `.feature` next to it. A missing `.feature` is an error: write the contract by hand.
   - A driven port to a system we do not own (a payment gateway, say) cites that system's official docs in its `Driven ports` row, written with the table and before any code. The fake copies those documented semantics, not our guess of them. `schematics/_shared/docs.fitness.test.ts` refuses an adapter cell that is neither `Memory` nor `@<context>` when its row has no source link, and `Source` edits are checked there too: a rule edited after its Source was recorded must update the Source (`amended <date>`).
3. `hex-subdomain` (one subdomain) or `hex-context` (all of them) generates slice, ports, use cases and routes from those tables. It is idempotent: after a doc change, run it again and only new rows appear. Use the leaves (`hex-slice`, `hex-driven-port`, `hex-use-case`, `hex-route`) to add a single piece.
4. Implement the generated step definitions and the use case bodies; the scenarios fail until you do.

## Context map

A context depends on another only through its public barrel `@anvil/api-<ctx>`, and only along a relation declared in two places the schematics keep in step: the `## Context map` table of `docs/<ctx>/README.md` and `contextRelations` in `eslint.config.mjs`. Undeclared relations and deep imports are rejected by lint.

- Declare it in the docs first: a row `| <provider> | customer-supplier / conformist / acl |`.
- `hex-driven-port --kind=context --provider=<ctx>` refuses a provider that is not in the table and adds the lint edge. Never hand-edit `contextRelations`.
- A new context declares its relations at creation with `--context_map=<ctx>:<relationship>,…`, each context once. When its README already declares a map, the README decides: its providers are declared in the lint boundaries and a relation it does not list is refused.
- `schematics/_shared/context-map.fitness.test.ts` fails when the docs tables and the lint edges disagree, or a row uses an unknown relationship.

## Schematics

## No schematic fits

Do not fall back to a generator. If the situation is a repeatable pattern, write the schematic with the pbuilder skill (`.claude/skills/pbuilder/create.md`); otherwise hand-write it and log a `miss` row.

## Duties

- Every use of a schematic, and every time one was skipped or did not fit, gets a row in `schematics/IMPACT.md` in the same session.
- A schematic writes every new file from a template in its own `files/` folder, never from an inline string: `{= .name =}` interpolation and `{= range .list =}` over lists the factory prepared, nothing else (`schematics/_shared/templates.fitness.test.ts`). `hex-subdomain`, `hex-context` and `web-shared-lib` reach the templates of the schematics they run through symlinks in their own `files/`; a string option that reads as a JSON list or object is decoded by the engine, so the factory never passes one.
- Adding or changing a schematic updates the routing table in `AGENTS.md`, this skill and `schematics/IMPACT.md` in the same commit. `schematics/_shared/catalog.test.ts` fails when the table or this skill drift from `project-builder.json`.
