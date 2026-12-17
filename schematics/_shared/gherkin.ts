// Pending quickpickle step definitions from a feature's phrases.

import { ENDS_DESCRIPTION, RULE_LINE } from './rules.ts';

interface Phrase {
  keyword: 'Given' | 'When' | 'Then';
  text: string;
  /** Cucumber expression: quoted strings become {string}, bare integers {int}, decimals {float}. */
  expression: string;
  params: string[];
}

export const cells = (row: string): string[] =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

/**
 * The feature with each Scenario Outline written out once per Examples row, as quickpickle runs it:
 * a step binds to the values it receives, never to its `<placeholder>`.
 */
const expandOutlines = (feature: string): string[] => {
  const out: string[] = [];
  const lines = feature.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!/^\s*Scenario (Outline|Template):/.test(line)) {
      out.push(line);
      continue;
    }
    out.push(line);
    const steps: string[] = [];
    const rows: Record<string, string>[] = [];
    let header: string[] | undefined;
    let inExamples = false;
    for (i++; i < lines.length; i++) {
      const next = (lines[i] ?? '').trim();
      if (/^(Scenario|Rule|Feature|Background|@)/.test(next)) break;
      if (/^(Examples|Scenarios):/.test(next)) {
        inExamples = true;
        header = undefined;
      } else if (inExamples && next.startsWith('|')) {
        const values = cells(next);
        if (header === undefined) header = values;
        else {
          const names = header;
          rows.push(
            Object.fromEntries(values.map((v, k) => [names[k] ?? '', v])),
          );
        }
      } else if (!inExamples) steps.push(lines[i] ?? '');
    }
    i--;
    for (const row of rows)
      out.push(
        ...steps.map((step) =>
          step.replace(/<([^>]+)>/g, (all, name: string) => row[name] ?? all),
        ),
      );
  }
  return out;
};

/** Every distinct step of a feature, in order; And/But take the keyword of the step before them. */
export const phrases = (feature: string): Phrase[] => {
  const seen = new Map<string, Phrase>();
  let keyword: Phrase['keyword'] = 'Given';
  let inDocString = false;
  let describing = false;
  const lines = expandOutlines(feature);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (line.startsWith('"""')) inDocString = !inDocString;
    if (inDocString) return;
    // A Rule's sentence may start like a step ("When the gateway declines ...").
    if (describing && !ENDS_DESCRIPTION.test(line)) return;
    // Own scan, not `ruleBlocks`: this one skips lines in place while the outlines expand, and needs no blocks.
    describing = RULE_LINE.test(line);
    const m = /^(Given|When|Then|And|But|\*)\s+(.+)$/.exec(line);
    const text = m?.[2];
    if (!m || text === undefined) return;
    if (m[1] === 'Given' || m[1] === 'When' || m[1] === 'Then') keyword = m[1];
    const params: string[] = [];
    // One pass, so a digit inside a quoted string is part of the string and an escape never meets a parameter.
    const expression = text.replace(
      /"[^"]*"|(?<![\w{])-?\d+(?:\.\d+)?(?![\w}])|[\\(){}/]/g,
      (token) => {
        if (token.startsWith('"')) {
          params.push(`arg${String(params.length)}: string`);
          return '{string}';
        }
        if (/^-?\d/.test(token)) {
          params.push(`arg${String(params.length)}: number`);
          return token.includes('.') ? '{float}' : '{int}';
        }
        return `\\${token}`;
      },
    );
    if (lines[i + 1]?.trim().startsWith('|')) params.push('table: DataTable');
    if (!seen.has(expression))
      seen.set(expression, { keyword, text, expression, params });
  });
  // {float} also matches an integer; binding both would make quickpickle report an ambiguous step.
  // Phrases that differ only in which numbers are decimals share one binding with every number a {float}.
  const byShape = new Map<string, Phrase>();
  for (const p of seen.values()) {
    const shape = p.expression.replaceAll('{int}', '{float}');
    const kept = byShape.get(shape);
    if (!kept) byShape.set(shape, p);
    else if (shape !== kept.expression)
      byShape.set(shape, { ...kept, expression: shape });
  }
  return [...byShape.values()];
};

const quoted = (text: string): string =>
  `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** The expression as a single-quoted TypeScript literal. */
const literal = (p: Phrase): string => quoted(p.expression);

/** quickpickle passes a step that returns "skipped" and fails one that throws, so a pending step throws. */
export const binding = (p: Phrase): string =>
  `${p.keyword}(${literal(p)}, ${p.params.length ? `(_world, ${p.params.join(', ')}) ` : '() '}=> {\n  throw new Error(${quoted(`step not implemented: ${p.text}`)});\n});`;

const bound = (siblings: string[], p: Phrase): boolean =>
  siblings.some((source) => source.includes(literal(p)));

/**
 * What the steps file of one use case holds: the quickpickle names it imports and a pending
 * binding per phrase no sibling file binds yet; undefined when every phrase is bound already.
 */
export const stepsOptions = (
  feature: string,
  siblings: string[],
): { imports: string; bindings: string } | undefined => {
  const own = phrases(feature).filter((p) => !bound(siblings, p));
  if (own.length === 0) return undefined;
  const keywords = [...new Set(own.map((p) => p.keyword))].sort();
  const table = own.some((p) => p.params.includes('table: DataTable'))
    ? ['type DataTable']
    : [];
  return {
    imports: [...keywords, ...table].join(', '),
    bindings: own.map(binding).join('\n\n'),
  };
};
