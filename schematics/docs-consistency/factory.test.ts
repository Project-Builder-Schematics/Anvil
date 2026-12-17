import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import factory from './factory.ts';
import { rulesTable } from '../_shared/rules.ts';
import { billingSeed, evaluate, runSchematic } from '../_shared/testing.ts';
import docsRulesIndex from '../docs-rules-index/factory.ts';

const APPS = {
  'apps/api/project.json': '{}',
  'apps/web/project.json': '{}',
};

const raw = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-consistency', { ...APPS, ...seed });

/** Runs the check with a current rules index in every rules folder of the seed, unless the seed brings its own. */
const run = (seed: Record<string, string>) => {
  const features = Object.entries(seed)
    .filter(([path]) => path.endsWith('.feature'))
    .map(([path, text]) => ({ path, text }));
  const indexes = Object.fromEntries(
    [...new Set(features.map(({ path }) => path.replace(/\/[^/]*$/, '')))].map(
      (dir) => [
        `${dir}/README.md`,
        rulesTable(features.filter((f) => f.path.startsWith(`${dir}/`))),
      ],
    ),
  );
  return raw({ ...indexes, ...seed });
};

const MODEL = 'docs/billing/invoicing/design/domain-model.md';
const RULES = 'docs/billing/invoicing/rules';
const FEATURE = `${RULES}/pay.feature`;
const INDEX = `${RULES}/README.md`;

const model = (ports: [string, string][] = []): string =>
  [
    '# Domain model',
    '',
    '## Driven ports',
    '',
    '| Port | Answers | Adapter today | Contract |',
    '| --- | --- | --- | --- |',
    ...ports.map(([port, adapter]) => `| \`${port}\` | x | ${adapter} | x |`),
    '',
  ].join('\n');

/** A `Rule:` block: status tag, Source line and sentence; a decided rule with no scenario given gets one. */
const rule = (
  id: string,
  status: 'decided' | 'assumed' = 'decided',
  ...scenarios: string[]
): string =>
  [
    `  @${status}`,
    `  Rule: ${id} Title of ${id}`,
    `    Source: ${status}`,
    `    Sentence of ${id}.`,
    '',
    ...(scenarios.length === 0 && status === 'decided'
      ? ['    Scenario: backs it', '      Given a thing']
      : scenarios),
  ].join('\n');

const feature = (...blocks: string[]) =>
  ['@api', 'Feature: pay', '', ...blocks, ''].join('\n');

