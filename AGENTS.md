<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->

## How to work

- **Problem first.** State the problem and the scope before changing code. If either is unclear, ask one focused question.
- **Push back** when a request contradicts itself, is unsound, creates debt, or skips a quality step without a reason.
- **Less code.** Name the behaviour a function adds before writing it. No pass-through wrappers or aliases.
- **Match what exists.** Follow the patterns already in the repo; never build a parallel one.
- **Solve today's problem.** No options or extension points nobody asked for. Generalise on the second concrete case.
- **Pure where it fits.** Logic is pure; IO and framework hooks stay at the edges. In the API, Nest appears only in `infrastructure/` and `composition.ts` wires everything.
- **Clean your touch zone, nothing more.**
- **Verify before claiming.** Check the docs or the code for every version-specific API; run the check before saying it passes.
- **External ground truth.** A claim about a system we don't own is proven by its docs or a real call, not by a fixture we wrote.
- **Bugs.** Reproduce and find the root cause before fixing.
- **No theatre.** No padding or invented caveats. An empty section says "None".
- **Know when to stop.** After 2 or 3 failed attempts at the same fix, stop and report.
- **Re-read the diff** before each commit and before opening a PR. Remove indirection, duplication and derivable state.

### One worktree per change

- Create a sibling worktree `../anvil-<branch>` on its own branch from a fresh base, never under `/tmp`. The main checkout stays on `main` and clean.
- Each worktree runs its own `bun install`; never symlink `node_modules`.
- The dev scripts (`bun run dev`, see the README) isolate ports, compose project and database per worktree, so several worktrees run side by side.

### Dev stack

- Never assume `localhost:4200` or `localhost:3000`; read the URLs from `bun run dev:status`.
- Start with `bun run dev --detach` and end with `bun run dev:stop`.
- Outside the scripts, run `docker compose -p <compose_project>` with the project name from `dev:status`.

### Angular

- Before writing or reviewing Angular code, read the official guide from the `angular-cli` MCP server (`.mcp.json`) with `get_best_practices`, and look up APIs with `search_documentation`. Both reflect the installed Angular version. Where the guide and this file disagree, this file wins for repo structure and the guide wins for Angular APIs.
- The server runs `--read-only`, so it never builds or serves.

## Schematics

A schematic encodes a pattern that already works in this codebase and repeats. It is never written ahead of the code it generates.

- When a schematic in the table below fits, run it.
- Never fall back to an Nx, Angular or Nest generator (`nx g`, `ng g`, `nest g`). This overrides the "Scaffolding & Generators" advice in the Nx block above for Angular and Nest artifacts (libs, components, services, directives, controllers, modules, providers).
- When no schematic fits, write the code by hand and log a `miss` in `schematics/IMPACT.md`. The row names the shape and the files that repeat it.
- Third strike: when a shape gets its third `miss`, promote it to a schematic. Extract the schematic from the real copies, not from an idea of the pattern (`pbuilder` skill, `.claude/skills/pbuilder/create.md`). A first or second occurrence stays hand-written, because the pattern is still being discovered.

### Environment gotcha

