import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import * as angular from '@pbuilder/sdk/angular';
import * as ts from '@pbuilder/sdk/typescript';
import { astLibrary } from '@pbuilder/sdk/typescript';
import {
  SCOPE,
  assertDashed,
  assertPascal,
  camel,
  dashed,
  pascal,
  readRequired,
} from '../_shared/lib.ts';

const APP_ROUTES = 'apps/web/src/app/app.routes.ts';

const segments = (path: string): string[] => path.split('/');

/** True when a route at `earlier` answers every url `added` would, so `added` placed after it never matches. */
const shadows = (earlier: string, added: string): boolean => {
  const a = segments(earlier);
  const b = segments(added);
  return (
    earlier !== added &&
    a.length === b.length &&
    a.every((segment, i) => segment === b[i] || segment.startsWith(':'))
  );
};

type Route = Awaited<
  ReturnType<ReturnType<typeof angular.find>['getRoutes']>
>[number];

/**
 * Whether `routes` already holds `path` as the very same route; refuses when it holds another.
 * Read here because the dialect compares tokens, so a route spelled with other quotes counts as different.
 */
const holds = (
  routes: Route[],
  path: string,
  same: (route: Route) => boolean,
  file: string,
): boolean => {
  const held = routes.find((route) => route.path === path);
  if (held !== undefined && !same(held))
    throw new Error(`${file} already has a different route at "${path}"`);
  return held !== undefined;
};

const squash = (code: string): string => code.replace(/["'`\s]/g, '');

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const component = assertPascal(input.component, 'component');
  const { path } = input;
  const lib = `libs/web/${context}/feature`;
  const alias = `${SCOPE}/web-${context}-feature`;
  const barrel = `${lib}/src/index.ts`;
  const dir = dashed(component);
  const componentPath = `${lib}/src/lib/${dir}/${dir}.ts`;

  await readRequired(
    barrel,
    `create the context first: web-context --context=${context}`,
  );
  const source = await readRequired(
    componentPath,
    'the page component must exist in the feature lib',
  );
  if (!new RegExp(`export class ${component}\\b`).test(source))
    throw new Error(`${componentPath} does not declare the class ${component}`);

  const app = angular.find(APP_ROUTES);
  const appRoutes = await app.getRoutes();

  if (input.registration === 'component') {
    const exported = await ts
      .find(barrel)
      .inspect((ast) =>
        ast
          .getExportDeclarations()
          .some(
            (d) =>
              d.getModuleSpecifierValue() === `./lib/${dir}/${dir}` ||
              d.getNamedExports().some((e) => e.getName() === component),
          ),
      );
    if (!exported)
      throw new Error(
        `${alias} does not export ${component} — export it from ${barrel} first`,
      );
    const same = (route: Route) =>
      route.loadComponent?.from === alias &&
      route.loadComponent.export === component;
    if (!holds(appRoutes, path, same, APP_ROUTES))
      await app.addLazyRoute({ path, loadComponent: alias, export: component });
    return;
  }

  const name = `${camel(pascal(context))}Routes`;
  const routesPath = `${lib}/src/lib/${context}.routes.ts`;
  const specPath = `${lib}/src/lib/${context}.routes.spec.ts`;
  const mountedAt = appRoutes.find(
    (route) => route.loadChildren?.from === alias,
  )?.path;
  if (mountedAt !== undefined && input.mount && input.mount !== mountedAt)
    throw new Error(
      `the routes of ${context} are already mounted at ${mountedAt}, not at ${input.mount}`,
    );
  const mount = mountedAt ?? input.mount;
  if (!mount)
    throw new Error(
      `the routes of ${context} are not mounted in ${APP_ROUTES} — pass --mount`,
    );
  const mounted = holds(
    appRoutes,
    mount,
    (route) =>
      route.loadChildren?.from === alias && route.loadChildren.export === name,
    APP_ROUTES,
  );

  const url = `/${mount}/${path.replace(/:\w+/g, '1')}`;
  const options = { component, dir, name, path, context, mount, url };
  const hasRoutes = (await find(routesPath).read()) !== undefined;
  if (!hasRoutes) {
    create(routesPath, { templateFile: 'files/routes.ts.template', options });
    if ((await find(specPath).read()) === undefined)
      create(specPath, {
        templateFile: 'files/routes.spec.ts.template',
        options,
      });
  } else {
    const listed = await angular.find(routesPath).getRoutes();
    const blocker = listed.find(
      (route) => route.path !== undefined && shadows(route.path, path),
    );
    if (blocker)
      throw new Error(
        `"${path}" would never match: ${routesPath} lists "${blocker.path}" before it — add it by hand above that route`,
      );
    if (
      !holds(listed, path, (route) => route.component === component, routesPath)
    )
      await angular
        .find(routesPath)
        .addRoute({ path, component, from: `./${dir}/${dir}` });
    const element = `['${url}', ${component}]`;
    const table =
      (await find(specPath).read()) === undefined
        ? undefined
        : await ts.find(specPath).inspect((ast) =>
            ast
              .getVariableDeclaration('pages')
              ?.getInitializerIfKind(
                astLibrary.SyntaxKind.ArrayLiteralExpression,
              )
              ?.getElements()
              .map((e) => squash(e.getText())),
          );
    if (table !== undefined && !table.includes(squash(element)))
      await ts
        .find(specPath)
        .addArrayElement(
          { variable: 'pages', path: [] },
          { expression: element },
        )
        .addImport(component, `./${dir}/${dir}`, { position: 'sorted' });
  }
  await ts.find(barrel).addExportAll(`./lib/${context}.routes`);
  if (!mounted)
    await app.addLazyRoute({ path: mount, loadChildren: alias, export: name });
};
