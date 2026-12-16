import type { Input } from './schema.generated.ts';
import { create, find, scaffold } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import {
  DOMAIN_MODEL,
  apiLibDir,
  assertDashed,
  constant,
  errorClass,
  errorCodes,
  pascal,
  readRequired,
  resolveSlice,
} from '../_shared/lib.ts';

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const slice = assertDashed(input.slice, 'slice');
  const lib = apiLibDir(context);

  await readRequired(
    `${lib}/src/index.ts`,
    `create the context first: hex-bounded-context --context=${context}`,
  );
  const { code, docs, segment } = await resolveSlice(context, slice);
  const model = await readRequired(
    `${docs}/${DOMAIN_MODEL}`,
    'the slice is generated from its domain model',
  );

  if ((await find(`${code}/domain/errors.ts`).read()) !== undefined) return;
  const codes = errorCodes(model);
  create(`${code}/domain/errors.ts`, {
    templateFile:
      codes.length === 0
        ? 'files/errors-empty.ts.template'
        : 'files/errors.ts.template',
    options: {
      errors: `${constant(slice)}_ERROR`,
      cls: errorClass(slice),
      codes: codes.map((name) => ({
        code: name,
        message: `${context}.${name.toLowerCase()}`,
      })),
    },
  });

  if (segment === '') return;
  const module = `${pascal(slice)}Module`;
  const contextModule = `${lib}/src/composition.ts`;
  await readRequired(
    contextModule,
    `create the context first: hex-bounded-context --context=${context}`,
  );
  scaffold({ from: 'files/rings', to: code, options: {} });
  create(`${code}/composition.ts`, {
    templateFile: 'files/composition.ts.template',
    options: { module },
  });
  await nestjs
    .find(contextModule)
    .addModuleImport(module, `./${slice}/composition`)
    .addExport(module, `./${slice}/composition`);
};
