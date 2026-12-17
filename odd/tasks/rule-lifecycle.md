# Rule lifecycle: derived "implemented" and unbacked rules

Objective: a rule's implementation state is derived from its scenarios through a committed ratchet baseline, never a hand-written tag; every `@decided` rule has at least one scenario.
Branch: `feat/rule-lifecycle` (worktree `../anvil-worktrees/rule-lifecycle`, from origin/main 4e6d825). Delivery: Daniel's standing go-ahead pushes schematics tooling to main when `check:schematics` and `schematics:e2e` are green. Test runner: `bun run schematics:test`; end to end: `builder validate`, `bun run schematics:e2e`.

## Specs

Source: `light-factory/docs/spec-format/rule-lifecycle.md` (written by the light-factory session with Daniel, checked against Anvil on 2026-12-17). Quoted verbatim.

- S1. Gate 1: "Every `@decided` rule has at least one scenario. `@superseded` rules are exempt. `@observed` rules also need one, because in legacy the scenario is the parity evidence." Anvil has no `@observed`/`@superseded` yet (open decision in the spec: runtime support "only when stage 0 exists"), so S1 covers `@decided`.
- S2. Implementation axis: "A scenario is **implemented** once it has passed and been accepted into the baseline (below)." · "A rule is **implemented** when it has at least one non-draft scenario and all of its non-draft scenarios are in the baseline. For a Scenario Outline, every example row must be green." · "A rule with no scenario, or with only draft scenarios, is never implemented."
- S3. Baseline: "The baseline is a committed, machine-written file listing the scenarios that have passed. It is the only source of \"implemented\"." · "Each entry is keyed by feature path + rule ID + scenario name + a hash of the scenario's steps. Editing a scenario changes its key, so it drops back to pending until it passes and is accepted again." · Verdicts: Red/No "Pending; no failure"; Red/Yes "Regression; fails"; Green/Yes "OK"; Green/No "Newly implemented; fails with \"accept the baseline\""; Missing "Stale or missing results; fails". · "Accepting rewrites the baseline. The person or the agent runs the accept command; nobody edits the file by hand."
- S4. Gate 2: "The scenario gate is the ratchet, not the test runner's own pass/fail. Scenarios run in a non-gating test target, so a pending scenario does not fail the build."
- S5. Gate 3: "Results are produced in the same CI job, right before validation, so a stale results file cannot hide a regression."
- S6. "They share one hashing helper; the lock hashes rules, the baseline hashes scenarios (steps plus Examples rows)."

Not in scope: gate 4 (stage 2 intake, a factory concern), "Designed" (no check exists; not requested here), `@observed`/`@superseded` tags.

## Tasks

- [x] T1 (S2-S6) — route: delegated writer W1 (context backstop). Features leave the gating `test` target for a non-gating per-lib target that writes vitest JSON results to a git-ignored `reports/rules/<lib>.json`; `docs-rules-ratchet` evaluator; accept generator writing `docs/rules.baseline.json`; CI runs the results target then validate in one job; e2e and docs.
- [ ] T2 (S1) — route: delegated writer W2 (context backstop), with the T1 review follow-ups (L5). `docs-rule-unbacked` in docs-consistency; PA-9, PA-11, PA-15 get scenarios (pending until their steps pass, then accepted).

## Log

- L1, 2026-12-17, Daniel, to "¿Implemento alguna de las dos? La 1 … La 2 …": "Si dale". Read as both.
- L2: T1 before T2: T2's new scenarios for PA-9/11/15 may have undefined steps, which fail the gating `test` target until T1 moves features to the non-gating target.
- L3: T1 by writer W1. Features left the strict `test` target for a non-gating `rules` target per API lib (vitest JSON to `reports/rules/api-<ctx>.json`; the target requires the file, so a config error still fails). `docs-rules-ratchet` (regression, unaccepted, results-missing) and `docs-rules-accept` (refuses on regression or missing result); `docs/rules.baseline.json` holds 106 scenarios. Scenario key: feature path, rule ID, name, sha256 of steps and Examples rows; `ruleHash` output unchanged (no narrative-lock finding). Proof on a scratch copy gave the three findings. `hex-bounded-context` writes the same split for new contexts.
- L4, Daniel, to the coverage drop (inventory 97→36%, ordering 95→77%, payments 94→77% once scenarios left `test`): "Cobertura combinada (Recommended)". Specs and scenarios write vitest blob reports; a gating `coverage` target per lib merges them (`vitest --mergeReports`) and enforces 90%. Merged numbers equal the pre-split ones (97.43 / 95.23 / 93.61). Bite proof: dropping three inventory features fails branches at 85%. CI: validate.yml runs `bun run coverage` (which runs `rules`) right before `builder validate`, so scenarios run once per job.
- L5: T1 review review-c73e18b8beeae9ee approved and acknowledged, 9 advisory findings (scratchpad rl1-findings.md). To fix with T2: an unreadable or non-array baseline must not let docs-rules-accept drop regressed scenarios (R4-001, R2-001, R3-baseline-non-array); prove a red scenario does not fail the merged coverage target (R3-merge-reports-exit-code); validate.yml runs builder validate even when coverage fails (R4-002); BASELINE constant in the generator (R2-002); one verdict→finding map (R2-003); AGENTS.md CI wording (R2-005); a corrupt results file gets one clear finding (R3-truncated-results-silent). R2-004 (include/exclude inputs) only if the other evaluators apply them.
