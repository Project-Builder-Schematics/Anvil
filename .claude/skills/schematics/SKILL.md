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

- One `execute` per shell call, never chained. Add `--dry-run` before `default:<schematic>` to see the plan without writing.
- Afterwards run `bunx prettier --write` on the files it lists and read them before moving on.
- Inputs below are `required` or _optional_. `builder info default:<schematic>` shows the full labels.

## Which schematic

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

## Backend workflow: docs first

1. `hex-context-docs` writes `docs/<ctx>/` (README with classification, context map and subdomains, glossary, a `design/domain-model.md`, `design/flows.md` and an empty `rules/README.md` per subdomain; the rules go in `rules/*.feature`). It is the only schematic that writes docs.
2. The `ddd-design` skill runs the discovery with the person and fills `design/domain-model.md` (level 2: tables `Use cases`, `Domain events`, `Driven ports`, `Driving adapters`) and each use case's `rules/<use-case>.feature` (level 1) beside `design/`, whose `Rule:` blocks hold the rules (a `@decided` or `@assumed` tag above, a `Source:` line, then the sentence); `docs-rules-index` writes `rules/README.md` from them; the `ddd-docs-review` skill reviews them before step 3. A missing `.feature` is an error: write the contract by hand.
   - A driven port to a system we do not own (a payment gateway, say) cites that system's official docs in its `Driven ports` row, written with the table and before any code. The fake copies those documented semantics, not our guess of them. `schematics/_shared/docs.fitness.test.ts` refuses an adapter cell that is neither `Memory` nor `@<context>` when its row has no source link, and `Source` edits are checked there too: a rule edited after its Source was recorded must update its `Source:` line (`amended <date>`).
3. `hex-bounded-context` creates the lib from the README.
4. `hex-subdomain` generates slice, ports, use cases and routes from those tables, for one subdomain (`--slice`) or all of them. It is idempotent: after a doc change, run it again and only new rows appear. Use the leaves (`hex-slice`, `hex-driven-port`, `hex-use-case`, `hex-route`) to add a single piece.
5. Implement the generated step definitions and the use case bodies; the scenarios fail until you do.
6. Postgres adapter: for a `Memory` port whose data must outlive the process, run `hex-postgres-adapter` after `hex-subdomain`. Then fill the table's columns in its `sql/` file, write the SQL of each method stub, write the contract cases in `<Port>.spec.ts`, run `bun run dev:seed`, and run the spec with `DATABASE_URL` set (`bun run dev:status` prints the worktree database).

## Frontend workflow

1. `web-context` creates the four libs of a context. Run it once the API context exists, so the client has docs to read.
2. `ng-api-client` writes the data-access client from the API's `Use cases` and `Driving adapters` rows; narrow its `unknown` fields to the domain lib's types by hand.
3. `ng-service` adds a store with signal state in data-access; its methods are written by hand.
4. `ng-component` adds presentational components in ui and container pages in feature; `ng-directive` adds attribute directives in ui.
5. `ng-feature-route` routes the pages: the first run creates the context's routes file and mounts it lazily, later runs append a route.

`ui` never imports `data-access` or `feature`; a feature page wires the store and the ui components. Run `prettier --write` on what the `ng-*` schematics write.

## Context map

A context depends on another only through its public barrel `@anvil/api-<ctx>`, and only along a relation declared in two places the schematics keep in step: the `## Context map` table of `docs/<ctx>/README.md` and `contextRelations` in `eslint.config.mjs`. Undeclared relations and deep imports are rejected by lint.

- Declare it in the docs first: a row `| <provider> | customer-supplier / conformist / acl |`.
- `hex-driven-port` builds a provider adapter from an `@<ctx>` cell, refuses a provider that is not in the table and adds the lint edge. Never hand-edit `contextRelations`.
- A new context declares its relations in `hex-context-docs --context_map=<ctx>:<relationship>,…`, each context once; `hex-bounded-context` turns the README's map into lint edges.
- `schematics/_shared/context-map.fitness.test.ts` fails when the docs tables and the lint edges disagree, or a row uses an unknown relationship.

