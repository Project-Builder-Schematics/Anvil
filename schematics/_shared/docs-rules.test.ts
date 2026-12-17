import { describe, expect, it } from 'bun:test';
import { sha } from './docs-narrative.ts';
import { scenarioEntries, verdicts } from './docs-rules.ts';

const PATH = 'docs/billing/rules/pay.feature';

const feature = (...scenarios: string[]) => ({
  path: PATH,
  text: [
    '@api',
    'Feature: pay',
    '',
    '  @decided',
    '  Rule: BI-1 Title',
    '    Source: decided',
    '    Sentence.',
    '',
    ...scenarios,
  ].join('\n'),
});

const SIMPLE = [
  '    Scenario: ok',
  '      Given a thing',
  '      Then done',
  '',
];
const OUTLINE = [
  '    Scenario Outline: sums <a>',
  '      Given the number <a> is <ok>',
  '',
  '      Examples:',
  '        | a | ok  |',
  '        | 1 | yes |',
  '        | 2 | no  |',
  '',
];

/** The shape of vitest's JSON reporter as quickpickle's tests land in it, copied from a real run. */
const run = (
  tests: { rule?: string; title: string; status: string }[],
  file = `/work/anvil/${PATH}`,
) =>
  JSON.stringify({
    testResults: [
      {
        name: file,
        assertionResults: tests.map(
          ({ rule = 'BI-1 Title', title, status }) => ({
            ancestorTitles: ['Feature: pay', `Rule: ${rule}`],
            title,
            status,
          }),
        ),
      },
    ],
  });

const entriesOf = (...scenarios: string[]) =>
  scenarioEntries([feature(...scenarios)]);

describe('scenarioEntries', () => {
  it('keys a scenario by feature path, rule ID, name and the hash of its steps', () => {
    const [entry] = entriesOf(...SIMPLE);

    expect(entry).toMatchObject({
      feature: PATH,
      rule: 'BI-1',
      name: 'ok',
      line: 9,
    });
    expect(entry?.hash).toBe(sha('      Given a thing\n      Then done'));
    expect(entry?.key).toBe(`${PATH} :: BI-1 :: ok :: ${entry?.hash}`);
  });

  it('changes the hash with a step and with an Examples row, not with tags or trailing spaces', () => {
    const hash = (...lines: string[]) => entriesOf(...lines)[0]?.hash;
    const base = hash(...SIMPLE);

    expect(hash(...SIMPLE.map((l) => l.replace('thing', 'other')))).not.toBe(
      base,
    );
    expect(hash('    @slow', ...SIMPLE.map((l) => `${l}  `))).toBe(base);
    expect(hash(...OUTLINE)).not.toBe(
      hash(...OUTLINE.map((l) => l.replace('| 2 | no ', '| 3 | yes'))),
    );
  });

  it('keeps the name out of the hash, so a rename changes the key only', () => {
    const [a] = entriesOf(...SIMPLE);
    const [b] = entriesOf(...SIMPLE.map((l) => l.replace('ok', 'fine')));

    expect(b?.hash).toBe(a?.hash);
    expect(b?.key).not.toBe(a?.key);
  });

  it('leaves out @draft scenarios, whatever their rule', () => {
    expect(entriesOf('    @draft', ...SIMPLE)).toEqual([]);
  });

  it('leaves out scenarios no API lib runs, such as a @web feature', () => {
    const web = feature(...SIMPLE);
    web.text = web.text.replace('@api', '@web');

    expect(scenarioEntries([web])).toEqual([]);
  });

  it('hashes the rows of a `Scenarios:` table, the alias of `Examples:`', () => {
    const hash = (...lines: string[]) => entriesOf(...lines)[0]?.hash;
    const alias = OUTLINE.map((l) => l.replace('Examples:', 'Scenarios:'));

    expect(hash(...alias)).not.toBe(
      hash(...alias.map((l) => l.replace('| 2 | no ', '| 3 | yes'))),
    );
  });

  it('keeps the steps of one scenario apart from the next', () => {
    const [first, second] = entriesOf(
      ...SIMPLE,
      '    Scenario: other',
      '      Given another',
    );

    expect(first?.hash).toBe(sha('      Given a thing\n      Then done'));
    expect(second?.name).toBe('other');
    expect(second?.hash).toBe(sha('      Given another'));
  });
});

describe('verdicts', () => {
  const of = (results: string[], baseline: string[], ...lines: string[]) =>
    verdicts([feature(...lines)], results, baseline).map(
      ({ verdict }) => verdict,
    );
  const passing = run([
    { title: 'Scenario: ok (@api @decided)', status: 'passed' },
  ]);
  const failing = run([
    { title: 'Scenario: ok (@api @decided)', status: 'failed' },
  ]);
  const [key = ''] = entriesOf(...SIMPLE).map(({ key }) => key);

  it('red and not in the baseline is pending', () => {
    expect(of([failing], [], ...SIMPLE)).toEqual(['pending']);
  });

  it('red and in the baseline is a regression', () => {
    expect(of([failing], [key], ...SIMPLE)).toEqual(['regression']);
  });

  it('green and in the baseline is ok', () => {
    expect(of([passing], [key], ...SIMPLE)).toEqual(['ok']);
  });

  it('green and not in the baseline is unaccepted', () => {
    expect(of([passing], [], ...SIMPLE)).toEqual(['unaccepted']);
  });

  it('a scenario without a result is missing, as is one in another feature file', () => {
    expect(of([], [key], ...SIMPLE)).toEqual(['missing']);
    expect(
      verdicts([feature(...SIMPLE)], [run([], '/x/other.feature')], [key]).map(
        ({ verdict }) => verdict,
      ),
    ).toEqual(['missing']);
  });

  it('a skipped scenario is red', () => {
    const skipped = run([
      { title: 'Scenario: ok (@api @decided)', status: 'skipped' },
    ]);
    expect(of([skipped], [key], ...SIMPLE)).toEqual(['regression']);
  });

  it('matches the rule by ID, so the same scenario name under another rule does not count', () => {
    const other = run([
      {
        rule: 'BI-2 Other',
        title: 'Scenario: ok (@api @decided)',
        status: 'passed',
      },
    ]);
    expect(of([other], [], ...SIMPLE)).toEqual(['missing']);
  });

  it('ignores @draft scenarios: no verdict even when they pass', () => {
    expect(of([passing], [], '    @draft', ...SIMPLE)).toEqual([]);
  });

  it('a scenario outline is green only when every Examples row is green', () => {
    const rows = (second: string) =>
      run([
        {
          title: "Scenario Outline: sums '1' (@api @decided)",
          status: 'passed',
        },
        { title: "Scenario Outline: sums '2' (@api @decided)", status: second },
      ]);

    expect(of([rows('passed')], [], ...OUTLINE)).toEqual(['unaccepted']);
    expect(of([rows('failed')], [], ...OUTLINE)).toEqual(['pending']);
    expect(
      of(
        [
          run([
            {
              title: "Scenario Outline: sums '1' (@api @decided)",
              status: 'passed',
            },
          ]),
        ],
        [],
        ...OUTLINE,
      ),
    ).toEqual(['missing']);
  });

  it('reads the results of several files and ignores one that is not JSON', () => {
    expect(of(['not json', passing], [], ...SIMPLE)).toEqual(['unaccepted']);
  });
});
