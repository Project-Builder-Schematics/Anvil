import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  logEntries,
  ruleIdViolations,
  scenarioViolations,
  staleSources,
  unsourcedPorts,
} from './docs-consistency.ts';
import { table } from './lib.ts';
import { ruleBlocks, type Feature } from './rules.ts';

// The rules live in the features and the domain models are the contract the generators follow.
// These tests fail when a rule changes after its Source was recorded, when an assumed rule and
// the @draft tag disagree, when rule IDs break their scheme, or when a port to a system we do not
// own has no source link.

const ports = (rows: [string, string][] = []): string =>
  [
    '## Driven ports',
    '',
    '| Port | Answers | Adapter today | Contract |',
    '| --- | --- | --- | --- |',
    ...rows.map(([port, adapter]) => `| ${port} | x | ${adapter} | x |`),
    '',
  ].join('\n');

/** A `Rule:` block: status tag, Source line and sentence. */
const rule = (
  id: string,
  sentence: string,
  opts: { source?: string; title?: string } = {},
): string => {
  const { source = 'decided', title = `Rule ${id}` } = opts;
  const tag = source.startsWith('assumed') ? 'assumed' : 'decided';
  return `  @${tag}\n  Rule: ${id} ${title}\n    Source: ${source}\n    ${sentence}\n`;
};

const feature = (...blocks: string[]): Feature => ({
  path: 'docs/x/rules/do.feature',
  text: ['Feature: do', '', ...blocks].join('\n'),
});

describe('a rule changed after its Source was recorded', () => {
  const v1 = feature(rule('BI-1', 'The amount is above 0.')).text;

  it('accepts a rule that never changed', () => {
    expect(staleSources([{ text: v1 }, { text: v1 }])).toEqual([]);
  });

  it('fails when the sentence changed and the Source did not', () => {
    const v2 = feature(rule('BI-1', 'The amount is above 0, and kept.')).text;

    expect(staleSources([{ text: v2 }, { text: v1 }])).toEqual(['BI-1']);
  });

  it('fails when the title changed and the Source did not', () => {
    const v2 = feature(
      rule('BI-1', 'The amount is above 0.', { title: 'Other title' }),
    ).text;

    expect(staleSources([{ text: v2 }, { text: v1 }])).toEqual(['BI-1']);
  });

  it('accepts a change that updates the Source in the same version', () => {
    const v2 = feature(
      rule('BI-1', 'The amount is above 0, and kept.', {
        source: 'decided; amended 2026-10-09',
      }),
    ).text;

    expect(staleSources([{ text: v2 }, { text: v1 }])).toEqual([]);
  });

  it('accepts a Source recorded after the sentence, as when an assumed rule is confirmed', () => {
    const assumed = feature(
      rule('BI-1', 'The amount is above 0.', { source: 'assumed' }),
    ).text;

    expect(staleSources([{ text: v1 }, { text: assumed }])).toEqual([]);
  });

  it('ignores the status tag and how the block is indented', () => {
    const retagged = v1
      .replace('@decided', '@assumed')
      .replaceAll('    ', '  ');

    expect(staleSources([{ text: retagged }, { text: v1 }])).toEqual([]);
  });

  it('judges only the rule that changed, and a rule that is new', () => {
    const v2 = feature(
      rule('BI-1', 'The amount is above 0.'),
      rule('BI-2', 'A second rule.', { source: 'assumed' }),
    ).text;

    expect(staleSources([{ text: v2 }, { text: v1 }])).toEqual([]);
  });
});

