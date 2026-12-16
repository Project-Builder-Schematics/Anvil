# Tactical checklist: what `design/domain-model.md` must not leave to the implementer

A finished model lets someone who never took part in the discovery implement it without deciding anything. Read the doc against each line below. A miss is a hole to fill in the doc, never in code.

## Model

- Every entity lists its attributes, or says it is opaque (passed through untouched).
- Every name in the model is a term in the glossary, entities included.
- Every validation has a rule (with its ID) and an error code.
- An invariant claimed in the *Aggregates* table is enforced by that aggregate (its factory or one of its methods). An invariant enforced by the use case is written in the use case's rule instead.
- A lifecycle (states, time) is a set of pure functions on the aggregate. Time is an input: every operation that writes a timestamp takes `now` as a parameter, and the domain never reads the clock itself.
- When several rules can hold at once and the result carries one reason, a rule states the precedence.
- Boundaries are explicit: `<` or `<=`, "more than" or "at least".

## Aggregate size

- **Small**: the root, plus only what one invariant needs in order to be checked in the same transaction. An attribute that no invariant of the aggregate reads belongs to another aggregate, or is a reference by id.
- **One per transaction**: a use case changes one aggregate. A use case that writes two aggregates, or an aggregate and another context, states its consistency stance in a rule: what is saved first, what a failure leaves behind, and what a retry sees.
- **By id**: other aggregates and other contexts are referenced by id, never embedded.
- **Across aggregates**: a rule that spans two aggregates is eventually consistent. Say how in the rule: a domain event and a reaction, or a process manager in one use case.
- **Too big** when changing one child loads all of them, when two unrelated use cases contend on the same root, or when most invariants read a small part of the aggregate.
- **Too small** when one rule is checked in a use case across two aggregates that always change together. Merge them.

## Domain events

- Every event in the *Domain events* table is published by a use case of this slice, under a numbered rule. `Published when` names that rule.
- `Payload` carries ids and the facts a consumer needs, never an entity of this context.
- The rule says when the event is published relative to the save (after it), and what is lost if the publish fails.
- `Consumers` lists only contexts that subscribe today. Otherwise it reads `none yet`.
- No event is written for a consumer nobody has asked for. A subdomain that publishes nothing writes "None." under the table.

## Use cases and ports

- Every use case says what happens after its result (a domain event, or a synchronous port call) and why.
- Every driven-port row spells out the translation: which vendor failure becomes which outcome or error code. The domain never sees vendor codes.
- A port to a system we do not own cites that system's official docs in its row.
- `Contract` is a promise a test can run twice, against the fake and the real adapter, not a description.

## Routes

- Every route lists every status it can answer, including the 500 of each domain error it can surface.
- `Caller` says where the identity comes from. No request body carries `userId`, `accountId` or `actorId`.
