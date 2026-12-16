import { describe, expect, it } from 'bun:test';
import { format } from 'prettier';
import {
  after,
  billingSeed,
  DOCS,
  flat,
  LIB,
  runSchematic,
  without,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const slice = `${LIB}/src/invoicing`;
const compositionPath = `${slice}/composition.ts`;
const portPath = `${slice}/domain/driven-ports/InvoiceRepository.ts`;
const adapterPath = `${slice}/infrastructure/PostgresInvoiceRepository.ts`;
const specPath = `${slice}/infrastructure/InvoiceRepository.spec.ts`;
const sqlDir = `${LIB}/sql`;

const port = `import type { Invoice } from '../Invoice';
import type { Money } from '../Money';

export interface InvoiceRepository {
  byId(id: string): Promise<Invoice | null>;
  /** In the order they were saved. */
  save(invoice: Invoice, total?: Money): Promise<void>;
  count(): Promise<number>;
}

export const INVOICE_REPOSITORY = Symbol('InvoiceRepository');
`;

const composition = `import { Module } from '@nestjs/common';
import { INVOICE_REPOSITORY } from './domain/driven-ports/InvoiceRepository';
import { MemoryInvoiceRepository } from './infrastructure/MemoryInvoiceRepository';

@Module({
  providers: [
    { provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository },
  ],
})
export class InvoicingModule {}
`;

const seed = (over: Record<string, string> = {}): Record<string, string> =>
  billingSeed({
    'package.json': '{ "dependencies": { "pg": "8.23.1" } }\n',
    [portPath]: port,
    [compositionPath]: composition,
    ...over,
  });

const go = (
  over: Record<string, unknown> = {},
  from: Record<string, string> = seed(),
) =>
  runSchematic(
    factory,
    'hex-postgres-adapter',
    {
      context: 'billing',
      slice: 'invoicing',
      port: 'InvoiceRepository',
      table: 'invoices',
      ...over,
    },
    from,
  );

const edited = (
  from: Record<string, string>,
  file: string,
  edit: (content: string) => string,
): Record<string, string> => ({ ...from, [file]: edit(from[file] ?? '') });

describe('hex-postgres-adapter: the sql file', () => {
  it('writes version 0001 for a lib with no sql yet', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect(tree.get(`${sqlDir}/0001-invoices.sql`)).toBe(
      `-- InvoiceRepository (${DOCS}/design/domain-model.md): columns and indexes are written by hand.
CREATE TABLE IF NOT EXISTS invoices (
  seq bigserial PRIMARY KEY
);
`,
    );
  });

  it('takes the next version after the lib files and dashes the table name', async () => {
    const { tree } = await go(
      { table: 'invoice_lines' },
      seed({
        [`${sqlDir}/0001-invoices.sql`]:
          'CREATE TABLE IF NOT EXISTS invoices (seq bigserial PRIMARY KEY);\n',
        [`${sqlDir}/0007-payouts.sql`]:
          'CREATE TABLE IF NOT EXISTS payouts (seq bigserial PRIMARY KEY);\n',
      }),
    );

    expect(tree.has(`${sqlDir}/0008-invoice-lines.sql`)).toBe(true);
  });

  it('writes no sql when a file of the lib already creates the table', async () => {
    const { tree } = await go(
      {},
      seed({
        [`${sqlDir}/0001-ledger.sql`]:
          '-- by hand\nCREATE TABLE IF NOT EXISTS invoices (\n  seq bigserial PRIMARY KEY,\n  id text\n);\n',
      }),
    );

    expect([...tree.keys()].filter((path) => path.endsWith('.sql'))).toEqual(
      [],
    );
  });
});

