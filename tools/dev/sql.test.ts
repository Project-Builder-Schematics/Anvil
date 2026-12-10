import { describe, expect, it } from 'bun:test';
import { schemaFiles } from './sql';

const root = `${import.meta.dir}/fixtures/sql`;

describe('schemaFiles', () => {
  it('lists the sql files of every api lib, ordered by lib and then by version', () => {
    expect(schemaFiles(root)).toEqual([
      'libs/api/audit/sql/0001-audit-log.sql',
      'libs/api/billing/sql/0001-invoices.sql',
      'libs/api/billing/sql/0002-invoices-due.sql',
    ]);
  });

  it('lists nothing for a repo without them', () => {
    expect(schemaFiles(`${root}/libs/web`)).toEqual([]);
  });
});
