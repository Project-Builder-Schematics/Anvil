import { describe, expect, it } from 'bun:test';
import { after, flat, runSchematic, without } from '../_shared/testing.ts';
import factory from './factory.ts';

const APP_ROUTES = 'apps/web/src/app/app.routes.ts';
const LIB = 'libs/web/ordering/feature/src';
const routes = `${LIB}/lib/ordering.routes.ts`;
const spec = `${LIB}/lib/ordering.routes.spec.ts`;
const barrel = `${LIB}/index.ts`;

const appRoutes = `import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'orders/new' },
];
`;

const page = (name: string): string =>
  `import { Component } from '@angular/core';\n\n@Component({ selector: 'ordering-x', template: '' })\nexport class ${name} {}\n`;

/** A web workspace: the app routes, and a feature lib with two page components in its barrel. */
const seed = (over: Record<string, string> = {}): Record<string, string> => ({
  [APP_ROUTES]: appRoutes,
  [barrel]: `export * from './lib/order-page/order-page';\nexport * from './lib/order-new/order-new';\n`,
  [`${LIB}/lib/order-page/order-page.ts`]: page('OrderPage'),
  [`${LIB}/lib/order-new/order-new.ts`]: page('OrderNew'),
  'libs/web/inventory/feature/src/index.ts': `export * from './lib/stock-page/stock-page';\n`,
  'libs/web/inventory/feature/src/lib/stock-page/stock-page.ts':
    page('StockPage'),
  ...over,
});

const go = (
  over: Record<string, unknown> = {},
  files: Record<string, string> = seed(),
) =>
  runSchematic(
    factory,
    'ng-feature-route',
    {
      context: 'ordering',
      component: 'OrderNew',
      path: 'new',
      mount: 'orders',
      ...over,
    },
    files,
  );

const refused = async (
  over: Record<string, unknown>,
  files: Record<string, string> = seed(),
): Promise<string> => {
  const { error, tree } = await go(over, files);
  expect(tree.size).toBe(0);
  return error instanceof Error ? error.message : JSON.stringify(error);
};

/** The first run, then the second page appended on top of it. */
const mounted = async () => {
  const first = await go();
  return { first, files: after(seed(), first.tree) };
};

const PAGE = { component: 'OrderPage', path: ':orderId' };