describe('an assumed rule and the @draft tag', () => {
  const rules = (...scenarios: string[][]) =>
    feature(
      '@decided',
      'Rule: BI-1 Decided.',
      ...(scenarios[0] ?? []),
      '@assumed',
      'Rule: BI-2 Assumed.',
      ...(scenarios[1] ?? []),
    );

  it('accepts a draft scenario under an assumed rule and a plain one under a decided rule', () => {
    expect(
      scenarioViolations([
        rules(['  Scenario: a'], ['  @draft', '  Scenario: b']),
      ]),
    ).toEqual([]);
  });

  it('fails when a plain scenario backs an assumed rule', () => {
    expect(scenarioViolations([rules([], ['  Scenario: b'])])).toEqual([
      'docs/x/rules/do.feature: scenario "b" is not @draft but BI-2 is assumed',
    ]);
  });

  it('fails when a draft scenario has no assumed rule behind it', () => {
    expect(
      scenarioViolations([rules(['  @draft', '  Scenario: a'], [])]),
    ).toEqual([
      'docs/x/rules/do.feature: scenario "a" is @draft but BI-1 is not assumed',
    ]);
  });

  it('reads a @draft tag on the Rule line and an outline, and a rule with no scenario', () => {
    const ok = feature(
      '@assumed @draft',
      'Rule: BI-2 Assumed.',
      '  Scenario Outline: b',
      '@assumed',
      'Rule: BI-3 Bare.',
    );

    expect(scenarioViolations([ok])).toEqual([]);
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
  const at = (path: string, ...blocks: string[]): Feature => ({
    path,
    text: ['Feature: f', '', ...blocks].join('\n'),
  });

  it('accepts one prefix per context, and a rule repeated word for word', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/one.feature',
          rule('AA-1', 'Same.'),
          rule('AA-2', 'Two.'),
        ),
        at('docs/a/rules/two.feature', rule('AA-1', 'Same.')),
        at('docs/b/rules/one.feature', rule('BB-1', 'One.')),
      ]),
    ).toEqual([]);
  });

  it('fails a second prefix in a context and a prefix two contexts share', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/one.feature',
          rule('AA-1', 'One.'),
          rule('AB-2', 'Two.'),
        ),
        at('docs/b/rules/one.feature', rule('AA-3', 'Three.')),
      ]),
    ).toEqual([
      {
        path: 'docs/b/rules/one.feature',
        id: 'AA-3',
        line: 4,
        message:
          'docs/b/rules/one.feature: b uses the prefix AA, which a already uses',
      },
      {
        path: 'docs/a/rules/one.feature',
        id: 'AB-2',
        line: 9,
        message:
          'docs/a/rules/one.feature: AB-2 does not use the prefix AA of a',
      },
    ]);
  });

  it('gives the same findings whatever the order the features come in', () => {
    const features = [
      at('docs/a/rules/two.feature', rule('AA-1', 'Same.')),
      at('docs/a/rules/one.feature', rule('AA-1', 'Same.', { title: 'Other' })),
    ];

    expect(ruleIdViolations(features)).toEqual(
      ruleIdViolations([...features].reverse()),
    );
    expect(ruleIdViolations(features).map(({ message }) => message)).toEqual([
      'docs/a/rules/two.feature: AA-1 has the title "Rule AA-1" here and "Other" in docs/a/rules/one.feature',
    ]);
  });

  it('puts a prefix finding on the odd ID, whichever row comes first', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/one.feature',
          rule('AB-1', 'Odd.'),
          rule('AA-2', 'Two.'),
          rule('AA-3', 'Three.'),
        ),
      ]).map(({ id, message }) => [id, message]),
    ).toEqual([
      [
        'AB-1',
        'docs/a/rules/one.feature: AB-1 does not use the prefix AA of a',
      ],
    ]);
  });

  it('holds every subdomain of a context to the context prefix', () => {
    expect(
      ruleIdViolations([
        at('docs/a/x/rules/one.feature', rule('AA-1', 'One.')),
        at('docs/a/y/rules/one.feature', rule('AB-1', 'Two.')),
      ]).map(({ message }) => message),
    ).toEqual([
      'docs/a/y/rules/one.feature: AB-1 does not use the prefix AA of a',
    ]);
  });

  it('fails a rule with no Source line', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/one.feature',
          '  @decided\n  Rule: AA-1 Bare\n    One.\n',
        ),
      ]).map(({ message }) => message),
    ).toEqual(['docs/a/rules/one.feature: AA-1 has no Source line']);
  });

  it('fails an ID that has another title, tags or description in a second feature', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/a.feature',
          rule('AA-1', 'First.', { title: 'First title' }),
        ),
        at(
          'docs/a/rules/b.feature',
          rule('AA-1', 'First.', { title: 'Other title' }),
        ),
        at(
          'docs/a/rules/c.feature',
          rule('AA-1', 'First.', { title: 'First title', source: 'assumed' }),
        ),
        at(
          'docs/a/rules/d.feature',
          rule('AA-1', 'Second.', { title: 'First title' }),
        ),
      ]).map(({ message }) => message),
    ).toEqual([
      'docs/a/rules/b.feature: AA-1 has the title "Other title" here and "First title" in docs/a/rules/a.feature',
      'docs/a/rules/c.feature: AA-1 has the tags "@assumed" here and "@decided" in docs/a/rules/a.feature',
      'docs/a/rules/c.feature: AA-1 has the Source line and sentence "assumed / First." here and "decided / First." in docs/a/rules/a.feature',
      'docs/a/rules/d.feature: AA-1 has the Source line and sentence "decided / Second." here and "decided / First." in docs/a/rules/a.feature',
    ]);
  });

  it('fails a rule with neither @decided nor @assumed, or with both', () => {
    expect(
      ruleIdViolations([
        at(
          'docs/a/rules/one.feature',
          '  Rule: AA-1 Bare\n    Source: decided\n    One.\n',
          '  @decided @assumed\n  Rule: AA-2 Both\n    Source: decided\n    Two.\n',
        ),
      ]).map(({ message, line }) => [line, message]),
    ).toEqual([
      [3, 'docs/a/rules/one.feature: AA-1 has neither @decided nor @assumed'],
      [8, 'docs/a/rules/one.feature: AA-2 has both @decided and @assumed'],
    ]);
  });
});

