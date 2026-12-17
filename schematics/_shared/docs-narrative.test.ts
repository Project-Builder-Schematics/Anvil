import { describe, expect, it } from 'bun:test';
import {
  buildLock,
  narrativeViolations,
  paragraphs,
  ruleHash,
  staleParagraphs,
} from './docs-narrative.ts';

const feature = (...ids: string[]) => ({
  path: 'docs/billing/rules/pay.feature',
  text: [
    'Feature: pay',
    ...ids.flatMap((id) => [
      '  @decided',
      `  Rule: ${id} Title`,
      '    Source: decided',
      '    Sentence.',
      '',
    ]),
  ].join('\n'),
});
const chapter = (name: string, text: string) => ({
  path: `docs/narrative/${name}.md`,
  text,
});

describe('narrativeViolations', () => {
  it('reports nothing when every rule is cited and every token is a rule', () => {
    expect(
      narrativeViolations(
        [feature('BI-1', 'BI-2')],
        [chapter('01-pay', 'Pay (BI-1).\n\nRefund (BI-2).')],
      ),
    ).toEqual([]);
  });

  it('reports, on its line, a token shaped like a rule ID that is no rule', () => {
    expect(
      narrativeViolations(
        [feature('BI-1')],
        [chapter('01-pay', 'Pay (BI-1).\nThen BI-9 applies.')],
      ),
    ).toEqual([
      {
        rule: 'docs-narrative-unknown-rule',
        path: 'docs/narrative/01-pay.md',
        line: 2,
        message: 'docs/narrative/01-pay.md: BI-9 is not a rule in any feature',
      },
    ]);
  });

  it('reports a rule no chapter cites on its Rule line in its first feature', () => {
    expect(
      narrativeViolations(
        [feature('BI-1', 'BI-2')],
        [chapter('01-pay', 'Pay (BI-1).')],
      ),
    ).toEqual([
      {
        rule: 'docs-narrative-uncited-rule',
        path: 'docs/billing/rules/pay.feature',
        line: 8,
        message:
          'docs/billing/rules/pay.feature: BI-2 is cited by no chapter of docs/narrative',
      },
    ]);
  });

  it('counts a citation in the narrative README', () => {
    expect(
      narrativeViolations(
        [feature('BI-1')],
        [chapter('README', 'Index (BI-1).')],
      ),
    ).toEqual([]);
  });

  it('reports nothing when there is no narrative folder', () => {
    expect(narrativeViolations([feature('BI-1')], [])).toEqual([]);
  });
});

const rule = (
  id: string,
  {
    tag = '@decided',
    source = 'decided',
    sentence = 'Sentence.',
    step = 'Then ok',
  } = {},
) =>
  [
    `  ${tag}`,
    `  Rule: ${id} Title`,
    `    Source: ${source}`,
    `    ${sentence}`,
    '',
    '    Scenario: s',
    '      Given a thing',
    `      ${step}`,
    '',
  ].join('\n');
const feat = (path: string, ...rules: string[]) => ({
  path,
  text: `Feature: f\n\n${rules.join('\n')}`,
});
const F = 'docs/billing/rules/pay.feature';

describe('ruleHash', () => {
  const hash = (...features: ReturnType<typeof feat>[]) =>
    ruleHash('BI-1', features);

  it('ignores status tags and the Source line', () => {
    expect(
      hash(feat(F, rule('BI-1', { tag: '@assumed', source: 'other' }))),
    ).toBe(hash(feat(F, rule('BI-1'))));
  });

  it('changes with the sentence and with a step', () => {
    const base = hash(feat(F, rule('BI-1')));
    expect(hash(feat(F, rule('BI-1', { sentence: 'Other.' })))).not.toBe(base);
    expect(hash(feat(F, rule('BI-1', { step: 'Then no' })))).not.toBe(base);
  });

  it('hashes together the steps of a rule repeated in two features', () => {
    const a = feat('docs/billing/rules/a.feature', rule('BI-1'));
    const b = feat('docs/billing/rules/b.feature', rule('BI-1'));
    const b2 = feat(
      'docs/billing/rules/b.feature',
      rule('BI-1', { step: 'Then no' }),
    );
    expect(hash(a, b)).not.toBe(hash(a));
    expect(hash(a, b2)).not.toBe(hash(a, b));
    expect(hash(b, a)).toBe(hash(a, b));
  });
});

describe('paragraphs', () => {
  it('returns the blocks that cite a rule with their first line', () => {
    expect(
      paragraphs('# T\n\nNo rule here.\n\nPay (BI-1)\nand more.\n\nBI-2.'),
    ).toEqual([
      { line: 5, text: 'Pay (BI-1)\nand more.', ids: ['BI-1'] },
      { line: 8, text: 'BI-2.', ids: ['BI-2'] },
    ]);
  });
});

describe('buildLock and staleParagraphs', () => {
  const features = [feat(F, rule('BI-1'))];
  const chapters = [
    chapter('02-pay', '# Pay\n\nPay (BI-1).\n'),
    chapter('01-x', 'Nothing.\n'),
  ];

  it('builds a stable lock, chapters in path order, only those with paragraphs', () => {
    const lock = buildLock(chapters, features);
    expect(Object.keys(lock)).toEqual(['docs/narrative/02-pay.md']);
    expect(lock['docs/narrative/02-pay.md']?.[0]?.rules['BI-1']).toBe(
      ruleHash('BI-1', features),
    );
    expect(JSON.stringify(buildLock([...chapters].reverse(), features))).toBe(
      JSON.stringify(lock),
    );
  });

  it('finds nothing in a fresh lock', () => {
    expect(
      staleParagraphs(buildLock(chapters, features), chapters, features),
    ).toEqual([]);
  });

  it('reports a changed rule on the paragraph line', () => {
    const lock = buildLock(chapters, features);
    expect(
      staleParagraphs(lock, chapters, [
        feat(F, rule('BI-1', { sentence: 'Changed.' })),
      ]),
    ).toEqual([
      {
        path: 'docs/narrative/02-pay.md',
        line: 3,
        message: 'BI-1 changed; review chapter 02',
      },
    ]);
  });

  it('reports a changed paragraph', () => {
    const lock = buildLock(chapters, features);
    expect(
      staleParagraphs(
        lock,
        [chapter('02-pay', '# Pay\n\nPay now (BI-1).\n')],
        features,
      ),
    ).toEqual([
      {
        path: 'docs/narrative/02-pay.md',
        line: 3,
        message:
          'paragraph changed; review chapter 02 and accept it with docs-narrative-lock',
      },
    ]);
  });

  it('ignores a tag change', () => {
    const lock = buildLock(chapters, features);
    expect(
      staleParagraphs(lock, chapters, [
        feat(F, rule('BI-1', { tag: '@assumed', source: 'x' })),
      ]),
    ).toEqual([]);
  });
});

describe('ruleHash output', () => {
  it('stays what it was before the hashing helper was shared', () => {
    const text = [
      'Feature: f',
      '',
      '  @decided',
      '  Rule: BI-1 Title',
      '    Source: s',
      '    Sentence.',
      '',
      '    Scenario: ok  ',
      '      Given a',
      '      Then b',
      '',
    ].join('\n');

    expect(ruleHash('BI-1', [{ path: 'docs/x/rules/a.feature', text }])).toBe(
      'efe70d1387428ac41feb190d5a940594657cfce7c19f41a80b55ebcff4d1f89f',
    );
  });
});
