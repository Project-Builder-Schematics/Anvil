// Generates a whole bounded context through the real engine in a throwaway sibling worktree and
// runs Anvil's own lint and typecheck on it. runFactoryForTest neither renders a composed run nor
// typechecks what it writes, so this is the only check that the generators' output compiles.
// Usage: bun run schematics:e2e
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const repo = resolve(import.meta.dir, '..');
const tree = resolve(repo, '../anvil-schematics-e2e');
const context = 'loyalty';

// The ambient manifest and SDK root of the shell may belong to another project.
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => name !== 'BUILDER_MANIFEST' && name !== 'BUILDER_SDK_ROOT',
  ),
);

const sh = (cmd: string[], cwd = tree): string => {
  console.log(`$ ${cmd.join(' ')}`);
  const run = Bun.spawnSync(cmd, { cwd, env });
  const output = `${run.stdout.toString()}${run.stderr.toString()}`;
  if (run.exitCode !== 0)
    throw new Error(`exit ${String(run.exitCode)}\n${output}`);
  return output;
};
const builder = (schematic: string, ...inputs: string[]): string =>
  sh(['builder', 'execute', `default:${schematic}`, ...inputs]);

sh(['git', 'worktree', 'add', '--detach', tree, 'HEAD'], repo);
try {
  sh(['bun', 'install', '--frozen-lockfile']);
  builder(
    'hex-context-docs',
    `--context=${context}`,
    '--purpose=Rewards customers for their orders.',
    '--subdomain_class=supporting',
    '--criticality=medium',
    '--volatility=medium',
  );

  // The human's part: a domain model and its features, borrowed from payments, plus two routes.
  const docs = `${tree}/docs/${context}`;
  cpSync(`${tree}/docs/payments`, docs, {
    recursive: true,
    filter: (path) => !/(README|glossary)\.md$/.test(path),
  });
  const model = readFileSync(`${docs}/domain-model.md`, 'utf8').replace(
    '| Route | Use case | Answers | Caller |\n| ----- | -------- | ------- | ------ |\n',
    (header) =>
      `${header}| \`POST /charges\` | \`ChargePayment\` | 201 · 422 rules 1, 6 · 402 rule 3 | public |\n` +
      `| \`POST /charges/:orderId/refund\` | \`RefundPayment\` | 200 · 409 rule 4 | public |\n`,
  );
  writeFileSync(`${docs}/domain-model.md`, model);

  builder('hex-bounded-context', `--context=${context}`);
  builder('hex-subdomain', `--context=${context}`);
  if (!builder('hex-subdomain', `--context=${context}`).includes('no changes'))
    throw new Error('a second hex-subdomain run wrote changes');

  // The web side of the same context, read from the API docs the backend chain used.
  const web = `libs/web/${context}`;
  builder('web-context', `--context=${context}`);
  builder('ng-api-client', `--context=${context}`, `--slice=${context}`);
  builder(
    'ng-service',
    `--lib=${web}/data-access`,
    '--name=charge-store',
    '--fields=count:number',
  );
  builder(
    'ng-component',
    `--lib=${web}/ui`,
    '--name=charge-summary',
    '--inputs=amount:number,disabled:boolean=false',
    '--outputs=refund',
  );
  builder('ng-directive', `--lib=${web}/ui`, '--name=highlight');
  builder('ng-component', `--lib=${web}/feature`, '--name=charge-page');
  builder(
    'ng-feature-route',
    `--context=${context}`,
    '--component=ChargePage',
    '--path=charges',
    `--mount=${context}`,
  );
  if (
    !builder(
      'ng-feature-route',
      `--context=${context}`,
      '--component=ChargePage',
      '--path=charges',
    ).includes('no changes')
  )
    throw new Error('a second ng-feature-route run wrote changes');

  sh(['bunx', 'prettier', '--write', `libs/api/${context}`, web, 'apps']);
  const layers = ['feature', 'ui', 'data-access', 'domain'].map(
    (layer) => `web-${context}-${layer}`,
  );
  sh([
    'bunx',
    'nx',
    'run-many',
    '-t',
    'lint',
    'typecheck',
    '-p',
    `api-${context}`,
    '@anvil/api',
    ...layers,
    'web',
    '--skip-nx-cache',
  ]);
  // The generated API scenarios fail until their steps are written; the generated web specs pass as they are.
  sh([
    'bunx',
    'nx',
    'run-many',
    '-t',
    'test',
    '-p',
    ...layers,
    'web',
    '--skip-nx-cache',
  ]);
  // The architecture evaluators pass the generated code, then catch one hand-made violation per rule.
  sh(['builder', 'validate']);
  const plant = (path: string, content: string) => {
    mkdirSync(dirname(`${tree}/${path}`), { recursive: true });
    writeFileSync(`${tree}/${path}`, content);
  };
  const api = `libs/api/${context}/src`;
  plant(
    `${api}/domain/leak.ts`,
    "import { Injectable } from '@nestjs/common';\nexport const leak = Injectable;\n",
  );
  plant(
    `${api}/domain/driven-ports/Ledger.ts`,
    'export interface Ledger { post(): void }\n',
  );
  plant(
    `${api}/infrastructure/stray.ts`,
    "import { makeChargePayment } from '../application/ChargePayment';\nexport const stray = makeChargePayment;\n",
  );
  plant(
    `${web}/ui/src/lib/leak.ts`,
    `import * as store from '@anvil/web-${context}-data-access';\nexport const leak = store;\n`,
  );
  const red = Bun.spawnSync(['builder', '--output=json', 'validate'], {
    cwd: tree,
    env,
  });
  const rules = new Set(
    (
      JSON.parse(red.stdout.toString()) as {
        result: { findings: { rule: string }[] };
      }
    ).result.findings.map((f) => f.rule),
  );
  const expected = [
    'composition-wiring',
    'domain-purity',
    'port-token',
    'web-ui-deps',
  ];
  if (red.exitCode !== 6 || [...rules].sort().join() !== expected.join())
    throw new Error(
      `validate on the planted violations: exit ${String(red.exitCode)}, rules ${[...rules].join(', ')}`,
    );

  console.log(
    `generated ${context}, API and web: lint, typecheck and the web specs pass, re-runs write nothing, the evaluators pass it and catch ${expected.join(', ')}`,
  );
} finally {
  sh(['git', 'worktree', 'remove', '--force', tree], repo);
}
