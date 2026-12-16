import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const FEATURE = 'docs/billing/rules/pay.feature';
const feature = [
  'Feature: pay',
  '  @decided',
  '  Rule: BI-1 Title',
  '    Source: decided',
  '    Sentence.',
  '',
].join('\n');

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-narrative', seed);

describe('docs-narrative', () => {
  it('passes a repo with no narrative folder', async () => {
    expect(await run({ [FEATURE]: feature })).toEqual([]);
  });

  it('reports an unknown rule ID on its line of the chapter', async () => {
    const path = 'docs/narrative/01-pay.md';

    expect(
      await run({ [FEATURE]: feature, [path]: '# Pay\n\nBI-1 and BI-4.\n' }),
    ).toEqual([
      {
        rule: 'docs-narrative-unknown-rule',
        severity: 'error',
        path,
        range: { start: { line: 3, column: 1 } },
        message: `${path}: BI-4 is not a rule in any feature`,
        source: 'default:docs-narrative',
      },
    ]);
  });

  it('reports an uncited rule on its Rule line', async () => {
    expect(
      await run({
        [FEATURE]: feature,
        'docs/narrative/README.md': '# Narrative\n',
      }),
    ).toEqual([
      {
        rule: 'docs-narrative-uncited-rule',
        severity: 'error',
        path: FEATURE,
        range: { start: { line: 3, column: 1 } },
        message: `${FEATURE}: BI-1 is cited by no chapter of docs/narrative`,
        source: 'default:docs-narrative',
      },
    ]);
  });
});
