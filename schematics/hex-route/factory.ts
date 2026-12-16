import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import { astLibrary } from '@pbuilder/sdk/typescript';
import {
  DOMAIN_MODEL,
  apiAlias,
  apiLibDir,
  assertDashed,
  assertPascal,
  camel,
  commandFields,
  constant,
  dashed,
  errorClass,
  errorCodes,
  errorStatuses,
  parseRoute,
  pascal,
  readRequired,
  resolveSlice,
  ruleFeatures,
  row,
  table,
} from '../_shared/lib.ts';

const APP_MODULE = 'apps/api/src/app/app.module.ts';

const HTTP: Record<string, string> = {
  GET: 'Get',
  POST: 'Post',
  PATCH: 'Patch',
  PUT: 'Put',
  DELETE: 'Delete',
};

const defaultStatus = (method: string): number =>
  method === 'POST' ? 201 : 200;

const pathParams = (path: string): string[] =>
  [...path.matchAll(/:(\w+)/g)].map((m) => m[1] ?? '');

interface Operation {
  useCase: string;
  method: string;
  /** Path under the resource, "/" for the resource root. */
  path: string;
  status: number;
  /** Field names of the use case command; undefined when the model has no Use cases row for it. */
  fields: string[] | undefined;
}

/** The Zod schemas and the handler of one operation, as the controller spells them. */
const operation = ({ useCase, method, path, status, fields }: Operation) => {
  const name = camel(useCase);
  const params = pathParams(path);
  const section = method === 'GET' || method === 'DELETE' ? 'Query' : 'Body';
  const inputs = [
    ...(params.length > 0
      ? [{ decorator: 'Param', variable: 'params', schema: `${name}Params` }]
      : []),
    {
      decorator: section,
      variable: section.toLowerCase(),
      schema: `${name}${section}`,
    },
  ];
  const carried = (fields ?? []).filter((f) => !params.includes(f));
  const schemas = [
    ...(params.length > 0
      ? [
          `const ${name}Params = z.object({ ${params.map((p) => `${p}: z.string().trim().min(1)`).join(', ')} });`,
        ]
      : []),
    // The docs name the fields but not their types: unknown satisfies the command until a human narrows it.
    // Express leaves a body-less request's body undefined, and the pipe validates it as is.
    `const ${name}${section} = z.object({${carried.length > 0 ? ` ${carried.map((f) => `${f}: z.unknown()`).join(', ')} ` : ''}})${section === 'Body' && carried.length === 0 ? '.default({})' : ''};`,
  ];
  const withCode = status !== defaultStatus(method);
  const decorators = [
    `@${HTTP[method] ?? ''}(${path === '/' ? '' : `'${path.replace(/^\//, '')}'`})`,
    ...(withCode ? [`@HttpCode(${String(status)})`] : []),
  ];
  const spread =
    inputs.length === 1
      ? (inputs[0]?.variable ?? '')
      : `{ ${inputs.map((i) => `...${i.variable}`).join(', ')} }`;
  return {
    name,
    schemas: schemas.join('\n'),
    decorators,
    nest: [
      HTTP[method] ?? '',
      ...inputs.map((i) => i.decorator),
      ...(withCode ? ['HttpCode'] : []),
    ],
    method: `${decorators.join('\n')}
${name}(${inputs.map((i) => `@${i.decorator}({ schema: ${i.schema} }) ${i.variable}: z.infer<typeof ${i.schema}>`).join(', ')}): Promise<${useCase}Result> {
  return this.${name}UseCase(${spread});
}`,
  };
};

const importLine = (names: string[], from: string): string =>
  `import { ${names.join(', ')} } from '${from}';`;

/** The first 2xx of an Answers cell: `201 · 422 BI-1` → 201. */
const successStatus = (answers: string, method: string): number =>
  Number(
    answers
      .split('·')
      .map((answer) => /^\s*(2\d\d)\b/.exec(answer)?.[1])
      .find((status) => status !== undefined) ?? defaultStatus(method),
  );

/** What the controller has now, read before any edit. */
const readController = (
  ast: astLibrary.SourceFile,
  className: string,
  methodName: string,
  filter: string,
) => {
  const cls = ast.getClass(className);
  return {
    hasClass: cls !== undefined,
    same: cls
      ?.getMethod(methodName)
      ?.getDecorators()
      .map((d) => d.getText()),
    methods: (cls?.getMethods() ?? []).map((m) =>
      m.getDecorators().map((d) => d.getText()),
    ),
    filtered:
      cls
        ?.getDecorators()
        .some(
          (d) =>
            d.getName() === 'UseFilters' &&
            d.getArguments().some((a) => a.getText() === filter),
        ) ?? false,
  };
};

