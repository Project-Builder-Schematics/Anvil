// Generates a whole bounded context through the real engine in a throwaway sibling worktree and
// runs Anvil's own lint and typecheck on it. runFactoryForTest neither renders a composed run nor
// typechecks what it writes, so this is the only check that the generators' output compiles.
// Usage: bun run schematics:e2e
import {
  cpSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { plantViolations, RULES } from './violations.ts';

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
  // Rule IDs are unique in the repo, so the borrowed docs take this context's prefix.
  for (const dir of ['design', 'rules'])
    for (const file of readdirSync(`${docs}/${dir}`)) {
      const path = `${docs}/${dir}/${file}`;
      writeFileSync(path, readFileSync(path, 'utf8').replaceAll('PA-', 'LO-'));
    }
  // The borrowed LO rules have no chapter; this run checks generation, not the narrative.
  rmSync(`${tree}/docs/narrative`, { recursive: true, force: true });
  const model = readFileSync(`${docs}/design/domain-model.md`, 'utf8').replace(
    '| Route | Use case | Answers | Caller |\n| ----- | -------- | ------- | ------ |\n',
    (header) =>
      `${header}| \`POST /charges\` | \`ChargePayment\` | 201 · 422 LO-1, LO-6 · 402 LO-3 | public |\n` +
      `| \`POST /charges/:orderId/refund\` | \`RefundPayment\` | 200 · 409 LO-4 | public |\n`,
  );
  writeFileSync(`${docs}/design/domain-model.md`, model);
  builder('docs-rules-index', `--context=${context}`);

  builder('hex-bounded-context', `--context=${context}`);
  builder('hex-subdomain', `--context=${context}`);
  if (!builder('hex-subdomain', `--context=${context}`).includes('no changes'))
    throw new Error('a second hex-subdomain run wrote changes');

  // The contract spec this writes is red until its cases exist, so only lint and typecheck cover it.
  const postgres = [
    `--context=${context}`,
    `--slice=${context}`,
    '--port=Payments',
    '--table=payments',
  ];
  builder('hex-postgres-adapter', ...postgres);
  if (!builder('hex-postgres-adapter', ...postgres).includes('no changes'))
    throw new Error('a second hex-postgres-adapter run wrote changes');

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
  // The ratchet reads the scenario results, which a fresh worktree lacks; the generated scenarios are pending.
  sh(['bun', 'run', 'rules']);
  sh(['builder', 'validate']);
  plantViolations(tree, context);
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
  if (red.exitCode !== 6 || [...rules].sort().join() !== RULES.join())
    throw new Error(
      `validate on the planted violations: exit ${String(red.exitCode)}, rules ${[...rules].join(', ')}`,
    );

  console.log(
    `generated ${context}, API and web: lint, typecheck and the web specs pass, re-runs write nothing, the evaluators pass it and catch ${RULES.join(', ')}`,
  );
} finally {
  sh(['git', 'worktree', 'remove', '--force', tree], repo);
}
