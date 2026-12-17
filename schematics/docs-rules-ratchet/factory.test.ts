import { describe, expect, it } from 'bun:test';
import { scenarioEntries } from '../_shared/docs-rules.ts';
import { evaluate, type Finding } from '../_shared/testing.ts';
import factory from './factory.ts';

const FEATURE = 'docs/billing/rules/pay.feature';
const RESULTS = 'reports/rules/api-billing.json';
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
    '    Scenario: ok',
    '      Given a thing',
    '',
  ].join('\n'),
};
const key = scenarioEntries([feature])[0]?.key ?? '';

const results = (status: string) =>
  JSON.stringify({
    testResults: [
      {
        name: `/work/anvil/${FEATURE}`,
        assertionResults: [
          {
            ancestorTitles: ['Feature: pay', 'Rule: BI-1 Title'],
            title: 'Scenario: ok (@decided)',
            status,
          },
        ],
      },
    ],
  });

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-rules-ratchet', { [FEATURE]: feature.text, ...seed });

const finding = (
  rule: string,
  message: string,
  fix?: Finding['fix'],
): Finding => ({
  rule,
  severity: 'error',
  path: FEATURE,
  range: { start: { line: 8, column: 1 } },
  message,
  ...(fix ? { fix } : {}),
  source: 'default:docs-rules-ratchet',
});

describe('docs-rules-ratchet', () => {
  it('passes a repo with no features', async () => {
    expect(await evaluate(factory, 'docs-rules-ratchet', {})).toEqual([]);
  });

  it('gives no finding for a pending scenario or an accepted green one', async () => {
    expect(
      await run({ [RESULTS]: results('failed'), [BASELINE]: '[]' }),
    ).toEqual([]);
    expect(
      await run({
        [RESULTS]: results('passed'),
        [BASELINE]: JSON.stringify([key]),
      }),
    ).toEqual([]);
  });

  it('reports a regression on the Scenario line', async () => {
    expect(
      await run({
        [RESULTS]: results('failed'),
        [BASELINE]: JSON.stringify([key]),
      }),
    ).toEqual([
      finding(
        'docs-rules-regression',
        `${FEATURE}: scenario "ok" of BI-1 is in ${BASELINE} and no longer passes`,
      ),
    ]);
  });

  it('asks to accept a green scenario the baseline lacks, with the accept generator as fix', async () => {
    expect(await run({ [RESULTS]: results('passed') })).toEqual([
      finding(
        'docs-rules-unaccepted',
        `${FEATURE}: scenario "ok" of BI-1 passes and is not in ${BASELINE}; accept the baseline with docs-rules-accept`,
        { schematic: 'default:docs-rules-accept' },
      ),
    ]);
  });

  it('reports a scenario with no result', async () => {
    expect(
      await run({ 'reports/rules/api-other.json': '{"testResults":[]}' }),
    ).toEqual([
      finding(
        'docs-rules-results-missing',
        `${FEATURE}: scenario "ok" of BI-1 has no result in reports/rules; run bun run rules`,
      ),
    ]);
  });

  it('reports once when there is no results file at all', async () => {
    expect(await run({})).toEqual([
      finding(
        'docs-rules-results-missing',
        'no results in reports/rules; run bun run rules',
      ),
    ]);
  });

  it.each(['{', '{}', '[1]'])(
    'reports a baseline that is not a JSON array of strings (%s) once',
    async (baseline) => {
      expect(
        await run({ [RESULTS]: results('failed'), [BASELINE]: baseline }),
      ).toEqual([
        {
          rule: 'docs-rules-baseline-invalid',
          severity: 'error',
          path: BASELINE,
          range: { start: { line: 1, column: 1 } },
          message: `${BASELINE} is not a JSON array of strings; restore it from git`,
          source: 'default:docs-rules-ratchet',
        },
      ]);
    },
  );

  it('reports a results file that is not JSON once, besides the scenarios it leaves without a result', async () => {
    expect(await run({ [RESULTS]: '{"testResults": [' })).toEqual([
      {
        rule: 'docs-rules-results-invalid',
        severity: 'error',
        path: RESULTS,
        range: { start: { line: 1, column: 1 } },
        message: `${RESULTS} is not valid JSON; run bun run rules`,
        source: 'default:docs-rules-ratchet',
      },
      finding(
        'docs-rules-results-missing',
        `${FEATURE}: scenario "ok" of BI-1 has no result in reports/rules; run bun run rules`,
      ),
    ]);
  });
});
