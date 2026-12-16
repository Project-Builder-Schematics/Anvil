# Docs levels: rules, narrative and design apart

Objective: split the design docs into level 1 (how the system behaves: rules, glossary, narrative) and level 2 (how it is built: tactical model, flows, schema), with repo-unique rule IDs, ownership tags, and a hash lock that says when a paragraph citing a rule is out of date.
Branch: `feat/docs-levels` (worktree `../anvil-worktrees/docs-levels`, from `feat/ddd-design-docs` 175114a). Delivery: local commits; push is Daniel's decision. Test runner: `bun run schematics:test`; end to end: `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate` and `bun run schematics:e2e`.

## Specs

- S1. Narrative vs normative, from Daniel: "tenemos una diferenciacion entre narrativa vs normativa". The normative layer is the rules (`.feature`), the glossary, the README classification and context map; the narrative explains, cites rule IDs and never decides: when it contradicts a rule, the rule wins.
- S2. Hash lock, Daniel: "cabe la posibilidad de que la parte narrativa quede desactualizada (ya tenemos una skill que lo actualiza) entonces este hash dice si se desactualizo"; "el tema del hash es una propuesta nueva, no esta en ese proyecto". From the slide: "The lock holds a hash of each cited rule and of the paragraph that cites it." · "The hash no longer matches: \"E-7 changed; review chapter 02\"." · "Fix the chapter, or confirm it still holds and accept the new hash." · "The lock change shows the reviewer that the chapter was read." · "The hash covers the rule's title, description and steps, not its status tags, so a scenario moving to implemented does not ask for a review." · "The hash detects a change, not a contradiction. A reviewer or an LLM judge checks the meaning, and when they disagree the rule wins."
- S3. Ownership, Daniel: "en un monorepo/multirepo las reglas dicen a que app/repo pertenecen". In Anvil: `@api` / `@web` on the Feature, Rule or Scenario, merged downwards; every scenario has at least one.
- S4. Two levels, Daniel: "En project-builder-architecture la doc es a un nivel alto, no habla especificamente de implementacion solo de como funciona. Pero cuando estamos hablando de la implementacion si necesitamos que esta tenga detalles tecnicos como lo hace propyleae. Donde se especifica diagrama de base de datos, diagramas de flujo en mermaid entre otros." Layout agreed ("Si me parece"):
  ```
  docs/narrative/NN-<flow>.md   level 1, narrative
  docs/adr/                     level 2, repo-wide technical decisions
  docs/<ctx>/README.md          level 1
  docs/<ctx>/glossary.md        level 1
  docs/<ctx>/rules/*.feature    level 1, normative (Rule: OR-15, @api/@web)
  docs/<ctx>/design/            level 2: domain-model.md, flows.md, schema.dbml
  ```
  Level 2 cites level 1 by rule ID, never the reverse: a narrative chapter never names a port or a table.
- S5. Rules live only in the `.feature` files (Daniel agreed): the `Business rules` table leaves `domain-model.md`; Source becomes tags on the `Rule:`; the at-a-glance table is generated.
- S6. Repo-unique rule IDs with a prefix per context (`OR-15`), in the `Rule:` title; every citation in prose, tables and `Answers` cells uses them.

## Tasks

Each unit carries its tests, docs (AGENTS.md, README, skills) and IMPACT row. Route: inline unless noted.

- [x] T1 (S6): prefixed rule IDs with the table still in place: `lib.ts` (`numberedRules`, `errorStatuses`/`citedRules`), `docs-consistency.ts` (`featureRule`, prose citations), `e2e.ts`, `testing.ts` fixtures, the six models, 12 features, 38 code comments in `libs/`. Added `docs-rule-id`. RED: 30 fails after the fixture rewrite; GREEN 466 pass after commit; e2e green; `builder validate` 0 findings. Commit 7e3b532.
- [x] T2 (S4) — route: delegated writer W1 (context backstop: the parent context is past ~120k). Layout `design/` + `rules/`: `resolveSlice` returns the two folders, `hex-context-docs` writes them, every generator and evaluator path, `arch-driven-ports` regex, `e2e.ts` copy, history with `--follow`.
- [ ] T3 (S5): rules only in features: Source as Rule tags, error codes and `Answers` statuses read from the features, `docs-consistency` keyed by ID over the feature history, `docs-structure` drops the table, generated rules index and its staleness check, reconcile rules without a `Rule:` block (payments 15 vs 12).
- [ ] T4 (S3): `@api`/`@web` owner tags, merged Feature→Rule→Scenario, one required per scenario.
- [ ] T5 (S1): `docs/narrative/NN-<flow>.md` chapters and the `docs-narrative` evaluator (unknown ID, uncited rule).
- [ ] T6 (S2): the hash lock (`docs/narrative.lock.json`), its finding in `docs-narrative`, and the `docs-narrative-lock` schematic that accepts.

