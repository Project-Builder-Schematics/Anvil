import { table } from './lib.ts';

export interface Version {
  /** The domain model as of one commit; a history lists the newest version first. */
  model: string;
}

export interface Feature {
  path: string;
  text: string;
}

const rules = (model: string): Map<string, { text: string; source: string }> =>
  new Map(
    table(model, 'Business rules').map(
      ([number = '', text = '', source = '']) => [number, { text, source }],
    ),
  );

const isAssumed = (source: string): boolean => source.startsWith('assumed');

/**
 * The rules whose text was last changed by a newer version than the one that last changed their
 * Source, so the Source no longer vouches for the text. A change to the Source in the same or a later
 * version clears it; a Source that already named that date does not. Rules are followed by number.
 */
export const staleSources = (history: Version[]): string[] => {
  const versions = history.map(({ model }) => rules(model));
  const current = versions[0];
  if (!current) return [];

  /** Index of the oldest version of the unbroken run, from the newest, in which the field holds. */
  const introducedBy = (number: string, field: 'text' | 'source'): number => {
    const value = current.get(number)?.[field];
    let index = 0;
    while (versions[index + 1]?.get(number)?.[field] === value) index += 1;
    return index;
  };

  return [...current.keys()].filter(
    (number) => introducedBy(number, 'text') < introducedBy(number, 'source'),
  );
};

const featureRule = /^\s*Rule:\s*([A-Z]{2}-\d+)\b/;
const featureScenario = /^\s*(?:Scenario Outline|Scenario|Example):\s*(.+)$/;

/** A scenario backs an assumed rule if and only if it is tagged `@draft`. */
export const scenarioViolations = (
  model: string,
  features: Feature[],
): string[] => {
  const byNumber = rules(model);
  return features.flatMap(({ path, text }) => {
    let tags: string[] = [];
    let featureTags: string[] = [];
    let ruleTags: string[] = [];
    let rule: string | undefined;
    const found: string[] = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('@')) {
        tags = trimmed.split(/\s+/);
      } else if (trimmed.startsWith('Feature:')) {
        featureTags = tags;
        tags = [];
      } else if (featureRule.test(line)) {
        rule = featureRule.exec(line)?.[1];
        ruleTags = tags;
        tags = [];
      } else if (featureScenario.test(line)) {
        const name = featureScenario.exec(line)?.[1] ?? '';
        const draft = [...featureTags, ...ruleTags, ...tags].includes('@draft');
        const assumed = isAssumed(byNumber.get(rule ?? '')?.source ?? '');
        if (assumed && !draft)
          found.push(
            `${path}: scenario "${name}" is not @draft but ${rule} is assumed`,
          );
        if (draft && !assumed)
          found.push(
            `${path}: scenario "${name}" is @draft but ${rule ?? 'its rule'} is not assumed`,
          );
        tags = [];
      } else if (trimmed !== '') {
        tags = [];
      }
    }
    return found;
  });
};

const NOT_CONFIRMED =
  /\b(?:wait(?:s|ing)? for|(?:is|are|was|were|been) not (?:yet )?(?:confirmed|approved|decided)|(?:has|have) not (?:yet )?(?:confirmed|approved)|unconfirmed|pending confirmation)/i;
const CONFIRMED =
  /\b(?:was|were|is|are|been)\s+(?:\S+\s+){0,6}?(?:confirmed|approved|decided)\b/i;

/** `OR-3 to OR-5 and OR-9` → ['OR-3', 'OR-4', 'OR-5', 'OR-9']; rules named inside parentheses are asides and skipped. */
const citedRules = (clause: string): string[] =>
  [
    ...clause
      .replace(/\([^)]*\)/g, '')
      .matchAll(/\b([A-Z]{2})-(\d+)(?:\s+to\s+\1-(\d+))?\b/g),
  ].flatMap(([, prefix = '', from = '0', to = from]) =>
    Array.from(
      { length: Number(to) - Number(from) + 1 },
      (_, i) => `${prefix}-${String(Number(from) + i)}`,
    ),
  );

