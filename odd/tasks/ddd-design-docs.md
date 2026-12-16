# DDD design docs: discovery and review skills, domain events table

Objective: close the gaps found by comparing the docs-first process (propylaea in LCWebApp) with popular DDD agent skills: an agent-led design and review flow for the docs, domain events as a table, aggregate sizing heuristics.
Branch: `feat/ddd-design-docs` (worktree `../anvil-worktrees/ddd-design-docs`, from `origin/main` d7bcb6a). Delivery: local commits; push is Daniel's decision. Test runner: `bun run schematics:test`; end to end: `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate`.

## Specs

- S1. Daniel, 2026-12-17: "pasate a main e implementa estas mejoras que propones". The proposals were: port `ddd-design` and `ddd-docs-review` to Anvil, a domain events table (#2), aggregate sizing heuristics (#3), and an eval of the design skill on a known context (#7).
- S2. `ddd-design` skill: the step "Lo revisas con el humano" of the docs-first flow (S1 of `odd/tasks/docs-evaluators.md`) gets an agent-led discovery loop (ask, play back confirmed / open / assumed, wait) over three stages (problem, boundaries, model), adapted to Anvil: `hex-context-docs` inputs, the three context map relationships, the Anvil Source grammar (`decided — <who>, <date>`, `amended <date>`), `builder validate` docs-* as the mechanical check, hand-off to the `schematics` skill backend workflow.
- S3. `ddd-docs-review` skill: review of a docs change before code: mechanical first (`builder validate`), strategic pass, product-owner pass, peer pass; report with severity and file:line.
- S4. Domain events table (#2): `domain-model.md` gets `## Domain events` with `| Event | Published when | Payload | Consumers |`; `hex-context-docs` writes it, `docs-structure` requires it, every existing domain model has it (ordering filled from rule 15 and `libs/api/ordering/src/domain/events.ts`, the others "None").
- S5. Aggregate sizing heuristics (#3): small aggregates, one aggregate per transaction, other aggregates by id, a rule spanning aggregates is eventually consistent and says so. In the `ddd-design` tactical checklist and as a `ddd-docs-review` lens; not an evaluator (not decidable from the text).
- S6. Eval of `ddd-design` (#7): pending. It runs a paid headless agent per trial; scope and cost are Daniel's decision.
- Out (assumption, reasoned in the Log): more context map relationships; removing who/date from `Source`.

## Tasks

- [x] T1 (S4): template, `docs-structure`, tests, the six domain models, IMPACT.md row (AGENTS.md row unchanged: it already says "the structure hex-context-docs writes"). Route: delegated writer W1 (parallel with T2: disjoint surfaces, several files). RED 7 fail → GREEN 461 pass; `builder validate` no findings; `schematics:e2e` green. Commit 2dba150.
- [x] T2 (S2, S3, S5): `.claude/skills/ddd-design/` (SKILL.md, references/tactical-checklist.md with "Aggregate size" and "Domain events"), `.claude/skills/ddd-docs-review/SKILL.md`, `schematics` skill backend workflow step 2. Route: inline. Check: `bun test schematics/_shared/catalog.test.ts` 3 pass.
- [ ] T3 (S6): pending Daniel's decision.
- [x] T4 (review follow-ups): native review of 2dba150..a904023 approved and acknowledged (lineage review-0f28f1ffb173ef26, lenses readability + reliability). Its three advisory findings are fixed: the test name and the ddd-design sentence no longer claim the generators read Domain events (they read Use cases, Driven ports, Driving adapters), the six models carry the template paragraph, the checklist says `now` is a parameter. Route: inline. Commit e0c91cf; `builder validate` 0 findings; schematics suite green in the pre-commit hook.

## Log

- L1, 2026-12-17, Daniel: "pasate a main e implementa estas mejoras que propones".
- L2: Dropped from the proposals, with reasons. More context map relationships (OHS, shared kernel): no Anvil context uses one and `docs-context-map` mirrors the lint edges, which only express a consumer stance ("Solve today's problem"). `Source` without who/date: `docs-consistency` reads the recorded date to detect a rule changed after its Source.
- L3: AGENTS.md requires one worktree per change; the branch moved from the main checkout to `../anvil-worktrees/ddd-design-docs`, main checkout back on clean `main`.
- L4: a fresh worktree has no cached Nx project graph, so the 3 lint cases of `context-map.fitness.test.ts` fail ("No cached ProjectGraph is available"); `bunx nx show projects` once fixes it (same tests pass on base main). Risk: none — the new required section is additive and every existing model carries it.
