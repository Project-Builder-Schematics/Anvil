import { describe, expect, it } from 'bun:test';
import { scenarioEntries } from '../_shared/docs-rules.ts';
import { runSchematic } from '../_shared/testing.ts';
import factory from './factory.ts';

const FEATURE = 'docs/billing/rules/pay.feature';
const BASELINE = 'docs/rules.baseline.json';
const feature = {
  path: FEATURE,
  text: [
    '@api',
    'Feature: pay',
    '  @decided',
    '  Rule: BI-1 Title',
    '    Source: decided',
    '    Sentence.',
    '',
    '    Scenario: zeta',
    '      Given a thing',
    '',
    '    Scenario: alpha',
    '      Given another',
    '',
  ].join('\n'),
};
const [zeta = '', alpha = ''] = scenarioEntries([feature]).map(
  ({ key }) => key,
);

const results = (statuses: Record<string, string>) => ({
  'reports/rules/api-billing.json': JSON.stringify({
    testResults: [
      {
        name: `/work/anvil/${FEATURE}`,
        assertionResults: Object.entries(statuses).map(([name, status]) => ({
          ancestorTitles: ['Feature: pay', 'Rule: BI-1 Title'],
          title: `Scenario: ${name} (@decided)`,
          status,
        })),
      },
    ],
  }),
});

const accept = (seed: Record<string, string>) =>
  runSchematic(
    factory,
    'docs-rules-accept',
    {},
    { [FEATURE]: feature.text, ...seed },
  );

describe('docs-rules-accept', () => {
  it('writes every green key, sorted, as 2-space JSON with a trailing newline', async () => {
    const { tree, error } = await accept(
      results({ zeta: 'passed', alpha: 'passed' }),
    );

    expect(error).toBeUndefined();
    expect(tree.get(BASELINE)).toBe(
      `${JSON.stringify([alpha, zeta].sort(), null, 2)}\n`,
    );
  });

  it('leaves out a red scenario that is not accepted and drops a key whose scenario is gone', async () => {
    const { tree, error } = await accept({
      ...results({ zeta: 'passed', alpha: 'failed' }),
      [BASELINE]: JSON.stringify([`${FEATURE} :: BI-1 :: gone :: 0`]),
    });

    expect(error).toBeUndefined();
    expect(tree.get(BASELINE)).toBe(`${JSON.stringify([zeta], null, 2)}\n`);
  });

  it('refuses while an accepted scenario is red', async () => {
    const { tree, error } = await accept({
      ...results({ zeta: 'passed', alpha: 'failed' }),
      [BASELINE]: JSON.stringify([alpha]),
    });

    expect(String(error)).toContain(
      `${FEATURE}: scenario "alpha" of BI-1 is in ${BASELINE} and no longer passes`,
    );
    expect(tree.get(BASELINE)).toBeUndefined();
  });

  it('refuses while a scenario has no result', async () => {
    const { error } = await accept(results({ zeta: 'passed' }));

    expect(String(error)).toContain(
      `${FEATURE}: scenario "alpha" of BI-1 has no result in reports/rules`,
    );
  });

  it.each(['{', '{}', '[1]'])(
    'refuses a baseline that is not a JSON array of strings (%s)',
    async (baseline) => {
      const { error } = await accept({
        ...results({ zeta: 'passed', alpha: 'failed' }),
        [BASELINE]: baseline,
      });

      expect(String(error)).toContain(
        `${BASELINE} is not a JSON array of strings; restore it from git`,
      );
    },
  );

  it('refuses a results file that is not JSON', async () => {
    const { error } = await accept({
      'reports/rules/api-billing.json': '{"testResults": [',
    });

    expect(String(error)).toContain(
      'reports/rules/api-billing.json is not valid JSON; run bun run rules',
    );
  });
});
