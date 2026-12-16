import type { Result } from './schema.generated.ts';
import { find } from '@pbuilder/sdk/commons';
import {
  buildLock,
  narrativeViolations,
  staleParagraphs,
  type Lock,
} from '../_shared/docs-narrative.ts';
import { readGlob } from '../_shared/lib.ts';

const LOCK = 'docs/narrative.lock.json';
const fix = { schematic: 'default:docs-narrative-lock' };

export default async (): Promise<Result> => {
  const features = await readGlob('docs/**/*.feature');
  const chapters = await readGlob('docs/narrative/*.md');
  const items: Result['items'] = narrativeViolations(features, chapters).map(
    ({ rule, path, line, message }) => ({
      rule,
      severity: 'error',
      path,
      range: { start: { line, column: 1 } },
      message,
    }),
  );
  if (Object.keys(buildLock(chapters, features)).length === 0)
    return { items };

  const written = await find(LOCK).read();
  if (written === undefined)
    items.push({
      rule: 'docs-narrative-stale',
      severity: 'error',
      path: LOCK,
      range: { start: { line: 1, column: 1 } },
      message: `${LOCK} does not exist; run docs-narrative-lock`,
      fix,
    });
  else {
    let lock: Lock = {};
    try {
      lock = JSON.parse(written) as Lock;
    } catch {
      // An unreadable lock matches no paragraph: every one is reported, and the fix rewrites it.
    }
    for (const { path, line, message } of staleParagraphs(
      lock,
      chapters,
      features,
    ))
      items.push({
        rule: 'docs-narrative-stale',
        severity: 'error',
        path,
        range: { start: { line, column: 1 } },
        message,
        fix,
      });
  }
  return { items };
};
