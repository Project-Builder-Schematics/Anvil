---
name: ddd-design
description: Design a new API bounded context or subdomain docs-first, with the person - a discovery loop over the problem, the boundaries and the model, before README, glossary, design/domain-model.md, design/flows.md and rules/ features are written and before any code. Load when asked to add, model or "start" a context or subdomain, or to fill a domain-model.md that hex-context-docs wrote. A change to an existing subdomain's rules follows the same Stage 3, on the rows it touches.
---

# ddd-design: a context, docs first

Output is documentation only, under `docs/<ctx>/`. No code under `libs/` or `apps/`: once the docs are agreed and `builder validate` reports no `docs-*` finding, hand over to the `schematics` skill (backend workflow, step 3).

## The discovery loop

Three stages, in order. Each runs the same loop until the person confirms it:

1. **Ask** a few questions in business words: who uses it, what hurts, what must always be true, what changes together, what is out. Ask only questions whose prerequisites are settled, each with a recommended answer the person can accept or correct.
2. **Play back** "here is what I understood", with **confirmed**, **open questions** and **assumptions** in separate lists. An assumption stays open until the person confirms it.
3. **Wait**, then run the next round.

What the code, the other contexts' docs or a vendor's official docs can answer, you look up and cite (file:line or URL). Never ask the person for it. Business decisions are the person's. Say at the start that they can stop whenever they are satisfied: stopping confirms the current playback, and what is still open becomes `assumed` where the grammar allows it, never a guess written as a fact. Name each concept in plain words first and give the DDD term as its translation.

When the boundaries are hard to follow in chat (more than about three parties, or the person seems unsure), draw them as a Mermaid diagram in chat, with what is in, what is out, the neighbours and the relations. Draw unconfirmed parts dashed and update the diagram every round. The diagram is a view; the docs are the record.

## Stage 1: the problem

Ask who needs this, what hurts, what happens if it is not built, how critical a mistake is (money, access, data loss) and how volatile the rules are (the rules, not the data).

Then present the classification with its evidence and confirm it. It has three axes:

- **Subdomain class**: `core` differentiates the product; `supporting` is needed, does not differentiate, and cannot be bought; `generic` could be bought from a vendor without the product changing.
- **Criticality**: low, medium or high.
- **Volatility**: low, medium or high.

These are the inputs of `hex-context-docs`. A classification the person never confirmed is `--classification_status=assumed`, and the stricter level applies until someone confirms it.

## Stage 2: the boundaries

Ask, before writing:

1. **In and out**: what this covers and what it does not, and why.
2. **Home**: does it belong to an existing context (one whose words it shares) or is it a new one? Reuse a context when the language is shared.
3. **Parts**: the candidate subdomains. Declare every known one now: docs nest one folder per subdomain only when there is more than one.
4. **Neighbours**: which contexts this one depends on, and how. There are three relationships, all from the consumer's side:
   - `customer-supplier`: they serve what we ask for.
   - `conformist`: we take their model as it is.
   - `acl`: we translate their model into ours.

   Each becomes a row in the README Context map and an edge in `eslint.config.mjs`, and `hex-context-docs --context_map` writes both. A context that consumes this one is recorded in its own README, not here.

5. **Words**: which terms are ambiguous. Each term gets one meaning, which the code uses verbatim. Re-read the glossaries of the neighbours and keep the words they already use for the same thing. Two meanings for one word is a boundary, not a footnote.

Only after the person confirms, write the skeleton with `hex-context-docs` (inputs and an example are in the `schematics` skill). Then fill the README (purpose, the Responsibility cell of each subdomain) and the glossary.

## Stage 3: the model

First ask: **a full model now, or plain procedures over the data for now?** (In DDD terms: a tactical model versus a Transaction Script.)

- Recommend procedures when the context is supporting or generic, or when the rules are still unclear.
- Recommend the full model when it is core or of high criticality. That recommendation wins when both hold.

Deferring the model skips only the inside of the hexagon. The rules, use cases, ports, routes and features are still written. Say under _Aggregates_ why the model is deferred, and what would trigger it: a rule spanning rows, or a move to core or high.

Propose the model, and ask the person to correct it, before any table is written:

- the **things that exist** and what identifies each one (entities); a reference to another context is an id;
- the **values** that only describe (value objects);
- the **rules that must always hold** (invariants), with their boundaries spelled out, and which one wins when several hold at once;
- what **must change together and stay consistent** (aggregates). Size them with the heuristics in [references/tactical-checklist.md](references/tactical-checklist.md);
- **what other parts must hear about** (domain events). This is only a fact that this slice publishes today; no event is written for a consumer nobody has asked for.

The docs have two levels. Level 1 says how the system behaves: `README.md`, `glossary.md` and `rules/*.feature` at the subdomain root. Level 2 says how it is built and lives in `design/`: `domain-model.md` (the tactical model), `flows.md` and, when the context persists data, `schema.dbml`. Level 2 cites level 1 by rule ID, never the reverse.

Only after the person confirms, fill `design/domain-model.md`. The generators (`hex-subdomain`) read its _Use cases_, _Driven ports_ and _Driving adapters_ tables, and the `docs-*` and `arch-*` evaluators check every table, so keep the headings and columns exactly as `hex-context-docs` wrote them.

