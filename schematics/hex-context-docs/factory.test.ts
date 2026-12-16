import { describe, expect, it } from 'bun:test';
import { row, subdomainNames, table } from '../_shared/lib.ts';
import {
  after,
  runSchematic,
  throwIfFailed,
  evaluate,
  workspace,
} from '../_shared/testing.ts';
import docsConsistency from '../docs-consistency/factory.ts';
import factory from './factory.ts';

const input = {
  context: 'tenancy',
  purpose: 'The tenant root: account, settings and membership.',
  subdomain_class: 'supporting',
  criticality: 'high',
  volatility: 'low',
};
const go = (
  over: Record<string, unknown> = {},
  seed: Record<string, string> = workspace,
) => runSchematic(factory, 'hex-context-docs', { ...input, ...over }, seed);

const README = 'docs/tenancy/README.md';
const MODEL = 'docs/tenancy/design/domain-model.md';

describe('hex-context-docs: files', () => {
  it('writes the inline docs of a context with no subdomains list, and nothing else', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect([...tree.keys()].sort()).toEqual([
      'docs/tenancy/README.md',
      'docs/tenancy/design/domain-model.md',
      'docs/tenancy/design/flows.md',
      'docs/tenancy/glossary.md',
      'docs/tenancy/rules/README.md',
    ]);
  });

  it('treats a single subdomain as inline, under the subdomain name', async () => {
    const { tree } = await go({ subdomains: 'billing' });

    expect([...tree.keys()].sort()).toEqual([
      'docs/tenancy/README.md',
      'docs/tenancy/design/domain-model.md',
      'docs/tenancy/design/flows.md',
      'docs/tenancy/glossary.md',
      'docs/tenancy/rules/README.md',
    ]);
    expect(tree.get(MODEL)).toStartWith('# Billing — domain model\n');
    expect(subdomainNames(tree.get(README) ?? '')).toEqual(['billing']);
  });

  it('gives each subdomain its folder, glossary and flows when there are several', async () => {
    const { tree } = await go({ subdomains: 'invoicing, payouts' });

    expect([...tree.keys()].sort()).toEqual([
      'docs/tenancy/README.md',
      'docs/tenancy/glossary.md',
      'docs/tenancy/invoicing/design/domain-model.md',
      'docs/tenancy/invoicing/design/flows.md',
      'docs/tenancy/invoicing/glossary.md',
      'docs/tenancy/invoicing/rules/README.md',
      'docs/tenancy/payouts/design/domain-model.md',
      'docs/tenancy/payouts/design/flows.md',
      'docs/tenancy/payouts/glossary.md',
      'docs/tenancy/payouts/rules/README.md',
    ]);
    expect(subdomainNames(tree.get(README) ?? '')).toEqual([
      'invoicing',
      'payouts',
    ]);
    expect(tree.get(README)).toContain(
      '| [invoicing](invoicing/design/domain-model.md) | |',
    );
    expect(tree.get('docs/tenancy/glossary.md')).toContain(
      '## Subdomains\n\n- [invoicing](invoicing/glossary.md)\n- [payouts](payouts/glossary.md)\n',
    );
    expect(tree.get('docs/tenancy/payouts/design/domain-model.md')).toContain(
      '# Payouts — domain model\n\nSubdomain of [Tenancy](../../README.md).',
    );
    expect(tree.get('docs/tenancy/payouts/glossary.md')).toStartWith(
      '# Tenancy / payouts — glossary\n',
    );
    expect(tree.get('docs/tenancy/payouts/design/flows.md')).toStartWith(
      '# Payouts — flows\n\nSequence diagrams for [payouts](domain-model.md).',
    );
  });

  it('writes the empty rules index the domain model links, so a fresh context has no finding', async () => {
    for (const [subdomains, index] of [
      [undefined, 'docs/tenancy/rules/README.md'],
      ['invoicing, payouts', 'docs/tenancy/payouts/rules/README.md'],
    ] as const) {
      const { tree } = await go({ subdomains });

      expect(tree.get(index)).toContain(
        '| ID | Rule | Source | Features |\n| --- | --- | --- | --- |\n',
      );
      expect(
        await evaluate(
          docsConsistency,
          'docs-consistency',
          after(workspace, tree),
        ),
      ).toEqual([]);
    }
  });

  it('writes the inline glossary and flows from the context name', async () => {
    const { tree } = await go();

    expect(tree.get('docs/tenancy/glossary.md')).toStartWith(
      '# Tenancy — glossary\n',
    );
    expect(tree.get('docs/tenancy/glossary.md')).not.toContain('## Subdomains');
    expect(tree.get('docs/tenancy/design/flows.md')).toStartWith(
      '# Tenancy — flows\n\nSequence diagrams for [tenancy](domain-model.md).',
    );
    expect(tree.get(MODEL)).toContain(
      'The single subdomain of [Tenancy](../README.md).',
    );
  });

  it('points the Feature column at the rules folder, a level above the design files', async () => {
    const model = (await go()).tree.get(MODEL) ?? '';

    expect(model).toContain('`Rule:` blocks in the features under `../rules/`');
    expect(model).toContain('written under `../rules/` before');
  });

  it('writes a domain model with its four empty tables and no Business rules section', async () => {
    const model = (await go()).tree.get(MODEL) ?? '';

    expect(model).not.toContain('Business rules');
    expect(model).not.toContain('| # | Rule | Source |');
    expect(model).toContain(
      '| Use case | Command | Result | Driven ports | Feature |',
    );
    expect(model).toContain('| Event | Published when | Payload | Consumers |');
    expect(model).toContain('| Port | Answers | Adapter today | Contract |');
    expect(model).toContain('| Route | Use case | Answers | Caller |');
    for (const heading of [
      'Use cases',
      'Domain events',
      'Driven ports',
      'Driving adapters',
    ])
      expect(table(model, heading)).toEqual([]);
  });

  it('writes a purpose that holds the template delimiter as it is', async () => {
    const { tree } = await go({ purpose: 'Uses {= as is, then {= again.' });

    expect(tree.get(README)).toContain('Uses {= as is, then {= again.');
  });

  it.each(['{}', '["a"]', '{"a": 1}'])(
    'refuses the purpose %s: it reads as JSON, which the engine decodes before it prints',
    async (purpose) => {
      const { tree, error } = await go({ purpose });

      expect(String(error)).toContain('reads as JSON');
      expect([...tree.keys()]).toEqual([]);
    },
  );

  it('writes no lib, no alias and no lint edit', async () => {
    const { tree } = await go({ context_map: 'ledger:acl' });

    expect([...tree.keys()].some((path) => path.startsWith('libs/'))).toBe(
      false,
    );
    expect(tree.has('tsconfig.base.json')).toBe(false);
    expect(tree.has('eslint.config.mjs')).toBe(false);
  });
});

