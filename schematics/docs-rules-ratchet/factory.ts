import type { Result } from './schema.generated.ts';
import { failure, readVerdicts } from '../_shared/docs-rules.ts';

export default async (): Promise<Result> => {
  const { reports, problems, verdicts } = await readVerdicts();
  const [first] = verdicts;
  const found = problems.map(({ rule, path, message }) => ({
    rule,
    severity: 'error' as const,
    path,
    range: { start: { line: 1, column: 1 } },
    message,
  }));
  if (reports === 0 && first)
    return {
      items: [
        ...found,
        {
          rule: failure(first.entry, 'missing')?.rule ?? '',
          severity: 'error',
          path: first.entry.feature,
          range: { start: { line: first.entry.line, column: 1 } },
          message: 'no results in reports/rules; run bun run rules',
        },
      ],
    };
  return {
    items: [
      ...found,
      ...verdicts.flatMap(({ entry, verdict }) => {
        const failed = failure(entry, verdict);
        return failed
          ? [
              {
                ...failed,
                severity: 'error' as const,
                path: entry.feature,
                range: { start: { line: entry.line, column: 1 } },
                ...(verdict === 'unaccepted' && {
                  fix: { schematic: 'default:docs-rules-accept' },
                }),
              },
            ]
          : [];
      }),
    ],
  };
};
