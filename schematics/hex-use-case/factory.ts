import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import * as typescript from '@pbuilder/sdk/typescript';
import { posix } from 'node:path';
import {
  DOMAIN_MODEL,
  RULES,
  apiLibDir,
  assertDashed,
  assertPascal,
  camel,
  commandFields,
  constant,
  dashed,
  docsDir,
  readRequired,
  resolveSlice,
  row,
  subdomainNames,
  table,
} from '../_shared/lib.ts';
import { stepsOptions } from '../_shared/gherkin.ts';

const UNUSED =
  '/* eslint-disable @typescript-eslint/no-unused-vars -- stub: the body comes from the feature */\n';

/** `{ a, b }` → an interface body with one field per name; `{}` → Record<string, never>. */
const shape = (cell: string): string => {
  const fields = commandFields(cell);
  return fields.length === 0
    ? 'Record<string, never>'
    : `{\n${fields.map((field) => `  readonly ${field}: unknown;\n`).join('')}}`;
};

/**
 * The steps files of every other use case of the context: the lib loads them all, so a
 * phrase bound in one of them, in any subdomain, cannot be bound again.
 */
const siblingSteps = async (
  context: string,
  nested: boolean,
  own: { code: string; docs: string; stepsFile: string },
): Promise<string[]> => {
  const readme = (await find(`${docsDir(context)}/README.md`).read()) ?? '';
  const slices = nested
    ? subdomainNames(readme).map((sub) => ({
        code: `${apiLibDir(context)}/src/${assertDashed(sub, 'subdomain')}`,
        docs: `${docsDir(context)}/${sub}`,
      }))
    : [own];
  const files = await Promise.all(
    slices.map(async ({ code, docs }) =>
      table((await find(`${docs}/${DOMAIN_MODEL}`).read()) ?? '', 'Use cases')
        .map((r) => `${code}/steps/${r[0] ?? ''}.steps.ts`)
        .filter((file) => file !== own.stepsFile),
    ),
  );
  return Promise.all(
    files.flat().map(async (file) => (await find(file).read()) ?? ''),
  );
};

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const slice = assertDashed(input.slice, 'slice');
  const name = assertPascal(input.name, 'name');

  const { code, docs, segment } = await resolveSlice(context, slice);
  const compositionPath = `${code}/composition.ts`;
  const indexPath = `${apiLibDir(context)}/src/index.ts`;
  await readRequired(
    compositionPath,
    `create the slice first: hex-slice --context=${context} --slice=${slice}`,
  );
  await readRequired(
    indexPath,
    `create the context first: hex-bounded-context --context=${context}`,
  );
  if ((await find(`${code}/application/${name}.ts`).read()) !== undefined)
    return;

  const model = await readRequired(
    `${docs}/${DOMAIN_MODEL}`,
    'the use case is generated from its domain model',
  );
  const documented = row(model, 'Use cases', name);
  if (!documented)
    throw new Error(
      `${name} is not in the Use cases table of ${docs}/${DOMAIN_MODEL} — add its row to the docs first`,
    );
  const [, command = '', result = '', portCell = '', featureCell = ''] =
    documented;
  const ports = portCell
    .split(',')
    .map((port) => port.trim())
    .filter(Boolean)
    .map((port) => assertPascal(port, 'driven port'));
  for (const port of ports) {
    if (
      (await find(`${code}/domain/driven-ports/${port}.ts`).read()) ===
      undefined
    )
      throw new Error(
        `no driven port ${port} in ${code} — run hex-driven-port --name=${port} first`,
      );
  }

  const featurePath = posix.join(
    posix.dirname(`${docs}/${DOMAIN_MODEL}`),
    /\(([^)]+\.feature)\)/.exec(featureCell)?.[1] ??
      `../${RULES}/${dashed(name)}.feature`,
  );
  const feature = await find(featurePath).read();
  if (feature === undefined)
    throw new Error(
      `${featurePath} does not exist — the use-case row links a feature the docs do not have`,
    );
  const siblings = await siblingSteps(context, segment !== '', {
    code,
    docs,
    stepsFile: `${code}/steps/${name}.steps.ts`,
  });

  const token = constant(dashed(name));
  create(`${code}/application/${name}.ts`, {
    templateFile: 'files/use-case.ts.template',
    options: {
      name,
      token,
      lint: ports.length > 0 ? UNUSED : '',
      imports: ports.length
        ? `${[...ports]
            .sort()
            .map(
              (port) =>
                `import type { ${port} } from '../domain/driven-ports/${port}';`,
            )
            .join('\n')}\n\n`
        : '',
      command: shape(command),
      result: shape(result),
      params: ports.map((port) => `${camel(port)}: ${port}`).join(', '),
    },
  });
  const steps = stepsOptions(feature, siblings);
  create(`${code}/steps/${name}.steps.ts`, {
    templateFile: steps
      ? 'files/steps.ts.template'
      : 'files/steps-empty.ts.template',
    options: steps
      ? {
          ...steps,
          lint: /\barg\d|table:/.test(steps.bindings)
            ? '/* eslint-disable @typescript-eslint/no-unused-vars -- pending bindings keep their arguments until the scenarios are implemented */\n'
            : '',
        }
      : {},
  });

  const from = `./application/${name}`;
  const composition = nestjs
    .find(compositionPath)
    .addImport(token, from)
    .addImport(`make${name}`, from);
  const tokens = ports.map((port) => constant(dashed(port)));
  ports.forEach((port, i) => {
    composition.addImport(tokens[i] ?? '', `./domain/driven-ports/${port}`);
  });
  await composition
    .addArrayElement(
      { call: 'Module', argument: 0, path: ['providers'] },
      {
        expression: `{ provide: ${token}, useFactory: make${name}, inject: [${tokens.join(', ')}] }`,
      },
    )
    .addExport(token, from);

  const barrel = `./${segment}application/${name}`;
  await typescript
    .find(indexPath)
    .addReExport(token, barrel)
    .modify((ast) => {
      const exported = ast
        .getExportDeclarations()
        .some(
          (declaration) =>
            declaration.isTypeOnly() &&
            declaration.getModuleSpecifierValue() === barrel,
        );
      if (!exported)
        ast.addExportDeclaration({
          isTypeOnly: true,
          namedExports: [name, `${name}Command`, `${name}Result`],
          moduleSpecifier: barrel,
        });
    });
};