describe('hex-context-docs: classification', () => {
  it('writes the three axes and the architecture level', async () => {
    const readme = (await go()).tree.get(README) ?? '';

    expect(readme).toStartWith(
      '# Tenancy\n\nThe tenant root: account, settings and membership.\n\n## Classification\n',
    );
    expect(readme).toContain('| Subdomain class | supporting |');
    expect(readme).toContain('| Criticality | high |');
    expect(readme).toContain('| Volatility | low |');
    expect(row(readme, 'Classification', 'Architecture level')?.[1]).toBe(
      'strict',
    );
    expect(readme).not.toContain('(assumed)');
  });

  it.each([
    ['core', 'low', 'strict'],
    ['generic', 'high', 'strict'],
    ['supporting', 'medium', 'standard'],
    ['generic', 'low', 'standard'],
  ])(
    'class %s + criticality %s gives the %s architecture level',
    async (subdomain_class, criticality, level) => {
      const readme =
        (await go({ subdomain_class, criticality })).tree.get(README) ?? '';

      expect(readme).toContain(`| Architecture level | ${level} |`);
      expect(readme).toContain(`## Architecture level: ${level}`);
    },
  );

  it('annotates an assumed classification and applies the strict level', async () => {
    const readme =
      (
        await go({
          classification_status: 'assumed',
          subdomain_class: 'generic',
          criticality: 'low',
        })
      ).tree.get(README) ?? '';

    expect(readme).toContain('| Subdomain class | generic (assumed) |');
    expect(readme).toContain('| Criticality | low (assumed) |');
    expect(readme).toContain('| Volatility | low (assumed) |');
    expect(readme).toContain('| Architecture level | strict |');
    expect(readme).toContain(
      '\nThe classification is an assumption until the person confirms it; the strict level applies meanwhile.\n\n## Context map',
    );
  });

  it('treats an explicit confirmed status like an omitted one', async () => {
    const confirmed = await go({ classification_status: 'confirmed' });

    expect(confirmed.tree.get(README)).toBe((await go()).tree.get(README));
  });
});

