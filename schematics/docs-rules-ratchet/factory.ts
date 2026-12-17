import type { Result } from './schema.generated.ts';
import { failure, readVerdicts } from '../_shared/docs-rules.ts';

const RULES = {
  regression: 'docs-rules-regression',
  unaccepted: 'docs-rules-unaccepted',
  missing: 'docs-rules-results-missing',
} as const;

export default async (): Promise<Result> => {
  const { reports, verdicts } = await readVerdicts();
  const [first] = verdicts;
  if (reports === 0 && first)
    return {
      items: [
        {
          rule: RULES.missing,
          severity: 'error',
          path: first.entry.feature,
          range: { start: { line: first.entry.line, column: 1 } },
          message: 'no results in reports/rules; run bun run rules',
        },
      ],
    };
  return {
    items: verdicts.flatMap(({ entry, verdict }) =>
      verdict in RULES
        ? [
            {
              rule: RULES[verdict as keyof typeof RULES],
              severity: 'error' as const,
              path: entry.feature,
              range: { start: { line: entry.line, column: 1 } },
              message: failure(entry, verdict) ?? '',
              ...(verdict === 'unaccepted' && {
                fix: { schematic: 'default:docs-rules-accept' },
              }),
            },
          ]
        : [],
    ),
  };
};
