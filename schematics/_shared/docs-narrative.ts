import { createHash } from 'node:crypto';
import {
  type Feature,
  ENDS_DESCRIPTION,
  RULE_LINE,
  ruleBlocks,
} from './rules.ts';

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

export const sha = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

/** What a hash reads of a block of lines: no blank lines or tags, no trailing spaces. */
export const stepLines = (lines: string[]): string[] =>
  lines
    .filter((line) => line.trim() !== '' && !line.trim().startsWith('@'))
    .map((line) => line.trimEnd());

/** The body of a rule in one feature: every line after its description up to the next `Rule:`, tags left out. */
const ruleSteps = (text: string, id: string): string[] => {
  const steps: string[] = [];
  let inside = false;
  let describing = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (describing && !ENDS_DESCRIPTION.test(line)) continue;
    describing = false;
    if (RULE_LINE.test(raw)) {
      inside = RULE_LINE.exec(raw)?.[1] === id;
      describing = true;
    } else if (inside) steps.push(raw);
  }
  return stepLines(steps);
};

/**
 * What a chapter must still agree with: the rule's title and sentence, and the scenario lines of
 * every feature that repeats it, by feature path. Status tags and the `Source:` line are left out,
 * so a decision moving to implemented or a provenance edit asks for no review.
 */
export const ruleHash = (id: string, features: Feature[]): string => {
  const own = [...features]
    .sort((a, b) => a.path.localeCompare(b.path))
    .filter(({ text }) => ruleBlocks(text).some((block) => block.id === id));
  const first = ruleBlocks(own[0]?.text ?? '').find((block) => block.id === id);
  return sha(
    JSON.stringify([
      first?.title,
      first?.sentence,
      own.map(({ text }) => ruleSteps(text, id)),
    ]),
  );
};

export interface Paragraph {
  line: number;
  text: string;
  ids: string[];
}

/** The blank-line-separated blocks of a chapter that cite at least one rule ID. */
export const paragraphs = (chapter: string): Paragraph[] => {
  const found: Paragraph[] = [];
  let block: string[] = [];
  let start = 0;
  const flush = () => {
    const text = block.join('\n');
    const ids = [...new Set(text.match(ID_TOKEN))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    if (ids.length > 0) found.push({ line: start, text, ids });
    block = [];
  };
  chapter.split('\n').forEach((raw, index) => {
    if (raw.trim() === '') flush();
    else {
      if (block.length === 0) start = index + 1;
      block.push(raw.trimEnd());
    }
  });
  flush();
  return found;
};

export type Lock = Record<
  string,
  { paragraph: string; rules: Record<string, string> }[]
>;

const known = (features: Feature[]): Set<string> =>
  new Set(features.flatMap(({ text }) => ruleBlocks(text).map(({ id }) => id)));

const byPath = (chapters: Feature[]): Feature[] =>
  [...chapters].sort((a, b) => a.path.localeCompare(b.path));

/** For each chapter with cited paragraphs: the hash of each paragraph and of each rule it cites. */
export const buildLock = (chapters: Feature[], features: Feature[]): Lock => {
  const ids = known(features);
  return Object.fromEntries(
    byPath(chapters)
      .map(
        ({ path, text }) =>
          [
            path,
            paragraphs(text).map((paragraph) => ({
              paragraph: sha(paragraph.text),
              rules: Object.fromEntries(
                paragraph.ids
                  .filter((id) => ids.has(id))
                  .map((id) => [id, ruleHash(id, features)]),
              ),
            })),
          ] as const,
      )
      .filter(([, entries]) => entries.length > 0),
  );
};

export interface StaleFinding {
  path: string;
  line: number;
  message: string;
}

const chapterName = (path: string): string => {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
  return /^\d+/.exec(name)?.[0] ?? name;
};

/** Paragraphs the lock no longer matches: a cited rule changed, or the paragraph itself did. */
export const staleParagraphs = (
  lock: Lock,
  chapters: Feature[],
  features: Feature[],
): StaleFinding[] => {
  const ids = known(features);
  return byPath(chapters).flatMap(({ path, text }) =>
    paragraphs(text).flatMap(({ line, text: body, ids: cited }) => {
      const entry = (lock[path] ?? []).find(
        ({ paragraph }) => paragraph === sha(body),
      );
      const name = chapterName(path);
      if (!entry)
        return [
          {
            path,
            line,
            message: `paragraph changed; review chapter ${name} and accept it with docs-narrative-lock`,
          },
        ];
      return cited
        .filter(
          (id) =>
            ids.has(id) &&
            id in entry.rules &&
            entry.rules[id] !== ruleHash(id, features),
        )
        .map((id) => ({
          path,
          line,
          message: `${id} changed; review chapter ${name}`,
        }));
    }),
  );
};
