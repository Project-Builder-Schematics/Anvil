import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as typescript from '@pbuilder/sdk/typescript';
import {
  DOMAIN_MODEL,
  assertDashed,
  assertPascal,
  camel,
  commandFields,
  errorCodes,
  parseRoute,
  pascal,
  readRequired,
  resolveSlice,
  ruleFeatures,
  row,
  table,
} from '../_shared/lib.ts';

const VERB: Record<string, string> = {
  POST: 'post',
  PUT: 'put',
  PATCH: 'patch',
  DELETE: 'delete',
};

interface Route {
  method: string;
  path: string;
  params: string[];
  resource: string;
}

interface Operation {
  useCase: string;
  route: Route;
  /** Command fields that are not path parameters. */
  carried: string[];
  result: string[];
}

/** The fields of a `{ a, b: T }` cell, or undefined when the cell is not an object type. */
const objectFields = (cell: string): string[] | undefined =>
  cell.trim().startsWith('{') && cell.trim().endsWith('}')
    ? commandFields(cell)
    : undefined;

const quote = (text: string): string => `'${text}'`;

/** The URL as source: a literal when the path has no parameter, else a backtick string that encodes each one. */
const urlOf = (
  { resource, path }: Route,
  name: (param: string) => string = (param) => param,
): string =>
  path.includes(':')
    ? `\`/api/${resource}${path.replace(/:(\w+)/g, (_m, p: string) => `\${encodeURIComponent(${name(p)})}`)}\``
    : quote(`/api/${resource}${path === '/' ? '' : path}`);

/** The same URL as the spec expects it, with `sample` standing in for each parameter. */
const sampleUrl = (
  { resource, path }: Route,
  sample: (param: string) => string,
): string =>
  `/api/${resource}${path === '/' ? '' : path.replace(/:(\w+)/g, (_m, p: string) => sample(p))}`;

const record = (fields: string[], value: (field: string) => string): string =>
  fields.length === 0
    ? '{}'
    : `{ ${fields.map((field) => `${field}: ${value(field)}`).join(', ')} }`;

// The docs name the fields but not their types: unknown satisfies them until a human narrows them.
const declaration = (name: string, fields: string[]): string =>
  fields.length === 0
    ? `export type ${name} = Record<string, never>;`
    : `export interface ${name} { ${fields.map((field) => `${field}: unknown;`).join(' ')} }`;

