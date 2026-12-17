import type { Result } from './schema.generated.ts';
import { posix, resolve } from 'node:path';
import { find, glob } from '@pbuilder/sdk/commons';
import { DOMAIN_MODEL, RULES } from '../_shared/lib.ts';
import {
  logEntries,
  ruleIdViolations,
  scenarioViolations,
  staleSources,
  unbackedRules,
  unownedScenarios,
  unsourcedPorts,
} from '../_shared/docs-consistency.ts';
import { ruleBlocks, rulesTable } from '../_shared/rules.ts';

type Item = Result['items'][number];

const finding = (
  rule: string,
  path: string,
  line: number,
  message: string,
): Item => ({
  rule,
  severity: 'error',
  path,
  range: { start: { line, column: 1 } },
  message,
});

/** 1-based line of the first line after `after` (0-based index) that satisfies `test`; falls back to `after + 1`. */
const lineWhere = (
  lines: string[],
  after: number,
  test: (line: string) => boolean,
): number => {
  const at = lines.findIndex((l, i) => i > after && test(l));
  return at === -1 ? after + 1 : at + 1;
};

const headingAt = (lines: string[], heading: string): number =>
  Math.max(
    0,
    lines.findIndex((l) => l.trim() === `## ${heading}`),
  );

const rowStarting = (cell: RegExp) => (line: string) => cell.test(line);

/** The engine runs a factory from a scratch directory, so the workspace is found from the schematic's own folder. */
const workspace = resolve(import.meta.dir, '../..');

/** The versions of a file, newest first, the working tree included, followed through renames; empty history when git cannot be read. */
const history = (path: string, working: string): { text: string }[] => {
  const git = (...args: string[]) => {
    const { stdout, exitCode } = Bun.spawnSync(['git', ...args], {
      cwd: workspace,
    });
    return exitCode === 0 ? stdout.toString() : undefined;
  };
  const versions = [
    working,
    ...logEntries(
      git('log', '--follow', '--name-only', '--format=%H', '--', path) ?? '',
      path,
    ).map(({ sha, path: then }) => git('show', `${sha}:${then}`) ?? ''),
  ];
  return versions
    .filter((text, i) => text !== versions[i - 1])
    .map((text) => ({ text }));
};

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default async (): Promise<Result> => {
  const items: Item[] = [];
  const models = await glob(`docs/**/${DOMAIN_MODEL}`);
  const read = async (paths: { path: string }[]) =>
    Promise.all(
      paths
        .map(({ path }) => path)
        .sort((a, b) => a.localeCompare(b))
        .map(async (path) => ({ path, text: (await find(path).read()) ?? '' })),
    );
  const features = await read(await glob('docs/**/*.feature'));
  const owners = (await glob('apps/*/project.json'))
    .map(({ path }) => path.split('/')[1] ?? '')
    .sort();

  for (const { path, text } of await read(models)) {
    const lines = text.split('\n');
    const ports = headingAt(lines, 'Driven ports');
    for (const port of unsourcedPorts(text)) {
      items.push(
        finding(
          'docs-port-unsourced',
          path,
          lineWhere(
            lines,
            ports,
            rowStarting(new RegExp(`^\\|\\s*\`?${escape(port)}\`?\\s*\\|`)),
          ),
          `${path}: port ${port} is not Memory or a context barrel and its row cites no source`,
        ),
      );
    }
  }

  const folders = new Set(features.map(({ path }) => posix.dirname(path)));
  for (const dir of [...folders].filter((d) => d.endsWith(`/${RULES}`))) {
    const own = features.filter((f) => posix.dirname(f.path) === dir);
    const index = `${dir}/README.md`;
    const written = await find(index).read();
    const lines = written?.split('\n') ?? [];
    const start = lines.findIndex((line) => line.startsWith('| ID |'));
    const end = lines.findIndex((l, i) => i > start && !l.startsWith('|'));
    const generated =
      start === -1
        ? ''
        : lines.slice(start, end === -1 ? undefined : end).join('\n');
    if (generated !== rulesTable(own)) {
      const [, context = '', slice = '', ...rest] = dir.split('/');
      items.push({
        ...finding(
          'docs-rules-index-stale',
          index,
          1,
          written === undefined
            ? `${index} does not exist; docs-rules-index writes it`
            : `${index} is not what docs-rules-index writes from the rules/*.feature files`,
        ),
        fix: {
          schematic: 'default:docs-rules-index',
          inputs: rest.length === 0 ? { context } : { context, slice },
        },
      });
    }
  }

  for (const feature of features) {
    const { path, text } = feature;
    for (const id of staleSources(history(path, text))) {
      items.push(
        finding(
          'docs-source-stale',
          path,
          ruleBlocks(text).find((block) => block.id === id)?.line ?? 1,
          `${path}: ${id} changed after its Source was recorded`,
        ),
      );
    }

    const lines = text.split('\n');
    let from = -1;
    for (const violation of scenarioViolations([feature])) {
      const name = /scenario "(.*)" is /.exec(violation)?.[1] ?? '';
      const scenario = new RegExp(
        `^\\s*(?:Scenario Outline|Scenario|Example):\\s*${escape(name)}\\s*$`,
      );
      const line = lineWhere(lines, from, (l) => scenario.test(l));
      from = line;
      items.push(finding('docs-draft-mismatch', path, line, violation));
    }

    if (owners.length > 0)
      for (const { name, line } of unownedScenarios(text, owners))
        items.push(
          finding(
            'docs-scenario-owner',
            path,
            line,
            `${path}: scenario "${name}" names no owner (${owners.map((o) => `@${o}`).join(' or ')})`,
          ),
        );
  }

  if (owners.length === 0 && features.length > 0)
    items.push(
      finding(
        'docs-scenario-owner',
        'apps',
        1,
        'apps: no app folder with a project.json, so no scenario can name an owner',
      ),
    );

  for (const { path, line, message } of ruleIdViolations(features))
    items.push(finding('docs-rule-id', path, line, message));
  for (const { path, line, message } of unbackedRules(features))
    items.push(finding('docs-rule-unbacked', path, line, message));
  return { items };
};