## Schematics

### `hex-context-docs`

`context`, `purpose`, `subdomain_class` (core|supporting|generic), `criticality` (low|medium|high), `volatility` (low|medium|high); _classification_status_ (confirmed|assumed), _context_map_ (`<ctx>:<relationship>,…`; providers must be registered contexts), _subdomains_ (comma-separated; empty or one means inline). The README derives the architecture level (strict when core, high criticality or assumed). Existing files are never rewritten: a re-run only creates what is missing, and a new subdomain's row in the README is added by hand.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-context-docs --context=billing --purpose="Bills customers." --subdomain_class=supporting --criticality=high --volatility=low --subdomains=invoicing,payouts --context_map=ledger:conformist
```

### `hex-bounded-context`

`context`. Refuses without `docs/<ctx>/README.md`. Creates `libs/api/<ctx>` (project, tsconfigs, eslint, the vitest config for the specs, `vitest.rules.config.mts` for the scenarios (quickpickle) and the `rules` and `coverage` targets, `COD100.md`, barrel, Nest module, steps index; the ring folders for a single-subdomain context), the `@anvil/api-<ctx>` alias, the context in the lint list and one lint edge per README Context map row. Fails if the lib exists.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-bounded-context --context=billing
```

### `hex-slice`

`context`, `slice`. Needs the subdomain's docs. Writes `domain/errors.ts`: the codes the rules of `rules/*.feature` name, in the order of the features by path, and the `<Slice>Error` class that carries one. A context with several subdomains also gets the slice's Nest module and ring folders, imported and exported by the context module. A re-run on an existing slice writes nothing.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-slice --context=billing --slice=invoicing
```

### `hex-driven-port`

`context`, `slice`, `name` (PascalCase). The port's `Driven ports` row decides the adapter: `Memory` gives `Memory<Name>`, `@<provider>` gives `<Provider><Name>` through the provider's barrel (the provider must be in the Context map; the lint edge and the provider module are added). Binds the token in the slice `composition.ts`. A re-run keeps existing files and refuses a real conflict: an adapter that implements another port, or a token another adapter already provides.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-driven-port --context=billing --slice=invoicing --name=InvoiceRepository
```

### `hex-postgres-adapter`

