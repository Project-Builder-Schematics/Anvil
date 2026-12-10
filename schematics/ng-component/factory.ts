import type { Input } from './schema.generated.ts';
import { find, scaffold } from '@pbuilder/sdk/commons';
import { assertDashed, pascal } from '../_shared/lib.ts';
import { exportFromLib, readNgLib } from '../_shared/ng.ts';

const KIND_OF_TYPE: Record<string, 'container' | 'presentational'> = {
  feature: 'container',
  ui: 'presentational',
};
const MODULE =
  /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:\/[A-Za-z0-9._-]+)*$|^\.\.?(?:\/[A-Za-z0-9._-]+)*$/;
const PRIMITIVES = ['string', 'number', 'boolean'];
const TYPE = /^(string|number|boolean|[A-Z][A-Za-z0-9]*)(\[\])?$/;
const DEFAULT: Record<string, RegExp> = {
  string: /^'[^']*'$/,
  number: /^-?\d+(\.\d+)?$/,
  boolean: /^(true|false)$/,
};
const SAMPLE: Record<string, string> = {
  string: "'sample'",
  number: '1',
  boolean: 'true',
};

interface Member {
  name: string;
  type?: string;
  default?: string;
}

/** `name`, `name:type` or `name:type=default`, comma-separated. */
const parseMembers = (spec: string, kind: 'input' | 'output'): Member[] => {
  const members = spec
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): Member => {
      const eq = part.indexOf('=');
      const dflt = eq < 0 ? undefined : part.slice(eq + 1).trim();
      const [name = '', type, ...rest] = (eq < 0 ? part : part.slice(0, eq))
        .split(':')
        .map((s) => s.trim());
      if (rest.length > 0)
        throw new Error(`${kind} "${part}" has more than one colon`);
      if (!/^[a-z][A-Za-z0-9]*$/.test(name))
        throw new Error(`${kind} "${name}" must be camelCase`);
      if (type === undefined && kind === 'input')
        throw new Error(`${kind} "${name}" has no type: write ${name}:string`);
      if (type !== undefined && !TYPE.test(type))
        throw new Error(
          `${kind} ${name} has type "${type}": use string, number, boolean or a PascalCase type (with type_import), each also as T[]`,
        );
      if (dflt === undefined)
        return type === undefined ? { name } : { name, type };
      if (kind === 'output') throw new Error(`output ${name} takes no default`);
      const check = DEFAULT[type ?? ''];
      if (!check)
        throw new Error(
          `input ${name}: a default is only for string, number and boolean`,
        );
      if (!check.test(dflt))
        throw new Error(
          `input ${name}: default ${dflt} is not a ${type}${type === 'string' ? " (write it 'quoted', without commas)" : ''}`,
        );
      return { name, type: type ?? '', default: dflt };
    });
  const seen = new Set<string>();
  for (const { name } of members) {
    if (seen.has(name)) throw new Error(`${kind} ${name} is listed twice`);
    seen.add(name);
  }
  return members;
};

export default async (input: Input) => {
  const name = assertDashed(input.name, 'name');
  const folder = input.folder ? assertDashed(input.folder, 'folder') : name;
  const lib = await readNgLib(input.lib);
  const kind = KIND_OF_TYPE[lib.type];
  if (!kind)
    throw new Error(
      `${lib.name} is a ${lib.type || 'untyped'} lib, not an Angular lib that holds components (ui or feature)`,
    );
  const inputs = parseMembers(input.inputs, 'input');
  const outputs = parseMembers(input.outputs, 'output');
  const both = inputs.find((i) => outputs.some((o) => o.name === i.name));
  if (both) throw new Error(`${both.name} is both an input and an output`);
  if (kind === 'container' && (inputs.length > 0 || outputs.length > 0))
    throw new Error(
      'a container takes no inputs or outputs: it gets its data from data-access',
    );

  const cls = pascal(name);
  const imported = [
    ...new Set(
      [...inputs, ...outputs]
        .flatMap((member) => (member.type ? [member.type] : []))
        .map((type) => type.replace(/\[\]$/, ''))
        .filter((type) => !PRIMITIVES.includes(type)),
    ),
  ].sort();
  if (imported.length > 0 && !input.type_import)
    throw new Error(
      `${imported.join(', ')} must be imported from a module: pass type_import`,
    );
  // The module goes into an import line as code, so only a package or a relative path passes.
  if (input.type_import && !MODULE.test(input.type_import))
    throw new Error(
      `type_import "${input.type_import}" must be a package or a relative path, e.g. @anvil/web-ordering-domain`,
    );
  if (imported.includes(cls))
    throw new Error(
      `${cls} is the component class: rename the type or the component`,
    );
  if (imported.includes('Component'))
    throw new Error(
      'Component is imported from @angular/core: rename the type',
    );

  const dir = `${lib.dir}/src/lib/${folder}`;
  if ((await find(`${dir}/${name}.ts`).read()) !== undefined)
    throw new Error(`${dir}/${name}.ts already exists`);

  const members = [
    ...inputs.map((i) =>
      i.default === undefined
        ? `readonly ${i.name} = input.required<${i.type}>();`
        : `readonly ${i.name} = input(${i.default});`,
    ),
    ...outputs.map(
      (o) => `readonly ${o.name} = output${o.type ? `<${o.type}>` : ''}();`,
    ),
  ];
  scaffold({
    from: 'files/component',
    to: dir,
    options: {
      name,
      cls,
      selector: `${lib.prefix}-${name}`,
      angular: [
        'Component',
        ...(inputs.length > 0 ? ['input'] : []),
        ...(outputs.length > 0 ? ['output'] : []),
      ].join(', '),
      typeImport:
        imported.length > 0
          ? `import type { ${imported.join(', ')} } from '${input.type_import}';\n`
          : '',
      classBody:
        members.length > 0
          ? `\n${members.map((member) => `  ${member}\n`).join('')}`
          : '',
      samples: inputs.flatMap((i) => {
        const value = i.type?.endsWith('[]') ? '[]' : SAMPLE[i.type ?? ''];
        return i.default === undefined && value !== undefined
          ? [{ input: i.name, value }]
          : [];
      }),
    },
  });
  await exportFromLib(lib, `./lib/${folder}/${name}`);
};
