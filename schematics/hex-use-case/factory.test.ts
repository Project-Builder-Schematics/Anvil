import { describe, expect, it } from 'bun:test';
import {
  after,
  billingSeed,
  DOCS,
  flat,
  LIB,
  runSchematic,
  throwIfFailed,
  without,
  workspace,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const SLICE = `${LIB}/src/invoicing`;

const port = (name: string, token: string): string =>
  `export interface ${name} {}\n\nexport const ${token} = Symbol('${name}');\n`;

const ports: Record<string, string> = {
  [`${SLICE}/domain/driven-ports/InvoiceRepository.ts`]: port(
    'InvoiceRepository',
    'INVOICE_REPOSITORY',
  ),
  [`${SLICE}/domain/driven-ports/Clock.ts`]: port('Clock', 'CLOCK'),
};

const seed = (over: Record<string, string> = {}): Record<string, string> =>
  billingSeed({ ...ports, ...over });

const go = (
  workspaceSeed: Record<string, string> = seed(),
  over: Record<string, unknown> = {},
) =>
  runSchematic(
    factory,
    'hex-use-case',
    { context: 'billing', slice: 'invoicing', name: 'IssueInvoice', ...over },
    workspaceSeed,
  );

const refusal = async (
  workspaceSeed: Record<string, string>,
  over: Record<string, unknown> = {},
): Promise<string> => {
  const { tree, error } = await go(workspaceSeed, over);
  expect([...tree.keys()]).toEqual([]);
  return error instanceof Error ? error.message : JSON.stringify(error);
};

describe('hex-use-case', () => {
  it('writes the use case with its types, token and a factory that is not implemented yet', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect(tree.get(`${SLICE}/application/IssueInvoice.ts`)).toBe(
      `/* eslint-disable @typescript-eslint/no-unused-vars -- stub: the body comes from the feature */
import type { Clock } from '../domain/driven-ports/Clock';
import type { InvoiceRepository } from '../domain/driven-ports/InvoiceRepository';

export type IssueInvoiceCommand = {
  readonly customerId: unknown;
};

export type IssueInvoiceResult = {
  readonly invoiceId: unknown;
};

export type IssueInvoice = (
  command: IssueInvoiceCommand,
) => Promise<IssueInvoiceResult>;

export const ISSUE_INVOICE = Symbol('IssueInvoice');

export const makeIssueInvoice = (invoiceRepository: InvoiceRepository, clock: Clock): IssueInvoice => () =>
  Promise.reject(new Error('IssueInvoice is not implemented'));
`,
    );
  });

  it('writes one pending quickpickle step per distinct phrase of the feature', async () => {
    const steps = (await go()).tree.get(`${SLICE}/steps/IssueInvoice.steps.ts`);

    expect(steps).toContain("import { Given, Then, When } from 'quickpickle';");
    expect(steps).toContain(
      "Given('customer {string} without lines', (_world, arg0: string) => {\n  throw new Error('step not implemented: customer \"acme\" without lines');\n});",
    );
    expect(steps).toContain(
      "When('{string} issues the invoice', (_world, arg0: string) => {\n  throw new Error('step not implemented: \"usr-7\" issues the invoice');\n});",
    );
    expect(steps).toContain(
      "Then('the failure is {string}', (_world, arg0: string) => {\n  throw new Error('step not implemented: the failure is \"LINES_REQUIRED\"');\n});",
    );
  });

  it('skips a phrase a sibling steps file already binds, and writes an empty file when all are bound', async () => {
    const bound = (phrases: string[]): string =>
      phrases.map((p) => `Given('${p}', () => 'skipped');`).join('\n');
    const partial = await go(
      seed({
        [`${SLICE}/steps/VoidInvoice.steps.ts`]: bound([
          'the failure is {string}',
        ]),
      }),
    );
    const steps = partial.tree.get(`${SLICE}/steps/IssueInvoice.steps.ts`);
    expect(steps).not.toContain("'the failure is {string}'");
    expect(steps).toContain('without lines');

    const all = await go(
      seed({
        [`${SLICE}/steps/VoidInvoice.steps.ts`]: bound([
          'customer {string} without lines',
          '{string} issues the invoice',
          'the failure is {string}',
        ]),
      }),
    );
    expect(all.tree.get(`${SLICE}/steps/IssueInvoice.steps.ts`)).toBe(
      'export {};\n',
    );
  });

  it('provides the use case with its port tokens as inject and exports its token', async () => {
    const { tree } = await go();
    const composition = tree.get(`${SLICE}/composition.ts`) ?? '';

    expect(composition).toContain(
      "import { ISSUE_INVOICE, makeIssueInvoice } from './application/IssueInvoice';",
    );
    expect(composition).toContain(
      "import { INVOICE_REPOSITORY } from './domain/driven-ports/InvoiceRepository';",
    );
    expect(composition).toContain(
      "import { CLOCK } from './domain/driven-ports/Clock';",
    );
    expect(flat(composition)).toContain(
      'providers: [ { provide: ISSUE_INVOICE, useFactory: makeIssueInvoice, inject: [INVOICE_REPOSITORY, CLOCK] } ]',
    );
    expect(flat(composition)).toContain('exports: [ISSUE_INVOICE]');
    expect(composition).toContain('export class InvoicingModule {}');
  });

  it('re-exports the token and the types from the context barrel', async () => {
    const index = (await go()).tree.get(`${LIB}/src/index.ts`) ?? '';

    expect(index).toContain("export { BillingModule } from './composition';");
    expect(index).toContain(
      "export { ISSUE_INVOICE } from './invoicing/application/IssueInvoice';",
    );
    expect(flat(index)).toContain(
      "export type { IssueInvoice, IssueInvoiceCommand, IssueInvoiceResult } from './invoicing/application/IssueInvoice';",
    );
  });

  it('adds a second use case beside the first, sharing the port token import', async () => {
    const first = await go();
    const next = after(seed(), first.tree);
    const second = await go(next, { name: 'VoidInvoice' });
    throwIfFailed(second);
    const composition = second.tree.get(`${SLICE}/composition.ts`) ?? '';

    expect(flat(composition)).toContain(
      'provide: ISSUE_INVOICE, useFactory: makeIssueInvoice, inject: [INVOICE_REPOSITORY, CLOCK] }, { provide: VOID_INVOICE, useFactory: makeVoidInvoice, inject: [INVOICE_REPOSITORY] }',
    );
    expect(flat(composition)).toContain(
      'exports: [ISSUE_INVOICE, VOID_INVOICE]',
    );
    expect(composition.match(/INVOICE_REPOSITORY \}/g)).toHaveLength(1);
    expect(second.tree.get(`${LIB}/src/index.ts`)).toContain(
      "export { ISSUE_INVOICE } from './invoicing/application/IssueInvoice';",
    );
    expect(second.tree.get(`${LIB}/src/index.ts`)).toContain(
      "export { VOID_INVOICE } from './invoicing/application/VoidInvoice';",
    );
  });

  it('writes nothing on a re-run, even when the docs changed since', async () => {
    const first = await go();
    const done = after(seed(), first.tree);
    const rerun = await go(done);
    expect(rerun.error).toBeUndefined();
    expect([...rerun.tree.keys()]).toEqual([]);

    const changed = await go({
      ...done,
      [`${DOCS}/design/domain-model.md`]: 'no longer a model',
    });
    expect(changed.error).toBeUndefined();
    expect([...changed.tree.keys()]).toEqual([]);
  });

  it('writes an empty command and result as Record<string, never> and a factory without ports', async () => {
    const model = (seed()[`${DOCS}/design/domain-model.md`] ?? '').replace(
      '| `VoidInvoice` | `{ invoiceId }` | `{ voided }` | `InvoiceRepository` |',
      '| `VoidInvoice` | `{}` | `{}` | |',
    );
    const { tree, error } = await go(
      seed({ [`${DOCS}/design/domain-model.md`]: model }),
      {
        name: 'VoidInvoice',
      },
    );

    expect(error).toBeUndefined();
    const source = tree.get(`${SLICE}/application/VoidInvoice.ts`) ?? '';
    expect(source).toContain(
      'export type VoidInvoiceCommand = Record<string, never>;',
    );
    expect(source).toContain(
      'export type VoidInvoiceResult = Record<string, never>;',
    );
    expect(source).toContain(
      'export const makeVoidInvoice = (): VoidInvoice =>',
    );
    expect(source).not.toContain('eslint-disable');
    expect(flat(tree.get(`${SLICE}/composition.ts`) ?? '')).toContain(
      'useFactory: makeVoidInvoice, inject: []',
    );
  });

  it('looks under rules/ for the feature of a row that links none', async () => {
    const model = (seed()[`${DOCS}/design/domain-model.md`] ?? '').replace(
      '[issue-invoice.feature](../rules/issue-invoice.feature)',
      '',
    );
    const { tree, error } = await go(
      seed({ [`${DOCS}/design/domain-model.md`]: model }),
    );

    throwIfFailed({ error });
    expect(tree.has(`${SLICE}/steps/IssueInvoice.steps.ts`)).toBe(true);
  });

  it('keeps everything in the lib src for a single-subdomain context', async () => {
    const inline = {
      ...without(
        seed(),
        ...Object.keys(seed()).filter(
          (path) =>
            path.startsWith('docs/billing/invoicing/') ||
            path.startsWith(SLICE),
        ),
      ),
      'docs/billing/README.md':
        '# Billing\n\n## Subdomains\n\n| Subdomain | R |\n| --- | --- |\n| [billing](design/domain-model.md) | x |\n',
      'docs/billing/design/domain-model.md':
        seed()[`${DOCS}/design/domain-model.md`] ?? '',
      'docs/billing/rules/issue-invoice.feature':
        seed()[`${DOCS}/rules/issue-invoice.feature`] ?? '',
      [`${LIB}/src/composition.ts`]: `import { Module } from '@nestjs/common';\n\n@Module({})\nexport class BillingModule {}\n`,
      [`${LIB}/src/domain/driven-ports/InvoiceRepository.ts`]: port(
        'InvoiceRepository',
        'INVOICE_REPOSITORY',
      ),
      [`${LIB}/src/domain/driven-ports/Clock.ts`]: port('Clock', 'CLOCK'),
    };
    const { tree, error } = await go(inline, { slice: 'billing' });
    throwIfFailed({ error });

    expect([...tree.keys()].sort()).toEqual([
      `${LIB}/src/application/IssueInvoice.ts`,
      `${LIB}/src/composition.ts`,
      `${LIB}/src/index.ts`,
      `${LIB}/src/steps/IssueInvoice.steps.ts`,
    ]);
    expect(tree.get(`${LIB}/src/composition.ts`)).toContain(
      "from './application/IssueInvoice'",
    );
    expect(tree.get(`${LIB}/src/index.ts`)).toContain(
      "export { ISSUE_INVOICE } from './application/IssueInvoice';",
    );
  });

  describe('refuses', () => {
    it('a use case without a row in the Use cases table', async () => {
      expect(await refusal(seed(), { name: 'CancelInvoice' })).toContain(
        `CancelInvoice is not in the Use cases table of ${DOCS}/design/domain-model.md`,
      );
    });

    it('a row whose feature does not exist, as generators never invent contracts', async () => {
      expect(
        await refusal(without(seed(), `${DOCS}/rules/issue-invoice.feature`)),
      ).toContain(`${DOCS}/rules/issue-invoice.feature does not exist`);
    });

    it('a driven port without a file, naming the generator that writes it', async () => {
      expect(
        await refusal(without(seed(), `${SLICE}/domain/driven-ports/Clock.ts`)),
      ).toContain('run hex-driven-port --name=Clock first');
    });

    it('a slice without docs', async () => {
      expect(await refusal(seed(), { slice: 'payouts' })).toContain(
        'write the docs first',
      );
    });

    it('a slice without a composition, naming hex-slice', async () => {
      expect(
        await refusal(without(seed(), `${SLICE}/composition.ts`)),
      ).toContain('hex-slice --context=billing --slice=invoicing');
    });

    it('a name that is not PascalCase', async () => {
      expect(await refusal(seed(), { name: 'issue-invoice' })).toContain(
        'must be PascalCase',
      );
    });
  });

  it('is run against the workspace fixture it expects', () => {
    expect(Object.keys(workspace)).toContain('tsconfig.base.json');
  });
});