`context`, `slice`, `port` (PascalCase, a `Memory` port with its `domain/driven-ports` file and composition binding), `table` (snake_case). Needs `pg` in the root `package.json` (ADR 0008). Writes `libs/api/<context>/sql/NNNN-<table>.sql` (next version; the table with its `seq` key only), `infrastructure/Postgres<Port>.ts` (a `pg` `Pool` class with one not-implemented stub per port method, typed from the port file), `infrastructure/<Port>.spec.ts` (the contract over Memory and, with `DATABASE_URL`, Postgres; red with the row's Contract cell until the cases are written) and the `DATABASE_URL` switch of the token in `composition.ts`. A re-run keeps existing files and refuses a token bound to anything but `Memory<Port>` or the switch.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-postgres-adapter --context=reviews --slice=reviews --port=ReviewRepository --table=reviews
```

### `hex-use-case`

`context`, `slice`, `name` (PascalCase). Reads the `Use cases` row (its driven ports must exist) and the `.feature` its `Feature` cell links (`../rules/<use-case>.feature`, resolved from the model's folder; no link means `rules/<use-case>.feature`). Writes `application/<Name>.ts` (command and result types, token, a `make<Name>` factory that rejects "not implemented") and `steps/<Name>.steps.ts`, whose steps throw `step not implemented: <phrase>` so the scenarios fail until you implement them; a Scenario Outline step is bound from its Examples values, never its `<placeholder>`. Registers the provider and export in the slice composition and re-exports the token and types from the barrel. A re-run writes nothing.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-use-case --context=billing --slice=invoicing --name=IssueInvoice
```

### `hex-route`

`context`, `slice`, `resource`, `method` (GET|POST|PATCH|PUT|DELETE); _path_ (needed only when the resource has several rows for the method). The `Driving adapters` row gives the use case, which must already be in the barrel, and the success status (its first 2xx). Writes or extends `<resource>.controller.ts` with Zod schema-first input (`@Body`, `@Query`, `@Param`) and the use case injected by token. A slice whose rules name error codes gets `<Slice>ErrorFilter`, mapping each code to the status of the Answers cells that cite its rule, refreshed on every re-run. Registers the controller in the slice composition and the context module in `AppModule`. Run `prettier --write` on the result.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-route --context=billing --slice=invoicing --resource=invoices --method=POST
```

### `hex-subdomain`

`context`; _slice_ (omit for every subdomain of the README). Runs `hex-slice`, then `hex-driven-port`, `hex-use-case` and `hex-route` for every row of the domain model, in that order; stops at the first row it cannot generate, naming it.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:hex-subdomain --context=billing
```

### `web-context`

`context`. Creates `libs/web/<context>/{feature,ui,data-access,domain}` (project, tsconfigs, eslint, an empty barrel; `domain` is plain TypeScript with vitest, the others Angular with the context as selector prefix), registers the four `@anvil/web-<context>-<layer>` aliases and adds the context to the lint list unless an API context already did. Refuses a context that already has web libs.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:web-context --context=billing
```

### `ng-api-client`

`context` (web context), `slice` (API subdomain); _api_context_ (defaults to `context`), _use_cases_ (comma-separated PascalCase; empty means every routed use case). Writes `data-access/src/lib/<context>-api/<context>-api.ts` and its spec: a `@Service()` with one `HttpClient` method per routed use case (an `httpResource` for a GET), request and response types whose fields stay `unknown` until narrowed, path parameters encoded. Adds `error-code.ts` (`errorCodeOf`) when missing, and exports both from the barrel. Refuses missing docs, a missing data-access lib and a named use case with no route; a re-run leaves an existing client alone.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:ng-api-client --context=billing --slice=invoicing
```

### `ng-service`

`lib` (an Angular lib, not domain), `name` (dash-case, no class suffix); _fields_ (`name:type,…`, types string|number|boolean, optionally `[]`; each becomes a private signal exposed readonly, starting at `''`, `0`, `false` or `[]`), _folder_. Writes the service and its spec and the barrel export; adds the lib's unit-test target when missing.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:ng-service --lib=libs/web/billing/data-access --name=invoice-store --fields=count:number,ids:string[]
```

### `ng-component`

`lib`, `name`; _inputs_ (`name:type` required, `name:type=default` optional; string|number|boolean|PascalCase, each also `T[]`; a PascalCase type needs `type_import`), _outputs_ (`name` or `name:type`), _type_import_, _folder_. Writes `.ts`, `.html`, `.css`, `.spec.ts` and the barrel export, selector from the lib's prefix. A feature lib gets a container with no inputs or outputs.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:ng-component --lib=libs/web/ordering/ui --name=order-badge --inputs="status:OrderStatus,disabled:boolean=false" --type_import=@anvil/web-ordering-domain
```

### `ng-directive`

`lib` (a ui lib), `name`; _folder_. Selector `[<prefix><Name>]`, class `<Prefix><Name>`, a spec that applies it to a host element, and the barrel export.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:ng-directive --lib=libs/web/ordering/ui --name=highlight
```

### `ng-feature-route`

`context`, `component` (PascalCase, in `feature/src/lib/<dash>/<dash>.ts`), `path`; _registration_ (`children`, the default, or `component`), _mount_ (needed the first time a context's routes are mounted). `children` creates `<context>.routes.ts`, its `pages` spec and the barrel export and mounts it lazily in `app.routes.ts`; later runs append a route and a spec row. `component` registers one `loadComponent` route for a component the feature barrel exports. Refuses a taken path, a literal path after a param route that would swallow it, and a conflicting mount. A re-run writes nothing.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:ng-feature-route --context=ordering --component=OrderNew --path=new --mount=orders
```

## Architecture checks

After generating or hand-writing code, run `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate`: it runs the four `arch-*` evaluators, writes nothing, and exits 6 on any finding. Fix each finding by hand; `architecture-report` writes the same results as a page to read.

### `docs-structure`

Evaluator. Reports a context under `docs/` whose docs lack the structure `hex-context-docs` writes: a missing `README.md`, `glossary.md` or subdomain `design/domain-model.md` (with `fix`: `hex-context-docs` and the context's inputs, since a re-run only creates missing files), a missing section, or a table without one of its columns, on the heading or header row.

### `docs-rules-index`

`context`, optional `slice`. Needs the docs. Writes `rules/README.md` of the subdomain (every subdomain of the context without `--slice`): a table `| ID | Rule | Source | Features |`, one row per rule ID by number, with the title, `decided` or `assumed` from the tag, and a link to each feature that has the rule. The file is generated and overwritten; run it again after any `Rule:` changes.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:docs-rules-index --context=billing
```

### `docs-consistency`

Evaluator. Reports, with file and line, what `_shared/docs-consistency.ts` finds: a rule whose title or sentence changed after its `Source:` line was recorded (`docs-source-stale`, read from the feature's git history), an `@assumed` rule without its `@draft` scenario or a `@draft` scenario without an `@assumed` rule, a scenario that names no owner (`docs-scenario-owner`: the owners are the app folders under `apps/`; `@api` or `@web` on the Feature, Rule, Scenario or its Examples, merged downwards), an external driven port that cites no source, a `@decided` rule that no scenario of any feature backs (`docs-rule-unbacked`, on its `Rule:` line in the first feature by path; `@assumed` rules are not checked), a rule ID outside the scheme (`docs-rule-id`: one two-letter prefix per context, no prefix shared, exactly one of `@decided` and `@assumed`, a `Source:` line, and the same title, tags, Source line and sentence in every feature that repeats an ID), and a `rules/README.md` that is not what `docs-rules-index` writes (`docs-rules-index-stale`, with `fix`; every `rules/` folder that has features is checked, and only the generated table counts).

### `docs-narrative`

Evaluator. Reports a token shaped like a rule ID (two capitals, a dash, digits) in a `docs/narrative/*.md` file that is no rule in any feature (`docs-narrative-unknown-rule`, on the token's line), and a rule that no file of `docs/narrative/` cites (`docs-narrative-uncited-rule`, on its `Rule:` line in the first feature by path). A repo with no `docs/narrative/` folder has no findings. Each paragraph that cites a rule is also checked against `docs/narrative.lock.json` (`docs-narrative-stale`, with `fix`): `OR-15 changed; review chapter 02` on the paragraph's first line when a cited rule's title, sentence or scenario steps changed since the lock was written, `paragraph changed; review chapter 02 and accept it with docs-narrative-lock` when the paragraph itself changed, and one finding on the lock when it is missing. Status tags and the `Source:` line do not count.

### `docs-narrative-lock`

No inputs. Writes `docs/narrative.lock.json` from the current chapters and rules: per chapter, the hash of each paragraph that cites a rule and of each rule it cites. Accepting means the chapter was reread against its cited rules and still holds, after the `humanizer` skill ran on any paragraph you changed. The lock change in the PR shows the reviewer the chapter was read. The hash detects a change, not a contradiction; when a reviewer and the chapter disagree, the rule wins.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:docs-narrative-lock
```

### `docs-rules-ratchet`

Evaluator. Compares the scenario results (`reports/rules/*.json`, written by `bun run rules`) with `docs/rules.baseline.json`, each finding on the `Scenario:` line of its feature. A scenario is keyed by feature path, rule ID, name and a hash of its steps and Examples rows; an Outline is green only when every row is. `docs-rules-regression`: in the baseline and no longer green. `docs-rules-unaccepted` (with `fix` to `docs-rules-accept`): green and not in the baseline, `accept the baseline`. `docs-rules-results-missing`: no result for the scenario, or one finding when no results file exists at all. `docs-rules-baseline-invalid` (on the baseline): the file exists and is not a JSON array of strings; a missing file is an empty baseline. `docs-rules-results-invalid` (on the results file): it is not valid JSON. Red and not in the baseline is pending and gives no finding; `@draft` scenarios never count. A repo with no features has no findings.

### `docs-rules-accept`

No inputs. Run `bun run rules` first. Writes `docs/rules.baseline.json`: the key of every scenario that passes, sorted, dropping keys of scenarios that changed or are gone. Refuses (naming the scenarios or files) while the baseline or a results file is unreadable, an accepted scenario is red or a scenario has no result, so a regression is never accepted away. The baseline diff in the PR is the record of when a scenario became implemented.

```sh
bun run rules
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:docs-rules-accept
```

### `docs-context-map`

Evaluator. Reports a README Context map row with a relationship other than `customer-supplier`, `conformist` or `acl`, and a relation declared in the docs but not in `eslint.config.mjs` (or the reverse), read statically from the `contexts` and `contextRelations` literals.

### `arch-domain-purity`

Evaluator. Reports every import of `@nestjs/*`, `typeorm`, `pg`, `knex` or an `infrastructure/` path in a `domain/` or `application/` file of `libs/api`, with its line.

### `arch-driven-ports`

Evaluator. Reports a row of a `domain-model.md` Driven ports table whose port file in `domain/driven-ports/` is missing, or whose token is not provided in the slice `composition.ts`, on the row's line. Each finding carries `fix`: `hex-driven-port` with the row's context, slice and name. Slices without `composition.ts` are left to `hex-slice`.

### `arch-port-tokens`

Evaluator. Reports a `domain/driven-ports/*.ts` file that exports no `Symbol` token, a provider in `composition.ts` registered by class (`providers: [X]` or `provide: SomeClass`), and an `infrastructure/` constructor parameter typed with a port or use case and no `@Inject`.

### `arch-composition-wiring`

Evaluator. Reports a production file other than `composition.ts` that imports a `make<UseCase>` factory or Nest's `Module`. Steps and specs may build use cases with fakes.

### `arch-web-ui-deps`

Evaluator. Reports an import in `libs/web/*/ui` of a `data-access` or `feature` lib, through the `@anvil/web-*` alias or a relative path.

### `architecture-report`

Runs the four `arch-*` evaluators and writes `reports/architecture/architecture.md` and `architecture.html`: one row per rule with passed or failed, then each finding with its file, line and message. It overwrites the previous report and reads nothing from the network.

```sh
env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder execute default:architecture-report
```

## No schematic fits

Do not fall back to a generator. If the situation is a repeatable pattern, write the schematic with the pbuilder skill (`.claude/skills/pbuilder/create.md`); otherwise hand-write it and log a `miss` row.

## Duties

- Every use of a schematic, and every time one was skipped or did not fit, gets a row in `schematics/IMPACT.md` in the same session.
- A schematic writes every new file from a template in its own `files/` folder, never from an inline string: `{= .name =}` interpolation and `{= range .list =}` over lists the factory prepared, nothing else (`schematics/_shared/templates.fitness.test.ts`). A schematic that composes others runs them with `invoke`, so each reads its own `files/`.
- Adding or changing a schematic updates the routing table in `AGENTS.md`, this skill and `schematics/IMPACT.md` in the same commit. `schematics/_shared/catalog.test.ts` fails when the table or this skill drift from `project-builder.json`.
