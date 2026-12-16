import { table } from './lib.ts';
import { ruleBlocks, STATUSES, type Feature, type RuleBlock } from './rules.ts';

export interface Version {
  /** A feature as of one commit; a history lists the newest version first. */
  text: string;
}

/** What a rule says and what vouches for it; the status tags are neither. */
const FIELDS = {
  text: ({ title, sentence }: RuleBlock) => `${title}\n${sentence}`,
  source: ({ source }: RuleBlock) => source,
};

/**
 * The rules whose text was last changed by a newer version than the one that last changed their
 * Source, so the Source no longer vouches for the text. A change to the Source in the same or a later
 * version clears it; a Source that already named that date does not. Rules are followed by ID.
 */
export const staleSources = (history: Version[]): string[] => {
  const versions = history.map(
    ({ text }) => new Map(ruleBlocks(text).map((block) => [block.id, block])),
  );
  const current = versions[0];
  if (!current) return [];

  /** Index of the oldest version of the unbroken run, from the newest, in which the field holds. */
  const introducedBy = (id: string, field: keyof typeof FIELDS): number => {
    const read = (version?: Map<string, RuleBlock>): string | undefined => {
      const block = version?.get(id);
      return block && FIELDS[field](block);
    };
    const value = read(current);
    let index = 0;
    while (read(versions[index + 1]) === value) index += 1;
    return index;
  };

  return [...current.keys()].filter(
    (id) => introducedBy(id, 'text') < introducedBy(id, 'source'),
  );
};

const featureRule = /^\s*Rule:\s*([A-Z]{2}-\d+)\b/;
const featureScenario = /^\s*(?:Scenario Outline|Scenario|Example):\s*(.+)$/;

/** A scenario backs an assumed rule if and only if it is tagged `@draft`. */
export const scenarioViolations = (features: Feature[]): string[] =>
  features.flatMap(({ path, text }) => {
    let tags: string[] = [];
    let featureTags: string[] = [];
    let ruleTags: string[] = [];
    let rule: string | undefined;
    const found: string[] = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('@')) {
        tags = [...tags, ...trimmed.split(/\s+/)];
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
        const assumed = ruleTags.includes('@assumed');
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
  /** The `Rule:` line. */
  line: number;
  message: string;
}

const contextOf = (path: string): string => path.split('/')[1] ?? '';

/** What every feature that repeats a rule ID must repeat with it. */
const REPEATED = {
  title: ({ title }: RuleBlock) => title,
  tags: ({ tags }: RuleBlock) => [...tags].sort().join(' '),
  description: ({ source, sentence }: RuleBlock) => `${source} / ${sentence}`,
};

/**
 * Rule IDs that break the scheme: every ID of a context carries that context's one prefix, no two
 * contexts share a prefix, a rule has exactly one of the status tags, and an ID repeated in several
 * features has the same title, tags and description in each. Features come sorted by path.
 */
export const ruleIdViolations = (features: Feature[]): RuleIdViolation[] => {
  const found: RuleIdViolation[] = [];
  const add = (path: string, { id, line }: RuleBlock, message: string) =>
    found.push({ path, id, line, message: `${path}: ${message}` });
  const prefixOf = new Map<string, string>();
  const owners = new Map<string, string>();
  const first = new Map<string, { block: RuleBlock; path: string }>();

  for (const { path, text } of features) {
    const context = contextOf(path);
    for (const block of ruleBlocks(text)) {
      const { id } = block;
      const prefix = id.split('-')[0] ?? '';
      const own = prefixOf.get(context);
      if (own === undefined) {
        prefixOf.set(context, prefix);
        const owner = owners.get(prefix);
        if (owner !== undefined && owner !== context)
          add(
            path,
            block,
            `${context} uses the prefix ${prefix}, which ${owner} already uses`,
          );
        else owners.set(prefix, context);
      } else if (prefix !== own)
        add(path, block, `${id} does not use the prefix ${own} of ${context}`);

      const statuses = block.tags.filter((tag) => STATUSES.includes(tag));
      if (statuses.length !== 1)
        add(
          path,
          block,
          `${id} has ${statuses.length === 0 ? `neither ${STATUSES.join(' nor ')}` : `both ${STATUSES.join(' and ')}`}`,
        );

      const seen = first.get(id);
      if (seen === undefined) first.set(id, { block, path });
      else
        for (const [field, read] of Object.entries(REPEATED))
          if (read(block) !== read(seen.block))
            add(
              path,
              block,
              `${id} has the ${field} "${read(block)}" here and "${read(seen.block)}" in ${seen.path}`,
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
