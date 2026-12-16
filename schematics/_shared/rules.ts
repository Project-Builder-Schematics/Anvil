// The rules of a context live in its `rules/*.feature` files, one `Rule:` block each:
//
//   @decided
//   Rule: OR-15 <title>
//     Source: <where the rule comes from>
//     <the rule's sentence>
//
// This is the one parser of those blocks; the generators and the docs evaluators read them here.

export interface Feature {
  path: string;
  text: string;
}

export const STATUSES = ['@decided', '@assumed'];

export interface RuleBlock {
  id: string;
  title: string;
  /** The tag lines right above the `Rule:` line, split into tags. */
  tags: string[];
  /** The first description line without its `Source:` label; empty when no line starts with `Source:`. */
  source: string;
  /** The rest of the description, on one line. */
  sentence: string;
  /** 1-based line of the `Rule:` line. */
  line: number;
}

/** A `Rule:` line that carries an ID; the title may be empty. */
export const RULE_LINE = /^\s*Rule:\s*([A-Z]{2}-\d+)(?:\s+(.*?))?\s*$/;
/** The lines that end the description of a `Rule:`: a tag or the next keyword. */
export const ENDS_DESCRIPTION =
  /^(?:@|(?:Background|Scenario|Scenario Outline|Scenario Template|Example|Rule):)/;

export const ruleBlocks = (feature: string): RuleBlock[] => {
  const found: {
    block: Omit<RuleBlock, 'source' | 'sentence'>;
    text: string[];
  }[] = [];
  let tags: string[] = [];
  let description: string[] | undefined;
  feature.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (description && !ENDS_DESCRIPTION.test(line)) {
      if (line !== '') description.push(line);
      return;
    }
    description = undefined;
    if (line === '') return;
    if (line.startsWith('@')) {
      tags = [...tags, ...line.split(/\s+/)];
      return;
    }
    const [, id = '', title = ''] = RULE_LINE.exec(raw) ?? [];
    if (id !== '') {
      description = [];
      found.push({
        block: { id, title, tags, line: index + 1 },
        text: description,
      });
    }
    tags = [];
  });
  return found.map(({ block, text }) => {
    const [first = '', ...rest] = text;
    const labelled = first.startsWith('Source:');
    return {
      ...block,
      source: labelled ? first.replace(/^Source:\s*/, '') : '',
      sentence: (labelled ? rest : text).join(' '),
    };
  });
};

const NUMBER = /-(\d+)$/;

/**
 * The rules index of one `rules/` folder: a row per rule ID, by number, with the title, the status
 * its tag gives and a link to every feature that has the rule. Links are relative to the folder.
 */
export const rulesTable = (features: Feature[]): string => {
  const rows = new Map<string, { block: RuleBlock; files: string[] }>();
  for (const { path, text } of [...features].sort((a, b) =>
    a.path.localeCompare(b.path),
  )) {
    const file = path.slice(path.lastIndexOf('/') + 1);
    for (const block of ruleBlocks(text)) {
      const row = rows.get(block.id) ?? { block, files: [] };
      if (!row.files.includes(file)) row.files.push(file);
      rows.set(block.id, row);
    }
  }
  const number = (id: string): number => Number(NUMBER.exec(id)?.[1]);
  return [
    '| ID | Rule | Source | Features |',
    '| --- | --- | --- | --- |',
    ...[...rows.values()]
      .sort((a, b) => number(a.block.id) - number(b.block.id))
      .map(
        ({ block, files }) =>
          `| ${block.id} | ${block.title.replace(/\|/g, '\\|')} | ${block.tags.find((tag) => STATUSES.includes(tag))?.slice(1) ?? ''} | ${files.map((f) => `[${f}](${f})`).join(', ')} |`,
      ),
  ].join('\n');
};