/** "GetStockLevel" → "stockLevel": the read is named for what it reads. */
const readName = (useCase: string): string =>
  camel(useCase.replace(/^Get(?=[A-Z])/, ''));

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const apiContext = assertDashed(input.api_context || context, 'api_context');
  const slice = assertDashed(input.slice, 'slice');
  const wanted = input.use_cases
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .map((name) => assertPascal(name, 'use case'));

  const { docs } = await resolveSlice(apiContext, slice);
  const model = await readRequired(
    `${docs}/${DOMAIN_MODEL}`,
    'the client is generated from its domain model',
  );

  const lib = `libs/web/${context}/data-access`;
  await readRequired(
    `${lib}/src/index.ts`,
    `create the web context first: web-context --context=${context}`,
  );
  const className = `${pascal(context)}Api`;
  const dir = `${lib}/src/lib/${context}-api`;
  const clientPath = `${dir}/${context}-api.ts`;
  const specPath = `${dir}/${context}-api.spec.ts`;
  // The client is generated once and then edited by hand, so a re-run leaves it alone.
  if ((await find(clientPath).read()) !== undefined) return;

  const routed = new Map<string, Route>();
  const unreadable: string[] = [];
  for (const [text = '', useCase = ''] of table(model, 'Driving adapters')) {
    const parsed = parseRoute(text);
    if (!parsed) {
      unreadable.push(`"${text}"`);
      continue;
    }
    if (routed.has(useCase))
      throw new Error(
        `${useCase} is routed twice in the Driving adapters table of ${docs}/${DOMAIN_MODEL} — a client method needs one route`,
      );
    routed.set(useCase, {
      ...parsed,
      params: [...parsed.path.matchAll(/:(\w+)/g)].map((m) => m[1] ?? ''),
    });
  }
  const unknown = wanted.find(
    (name) => row(model, 'Use cases', name) === undefined,
  );
  if (unknown)
    throw new Error(
      `${unknown} is not in the Use cases table of ${docs}/${DOMAIN_MODEL} — add its row first`,
    );
  const unrouted = wanted.find((name) => !routed.has(name));
  if (unrouted)
    throw new Error(
      `${unrouted} has no row in the Driving adapters table of ${docs}/${DOMAIN_MODEL} — add its route to the docs first`,
    );
  if (wanted.length === 0 && unreadable.length > 0)
    throw new Error(
      `${docs}/${DOMAIN_MODEL} has Driving adapters rows that are not METHOD /<resource>[/path]: ${unreadable.join(', ')} — fix them, or name the use cases to expose`,
    );
  const selected = wanted.length > 0 ? wanted : [...routed.keys()];
  if (selected.length === 0)
    throw new Error(
      `${docs}/${DOMAIN_MODEL} has no route to call — add rows to its Driving adapters table first`,
    );

  const operations: Operation[] = selected.map((useCase) => {
    const route = routed.get(useCase) as Route;
    const label = `${route.method} /${route.resource}${route.path === '/' ? '' : route.path}`;
    const [, command = '', result = ''] =
      row(model, 'Use cases', useCase) ?? [];
    const fields = objectFields(command);
    const resultFields = objectFields(result);
    if (fields === undefined || resultFields === undefined)
      throw new Error(
        `${useCase} (${label}): its Command or Result in the Use cases table is not an object type such as { orderId }`,
      );
    const carried = fields.filter((field) => !route.params.includes(field));
    if (
      route.method === 'GET' &&
      (route.params.length !== 1 || carried.length > 0)
    )
      throw new Error(
        `${useCase} (${label}): a GET is generated as a read by one path parameter and nothing else — write this one by hand`,
      );
    if (route.method === 'DELETE' && carried.length > 0)
      throw new Error(
        `${useCase} (${label}): a DELETE sends no body, but the command also carries ${carried.join(', ')} — write this one by hand`,
      );
    return { useCase, route, carried, result: resultFields };
  });

  const reads = operations.filter(({ route }) => route.method === 'GET');
  const writes = operations.filter(({ route }) => route.method !== 'GET');

  const sampleParam = (param: string): string => param;
  const reply = (fields: string[]): string =>
    record(fields, (field) => quote(field));

  const encodable = writes.find(({ route }) => route.params.length > 0);
  const args = (
    { route, carried }: Operation,
    first: (param: string, index: number) => string,
  ): string =>
    [
      ...route.params.map((param, index) => quote(first(param, index))),
      ...(carried.length > 0 ? [record(carried, (field) => quote(field))] : []),
    ].join(', ');

  const usesHttp = writes.length > 0;
  create(clientPath, {
    templateFile: 'files/api.ts.template',
    options: {
      className,
      imports: [
        `import { ${[...(usesHttp ? ['HttpClient'] : []), ...(reads.length > 0 ? ['httpResource'] : [])].join(', ')} } from '@angular/common/http';`,
        `import { ${[...(usesHttp ? ['inject'] : []), 'Service'].join(', ')} } from '@angular/core';`,
      ],
      types: operations.flatMap(({ useCase, carried, result, route }) => [
        ...(route.method !== 'GET' && carried.length > 0
          ? [declaration(`${useCase}Request`, carried)]
          : []),
        declaration(`${useCase}Response`, result),
      ]),
      members: usesHttp ? ['private readonly http = inject(HttpClient);'] : [],
      operations: writes.map(({ useCase, route, carried }) => ({
        name: camel(useCase),
        params: [
          ...route.params.map((param) => `${param}: string`),
          ...(carried.length > 0 ? [`request: ${useCase}Request`] : []),
        ].join(', '),
        verb: VERB[route.method] ?? '',
        response: `${useCase}Response`,
        url: urlOf(route),
        body:
          route.method === 'DELETE'
            ? ''
            : carried.length > 0
              ? ', request'
              : ', null',
      })),
      reads: reads.map(({ useCase, route }) => ({
        name: readName(useCase),
        param: route.params[0] ?? '',
        response: `${useCase}Response`,
        url: urlOf(route, () => 'id'),
      })),
    },
  });

  create(specPath, {
    templateFile: 'files/api.spec.ts.template',
    options: {
      className,
      file: `${context}-api`,
      coreImports:
        reads.length > 0
          ? ["import { ApplicationRef, signal } from '@angular/core';"]
          : [],
      operations: writes.map((op) => ({
        title: `calls ${op.useCase} ${op.carried.length > 0 ? 'with its request' : 'with no body'} and answers its response`,
        name: camel(op.useCase),
        args: args(op, sampleParam),
        url: sampleUrl(op.route, sampleParam),
        method: op.route.method,
        bodyMatcher:
          op.carried.length > 0
            ? `toEqual(${record(op.carried, (field) => quote(field))})`
            : 'toBeNull()',
        reply: reply(op.result),
      })),
      encodings: encodable
        ? [
            {
              name: camel(encodable.useCase),
              args: args(encodable, (param, index) =>
                index === 0 ? 'a/b c' : param,
              ),
              url: sampleUrl(encodable.route, (param) =>
                param === encodable.route.params[0] ? 'a%2Fb%20c' : param,
              ),
            },
          ]
        : [],
      reads: reads.map(({ useCase, route, result }) => ({
        name: readName(useCase),
        param: route.params[0] ?? '',
        url: sampleUrl(route, sampleParam),
        reply: reply(result),
      })),
    },
  });

  const errorPath = `${lib}/src/lib/error-code.ts`;
  const errorSpecPath = `${lib}/src/lib/error-code.spec.ts`;
  if ((await find(errorPath).read()) === undefined)
    create(errorPath, {
      templateFile: 'files/error-code.ts.template',
      options: {},
    });
  if ((await find(errorSpecPath).read()) === undefined)
    create(errorSpecPath, {
      templateFile: 'files/error-code.spec.ts.template',
      options: { code: errorCodes(await ruleFeatures(docs))[0] ?? 'REFUSED' },
    });

  const barrel = typescript.find(`${lib}/src/index.ts`);
  await barrel.addExportAll(`./lib/${context}-api/${context}-api`);
  await barrel.addExportAll('./lib/error-code');
};
