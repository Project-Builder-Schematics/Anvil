import { describe, expect, it } from 'bun:test';
import {
  after,
  billingSeed,
  DOCS,
  flat,
  invoicingModel,
  LIB,
  ruleBlock,
  runSchematic,
  without,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const slice = `${LIB}/src/invoicing`;
const controller = `${slice}/infrastructure/http/invoices.controller.ts`;
const filter = `${slice}/infrastructure/http/InvoicingErrorFilter.ts`;
const composition = `${slice}/composition.ts`;
const errors = `${slice}/domain/errors.ts`;
const appModule = 'apps/api/src/app/app.module.ts';

const barrel = `export { BillingModule } from './composition';

export { ISSUE_INVOICE } from './invoicing/application/IssueInvoice';
export { VOID_INVOICE } from './invoicing/application/VoidInvoice';
`;

/** Rules the void use case's feature adds to the two of the issue feature, one of them cited by no route. */
const voidRules = `Feature: Void invoice

${ruleBlock('BI-3', 'No such invoice: `INVOICE_NOT_FOUND`.')}
${ruleBlock('BI-4', 'Already void: `ALREADY_VOID`.')}
${ruleBlock('BI-5', 'Not cited by any route: `NEVER_ANSWERED`.')}`;

/** The invoicing slice with both use cases exported by the context barrel. */
const prepared = (): Record<string, string> =>
  billingSeed({
    [`${LIB}/src/index.ts`]: barrel,
    [`${DOCS}/rules/void-invoice.feature`]: voidRules,
  });

const go = (
  over: Record<string, unknown> = {},
  seed: Record<string, string> = prepared(),
) =>
  runSchematic(
    factory,
    'hex-route',
    {
      context: 'billing',
      slice: 'invoicing',
      resource: 'invoices',
      method: 'POST',
      ...over,
    },
    seed,
  );

const REMOVE = { method: 'DELETE', path: '/:invoiceId' };

/** The names a controller imports from @nestjs/common, sorted. */
const nestCommon = (source: string): string[] =>
  /import \{ ([^}]*) \} from '@nestjs\/common'/
    .exec(source)?.[1]
    ?.split(', ')
    .sort() ?? [];

const withModel = (model: string): Record<string, string> => ({
  ...prepared(),
  [`${DOCS}/design/domain-model.md`]: model,
});

const NO_CODES = 'export const INVOICING_ERROR = {} as const;\n';

/** The invoicing docs with no rule, so no code needs a filter. */
const withoutCodes = (): Record<string, string> => ({
  ...prepared(),
  [errors]: NO_CODES,
  [`${DOCS}/rules/issue-invoice.feature`]: 'Feature: Issue invoice\n',
  [`${DOCS}/rules/void-invoice.feature`]: 'Feature: Void invoice\n',
  [`${DOCS}/design/domain-model.md`]: invoicingModel.replace(
    '201 · 422 BI-1',
    '201',
  ),
});

