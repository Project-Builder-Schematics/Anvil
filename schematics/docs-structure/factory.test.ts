import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate, without } from '../_shared/testing.ts';

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-structure', seed);

const readme = (...subdomains: string[]) =>
  [
    '# Billing',
    '',
    '## Classification',
    '',
    '| Axis | Value | What it decides |',
    '| --- | --- | --- |',
    '| Criticality | high | verification rigor |',
    '',
    '## Context map',
    '',
    '| Depends on | Relationship |',
    '| --- | --- |',
    '',
    '## Subdomains',
    '',
    '| Subdomain | Responsibility |',
    '| --- | --- |',
    ...subdomains.map((s, i) =>
      subdomains.length > 1
        ? `| [${s}](${s}/design/domain-model.md) | r${i} |`
        : `| [${s}](design/domain-model.md) | r |`,
    ),
    '',
  ].join('\n');

const model = [
  '# Invoicing: domain model',
  '',
  '## Aggregates',
  '',
  '| Aggregate | Root entity | Invariants it protects | Changed by |',
  '| --- | --- | --- | --- |',
  '',
  '## Entities',
  '',
  '| Entity | Identity | Attributes | Inside aggregate | Lifecycle |',
  '| --- | --- | --- | --- | --- |',
  '',
  '## Value objects',
  '',
  '| Value object | Attributes | Validation | Used by |',
  '| --- | --- | --- | --- |',
  '',
  '## Use cases',
  '',
  '| Use case | Command | Result | Driven ports | Feature |',
  '| --- | --- | --- | --- | --- |',
  '',
  '## Domain events',
  '',
  '| Event | Published when | Payload | Consumers |',
  '| --- | --- | --- | --- |',
  '',
  '## Driven ports',
  '',
  '| Port | Answers | Adapter today | Contract |',
  '| --- | --- | --- | --- |',
  '',
  '## Driving adapters',
  '',
  '| Route | Use case | Answers | Caller |',
  '| --- | --- | --- | --- |',
  '',
].join('\n');

const nestedGlossary =
  '# Billing: glossary\n\n## Global terms\n\n## Subdomains\n\n- [invoicing](invoicing/glossary.md)\n';

const inline = {
  'docs/billing/README.md': readme('invoicing'),
  'docs/billing/glossary.md': '# Billing: glossary\n',
  'docs/billing/design/domain-model.md': model,
};

const nested = {
  'docs/billing/README.md': readme('invoicing', 'payouts'),
  'docs/billing/glossary.md': nestedGlossary,
  'docs/billing/invoicing/design/domain-model.md': model,
  'docs/billing/invoicing/glossary.md': '# g\n',
  'docs/billing/payouts/design/domain-model.md': model,
  'docs/billing/payouts/glossary.md': '# g\n',
};

const fix = (inputs: Record<string, string>) => ({
  schematic: 'default:hex-context-docs',
  inputs,
});

const finding = (
  f: { rule: string; message: string } & Record<string, unknown>,
) => ({
  severity: 'error' as const,
  source: 'default:docs-structure',
  ...f,
});

