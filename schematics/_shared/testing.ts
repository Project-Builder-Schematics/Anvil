// The schematic test harness and the fixtures the schematic tests share: a miniature workspace,
// a hand-written domain model, and the billing lib as the backend schematics leave it.

import { runFactoryForTest, type ChildSchematic } from '@pbuilder/sdk/testing';
import { format } from 'prettier';
import { render } from './render.ts';

/**
 * Runs a factory in memory against `seed`, with its schema validated and its templates anchored
 * on the schematic's folder. `runFactoryForTest` keeps templates raw, so every created file is
 * rendered here as the engine renders it; a file a dialect edited comes back prettier-formatted,
 * as after the `prettier --write` step the skill asks for.
 */
export const runSchematic = async (
  factory: (input: never) => unknown,
  schematic: string,
  input: Record<string, unknown>,
  seed: Record<string, string> = {},
  children: Record<string, ChildSchematic> = {},
) => {
  const result = await runFactoryForTest(
    factory as (input: Record<string, unknown>) => unknown,
    input,
    { seed, packageDir: `${import.meta.dir}/../${schematic}`, children },
  );
  const tree = new Map(result.tree);
  for (const batch of result.emitted) {
    for (const directive of batch.instructions) {
      if (directive.op === 'create') {
        const { pathTemplate, template, options } = directive.create;
        const values = (options ?? {}) as Record<string, unknown>;
        const path = render(pathTemplate, values);
        if (path !== pathTemplate) tree.delete(pathTemplate);
        tree.set(path, render(template, values));
      } else if (
        directive.op === 'modify' &&
        /\.(ts|mjs)$/.test(directive.modify.path)
      ) {
        const { path } = directive.modify;
        const content = tree.get(path);
        if (content !== undefined)
          tree.set(
            path,
            await format(content, { parser: 'typescript', singleQuote: true }),
          );
      }
    }
  }
  return { tree, error: result.error };
};

/** Runs an evaluation against `seed` and returns its findings, or throws when the run failed. */
export const evaluate = async (
  factory: (input: never) => unknown,
  schematic: string,
  seed: Record<string, string>,
  input: Record<string, unknown> = {},
) => {
  const result = await runFactoryForTest(
    factory as (input: Record<string, unknown>) => unknown,
    input,
    {
      seed,
      packageDir: `${import.meta.dir}/../${schematic}`,
      role: 'evaluation',
      name: `default:${schematic}`,
    },
  );
  throwIfFailed(result);
  return (result.result as { items: Finding[] }).items;
};

export type Finding = {
  rule: string;
  message: string;
  severity: 'error' | 'warning';
  path?: string;
  range?: { start: { line: number; column: number } };
  source?: string;
};

export const throwIfFailed = (result: { error?: unknown }): void => {
  if (result.error)
    throw result.error instanceof Error
      ? result.error
      : new Error(`the run failed: ${JSON.stringify(result.error)}`);
};

/** The workspace after a run: the seed with the committed writes laid over it. */
export const after = (
  seed: Record<string, string>,
  tree: ReadonlyMap<string, string>,
): Record<string, string> => ({ ...seed, ...Object.fromEntries(tree) });

export const without = (
  seed: Record<string, string>,
  ...paths: string[]
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(seed).filter(([path]) => !paths.includes(path)),
  );

/** A source on one line, trailing commas in braces and brackets dropped, so an assertion does not depend on where prettier wrapped it. */
export const flat = (source: string): string =>
  source.replace(/\s+/g, ' ').replace(/, ([}\]])/g, ' $1');

export const workspace: Record<string, string> = {
  'tsconfig.base.json': `{
  "compilerOptions": {
    "strict": true,
    "paths": {
      "@anvil/api-ledger": ["./libs/api/ledger/src/index.ts"],
      "@anvil/api-billing": ["./libs/api/billing/src/index.ts"]
    }
  }
}
`,
  'eslint.config.mjs': `const contexts = [
  'ledger',
  'billing',
];
const contextRelations = [];
`,
  'apps/api/src/app/app.module.ts': `import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

@Module({
  controllers: [HealthController],
})
export class AppModule {}
`,
};