/** The prose of the Business rules section must say of each rule it cites what its Source says. */
export const statusViolations = (model: string): string[] => {
  const byNumber = rules(model);
  const prose = model
    .split(/^## Business rules\s*$/m)[1]
    ?.split(/^## /m)[0]
    ?.split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('|'))
    .join(' ');
  const clauses = (prose ?? '').split(/;|\.(?=\s|$)/).map((c) => c.trim());
  const allDecided = [...byNumber.values()].every(
    ({ source }) => !isAssumed(source),
  );

  return clauses.flatMap((clause) => {
    const cited = citedRules(clause).filter((n) => byNumber.has(n));
    const decided = cited.filter(
      (n) => !isAssumed(byNumber.get(n)?.source ?? ''),
    );
    const assumed = cited.filter((n) =>
      isAssumed(byNumber.get(n)?.source ?? ''),
    );
    if (NOT_CONFIRMED.test(clause))
      return (cited.length > 0 ? decided.length > 0 : allDecided)
        ? [
            `"${clause}" awaits a confirmation the Source column records${decided.length > 0 ? ` for ${decided.join(', ')}` : ''}`,
          ]
        : [];
    if (CONFIRMED.test(clause) && assumed.length > 0)
      return [
        `"${clause}" says ${assumed.join(', ')} are confirmed but they are assumed`,
      ];
    return [];
  });
};

/** Ports whose `Adapter today` is neither `Memory` nor `@<context>` and whose row links no source. */
export const unsourcedPorts = (model: string): string[] =>
  table(model, 'Driven ports')
    .filter(
      (cells) =>
        !/^(?:Memory\b|@[a-z])/.test(cells[2] ?? '') &&
        !cells.some((cell) => /\]\(https?:\/\/|https?:\/\//.test(cell)),
    )
    .map(([port = '']) => port);

export interface RuleIdViolation {
  path: string;
  id: string;
  message: string;
}

const contextOf = (path: string): string => path.split('/')[1] ?? '';

/**
 * Rule IDs that break the scheme: every ID of a context carries that context's one prefix, no two
 * contexts share a prefix, a table numbers an ID once, a feature's `Rule:` is in its context's table,
 * and an ID has one title in every feature that repeats it.
 */
export const ruleIdViolations = (
  models: { path: string; text: string }[],
  features: Feature[],
): RuleIdViolation[] => {
  const found: RuleIdViolation[] = [];
  const add = (path: string, id: string, message: string) =>
    found.push({ path, id, message: `${path}: ${message}` });
  const owners = new Map<string, string>();
  const known = new Map<string, Set<string>>();

  for (const { path, text } of models) {
    const context = contextOf(path);
    const ids = table(text, 'Business rules').map(([id = '']) => id);
    const prefix = ids[0]?.split('-')[0];
    if (prefix !== undefined) {
      const owner = owners.get(prefix);
      if (owner !== undefined && owner !== context)
        add(
          path,
          ids[0] ?? '',
          `${context} uses the prefix ${prefix}, which ${owner} already uses`,
        );
      else owners.set(prefix, context);
    }
    const seen = known.get(context) ?? new Set<string>();
    for (const id of ids) {
      if (!id.startsWith(`${prefix ?? ''}-`))
        add(
          path,
          id,
          `${id} does not use the prefix ${prefix ?? ''} of ${context}`,
        );
      if (seen.has(id)) add(path, id, `${id} is numbered twice`);
      seen.add(id);
    }
    known.set(context, seen);
  }

  const titles = new Map<string, { title: string; path: string }>();
  for (const { path, text } of features) {
    for (const [, id = '', title = ''] of text.matchAll(
      /^\s*Rule:\s*([A-Z]{2}-\d+)\s+(.*?)\s*$/gm,
    )) {
      const first = titles.get(id);
      if (first === undefined) titles.set(id, { title, path });
      else if (first.title !== title)
        add(
          path,
          id,
          `${id} is titled "${title}" here and "${first.title}" in ${first.path}`,
        );
      if (!known.get(contextOf(path))?.has(id))
        add(
          path,
          id,
          `${id} is not in the Business rules table of ${contextOf(path)}`,
        );
    }
  }
  return found;
};

/**
 * `git log --follow --name-only --format=%H` → each commit with the path the file had in it, newest
 * first. A merge prints no name line, so it keeps the path of the newer entry.
 */
export const logEntries = (
  log: string,
  path: string,
): { sha: string; path: string }[] => {
  const entries: { sha: string; path: string }[] = [];
  for (const line of log.split('\n').filter(Boolean)) {
    if (/^[0-9a-f]{40}$/.test(line))
      entries.push({ sha: line, path: entries.at(-1)?.path ?? path });
    else {
      const last = entries.at(-1);
      if (last) last.path = line;
    }
  }
  return entries;
};
