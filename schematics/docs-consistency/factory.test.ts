import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-consistency', seed);

const MODEL = 'docs/billing/invoicing/design/domain-model.md';
const FEATURE = 'docs/billing/invoicing/rules/pay.feature';

const model = (
  rules: [number, string, string][],
  { prose = '', ports = [] as [string, string][] } = {},
): string =>
  [
    '# Domain model',
    '',
    '## Business rules',
    '',
    prose,
    '',
    '| # | Rule | Source |',
    '| --- | --- | --- |',
    ...rules.map(([n, text, source]) => `| BI-${n} | ${text} | ${source} |`),
    '',
    '## Driven ports',
    '',
    '| Port | Answers | Adapter today | Contract |',
    '| --- | --- | --- | --- |',
    ...ports.map(([port, adapter]) => `| \`${port}\` | x | ${adapter} | x |`),
    '',
  ].join('\n');

const feature = (...blocks: string[]) =>
  ['Feature: pay', '', ...blocks, ''].join('\n');

describe('docs-source-stale', () => {
  // The real payments model has git history, which the factory reads from the repo holding the schematic.
  const real = 'docs/payments/design/domain-model.md';
  const committed = readFileSync(real, 'utf8');
  const ruleOne = /^\| PA-1 +\| (.*?) +\|/m;

  it('passes a model with no earlier version', async () => {
    expect(await run({ [MODEL]: model([[1, 'One.', 'decided']]) })).toEqual([]);
  });

  it('passes a rule that never changed', async () => {
    expect(await run({ [real]: committed })).toEqual([]);
  });

  it('reports, on its row, a rule whose text changed while its Source did not', async () => {
    const edited = committed.replace(ruleOne, (row: string, text: string) =>
      row.replace(text, `${text} Also kept.`),
    );
    const line = edited.split('\n').findIndex((l) => ruleOne.test(l)) + 1;

    expect(await run({ [real]: edited })).toEqual([
      {
        rule: 'docs-source-stale',
        severity: 'error',
        path: real,
        range: { start: { line, column: 1 } },
        message: `${real}: PA-1 changed after its Source was recorded`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-draft-mismatch', () => {
  const assumed = model([
    [1, 'Decided.', 'decided'],
    [2, 'Assumed.', 'assumed'],
  ]);

  it('passes a draft scenario under an assumed rule and a plain one under a decided rule', async () => {
    const ok = feature(
      'Rule: BI-1 Decided.',
      '  Scenario: a',
      '  Rule: BI-2 Assumed.',
      '  @draft',
      '  Scenario: b',
    );

    expect(await run({ [MODEL]: assumed, [FEATURE]: ok })).toEqual([]);
  });

  it('reports, on the scenario, a plain scenario under an assumed rule', async () => {
    const bad = feature('Rule: BI-2 Assumed.', '  Scenario: b');

    expect(await run({ [MODEL]: assumed, [FEATURE]: bad })).toEqual([
      {
        rule: 'docs-draft-mismatch',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 4, column: 1 } },
        message: `${FEATURE}: scenario "b" is not @draft but BI-2 is assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });

  it('reports, on the scenario, a draft scenario under a decided rule', async () => {
    const bad = feature('Rule: BI-1 Decided.', '  @draft', '  Scenario: a');

    expect(await run({ [MODEL]: assumed, [FEATURE]: bad })).toEqual([
      {
        rule: 'docs-draft-mismatch',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 5, column: 1 } },
        message: `${FEATURE}: scenario "a" is @draft but BI-1 is not assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-confirmation-mismatch', () => {
  const rules: [number, string, string][] = [
    [1, 'One.', 'decided'],
    [2, 'Two.', 'assumed'],
  ];

  it('passes a sentence that agrees with the Source column', async () => {
    const prose =
      'BI-1 was approved by the user; BI-2 waits for the user to confirm it.';

    expect(await run({ [MODEL]: model(rules, { prose }) })).toEqual([]);
  });

  it('reports, on the sentence, a rule said to be approved that is assumed', async () => {
    const prose = 'BI-1 and BI-2 were approved by the user.';

    expect(await run({ [MODEL]: model(rules, { prose }) })).toEqual([
      {
        rule: 'docs-confirmation-mismatch',
        severity: 'error',
        path: MODEL,
        range: { start: { line: 5, column: 1 } },
        message: `${MODEL}: "BI-1 and BI-2 were approved by the user" says BI-2 are confirmed but they are assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-port-unsourced', () => {
  it('passes Memory, a context barrel and a documented external adapter', async () => {
    const ports: [string, string][] = [
      ['A', 'Memory: a map.'],
      ['B', '@payments: CHARGE_PAYMENT.'],
      ['C', 'Stripe, per [docs](https://docs.stripe.com/api).'],
    ];

    expect(await run({ [MODEL]: model([], { ports }) })).toEqual([]);
  });

  it('reports, on its row, an external adapter that cites no source', async () => {
    const ports: [string, string][] = [['Gateway', 'Stripe over HTTP.']];

    expect(await run({ [MODEL]: model([], { ports }) })).toEqual([
      {
        rule: 'docs-port-unsourced',
        severity: 'error',
        path: MODEL,
        range: { start: { line: 14, column: 1 } },
        message: `${MODEL}: port Gateway is not Memory or a context barrel and its row cites no source`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-rule-id', () => {
  it('reports, on its Rule line, a feature rule the table does not number', async () => {
    const seed = {
      [MODEL]: model([[1, 'Decided.', 'decided']]),
      [FEATURE]: feature('  Rule: BI-7 Missing.', '', '    Scenario: a'),
    };

    expect(await run(seed)).toEqual([
      {
        rule: 'docs-rule-id',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 3, column: 1 } },
        message: `${FEATURE}: BI-7 is not in the Business rules table of billing`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});
