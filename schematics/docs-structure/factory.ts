import type { Result } from './schema.generated.ts';
import { find, glob } from '@pbuilder/sdk/commons';
import { DOMAIN_MODEL, docsDir, subdomainNames } from '../_shared/lib.ts';

type Item = Result['items'][number];
type Sections = Record<string, string[]>;

const README = 'README.md';
const GLOSSARY = 'glossary.md';
/** Folders of `docs/` that hold no bounded context. */
const NOT_CONTEXTS = ['adr', 'narrative'];

/** The sections of each file `hex-context-docs` writes, with the columns of the table under each one. */
const README_SECTIONS: Sections = {
  Classification: ['Axis', 'Value', 'What it decides'],
  'Context map': ['Depends on', 'Relationship'],
  Subdomains: ['Subdomain', 'Responsibility'],
};
const NESTED_GLOSSARY_SECTIONS: Sections = {
  'Global terms': [],
  Subdomains: [],
};
const DOMAIN_MODEL_SECTIONS: Sections = {
  Aggregates: [
    'Aggregate',
    'Root entity',
    'Invariants it protects',
    'Changed by',
  ],
  Entities: [
    'Entity',
    'Identity',
    'Attributes',
    'Inside aggregate',
    'Lifecycle',
  ],
  'Value objects': ['Value object', 'Attributes', 'Validation', 'Used by'],
  'Use cases': ['Use case', 'Command', 'Result', 'Driven ports', 'Feature'],
  'Domain events': ['Event', 'Published when', 'Payload', 'Consumers'],
  'Driven ports': ['Port', 'Answers', 'Adapter today', 'Contract'],
  'Driving adapters': ['Route', 'Use case', 'Answers', 'Caller'],
};

const headerCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.replace(/`/g, '').trim());

/** The 1-based line of `## heading` and of the first table row under it, when there is one. */
const locate = (text: string, heading: string) => {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trimEnd() === `## ${heading}`);
  if (at === -1) return undefined;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  const rows = lines.slice(at + 1, end === -1 ? undefined : end);
  const header = rows.findIndex((l) => l.startsWith('|'));
  return {
    heading: at + 1,
    header: header === -1 ? undefined : at + 2 + header,
    columns: header === -1 ? [] : headerCells(rows[header] ?? ''),
  };
};

const rowLine = (readme: string, name: string): number => {
  const lines = readme.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === '## Subdomains');
  const at = lines.findIndex(
    (l, i) =>
      i > start &&
      l.startsWith('|') &&
      (headerCells(l)[0] ?? '').startsWith(`[${name}]`),
  );
  return at === -1 ? Math.max(start + 1, 1) : at + 1;
};

const at = (path: string, line: number): Pick<Item, 'path' | 'range'> => ({
  path,
  range: { start: { line, column: 1 } },
});

const checkSections = (
  path: string,
  text: string,
  required: Sections,
): Item[] =>
  Object.entries(required).flatMap(([name, columns]): Item[] => {
    const found = locate(text, name);
    if (found === undefined)
      return [
        {
          rule: 'docs-section-missing',
          severity: 'error',
          ...at(path, 1),
          message: `${path} has no "## ${name}" section`,
        },
      ];
    const missing = columns.filter((c) => !found.columns.includes(c));
    if (missing.length === 0) return [];
    return [
      {
        rule: 'docs-column-missing',
        severity: 'error',
        ...at(path, found.header ?? found.heading),
        message: `The ${name} table in ${path} lacks the ${missing.length === 1 ? 'column' : 'columns'} ${missing.map((c) => `"${c}"`).join(', ')}`,
      },
    ];
  });

export default async (): Promise<Result> => {
  const items: Item[] = [];
  const docs = await glob('docs/**/*.md');
  const contexts = [
    ...new Set(
      docs.flatMap(({ path }) => {
        const [, context] = /^docs\/([^/]+)\/.+$/.exec(path) ?? [];
        return context === undefined || NOT_CONTEXTS.includes(context)
          ? []
          : [context];
      }),
    ),
  ].sort();

  for (const context of contexts) {
    const dir = docsDir(context);
    const readmePath = `${dir}/${README}`;
    const readme = await find(readmePath).read();
    const names = readme === undefined ? undefined : subdomainNames(readme);
    const fix = (): NonNullable<Item['fix']> => ({
      schematic: 'default:hex-context-docs',
      inputs: {
        context,
        ...(names && names.length > 0 ? { subdomains: names.join(',') } : {}),
      },
    });
    const missing = (path: string, anchor: Pick<Item, 'path' | 'range'>) =>
      items.push({
        rule: 'docs-file-missing',
        severity: 'error',
        ...anchor,
        message: `${path} does not exist; hex-context-docs writes it`,
        fix: fix(),
      });

    const owned = docs
      .map((d) => d.path)
      .filter((p) => p.startsWith(`${dir}/`))
      .sort();
    const anchorFile = readme === undefined ? owned[0] : readmePath;
    if (anchorFile === undefined) continue;
    if (readme === undefined) missing(readmePath, at(anchorFile, 1));
    else items.push(...checkSections(readmePath, readme, README_SECTIONS));

    const subdomains = names && names.length > 0 ? names : [context];
    const nested = subdomains.length > 1;
    const glossaryPath = `${dir}/${GLOSSARY}`;
    const glossary = await find(glossaryPath).read();
    if (glossary === undefined) missing(glossaryPath, at(anchorFile, 1));
    else if (nested)
      items.push(
        ...checkSections(glossaryPath, glossary, NESTED_GLOSSARY_SECTIONS),
      );

    for (const name of subdomains) {
      const sub = nested ? `${dir}/${name}` : dir;
      const anchor = at(
        anchorFile,
        readme === undefined || names === undefined || names.length === 0
          ? 1
          : rowLine(readme, name),
      );
      const modelPath = `${sub}/${DOMAIN_MODEL}`;
      const model = await find(modelPath).read();
      if (model === undefined) missing(modelPath, anchor);
      else
        items.push(...checkSections(modelPath, model, DOMAIN_MODEL_SECTIONS));
      if (nested && (await find(`${sub}/${GLOSSARY}`).read()) === undefined)
        missing(`${sub}/${GLOSSARY}`, anchor);
    }
  }
  return { items };
};
