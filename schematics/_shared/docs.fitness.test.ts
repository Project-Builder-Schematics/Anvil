import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  logEntries,
  ruleIdViolations,
  scenarioViolations,
  staleSources,
  statusViolations,
  unsourcedPorts,
  type Feature,
} from './docs-consistency.ts';
import { table } from './lib.ts';

// The domain models are the contract the generators and the features follow. These tests fail when
// a rule changes after its Source was recorded, when an assumed rule and the @draft tag disagree,
// when a sentence about confirmations contradicts the Source column, or when a port to a system we
// do not own has no source link.

const model = (
  rules: [number, string, string][],
  { prose = '', ports = [] as [string, string][] } = {},
): string =>
  [
    '## Business rules',
    '',
    prose,
    '',
    '| # | Rule | Source |',
    '| --- | --- | --- |',
    ...rules.map(([n, text, source]) => `| BI-${n} | ${text} | ${source} |`),
    '',
    '## Driven ports',
    '',
    '| Port | Answers | Adapter today | Contract |',
    '| --- | --- | --- | --- |',
    ...ports.map(([port, adapter]) => `| ${port} | x | ${adapter} | x |`),
    '',
  ].join('\n');

const feature = (...blocks: string[]): Feature => ({
  path: 'docs/x/do.feature',
  text: ['Feature: do', '', ...blocks].join('\n'),
});

describe('a rule changed after its Source was recorded', () => {
  const v1 = model([[1, 'The amount is above 0.', 'decided']]);

  it('accepts a rule that never changed', () => {
    expect(staleSources([{ model: v1 }, { model: v1 }])).toEqual([]);
  });

  it('fails when the text changed and the Source did not', () => {
    const v2 = model([[1, 'The amount is above 0, and kept.', 'decided']]);

    expect(staleSources([{ model: v2 }, { model: v1 }])).toEqual(['BI-1']);
  });

  it('accepts a change that updates the Source in the same version', () => {
    const v2 = model([
      [1, 'The amount is above 0, and kept.', 'decided; amended 2026-10-09'],
    ]);

    expect(staleSources([{ model: v2 }, { model: v1 }])).toEqual([]);
  });

  it('accepts a Source recorded after the text, as when an assumed rule is confirmed', () => {
    const assumed = model([[1, 'The amount is above 0.', 'assumed']]);

    expect(staleSources([{ model: v1 }, { model: assumed }])).toEqual([]);
  });

  it('ignores how the table is aligned', () => {
    const padded = v1
      .replace('| BI-1 |', '| BI-1   |')
      .replace('decided |', 'decided   |');
    const edited = model([[1, 'The amount is above 0.', 'decided']]);

    expect(staleSources([{ model: padded }, { model: edited }])).toEqual([]);
  });

  it('judges only the rule that changed, and a rule that is new', () => {
    const v2 = model([
      [1, 'The amount is above 0.', 'decided'],
      [2, 'A second rule.', 'assumed'],
    ]);

    expect(staleSources([{ model: v2 }, { model: v1 }])).toEqual([]);
  });
});

describe('an assumed rule and the @draft tag', () => {
  const assumed = model([
    [1, 'Decided.', 'decided'],
    [2, 'Assumed.', 'assumed'],
  ]);

  it('accepts a draft scenario under an assumed rule and a plain one under a decided rule', () => {
    const ok = feature(
      'Rule: BI-1 Decided.',
      '  Scenario: a',
      '  Rule: BI-2 Assumed.',
      '  @draft',
      '  Scenario: b',
    );

    expect(scenarioViolations(assumed, [ok])).toEqual([]);
  });

  it('fails when a plain scenario backs an assumed rule', () => {
    const bad = feature('Rule: BI-2 Assumed.', '  Scenario: b');

    expect(scenarioViolations(assumed, [bad])).toEqual([
      'docs/x/do.feature: scenario "b" is not @draft but BI-2 is assumed',
    ]);
  });

  it('fails when a draft scenario has no assumed rule behind it', () => {
    const bad = feature('Rule: BI-1 Decided.', '  @draft', '  Scenario: a');

    expect(scenarioViolations(assumed, [bad])).toEqual([
      'docs/x/do.feature: scenario "a" is @draft but BI-1 is not assumed',
    ]);
  });

  it('reads a tag on the Rule line and an outline', () => {
    const ok = feature(
      '@draft',
      'Rule: BI-2 Assumed.',
      '  Scenario Outline: b',
    );

    expect(scenarioViolations(assumed, [ok])).toEqual([]);
  });
});