/** The STATUS map of an error filter as `CODE: status` pairs. */
const readStatuses = (ast: astLibrary.SourceFile): Map<string, number> =>
  new Map(
    ast
      .getVariableDeclarationOrThrow('STATUS')
      .getInitializerIfKindOrThrow(
        astLibrary.SyntaxKind.ObjectLiteralExpression,
      )
      .getProperties()
      .filter(astLibrary.Node.isPropertyAssignment)
      .map((p) => [p.getName(), Number(p.getInitializer()?.getText())]),
  );

/** Makes the status map say what the docs say now: new codes added, changed ones updated, codes no Answers cell cites any more dropped. */
const refreshStatuses = (
  ast: astLibrary.SourceFile,
  statuses: Map<string, number>,
): void => {
  const map = ast
    .getVariableDeclarationOrThrow('STATUS')
    .getInitializerIfKindOrThrow(astLibrary.SyntaxKind.ObjectLiteralExpression);
  for (const property of map.getProperties()) {
    if (
      astLibrary.Node.isPropertyAssignment(property) &&
      !statuses.has(property.getName())
    )
      property.remove();
  }
  for (const [code, status] of statuses) {
    const property = map.getProperty(code);
    if (property === undefined)
      map.addPropertyAssignment({ name: code, initializer: String(status) });
    else if (astLibrary.Node.isPropertyAssignment(property))
      property.setInitializer(String(status));
  }
};

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const slice = assertDashed(input.slice, 'slice');
  const resource = assertDashed(input.resource, 'resource');
  const { code, docs } = await resolveSlice(context, slice);

  const model = await readRequired(
    `${docs}/${DOMAIN_MODEL}`,
    'the route is generated from its domain model',
  );
  const rows = table(model, 'Driving adapters').map(
    ([route = '', useCase = '', answers = '']) => ({
      text: route,
      route: parseRoute(route),
      useCase,
      answers,
    }),
  );
  const candidates = rows.filter(
    ({ route }) =>
      route?.method === input.method &&
      route.resource === resource &&
      (!input.path || route.path === input.path),
  );
  if (candidates.length > 1)
    throw new Error(
      `${input.method} /${resource} has ${String(candidates.length)} rows in domain-model.md — pass --path`,
    );
  const documented = candidates[0];
  if (!documented?.route) {
    const unreadable = rows.filter(({ route }) => !route);
    throw new Error(
      `${input.method} /${resource}${input.path && input.path !== '/' ? input.path : ''} is not in the Driving adapters table of domain-model.md — add the route to the docs first${
        unreadable.length > 0
          ? ` (rows that are not METHOD /<resource>[/path]: ${unreadable.map(({ text }) => `"${text}"`).join(', ')})`
          : ''
      }`,
    );
  }
  const { path } = documented.route;
  const useCase = assertPascal(documented.useCase, 'use case');
  const command = row(model, 'Use cases', useCase)?.[1];
  const op = operation({
    useCase,
    method: input.method,
    path,
    status: successStatus(documented.answers, input.method),
    fields: command === undefined ? undefined : commandFields(command),
  });

  const lib = apiLibDir(context);
  const indexPath = `${lib}/src/index.ts`;
  await readRequired(
    indexPath,
    `create the context first: hex-bounded-context --context=${context}`,
  );
  const token = constant(dashed(useCase));
  const exported = await nestjs
    .find(indexPath)
    .inspect((ast) =>
      ast
        .getExportDeclarations()
        .some((d) => d.getNamedExports().some((e) => e.getName() === token)),
    );
  if (!exported)
    throw new Error(
      `${apiAlias(context)} does not export ${token} — run hex-use-case first (${useCase})`,
    );
  const compositionPath = `${code}/composition.ts`;
  await readRequired(
    compositionPath,
    `create the slice first: hex-slice --context=${context} --slice=${slice}`,
  );
  await readRequired(
    APP_MODULE,
    'the context module is registered in the API AppModule',
  );

  const controllerPath = `${code}/infrastructure/http/${resource}.controller.ts`;
  const className = `${pascal(resource)}Controller`;
  const filter = `${pascal(slice)}ErrorFilter`;
  const features = await ruleFeatures(docs);
  const filtered = errorCodes(features).length > 0;
  const statuses = errorStatuses(model, features);
  const filterPath = `${code}/infrastructure/http/${filter}.ts`;
  if (filtered) {
    const errorsPath = `${code}/domain/errors.ts`;
    const errors = await readRequired(
      errorsPath,
      'create the slice first: hex-slice',
    );
    if (!new RegExp(`export class ${errorClass(slice)}\\b`).test(errors))
      throw new Error(
        `${errorsPath} defines no ${errorClass(slice)} class, which the error filter catches — add it next to the codes`,
      );
  }

  const existing = await find(controllerPath).read();
  const state =
    existing === undefined
      ? undefined
      : await nestjs
          .find(controllerPath)
          .inspect((ast) => readController(ast, className, op.name, filter));
  if (state && !state.hasClass)
    throw new Error(`${controllerPath} has no ${className}`);
  const routed = state?.same?.join('\n') === op.decorators.join('\n');
  if (!routed && state?.same !== undefined)
    throw new Error(
      `${className} already handles ${useCase} on another route — one controller method per use case`,
    );
  if (
    !routed &&
    state?.methods.some((decorators) => decorators[0] === op.decorators[0])
  )
    throw new Error(
      `${input.method} /${resource}${path === '/' ? '' : path} is already answered by ${className}`,
    );

  if (filtered) {
    const current =
      (await find(filterPath).read()) === undefined
        ? undefined
        : await nestjs.find(filterPath).inspect(readStatuses);
    if (current === undefined)
      create(filterPath, {
        templateFile: 'files/error-filter.ts.template',
        options: {
          error: errorClass(slice),
          filter,
          statuses: [...statuses].map(([code, status]) => ({ code, status })),
        },
      });
    else if (
      current.size !== statuses.size ||
      [...statuses].some(([code, status]) => current.get(code) !== status)
    )
      await nestjs.find(filterPath).modify((ast) => {
        refreshStatuses(ast, statuses);
      });
  }

  const addFilter = filtered && state?.filtered !== true;
  const application = `../../application/${useCase}`;
  const applicationNames = [token, `type ${useCase}`, `type ${useCase}Result`];
  const nestNames = [
    ...new Set([
      'Controller',
      ...(routed ? [] : ['Inject', ...op.nest]),
      ...(addFilter ? ['UseFilters'] : []),
    ]),
  ].sort();
  if (state === undefined) {
    // A created file cannot be edited in the run that creates it, so the first operation is rendered whole.
    create(controllerPath, {
      templateFile: 'files/controller.ts.template',
      options: {
        resource,
        className,
        imports: [
          importLine(nestNames, '@nestjs/common'),
          ...(addFilter ? [importLine([filter], `./${filter}`)] : []),
          importLine(['z'], 'zod'),
          importLine(applicationNames, application),
        ],
        schemas: op.schemas,
        classDecorators: addFilter ? [`UseFilters(${filter})`] : [],
        token,
        param: `${op.name}UseCase`,
        useCase,
        method: op.method,
      },
    });
  } else if (!routed || addFilter) {
    const file = (): ReturnType<typeof nestjs.find> =>
      nestjs.find(controllerPath);
    for (const name of nestNames)
      await file().addImport(name, '@nestjs/common', { position: 'sorted' });
    if (addFilter) await file().addImport(filter, `./${filter}`);
    if (!routed) await file().addImport('z', 'zod');
    await file().modify((ast) => {
      const cls = ast.getClassOrThrow(className);
      if (addFilter)
        cls.addDecorator({ name: 'UseFilters', arguments: [filter] });
      if (routed) return;
      ast.insertImportDeclaration(ast.getImportDeclarations().length, {
        moduleSpecifier: application,
        namedImports: applicationNames.map((name) =>
          name.startsWith('type ')
            ? { name: name.slice(5), isTypeOnly: true }
            : name,
        ),
      });
      ast.insertStatements(
        cls.getChildIndex(),
        astLibrary.Node.isImportDeclaration(cls.getPreviousSibling())
          ? `\n${op.schemas}`
          : op.schemas,
      );
      (cls.getConstructors()[0] ?? cls.addConstructor()).addParameter({
        name: `${op.name}UseCase`,
        type: useCase,
        scope: astLibrary.Scope.Private,
        isReadonly: true,
        decorators: [{ name: 'Inject', arguments: [token] }],
      });
      cls.addMember(op.method);
    });
  }

  await nestjs
    .find(compositionPath)
    .addController(className, `./infrastructure/http/${resource}.controller`);
  await nestjs
    .find(APP_MODULE)
    .addModuleImport(`${pascal(context)}Module`, apiAlias(context));
};
