import { describe, expect, it } from 'bun:test';
import { narrativeViolations } from './docs-narrative.ts';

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
