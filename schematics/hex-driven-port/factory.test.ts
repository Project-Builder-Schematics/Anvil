import { describe, expect, it } from 'bun:test';
import {
  after,
  billingSeed,
  DOCS,
  flat,
  invoicingModel,
  LIB,
  runSchematic,
  without,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const slice = `${LIB}/src/invoicing`;
const compositionPath = `${slice}/composition.ts`;

const go = (
  over: Record<string, unknown> = {},
  seed: Record<string, string> = billingSeed(),
) =>
  runSchematic(
    factory,
    'hex-driven-port',
    {
      context: 'billing',
      slice: 'invoicing',
      name: 'InvoiceRepository',
      ...over,
    },
    seed,
  );

/** The seed with `file` rewritten by `edit`. */
const edited = (
  seed: Record<string, string>,
  file: string,
  edit: (content: string) => string,
): Record<string, string> => ({ ...seed, [file]: edit(seed[file] ?? '') });

const withModel = (...rows: string[]) =>
  billingSeed({
    [`${DOCS}/design/domain-model.md`]: invoicingModel.replace(
      '| `Clock` |',
      `${rows.join('\n')}\n| \`Clock\` |`,
    ),
  });

describe('hex-driven-port: a Memory port', () => {
  it('writes the port interface with its token and the Memory adapter', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect(
      tree.get(`${slice}/domain/driven-ports/InvoiceRepository.ts`),
    ).toContain('export interface InvoiceRepository {}');
    expect(
      tree.get(`${slice}/domain/driven-ports/InvoiceRepository.ts`),
    ).toContain(
      "export const INVOICE_REPOSITORY = Symbol('InvoiceRepository');",
    );
    expect(tree.get(`${slice}/infrastructure/MemoryInvoiceRepository.ts`)).toBe(
      "import { Injectable } from '@nestjs/common';\nimport type { InvoiceRepository } from '../domain/driven-ports/InvoiceRepository';\n\n@Injectable()\nexport class MemoryInvoiceRepository implements InvoiceRepository {}\n",
    );
  });

  it('keeps the framework out of everything but the adapter and the composition', async () => {
    const { tree } = await go();
    const nest = [...tree]
      .filter(([, content]) => content.includes('@nestjs/'))
      .map(([path]) => path);

    expect(nest.sort()).toEqual([
      compositionPath,
      `${slice}/infrastructure/MemoryInvoiceRepository.ts`,
    ]);
  });

  it('binds the token to the adapter in the slice composition', async () => {
    const composition = (await go()).tree.get(compositionPath) ?? '';

    expect(composition).toContain(
      "import { INVOICE_REPOSITORY } from './domain/driven-ports/InvoiceRepository';",
    );
    expect(composition).toContain(
      "import { MemoryInvoiceRepository } from './infrastructure/MemoryInvoiceRepository';",
    );
    expect(flat(composition)).toContain(
      'providers: [ { provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository } ]',
    );
  });

  it('touches neither the lint boundaries nor any other file', async () => {
    const { tree } = await go();

    expect([...tree.keys()].sort()).toEqual([
      compositionPath,
      `${slice}/domain/driven-ports/InvoiceRepository.ts`,
      `${slice}/infrastructure/MemoryInvoiceRepository.ts`,
    ]);
  });

  it('binds a second port next to the first', async () => {
    const first = await go();
    const { tree } = await go(
      { name: 'Clock' },
      after(billingSeed(), first.tree),
    );
    const composition = flat(tree.get(compositionPath) ?? '');

    expect(composition).toContain(
      '{ provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository }, { provide: CLOCK, useClass: MemoryClock }',
    );
  });

  it('works in an inline slice, whose composition sits at the lib root', async () => {
    const inline = {
      'docs/billing/README.md':
        '# Billing\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| invoicing | invoices |\n\n## Context map\n\n| Depends on | Relationship |\n| --- | --- |\n| ledger | conformist |\n',
      'docs/billing/design/domain-model.md': invoicingModel,
      [`${LIB}/src/composition.ts`]:
        "import { Module } from '@nestjs/common';\n\n@Module({})\nexport class BillingModule {}\n",
    };
    const seed = {
      ...without(
        billingSeed(),
        ...Object.keys(billingSeed()).filter(
          (path) =>
            path.startsWith('docs/billing') || path.includes('/invoicing/'),
        ),
      ),
      ...inline,
    };

    const { tree, error } = await go({}, seed);

    expect(error).toBeUndefined();
    expect(
      tree.has(`${LIB}/src/domain/driven-ports/InvoiceRepository.ts`),
    ).toBe(true);
    expect(
      tree.has(`${LIB}/src/infrastructure/MemoryInvoiceRepository.ts`),
    ).toBe(true);
    expect(flat(tree.get(`${LIB}/src/composition.ts`) ?? '')).toContain(
      "import { INVOICE_REPOSITORY } from './domain/driven-ports/InvoiceRepository';",
    );
    expect(flat(tree.get(`${LIB}/src/composition.ts`) ?? '')).toContain(
      '{ provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository }',
    );
  });
});

