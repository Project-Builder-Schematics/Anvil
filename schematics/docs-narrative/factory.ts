import type { Result } from './schema.generated.ts';
import { find, glob } from '@pbuilder/sdk/commons';
import { narrativeViolations } from '../_shared/docs-narrative.ts';

const read = async (pattern: string) =>
  Promise.all(
    (await glob(pattern))
      .map(({ path }) => path)
      .sort((a, b) => a.localeCompare(b))
      .map(async (path) => ({ path, text: (await find(path).read()) ?? '' })),
  );

export default async (): Promise<Result> => ({
  items: narrativeViolations(
    await read('docs/**/*.feature'),
    await read('docs/narrative/*.md'),
  ).map(({ rule, path, line, message }) => ({
    rule,
    severity: 'error',
    path,
    range: { start: { line, column: 1 } },
    message,
  })),
});
