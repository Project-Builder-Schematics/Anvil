import type { Input } from './schema.generated.ts';
import { create, find, glob } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import * as ts from '@pbuilder/sdk/typescript';
import { astLibrary } from '@pbuilder/sdk/typescript';
import { posix } from 'node:path';
import {
  DOMAIN_MODEL,
  apiLibDir,
  assertDashed,
  assertPascal,
  constant,
  dashed,
  readRequired,
  resolveSlice,
  row,
} from '../_shared/lib.ts';

const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const UNUSED =
  '/* eslint-disable @typescript-eslint/no-unused-vars -- stubs: the SQL comes from the contract */\n';

interface PortImport {
  from: string;
  typeOnly: boolean;
  names: { bound: string; text: string }[];
}

interface PortShape {
  methods: { name: string; params: string; returns: string }[];
  imports: PortImport[];
}

const readPort = (
  ast: astLibrary.SourceFile,
  port: string,
): PortShape | undefined => {
  const declaration = ast.getInterface(port);
  if (declaration === undefined) return undefined;
  return {
    methods: declaration.getMethods().map((method) => ({
      name: method.getName(),
      params: method
        .getParameters()
        .map((parameter) => parameter.getText())
        .join(', '),
      returns: method.getReturnTypeNode()?.getText() ?? '',
    })),
    imports: ast.getImportDeclarations().map((declaration) => ({
      from: declaration.getModuleSpecifierValue(),
      typeOnly: declaration.isTypeOnly(),
      names: declaration.getNamedImports().map((named) => ({
        bound: named.getAliasNode()?.getText() ?? named.getName(),
        text: named.getText(),
      })),
    })),
  };
};

/** The port file's imports, kept only for the names the methods use, re-pointed from domain/driven-ports to infrastructure. */
const adapterImports = (shape: PortShape, port: string): string => {
  const used = shape.methods.map((m) => `${m.params} ${m.returns}`).join(' ');
  const lines = shape.imports.flatMap((declaration) => {
    const names = declaration.names.filter(({ bound }) =>
      new RegExp(`\\b${bound}\\b`).test(used),
    );
    if (names.length === 0) return [];
    const relative = declaration.from.startsWith('.')
      ? posix.relative(
          'infrastructure',
          posix.join('domain/driven-ports', declaration.from),
        )
      : declaration.from;
    return [
      `import ${declaration.typeOnly ? 'type ' : ''}{ ${names.map((n) => n.text).join(', ')} } from '${relative}';`,
    ];
  });
  lines.push(`import type { ${port} } from '../domain/driven-ports/${port}';`);
  return `${lines.join('\n')}\n`;
};

const quoted = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

