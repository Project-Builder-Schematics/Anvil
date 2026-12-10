import { create, invoke } from '@pbuilder/sdk/commons';

const RULES = [
  [
    'arch-domain-purity',
    '`domain/` and `application/` never import `@nestjs/*`, `typeorm`, `pg`, `knex` or `infrastructure/`',
  ],
  [
    'arch-port-tokens',
    'Driven ports are injected with explicit `Symbol` tokens, never type-based DI',
  ],
  ['arch-composition-wiring', 'Use cases are wired only in `composition.ts`'],
  [
    'arch-web-ui-deps',
    'Web `ui` libs never depend on `data-access` or `feature`',
  ],
] as const;

const html = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

export default async () => {
  const rules = [];
  for (const [name, statement] of RULES) {
    const { items } = await invoke(`default:${name}`, {});
    const findings = items.map((f) => ({
      location: `${f.path ?? ''}${f.range ? `:${String(f.range.start.line)}` : ''}`,
      message: f.message,
    }));
    const status = findings.length === 0 ? 'passed' : 'failed';
    rules.push({
      name,
      statement,
      status,
      count: String(findings.length),
      findings,
    });
  }
  const passing = rules.filter((r) => r.status === 'passed').length;
  const total = rules.reduce((sum, r) => sum + r.findings.length, 0);
  const summary = `${String(passing)} of ${String(rules.length)} rules pass, ${String(total)} findings.`;
  const failed = rules.filter((r) => r.status === 'failed');

  create('reports/architecture/architecture.md', {
    templateFile: 'files/architecture.md.template',
    conflict: 'overwrite',
    options: {
      summary,
      rules,
      none: failed.length === 0 ? 'None.\n' : '',
      failed: failed.map((r) => ({
        heading: `### \`${r.name}\``,
        findings: r.findings,
      })),
    },
  });
  create('reports/architecture/architecture.html', {
    templateFile: 'files/architecture.html.template',
    conflict: 'overwrite',
    options: {
      summary,
      rules: rules.map((r) => ({ ...r, statement: html(r.statement) })),
      none: failed.length === 0 ? '<p>None.</p>' : '',
      failed: failed.map((r) => ({
        name: r.name,
        findings: r.findings.map((f) => ({
          location: html(f.location),
          message: html(f.message),
        })),
      })),
    },
  });
};
