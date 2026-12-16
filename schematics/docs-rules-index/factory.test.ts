import { describe, expect, it } from 'bun:test';
import docsConsistency from '../docs-consistency/factory.ts';
import {
  after,
  billingSeed,
  DOCS,
  evaluate,
  ruleBlock,
  runSchematic,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const INDEX = `${DOCS}/rules/README.md`;

const go = (
  over: Record<string, unknown> = {},
  seed: Record<string, string> = billingSeed(),
) =>
  runSchematic(
    factory,
    'docs-rules-index',
    { context: 'billing', ...over },
    seed,
  );

const payouts = {
  'docs/billing/payouts/design/domain-model.md': '# Payouts — domain model\n',
  'docs/billing/payouts/rules/pay.feature': `Feature: Pay\n\n${ruleBlock('BI-7', 'A payout is positive.')}`,
};

describe('docs-rules-index', () => {
  it('writes the rules index of a subdomain from its features, a row per rule ID', async () => {
    const { tree, error } = await go({ slice: 'invoicing' });

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([INDEX]);
    expect(tree.get(INDEX)).toBe(`# Invoicing — rules

This file is generated from the \`.feature\` files in this folder and must not be edited by hand. Run \`docs-rules-index\` to write it again.

| ID | Rule | Source | Features |
| --- | --- | --- | --- |
| BI-1 | Rule BI-1 | decided | [issue-invoice.feature](issue-invoice.feature) |
| BI-2 | Rule BI-2 | assumed | [issue-invoice.feature](issue-invoice.feature) |
`);
  });

  it('writes the index of every subdomain of the context when none is named', async () => {
    const { tree, error } = await go({}, billingSeed(payouts));

    expect(error).toBeUndefined();
    expect([...tree.keys()].sort()).toEqual([
      INDEX,
      'docs/billing/payouts/rules/README.md',
    ]);
    expect(tree.get('docs/billing/payouts/rules/README.md')).toContain(
      '| BI-7 | Rule BI-7 | decided | [pay.feature](pay.feature) |',
    );
  });

  it('writes the index of an inline context in its own rules folder', async () => {
    const seed = {
      'docs/billing/README.md':
        '# Billing\n\n## Subdomains\n\n| Subdomain | R |\n| --- | --- |\n| [billing](design/domain-model.md) | x |\n',
      'docs/billing/design/domain-model.md': '# Billing — domain model\n',
    };

    const { tree, error } = await go({}, seed);

    expect(error).toBeUndefined();
    expect(tree.get('docs/billing/rules/README.md')).toContain(
      '| ID | Rule | Source | Features |\n| --- | --- | --- | --- |\n',
    );
  });

  it('rewrites an index that is out of date and is accepted by docs-consistency afterwards', async () => {
    const seed = billingSeed({ [INDEX]: '# Invoicing — rules\n\nold\n' });
    const stale = await evaluate(docsConsistency, 'docs-consistency', seed);
    expect(stale.map((f) => f.rule)).toEqual(['docs-rules-index-stale']);
    expect(stale[0]?.fix).toEqual({
      schematic: 'default:docs-rules-index',
      inputs: { context: 'billing', slice: 'invoicing' },
    });

    const { tree, error } = await go({ slice: 'invoicing' }, seed);

    expect(error).toBeUndefined();
    expect(tree.get(INDEX)).toContain('| BI-1 |');
    expect(
      await evaluate(docsConsistency, 'docs-consistency', after(seed, tree)),
    ).toEqual([]);
  });

  it('sorts the rows by number and links every feature that repeats a rule', async () => {
    const seed = billingSeed({
      [`${DOCS}/rules/a-ten.feature`]: `Feature: A\n\n${ruleBlock('BI-10', 'Ten.')}${ruleBlock('BI-2', 'Two.', 'assumed')}`,
      [`${DOCS}/rules/b-two.feature`]: `Feature: B\n\n${ruleBlock('BI-2', 'Two.', 'assumed')}`,
    });

    const { tree } = await go({ slice: 'invoicing' }, seed);

    const rows = (tree.get(INDEX) ?? '')
      .split('\n')
      .filter((line) => line.startsWith('| BI-'))
      .map((line) => line.split(' | ')[0]);
    expect(rows).toEqual(['| BI-1', '| BI-2', '| BI-10']);
    expect(tree.get(INDEX)).toContain(
      '| BI-2 | Rule BI-2 | assumed | [a-ten.feature](a-ten.feature), [b-two.feature](b-two.feature), [issue-invoice.feature](issue-invoice.feature) |',
    );
  });

  it('refuses a context without docs, writing nothing', async () => {
    const { tree, error } = await go({ context: 'nothing' }, {});

    expect(String(error)).toContain('docs/nothing/README.md not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a subdomain without a domain model', async () => {
    const { tree, error } = await go({ slice: 'payouts' });

    expect(String(error)).toContain('payouts has no domain model');
    expect([...tree.keys()]).toEqual([]);
  });
});
