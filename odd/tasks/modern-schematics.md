# Modern schematics: generators on SDK 0.36.1

Objective: rebuild the approved backend (iteration 2) and frontend (iteration 3) schematics from scratch on `@pbuilder/sdk` 0.36.1 for CLI v0.58.0 (engine v0.26.0), as iteration 2 of the Project Builder demo (`../SCRIPT.md` outside this repo).
Branch: `demo/modern-schematics`. Delivery: local commits only; push and PR are Daniel's decision. Test runner: `bun test schematics` (`bun run check:schematics`).

## Specs

- S1. "Rebuild the approved `hex-*` schematics from scratch on SDK 0.36.1, each with factory tests."
- S2. "Each generated file passes Anvil's lint, typecheck and module-boundary rules."
- S3. "Every generator declares selection metadata so `builder selection shortlist` finds it."
- S4. Exit: "backend generators green in `bun run check:schematics`, a dry run producing a clean bounded context."
- S5. Step 0: "manifest migration, SDK bump, thin _shared". Approved target: split `hex-bounded-context` into `hex-context-docs` + `hex-bounded-context` (lib only); keep `hex-slice`, `hex-driven-port`, `hex-use-case`, `hex-route`; merge `hex-context` into `hex-subdomain` (`--slice` optional); drop `web-shared-lib` for the demo. Order: 0) manifest/SDK/_shared 1) hex-context-docs 2) hex-bounded-context 3) hex-slice 4) hex-driven-port 5) hex-use-case 6) hex-route 7) hex-subdomain.
- S6. "Check the path-collision behavior on engine v0.26.0" and "Record the content-render-failed repro (command + output) in the log".
- S7. Frontend schematics (`web-context`, `ng-*`) are iteration 3. Assumption, applied in T0: their 0.3.1 versions are removed with the SDK bump (their tests import SDK internals that 0.36.1 no longer has) and rebuilt from the tag in iteration 3.
- S8. Iteration 3: "Rebuild `web-context`, `web-shared-lib`, `ng-component`, `ng-service`, `ng-directive` (or the approved set) the same way." Approved set: `web-context`, `ng-service`, `ng-api-client` (new), `ng-component`, `ng-feature-route` (new), `ng-directive`; `web-shared-lib` dropped.
- S9. "Generated code follows Anvil's Angular conventions (zoneless, standalone, signals) and the `ui`/`data-access`/`feature`/`domain` boundaries."
- S10. Assumption: the two new generators are extracted from the real copies (AGENTS.md: a schematic encodes a pattern that already works). `ng-api-client` from `inventory-api` and `ordering-api` plus their `error-code.ts`, reading routes and shapes from the API context's `Driving adapters` and `Use cases` rows, never inventing them. `ng-feature-route` from `ordering.routes.ts` and the two `app.routes.ts` registrations.

## Tasks

- [x] T0 (S5, S7): SDK 0.36.1 pin, manifest migration (`externals`, `glob.exclude`), the 12 old schematics removed (tag `schematics-sdk-0.3.1`), test harness. Route: inline. Commits 0006d6c, b8cd6a7; `check:schematics` 98 pass.
- [x] T1 (S1-S3): `hex-context-docs`. Route: delegated writer W1 (with T2).
- [x] T2 (S1-S3): `hex-bounded-context` (lib only). Route: delegated writer W1.
- [x] T3 (S1-S3): `hex-slice`. Route: delegated writer W2.
- [x] T4 (S1-S3): `hex-driven-port`. Route: delegated writer W3.
- [x] T5 (S1-S3): `hex-use-case`. Route: delegated writer W4.
- [x] T6 (S1-S3): `hex-route`. Route: delegated writer W5.
- [x] T7 (S1-S4): `hex-subdomain` composing T3-T6 with `invoke`, plus an engine integration test (`bun run schematics:e2e`). Route: inline. Commits 77ef183, 5d05dbe, this one.
- [x] T8 (S4, S6): clean bounded context dry run, AGENTS.md table, schematics skill, IMPACT.md, log. Route: inline. Commit 553ef7f; dry/real run evidence in SCRIPT.md (iteration 2 log). IMPACT.md: no row, validation drills do not count.
- [x] T9 (S1-S3, S8, S9): `web-context`. Route: delegated writer W6. Commit b3846be.
- [x] T10 (S1-S3, S8, S9): `ng-component` and `ng-directive`. Route: delegated writer W7. Commit 2417cbe.
- [x] T11 (S1-S3, S8, S9): `ng-service`. Route: delegated writer W8. Commit 5e027bc.
- [x] T12 (S1-S3, S8-S10): `ng-api-client`. Route: delegated writer W9. Commit dac6d90.
- [x] T13 (S1-S3, S8-S10): `ng-feature-route`. Route: delegated writer W10. Commit acf68d2.
- [x] T14 (S2-S4, S8): register, describe, catalog rows, skill, a frontend leg in `schematics:e2e`, log. Route: inline.

