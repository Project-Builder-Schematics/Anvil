import { create } from '@pbuilder/sdk/commons';
import { buildLock } from '../_shared/docs-narrative.ts';
import { readGlob } from '../_shared/lib.ts';

export default async () => {
  const lock = buildLock(
    await readGlob('docs/narrative/*.md'),
    await readGlob('docs/**/*.feature'),
  );
  create('docs/narrative.lock.json', {
    templateFile: 'files/narrative.lock.json.template',
    conflict: 'overwrite',
    options: { lock: JSON.stringify(lock, null, 2) },
  });
};
