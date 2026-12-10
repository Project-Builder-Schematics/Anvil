import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const SLICE = 'libs/api/billing/src/invoicing';
const run = (seed: Record<string, string>) =>
  evaluate(factory, 'arch-composition-wiring', seed);

const clean = {
  [`${SLICE}/composition.ts`]:
    "import { Module } from '@nestjs/common';\nimport { ISSUE_INVOICE, makeIssueInvoice } from './application/IssueInvoice';\n@Module({ providers: [{ provide: ISSUE_INVOICE, useFactory: makeIssueInvoice }] })\nexport class InvoicingModule {}\n",
  [`${SLICE}/application/IssueInvoice.ts`]:
    "export const ISSUE_INVOICE = Symbol('IssueInvoice');\nexport const makeIssueInvoice = () => () => Promise.resolve({});\n",
  [`${SLICE}/infrastructure/http/invoices.controller.ts`]:
    "import { Controller } from '@nestjs/common';\nimport { ISSUE_INVOICE } from '../../application/IssueInvoice';\n@Controller('invoices') export class InvoicesController { token = ISSUE_INVOICE }\n",
  [`${SLICE}/steps/IssueInvoice.steps.ts`]:
    "import { makeIssueInvoice } from '../application/IssueInvoice';\nexport const world = makeIssueInvoice();\n",
  [`${SLICE}/application/IssueInvoice.spec.ts`]:
    "import { makeIssueInvoice } from './IssueInvoice';\nmakeIssueInvoice();\n",
};

describe('arch-composition-wiring', () => {
  it('passes a context whose use cases are wired only in composition.ts; steps and specs may build them', async () => {
    expect(await run(clean)).toEqual([]);
  });

  it('reports a use case factory or a Nest module outside composition.ts', async () => {
    const findings = await run({
      ...clean,
      [`${SLICE}/infrastructure/http/invoices.controller.ts`]:
        "import { Controller, Module } from '@nestjs/common';\nimport { makeIssueInvoice } from '../../application/IssueInvoice';\n@Controller('invoices') export class InvoicesController { run = makeIssueInvoice() }\n@Module({}) export class Stray {}\n",
    });

    expect(
      findings.map((f) => [f.path, f.range?.start.line, f.rule, f.severity]),
    ).toEqual([
      [
        `${SLICE}/infrastructure/http/invoices.controller.ts`,
        1,
        'composition-wiring',
        'error',
      ],
      [
        `${SLICE}/infrastructure/http/invoices.controller.ts`,
        2,
        'composition-wiring',
        'error',
      ],
    ]);
    expect(findings[0]?.message).toBe(
      'Module is imported outside composition.ts: a context declares its Nest module only in composition.ts',
    );
    expect(findings[1]?.message).toBe(
      'makeIssueInvoice is imported outside composition.ts: use cases are wired only in composition.ts and injected by token',
    );
  });
});