describe('hex-postgres-adapter: the adapter', () => {
  it('writes a pg class with one not-implemented stub per port method', async () => {
    const { tree } = await go();

    expect(tree.get(adapterPath)).toBe(
      `/* eslint-disable @typescript-eslint/no-unused-vars -- stubs: the SQL comes from the contract */
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import type { Invoice } from '../domain/Invoice';
import type { Money } from '../domain/Money';
import type { InvoiceRepository } from '../domain/driven-ports/InvoiceRepository';

@Injectable()
export class PostgresInvoiceRepository implements InvoiceRepository, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  byId(id: string): Promise<Invoice | null> {
    return Promise.reject(new Error('PostgresInvoiceRepository.byId is not implemented'));
  }

  save(invoice: Invoice, total?: Money): Promise<void> {
    return Promise.reject(new Error('PostgresInvoiceRepository.save is not implemented'));
  }

  count(): Promise<number> {
    return Promise.reject(new Error('PostgresInvoiceRepository.count is not implemented'));
  }

  onModuleDestroy() {
    return this.pool.end();
  }
}
`,
    );
  });

  it('imports only what the methods reference and keeps package imports as they are', async () => {
    const { tree } = await go(
      {},
      seed({
        [portPath]: `import type { Invoice } from '../Invoice';
import type { Unused } from '../Unused';
import type { Id } from '@anvil/shared-kernel';

export interface InvoiceRepository {
  byId(id: Id): Promise<Invoice | null>;
}
`,
      }),
    );
    const source = tree.get(adapterPath) ?? '';

    expect(source).toContain("import type { Id } from '@anvil/shared-kernel';");
    expect(source).toContain(
      "import type { Invoice } from '../domain/Invoice';",
    );
    expect(source).not.toContain('Unused');
  });

  it('writes no lint pragma when no method has parameters', async () => {
    const { tree } = await go(
      {},
      seed({
        [portPath]: `export interface InvoiceRepository {\n  count(): Promise<number>;\n}\n`,
      }),
    );

    expect(tree.get(adapterPath)).toStartWith(
      "import { Injectable, type OnModuleDestroy } from '@nestjs/common';",
    );
  });

  it('refuses a method that does not return a Promise', async () => {
    const { tree, error } = await go(
      {},
      seed({
        [portPath]: `export interface InvoiceRepository {\n  now(): Date;\n}\n`,
      }),
    );

    expect(String(error)).toContain(
      'InvoiceRepository.now must declare a Promise<…> return type',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('leaves a hand-edited adapter alone', async () => {
    const handWritten = `export class PostgresInvoiceRepository implements InvoiceRepository {}\n// by hand\n`;
    const { tree, error } = await go({}, seed({ [adapterPath]: handWritten }));

    expect(error).toBeUndefined();
    expect(tree.has(adapterPath)).toBe(false);
  });

  it('refuses an adapter file that implements another port, writing nothing', async () => {
    const { tree, error } = await go(
      {},
      seed({ [adapterPath]: 'export class PostgresInvoiceRepository {}\n' }),
    );

    expect(String(error)).toContain(
      'PostgresInvoiceRepository.ts already exists for another port',
    );
    expect([...tree.keys()]).toEqual([]);
  });
});

describe('hex-postgres-adapter: the contract spec', () => {
  it('runs Memory always and Postgres when DATABASE_URL is set, red until the cases are written', async () => {
    const { tree } = await go();

    expect(tree.get(specPath)).toBe(
      `/* eslint-disable @typescript-eslint/no-unused-vars -- placeholder until the contract cases use the repository */
import type { InvoiceRepository } from '../domain/driven-ports/InvoiceRepository';
import { MemoryInvoiceRepository } from './MemoryInvoiceRepository';
import { PostgresInvoiceRepository } from './PostgresInvoiceRepository';

// The Contract column of InvoiceRepository in ${DOCS}/design/domain-model.md. Postgres runs against
// the worktree database when DATABASE_URL is set (\`bun run dev:status\` prints its name).
const url = process.env['DATABASE_URL'];
const postgres = url ? new PostgresInvoiceRepository(url) : undefined;
afterAll(() => postgres?.onModuleDestroy());

describe.each([
  ['MemoryInvoiceRepository', new MemoryInvoiceRepository()],
  ...(postgres ? [['PostgresInvoiceRepository', postgres] as const] : []),
] as [string, InvoiceRepository][])('%s', (_name, _repository) => {
  it('keeps the contract', () => {
    throw new Error('contract not written: stores what it is given');
  });
});
`,
    );
  });

  it('quotes the Contract cell verbatim, apostrophes and backslashes included', async () => {
    const { tree } = await go(
      {},
      edited(seed(), `${DOCS}/design/domain-model.md`, (c) =>
        c.replace('stores what it is given', "it's kept: a \\\\ b"),
      ),
    );

    expect(tree.get(specPath)).toContain(
      "throw new Error('contract not written: it\\'s kept: a \\\\\\\\ b');",
    );
  });

  it('keeps a spec that already exists', async () => {
    const { tree } = await go({}, seed({ [specPath]: '// by hand\n' }));

    expect(tree.has(specPath)).toBe(false);
  });
});

describe('hex-postgres-adapter: composition', () => {
  it('replaces the Memory provider with the DATABASE_URL switch', async () => {
    const { tree } = await go();
    const source = tree.get(compositionPath) ?? '';

    expect(source).toContain(
      "import { PostgresInvoiceRepository } from './infrastructure/PostgresInvoiceRepository';",
    );
    expect(source).toContain(
      "import { MemoryInvoiceRepository } from './infrastructure/MemoryInvoiceRepository';",
    );
    expect(source).not.toContain('useClass');
    expect(source).toMatch(
      /^\s*\/\/ Postgres when the dev stack gives a database, memory otherwise\.$/m,
    );
    expect(flat(source)).toContain(
      "{ provide: INVOICE_REPOSITORY, // Postgres when the dev stack gives a database, memory otherwise. useFactory: () => { const url = process.env['DATABASE_URL']; return url ? new PostgresInvoiceRepository(url) : new MemoryInvoiceRepository(); } }",
    );
  });

  it('keeps the other providers of the module', async () => {
    const { tree } = await go(
      {},
      edited(seed(), compositionPath, (c) =>
        c.replace(
          '  ],',
          '    { provide: CLOCK, useClass: MemoryClock },\n  ],',
        ),
      ),
    );

    expect(tree.get(compositionPath)).toContain(
      'provide: CLOCK, useClass: MemoryClock',
    );
  });

  it('changes nothing when the token already uses the Postgres factory', async () => {
    const first = await go();
    const second = await go({ table: 'invoices' }, after(seed(), first.tree));

    expect(second.tree.has(compositionPath)).toBe(false);
  });

  it('refuses a token bound to another adapter, writing nothing', async () => {
    const { tree, error } = await go(
      {},
      edited(seed(), compositionPath, (c) =>
        c.replaceAll('MemoryInvoiceRepository', 'LedgerInvoiceRepository'),
      ),
    );

    expect(String(error)).toContain(
      'INVOICE_REPOSITORY is bound to LedgerInvoiceRepository in',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a token with no provider', async () => {
    const { error } = await go(
      {},
      edited(seed(), compositionPath, (c) =>
        c.replace(
          '{ provide: INVOICE_REPOSITORY, useClass: MemoryInvoiceRepository }',
          '',
        ),
      ),
    );

    expect(String(error)).toContain('INVOICE_REPOSITORY has no provider in');
  });
});

describe('hex-postgres-adapter: refusals', () => {
  const nothingWritten = async (
    over: Record<string, unknown>,
    from: Record<string, string>,
    message: string,
  ) => {
    const { tree, error } = await go(over, from);

    expect(String(error)).toContain(message);
    expect([...tree.keys()]).toEqual([]);
  };

  it('refuses a workspace without pg', async () => {
    await nothingWritten(
      {},
      seed({ 'package.json': '{ "dependencies": {} }\n' }),
      'add pg first (ADR 0008)',
    );
  });

  it('accepts pg among the dev dependencies', async () => {
    const { error } = await go(
      {},
      seed({ 'package.json': '{ "devDependencies": { "pg": "8.23.1" } }\n' }),
    );

    expect(error).toBeUndefined();
  });

  it('refuses a port that has no row in the Driven ports table', async () => {
    await nothingWritten(
      { port: 'Unlisted' },
      seed(),
      'Unlisted has no row in the Driven ports table',
    );
  });

  it('refuses a port whose adapter is another context', async () => {
    await nothingWritten(
      { port: 'LedgerGateway' },
      seed(),
      'LedgerGateway is not a Memory port',
    );
  });

  it('refuses a port file that is missing', async () => {
    await nothingWritten(
      {},
      without(seed(), portPath),
      'run hex-driven-port --context=billing --slice=invoicing --name=InvoiceRepository first',
    );
  });

  it('refuses a port file that declares no such interface', async () => {
    await nothingWritten(
      {},
      seed({ [portPath]: 'export interface Other {}\n' }),
      'declares no interface InvoiceRepository',
    );
  });

  it('refuses a slice with no composition', async () => {
    await nothingWritten(
      {},
      without(seed(), compositionPath),
      'create the slice first',
    );
  });

  it('refuses a slice with no domain model', async () => {
    await nothingWritten(
      {},
      without(seed(), `${DOCS}/design/domain-model.md`),
      'has no domain model',
    );
  });

  it.each([
    ['port', { port: 'invoiceRepository' }, 'PascalCase'],
    ['table', { table: 'Invoices' }, 'snake_case'],
    ['table', { table: 'invoice-lines' }, 'snake_case'],
    ['slice', { slice: 'Invoicing' }, 'dash-case'],
    ['context', { context: 'Billing' }, 'dash-case'],
  ])('rejects a %s in the wrong case', async (_label, over, message) => {
    expect(String((await go(over)).error)).toContain(message);
  });
});

describe('hex-postgres-adapter: re-runs', () => {
  it('writes nothing on a second run', async () => {
    const first = await go();
    const second = await go({}, after(seed(), first.tree));

    expect(second.error).toBeUndefined();
    expect([...second.tree.keys()]).toEqual([]);
  });
});

// The reviews context of Anvil, as commit 426a575 hand-wrote its Postgres adapter: the generator
// is extracted from that copy, so the skeleton it writes must have the same shape.
describe('hex-postgres-adapter: the hand-written reviews copy', () => {
  const reviewsPort = `import type { Review } from '../Review';

export interface ReviewRepository {
  byOrderAndProduct(orderId: string, productId: string): Promise<Review | null>;
  save(review: Review): Promise<void>;
  /** In the order \`save\` stored them; \`[]\` for a product with none. */
  forProduct(productId: string): Promise<Review[]>;
}

export const REVIEW_REPOSITORY = Symbol('ReviewRepository');
`;
  const reviewsComposition = `import { Module } from '@nestjs/common';
import { REVIEW_REPOSITORY } from './domain/driven-ports/ReviewRepository';
import { MemoryReviewRepository } from './infrastructure/MemoryReviewRepository';
import { PAID_ORDERS } from './domain/driven-ports/PaidOrders';
import { OrderingPaidOrders } from './infrastructure/OrderingPaidOrders';
import { OrderingModule } from '@anvil/api-ordering';

@Module({
  providers: [
    { provide: REVIEW_REPOSITORY, useClass: MemoryReviewRepository },
    { provide: PAID_ORDERS, useClass: OrderingPaidOrders },
  ],
  imports: [OrderingModule],
})
export class ReviewsModule {}
`;
  const contract =
    "`forProduct` returns a product's reviews in the order `save` stored them, `[]` for a product with none. `byOrderAndProduct` returns what `save` stored for that pair, or `null`.";
  const reviews: Record<string, string> = {
    'package.json': '{ "dependencies": { "pg": "8.23.1" } }\n',
    'docs/reviews/README.md':
      '# Reviews\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| [reviews](design/domain-model.md) | reviews |\n',
    'docs/reviews/design/domain-model.md': `# Reviews — domain model

## Driven ports

| Port | Answers | Adapter today | Contract |
| --- | --- | --- | --- |
| \`ReviewRepository\` | \`forProduct(productId) → Review[]\` | Memory: a process-local list, lost on restart. | ${contract} |
| \`PaidOrders\` | \`orderOf(orderId)\` | @ordering: \`GET_ORDER\` of its barrel, conformist. | \`null\` means ordering does not know the order. |
`,
    'libs/api/reviews/src/domain/driven-ports/ReviewRepository.ts': reviewsPort,
    'libs/api/reviews/src/composition.ts': reviewsComposition,
  };

  // prettier wraps long signatures; compare them on one line
  const unwrapped = (text: string): string =>
    flat(text).replace(/\( /g, '(').replace(/,? \)/g, ')');

  const run = () =>
    runSchematic(
      factory,
      'hex-postgres-adapter',
      {
        context: 'reviews',
        slice: 'reviews',
        port: 'ReviewRepository',
        table: 'reviews',
      },
      reviews,
    );

  it('generates the class shape of PostgresReviewRepository', async () => {
    const { tree, error } = await run();
    expect(error).toBeUndefined();
    const source = unwrapped(
      await format(
        tree.get(
          'libs/api/reviews/src/infrastructure/PostgresReviewRepository.ts',
        ) ?? '',
        { parser: 'typescript', singleQuote: true },
      ),
    );

    for (const real of [
      "import { Injectable, type OnModuleDestroy } from '@nestjs/common';",
      "import { Pool } from 'pg';",
      "import type { ReviewRepository } from '../domain/driven-ports/ReviewRepository';",
      '@Injectable() export class PostgresReviewRepository implements ReviewRepository, OnModuleDestroy {',
      'private readonly pool: Pool;',
      'constructor(databaseUrl: string) { this.pool = new Pool({ connectionString: databaseUrl }); }',
      'onModuleDestroy() { return this.pool.end(); }',
    ])
      expect(source).toContain(real);
    // The real copy imports Review as a value because its method bodies call Review.write.
    expect(source).toContain("import type { Review } from '../domain/Review';");
    for (const signature of [
      'byOrderAndProduct(orderId: string, productId: string): Promise<Review | null> {',
      'save(review: Review): Promise<void> {',
      'forProduct(productId: string): Promise<Review[]> {',
    ])
      expect(source).toContain(signature);
  });

  it('writes the version file, the contract spec and the factory switch of the real copy', async () => {
    const { tree } = await run();

    expect(tree.get('libs/api/reviews/sql/0001-reviews.sql')).toContain(
      'CREATE TABLE IF NOT EXISTS reviews (\n  seq bigserial PRIMARY KEY\n);',
    );
    expect(
      tree.get('libs/api/reviews/src/infrastructure/ReviewRepository.spec.ts'),
    ).toContain(
      `contract not written: ${contract.replaceAll('`', '').replaceAll("'", "\\'")}`,
    );
    expect(
      flat(tree.get('libs/api/reviews/src/composition.ts') ?? ''),
    ).toContain(
      "useFactory: () => { const url = process.env['DATABASE_URL']; return url ? new PostgresReviewRepository(url) : new MemoryReviewRepository(); } },",
    );
    expect(tree.get('libs/api/reviews/src/composition.ts')).toContain(
      'provide: PAID_ORDERS, useClass: OrderingPaidOrders',
    );
  });
});
