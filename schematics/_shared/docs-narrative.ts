import { type Feature, ruleBlocks } from './rules.ts';

export interface NarrativeViolation {
  rule: 'docs-narrative-unknown-rule' | 'docs-narrative-uncited-rule';
  path: string;
  line: number;
  message: string;
}

/** A token shaped like a rule ID: two capitals, a dash, digits. */
const ID_TOKEN = /\b[A-Z]{2}-\d+\b/g;

/**
 * The narrative chapters (`docs/narrative/*.md`) cite rules by ID. A token shaped like an ID that no
 * feature declares is reported on its line; a rule no chapter cites is reported on its `Rule:` line
 * in the first feature by path. No chapter, no findings: the repo has no narrative yet.
 */
export const narrativeViolations = (
  features: Feature[],
  chapters: Feature[],
): NarrativeViolation[] => {
  if (chapters.length === 0) return [];
  const rules = [...features]
    .sort((a, b) => a.path.localeCompare(b.path))
    .flatMap(({ path, text }) =>
      ruleBlocks(text).map(({ id, line }) => ({ id, path, line })),
    );
  const known = new Set(rules.map(({ id }) => id));
  const cited = new Set<string>();
  const found: NarrativeViolation[] = [];

  for (const { path, text } of chapters)
    text.split('\n').forEach((content, index) => {
      for (const [id] of content.matchAll(ID_TOKEN)) {
        if (known.has(id)) cited.add(id);
        else
          found.push({
            rule: 'docs-narrative-unknown-rule',
            path,
            line: index + 1,
            message: `${path}: ${id} is not a rule in any feature`,
          });
      }
    });

  const reported = new Set<string>();
  for (const { id, path, line } of rules) {
    if (cited.has(id) || reported.has(id)) continue;
    reported.add(id);
    found.push({
      rule: 'docs-narrative-uncited-rule',
      path,
      line,
      message: `${path}: ${id} is cited by no chapter of docs/narrative`,
    });
  }
  return found;
};
