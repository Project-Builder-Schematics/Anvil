import { describe, expect, it } from 'bun:test';
import {
  after,
  billingLib,
  billingSeed,
  flat,
  invoicingDocs,
  invoicingSlice,
  LIB,
  runSchematic,
  without,
  workspace,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const go = (seed = freshSeed(), over: Record<string, unknown> = {}) =>
  runSchematic(
    factory,
    'hex-slice',
    { context: 'billing', slice: 'invoicing', ...over },
    seed,
  );

/** Docs and lib exist, the invoicing slice does not. */
const freshSeed = (): Record<string, string> => ({
  ...workspace,
  ...invoicingDocs,
  ...billingLib,
});

const ERRORS = `export const INVOICING_ERROR = {
  LINES_REQUIRED: 'billing.lines_required',
  CUSTOMER_UNKNOWN: 'billing.customer_unknown',
} as const;

export type InvoicingErrorCode = keyof typeof INVOICING_ERROR;

export class InvoicingError extends Error {
  constructor(readonly code: InvoicingErrorCode) {
    super(INVOICING_ERROR[code]);
    this.name = 'InvoicingError';
  }
}
`;

describe('hex-slice', () => {
  it('writes the slice module and its domain errors under the slice folder', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect(tree.get(`${LIB}/src/invoicing/composition.ts`)).toBe(
      "import { Module } from '@nestjs/common';\n\n@Module({})\nexport class InvoicingModule {}\n",
    );
    expect(tree.get(`${LIB}/src/invoicing/domain/errors.ts`)).toBe(ERRORS);
  });

  it('keeps the slice rings with a placeholder each', async () => {
    const { tree } = await go();

    for (const ring of [
      'domain/driven-ports',
      'application',
      'infrastructure',
    ]) {
      expect(tree.get(`${LIB}/src/invoicing/${ring}/.gitkeep`)).toBe('');
    }
  });

  it('imports the slice module into the context module and exports it', async () => {
    const composition = flat(
      (await go()).tree.get(`${LIB}/src/composition.ts`) ?? '',
    );

    expect(composition).toContain(
      "import { InvoicingModule } from './invoicing/composition';",
    );
    expect(composition).toContain(
      '@Module({ imports: [InvoicingModule], exports: [InvoicingModule] })',
    );
  });

  it('writes nothing but the lib module and the slice files', async () => {
    const { tree } = await go();

    expect([...tree.keys()].sort()).toEqual(
      [
        `${LIB}/src/composition.ts`,
        `${LIB}/src/invoicing/application/.gitkeep`,
        `${LIB}/src/invoicing/composition.ts`,
        `${LIB}/src/invoicing/domain/driven-ports/.gitkeep`,
        `${LIB}/src/invoicing/domain/errors.ts`,
        `${LIB}/src/invoicing/infrastructure/.gitkeep`,
      ].sort(),
    );
  });

  it('writes an empty error table when the rules name no code', async () => {
    const seed = freshSeed();
    seed['docs/billing/invoicing/design/domain-model.md'] =
      '# Invoicing\n\n## Business rules\n\n| # | Rule | Source |\n| --- | --- | --- |\n| BI-1 | Plain rule. | decided |\n';
    const { tree, error } = await go(seed);

    expect(error).toBeUndefined();
    expect(tree.get(`${LIB}/src/invoicing/domain/errors.ts`)).toBe(
      'export const INVOICING_ERROR = {} as const;\n',
    );
  });

  it('keeps the code in the lib src for a single-subdomain context, leaving the lib module alone', async () => {
    const seed = {
      ...Object.fromEntries(
        Object.entries(freshSeed()).filter(
          ([path]) => !path.startsWith('docs/billing/invoicing/'),
        ),
      ),
      'docs/billing/README.md':
        '# Billing\n\n## Subdomains\n\n| Subdomain | R |\n| --- | --- |\n| [billing](design/domain-model.md) | x |\n',
      'docs/billing/design/domain-model.md':
        '# Billing — domain model\n\n## Business rules\n\n| # | Rule | Source |\n| --- | --- | --- |\n| BI-1 | Rejected with `BILL_CLOSED`. | decided |\n',
    };
    const { tree, error } = await go(seed, { slice: 'billing' });

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([`${LIB}/src/domain/errors.ts`]);
    expect(tree.get(`${LIB}/src/domain/errors.ts`)).toBe(
      `export const BILLING_ERROR = {
  BILL_CLOSED: 'billing.bill_closed',
} as const;

export type BillingErrorCode = keyof typeof BILLING_ERROR;

export class BillingError extends Error {
  constructor(readonly code: BillingErrorCode) {
    super(BILLING_ERROR[code]);
    this.name = 'BillingError';
  }
}
`,
    );
  });

  it('is idempotent: a second run writes nothing', async () => {
    const first = await go();
    const second = await go(after(freshSeed(), first.tree));

    expect(second.error).toBeUndefined();
    expect([...second.tree.keys()]).toEqual([]);
  });

  it('treats an existing errors.ts as an existing slice', async () => {
    const { tree, error } = await go(billingSeed());

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toEqual([]);
    expect(Object.keys(invoicingSlice)).toContain(
      `${LIB}/src/invoicing/domain/errors.ts`,
    );
  });

  it('refuses a slice whose docs are not written yet, writing nothing', async () => {
    const { tree, error } = await go(freshSeed(), { slice: 'payouts' });

    expect(String(error)).toContain('write the docs first: hex-context-docs');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a context whose lib does not exist, writing nothing', async () => {
    const seed = without(freshSeed(), `${LIB}/src/index.ts`);
    const { tree, error } = await go(seed);

    expect(String(error)).toContain(
      'create the context first: hex-bounded-context --context=billing',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('rejects names that are not dash-case', async () => {
    const { error } = await go(freshSeed(), { slice: 'Invoicing' });

    expect(String(error)).toContain('dash-case');
  });
});