describe('the commits that changed a file, renames followed', () => {
  const a = 'a'.repeat(40);
  const m = 'b'.repeat(40);
  const c = 'c'.repeat(40);

  it('pairs each commit with the path the file had in it, a merge with no name line included', () => {
    const log = `${a}\n\ndocs/x/design/domain-model.md\n${m}\n${c}\n\ndocs/x/domain-model.md\n`;

    expect(logEntries(log, 'docs/x/design/domain-model.md')).toEqual([
      { sha: a, path: 'docs/x/design/domain-model.md' },
      { sha: m, path: 'docs/x/design/domain-model.md' },
      { sha: c, path: 'docs/x/domain-model.md' },
    ]);
  });
});

describe('rule IDs', () => {
  const doc = (path: string, ...ids: string[]) => ({
    path,
    text: model(
      ids.map((id) => [Number(id.split('-')[1]), id, 'decided']),
    ).replace(
      /\| BI-(\d+) \| (\S+) /g,
      (_, _n: string, id: string) => `| ${id} | Rule ${id}. `,
    ),
  });
  const rule = (path: string, id: string, title: string) => ({
    path,
    text: `Feature: f\n\n  Rule: ${id} ${title}\n\n    Scenario: s\n`,
  });

  it('accepts one prefix per context, unique IDs and one title per ID', () => {
    expect(
      ruleIdViolations(
        [
          doc('docs/a/domain-model.md', 'AA-1', 'AA-2'),
          doc('docs/b/domain-model.md', 'BB-1'),
        ],
        [
          rule('docs/a/one.feature', 'AA-1', 'Same title'),
          rule('docs/a/two.feature', 'AA-1', 'Same title'),
        ],
      ),
    ).toEqual([]);
  });

  it('fails a second prefix in a context and a prefix two contexts share', () => {
    expect(
      ruleIdViolations(
        [
          doc('docs/a/domain-model.md', 'AA-1', 'AB-2'),
          doc('docs/b/domain-model.md', 'AA-3'),
        ],
        [],
      ),
    ).toEqual([
      {
        path: 'docs/a/domain-model.md',
        id: 'AB-2',
        message: 'docs/a/domain-model.md: AB-2 does not use the prefix AA of a',
      },
      {
        path: 'docs/b/domain-model.md',
        id: 'AA-3',
        message:
          'docs/b/domain-model.md: b uses the prefix AA, which a already uses',
      },
    ]);
  });

  it('fails an ID numbered twice, a Rule missing from the table and an ID with two titles', () => {
    expect(
      ruleIdViolations(
        [doc('docs/a/domain-model.md', 'AA-1', 'AA-1')],
        [
          rule('docs/a/one.feature', 'AA-1', 'First title'),
          rule('docs/a/two.feature', 'AA-1', 'Other title'),
          rule('docs/a/two.feature', 'AA-7', 'Missing'),
        ],
      ),
    ).toEqual([
      {
        path: 'docs/a/domain-model.md',
        id: 'AA-1',
        message: 'docs/a/domain-model.md: AA-1 is numbered twice',
      },
      {
        path: 'docs/a/two.feature',
        id: 'AA-1',
        message:
          'docs/a/two.feature: AA-1 is titled "Other title" here and "First title" in docs/a/one.feature',
      },
      {
        path: 'docs/a/two.feature',
        id: 'AA-7',
        message:
          'docs/a/two.feature: AA-7 is not in the Business rules table of a',
      },
    ]);
  });
});

describe('a sentence about confirmations', () => {
  const rules: [number, string, string][] = [
    [1, 'One.', 'decided'],
    [2, 'Two.', 'decided'],
    [3, 'Three.', 'assumed'],
  ];

  it('accepts sentences that agree with the Source column', () => {
    const prose =
      'BI-1 and BI-2 were approved by the user on 2026-10-08; BI-3 waits for the user to confirm it.';

    expect(statusViolations(model(rules, { prose }))).toEqual([]);
  });

  it('fails when a rule awaiting confirmation is already decided', () => {
    const prose = 'BI-1 to BI-2 wait for the user to confirm them.';

    expect(statusViolations(model(rules, { prose }))).toHaveLength(1);
  });

  it('fails when a rule said to be approved is assumed', () => {
    const prose = 'BI-1 to BI-3 were approved by the user.';

    expect(statusViolations(model(rules, { prose }))).toHaveLength(1);
  });

  it('fails a bare "not confirmed" while every rule is decided', () => {
    const decided = rules.map(([n, t]): [number, string, string] => [
      n,
      t,
      'decided',
    ]);
    const prose = 'The user has not confirmed them.';

    expect(statusViolations(model(decided, { prose }))).toHaveLength(1);
  });

  it('ignores a rule named inside parentheses', () => {
    const prose =
      'BI-3 fills a gap (BI-1 is superseded) and waits for the user to confirm it.';

    expect(statusViolations(model(rules, { prose }))).toEqual([]);
  });
});

