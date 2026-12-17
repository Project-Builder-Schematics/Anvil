import { create } from '@pbuilder/sdk/commons';
import { failure, readVerdicts } from '../_shared/docs-rules.ts';

export default async () => {
  const { verdicts } = await readVerdicts();
  const refused = verdicts.flatMap(({ entry, verdict }) =>
    verdict === 'regression' || verdict === 'missing'
      ? [failure(entry, verdict) ?? '']
      : [],
  );
  if (refused.length > 0)
    throw new Error(
      `the baseline is not accepted while a scenario regressed or has no result:\n${refused.join('\n')}`,
    );
  const keys = verdicts
    .filter(({ verdict }) => verdict === 'ok' || verdict === 'unaccepted')
    .map(({ entry }) => entry.key)
    .sort();
  create('docs/rules.baseline.json', {
    templateFile: 'files/rules.baseline.json.template',
    conflict: 'overwrite',
    options: { baseline: JSON.stringify(keys, null, 2) },
  });
};
