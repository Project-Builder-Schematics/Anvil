# Docs evaluators: check the design docs with `builder validate`

Objective: the docs standard (strategic and tactical DDD docs) is checked by evaluation schematics that `builder validate` runs in CI, next to the `arch-*` evaluators that check the code against the docs.
Branch: `feat/docs-evaluators` (worktree `../anvil-worktrees/docs-evaluators`, from `origin/main` f94ad52). Delivery: local commits; push is Daniel's decision. Test runner: `bun test schematics`; end to end: `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate`.

## Specs

- S1. The flow the evaluators serve, in Daniel's words: "defines que tienes un nuevo subdominio -> para un bounded context en especifico -> generas el DDD tactico. Con la documentacion vas a DDD estrategico. Lo revisas con el humano. Cuando la documentacion es justo lo que quieres entonces pasas a la implementacion. Los validadores revisan si la doc esta acorde con el estandar. Ejecutas los generadores para crear todo el wiring. EL agente rellena. Los validarores revisan si la implementacion es un reflejo de la doc". This feature builds the step "Los validadores revisan si la doc esta acorde con el estandar" ("Hagamos esos validadores en repo").
- S2. `docs-structure` evaluator: every context under `docs/` has the structure `hex-context-docs` writes. README.md with its sections (Classification, Context map, Subdomains), glossary.md, and per subdomain a domain-model.md with its sections and the columns of each table, as in `schematics/hex-context-docs/files/*.template`. A missing file names `hex-context-docs` (with the context's inputs where the docs give them) as the fix, since a re-run only creates missing files.
- S3. `docs-consistency` evaluator: the checks of `schematics/_shared/docs-consistency.ts` (stale Source, assumed rules versus `@draft` scenarios, confirmation sentences, unsourced external ports) reported as findings with file and line, reusing those functions, not copying them.
- S4. `docs-context-map` evaluator: the README Context map uses a known relationship (`customer-supplier`, `conformist`, `acl`) in every row and declares the same relations as the lint boundaries, as `schematics/_shared/context-map.fitness.test.ts` checks today.
- S5. Every evaluator follows the `arch-*` shape: `role: "evaluation"`, findings with `rule`, `severity: "error"`, `path`, `range` (line of the offending row or heading), `message`; exits 6 through `builder validate` on a finding; has factory tests for each rule (a passing case and a failing case per rule) through the existing test harness.
- S6. On the docs of `origin/main` the new evaluators report no finding, or each real finding is reported to Daniel before any docs change.
- S7. AGENTS.md "Schematics" table and the README list the new evaluators.

## Tasks

- [x] T0 (S5): register the three evaluators in `project-builder.json`. Route: inline (parent owns the shared manifest). Commit bc0b979.
- [x] T1 (S2, S5, S6): `schematics/docs-structure/`. Route: delegated writer W1 (parallel with W2, W3: disjoint folders, several files each). 11 tests; rules docs-file-missing, docs-section-missing, docs-column-missing. Commit bc0b979.
- [x] T2 (S3, S5, S6): `schematics/docs-consistency/`. Route: delegated writer W2. 10 tests; rules docs-source-stale, docs-draft-mismatch, docs-confirmation-mismatch, docs-port-unsourced. Commit bc0b979; CI history depth 3eb5d13.
- [x] T3 (S4, S5, S6): `schematics/docs-context-map/`. Route: delegated writer W3. 5 tests; rules context-map-relationship-unknown, context-map-lint-mismatch. Commit bc0b979.
- [x] T4 (S6, S7): seam check (full `bun test schematics`, `builder validate` on main docs and on a planted violation per rule), AGENTS.md and README rows. Route: inline.

## Log

- L1 (2026-12-16, Daniel): "Hagamos esos validadores en repo" after "Si demole" to building all three evaluators (docs-structure, docs-consistency promoted from the fitness checks, context map).
- L2 (2026-12-16): baseline on f94ad52: `bun test schematics` 427 pass, 3 fail, all three in "the context map in the lint boundaries" (`rejects the barrel of an undeclared relation`, `rejects the reverse of a declared relation`, `rejects a relative deep import into a declared context`); known before this feature. `builder validate`: no findings.
- L3: writer reason: three independent units with disjoint folders, each several files of code and tests; launched together.
- L4 (2026-12-16): seam check. `bun test schematics`: 456 pass, the 3 known fails only. `builder validate` on the real docs: no findings, exit 0 (S6). Planted violations (a renamed `## Subdomains` heading in docs/shipping/README.md, `partnership` relationships in docs/ordering/README.md): exit 6 with `docs-section-missing` at docs/shipping/README.md:1 and `context-map-relationship-unknown` at docs/ordering/README.md:26-28; docs restored. W2 planted a stale rule in a scratch clone: `docs-source-stale` at docs/payments/domain-model.md:31, exit 6.
- L5: pre-commit `tsc` caught type errors W1 had not run (test helper type, optional `fix` under exactOptionalPropertyTypes); fixed inline.
- L6: `docs-consistency` reads git history; `validate.yml` checked out depth 1, so the stale-Source check saw one version in CI. 3eb5d13 sets `fetch-depth: 0`. Risk: item 5 (CI); its proof is the `validate` run after push.
- L7: limits. `docs-context-map` reads `eslint.config.mjs` statically (the `contexts` and `contextRelations` literals); `docs-structure` does not check flows.md (not in S2).
