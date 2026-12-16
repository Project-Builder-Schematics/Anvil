import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'arch-driven-ports', seed);

const model = (...ports: string[]) =>
  [
    '# Domain model',
    '',
    '## Driven ports',
    '',
    '| Port | Answers | Adapter today | Contract |',
    '| ---- | ------- | ------------- | -------- |',
    ...ports.map((p) => `| \`${p}\` | a | Memory: a map. | c |`),
    '',
    '## Driving adapters',
    '',
    '| Route | Answers |',
    '| ----- | ------- |',
    '| `POST /invoices` | 201 |',
    '',
  ].join('\n');

const port = (name: string, token: string) =>
  `export interface ${name} { run(): void }\nexport const ${token} = Symbol('${name}');\n`;

const nested = {
  'docs/billing/invoicing/design/domain-model.md': model(
    'InvoiceRepository',
    'Clock',
  ),
  'libs/api/billing/src/invoicing/domain/driven-ports/InvoiceRepository.ts':
    port('InvoiceRepository', 'INVOICE_REPOSITORY'),
  'libs/api/billing/src/invoicing/domain/driven-ports/Clock.ts': port(
    'Clock',
    'CLOCK',
  ),
  'libs/api/billing/src/invoicing/composition.ts': [
    "import { Module } from '@nestjs/common';",
    '@Module({',
    '  providers: [',
    '    { provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository },',
    '    { provide: CLOCK, useFactory: () => new SystemClock() },',
    '  ],',
    '})',
    'export class InvoicingModule {}',
    '',
  ].join('\n'),
};

describe('arch-driven-ports', () => {
  it('passes when every Driven ports row has its port file and its token provided in composition.ts', async () => {
    expect(await run(nested)).toEqual([]);
  });

  it('reports a row whose port file or provider is missing, on the row, with the generator that writes them', async () => {
    const findings = await run({
      ...nested,
      'docs/billing/invoicing/design/domain-model.md': model(
        'InvoiceRepository',
        'Clock',
        'TaxRates',
      ),
      'libs/api/billing/src/invoicing/composition.ts': nested[
        'libs/api/billing/src/invoicing/composition.ts'
      ].replace(
        '    { provide: CLOCK, useFactory: () => new SystemClock() },\n',
        '',
      ),
    });

    expect(findings).toEqual([
      {
        rule: 'driven-port-matches-docs',
        severity: 'error',
        source: 'default:arch-driven-ports',
        path: 'docs/billing/invoicing/design/domain-model.md',
        range: { start: { line: 8, column: 1 } },
        message:
          'Clock is in the Driven ports table, but CLOCK is not provided in libs/api/billing/src/invoicing/composition.ts',
        fix: {
          schematic: 'default:hex-driven-port',
          inputs: { context: 'billing', slice: 'invoicing', name: 'Clock' },
        },
      },
      {
        rule: 'driven-port-matches-docs',
        severity: 'error',
        source: 'default:arch-driven-ports',
        path: 'docs/billing/invoicing/design/domain-model.md',
        range: { start: { line: 9, column: 1 } },
        message:
          'TaxRates is in the Driven ports table, but libs/api/billing/src/invoicing/domain/driven-ports/TaxRates.ts does not exist and TAX_RATES is not provided in libs/api/billing/src/invoicing/composition.ts',
        fix: {
          schematic: 'default:hex-driven-port',
          inputs: { context: 'billing', slice: 'invoicing', name: 'TaxRates' },
        },
      },
    ]);
  });

  it('reads an inline context, whose slice is the one subdomain of its README', async () => {
    const findings = await run({
      'docs/ledger/README.md':
        '# Ledger\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| [entries](design/domain-model.md) | r |\n',
      'docs/ledger/design/domain-model.md': model('Entries'),
      'libs/api/ledger/src/composition.ts':
        "import { Module } from '@nestjs/common';\n@Module({ providers: [] })\nexport class LedgerModule {}\n",
    });

    expect(findings.map((f) => [f.path, f.fix?.inputs])).toEqual([
      [
        'docs/ledger/design/domain-model.md',
        { context: 'ledger', slice: 'entries', name: 'Entries' },
      ],
    ]);
  });

  it('leaves a slice without composition.ts to the slice generator', async () => {
    expect(
      await run({
        'docs/billing/invoicing/design/domain-model.md': model('Clock'),
      }),
    ).toEqual([]);
  });
});