describe('docs-source-stale', () => {
  // The real payments features have git history, which the factory reads from the repo holding the schematic.
  const real = 'docs/payments/rules/charge-payment.feature';
  const committed = readFileSync(real, 'utf8');
  const ruleOne = /^(\s*Rule: PA-1 .*\n\s*Source: .*\n\s*)(.*)$/m;

  it('passes a feature with no earlier version', async () => {
    expect(await run({ [FEATURE]: feature(rule('BI-1')) })).toEqual([]);
  });

  it('passes a rule that never changed', async () => {
    expect(await run({ [real]: committed })).toEqual([]);
  });

  it('reports, on its Rule line, a rule whose sentence changed while its Source did not', async () => {
    const edited = committed.replace(
      ruleOne,
      (_all, before: string, sentence: string) =>
        `${before}${sentence} Also kept.`,
    );
    const line =
      edited.split('\n').findIndex((l) => /^\s*Rule: PA-1 /.test(l)) + 1;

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
  it('passes a draft scenario under an assumed rule and a plain one under a decided rule', async () => {
    const ok = feature(
      rule('BI-1', 'decided', '    Scenario: a'),
      rule('BI-2', 'assumed', '    @draft', '    Scenario: b'),
    );

    expect(await run({ [FEATURE]: ok })).toEqual([]);
  });

  it('reports, on the scenario, a plain scenario under an assumed rule', async () => {
    const bad = feature(rule('BI-2', 'assumed', '    Scenario: b'));

    expect(await run({ [FEATURE]: bad })).toEqual([
      {
        rule: 'docs-draft-mismatch',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 9, column: 1 } },
        message: `${FEATURE}: scenario "b" is not @draft but BI-2 is assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });

  it('reports, on the scenario, a draft scenario under a decided rule', async () => {
    const bad = feature(
      rule('BI-1', 'decided', '    @draft', '    Scenario: a'),
    );

    expect(await run({ [FEATURE]: bad })).toEqual([
      {
        rule: 'docs-draft-mismatch',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 10, column: 1 } },
        message: `${FEATURE}: scenario "a" is @draft but BI-1 is not assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-port-unsourced', () => {
  const noRules = rulesTable([]);

  it('passes Memory, a context barrel and a documented external adapter', async () => {
    const ports: [string, string][] = [
      ['A', 'Memory: a map.'],
      ['B', '@payments: CHARGE_PAYMENT.'],
      ['C', 'Stripe, per [docs](https://docs.stripe.com/api).'],
    ];

    expect(await run({ [MODEL]: model(ports), [INDEX]: noRules })).toEqual([]);
  });

  it('reports, on its row, an external adapter that cites no source', async () => {
    const ports: [string, string][] = [['Gateway', 'Stripe over HTTP.']];

    expect(await run({ [MODEL]: model(ports), [INDEX]: noRules })).toEqual([
      {
        rule: 'docs-port-unsourced',
        severity: 'error',
        path: MODEL,
        range: { start: { line: 7, column: 1 } },
        message: `${MODEL}: port Gateway is not Memory or a context barrel and its row cites no source`,
        source: 'default:docs-consistency',
      },
    ]);
  });
});

describe('docs-rule-id', () => {
  it('reports, on its Rule line, a rule that has no status tag', async () => {
    const seed = {
      [FEATURE]: feature('  Rule: BI-7 Bare', '    Source: decided', ''),
    };

    expect(await run(seed)).toEqual([
      {
        rule: 'docs-rule-id',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 4, column: 1 } },
        message: `${FEATURE}: BI-7 has neither @decided nor @assumed`,
        source: 'default:docs-consistency',
      },
    ]);
  });

  it('reports a rule another feature repeats with another description', async () => {
    const other = rule('BI-1').replace('Sentence of', 'Another sentence of');
    const seed = {
      [`${RULES}/a.feature`]: feature(rule('BI-1')),
      [`${RULES}/b.feature`]: feature(other),
    };

    expect((await run(seed)).map(({ message }) => message)).toEqual([
      `${RULES}/b.feature: BI-1 has the Source line and sentence "decided / Another sentence of BI-1." here and "decided / Sentence of BI-1." in ${RULES}/a.feature`,
    ]);
  });
});

describe('docs-rule-unbacked', () => {
  const bare = (id: string, tag = '@decided') =>
    [
      `  ${tag}`,
      `  Rule: ${id} Title`,
      '    Source: decided',
      '    Sentence.',
      '',
    ].join('\n');

  it('reports, on its Rule line, a decided rule with no scenario', async () => {
    expect(await run({ [FEATURE]: feature(bare('BI-1')) })).toEqual([
      {
        rule: 'docs-rule-unbacked',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 5, column: 1 } },
        message: `${FEATURE}: BI-1 is @decided and has no scenario`,
        source: 'default:docs-consistency',
      },
    ]);
  });

  it('passes a decided rule whose scenario sits in another feature that repeats it', async () => {
    const seed = {
      [`${RULES}/a.feature`]: feature(bare('BI-1')),
      [`${RULES}/b.feature`]: feature(
        bare('BI-1') + '    Scenario: backs it\n      Given a thing\n',
      ),
    };

    expect(await run(seed)).toEqual([]);
  });

  it('reports a rule no feature backs once, in the first feature by path', async () => {
    const seed = {
      [`${RULES}/b.feature`]: feature(bare('BI-1')),
      [`${RULES}/a.feature`]: feature(bare('BI-1')),
    };

    expect((await run(seed)).map(({ path }) => path)).toEqual([
      `${RULES}/a.feature`,
    ]);
  });

  it('does not check an assumed rule', async () => {
    expect(await run({ [FEATURE]: feature(bare('BI-1', '@assumed')) })).toEqual(
      [],
    );
  });
});

describe('docs-rules-index-stale', () => {
  const rules = feature(rule('BI-1'), rule('BI-2', 'assumed'));
  const index = `# Invoicing — rules\n\nGenerated.\n\n${rulesTable([{ path: FEATURE, text: rules }])}\n`;
  const fix = {
    schematic: 'default:docs-rules-index',
    inputs: { context: 'billing', slice: 'invoicing' },
  };
  const stale = (message: string) => ({
    rule: 'docs-rules-index-stale',
    severity: 'error' as const,
    path: INDEX,
    range: { start: { line: 1, column: 1 } },
    message,
    fix,
    source: 'default:docs-consistency',
  });

  it('passes an index that is what docs-rules-index writes', async () => {
    expect(
      await run({ [MODEL]: model(), [FEATURE]: rules, [INDEX]: index }),
    ).toEqual([]);
  });

  it('reports an index that lacks a rule of the features', async () => {
    const old = index.replace(/\| BI-2 .*\n/, '');

    expect(
      await run({ [MODEL]: model(), [FEATURE]: rules, [INDEX]: old }),
    ).toEqual([
      stale(
        `${INDEX} is not what docs-rules-index writes from the rules/*.feature files`,
      ),
    ]);
  });

  it('compares only the generated table, so another table in the README is not counted', async () => {
    const withExtra = `${index}\n## Notes\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n`;

    expect(
      await run({ [MODEL]: model(), [FEATURE]: rules, [INDEX]: withExtra }),
    ).toEqual([]);
  });

  it('checks a rules folder whose domain model is missing', async () => {
    expect(await raw({ [FEATURE]: rules })).toEqual([
      stale(`${INDEX} does not exist; docs-rules-index writes it`),
    ]);
  });

  it('addresses the context and subdomain of a nested rules folder, and the fix rewrites that index', async () => {
    const seed = billingSeed({ [INDEX]: '# Invoicing — rules\n\nold\n' });
    const [finding] = await evaluate(factory, 'docs-consistency', seed);

    expect(finding?.path).toBe(INDEX);
    expect(finding?.fix?.inputs).toEqual({
      context: 'billing',
      slice: 'invoicing',
    });
    const { tree, error } = await runSchematic(
      docsRulesIndex,
      'docs-rules-index',
      finding?.fix?.inputs ?? {},
      seed,
    );
    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([INDEX]);
  });

  it('reports a missing index', async () => {
    expect(await raw({ [MODEL]: model(), [FEATURE]: rules })).toEqual([
      stale(`${INDEX} does not exist; docs-rules-index writes it`),
    ]);
  });
});

describe('docs-scenario-owner', () => {
  const owned = (head: string[], ...blocks: string[]) =>
    [...head, '', ...blocks, ''].join('\n');
  const decided = (...scenarios: string[]) =>
    rule('BI-1', 'decided', ...scenarios);
  const owners = async (text: string) =>
    (await run({ [FEATURE]: text })).filter(
      ({ rule }) => rule === 'docs-scenario-owner',
    );

  it('takes the owner from the Feature tag', async () => {
    expect(await owners(feature(decided('    Scenario: a')))).toEqual([]);
  });

  it('takes the owner from a Rule tag', async () => {
    const text = owned(['Feature: pay'], '  @api', decided('    Scenario: a'));
    expect(await owners(text)).toEqual([]);
  });

  it('takes the owner from a Scenario tag', async () => {
    const text = owned(
      ['Feature: pay'],
      decided('    @web', '    Scenario: a'),
    );
    expect(await owners(text)).toEqual([]);
  });

  it('does not take an Examples tag for the owner of the outline', async () => {
    const text = owned(
      ['Feature: pay'],
      decided(
        '    Scenario Outline: a <n>',
        '      Given <n>',
        '',
        '      @api',
        '      Examples:',
        '        | n |',
        '        | 1 |',
      ),
    );
    expect((await owners(text)).map(({ message }) => message)).toEqual([
      `${FEATURE}: scenario "a <n>" names no owner (@api or @web)`,
    ]);
  });

  it('reports once, on apps/, a workspace with no app to own the scenarios', async () => {
    const text = owned(['Feature: pay'], decided('    Scenario: a'));
    const found = await evaluate(factory, 'docs-consistency', {
      [FEATURE]: text,
      [`${FEATURE.replace(/[^/]*$/, '')}README.md`]: rulesTable([
        { path: FEATURE, text },
      ]),
    });
    expect(
      found
        .filter(({ rule }) => rule === 'docs-scenario-owner')
        .map(({ path, message }) => ({ path, message })),
    ).toEqual([
      {
        path: 'apps',
        message:
          'apps: no app folder with a project.json, so no scenario can name an owner',
      },
    ]);
  });

  it('reports, on the scenario, one that names no owner', async () => {
    const text = owned(['Feature: pay'], decided('    Scenario: a'));

    expect(await owners(text)).toEqual([
      {
        rule: 'docs-scenario-owner',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 8, column: 1 } },
        message: `${FEATURE}: scenario "a" names no owner (@api or @web)`,
        source: 'default:docs-consistency',
      },
    ]);
  });

  it('does not take @draft or @decided for owners', async () => {
    const text = owned(
      ['@draft', 'Feature: pay'],
      rule('BI-2', 'assumed', '    @draft', '    Scenario: b'),
    );

    expect((await owners(text)).map(({ message }) => message)).toEqual([
      `${FEATURE}: scenario "b" names no owner (@api or @web)`,
    ]);
  });
});