export const LIB = 'libs/api/billing';
export const DOCS = 'docs/billing/invoicing';

/** A hand-written domain model for the nested `invoicing` subdomain of `billing`. */
export const invoicingModel = `# Invoicing — domain model

## Business rules

| # | Rule | Source |
| --- | --- | --- |
| 1 | An invoice without lines is rejected with \`LINES_REQUIRED\`. | decided |
| 2 | An invoice for an unknown customer is rejected with \`CUSTOMER_UNKNOWN\`. | assumed |

## Use cases

| Use case | Command | Result | Driven ports | Feature |
| --- | --- | --- | --- | --- |
| \`IssueInvoice\` | \`{ customerId }\` | \`{ invoiceId }\` | \`InvoiceRepository\`, \`Clock\` | [issue-invoice.feature](issue-invoice.feature) |
| \`VoidInvoice\` | \`{ invoiceId }\` | \`{ voided }\` | \`InvoiceRepository\` | [void-invoice.feature](void-invoice.feature) |

## Driven ports

| Port | Answers | Adapter today | Contract |
| --- | --- | --- | --- |
| \`InvoiceRepository\` | \`byId(id) → Invoice \\| null\` | Memory | stores what it is given |
| \`Clock\` | \`now() → Date\` | Memory | monotonic |
| \`LedgerGateway\` | \`post(entry)\` | @ledger | posts once |

## Driving adapters

| Route | Use case | Answers | Caller |
| --- | --- | --- | --- |
| \`POST /invoices\` | \`IssueInvoice\` | 201 · 422 rule 1 | token |
| \`DELETE /invoices/:invoiceId\` | \`VoidInvoice\` | 204 | token |
`;

export const issueFeature = `Feature: Issue invoice

  Rule: an invoice needs lines

    Scenario: no lines
      Given customer "acme" without lines
      When "usr-7" issues the invoice
      Then the failure is "LINES_REQUIRED"
`;

export const voidFeature = `Feature: Void invoice

  Scenario: void
    Given an issued invoice
    When "usr-7" voids the invoice
    Then the failure is "NONE"
`;

export const invoicingDocs: Record<string, string> = {
  'docs/billing/README.md':
    '# Billing\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| [invoicing](invoicing/domain-model.md) | invoices |\n| [payouts](payouts/domain-model.md) | payouts |\n\n## Context map\n\n| Depends on | Relationship |\n| --- | --- |\n| ledger | conformist |\n',
  'docs/billing/glossary.md': '# Billing — glossary\n\n**Invoice.** A bill.\n',
  [`${DOCS}/domain-model.md`]: invoicingModel,
  [`${DOCS}/issue-invoice.feature`]: issueFeature,
  [`${DOCS}/void-invoice.feature`]: voidFeature,
};

/** The billing lib as hex-bounded-context creates it: a context with several subdomains. */
export const billingLib: Record<string, string> = {
  [`${LIB}/src/composition.ts`]: `import { Module } from '@nestjs/common';

@Module({})
export class BillingModule {}
`,
  [`${LIB}/src/index.ts`]: `export { BillingModule } from './composition';\n`,
};

/** The invoicing slice as hex-slice creates it inside the billing lib. */
export const invoicingSlice: Record<string, string> = {
  [`${LIB}/src/composition.ts`]: `import { Module } from '@nestjs/common';
import { InvoicingModule } from './invoicing/composition';

@Module({
  imports: [InvoicingModule],
  exports: [InvoicingModule],
})
export class BillingModule {}
`,
  [`${LIB}/src/invoicing/composition.ts`]: `import { Module } from '@nestjs/common';

@Module({})
export class InvoicingModule {}
`,
  [`${LIB}/src/invoicing/domain/errors.ts`]: `export const INVOICING_ERROR = {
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
`,
};

/** The workspace, the billing docs and lib, and the invoicing slice; `over` replaces or adds files. */
export const billingSeed = (
  over: Record<string, string> = {},
): Record<string, string> => ({
  ...workspace,
  ...invoicingDocs,
  ...billingLib,
  ...invoicingSlice,
  ...over,
});
