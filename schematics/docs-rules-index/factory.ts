import type { Input } from './schema.generated.ts';
import { create } from '@pbuilder/sdk/commons';
import {
  RULES,
  assertDashed,
  docsDir,
  readRequired,
  resolveSlice,
  ruleFeatures,
  subdomainNames,
  title,
} from '../_shared/lib.ts';
import { rulesTable } from '../_shared/rules.ts';

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const readme = await readRequired(
    `${docsDir(context)}/README.md`,
    `write the docs first: hex-context-docs --context=${context}`,
  );
  const slices = input.slice
    ? [assertDashed(input.slice, 'slice')]
    : subdomainNames(readme);
  for (const slice of slices) {
    const { docs } = await resolveSlice(context, slice);
    create(`${docs}/${RULES}/README.md`, {
      templateFile: 'files/README.md.template',
      conflict: 'overwrite',
      options: {
        title: title(slice),
        table: rulesTable(await ruleFeatures(docs)),
      },
    });
  }
};
