import type { Result } from './schema.generated.ts';
import { find, glob } from '@pbuilder/sdk/commons';
import { ESLINT_CONFIG, RELATIONSHIPS, table } from '../_shared/lib.ts';

const HEADING = 'Context map';

/** The line of `## Context map` and of each of its data rows, by provider (1-based; 0 when absent). */
const positions = (readme: string) => {
  const lines = readme.split('\n');
  const heading = lines.findIndex((l) => l.trim() === `## ${HEADING}`);
  const end = lines.findIndex((l, i) => i > heading && l.startsWith('## '));
  const rows = new Map<string, number>();
  if (heading >= 0)
    lines
      .map((line, i) => ({ line, at: i + 1 }))
      .slice(heading + 1, end < 0 ? undefined : end)
      .filter(({ line }) => line.startsWith('|'))
      .slice(2)
      .forEach(({ line, at }) =>
        rows.set(line.replace(/^\||\|.*$/g, '').replace(/[`\s]/g, ''), at),
      );
  return { heading: heading + 1, rows };
};

/** The `contexts` and `contextRelations` literals of eslint.config.mjs, read as text. */
const lintedRelations = (config: string) => {
  const quoted = (text: string) =>
    [...text.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
  const contexts = quoted(
    /const contexts = \[([^\]]*)\]/.exec(config)?.[1] ?? '',
  );
  const edges = [
    ...(
      /const contextRelations = \[([\s\S]*?)\n\];/.exec(config)?.[1] ?? ''
    ).matchAll(/\[([^\]]*)\]/g),
  ].map((m) => quoted(m[1] ?? ''));
  return { contexts, edges };
};

export default async (): Promise<Result> => {
  const items: Result['items'] = [];
  const config = await find(ESLINT_CONFIG).read();
  const linted = config === undefined ? undefined : lintedRelations(config);
  const readmes = await glob('docs/*/README.md');

  for (const { path } of readmes.sort((a, b) => a.path.localeCompare(b.path))) {
    const readme = (await find(path).read()) ?? '';
    const context = path.split('/')[1] ?? '';
    const { heading, rows } = positions(readme);
    const documented = table(readme, HEADING);

    for (const [provider = '', relationship = ''] of documented) {
      if (RELATIONSHIPS.includes(relationship)) continue;
      items.push({
        rule: 'context-map-relationship-unknown',
        severity: 'error',
        path,
        range: { start: { line: rows.get(provider) ?? heading, column: 1 } },
        message: `${provider} has the relationship "${relationship}"; use ${RELATIONSHIPS.slice(0, -1).join(', ')} or ${RELATIONSHIPS.at(-1)}`,
      });
    }

    if (linted === undefined || !linted.contexts.includes(context)) continue;
    const allowed = linted.edges
      .filter(([from]) => from === context)
      .map(([, to = '']) => to);
    const listed = documented.map(([provider = '']) => provider);
    for (const to of allowed.filter((t) => !listed.includes(t)))
      items.push({
        rule: 'context-map-lint-mismatch',
        severity: 'error',
        path,
        range: { start: { line: Math.max(heading, 1), column: 1 } },
        message: `${ESLINT_CONFIG} lets ${context} depend on ${to}, but the ${HEADING} does not list it`,
      });
    for (const provider of listed.filter((p) => !allowed.includes(p)))
      items.push({
        rule: 'context-map-lint-mismatch',
        severity: 'error',
        path,
        range: { start: { line: rows.get(provider) ?? heading, column: 1 } },
        message: `the ${HEADING} lists ${provider}, but ${ESLINT_CONFIG} does not let ${context} depend on it`,
      });
  }
  return { items };
};
