import { describe, expect, it } from 'bun:test';
import { ruleBlocks, rulesTable } from './rules.ts';

const feature = `Feature: Pay

  @decided
  Rule: BI-1 The amount is above 0
    Source: decided — user, 2026-10-08
    When the amount is not above 0 the charge is refused with \`AMOUNT_INVALID\`.

    Scenario: zero is refused
      Given nothing
      Then it is refused

  @assumed @later
  Rule: BI-2 The currency is kept
    Source: assumed
    The currency is carried as given.
    It is not re-checked.

  Rule: not a rule ID
    Scenario: skipped
      Then it is refused
`;

describe('ruleBlocks', () => {
  it('reads the id, title, tags, Source line, sentence and Rule line of each rule', () => {
    expect(ruleBlocks(feature)).toEqual([
      {
        id: 'BI-1',
        title: 'The amount is above 0',
        tags: ['@decided'],
        source: 'decided — user, 2026-10-08',
        sentence:
          'When the amount is not above 0 the charge is refused with `AMOUNT_INVALID`.',
        line: 4,
      },
      {
        id: 'BI-2',
        title: 'The currency is kept',
        tags: ['@assumed', '@later'],
        source: 'assumed',
        sentence: 'The currency is carried as given. It is not re-checked.',
        line: 13,
      },
    ]);
  });

  it('ends the description at the first scenario, background or tag and reads a rule with none', () => {
    const [bare] = ruleBlocks(
      'Feature: f\n\n  Rule: AA-1 Bare\n    Source: decided\n    One.\n    Background:\n      Given x\n',
    );

    expect(bare).toMatchObject({ source: 'decided', sentence: 'One.' });
    expect(ruleBlocks('Feature: f\n\n  Rule: AA-1 Bare\n')[0]).toMatchObject({
      tags: [],
      source: '',
      sentence: '',
    });
  });
});

describe('ruleBlocks without a Source line', () => {
  it('reads every description line as the sentence and no source', () => {
    expect(
      ruleBlocks(
        'Feature: f\n\n  @decided\n  Rule: AA-1 Bare\n    Refused with `NO_SOURCE`.\n    More.\n',
      )[0],
    ).toMatchObject({
      source: '',
      sentence: 'Refused with `NO_SOURCE`. More.',
    });
  });

  it('reads a rule line with an ID and no title', () => {
    expect(ruleBlocks('Feature: f\n\n  Rule: AA-1\n')[0]).toMatchObject({
      id: 'AA-1',
      title: '',
    });
  });
});

describe('rulesTable', () => {
  const pay = { path: 'docs/b/rules/pay.feature', text: feature };
  const refund = {
    path: 'docs/b/rules/refund.feature',
    text: 'Feature: Refund\n\n  @decided\n  Rule: BI-10 Ten | pipes\n    Source: decided\n    Ten.\n\n  @decided\n  Rule: BI-1 The amount is above 0\n    Source: decided — user, 2026-10-08\n    Same.\n',
  };

  it('has one row per rule ID, sorted by number, with its status and every feature that has it', () => {
    expect(rulesTable([refund, pay])).toBe(
      [
        '| ID | Rule | Source | Features |',
        '| --- | --- | --- | --- |',
        '| BI-1 | The amount is above 0 | decided | [pay.feature](pay.feature), [refund.feature](refund.feature) |',
        '| BI-2 | The currency is kept | assumed | [pay.feature](pay.feature) |',
        '| BI-10 | Ten \\| pipes | decided | [refund.feature](refund.feature) |',
      ].join('\n'),
    );
  });

  it('is the header alone with no rules', () => {
    expect(rulesTable([])).toBe(
      '| ID | Rule | Source | Features |\n| --- | --- | --- | --- |',
    );
  });
});