The fish shell exports universal vars `BUILDER_MANIFEST` and `BUILDER_SDK_ROOT` that point at another project. Never change them. In this repo run every builder command as:

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:<schematic> --<input>=<value>
```

or pass `--manifest "$PWD"` and `--sdk-root "$PWD/node_modules/@pbuilder/sdk"` before the `<collection>:<schematic>` argument. Pick the schematic with `builder info default` and `builder info default:<schematic>`.

### Which schematic

Inputs, examples and the docs-first workflow are in the `schematics` skill (`.claude/skills/schematics/SKILL.md`); load it before running one.

All schematics run on `@pbuilder/sdk` 0.38.0; the SDK 0.3.1 versions are at the local tag `schematics-sdk-0.3.1`.

| Situation                                                                                                                  | Schematic                 |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| New API bounded context: its docs first (classification, context map, subdomains)                                          | `hex-context-docs`        |
| New API bounded context lib, once its docs exist (alias, tags, lint registration)                                          | `hex-bounded-context`     |
| Code skeleton of one subdomain slice (domain errors, module) once its docs exist                                           | `hex-slice`               |
| New driven port and its in-memory or cross-context adapter                                                                 | `hex-driven-port`         |
| Postgres adapter, table file and contract spec for a Memory driven port                                                    | `hex-postgres-adapter`    |
| New use case from its `design/domain-model.md` row and `rules/*.feature`                                                   | `hex-use-case`            |
| New Nest controller operation for a use case                                                                               | `hex-route`               |
| Generate a whole subdomain, or every subdomain of a context, from the domain model                                         | `hex-subdomain`           |
| New web bounded context: its four libs (feature, ui, data-access, domain) and aliases                                      | `web-context`             |
| Data-access API client of a web context, from its API context's domain model                                               | `ng-api-client`           |
| New Angular service with signal state (store, infrastructure)                                                              | `ng-service`              |
| New Angular component: presentational in a ui lib, container page in a feature lib                                         | `ng-component`            |
| New Angular attribute directive in a ui lib                                                                                | `ng-directive`            |
| New page route of a web context (routes file and lazy mount, or one loadComponent route)                                   | `ng-feature-route`        |
| Write `rules/README.md`, the generated table of a subdomain's rules, from its features                                     | `docs-rules-index`        |
| Check that a context's docs have the structure hex-context-docs writes (`builder validate`)                                | `docs-structure`          |
| Check that the rules in the features agree with their Sources, scenarios, owners and index (`builder validate`)            | `docs-consistency`        |
| Check that the narrative chapters cite only real rules, every rule is cited and no paragraph is stale (`builder validate`) | `docs-narrative`          |
| Write `docs/narrative.lock.json`, accepting the chapters against the current rules                                         | `docs-narrative-lock`     |
| Check that scenario results agree with the baseline (`builder validate`)                                                   | `docs-rules-ratchet`      |
| Write `docs/rules.baseline.json`, accepting the scenarios that pass                                                        | `docs-rules-accept`       |
| Check that the README Context map matches the lint boundaries (`builder validate`)                                         | `docs-context-map`        |
| Check that domain/ and application/ import no framework or adapter (`builder validate`)                                    | `arch-domain-purity`      |
| Check that every Driven ports row of the docs has its port and provider (`builder validate`)                               | `arch-driven-ports`       |
| Check that driven ports are injected by Symbol token, never by type (`builder validate`)                                   | `arch-port-tokens`        |
| Check that use cases are wired only in composition.ts (`builder validate`)                                                 | `arch-composition-wiring` |
| Check that web ui libs never depend on data-access or feature (`builder validate`)                                         | `arch-web-ui-deps`        |
| Readable report (Markdown and HTML) of which architecture rules pass                                                       | `architecture-report`     |

### Working rules

- Docs first: the backend generators read `docs/<ctx>/[<sub>/]design/domain-model.md` (level 2, how it is built) and the use case's `rules/<use-case>.feature` (level 1, the rules), and never write docs, except `hex-context-docs`.
- The rules live only in `rules/*.feature`: each `Rule: <ID> <title>` has a `@decided` or `@assumed` tag above it, then a `Source: <where it comes from>` line and the rule's sentence (error codes in backticks). A rule several use cases cover repeats word for word in each feature. `rules/README.md` is generated by `docs-rules-index`, never edited by hand; `docs-consistency` fails when it is stale.
- Existing files are edited through the SDK dialects: `@pbuilder/sdk/nestjs` for Nest modules, `@pbuilder/sdk/typescript` for other TypeScript and JavaScript (named ops, then `.modify` with `astLibrary`), `@pbuilder/sdk/json` for JSON; never with string or regex edits. The engine applies several edits to one path in a run in order. New files are rendered from templates in the schematic's own `files/` folder (`create` with `templateFile`, `scaffold` for a lib folder): the factory computes names and lists, the template only interpolates them or ranges over a list, with no `if`, arithmetic or pipes. A schematic that composes others runs them with `invoke`, so each child reads its own templates.
- Contexts depend on each other only through a barrel and a declared Context map relation (see the skill).
- External ground truth, in the docs phase: a driven port to a system we do not own cites that system's official docs in its row of the `Driven ports` table, written before the code. The fake copies those semantics, not our guess of them; `schematics/_shared/docs.fitness.test.ts` refuses an adapter that is neither `Memory` nor `@<context>` without a source link.
- The docs have two layers. The normative layer is the rules (`rules/*.feature`), the glossary and the README; the narrative (`docs/narrative/NN-<flow>.md`, listed in its README) explains how the system behaves, one end-to-end flow per chapter, and cites rules by ID. The narrative never decides: when a chapter contradicts a rule, the rule wins. A chapter names no port, adapter, table, class, file path, route or library; that is level 2 (`design/`), which cites rules by ID and is never cited back.
- A rule added, changed or removed includes a review of the chapter that covers its flow, in the same change. `docs-narrative` fails on a token shaped like a rule ID that is no rule, and on a rule no chapter cites.
- Every chapter is written or changed through the `humanizer` skill (`.claude/skills/humanizer/`) before the change is committed. CI cannot prove it ran; the reviewer reads the chapter.
- `docs/narrative.lock.json` holds the hash of each paragraph that cites a rule and of each rule it cites (title, sentence and scenario steps; not status tags or the `Source:` line). When `docs-narrative-stale` fires (`OR-15 changed; review chapter 02`), reread the chapter against the rule and update it, or confirm it still holds, then run `docs-narrative-lock`. The lock change in the PR is the record that the chapter was read. The hash detects a change, not a contradiction: when a reviewer and the chapter disagree, the rule wins.
- A rule answers two independent questions. Decision (do we want it): the `@decided` or `@assumed` tag, set by a person. Implementation (does the code do it): derived from its scenarios, never a tag; there is no `@implemented`. A scenario is implemented once it passed and was accepted into `docs/rules.baseline.json`; a rule is implemented when it has at least one non-`@draft` scenario and all of them are in the baseline (every Examples row green). A rule with no scenario, or only drafts, is never implemented.
- Scenarios run in the non-gating target `rules` of each API lib (`bun run rules` runs all six); a red or undefined-step scenario does not fail it, and vitest writes the results to the git-ignored `reports/rules/api-<ctx>.json`. The lib's `test` target runs only the specs and stays strict. The 90% coverage thresholds apply to the specs and the scenarios together: both runs write blob reports under `reports/coverage/api-<ctx>/`, and the lib's `coverage` target (depends on `test` and `rules`; `bun run coverage` runs all six) merges them with `vitest --mergeReports` and enforces the thresholds, so a red scenario fails nothing except through that number. `docs-rules-ratchet` compares the results with the baseline: red and not in it is pending (no finding), red and in it is `docs-rules-regression`, green and not in it is `docs-rules-unaccepted`, no result is `docs-rules-results-missing`. After `bun run rules`, accept with `docs-rules-accept`, which refuses while a regression or a missing result exists; nobody edits the baseline by hand. A scenario's key is feature path, rule ID, name and a hash of its steps and Examples rows, so editing one makes it pending again. CI runs `bun run coverage` (which runs `rules` first) right before `builder validate`, in the same job; validate runs even when coverage failed, and the job fails through either.
- Every `@decided` rule has at least one scenario (`docs-rule-unbacked`); a scenario whose steps do not exist yet is pending, not a reason to leave the rule bare. `@assumed` rules are exempt.
- Before generating from the docs, run `builder validate` (with the `env -u` prefix): the `docs-*` evaluators check that the docs follow the standard.
- After generating or writing API or web code, run `builder validate` (with the `env -u` prefix): the `arch-*` evaluators check the architecture rules and exit 6 on a finding.
- Tests are written first, with an observed RED: `bun run schematics:test`. A change to a backend generator also runs `bun run schematics:e2e`, which generates a whole context through the real engine in a throwaway worktree and runs lint and typecheck on it.
- Ledger: every use of a schematic, and every time one was skipped or did not fit, gets a row in `schematics/IMPACT.md` in the same session.
- Adding or changing a schematic updates this table, the skill and `schematics/IMPACT.md` in the same commit; `schematics/_shared/catalog.test.ts` enforces the first two.

<!-- pbuilder:skill:begin -->

## Project Builder

This project generates code with [Project Builder](https://github.com/Project-Builder-Schematics/project-builder-cli):
`project-builder.json` registers collections, and each collection registers
schematics — repeatable code generators for this codebase's patterns.

Start at the router — `.claude/skills/pbuilder/SKILL.md` — before running or
writing anything: it routes to the three guides covering how to run a
schematic, how to choose one, and when to create one, and it carries hazards
(no dry-run; run `execute` standalone) that apply before any command below.

Once routed, prefer an existing schematic over hand-writing code
(`builder execute <collection>:<schematic> --<input>=<value>`); if none fits
and the code follows a repeatable pattern, create one
(`builder new schematic <name>`) instead of writing the pattern again.

These four files are written by `builder init` and refreshed by
`builder init --force`; they are not a place for hand edits.
<!-- pbuilder:skill:end -->
