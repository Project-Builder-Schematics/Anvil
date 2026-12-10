import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const run = (seed: Record<string, string>, input = {}) =>
  evaluate(factory, 'arch-domain-purity', seed, input);

const clean = {
  'libs/api/billing/src/invoicing/domain/errors.ts':
    'export class InvoicingError extends Error {}\n',
  'libs/api/billing/src/invoicing/domain/driven-ports/Clock.ts':
    "export interface Clock { now(): Date }\nexport const CLOCK = Symbol('Clock');\n",
  'libs/api/billing/src/invoicing/application/IssueInvoice.ts':
    "import type { Clock } from '../domain/driven-ports/Clock';\nimport { InvoicingError } from '../domain/errors';\nexport const make = (clock: Clock) => new InvoicingError(String(clock));\n",
  'libs/api/billing/src/invoicing/infrastructure/http/invoices.controller.ts':
    "import { Controller } from '@nestjs/common';\nimport { Pool } from 'pg';\n@Controller('invoices') export class InvoicesController { pool?: Pool }\n",
  'libs/api/billing/src/invoicing/composition.ts':
    "import { Module } from '@nestjs/common';\n@Module({}) export class InvoicingModule {}\n",
};

describe('arch-domain-purity', () => {
  it('passes code whose domain and application rings import only each other', async () => {
    expect(await run(clean)).toEqual([]);
  });

  it('reports every framework or adapter import in domain/ and application/, with its position', async () => {
    const findings = await run({
      ...clean,
      'libs/api/billing/src/invoicing/domain/errors.ts':
        "import { HttpException } from '@nestjs/common';\nexport class InvoicingError extends HttpException {}\n",
      'libs/api/billing/src/invoicing/application/IssueInvoice.ts':
        "import type { Clock } from '../domain/driven-ports/Clock';\nimport { Repository } from 'typeorm';\nimport { Pool } from 'pg';\nimport knex from 'knex';\nimport { MemoryClock } from '../infrastructure/MemoryClock';\nexport const make = (clock: Clock) => [clock, Repository, Pool, knex, MemoryClock];\n",
    });

    expect(
      findings.map((f) => [f.path, f.range?.start.line, f.severity, f.rule]),
    ).toEqual([
      [
        'libs/api/billing/src/invoicing/application/IssueInvoice.ts',
        2,
        'error',
        'domain-purity',
      ],
      [
        'libs/api/billing/src/invoicing/application/IssueInvoice.ts',
        3,
        'error',
        'domain-purity',
      ],
      [
        'libs/api/billing/src/invoicing/application/IssueInvoice.ts',
        4,
        'error',
        'domain-purity',
      ],
      [
        'libs/api/billing/src/invoicing/application/IssueInvoice.ts',
        5,
        'error',
        'domain-purity',
      ],
      [
        'libs/api/billing/src/invoicing/domain/errors.ts',
        1,
        'error',
        'domain-purity',
      ],
    ]);
    expect(findings[0]?.message).toBe(
      'application/ imports typeorm: the domain and application rings never depend on a framework or an adapter',
    );
    expect(findings[3]?.message).toContain(
      'imports ../infrastructure/MemoryClock',
    );
  });

  it('checks the inline layout and type-only imports too', async () => {
    const findings = await run({
      'libs/api/ledger/src/domain/Entry.ts':
        "import type { Type } from '@nestjs/common';\nexport type Entry = Type;\n",
    });

    expect(findings.map((f) => f.path)).toEqual([
      'libs/api/ledger/src/domain/Entry.ts',
    ]);
  });

  it('keeps to the include and exclude scope', async () => {
    const dirty = {
      ...clean,
      'libs/api/billing/src/invoicing/domain/errors.ts':
        "import '@nestjs/common';\n",
      'libs/api/ledger/src/domain/Entry.ts': "import 'knex';\n",
    };

    expect(
      (await run(dirty, { include: ['libs/api/ledger/**'] })).map(
        (f) => f.path,
      ),
    ).toEqual(['libs/api/ledger/src/domain/Entry.ts']);
  });
});
