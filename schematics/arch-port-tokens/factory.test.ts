import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const SLICE = 'libs/api/billing/src/invoicing';
const run = (seed: Record<string, string>) =>
  evaluate(factory, 'arch-port-tokens', seed);

const clean = {
  [`${SLICE}/domain/driven-ports/Clock.ts`]:
    "export interface Clock { now(): Date }\nexport const CLOCK = Symbol('Clock');\n",
  [`${SLICE}/infrastructure/MemoryClock.ts`]:
    "import { Injectable } from '@nestjs/common';\nimport type { Clock } from '../domain/driven-ports/Clock';\n@Injectable() export class MemoryClock implements Clock { now() { return new Date(); } }\n",
  [`${SLICE}/infrastructure/http/invoices.controller.ts`]:
    "import { Controller, Inject } from '@nestjs/common';\nimport { ISSUE_INVOICE, type IssueInvoice } from '../../application/IssueInvoice';\nimport { CLOCK, type Clock } from '../../domain/driven-ports/Clock';\n@Controller('invoices')\nexport class InvoicesController {\n  constructor(\n    @Inject(ISSUE_INVOICE) private readonly issue: IssueInvoice,\n    @Inject(CLOCK) private readonly clock: Clock,\n    private readonly label: string,\n  ) {}\n}\n",
  [`${SLICE}/composition.ts`]:
    "import { Module } from '@nestjs/common';\nimport { CLOCK } from './domain/driven-ports/Clock';\nimport { MemoryClock } from './infrastructure/MemoryClock';\nimport { ISSUE_INVOICE, makeIssueInvoice } from './application/IssueInvoice';\nimport { InvoicesController } from './infrastructure/http/invoices.controller';\n@Module({\n  controllers: [InvoicesController],\n  providers: [\n    { provide: CLOCK, useClass: MemoryClock },\n    { provide: ISSUE_INVOICE, useFactory: makeIssueInvoice, inject: [CLOCK] },\n  ],\n})\nexport class InvoicingModule {}\n",
};

const rules = (findings: Awaited<ReturnType<typeof run>>) =>
  findings.map((f) => [f.path, f.range?.start.line, f.rule, f.severity]);

describe('arch-port-tokens', () => {
  it('passes ports with Symbol tokens, providers by token and @Inject constructor parameters', async () => {
    expect(await run(clean)).toEqual([]);
  });

  it('reports a driven port file that exports no Symbol token', async () => {
    const findings = await run({
      ...clean,
      [`${SLICE}/domain/driven-ports/Clock.ts`]:
        'export interface Clock { now(): Date }\n',
    });

    expect(rules(findings)).toEqual([
      [`${SLICE}/domain/driven-ports/Clock.ts`, 1, 'port-token', 'error'],
    ]);
    expect(findings[0]?.message).toBe(
      "driven port Clock exports no Symbol token: export const <NAME> = Symbol('Clock') and inject it with @Inject",
    );
  });

  it('reports a provider registered by class instead of a token', async () => {
    const findings = await run({
      ...clean,
      [`${SLICE}/composition.ts`]: clean[`${SLICE}/composition.ts`]
        .replace('{ provide: CLOCK, useClass: MemoryClock }', 'MemoryClock')
        .replace('provide: ISSUE_INVOICE', 'provide: InvoicesController'),
    });

    expect(rules(findings)).toEqual([
      [`${SLICE}/composition.ts`, 9, 'port-token', 'error'],
      [`${SLICE}/composition.ts`, 10, 'port-token', 'error'],
    ]);
    expect(findings[0]?.message).toBe(
      'provider MemoryClock is registered by class: register it as { provide: <TOKEN>, useClass: MemoryClock }',
    );
    expect(findings[1]?.message).toContain('provide: InvoicesController');
  });

  it('reports a constructor parameter typed with a port or a use case and no @Inject', async () => {
    const findings = await run({
      ...clean,
      [`${SLICE}/infrastructure/http/invoices.controller.ts`]: clean[
        `${SLICE}/infrastructure/http/invoices.controller.ts`
      ]
        .replace('@Inject(ISSUE_INVOICE) private', 'private')
        .replace('@Inject(CLOCK) private', 'private'),
    });

    expect(rules(findings)).toEqual([
      [
        `${SLICE}/infrastructure/http/invoices.controller.ts`,
        7,
        'port-token',
        'error',
      ],
      [
        `${SLICE}/infrastructure/http/invoices.controller.ts`,
        8,
        'port-token',
        'error',
      ],
    ]);
    expect(findings[0]?.message).toBe(
      'InvoicesController receives issue: IssueInvoice by type: inject it with @Inject(<TOKEN>)',
    );
  });
});
