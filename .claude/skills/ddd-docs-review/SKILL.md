---
name: ddd-docs-review
description: Review a change to the design docs under docs/<ctx>/ (README, glossary, design/domain-model.md, design/flows.md, rules/ features) before the generators run - mechanical checks first, then the strategic pass, the product-owner pass and the peer pass. Load when asked to review or audit design docs, or before running hex-subdomain on docs nobody reviewed. Not for code (the arch-* evaluators and a normal code review cover it).
---

# ddd-docs-review: do the docs say what the business wants, and may the code do what they say

The evaluators check the shape; this review decides the substance. You find problems; you do not fix them. Every finding cites file:line.

## Mechanical first

Run these and report what they print, as facts:

- `env -u BUILDER_MANIFEST -u BUILDER_SDK_ROOT builder validate`: the `docs-structure`, `docs-consistency` (a `@decided` rule with no scenario is `docs-rule-unbacked`), `docs-narrative`, `docs-rules-ratchet` (after `bun run rules`) and `docs-context-map` findings.
- `bun test schematics/_shared/docs.fitness.test.ts`.
- When the change touches a rule or a flow: its chapter in `docs/narrative/` was reviewed in the same change, states nothing the rule contradicts, names no port, table, path or route, and went through the `humanizer` skill, and its lock change (`docs/narrative.lock.json`) is in the same change.

If dependencies are missing, say "not run"; never install silently. A `docs-*` finding is **blocking**. Names, headings, columns, Source dates and lint edges are the evaluators' job, not the reviewer's.

## Strategic pass, first

A wrong boundary invalidates everything after it. When the pass ends with a blocking finding, request changes without doing the other passes.

1. **Classification evidence**. "Core" names a rule of ours that differentiates the product, not a claim. "Generic" means a vendor could own it without the product changing. Class and criticality are independent axes. An unconfirmed classification is marked assumed.
2. **Boundary earned**. The context has its own words, rules and data. A pass-through that only forwards to another context is not a context.
3. **Context map**. Each row's relationship matches what the docs describe:
   - translating the other model is `acl`;
   - taking it as it is is `conformist`;
   - asking for what we need is `customer-supplier`.

   Reading another context's data directly, or re-implementing its rule, is a hidden dependency. Every dependency the docs mention elsewhere (a port `@<ctx>`, a flow participant) has a row.

4. **Ownership**. A policy another context already owns is consumed through its barrel, not derived again.
5. **No speculative structure**. Subdomains nest only when there is more than one. There are no words, columns, events or values for flows that do not exist yet.
6. **Language across contexts**. Each term has one meaning across the contexts the change touches. A domain term does not collide with a transport term.

## Pass 1: is this what we want? (product owner)

Read every feature as prose. A step that names a repository, port, adapter or log is a **should fix**. Then check each rule's tag and `Source:` line:

- `@decided`: confirm it is the business's decision.
- Every scenario ends with an owner (`@api` or `@web`, from its Feature, Rule or Scenario), and the app named is the one that runs it.
- A rule's scenarios were not hand-marked as implemented: the baseline diff (`docs/rules.baseline.json`) shows which scenarios became implemented, and `docs-rules-accept` wrote it.
- `@assumed`: did anybody look? Decide the rule, or keep it `@assumed` and its scenarios `@draft`.

A rule longer than one sentence is a **should fix**: the detail moves to the scenarios under its `Rule:`. Every boundary rule (counts, time) has a scenario at the boundary, and every precedence rule has one with both reasons holding.

## Pass 2: may the code do this? (peer)

- **Aggregates**: apply the "Aggregate size" lines of `.claude/skills/ddd-design/references/tactical-checklist.md`. An aggregate with no invariant is a table with a class name. A use case that writes two aggregates and states no consistency stance is **blocking**.
- **Domain events**: every row is published under a numbered rule, its payload carries ids and facts rather than entities, and `Consumers` names only contexts that subscribe today. An event that no rule publishes is **blocking**.
- **Driven ports**: `Contract` is a promise a test can run against the fake and the real adapter, not a description. A port to a system we do not own cites that system's docs. Every vendor failure maps to an outcome or error code.
- **Driving adapters**: every status the use case can produce is listed. `Caller` names where the identity comes from, and no body carries `userId`, `accountId` or `actorId`.
- **Flows**: every participant the request touches is in the diagram, including work after the response. For each arrow after the response, ask what happens when it fails.

One person may hold both roles; keep the passes separate anyway.

## Report

Group the findings by Mechanical, Strategic, Pass 1 and Pass 2. Give each one a severity (**blocking**, **should fix** or **note**) and its file:line. For the strategic pass, include this table:

```
Relation | Relationship the docs claim | Relationship expected | OK?
```

End with a one-line verdict: ready for `hex-subdomain`, or not ready, and why.