describe('hex-context-docs: context_map', () => {
  const registered = {
    ...workspace,
    'tsconfig.base.json': (workspace['tsconfig.base.json'] ?? '').replace(
      '"paths": {',
      '"paths": {\n      "@anvil/api-catalog": ["./libs/api/catalog/src/index.ts"],',
    ),
  };

  it('writes each relation to the Context map table', async () => {
    const { tree, error } = await go(
      { context_map: 'catalog:customer-supplier, ledger:acl' },
      registered,
    );

    expect(error).toBeUndefined();
    expect(table(tree.get(README) ?? '', 'Context map')).toEqual([
      ['catalog', 'customer-supplier'],
      ['ledger', 'acl'],
    ]);
    expect(tree.get(README)).toContain(
      'Relationship is `customer-supplier`, `conformist` or `acl`.',
    );
  });

  it('writes an empty Context map when none is given', async () => {
    const readme = (await go()).tree.get(README) ?? '';

    expect(readme).toContain(
      '| Depends on | Relationship |\n| --- | --- |\n\n## Architecture level',
    );
    expect(table(readme, 'Context map')).toEqual([]);
  });

  it('refuses a context that is not registered, writing nothing', async () => {
    const { tree, error } = await go({ context_map: 'shipping:conformist' });

    expect(String(error)).toContain('shipping is not a registered context');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a relation when tsconfig.base.json is missing, writing nothing', async () => {
    const { tree, error } = await go({ context_map: 'ledger:acl' }, {});

    expect(String(error)).toContain('tsconfig.base.json not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a relationship that is not a known type', async () => {
    const { tree, error } = await go({ context_map: 'ledger:friends' });

    expect(String(error)).toContain('customer-supplier, conformist, acl');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses an entry that is not <context>:<relationship>', async () => {
    expect(
      String((await go({ context_map: 'downstream of ledger' })).error),
    ).toContain('<context>:<relationship>');
    expect(
      String((await go({ context_map: 'ledger:acl:extra' })).error),
    ).toContain('<context>:<relationship>');
  });

  it('refuses the same context listed twice', async () => {
    expect(
      String(
        (await go({ context_map: 'ledger:acl, ledger:conformist' })).error,
      ),
    ).toContain('ledger is listed twice');
  });

  it('refuses a context that depends on itself', async () => {
    expect(
      String((await go({ context_map: 'tenancy:conformist' })).error),
    ).toContain('cannot depend on itself');
  });
});

describe('hex-context-docs: names', () => {
  it('rejects a context that is not dash-case', async () => {
    expect(String((await go({ context: 'Tenancy' })).error)).toContain(
      'dash-case',
    );
  });

  it('rejects a subdomain that is not dash-case', async () => {
    expect(String((await go({ subdomains: 'Feedback' })).error)).toContain(
      'dash-case',
    );
  });
});

describe('hex-context-docs: re-runs', () => {
  const nested = { subdomains: 'invoicing,payouts' };

  it.each([{}, nested])(
    'writes nothing when run again with the same inputs (%o)',
    async (over) => {
      const first = await go(over);
      throwIfFailed(first);
      const second = await go(over, after(workspace, first.tree));

      expect(second.error).toBeUndefined();
      expect([...second.tree.keys()]).toEqual([]);
    },
  );

  it('keeps an existing README and glossary as they are, creating only what is missing', async () => {
    const seed = {
      ...workspace,
      [README]: '# Tenancy\n\nHand written.\n',
      'docs/tenancy/glossary.md': '# Tenancy — glossary\n\n**Tenant.** Mine.\n',
    };
    const { tree, error } = await go(nested, seed);

    expect(error).toBeUndefined();
    expect(tree.has(README)).toBe(false);
    expect(tree.has('docs/tenancy/glossary.md')).toBe(false);
    expect([...tree.keys()].sort()).toEqual([
      'docs/tenancy/invoicing/design/domain-model.md',
      'docs/tenancy/invoicing/design/flows.md',
      'docs/tenancy/invoicing/glossary.md',
      'docs/tenancy/invoicing/rules/README.md',
      'docs/tenancy/payouts/design/domain-model.md',
      'docs/tenancy/payouts/design/flows.md',
      'docs/tenancy/payouts/glossary.md',
      'docs/tenancy/payouts/rules/README.md',
    ]);
  });

  it('keeps an existing domain model', async () => {
    const { tree } = await go({}, { ...workspace, [MODEL]: 'mine\n' });

    expect(tree.has(MODEL)).toBe(false);
    expect(tree.has('docs/tenancy/design/flows.md')).toBe(true);
  });
});