## Log

- L1 (2026-12-10, request relayed from Daniel): "Start iteration 2: step 0 (manifest migration, SDK bump, thin _shared) and backend generators 1-7. Check the path-collision behavior on engine v0.26.0 as you noted. Record the content-render-failed repro (command + output) in the log so Daniel can decide whether to file it. Stop at the end of iteration 2 and reply with a short summary: tests, dry-run result of a clean bounded context, problems."
- L2 Findings before code (scratch workspace, CLI v0.58.0):
  - The render fault reproduces with SDK 0.3.1 and a template that ranges over a list of objects; the same template renders on SDK 0.36.1. The SDK bump fixes it.
  - Engine v0.26.0 nets writes: `create` then `replaceContent` on one path keeps the last; two `replaceContent` on a seeded file keep the last; two `nestjs.find(f)` edit chains on one path, even with a read between them, both apply. `startRun`'s queue is no longer needed.
  - A file created from a template and edited by a dialect later in the same run is rendered before the edit in the engine. `runFactoryForTest` stores templates raw, so composition is proven with an engine integration test.
  - `@pbuilder/sdk/nestjs` registers classes by name only (`addProvider/addController/addModuleImport/addExport(name, from)`); token providers (`{ provide, useClass | useFactory, inject }`) need `.modify()`.
- L3 Route: five parallel writers (Writer trigger (a)): T1+T2, T3, T4, T5 and T6 are independent units with disjoint folders, each several hundred lines with tests and templates, seeded from the shared fixtures in `_shared/testing.ts`. The parent owns git and the shared files (`project-builder.json`, AGENTS.md, the schematics skill, `_shared/*`), registers each schematic, runs it through the real engine and writes T7.
- L4 `addArrayElement({ call: 'Module', argument: 0, path: ['providers'] }, { expression })` creates the missing key and skips an identical element, so token providers need no custom AST code (verified on engine v0.26.0).
- L5 2026-12-10 Integration: the five writers' units landed in 1634d78 (T1, T2), 219eb2f (T3, T4), 0dddd33 (T5), 77ef183 (T6, T7). The first real-engine run of the whole chain on a new context (`loyalty`, docs borrowed from payments) showed a defect no unit test caught: `hex-route` emitted an empty `z.object({})` body, which cannot satisfy the command `hex-use-case` types from the row's field names (TS2345). Fixed in 5d05dbe (fields the path does not carry are listed as `z.unknown()`); RED observed in factory.test before the fix. The chain now passes lint and typecheck for the new lib and the api app, a second `hex-subdomain` run reports no changes, and the rest of the workspace passes lint, typecheck and test (22 projects). `schematics/e2e.ts` repeats that run in a throwaway worktree. The generated scenarios fail by design until their steps are implemented.
- L6 2026-12-10 Iteration 3 route: five parallel writers again (Writer trigger (a)): T9-T13 are independent units with disjoint folders, each several hundred lines with templates and tests. The parent owns the shared files and T14.
- L7 2026-12-10 Iteration 3 integration: writers' units landed in b3846be (T9), 2417cbe (T10; its shared Angular lib reader moved to `_shared/ng.ts`), 5e027bc (T11), dac6d90 (T12), acf68d2 (T13). `check:schematics` 376 pass. The e2e frontend leg runs web-context, ng-api-client, ng-service, ng-component (ui and feature), ng-directive and ng-feature-route on the same `loyalty` context after the backend chain; lint, typecheck (module boundaries included) and the web projects' tests pass for the API lib, the four web libs, the api and the web apps, and a second ng-feature-route run writes nothing. Known gap: `ng-api-client` refuses an existing client instead of no-op on a re-run.
