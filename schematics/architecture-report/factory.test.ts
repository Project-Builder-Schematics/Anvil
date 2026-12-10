import { describe, expect, it } from 'bun:test';
import type { ChildSchematic } from '@pbuilder/sdk/testing';
import factory from './factory.ts';
import domainPurity from '../arch-domain-purity/factory.ts';
import portTokens from '../arch-port-tokens/factory.ts';
import compositionWiring from '../arch-composition-wiring/factory.ts';
import webUiDeps from '../arch-web-ui-deps/factory.ts';
import { runSchematic, throwIfFailed } from '../_shared/testing.ts';

const evaluator = (
  name: string,
  f: (input: never) => unknown,
): [string, ChildSchematic] => [
  `default:${name}`,
  {
    factory: f,
    role: 'evaluation',
    packageDir: `${import.meta.dir}/../${name}`,
  },
];
const children = Object.fromEntries([
  evaluator('arch-domain-purity', domainPurity),
  evaluator('arch-port-tokens', portTokens),
  evaluator('arch-composition-wiring', compositionWiring),
  evaluator('arch-web-ui-deps', webUiDeps),
]);

const MD = 'reports/architecture/architecture.md';
const HTML = 'reports/architecture/architecture.html';
const run = (seed: Record<string, string>) =>
  runSchematic(factory, 'architecture-report', {}, seed, children);

const dirty = {
  'libs/api/billing/src/domain/errors.ts':
    "import { HttpException } from '@nestjs/common';\nexport class E extends HttpException {}\n",
  'libs/web/billing/ui/src/lib/a.ts':
    "import { x } from '@anvil/web-billing-data-access';\nexport const a = x;\n",
};

describe('architecture-report', () => {
  it('writes a Markdown report: every rule with passed or failed, and each finding with file, line and message', async () => {
    const result = await run(dirty);
    throwIfFailed(result);

    const md = result.tree.get(MD) ?? '';
    expect(md).toContain('2 of 4 rules pass, 2 findings.');
    expect(md).toContain(
      '| failed | `arch-domain-purity` | `domain/` and `application/` never import `@nestjs/*`, `typeorm`, `pg`, `knex` or `infrastructure/` | 1 |',
    );
    expect(md).toContain('| passed | `arch-port-tokens` |');
    expect(md).toContain('| passed | `arch-composition-wiring` |');
    expect(md).toContain('| failed | `arch-web-ui-deps` |');
    expect(md).toContain(
      '- `libs/api/billing/src/domain/errors.ts:1` domain/ imports @nestjs/common: the domain and application rings never depend on a framework or an adapter',
    );
  });

  it('writes the same report as standalone HTML, escaping the findings', async () => {
    const html = (await run(dirty)).tree.get(HTML) ?? '';

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<td class="failed">failed</td>');
    expect(html).toContain('<td class="passed">passed</td>');
    expect(html).toContain('libs/web/billing/ui/src/lib/a.ts:1');
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('says every rule passes on clean code', async () => {
    const md =
      (
        await run({
          'libs/api/billing/src/domain/ok.ts': 'export const ok = 1;\n',
        })
      ).tree.get(MD) ?? '';

    expect(md).toContain('4 of 4 rules pass, 0 findings.');
  });

  it('replaces the previous report', async () => {
    const result = await run({ ...dirty, [MD]: 'old\n', [HTML]: 'old\n' });

    expect(result.error).toBeUndefined();
    expect(result.tree.get(MD)).toContain('2 of 4 rules pass');
  });
});
