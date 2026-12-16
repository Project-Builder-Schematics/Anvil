import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import * as ts from '@pbuilder/sdk/typescript';
import {
  DOMAIN_MODEL,
  ESLINT_CONFIG,
  TSCONFIG_BASE,
  apiAlias,
  assertDashed,
  assertPascal,
  camel,
  constant,
  dashed,
  docsDir,
  pascal,
  readRequired,
  resolveSlice,
  row,
} from '../_shared/lib.ts';

const ADAPTER_CELL = /^(?:Memory\b|@([a-z][a-z0-9-]*)\b)/;

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const slice = assertDashed(input.slice, 'slice');
  const name = assertPascal(input.name, 'name');
  const { code, docs } = await resolveSlice(context, slice);
  const compositionPath = `${code}/composition.ts`;
  const modelPath = `${docs}/${DOMAIN_MODEL}`;

  const model = await readRequired(
    modelPath,
    'the port is read from its domain model',
  );
  const cell = row(model, 'Driven ports', name)?.[2];
  if (cell === undefined)
    throw new Error(
      `${name} has no row in the Driven ports table of ${modelPath}`,
    );
  const match = ADAPTER_CELL.exec(cell);
  if (!match)
    throw new Error(
      `start the Adapter today cell of ${name} in domain-model.md with Memory or @<context>`,
    );
  const provider = match[1];

  if (provider !== undefined) {
    if (provider === context)
      throw new Error(`${context} cannot be its own provider`);
    const alias = apiAlias(provider);
    const tsconfig = await readRequired(
      TSCONFIG_BASE,
      'the provider alias is read from the workspace tsconfig',
    );
    if (!tsconfig.includes(`"${alias}":`))
      throw new Error(
        `${alias} is not registered in ${TSCONFIG_BASE} — create the context first`,
      );
    const readmePath = `${docsDir(context)}/README.md`;
    const readme = await readRequired(
      readmePath,
      'the Context map declares which contexts this one may depend on',
    );
    if (!row(readme, 'Context map', provider))
      throw new Error(
        `${provider} is not in the Context map of ${readmePath} — declare the relation there first`,
      );
    if (name === 'Api')
      throw new Error(
        `${pascal(provider)}Api is the type that adapter exports for the provider barrel — rename the port`,
      );
    await readRequired(
      ESLINT_CONFIG,
      'the relation is declared in the lint boundaries',
    );
  }

  const adapter = `${provider === undefined ? 'Memory' : pascal(provider)}${name}`;
  const token = constant(dashed(name));
  const adapterPath = `${code}/infrastructure/${adapter}.ts`;
  const portPath = `${code}/domain/driven-ports/${name}.ts`;
  const portModule = `./domain/driven-ports/${name}`;

  const existingAdapter = await find(adapterPath).read();
  if (
    existingAdapter !== undefined &&
    !new RegExp(`\\bimplements ${name}\\b`).test(existingAdapter)
  )
    throw new Error(`${adapterPath} already exists for another port`);
  const portExists = (await find(portPath).read()) !== undefined;

  await readRequired(
    compositionPath,
    `create the slice first: hex-slice --context=${context} --slice=${slice}`,
  );
  const imports = await nestjs.find(compositionPath).getImports();
  const modules = await nestjs.find(compositionPath).getModules();
  if (
    imports.some(
      (i) => i.from !== portModule && i.bindings.some((b) => b.local === token),
    )
  )
    throw new Error(
      `${token} is already taken by another port of ${code} — rename ${name}`,
    );
  const provided = modules
    .flatMap((m) => m.providers)
    .find((p) =>
      p.properties?.some((q) => q.name === 'provide' && q.text === token),
    );
  const bound = provided?.properties?.find((q) => q.name === 'useClass')?.text;
  // hex-postgres-adapter turns the binding into a factory that picks the adapter at runtime.
  const factoryBound =
    provided?.properties?.some((q) => q.name === 'useFactory') ?? false;
  if (bound !== undefined && bound !== adapter)
    throw new Error(
      `${token} is already provided by ${bound} in ${compositionPath} — fix the doc or remove it first`,
    );

  if (!portExists)
    create(portPath, {
      templateFile: 'files/port.ts.template',
      options: { name, token },
    });
  if (existingAdapter === undefined)
    create(adapterPath, {
      templateFile:
        provider === undefined
          ? 'files/memory-adapter.ts.template'
          : 'files/provider-adapter.ts.template',
      options:
        provider === undefined
          ? { name }
          : {
              name,
              provider,
              providerClass: pascal(provider),
              api: camel(pascal(provider)),
              alias: apiAlias(provider),
            },
    });

  if (provider !== undefined)
    await ts
      .find(ESLINT_CONFIG)
      .addArrayElement(
        { variable: 'contextRelations', path: [] },
        { expression: `['${context}', '${provider}']` },
      );

  if (factoryBound) return;

  const edit = nestjs
    .find(compositionPath)
    .addImport(token, portModule)
    .addImport(adapter, `./infrastructure/${adapter}`)
    .addArrayElement(
      { call: 'Module', argument: 0, path: ['providers'] },
      { expression: `{ provide: ${token}, useClass: ${adapter} }` },
    );
  await (provider === undefined
    ? edit
    : edit.addModuleImport(`${pascal(provider)}Module`, apiAlias(provider)));
};