describe('a driven port to a system we do not own', () => {
  it('accepts Memory, a context barrel and a documented external adapter', () => {
    const ports: [string, string][] = [
      ['A', 'Memory: a map.'],
      ['B', '@payments: CHARGE_PAYMENT.'],
      ['C', 'Stripe, per [docs](https://docs.stripe.com/api).'],
    ];

    expect(unsourcedPorts(model([], { ports }))).toEqual([]);
  });

  it('fails an external adapter that cites no source', () => {
    const ports: [string, string][] = [['Gateway', 'Stripe over HTTP.']];

    expect(unsourcedPorts(model([], { ports }))).toEqual(['Gateway']);
  });
});

// --- The real docs.

const root = resolve(import.meta.dir, '../..');
const docs = join(root, 'docs');

/** Every `domain-model.md` below docs/, as paths relative to the repo. */
const modelPaths = (dir = docs): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return modelPaths(path);
    return entry.name === 'domain-model.md' ? [path] : [];
  });

const git = (...args: string[]): string => {
  const { stdout, exitCode } = Bun.spawnSync(['git', ...args], { cwd: root });
  if (exitCode !== 0) throw new Error(`git ${args.join(' ')} failed`);
  return stdout.toString();
};

/** The file's versions, newest first, working tree included; a version equal to the next one is dropped. */
const history = (path: string): { model: string }[] => {
  const rel = path.slice(root.length + 1);
  const versions = [
    readFileSync(path, 'utf8'),
    ...logEntries(
      git('log', '--follow', '--name-only', '--format=%H', '--', rel),
      rel,
    ).map(({ sha, path: then }) => git('show', `${sha}:${then}`)),
  ];
  return versions
    .filter((text, i) => text !== versions[i - 1])
    .map((text) => ({ model: text }));
};

const rulesOf = (modelPath: string): Feature[] => {
  const dir = join(modelPath, '../../rules');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.feature'))
    .map((name) => ({
      path: join(dir, name).slice(root.length + 1),
      text: readFileSync(join(dir, name), 'utf8'),
    }));
};

const models = modelPaths().map((path) => ({
  path: path.slice(root.length + 1),
  text: readFileSync(path, 'utf8'),
  full: path,
}));

describe('the docs of this repo', () => {
  it('has a corpus the checks can bite on', () => {
    const rules = models.flatMap(({ text }) => table(text, 'Business rules'));
    const scenarios = models
      .flatMap(({ full }) => rulesOf(full))
      .flatMap(({ text }) => text.match(/^\s*Scenario/gm) ?? []);
    const ports = models.flatMap(({ text }) => table(text, 'Driven ports'));

    expect(rules.length).toBeGreaterThan(40);
    expect(scenarios.length).toBeGreaterThan(100);
    expect(ports.length).toBeGreaterThan(5);
  });

  it('never changes a rule after its Source was recorded', () => {
    const stale = models.flatMap(({ path, full }) =>
      staleSources(history(full)).map((rule) => `${path}: rule ${rule}`),
    );

    expect(stale).toEqual([]);
  });

  it('keeps every rule ID in one scheme', () => {
    const features = models.flatMap(({ full }) => rulesOf(full));

    expect(ruleIdViolations(models, features).map((v) => v.message)).toEqual(
      [],
    );
  });

  it('keeps assumed rules and @draft scenarios in step', () => {
    const bad = models.flatMap(({ text, full }) =>
      scenarioViolations(text, rulesOf(full)),
    );

    expect(bad).toEqual([]);
  });

  it('keeps the status sentences in step with the Source column', () => {
    const bad = models.flatMap(({ path, text }) =>
      statusViolations(text).map((violation) => `${path}: ${violation}`),
    );

    expect(bad).toEqual([]);
  });

  it('cites the Stripe docs the fake payment gateway copies', () => {
    const payments = models.find(
      ({ path }) => path === 'docs/payments/design/domain-model.md',
    );
    const gateway = table(payments?.text ?? '', 'Driven ports').find(
      ([port]) => port === 'PaymentGateway',
    );

    expect(gateway?.join(' ')).toContain(
      'https://docs.stripe.com/api/idempotent_requests',
    );
  });

  it('cites a source for every port to a system we do not own', () => {
    const bad = models.flatMap(({ path, text }) =>
      unsourcedPorts(text).map((port) => `${path}: ${port}`),
    );

    expect(bad).toEqual([]);
  });
});
