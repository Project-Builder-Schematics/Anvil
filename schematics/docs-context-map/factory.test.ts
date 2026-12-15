import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const run = (seed: Record<string, string>) =>
  evaluate(factory, 'docs-context-map', seed);

const readme = (...rows: string[]) =>
  [
    '# Shipping',
    '',
    '## Context map',
    '',
    'Relationship is `customer-supplier`, `conformist` or `acl`.',
    '',
    '| Depends on | Relationship |',
    '| ---------- | ------------ |',
    ...rows,
    '',
    '## Subdomains',
    '',
  ].join('\n');

const eslint = (...edges: string[]) =>
  [
    "const contexts = ['ordering', 'shipping'];",
    'const contextRelations = [',
    ...edges.map((e) => `  [${e}],`),
    '];',
    '',
  ].join('\n');

const seed = {
  'eslint.config.mjs': eslint("'shipping', 'ordering'"),
  'docs/shipping/README.md': readme('| ordering   | conformist   |'),
  'docs/ordering/README.md': readme(),
};

describe('docs-context-map', () => {
  describe('context-map-relationship-unknown', () => {
    it('passes when every row uses a known relationship', async () => {
      expect(await run(seed)).toEqual([]);
    });

    it('reports a row with an unknown relationship, on the row', async () => {
      const findings = await run({
        ...seed,
        'docs/shipping/README.md': readme('| ordering   | partnership  |'),
      });

      expect(findings).toEqual([
        {
          rule: 'context-map-relationship-unknown',
          severity: 'error',
          source: 'default:docs-context-map',
          path: 'docs/shipping/README.md',
          range: { start: { line: 9, column: 1 } },
          message:
            'ordering has the relationship "partnership"; use customer-supplier, conformist or acl',
        },
      ]);
    });
  });

  describe('context-map-lint-mismatch', () => {
    it('passes when docs and lint boundaries declare the same relations', async () => {
      expect(await run(seed)).toEqual([]);
    });

    it('reports a relation the lint boundaries declare and the docs miss, on the Context map heading', async () => {
      const findings = await run({
        ...seed,
        'docs/shipping/README.md': readme(),
      });

      expect(findings).toEqual([
        {
          rule: 'context-map-lint-mismatch',
          severity: 'error',
          source: 'default:docs-context-map',
          path: 'docs/shipping/README.md',
          range: { start: { line: 3, column: 1 } },
          message:
            'eslint.config.mjs lets shipping depend on ordering, but the Context map does not list it',
        },
      ]);
    });

    it('reports a row the docs declare and the lint boundaries refuse, on the row', async () => {
      const findings = await run({
        ...seed,
        'docs/ordering/README.md': readme('| shipping   | acl          |'),
      });

      expect(findings).toEqual([
        {
          rule: 'context-map-lint-mismatch',
          severity: 'error',
          source: 'default:docs-context-map',
          path: 'docs/ordering/README.md',
          range: { start: { line: 9, column: 1 } },
          message:
            'the Context map lists shipping, but eslint.config.mjs does not let ordering depend on it',
        },
      ]);
    });
  });
});
