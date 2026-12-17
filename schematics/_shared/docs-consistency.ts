import { table } from './lib.ts';
import {
  ruleBlocks,
  RULE_LINE,
  STATUSES,
  type Feature,
  type RuleBlock,
} from './rules.ts';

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

const featureScenario = /^\s*(?:Scenario Outline|Scenario|Example):\s*(.+)$/;

export interface ScenarioTags {
  name: string;
  /** 1-based line of the scenario. */
  line: number;
  /** The ID of the `Rule:` the scenario sits under. */
  rule: string | undefined;
  ruleTags: string[];
  /** Feature, Rule and Scenario tags together; an Examples block's tags scope its rows, not the outline. */
  tags: string[];
}

/** Every scenario of a feature with the tags it inherits from its Feature and Rule and the ones it carries. */
export const scenarioTags = (text: string): ScenarioTags[] => {
  let tags: string[] = [];
  let featureTags: string[] = [];
  let ruleTags: string[] = [];
  let rule: string | undefined;
  const found: ScenarioTags[] = [];
  text.split('\n').forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('@')) {
      tags = [...tags, ...trimmed.split(/\s+/)];
    } else if (trimmed.startsWith('Feature:')) {
      featureTags = tags;
      tags = [];
    } else if (RULE_LINE.test(line)) {
      rule = RULE_LINE.exec(line)?.[1];
      ruleTags = tags;
      tags = [];
    } else if (featureScenario.test(line)) {
      found.push({
        name: featureScenario.exec(line)?.[1] ?? '',
        line: index + 1,
        rule,
        ruleTags,
        tags: [...featureTags, ...ruleTags, ...tags],
      });
      tags = [];
    } else if (trimmed !== '') {
      tags = [];
    }
  });
  return found;
};

/** A scenario backs an assumed rule if and only if it is tagged `@draft`. */
export const scenarioViolations = (features: Feature[]): string[] =>
  features.flatMap(({ path, text }) =>
    scenarioTags(text).flatMap(({ name, rule, ruleTags, tags }) => {
      const draft = tags.includes('@draft');
      const assumed = ruleTags.includes('@assumed');
      if (assumed && !draft)
        return [
          `${path}: scenario "${name}" is not @draft but ${rule} is assumed`,
        ];
      if (draft && !assumed)
        return [
          `${path}: scenario "${name}" is @draft but ${rule ?? 'its rule'} is not assumed`,
        ];
      return [];
    }),
  );

/** The scenarios of a feature none of whose merged tags is an owner (an app folder under `apps/`). */
export const unownedScenarios = (
  text: string,
  owners: string[],
): ScenarioTags[] =>
  scenarioTags(text).filter(
    ({ tags }) => !tags.some((tag) => owners.includes(tag.slice(1))),
  );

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

/** What every feature that repeats a rule ID must repeat with it; the description is the Source line and the sentence. */
const REPEATED = {
  title: ({ title }: RuleBlock) => title,
  tags: ({ tags }: RuleBlock) => [...tags].sort().join(' '),
  'Source line and sentence': ({ source, sentence }: RuleBlock) =>
    `${source} / ${sentence}`,
};

/**
 * Rule IDs that break the scheme: every ID of a context carries that context's one prefix (the one
 * most of its IDs carry, the first by path on a tie), no two contexts share a prefix, a rule has
 * exactly one of the status tags and a Source line, and an ID repeated in several features has the
 * same title, tags, Source line and sentence in each. The first feature by path holds the reference
 * copy of a repeated ID.
 */
export const ruleIdViolations = (features: Feature[]): RuleIdViolation[] => {
  const found: RuleIdViolation[] = [];
  const add = (path: string, { id, line }: RuleBlock, message: string) =>
    found.push({ path, id, line, message: `${path}: ${message}` });
  const entries = [...features]
    .sort((a, b) => a.path.localeCompare(b.path))
    .flatMap(({ path, text }) =>
      ruleBlocks(text).map((block) => ({
        path,
        block,
        context: contextOf(path),
        prefix: block.id.split('-')[0] ?? '',
      })),
    );

  const counts = new Map<string, Map<string, number>>();
  for (const { context, prefix } of entries) {
    const prefixes = counts.get(context) ?? new Map<string, number>();
    prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1);
    counts.set(context, prefixes);
  }
  const prefixOf = new Map<string, string>();
  const owners = new Map<string, string>();
  for (const [context, prefixes] of counts) {
    const [own = ''] = [...prefixes].sort((a, b) => b[1] - a[1])[0] ?? [];
    prefixOf.set(context, own);
    const owner = owners.get(own);
    if (owner === undefined) owners.set(own, context);
    else {
      const at = entries.find(
        (entry) => entry.context === context && entry.prefix === own,
      );
      if (at)
        add(
          at.path,
          at.block,
          `${context} uses the prefix ${own}, which ${owner} already uses`,
        );
    }
  }

  const first = new Map<string, { block: RuleBlock; path: string }>();
  for (const { path, block, context, prefix } of entries) {
    const { id } = block;
    const own = prefixOf.get(context);
    if (prefix !== own)
      add(path, block, `${id} does not use the prefix ${own} of ${context}`);

    const statuses = block.tags.filter((tag) => STATUSES.includes(tag));
    if (statuses.length !== 1)
      add(
        path,
        block,
        `${id} has ${statuses.length === 0 ? `neither ${STATUSES.join(' nor ')}` : `both ${STATUSES.join(' and ')}`}`,
      );
    if (block.source === '') add(path, block, `${id} has no Source line`);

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
  return found;
};

/** The `@decided` rules that no scenario of any feature sits under, each on its `Rule:` line in the first feature by path that holds it. */
export const unbackedRules = (features: Feature[]): RuleIdViolation[] => {
  const sorted = [...features].sort((a, b) => a.path.localeCompare(b.path));
  const backed = new Set(
    sorted.flatMap(({ text }) => scenarioTags(text).map(({ rule }) => rule)),
  );
  const reported = new Set<string>();
  return sorted.flatMap(({ path, text }) =>
    ruleBlocks(text).flatMap(({ id, line, tags }) => {
      if (!tags.includes('@decided') || backed.has(id) || reported.has(id))
        return [];
      reported.add(id);
      return [
        {
          path,
          id,
          line,
          message: `${path}: ${id} is @decided and has no scenario`,
        },
      ];
    }),
  );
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
