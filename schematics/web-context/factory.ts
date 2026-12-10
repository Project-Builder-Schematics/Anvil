import type { Input } from './schema.generated.ts';
import { find, scaffold } from '@pbuilder/sdk/commons';
import * as json from '@pbuilder/sdk/json';
import * as ts from '@pbuilder/sdk/typescript';
import {
  ESLINT_CONFIG,
  SCOPE,
  TSCONFIG_BASE,
  assertDashed,
  readRequired,
} from '../_shared/lib.ts';

const ANGULAR_LAYERS = ['feature', 'ui', 'data-access'] as const;
const LAYERS = [...ANGULAR_LAYERS, 'domain'] as const;

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  await readRequired(
    TSCONFIG_BASE,
    'the aliases are registered in the workspace tsconfig',
  );
  await readRequired(
    ESLINT_CONFIG,
    'the context is registered in the lint boundary list',
  );
  for (const layer of LAYERS) {
    const project = `libs/web/${context}/${layer}/project.json`;
    if ((await find(project).read()) !== undefined)
      throw new Error(
        `${project} already exists — ${context} already has web libs`,
      );
  }

  for (const layer of LAYERS) {
    const dir = `libs/web/${context}/${layer}`;
    scaffold({
      from: layer === 'domain' ? 'files/domain-lib' : 'files/angular-lib',
      to: dir,
      options: {
        context,
        dir,
        layer,
        name: `web-${context}-${layer}`,
        prefix: context.replaceAll('-', ''),
      },
    });
    await json
      .find(TSCONFIG_BASE)
      .addKey(
        ['compilerOptions', 'paths', `${SCOPE}/web-${context}-${layer}`],
        [`./${dir}/src/index.ts`],
      );
  }
  await ts
    .find(ESLINT_CONFIG)
    .addArrayElement(
      { variable: 'contexts', path: [] },
      { expression: `'${context}'` },
    );
};
