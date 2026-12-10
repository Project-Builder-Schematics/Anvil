import type { Input } from './schema.generated.ts';
import { scaffold } from '@pbuilder/sdk/commons';
import * as json from '@pbuilder/sdk/json';
import * as ts from '@pbuilder/sdk/typescript';
import {
  ESLINT_CONFIG,
  TSCONFIG_BASE,
  apiAlias,
  apiLibDir,
  assertDashed,
  docsDir,
  pascal,
  readRequired,
  subdomainNames,
  table,
} from '../_shared/lib.ts';

/** The first paragraph under the README title. */
const purposeOf = (readme: string): string =>
  readme
    .replace(/^#[^\n]*\n/, '')
    .split(/^## /m)[0]
    ?.trim() ?? '';

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const readme = await readRequired(
    `${docsDir(context)}/README.md`,
    'run hex-context-docs first',
  );
  const tsconfig = await readRequired(
    TSCONFIG_BASE,
    'the alias is registered in the workspace tsconfig',
  );
  await readRequired(
    ESLINT_CONFIG,
    'the context is registered in the lint boundary list',
  );
  const providers = table(readme, 'Context map').map(
    ([provider = '']) => provider,
  );
  for (const provider of providers)
    if (!tsconfig.includes(`"${apiAlias(provider)}":`))
      throw new Error(
        `${provider} is not a registered context — create it first`,
      );

  const lib = apiLibDir(context);
  scaffold({
    from: 'files/lib',
    to: lib,
    options: {
      context,
      dir: lib,
      purpose: purposeOf(readme),
      module: `${pascal(context)}Module`,
    },
  });
  if (subdomainNames(readme).length <= 1)
    scaffold({ from: 'files/rings', to: lib, options: {} });

  await json
    .find(TSCONFIG_BASE)
    .addKey(
      ['compilerOptions', 'paths', apiAlias(context)],
      [`./${lib}/src/index.ts`],
    );
  await ts
    .find(ESLINT_CONFIG)
    .addArrayElement(
      { variable: 'contexts', path: [] },
      { expression: `'${context}'` },
    );
  for (const provider of providers)
    await ts
      .find(ESLINT_CONFIG)
      .addArrayElement(
        { variable: 'contextRelations', path: [] },
        { expression: `['${context}', '${provider}']` },
      );
};