describe('hex-driven-port: a port answered by another context', () => {
  const adapterPath = `${slice}/infrastructure/LedgerLedgerGateway.ts`;
  const ledger = () => go({ name: 'LedgerGateway' });

  it("writes an adapter that knows only the provider's barrel", async () => {
    const { tree, error } = await ledger();

    expect(error).toBeUndefined();
    const adapter = tree.get(adapterPath) ?? '';
    expect(adapter).toContain(
      "import type * as ledger from '@anvil/api-ledger';",
    );
    expect(adapter).toContain('export type LedgerApi = typeof ledger;');
    expect(adapter).toContain(
      'export class LedgerLedgerGateway implements LedgerGateway {}',
    );
  });

  it("binds the token and imports the provider's module in the composition", async () => {
    const composition = flat((await ledger()).tree.get(compositionPath) ?? '');

    expect(composition).toContain(
      "import { LedgerModule } from '@anvil/api-ledger';",
    );
    expect(composition).toContain('imports: [LedgerModule]');
    expect(composition).toContain(
      '{ provide: LEDGER_GATEWAY, useClass: LedgerLedgerGateway }',
    );
  });

  it('declares the relation in the lint boundaries', async () => {
    const { tree } = await ledger();

    expect(flat(tree.get('eslint.config.mjs') ?? '')).toContain(
      "const contextRelations = [['billing', 'ledger']];",
    );
  });

  it('leaves the lint boundaries alone when the edge is already there', async () => {
    const seed = edited(billingSeed(), 'eslint.config.mjs', (c) =>
      c.replace(
        'contextRelations = []',
        "contextRelations = [['billing', 'ledger']]",
      ),
    );

    const { tree, error } = await go({ name: 'LedgerGateway' }, seed);

    expect(error).toBeUndefined();
    expect(tree.has('eslint.config.mjs')).toBe(false);
  });

  it('names the namespace of a dashed provider as an identifier', async () => {
    const dashedLedger = (content: string) =>
      content
        .replaceAll('api-ledger', 'api-order-items')
        .replaceAll('| ledger |', '| order-items |')
        .replaceAll('@ledger', '@order-items');
    let seed = billingSeed();
    for (const file of [
      'tsconfig.base.json',
      'docs/billing/README.md',
      `${DOCS}/design/domain-model.md`,
    ])
      seed = edited(seed, file, dashedLedger);

    const { tree, error } = await go({ name: 'LedgerGateway' }, seed);

    expect(error).toBeUndefined();
    const adapter =
      tree.get(`${slice}/infrastructure/OrderItemsLedgerGateway.ts`) ?? '';
    expect(adapter).toContain(
      "import type * as orderItems from '@anvil/api-order-items';",
    );
    expect(adapter).toContain('export type OrderItemsApi = typeof orderItems;');
    expect(flat(tree.get(compositionPath) ?? '')).toContain(
      'imports: [OrderItemsModule]',
    );
  });

  it('refuses a provider the Context map does not declare, writing nothing', async () => {
    const seed = edited(billingSeed(), 'docs/billing/README.md', (c) =>
      c.replace('| ledger | conformist |\n', ''),
    );

    const { tree, error } = await go({ name: 'LedgerGateway' }, seed);

    expect(String(error)).toContain(
      'ledger is not in the Context map of docs/billing/README.md',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a provider with no barrel alias, writing nothing', async () => {
    const seed = edited(billingSeed(), 'tsconfig.base.json', (c) =>
      c.replace('@anvil/api-ledger', '@anvil/api-other'),
    );

    const { tree, error } = await go({ name: 'LedgerGateway' }, seed);

    expect(String(error)).toContain('@anvil/api-ledger is not registered');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses the context as its own provider', async () => {
    const seed = edited(billingSeed(), `${DOCS}/design/domain-model.md`, (c) =>
      c.replace('| @ledger |', '| @billing |'),
    );

    expect(String((await go({ name: 'LedgerGateway' }, seed)).error)).toContain(
      'cannot be its own provider',
    );
  });

  it('refuses a context port named Api, whose adapter would take the provider type name', async () => {
    const seed = withModel('| `Api` | `call()` | @ledger | calls once |');

    expect(String((await go({ name: 'Api' }, seed)).error)).toContain(
      'LedgerApi is the type that adapter exports',
    );
  });
});

describe('hex-driven-port: refusals', () => {
  it('refuses a port with no row in the Driven ports table, writing nothing', async () => {
    const { tree, error } = await go({ name: 'Mailer' });

    expect(String(error)).toContain(
      'Mailer has no row in the Driven ports table of docs/billing/invoicing/design/domain-model.md',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses an Adapter today cell that is neither Memory nor @<context>', async () => {
    const seed = withModel('| `Mailer` | `send()` | SES | sends |');

    expect(String((await go({ name: 'Mailer' }, seed)).error)).toContain(
      'start the Adapter today cell of Mailer in domain-model.md with Memory or @<context>',
    );
  });

  it('refuses a slice with no composition, writing nothing', async () => {
    const { tree, error } = await go(
      {},
      without(billingSeed(), compositionPath),
    );

    expect(String(error)).toContain(`${compositionPath} not found`);
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a slice with no domain model', async () => {
    const seed = without(billingSeed(), `${DOCS}/design/domain-model.md`);

    expect(String((await go({}, seed)).error)).toContain('has no domain model');
  });

  it.each([
    ['name', { name: 'invoiceRepository' }, 'PascalCase'],
    ['slice', { slice: 'Invoicing' }, 'dash-case'],
    ['context', { context: 'Billing' }, 'dash-case'],
  ])('rejects a %s in the wrong case', async (_label, over, message) => {
    expect(String((await go(over)).error)).toContain(message);
  });

  it('refuses an adapter file that already exists for another port, writing nothing', async () => {
    const seed = {
      ...billingSeed(),
      [`${slice}/infrastructure/MemoryInvoiceRepository.ts`]:
        'export class MemoryInvoiceRepository implements Other {}\n',
    };

    const { tree, error } = await go({}, seed);

    expect(String(error)).toContain(
      'MemoryInvoiceRepository.ts already exists for another port',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a token that another port of the slice has already taken', async () => {
    const seed = withModel(
      '| `OrderId` | `next()` | Memory | unique |',
      '| `OrderID` | `next()` | Memory | unique |',
    );
    const first = await go({ name: 'OrderId' }, seed);

    const { tree, error } = await go(
      { name: 'OrderID' },
      after(seed, first.tree),
    );

    expect(String(error)).toContain(
      'ORDER_ID is already taken by another port',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a token already bound to another adapter, writing nothing', async () => {
    const first = await go();
    const seed = edited(
      after(billingSeed(), first.tree),
      `${DOCS}/design/domain-model.md`,
      (c) => c.replace('| Memory | stores', '| @ledger | stores'),
    );

    const { tree, error } = await go({}, seed);

    expect(String(error)).toContain(
      'INVOICE_REPOSITORY is already provided by MemoryInvoiceRepository',
    );
    expect([...tree.keys()]).toEqual([]);
  });
});

describe('hex-driven-port: re-runs', () => {
  it.each([['InvoiceRepository'], ['LedgerGateway']])(
    'writes nothing on a second run of %s',
    async (name) => {
      const first = await go({ name });
      const second = await go({ name }, after(billingSeed(), first.tree));

      expect(second.error).toBeUndefined();
      expect([...second.tree.keys()]).toEqual([]);
    },
  );

  it('leaves a token alone once hex-postgres-adapter switched it to a factory', async () => {
    const first = await go();
    const seed = edited(
      after(billingSeed(), first.tree),
      compositionPath,
      (c) =>
        c.replace(
          /useClass: MemoryInvoiceRepository/,
          'useFactory: () => new MemoryInvoiceRepository()',
        ),
    );

    const { tree, error } = await go({}, seed);

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([]);
  });

  it('keeps an adapter and a port that were filled in by hand', async () => {
    const first = await go();
    const seed = after(billingSeed(), first.tree);
    const adapter = `${slice}/infrastructure/MemoryInvoiceRepository.ts`;
    const port = `${slice}/domain/driven-ports/InvoiceRepository.ts`;
    const handWritten = {
      ...seed,
      [adapter]: `${seed[adapter] ?? ''}// implemented\n`,
      [port]: `${seed[port] ?? ''}// declared\n`,
    };

    const { tree, error } = await go({}, handWritten);

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([]);
  });
});