describe('hex-route', () => {
  it('writes a controller that injects the use case by token and validates with Zod schemas', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    const source = flat(tree.get(controller) ?? '');
    expect(nestCommon(source)).toEqual([
      'Body',
      'Controller',
      'Inject',
      'Post',
      'UseFilters',
    ]);
    expect(source).toContain("import { z } from 'zod';");
    expect(source).toContain("from '../../application/IssueInvoice';");
    expect(source).toContain('ISSUE_INVOICE');
    expect(source).toContain('type IssueInvoice');
    expect(source).toContain('type IssueInvoiceResult');
    expect(source).toContain(
      'const issueInvoiceBody = z.object({ customerId: z.unknown() });',
    );
    expect(source).toContain("@Controller('invoices')");
    expect(source).toContain('export class InvoicesController');
    expect(source).toContain(
      '@Inject(ISSUE_INVOICE) private readonly issueInvoiceUseCase: IssueInvoice,',
    );
    expect(source).toContain('@Post()');
    expect(source).toContain(
      '@Body({ schema: issueInvoiceBody }) body: z.infer<typeof issueInvoiceBody>',
    );
    expect(source).toContain('): Promise<IssueInvoiceResult>');
    expect(source).toContain('return this.issueInvoiceUseCase(body);');
  });

  it("needs no HttpCode for Nest's default status", async () => {
    expect((await go()).tree.get(controller)).not.toContain('HttpCode');
  });

  it('reads the route, the use case and the status from the Driving adapters row', async () => {
    const { tree, error } = await go(REMOVE);

    expect(error).toBeUndefined();
    const source = flat(tree.get(controller) ?? '');
    expect(source).toContain(
      'const voidInvoiceParams = z.object({ invoiceId: z.string().trim().min(1) });',
    );
    expect(source).toContain('const voidInvoiceQuery = z.object({});');
    expect(source).toContain("@Delete(':invoiceId')");
    expect(source).toContain('@HttpCode(204)');
    expect(source).toContain(
      '@Param({ schema: voidInvoiceParams }) params: z.infer<typeof voidInvoiceParams>',
    );
    expect(source).toContain(
      '@Query({ schema: voidInvoiceQuery }) query: z.infer<typeof voidInvoiceQuery>',
    );
    expect(source).toContain(
      'return this.voidInvoiceUseCase({ ...params, ...query });',
    );
  });

  it("registers the controller in the slice module and the context module in the api's AppModule", async () => {
    const { tree } = await go();

    const slicePath = flat(tree.get(composition) ?? '');
    expect(slicePath).toContain(
      "import { InvoicesController } from './infrastructure/http/invoices.controller';",
    );
    expect(slicePath).toContain('controllers: [InvoicesController]');
    const app = flat(tree.get(appModule) ?? '');
    expect(app).toContain(
      "import { BillingModule } from '@anvil/api-billing';",
    );
    expect(app).toContain('imports: [BillingModule]');
    expect(app).toContain('controllers: [HealthController]');
  });

  it('registers the controller in the context composition when the slice is inline', async () => {
    const seed = prepared();
    const inline = {
      ...without(
        seed,
        `${DOCS}/design/domain-model.md`,
        `${slice}/composition.ts`,
        errors,
      ),
      'docs/billing/README.md':
        '# Billing\n\n## Subdomains\n\n| Subdomain | Responsibility |\n| --- | --- |\n| [invoicing](design/domain-model.md) | invoices |\n',
      'docs/billing/design/domain-model.md': invoicingModel,
      'docs/billing/rules/issue-invoice.feature':
        seed[`${DOCS}/rules/issue-invoice.feature`] ?? '',
      'docs/billing/rules/void-invoice.feature': voidRules,
      [`${LIB}/src/composition.ts`]:
        "import { Module } from '@nestjs/common';\n\n@Module({})\nexport class BillingModule {}\n",
      [`${LIB}/src/domain/errors.ts`]: seed[errors] ?? '',
    };

    const { tree, error } = await go({}, inline);

    expect(error).toBeUndefined();
    expect(
      tree.has(`${LIB}/src/infrastructure/http/invoices.controller.ts`),
    ).toBe(true);
    expect(flat(tree.get(`${LIB}/src/composition.ts`) ?? '')).toContain(
      'controllers: [InvoicesController]',
    );
  });

  it('adds a second operation to the same controller', async () => {
    const seed = prepared();
    const first = await go({}, seed);
    const second = await go(REMOVE, after(seed, first.tree));

    expect(second.error).toBeUndefined();
    const source = flat(second.tree.get(controller) ?? '');
    expect(nestCommon(source)).toEqual([
      'Body',
      'Controller',
      'Delete',
      'HttpCode',
      'Inject',
      'Param',
      'Post',
      'Query',
      'UseFilters',
    ]);
    expect(source.match(/@Controller\(/g)).toHaveLength(1);
    expect(source).toContain(
      '@Inject(ISSUE_INVOICE) private readonly issueInvoiceUseCase: IssueInvoice,',
    );
    expect(source).toContain(
      '@Inject(VOID_INVOICE) private readonly voidInvoiceUseCase: VoidInvoice,',
    );
    expect(source).toContain('issueInvoice(');
    expect(source).toContain('voidInvoice(');
    expect(second.tree.has(composition)).toBe(false);
  });

  it('is idempotent: an operation that exists is left alone', async () => {
    const seed = prepared();
    const first = await go({}, seed);
    const second = await go({}, after(seed, first.tree));

    expect(second.error).toBeUndefined();
    expect([...second.tree.keys()]).toEqual([]);
  });

  it('refuses a second route for a use case the controller already handles', async () => {
    const seed = prepared();
    const first = await go({}, seed);
    const model = invoicingModel.replace(
      '| `DELETE /invoices/:invoiceId` | `VoidInvoice` | 204 | token |',
      '| `POST /invoices/bulk` | `IssueInvoice` | 201 | token |',
    );

    const { tree, error } = await go(
      { path: '/bulk' },
      { ...after(seed, first.tree), [`${DOCS}/design/domain-model.md`]: model },
    );

    expect(String(error)).toContain(
      'InvoicesController already handles IssueInvoice on another route',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a route another use case of the controller already answers', async () => {
    const seed = prepared();
    const first = await go({}, seed);
    const model = invoicingModel.replace(
      '| `POST /invoices` | `IssueInvoice` |',
      '| `POST /invoices` | `VoidInvoice` |',
    );

    const { tree, error } = await go(
      {},
      { ...after(seed, first.tree), [`${DOCS}/design/domain-model.md`]: model },
    );

    expect(String(error)).toContain('POST /invoices is already answered by');
    expect([...tree.keys()]).toEqual([]);
  });

  it('needs the route in the Driving adapters table: docs first', async () => {
    expect(String((await go({ resource: 'payments' })).error)).toContain(
      'POST /payments is not in the Driving adapters table of domain-model.md — add the route to the docs first',
    );
  });

  it('names the rows of the table it could not read when the route is not found', async () => {
    const model = invoicingModel.replace(
      '`POST /invoices`',
      '`POST /Invoices`',
    );

    expect(String((await go({}, withModel(model))).error)).toContain(
      'rows that are not METHOD /<resource>[/path]: "POST /Invoices"',
    );
  });

  it('asks for the path when the resource has several rows for the method', async () => {
    const model = invoicingModel.replace(
      '| `DELETE /invoices/:invoiceId` | `VoidInvoice` | 204 | token |',
      '| `POST /invoices/bulk` | `VoidInvoice` | 201 | token |',
    );

    expect(String((await go({}, withModel(model))).error)).toContain(
      'POST /invoices has 2 rows in domain-model.md — pass --path',
    );
  });

  it('refuses a use case the barrel does not export, pointing at hex-use-case', async () => {
    const { tree, error } = await go({}, billingSeed());

    expect(String(error)).toContain(
      '@anvil/api-billing does not export ISSUE_INVOICE — run hex-use-case first (IssueInvoice)',
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a workspace whose api has no AppModule, writing nothing', async () => {
    const { tree, error } = await go({}, without(prepared(), appModule));

    expect(String(error)).toContain('app.module.ts not found');
    expect([...tree.keys()]).toEqual([]);
  });

  describe('a body with no fields', () => {
    it('defaults to an empty object, since Express leaves a missing body undefined and the pipe validates it as is', async () => {
      const model = invoicingModel
        .replace(
          '`POST /invoices` | `IssueInvoice`',
          '`POST /invoices/:invoiceId/issue` | `IssueInvoice`',
        )
        .replace('`{ customerId }`', '`{ invoiceId }`');

      const { tree } = await go(
        { path: '/:invoiceId/issue' },
        withModel(model),
      );

      expect(flat(tree.get(controller) ?? '')).toContain(
        'const issueInvoiceBody = z.object({}).default({});',
      );
    });

    it('lists the command fields the path does not carry, typed unknown until a human narrows them', async () => {
      expect(flat((await go()).tree.get(controller) ?? '')).toContain(
        'const issueInvoiceBody = z.object({ customerId: z.unknown() });',
      );
    });
  });

  describe('the error filter', () => {
    const rules = (post: string, del: string): string =>
      invoicingModel
        .replace('| 201 · 422 BI-1 |', `| ${post} |`)
        .replace('| 204 |', `| ${del} |`);

    it('maps each code to the status of the Answers cell that cites its rule, ranges and lists included', async () => {
      const { tree, error } = await go(
        {},
        withModel(
          rules('201 · 400 · 422 BI-1, BI-2', '204 · 404 BI-3 · 409 BI-4'),
        ),
      );

      expect(error).toBeUndefined();
      const source = tree.get(filter) ?? '';
      expect(source).toContain('LINES_REQUIRED: 422,');
      expect(source).toContain('CUSTOMER_UNKNOWN: 422,');
      expect(source).toContain('INVOICE_NOT_FOUND: 404,');
      expect(source).toContain('ALREADY_VOID: 409,');
      expect(source).not.toContain('NEVER_ANSWERED');
      expect(source).not.toContain('400');
    });

    it('catches only the slice error class and answers the mapped status', async () => {
      const source = (await go()).tree.get(filter) ?? '';

      expect(source).toContain(
        "import { InvoicingError, type InvoicingErrorCode } from '../../domain/errors';",
      );
      expect(source).toContain('@Catch(InvoicingError)');
      expect(source).toContain(
        'export class InvoicingErrorFilter extends BaseExceptionFilter<InvoicingError>',
      );
      expect(source).toContain(
        'const STATUS: Partial<Record<InvoicingErrorCode, number>> = {',
      );
      expect(source).toContain('LINES_REQUIRED: 422,');
      expect(source).toContain('const statusCode = status ?? 500;');
    });

    it('writes an empty status map, which later runs fill, when no Answers cell cites a rule', async () => {
      const { tree, error } = await go({}, withModel(rules('201', '204')));

      expect(error).toBeUndefined();
      expect(flat(tree.get(filter) ?? '')).toContain(
        'const STATUS: Partial<Record<InvoicingErrorCode, number>> = { };',
      );
    });

    it('registers the filter on the generated controller', async () => {
      const source = flat((await go()).tree.get(controller) ?? '');

      expect(source).toContain(
        "import { InvoicingErrorFilter } from './InvoicingErrorFilter';",
      );
      expect(source).toContain(
        "@Controller('invoices') @UseFilters(InvoicingErrorFilter) export class",
      );
    });

    it('refreshes the status map on a re-run after the docs change, leaving the controller alone', async () => {
      const seed = prepared();
      const first = await go({}, seed);

      const { tree, error } = await go(
        {},
        {
          ...after(seed, first.tree),
          [`${DOCS}/design/domain-model.md`]: rules(
            '201 · 409 BI-1 · 404 BI-2',
            '204',
          ),
        },
      );

      expect(error).toBeUndefined();
      const source = tree.get(filter) ?? '';
      expect(source).toContain('LINES_REQUIRED: 409,');
      expect(source).toContain('CUSTOMER_UNKNOWN: 404,');
      expect(source).not.toContain('422');
      expect([...tree.keys()]).toEqual([filter]);
    });

    it('drops the statuses the docs no longer cite on a re-run', async () => {
      const seed = withModel(rules('201 · 422 BI-1, BI-2', '204'));
      const first = await go({}, seed);

      const { tree, error } = await go(
        {},
        {
          ...after(seed, first.tree),
          [`${DOCS}/design/domain-model.md`]: rules('201 · 409 BI-1', '204'),
        },
      );

      expect(error).toBeUndefined();
      const source = tree.get(filter) ?? '';
      expect(source).toContain('LINES_REQUIRED: 409,');
      expect(source).not.toContain('CUSTOMER_UNKNOWN');
    });

    it('registers the filter on every controller of the slice, not only the first', async () => {
      const seed = prepared();
      const first = await go({}, seed);
      const model = invoicingModel.replace(
        '/invoices/:invoiceId',
        '/voids/:invoiceId',
      );

      const second = await go(
        { resource: 'voids', method: 'DELETE', path: '/:invoiceId' },
        {
          ...after(seed, first.tree),
          [`${DOCS}/design/domain-model.md`]: model,
        },
      );

      expect(second.error).toBeUndefined();
      const source = flat(
        second.tree.get(`${slice}/infrastructure/http/voids.controller.ts`) ??
          '',
      );
      expect(source).toContain(
        "import { InvoicingErrorFilter } from './InvoicingErrorFilter';",
      );
      expect(source).toContain(
        "@Controller('voids') @UseFilters(InvoicingErrorFilter) export class",
      );
      expect(second.tree.has(filter)).toBe(false);
    });

    it('adds the filter to a controller written before the slice had error codes', async () => {
      const bare = withoutCodes();
      const first = await go({}, bare);
      expect(first.tree.get(controller)).not.toContain('UseFilters');

      const second = await go(REMOVE, {
        ...after(bare, first.tree),
        ...prepared(),
        [`${DOCS}/design/domain-model.md`]: invoicingModel,
      });

      expect(second.error).toBeUndefined();
      expect(flat(second.tree.get(controller) ?? '')).toContain(
        "@Controller('invoices') @UseFilters(InvoicingErrorFilter)",
      );
    });

    it('refuses a slice whose errors file has no error class, pointing at the file', async () => {
      const seed = {
        ...prepared(),
        [errors]:
          "export const INVOICING_ERROR = {\n  LINES_REQUIRED: 'billing.lines_required',\n} as const;\n",
      };

      const { tree, error } = await go({}, seed);

      expect(String(error)).toContain(
        'domain/errors.ts defines no InvoicingError class',
      );
      expect([...tree.keys()]).toEqual([]);
    });

    it('refuses a code two Answers cells map to different statuses', async () => {
      const { tree, error } = await go(
        {},
        withModel(rules('201 · 422 BI-1', '204 · 409 BI-1')),
      );

      expect(String(error)).toContain(
        'LINES_REQUIRED is answered 422 and 409 in the Driving adapters table',
      );
      expect([...tree.keys()]).toEqual([]);
    });

    it('refuses an Answers cell that cites a rule the features do not have', async () => {
      const { error } = await go({}, withModel(rules('201 · 422 BI-9', '204')));

      expect(String(error)).toContain('BI-9');
    });

    it('is not generated for a slice without error codes', async () => {
      const { tree, error } = await go({}, withoutCodes());

      expect(error).toBeUndefined();
      expect(tree.has(filter)).toBe(false);
      expect(tree.get(controller)).not.toContain('UseFilters');
    });
  });

  it('keeps the imports a controller already has from @nestjs/common', async () => {
    const seed = prepared();
    const first = await go({}, seed);
    const edited = after(seed, first.tree);
    edited[controller] = (edited[controller] ?? '').replace(
      /import \{([^}]*)\} from '@nestjs\/common'/,
      "import {$1, type ExecutionContext as Ctx } from '@nestjs/common'",
    );

    const { tree, error } = await go(REMOVE, edited);

    expect(error).toBeUndefined();
    expect(tree.get(controller)).toContain('type ExecutionContext as Ctx');
  });
});