const nextVersion = (files: { path: string }[]): string => {
  const versions = files.map(({ path }) =>
    Number(/\/(\d{4})-[^/]*\.sql$/.exec(path)?.[1] ?? 0),
  );
  return String(Math.max(0, ...versions) + 1).padStart(4, '0');
};

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const slice = assertDashed(input.slice, 'slice');
  const port = assertPascal(input.port, 'port');
  const { table } = input;
  if (!SNAKE.test(table))
    throw new Error(`table "${table}" must be snake_case (e.g. order_items)`);

  const pkg = JSON.parse(
    await readRequired('package.json', 'the root package.json declares pg'),
  ) as { dependencies?: object; devDependencies?: object };
  if (
    !('pg' in (pkg.dependencies ?? {})) &&
    !('pg' in (pkg.devDependencies ?? {}))
  )
    throw new Error(
      'package.json has no pg dependency — add pg first (ADR 0008)',
    );

  const { code, docs } = await resolveSlice(context, slice);
  const modelPath = `${docs}/${DOMAIN_MODEL}`;
  const model = await readRequired(
    modelPath,
    'the port is read from its domain model',
  );
  const documented = row(model, 'Driven ports', port);
  if (documented === undefined)
    throw new Error(
      `${port} has no row in the Driven ports table of ${modelPath}`,
    );
  if (!/^Memory\b/.test(documented[2] ?? ''))
    throw new Error(
      `${port} is not a Memory port in ${modelPath} — only a port stored here gets a Postgres adapter`,
    );
  const contract = documented[3] ?? '';

  const portPath = `${code}/domain/driven-ports/${port}.ts`;
  await readRequired(
    portPath,
    `run hex-driven-port --context=${context} --slice=${slice} --name=${port} first`,
  );
  const shape = await ts.find(portPath).inspect((ast) => readPort(ast, port));
  if (shape === undefined)
    throw new Error(`${portPath} declares no interface ${port}`);
  for (const { name, returns } of shape.methods)
    if (!/^Promise</.test(returns))
      throw new Error(
        `${port}.${name} must declare a Promise<…> return type in ${portPath}`,
      );

  const compositionPath = `${code}/composition.ts`;
  await readRequired(
    compositionPath,
    `create the slice first: hex-slice --context=${context} --slice=${slice}`,
  );
  const token = constant(dashed(port));
  const memory = `Memory${port}`;
  const adapter = `Postgres${port}`;
  const provider = (await nestjs.find(compositionPath).getModules())
    .flatMap((m) => m.providers)
    .find((p) =>
      p.properties?.some((q) => q.name === 'provide' && q.text === token),
    );
  if (provider === undefined)
    throw new Error(
      `${token} has no provider in ${compositionPath} — run hex-driven-port first`,
    );
  const useClass = provider.properties?.find(
    (q) => q.name === 'useClass',
  )?.text;
  const useFactory = provider.properties?.find(
    (q) => q.name === 'useFactory',
  )?.text;
  const switched = useFactory?.includes(adapter) === true;
  if (!switched && useClass !== memory)
    throw new Error(
      `${token} is bound to ${useClass ?? 'a factory that is not the Postgres switch'} in ${compositionPath}, not ${memory} — fix it first`,
    );

  const adapterPath = `${code}/infrastructure/${adapter}.ts`;
  const existing = await find(adapterPath).read();
  if (
    existing !== undefined &&
    !new RegExp(`\\bimplements ${port}\\b`).test(existing)
  )
    throw new Error(`${adapterPath} already exists for another port`);

  const sqlFiles = await glob(`${apiLibDir(context)}/sql/*.sql`);
  const created = new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`);
  const tableExists = (
    await Promise.all(sqlFiles.map((file) => file.read()))
  ).some((content) => created.test(content ?? ''));
  if (!tableExists)
    create(
      `${apiLibDir(context)}/sql/${nextVersion(sqlFiles)}-${table.replace(/_/g, '-')}.sql`,
      {
        templateFile: 'files/table.sql.template',
        options: { port, model: modelPath, table },
      },
    );

  if (existing === undefined)
    create(adapterPath, {
      templateFile: 'files/adapter.ts.template',
      options: {
        port,
        lint: shape.methods.some((m) => m.params !== '') ? UNUSED : '',
        imports: adapterImports(shape, port),
        methods: shape.methods.map((m) => ({
          ...m,
          message: `${adapter}.${m.name} is not implemented`,
        })),
      },
    });

  const specPath = `${code}/infrastructure/${port}.spec.ts`;
  if ((await find(specPath).read()) === undefined)
    create(specPath, {
      templateFile: 'files/contract.spec.ts.template',
      options: { port, model: modelPath, contract: quoted(contract) },
    });

  if (switched) return;
  await nestjs
    .find(compositionPath)
    .addImport(adapter, `./infrastructure/${adapter}`)
    .modify((ast) => {
      const entry = ast
        .getDescendantsOfKind(astLibrary.SyntaxKind.ObjectLiteralExpression)
        .find(
          (object) =>
            object.getProperty('provide')?.getText() === `provide: ${token}`,
        );
      if (entry === undefined) return;
      entry.getPropertyOrThrow('useClass').remove();
      entry.addProperty(
        `// Postgres when the dev stack gives a database, memory otherwise.
useFactory: () => {
  const url = process.env['DATABASE_URL'];
  return url ? new ${adapter}(url) : new ${memory}();
}`,
      );
    });
};