describe('docs-structure', () => {
  it('passes for an inline context and for a nested one, and ignores docs/adr and docs/narrative', async () => {
    expect(
      await run({
        ...inline,
        ...nested,
        'docs/adr/0001-x.md': '# x\n',
        'docs/narrative/README.md': '# Narrative\n',
      }),
    ).toEqual([]);
  });

  describe('docs-file-missing', () => {
    it('reports an inline context without its glossary, naming the generator and the context', async () => {
      expect(await run(without(inline, 'docs/billing/glossary.md'))).toEqual([
        finding({
          rule: 'docs-file-missing',
          path: 'docs/billing/README.md',
          range: { start: { line: 1, column: 1 } },
          message:
            'docs/billing/glossary.md does not exist; hex-context-docs writes it',
          fix: fix({ context: 'billing', subdomains: 'invoicing' }),
        }),
      ]);
    });

    it('reports a listed subdomain without its domain model on its Subdomains row', async () => {
      expect(
        await run(
          without(nested, 'docs/billing/payouts/design/domain-model.md'),
        ),
      ).toEqual([
        finding({
          rule: 'docs-file-missing',
          path: 'docs/billing/README.md',
          range: { start: { line: 19, column: 1 } },
          message:
            'docs/billing/payouts/design/domain-model.md does not exist; hex-context-docs writes it',
          fix: fix({ context: 'billing', subdomains: 'invoicing,payouts' }),
        }),
      ]);
    });

    it('reports a nested subdomain without its own glossary', async () => {
      expect(
        await run(without(nested, 'docs/billing/invoicing/glossary.md')),
      ).toEqual([
        finding({
          rule: 'docs-file-missing',
          path: 'docs/billing/README.md',
          range: { start: { line: 18, column: 1 } },
          message:
            'docs/billing/invoicing/glossary.md does not exist; hex-context-docs writes it',
          fix: fix({ context: 'billing', subdomains: 'invoicing,payouts' }),
        }),
      ]);
    });

    it('reports a context without a README on a file it does have, with only the context as input', async () => {
      expect(await run(without(inline, 'docs/billing/README.md'))).toEqual([
        finding({
          rule: 'docs-file-missing',
          path: 'docs/billing/design/domain-model.md',
          range: { start: { line: 1, column: 1 } },
          message:
            'docs/billing/README.md does not exist; hex-context-docs writes it',
          fix: fix({ context: 'billing' }),
        }),
      ]);
    });
  });

  describe('docs-section-missing', () => {
    it('reports a README without its Context map section', async () => {
      const text = inline['docs/billing/README.md'].replace(
        '## Context map',
        '## Dependencies',
      );
      expect(await run({ ...inline, 'docs/billing/README.md': text })).toEqual([
        finding({
          rule: 'docs-section-missing',
          path: 'docs/billing/README.md',
          range: { start: { line: 1, column: 1 } },
          message: 'docs/billing/README.md has no "## Context map" section',
        }),
      ]);
    });

    it('reports a domain model without its Driven ports section', async () => {
      const text = model.replace('## Driven ports', '## Ports');
      expect(
        await run({ ...inline, 'docs/billing/design/domain-model.md': text }),
      ).toEqual([
        finding({
          rule: 'docs-section-missing',
          path: 'docs/billing/design/domain-model.md',
          range: { start: { line: 1, column: 1 } },
          message:
            'docs/billing/design/domain-model.md has no "## Driven ports" section',
        }),
      ]);
    });

    it('reports a domain model without its Domain events section', async () => {
      const text = model.replace('## Domain events', '## Events');
      expect(
        await run({ ...inline, 'docs/billing/design/domain-model.md': text }),
      ).toEqual([
        finding({
          rule: 'docs-section-missing',
          path: 'docs/billing/design/domain-model.md',
          range: { start: { line: 1, column: 1 } },
          message:
            'docs/billing/design/domain-model.md has no "## Domain events" section',
        }),
      ]);
    });

    it('reports the context glossary of a nested context without its Subdomains section', async () => {
      const text = nestedGlossary.replace('## Subdomains', '## Index');
      expect(
        await run({ ...nested, 'docs/billing/glossary.md': text }),
      ).toEqual([
        finding({
          rule: 'docs-section-missing',
          path: 'docs/billing/glossary.md',
          range: { start: { line: 1, column: 1 } },
          message: 'docs/billing/glossary.md has no "## Subdomains" section',
        }),
      ]);
    });
  });

  describe('docs-column-missing', () => {
    it('reports a table without one of its columns, on the header row', async () => {
      const text = model.replace(
        '| Use case | Command | Result | Driven ports | Feature |',
        '| Use case | Command | Result | Driven ports |',
      );
      expect(
        await run({ ...inline, 'docs/billing/design/domain-model.md': text }),
      ).toEqual([
        finding({
          rule: 'docs-column-missing',
          path: 'docs/billing/design/domain-model.md',
          range: { start: { line: 20, column: 1 } },
          message:
            'The Use cases table in docs/billing/design/domain-model.md lacks the column "Feature"',
        }),
      ]);
    });

    it('reports a Domain events table without its Consumers column', async () => {
      const text = model.replace(
        '| Event | Published when | Payload | Consumers |',
        '| Event | Published when | Payload |',
      );
      expect(
        await run({ ...inline, 'docs/billing/design/domain-model.md': text }),
      ).toEqual([
        finding({
          rule: 'docs-column-missing',
          path: 'docs/billing/design/domain-model.md',
          range: { start: { line: 25, column: 1 } },
          message:
            'The Domain events table in docs/billing/design/domain-model.md lacks the column "Consumers"',
        }),
      ]);
    });

    it('reports a README table that lacks several columns', async () => {
      const text = inline['docs/billing/README.md'].replace(
        '| Axis | Value | What it decides |',
        '| Axis |',
      );
      expect(await run({ ...inline, 'docs/billing/README.md': text })).toEqual([
        finding({
          rule: 'docs-column-missing',
          path: 'docs/billing/README.md',
          range: { start: { line: 5, column: 1 } },
          message:
            'The Classification table in docs/billing/README.md lacks the columns "Value", "What it decides"',
        }),
      ]);
    });

    it('reports a section that holds no table on its heading', async () => {
      const text = model.replace(
        /\| Port \| Answers \| Adapter today \| Contract \|\n\| --- \| --- \| --- \| --- \|\n/,
        '',
      );
      const findings = await run({
        ...inline,
        'docs/billing/design/domain-model.md': text,
      });
      expect(
        findings.map((f) => [f.rule, f.range?.start.line, f.message]),
      ).toEqual([
        [
          'docs-column-missing',
          28,
          'The Driven ports table in docs/billing/design/domain-model.md lacks the columns "Port", "Answers", "Adapter today", "Contract"',
        ],
      ]);
    });
  });
});
