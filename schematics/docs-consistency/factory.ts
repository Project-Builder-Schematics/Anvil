import type { Result } from './schema.generated.ts';
import { posix, resolve } from 'node:path';
import { find, glob } from '@pbuilder/sdk/commons';
import { DOMAIN_MODEL, RULES } from '../_shared/lib.ts';
import {
  ruleIdViolations,
  scenarioViolations,
  staleSources,
  statusViolations,
  unsourcedPorts,
} from '../_shared/docs-consistency.ts';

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
const history = (path: string, working: string): { model: string }[] => {
  const git = (...args: string[]) => {
    const { stdout, exitCode } = Bun.spawnSync(['git', ...args], {
      cwd: workspace,
    });
    return exitCode === 0 ? stdout.toString() : undefined;
  };
  const lines =
    git('log', '--follow', '--name-only', '--format=%H', '--', path)
      ?.split('\n')
      .filter(Boolean) ?? [];
  const versions = [
    working,
    ...lines.flatMap((line, i, all) =>
      /^[0-9a-f]{40}$/.test(line)
        ? [git('show', `${line}:${all[i + 1] ?? path}`) ?? '']
        : [],
    ),
  ];
  return versions
    .filter((text, i) => text !== versions[i - 1])
    .map((model) => ({ model }));
};

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default async (): Promise<Result> => {
  const items: Item[] = [];
  const models = await glob(`docs/**/${DOMAIN_MODEL}`);
  const features = await glob('docs/**/*.feature');

  for (const { path } of models.sort((a, b) => a.path.localeCompare(b.path))) {
    const text = (await find(path).read()) ?? '';
    const lines = text.split('\n');

    const rules = headingAt(lines, 'Business rules');
    for (const rule of staleSources(history(path, text))) {
      items.push(
        finding(
          'docs-source-stale',
          path,
          lineWhere(
            lines,
            rules,
            rowStarting(new RegExp(`^\\|\\s*${rule}\\s*\\|`)),
          ),
          `${path}: ${rule} changed after its Source was recorded`,
        ),
      );
    }

    for (const violation of statusViolations(text)) {
      const clause = /^"(.*?)" (?:awaits|says)/s.exec(violation)?.[1] ?? '';
      const head = clause.slice(0, 40);
      items.push(
        finding(
          'docs-confirmation-mismatch',
          path,
          lineWhere(
            lines,
            rules,
            (l) => !l.startsWith('|') && l.includes(head),
          ),
          `${path}: ${violation}`,
        ),
      );
    }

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

    const dir = `${posix.dirname(posix.dirname(path))}/${RULES}/`;
    for (const { path: featurePath } of features
      .filter(
        (f) =>
          f.path.startsWith(dir) && !f.path.slice(dir.length).includes('/'),
      )
      .sort((a, b) => a.path.localeCompare(b.path))) {
      const featureText = (await find(featurePath).read()) ?? '';
      const featureLines = featureText.split('\n');
      let from = -1;
      for (const violation of scenarioViolations(text, [
        { path: featurePath, text: featureText },
      ])) {
        const name = /scenario "(.*)" is /.exec(violation)?.[1] ?? '';
        const scenario = new RegExp(
          `^\\s*(?:Scenario Outline|Scenario|Example):\\s*${escape(name)}\\s*$`,
        );
        const line = lineWhere(featureLines, from, (l) => scenario.test(l));
        from = line;
        items.push(
          finding('docs-draft-mismatch', featurePath, line, violation),
        );
      }
    }
  }
  const read = async (paths: { path: string }[]) =>
    Promise.all(
      paths
        .map(({ path }) => path)
        .sort((a, b) => a.localeCompare(b))
        .map(async (path) => ({ path, text: (await find(path).read()) ?? '' })),
    );
  const texts = await read([...models, ...features]);
  for (const { path, id, message } of ruleIdViolations(
    texts.filter(({ path }) => path.endsWith(DOMAIN_MODEL)),
    texts.filter(({ path }) => path.endsWith('.feature')),
  )) {
    const lines = texts.find((t) => t.path === path)?.text.split('\n') ?? [];
    const at = new RegExp(`(?<![\\w-])${id}(?![\\w-])`);
    items.push(
      finding(
        'docs-rule-id',
        path,
        lineWhere(lines, -1, (l) => at.test(l)),
        message,
      ),
    );
  }
  return { items };
};