- **Aggregates**: the invariant each one protects and the use cases that change it.
- **Entities** and **Value objects**: attributes, validation (each validation cites a rule ID), lifecycle. Every name is a glossary term first.
- **Use cases**: command, result, driven ports in the order `make<UseCase>` takes them, and a link to the feature (`../rules/<use-case>.feature`). A use case that writes in more than one place states its consistency stance in a rule: what is saved first, and what a failure leaves behind.
- **Domain events**: one row per event the slice publishes. `Published when` names the rule, `Payload` lists the fields, and `Consumers` names the contexts that subscribe, or `none yet`. A subdomain that publishes nothing writes "None." under the table.
- **Driven ports**: what each port answers. `Adapter today` starts with `Memory` or `` `@<context>` ``. A port to a system we do not own cites that system's official docs in its row, and the fake copies those semantics. `Contract` is a promise a test can run against the fake and against the real adapter ("never throws; a failure is returned"), not a description.
- **Driving adapters**: `METHOD /<resource>[/path]`, the use case, every status it can answer (the first 2xx is the success), and `Caller` (who may call, and where the identity comes from). Request bodies never carry `userId`, `accountId` or `actorId`.
- **design/flows.md**: one Mermaid `sequenceDiagram` per use case that crosses more than one component. It runs from the caller, through the use case and its ports, to whatever happens after the response, including the publish of an event.

Then read [references/tactical-checklist.md](references/tactical-checklist.md) against the doc, line by line. A miss is a hole to fill in the doc, never in code.

Write one `.feature` per use case in `rules/`, beside `design/` (level 1). The rules live only there, one `Rule:` block each, and `docs-rules-index` writes the at-a-glance `rules/README.md` from them:

```gherkin
@api
Feature: Pay order

  @decided
  Rule: OR-15 Ordering publishes OrderPaid
    Source: decided — user, 2026-10-09 (F2b)
    Ordering publishes `OrderPaid` after the order is saved as `Paid`.
```

- Tag the `Feature:` with the app that runs it, `@api` or `@web` (the folders under `apps/`). When only part of it belongs to one app, put the narrower tag on a `Rule:` or a `Scenario:`; tags merge downwards, and every scenario ends with at least one owner (`docs-scenario-owner`).
- The title is `<ID> <short statement>`. `ID` is the context's two-letter prefix and a number (`OR-15`), unique in the repo; every citation, in prose, diagrams, `Answers` cells (`422 OR-2, OR-7`) and code comments, uses it.
- The sentence under `Source:` states what is true, with boundaries spelled out (`<` vs `<=`) and a precedence rule for rules that can hold at once. Error codes are CAPS tokens in backticks.
- The tag is `@decided` or `@assumed`, and the `Source:` line is earned, never guessed:
  - `decided — <who>, <date>`: the person decided it in this loop.
  - `decided`: a choice with no recorded owner.
  - `assumed`: nobody has decided it yet. Scenarios under an `@assumed` rule are tagged `@draft`.
  - Changing the title or sentence of a recorded rule appends `amended <date>` to its `Source:` line. `docs-consistency` compares them with the feature's git history.
- A rule several use cases cover repeats in each of their features with the same tag, title and description. A rule with no use case of its own goes in the feature of the use case that enforces it. Every `@decided` rule has at least one scenario (`docs-rule-unbacked`); write it from the rule's sentence even when its steps do not exist yet, since it stays pending until they pass. An `@assumed` rule needs none.

Scenarios:

- Use the glossary's words and concrete values.
- Cover the boundary of every count or time rule, and every precedence rule.
- Say what an observer of the business sees, never the machinery: no port, repository, adapter or log.

Whether a rule is implemented is never written in the feature. `@decided` and `@assumed` record the decision; implementation is derived from the scenarios that pass and are accepted into `docs/rules.baseline.json` (`bun run rules`, then `docs-rules-accept`). Write a scenario for every `@decided` rule; a scenario whose steps are not implemented yet is simply pending.

## The narrative

When a context gains or changes a flow, write or update the chapter that covers it in `docs/narrative/NN-<flow>.md` (level 1) and list it in `docs/narrative/README.md`. A chapter tells how the system behaves from the customer's side, cites the rules it relies on by ID (`OR-15`) and names no port, adapter, table, class, path, route or library. It explains and never decides: if a chapter and a rule disagree, change the chapter. Every rule is cited by at least one chapter (`docs-narrative-uncited-rule`).

Run the `humanizer` skill on every chapter you write or change before you present it, and say you did. Then accept the chapter with `docs-narrative-lock`, which records the hash of each paragraph and of the rules it cites; when `docs-narrative-stale` names a paragraph, reread it against the rule first and run the lock only if it still holds.

## Check, then stop

Run `docs-rules-index` for the context, then `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate`, and fix every `docs-*` finding in the doc. Then present the model and the two or three design decisions that belong to the person (a port or a call, a field in a result, a tolerance or a rule), and wait. The `ddd-docs-review` skill is the review before the generators run.

## Never

- Decide the classification, the scope or who owns a word silently.
- Treat as fact anything the person has not confirmed, or ask the person what the code or a vendor's docs can answer.
- Write a doc before its stage's playback is confirmed.
- Write `decided` for a rule nobody decided.
- Write a row, an event, a column or a value for a flow that does not exist yet: the docs record what exists.
- Write code: that is the `schematics` skill, after the docs are agreed.