describe('ng-feature-route', () => {
  describe('registration children, first run', () => {
    it('writes the routes file with the page as an eager route', async () => {
      const { tree, error } = await go();

      expect(error).toBeUndefined();
      expect(tree.get(routes))
        .toBe(`import type { Routes } from '@angular/router';
import { OrderNew } from './order-new/order-new';

export const orderingRoutes: Routes = [
  { path: 'new', component: OrderNew },
];
`);
    });

    it('writes a spec that opens each page through the router at its mounted url', async () => {
      const { tree } = await go();

      const source = tree.get(spec) ?? '';
      expect(source).toContain(
        "import { orderingRoutes } from './ordering.routes';",
      );
      expect(source).toContain(
        "import { OrderNew } from './order-new/order-new';",
      );
      expect(flat(source)).toContain(
        "const pages: [string, Type<unknown>][] = [ ['/orders/new', OrderNew] ];",
      );
      expect(flat(source)).toContain(
        "provideRouter([{ path: 'orders', children: orderingRoutes }])",
      );
      expect(source).toContain('await harness.navigateByUrl(url, page)');
      expect(source).toContain('toBeInstanceOf(page)');
    });

    it('exports the routes file from the feature barrel, after the pages', async () => {
      const { tree } = await go();

      expect(tree.get(barrel)).toBe(
        `export * from './lib/order-page/order-page';\nexport * from './lib/order-new/order-new';\nexport * from './lib/ordering.routes';\n`,
      );
    });

    it('mounts the routes lazily in app.routes.ts under the mount path', async () => {
      const { tree } = await go();

      expect(flat(tree.get(APP_ROUTES) ?? '')).toContain(
        "{ path: 'orders', loadChildren: () => import('@anvil/web-ordering-feature').then((m) => m.orderingRoutes) }",
      );
      expect(tree.get(APP_ROUTES)).toContain("redirectTo: 'orders/new'");
    });

    it('writes exactly the routes file, its spec, the barrel and app.routes', async () => {
      const { tree } = await go();

      expect([...tree.keys()].sort()).toEqual(
        [APP_ROUTES, barrel, routes, spec].sort(),
      );
    });

    it('replaces each param of the path with 1 in the spec url', async () => {
      const { tree } = await go(PAGE);

      expect(flat(tree.get(spec) ?? '')).toContain("['/orders/1', OrderPage]");
    });

    it('names the routes after a dashed context in camelCase', async () => {
      const files = seed({
        'libs/web/order-items/feature/src/index.ts': '',
        'libs/web/order-items/feature/src/lib/item-row/item-row.ts':
          page('ItemRow'),
      });
      const { tree, error } = await go(
        {
          context: 'order-items',
          component: 'ItemRow',
          path: 'rows',
          mount: 'items',
        },
        files,
      );

      expect(error).toBeUndefined();
      expect(
        tree.get('libs/web/order-items/feature/src/lib/order-items.routes.ts'),
      ).toContain('export const orderItemsRoutes: Routes');
      expect(flat(tree.get(APP_ROUTES) ?? '')).toContain(
        "import('@anvil/web-order-items-feature').then((m) => m.orderItemsRoutes)",
      );
    });
  });

  describe('registration children, later runs', () => {
    it('appends the page to the routes file, to its spec table and imports it', async () => {
      const { first, files } = await mounted();
      expect(first.error).toBeUndefined();

      const { tree, error } = await go(PAGE, files);

      expect(error).toBeUndefined();
      expect(flat(tree.get(routes) ?? '')).toContain(
        "[ { path: 'new', component: OrderNew }, { path: ':orderId', component: OrderPage } ]",
      );
      expect(tree.get(routes)).toContain(
        "import { OrderPage } from './order-page/order-page';",
      );
      expect(flat(tree.get(spec) ?? '')).toContain(
        "[ ['/orders/new', OrderNew], ['/orders/1', OrderPage] ]",
      );
      expect(tree.get(spec)).toContain(
        "import { OrderPage } from './order-page/order-page';",
      );
    });

    it('reads the mount path from app.routes.ts, and leaves app.routes.ts and the barrel alone', async () => {
      const { files } = await mounted();

      const { tree } = await go({ ...PAGE, mount: '' }, files);

      expect([...tree.keys()].sort()).toEqual([routes, spec].sort());
      expect(flat(tree.get(spec) ?? '')).toContain("'/orders/1'");
    });

    it('leaves a hand-written spec without a pages table alone', async () => {
      const { files } = await mounted();
      const handWritten = `describe('orderingRoutes', () => { it('works', () => {}); });\n`;

      const { tree, error } = await go(PAGE, { ...files, [spec]: handWritten });

      expect(error).toBeUndefined();
      expect([...tree.keys()]).toEqual([routes]);
    });

    it('adds the route when the routes file has no spec, and creates none', async () => {
      const { files } = await mounted();
      const withoutSpec = without(files, spec);

      const { tree, error } = await go(PAGE, withoutSpec);

      expect(error).toBeUndefined();
      expect([...tree.keys()]).toEqual([routes]);
    });

    it('writes nothing when the page is already registered', async () => {
      const { files } = await mounted();

      const { tree, error } = await go({}, files);

      expect(error).toBeUndefined();
      expect(tree.size).toBe(0);
    });

    it('writes nothing on a re-run after a formatter switched to double quotes', async () => {
      const { files } = await mounted();
      const second = await go(PAGE, files);
      const doubled = Object.fromEntries(
        Object.entries(after(files, second.tree)).map(([path, text]) => [
          path,
          path.endsWith('.ts') ? text.replaceAll("'", '"') : text,
        ]),
      );

      const { tree, error } = await go(PAGE, doubled);

      expect(error).toBeUndefined();
      expect(tree.size).toBe(0);
    });

    it('writes nothing on a re-run of a page appended later', async () => {
      const { files } = await mounted();
      const second = await go(PAGE, files);

      const { tree, error } = await go(PAGE, after(files, second.tree));

      expect(error).toBeUndefined();
      expect(tree.size).toBe(0);
    });

    it('keeps a literal path before the param route that would swallow it', async () => {
      const { files } = await mounted();
      const second = await go(PAGE, files);

      const message = await refused(
        { component: 'OrderNew', path: 'draft' },
        after(files, second.tree),
      );

      expect(message).toContain('draft');
      expect(message).toContain(':orderId');
    });
  });

  describe('registration component', () => {
    const STOCK = {
      context: 'inventory',
      component: 'StockPage',
      path: 'stock/:productId',
      registration: 'component',
      mount: '',
    };

    it('registers the page alone in app.routes.ts with loadComponent from the feature barrel', async () => {
      const { tree, error } = await go(STOCK);

      expect(error).toBeUndefined();
      expect([...tree.keys()]).toEqual([APP_ROUTES]);
      expect(flat(tree.get(APP_ROUTES) ?? '')).toContain(
        "{ path: 'stock/:productId', loadComponent: () => import('@anvil/web-inventory-feature').then((m) => m.StockPage) }",
      );
    });

    it('writes nothing on a re-run', async () => {
      const first = await go(STOCK);

      const { tree, error } = await go(STOCK, after(seed(), first.tree));

      expect(error).toBeUndefined();
      expect(tree.size).toBe(0);
    });

    it('refuses a component the feature barrel does not export', async () => {
      const files = seed({
        'libs/web/inventory/feature/src/index.ts': '',
      });

      expect(await refused(STOCK, files)).toContain(
        '@anvil/web-inventory-feature does not export StockPage',
      );
    });

    it('refuses a path another route already holds', async () => {
      const files = seed({
        [APP_ROUTES]: appRoutes.replace(
          '];',
          "  { path: 'stock/:productId', redirectTo: '' },\n];",
        ),
      });

      expect(await refused(STOCK, files)).toContain('stock/:productId');
    });
  });

  describe('refusals', () => {
    it('refuses a context without a feature lib', async () => {
      expect(await refused({ context: 'billing' })).toContain(
        'libs/web/billing/feature/src/index.ts not found',
      );
    });

    it('refuses a component that has no file in the lib', async () => {
      expect(await refused({ component: 'OrderGhost' })).toContain(
        `${LIB}/lib/order-ghost/order-ghost.ts not found`,
      );
    });

    it('refuses a file that does not declare the class', async () => {
      const files = seed({
        [`${LIB}/lib/order-new/order-new.ts`]: page('SomethingElse'),
      });

      expect(await refused({}, files)).toContain(
        'does not declare the class OrderNew',
      );
    });

    it('refuses a path already registered for another component', async () => {
      const { files } = await mounted();

      expect(
        await refused({ component: 'OrderPage', path: 'new' }, files),
      ).toContain('new');
    });

    it('refuses a first run without a mount path', async () => {
      expect(await refused({ mount: '' })).toContain('--mount');
    });

    it('refuses a mount path that differs from where the routes are mounted', async () => {
      const { files } = await mounted();

      expect(await refused({ ...PAGE, mount: 'purchases' }, files)).toContain(
        'already mounted at orders',
      );
    });

    it('refuses a mount path another route already holds', async () => {
      const files = seed({
        [APP_ROUTES]: appRoutes.replace(
          '];',
          "  { path: 'orders', redirectTo: '' },\n];",
        ),
      });

      expect(await refused({}, files)).toContain('orders');
    });

    it('refuses names that are not the expected case', async () => {
      expect(await refused({ context: 'Ordering' })).toContain('dash-case');
      expect(await refused({ component: 'order-new' })).toContain('PascalCase');
    });
  });
});
