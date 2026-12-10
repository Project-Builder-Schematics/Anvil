import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as json from '@pbuilder/sdk/json';
import * as typescript from '@pbuilder/sdk/typescript';
import { assertDashed, pascal, readRequired } from '../_shared/lib.ts';

const INITIAL = { string: "''", number: '0', boolean: 'false' } as const;
type Primitive = keyof typeof INITIAL;

type Field = {
  name: string;
  type: string;
  initial: string;
  matcher: 'toBe' | 'toEqual';
};

const parseFields = (spec: string): Field[] => {
  const fields = spec
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): Field => {
      const [name = '', type = '', ...rest] = part
        .split(':')
        .map((piece) => piece.trim());
      if (!type || rest.length > 0)
        throw new Error(`field "${part}" must be name:type, e.g. count:number`);
      if (!/^[a-z][A-Za-z0-9]*$/.test(name))
        throw new Error(`field "${name}" must be camelCase`);
      const list = type.endsWith('[]');
      const base = list ? type.slice(0, -2) : type;
      if (!(base in INITIAL))
        throw new Error(
          `field ${name} has type "${type}": use string, number or boolean, optionally followed by []`,
        );
      return {
        name,
        type,
        initial: list ? '[]' : INITIAL[base as Primitive],
        matcher: list ? 'toEqual' : 'toBe',
      };
    });
  const seen = new Set<string>();
  for (const { name } of fields) {
    if (seen.has(name)) throw new Error(`field ${name} is listed twice`);
    seen.add(name);
  }
  return fields;
};

/** Same target as the libs that already have specs: the Angular unit-test builder fails on a lib with none. */
const testTarget = (dir: string) => ({
  executor: '@angular/build:unit-test',
  options: {
    tsConfig: `${dir}/tsconfig.spec.json`,
    buildTarget: 'web:build:development',
    watch: false,
    coverage: true,
    coverageExclude: ['**/*.spec.ts', '**/index.ts'],
    coverageThresholds: {
      lines: 70,
      branches: 70,
      functions: 70,
      statements: 70,
    },
    coverageInclude: [`${dir}/src/**/*.ts`],
  },
});

export default async (input: Input) => {
  const name = assertDashed(input.name, 'name');
  const folder = input.folder ? assertDashed(input.folder, 'folder') : name;
  const fields = parseFields(input.fields);
  const lib = input.lib.replace(/\/+$/, '');

  const project = JSON.parse(
    await readRequired(
      `${lib}/project.json`,
      'name an existing Angular lib, e.g. libs/web/catalog/data-access',
    ),
  ) as { prefix?: string; tags?: string[]; targets?: { test?: unknown } };
  if (!project.prefix)
    throw new Error(
      `${lib} is not an Angular lib (project.json has no selector prefix)`,
    );
  if (project.tags?.includes('type:domain'))
    throw new Error(
      `${lib} is a domain lib: it has no Angular, so it gets no service`,
    );
  const barrel = `${lib}/src/index.ts`;
  await readRequired(barrel, 'the service is exported from the lib barrel');

  const dir = `${lib}/src/lib/${folder}`;
  if ((await find(`${dir}/${name}.ts`).read()) !== undefined)
    throw new Error(
      `${dir}/${name}.ts already exists — a service is never regenerated over`,
    );

  const cls = pascal(name);
  create(`${dir}/${name}.ts`, {
    templateFile: 'files/service.ts.template',
    options: {
      cls,
      imports: fields.length > 0 ? 'Service, signal' : 'Service',
      fields,
    },
  });
  create(`${dir}/${name}.spec.ts`, {
    templateFile: 'files/service.spec.ts.template',
    options: {
      cls,
      name,
      checks:
        fields.length > 0
          ? fields.map((f) => ({
              line: `expect(service.${f.name}()).${f.matcher}(${f.initial});`,
            }))
          : [{ line: `expect(service).toBeInstanceOf(${cls});` }],
    },
  });

  await typescript.find(barrel).addExportAll(`./lib/${folder}/${name}`);
  if (!project.targets?.test)
    await json
      .find(`${lib}/project.json`)
      .setValue(['targets', 'test'], testTarget(lib));
};
