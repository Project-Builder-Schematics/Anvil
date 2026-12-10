# Modern schematics: backend generators on SDK 0.36.1

Objective: rebuild the approved backend schematics from scratch on `@pbuilder/sdk` 0.36.1 for CLI v0.58.0 (engine v0.26.0), as iteration 2 of the Project Builder demo (`../SCRIPT.md` outside this repo).
Branch: `demo/modern-schematics`. Delivery: local commits only; push and PR are Daniel's decision. Test runner: `bun test schematics` (`bun run check:schematics`).

## Specs

- S1. "Rebuild the approved `hex-*` schematics from scratch on SDK 0.36.1, each with factory tests."
- S2. "Each generated file passes Anvil's lint, typecheck and module-boundary rules."
- S3. "Every generator declares selection metadata so `builder selection shortlist` finds it."
- S4. Exit: "backend generators green in `bun run check:schematics`, a dry run producing a clean bounded context."
- S5. Step 0: "manifest migration, SDK bump, thin _shared". Approved target: split `hex-bounded-context` into `hex-context-docs` + `hex-bounded-context` (lib only); keep `hex-slice`, `hex-driven-port`, `hex-use-case`, `hex-route`; merge `hex-context` into `hex-subdomain` (`--slice` optional); drop `web-shared-lib` for the demo. Order: 0) manifest/SDK/_shared 1) hex-context-docs 2) hex-bounded-context 3) hex-slice 4) hex-driven-port 5) hex-use-case 6) hex-route 7) hex-subdomain.
- S6. "Check the path-collision behavior on engine v0.26.0" and "Record the content-render-failed repro (command + output) in the log".
- S7. Frontend schematics (`web-context`, `ng-*`) are iteration 3: they keep working as they are until then, or are removed from the manifest if the SDK bump breaks them (assumption, logged).

## Tasks

- [ ] T0 (S5, S7): SDK 0.36.1 pin, manifest migration (`externals`, `glob.exclude`, metadata), thin `_shared` (dialect helpers, test harness), drop `web-shared-lib` and `hex-context`. Route: inline.
- [ ] T1 (S1-S3): `hex-context-docs`. Route: inline.
- [ ] T2 (S1-S3): `hex-bounded-context` (lib only). Route: inline.
- [ ] T3 (S1-S3): `hex-slice`. Route: inline.
- [ ] T4 (S1-S3): `hex-driven-port`. Route: decided after T3.
- [ ] T5 (S1-S3): `hex-use-case`. Route: decided after T3.
- [ ] T6 (S1-S3): `hex-route`. Route: decided after T3.
- [ ] T7 (S1-S4): `hex-subdomain` composing T3-T6 with `invoke`, plus an engine integration test. Route: inline.
- [ ] T8 (S4, S6): clean bounded context dry run, AGENTS.md table, schematics skill, IMPACT.md, log. Route: inline.

## Log

- L1 (2026-12-10, request relayed from Daniel): "Start iteration 2: step 0 (manifest migration, SDK bump, thin _shared) and backend generators 1-7. Check the path-collision behavior on engine v0.26.0 as you noted. Record the content-render-failed repro (command + output) in the log so Daniel can decide whether to file it. Stop at the end of iteration 2 and reply with a short summary: tests, dry-run result of a clean bounded context, problems."
- L2 Findings before code (scratch workspace, CLI v0.58.0):
  - The render fault reproduces with SDK 0.3.1 and a template that ranges over a list of objects; the same template renders on SDK 0.36.1. The SDK bump fixes it.
  - Engine v0.26.0 nets writes: `create` then `replaceContent` on one path keeps the last; two `replaceContent` on a seeded file keep the last; two `nestjs.find(f)` edit chains on one path, even with a read between them, both apply. `startRun`'s queue is no longer needed.
  - A file created from a template and edited by a dialect later in the same run is rendered before the edit in the engine. `runFactoryForTest` stores templates raw, so composition is proven with an engine integration test.
  - `@pbuilder/sdk/nestjs` registers classes by name only (`addProvider/addController/addModuleImport/addExport(name, from)`); token providers (`{ provide, useClass | useFactory, inject }`) need `.modify()`.