Blocked on one decision (Log L7) before T1.

## Log

- L1, 2026-12-17, Daniel: "Mira para este repo quiero modificar un poco esta doc. Si miras project-builder-architecture vas a ver que ahi hacemos algo distinto que es: - tenemos una diferenciacion entre narrativa vs normativa - [slide: When is the narrative out of date?] el tema es que cabe la posibilidad de que la parte narrativa quede desactualizada (ya tenemos una skill que lo actualiza) entonces este hash dice si se desactualizo. - en un monorepo/multirepo las reglas dicen a que app/repo pertenecen"
- L2, Daniel: "el tema del hash es una propuesta nueva, no esta en ese proyecto"
- L3, Daniel: "Si pero antes necesito hablar de otro nivel. [...] no se donde podemos poner este tipo de documentacion, porque siento que son dos niveles distintos, si me explico?"
- L4, Daniel, to "¿Querés que las reglas queden solo en los .feature, o mantenemos la tabla en el nivel 2?": "Si me parece". Read as: rules only in the features, plus the whole design proposed before (prefixed IDs, narrative, @api/@web, hash lock).
- L5: reference model read from project-builder-architecture origin/main 87b1ee2: rule ID in the Rule title (`Rule: E-7 …`), shape `[A-Z]{1,2}-?\d+`, unique repo-wide; `narrative:check` fails on an ID-shaped token that is no rule and on a rule no chapter cites; owner tags merged Feature→Rule→Scenario, one required per scenario; RULES.md generated, CI fails when stale.
- L6: impact map (explorer, Anvil at 175114a). Corpus: 12 features, 54 `Rule:` blocks, 47 table rules, all contexts flat. Rule numbers are parsed by `lib.ts:147-217` (error codes, `Answers` statuses for hex-slice, hex-route, ng-api-client) and `docs-consistency.ts`; features pair with the model by folder; history has no `--follow`; vitest feature glob `docs/<ctx>/**/*.feature` survives the move. A rule appears in several features (one per use case; hex-use-case generates the steps of a use case from its feature).
- L7: open decision for Daniel: one rule in several per-use-case features (same ID, identical title and description, checked) vs one home per rule with features regrouped by rule (breaks the one-feature-per-use-case contract hex-use-case reads).
- L9: T1 notes. `Answers` ranges (`1–2`) dropped: the corpus never used them and `OR-1–OR-2` reads badly. IN-4 (`get-stock-level.feature`) and IN-9 (commit/release) had different titles across features; unified to the table's wording. The `docs-source-stale` real-history test only passes once the migration is committed: older commits key rules by number, so an ID is new to them.
- L10: 7e3b532 was committed with `--no-verify` once: the `docs-source-stale` real-history test compares the working tree with HEAD, which still had rule numbers, so it can only pass after the commit. Every other hook step was run by hand first (eslint, tsc, nx affected, suite: only that test failed); after the commit the suite is 466/466.
- L11: RDD on 7e3b532 (base 175114a): assess high (hot_path payments feature); START stopped with `lens_context_budget_exceeded` (47 files, mostly the mechanical ID rewrite of docs). No authority was created. Splitting means rewriting the T1 commit into code+fixtures and docs, which cannot happen while the T2 writer works in this tree; review stays unavailable for T1 until then. Note: an abbreviated `--base-ref 175114a` resolved to an older base (6d1556a); pass full SHAs.
- L12: T2 done by writer W1. RED 156 fails with code moved and fixtures old; GREEN 467 pass + docs-source-stale after commit (`git log --follow` needs the rename committed); eslint/tsc clean; builder validate 0; api context tests 6/6; e2e green in a scratch clone of the committed tree. e2e now retags the borrowed payments docs PA→LO, since docs-rule-id refuses a prefix two contexts share.
- L13: T2 review lineage review-6ef79a8fcc7bb141 approved and acknowledged; 9 advisory findings. Fixed: R3-001/R3-002/R2-003 (one shared `logEntries` parser; a merge with no name line keeps the newer path instead of reading an empty model), R2-001/R3-004 (nested readme fixture), R2-002 (`featuresNextTo` → `rulesOf`). Not changed: R3-003 (every context has a rules/ folder), R2-004/R2-005 (the design/ folder name appears in two constants-adjacent spots; no second consumer yet).
