import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { buildLock } from '../_shared/docs-narrative.ts';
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

    const text = '# Pay\n\nBI-1 and BI-4.\n';
    const lock = JSON.stringify(
      buildLock([{ path, text }], [{ path: FEATURE, text: feature }]),
    );
    expect(
      await run({
        [FEATURE]: feature,
        [path]: text,
        'docs/narrative.lock.json': lock,
      }),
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

  describe('docs-narrative-stale', () => {
    const chapter = 'docs/narrative/01-pay.md';
    const text = '# Pay\n\nPay (BI-1).\n';
    const lock = (features: string) =>
      JSON.stringify(
        buildLock(
          [{ path: chapter, text }],
          [{ path: FEATURE, text: features }],
        ),
      );
    const fix = { schematic: 'default:docs-narrative-lock' };

    it('asks for the lock when none exists', async () => {
      expect(await run({ [FEATURE]: feature, [chapter]: text })).toEqual([
        {
          rule: 'docs-narrative-stale',
          severity: 'error',
          path: 'docs/narrative.lock.json',
          range: { start: { line: 1, column: 1 } },
          message:
            'docs/narrative.lock.json does not exist; run docs-narrative-lock',
          fix,
          source: 'default:docs-narrative',
        },
      ]);
    });

    it('passes a fresh lock', async () => {
      expect(
        await run({
          [FEATURE]: feature,
          [chapter]: text,
          'docs/narrative.lock.json': lock(feature),
        }),
      ).toEqual([]);
    });

    it('reports a changed rule on the paragraph line, with its fix', async () => {
      expect(
        await run({
          [FEATURE]: feature.replace('Sentence.', 'Changed.'),
          [chapter]: text,
          'docs/narrative.lock.json': lock(feature),
        }),
      ).toEqual([
        {
          rule: 'docs-narrative-stale',
          severity: 'error',
          path: chapter,
          range: { start: { line: 3, column: 1 } },
          message: 'BI-1 changed; review chapter 01',
          fix,
          source: 'default:docs-narrative',
        },
      ]);
    });
  });
});