describe('a driven port to a system we do not own', () => {
  it('accepts Memory, a context barrel and a documented external adapter', () => {
    expect(
      unsourcedPorts(
        ports([
          ['A', 'Memory: a map.'],
          ['B', '@payments: CHARGE_PAYMENT.'],
          ['C', 'Stripe, per [docs](https://docs.stripe.com/api).'],
        ]),
      ),
    ).toEqual([]);
  });

  it('fails an external adapter that cites no source', () => {
    expect(unsourcedPorts(ports([['Gateway', 'Stripe over HTTP.']]))).toEqual([
      'Gateway',
    ]);
  });
});

// --- The real docs.

const root = resolve(import.meta.dir, '../..');
const docs = join(root, 'docs');

/** Every file below docs/ with this name or extension, as paths relative to the repo. */
const filesUnder = (suffix: string, dir = docs): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(suffix, path);
    return entry.name.endsWith(suffix) ? [path] : [];
  });

const git = (...args: string[]): string => {
  const { stdout, exitCode } = Bun.spawnSync(['git', ...args], { cwd: root });
  if (exitCode !== 0) throw new Error(`git ${args.join(' ')} failed`);
  return stdout.toString();
};

/** The file's versions, newest first, working tree included; a version equal to the next one is dropped. */
const history = (path: string): { text: string }[] => {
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
    .map((text) => ({ text }));
};

const models = filesUnder('domain-model.md').map((path) => ({
  path: path.slice(root.length + 1),
  text: readFileSync(path, 'utf8'),
}));

const features = filesUnder('.feature').map((full) => ({
  full,
  path: full.slice(root.length + 1),
  text: readFileSync(full, 'utf8'),
}));

describe('the docs of this repo', () => {
  it('has a corpus the checks can bite on', () => {
    const rules = new Set(
      features.flatMap(({ text }) => ruleBlocks(text).map(({ id }) => id)),
    );
    const scenarios = features.flatMap(
      ({ text }) => text.match(/^\s*Scenario/gm) ?? [],
    );
    const ports = models.flatMap(({ text }) => table(text, 'Driven ports'));

    expect(rules.size).toBeGreaterThan(40);
    expect(scenarios.length).toBeGreaterThan(100);
    expect(ports.length).toBeGreaterThan(5);
  });

  it('never changes a rule after its Source was recorded', () => {
    const stale = features.flatMap(({ path, full }) =>
      staleSources(history(full)).map((id) => `${path}: rule ${id}`),
    );

    expect(stale).toEqual([]);
  });

  it('keeps every rule ID in one scheme', () => {
    expect(ruleIdViolations(features).map((v) => v.message)).toEqual([]);
  });

  it('keeps assumed rules and @draft scenarios in step', () => {
    expect(scenarioViolations(features)).toEqual([]);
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
