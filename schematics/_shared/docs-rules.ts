import { find } from '@pbuilder/sdk/commons';
import { scenarioTags } from './docs-consistency.ts';
import { sha, stepLines } from './docs-narrative.ts';
import { cells } from './gherkin.ts';
import { readGlob } from './lib.ts';
import type { Feature } from './rules.ts';

export const BASELINE = 'docs/rules.baseline.json';

export interface ScenarioEntry {
  feature: string;
  rule: string;
  name: string;
  /** 1-based line of the `Scenario:` line. */
  line: number;
  /** Hash of the steps and Examples rows; the name is part of the key, so it is not hashed. */
  hash: string;
  /** What the baseline lists: feature path, rule ID, scenario name and hash. */
  key: string;
  /** The titles quickpickle gives the scenario's tests, tags left out: one per Examples row of an outline. */
  titles: string[];
}

const SCENARIO_END =
  /^(?:Scenario(?: Outline)?:|Example:|Rule:|Feature:|Background:)/;

/** The lines under a `Scenario:` line up to the next scenario, rule or feature. */
const bodyOf = (lines: string[], line: number): string[] => {
  const rest = lines.slice(line);
  const end = rest.findIndex((l) => SCENARIO_END.test(l.trim()));
  return end === -1 ? rest : rest.slice(0, end);
};

/** vitest names an outline's test per row, with each `<column>` of the name as the quoted cell value. */
const titlesOf = (heading: string, name: string, body: string[]): string[] => {
  const rows: Record<string, string>[] = [];
  let header: string[] | undefined;
  for (const raw of body) {
    const line = raw.trim();
    if (/^(?:Examples|Scenarios):/.test(line)) header = undefined;
    else if (line.startsWith('|')) {
      const values = cells(line);
      if (header === undefined) header = values;
      else
        rows.push(
          Object.fromEntries(values.map((v, i) => [header?.[i] ?? '', v])),
        );
    }
  }
  if (rows.length === 0) return [`${heading}: ${name}`];
  return [
    ...new Set(
      rows.map(
        (row) =>
          `${heading}: ${name.replace(/<([^>]+)>/g, (all, column: string) => (column in row ? `'${row[column]}'` : all))}`,
      ),
    ),
  ];
};

/** The non-draft scenarios under a rule that an API lib runs: only those libs write results. */
export const scenarioEntries = (features: Feature[]): ScenarioEntry[] =>
  features.flatMap(({ path, text }) => {
    const lines = text.split('\n');
    return scenarioTags(text).flatMap(({ name, line, rule, tags }) => {
      if (
        rule === undefined ||
        tags.includes('@draft') ||
        !tags.includes('@api')
      )
        return [];
      const body = bodyOf(lines, line);
      const hash = sha(stepLines(body).join('\n'));
      const heading = (lines[line - 1] ?? '').split(':')[0]?.trim() ?? '';
      return [
        {
          feature: path,
          rule,
          name,
          line,
          hash,
          key: `${path} :: ${rule} :: ${name} :: ${hash}`,
          titles: titlesOf(heading, name, body),
        },
      ];
    });
  });

interface Assertion {
  file: string;
  rule: string;
  title: string;
  status: string;
}

interface VitestJson {
  testResults?: {
    name: string;
    assertionResults?: {
      ancestorTitles: string[];
      title: string;
      status: string;
    }[];
  }[];
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The tests of vitest JSON reports; a text that is not one of them contributes none. */
const assertions = (reports: string[]): Assertion[] =>
  reports.flatMap((text) => {
    const report = (parse(text) ?? {}) as VitestJson;
    return (report.testResults ?? []).flatMap(({ name, assertionResults }) =>
      (assertionResults ?? []).map(({ ancestorTitles, title, status }) => ({
        file: name,
        rule: /^Rule: (\S+)/.exec(ancestorTitles[1] ?? '')?.[1] ?? '',
        title: title.replace(/ \(@[^()]*\)$/, ''),
        status,
      })),
    );
  });

export type Verdict =
  'pending' | 'regression' | 'ok' | 'unaccepted' | 'missing';

/**
 * Each non-draft scenario against the results and the baseline (its keys): red and not accepted is
 * pending, red and accepted a regression, green and accepted ok, green and not accepted unaccepted;
 * a scenario with no result for itself, or for one of its Examples rows, is missing. Green means
 * every test of the scenario passed.
 */
export const verdicts = (
  features: Feature[],
  reports: string[],
  baseline: string[],
): { entry: ScenarioEntry; verdict: Verdict }[] => {
  const tests = assertions(reports);
  const accepted = new Set(baseline);
  return scenarioEntries(features).map((entry) => {
    const own = entry.titles.map((title) =>
      tests.filter(
        (test) =>
          test.rule === entry.rule &&
          test.title === title &&
          test.file.endsWith(`/${entry.feature}`),
      ),
    );
    if (own.some((found) => found.length === 0))
      return { entry, verdict: 'missing' };
    const green = own.flat().every(({ status }) => status === 'passed');
    const listed = accepted.has(entry.key);
    return {
      entry,
      verdict: green
        ? listed
          ? 'ok'
          : 'unaccepted'
        : listed
          ? 'regression'
          : 'pending',
    };
  });
};

interface Failure {
  rule: string;
  message: (scenario: string) => string;
}

/** The verdicts that fail, with the finding rule and the text the ratchet reports and the accept refuses with. */
const FAILURES: Record<Exclude<Verdict, 'pending' | 'ok'>, Failure> = {
  regression: {
    rule: 'docs-rules-regression',
    message: (scenario) => `${scenario} is in ${BASELINE} and no longer passes`,
  },
  unaccepted: {
    rule: 'docs-rules-unaccepted',
    message: (scenario) =>
      `${scenario} passes and is not in ${BASELINE}; accept the baseline with docs-rules-accept`,
  },
  missing: {
    rule: 'docs-rules-results-missing',
    message: (scenario) =>
      `${scenario} has no result in reports/rules; run bun run rules`,
  },
};

/** The finding rule and text of a verdict that fails; `pending` and `ok` have none. */
export const failure = (
  { feature, rule, name }: ScenarioEntry,
  verdict: Verdict,
): { rule: string; message: string } | undefined => {
  const found = (FAILURES as Partial<Record<Verdict, Failure>>)[verdict];
  return (
    found && {
      rule: found.rule,
      message: found.message(`${feature}: scenario "${name}" of ${rule}`),
    }
  );
};

/** The features, the results files and the baseline of the workspace, compared, and the files that cannot be read. */
export const readVerdicts = async () => {
  const features = await readGlob('docs/**/*.feature');
  const reports = await readGlob('reports/rules/*.json');
  const problems = reports
    .filter(({ text }) => parse(text) === undefined)
    .map(({ path }) => ({
      rule: 'docs-rules-results-invalid',
      path,
      message: `${path} is not valid JSON; run bun run rules`,
    }));
  // A missing baseline is empty (nothing accepted yet); one that exists and is not a string array accepts nothing and is a problem.
  const baseline = parse((await find(BASELINE).read()) ?? '[]');
  const valid =
    Array.isArray(baseline) && baseline.every((k) => typeof k === 'string');
  if (!valid)
    problems.push({
      rule: 'docs-rules-baseline-invalid',
      path: BASELINE,
      message: `${BASELINE} is not a JSON array of strings; restore it from git`,
    });
  return {
    reports: reports.length,
    problems,
    verdicts: verdicts(
      features,
      reports.map(({ text }) => text),
      valid ? baseline : [],
    ),
  };
};
