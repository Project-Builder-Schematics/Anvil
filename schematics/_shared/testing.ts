// The schematic test harness and the fixtures the schematic tests share: a miniature workspace,
// a hand-written domain model, and the billing lib as the backend schematics leave it.

import { runFactoryForTest, type ChildSchematic } from '@pbuilder/sdk/testing';
import { format } from 'prettier';

/**
 * Runs a factory in memory against `seed`, with its schema validated and its templates anchored
 * on the schematic's folder. Created files come back rendered as the engine renders them; a file a
 * dialect edited comes back prettier-formatted, as after the `prettier --write` step the skill
 * asks for.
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
    {
      seed,
      packageDir: `${import.meta.dir}/../${schematic}`,
      children,
      render: true,
    },
  );
  const tree = new Map(result.tree);
  for (const batch of result.emitted) {
    for (const directive of batch.instructions) {
      if (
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
  fix?: { schematic: string; inputs?: Record<string, unknown> };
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
  'apps/api/project.json': '{}',
  'apps/web/project.json': '{}',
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

## Use cases

| Use case | Command | Result | Driven ports | Feature |
| --- | --- | --- | --- | --- |
| \`IssueInvoice\` | \`{ customerId }\` | \`{ invoiceId }\` | \`InvoiceRepository\`, \`Clock\` | [issue-invoice.feature](../rules/issue-invoice.feature) |
| \`VoidInvoice\` | \`{ invoiceId }\` | \`{ voided }\` | \`InvoiceRepository\` | [void-invoice.feature](../rules/void-invoice.feature) |

## Driven ports

| Port | Answers | Adapter today | Contract |
| --- | --- | --- | --- |
| \`InvoiceRepository\` | \`byId(id) → Invoice \\| null\` | Memory | stores what it is given |
| \`Clock\` | \`now() → Date\` | Memory | monotonic |
| \`LedgerGateway\` | \`post(entry)\` | @ledger | posts once |

## Driving adapters

| Route | Use case | Answers | Caller |
| --- | --- | --- | --- |
| \`POST /invoices\` | \`IssueInvoice\` | 201 · 422 BI-1 | token |
| \`DELETE /invoices/:invoiceId\` | \`VoidInvoice\` | 204 | token |
`;

/** A `Rule:` block as the docs write it: status tag, Source line and sentence, no scenarios. */
export const ruleBlock = (
  id: string,
  sentence: string,
  status: 'decided' | 'assumed' = 'decided',
): string =>
  `  @${status}\n  Rule: ${id} Rule ${id}\n    Source: ${status}\n    ${sentence}\n`;

export const issueFeature = `@api
Feature: Issue invoice

${ruleBlock('BI-1', 'An invoice without lines is rejected with `LINES_REQUIRED`.')}
    Scenario: no lines
      Given customer "acme" without lines
      When "usr-7" issues the invoice
      Then the failure is "LINES_REQUIRED"

${ruleBlock('BI-2', 'An invoice for an unknown customer is rejected with `CUSTOMER_UNKNOWN`.', 'assumed')}`;

export const voidFeature = `@api
Feature: Void invoice

  Scenario: void
    Given an issued invoice
    When "usr-7" voids the invoice
    Then the failure is "NONE"
`;

export const invoicingDocs: Record<string, string> = {
  'docs/billing/README.md':
    '# Billing\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| [invoicing](invoicing/design/domain-model.md) | invoices |\n| [payouts](payouts/design/domain-model.md) | payouts |\n\n## Context map\n\n| Depends on | Relationship |\n| --- | --- |\n| ledger | conformist |\n',
  'docs/billing/glossary.md': '# Billing — glossary\n\n**Invoice.** A bill.\n',
  [`${DOCS}/design/domain-model.md`]: invoicingModel,
  [`${DOCS}/rules/issue-invoice.feature`]: issueFeature,
  [`${DOCS}/rules/void-invoice.feature`]: voidFeature,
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
