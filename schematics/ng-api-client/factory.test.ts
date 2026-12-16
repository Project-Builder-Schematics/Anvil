import { describe, expect, it } from 'bun:test';
import {
  after,
  flat,
  ruleBlock,
  runSchematic,
  throwIfFailed,
  without,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const LIB = 'libs/web/ordering/data-access';
const DIR = `${LIB}/src/lib/ordering-api`;
const client = `${DIR}/ordering-api.ts`;
const spec = `${DIR}/ordering-api.spec.ts`;
const errorCode = `${LIB}/src/lib/error-code.ts`;
const errorSpec = `${LIB}/src/lib/error-code.spec.ts`;
const barrel = `${LIB}/src/index.ts`;

const model = `# Ordering — domain model

## Use cases

| Use case | Command | Result | Driven ports | Feature |
| --- | --- | --- | --- | --- |
| \`CreateOrder\` | \`{}\` | \`{ orderId }\` | \`OrderRepository\` | [create-order.feature](create-order.feature) |
| \`AddOrderLine\` | \`{ orderId, productId, quantity }\` | \`{ orderId, status, lines }\` | \`OrderRepository\` | [add-order-line.feature](add-order-line.feature) |
| \`PlaceOrder\` | \`{ orderId, paymentMethodToken }\` | \`{ orderId, status }\` | \`OrderRepository\` | [place-order.feature](place-order.feature) |
| \`CancelOrder\` | \`{ orderId }\` | \`{ orderId, status }\` | \`OrderRepository\` | [cancel-order.feature](cancel-order.feature) |
| \`GetOrder\` | \`{ orderId }\` | \`{ orderId, status, lines }\` | \`OrderRepository\` | [get-order.feature](get-order.feature) |
| \`ExpireOrders\` | \`{}\` | \`{}\` | \`OrderRepository\` | [expire-orders.feature](expire-orders.feature) |

\`ExpireOrders\` has no route.

## Driving adapters

| Route | Use case | Answers | Caller |
| --- | --- | --- | --- |
| \`POST /orders\` | \`CreateOrder\` | 201 | public |
| \`POST /orders/:orderId/lines\` | \`AddOrderLine\` | 200 · 404 OR-9 · 422 OR-2 | public |
| \`POST /orders/:orderId/place\` | \`PlaceOrder\` | 200 · 404 OR-9 | public |
| \`POST /orders/:orderId/cancel\` | \`CancelOrder\` | 200 · 404 OR-9 | public |
| \`GET /orders/:orderId\` | \`GetOrder\` | 200 · 404 OR-9 | public |
`;

const readme = `# Ordering

## Subdomains

| Subdomain | Responsibility |
| --- | --- |
| [ordering](design/domain-model.md) | orders |
`;

const seed: Record<string, string> = {
  'docs/ordering/README.md': readme,
  'docs/ordering/design/domain-model.md': model,
  'docs/ordering/rules/add-order-line.feature': `Feature: Add order line

${ruleBlock('OR-2', 'Quantity is from 1 to 99, else `QUANTITY_OUT_OF_RANGE`.')}
${ruleBlock('OR-9', 'A command that names a missing order is refused with `ORDER_NOT_FOUND`.')}`,
  [barrel]: '',
};

const go = (
  over: Record<string, unknown> = {},
  workspace: Record<string, string> = seed,
) =>
  runSchematic(
    factory,
    'ng-api-client',
    { context: 'ordering', slice: 'ordering', ...over },
    workspace,
  );

const refusal = async (
  workspace: Record<string, string>,
  over: Record<string, unknown> = {},
): Promise<string> => {
  const { tree, error } = await go(over, workspace);
  expect([...tree.keys()]).toEqual([]);
  return error instanceof Error ? error.message : JSON.stringify(error);
};

const withModel = (text: string): Record<string, string> => ({
  ...seed,
  'docs/ordering/design/domain-model.md': text,
});

describe('ng-api-client', () => {
  it('writes the client with one method per routed use case and the request and response types', async () => {
    const { tree, error } = await go();

    throwIfFailed({ error });
    const source = flat(tree.get(client) ?? '');
    expect(source).toContain(
      "import { HttpClient, httpResource } from '@angular/common/http';",
    );
    expect(source).toContain(
      "import { inject, Service } from '@angular/core';",
    );
    expect(source).toContain('@Service() export class OrderingApi {');
    expect(source).toContain('private readonly http = inject(HttpClient);');
    // the docs name fields but not their types: unknown until a human narrows them
    expect(source).toContain(
      'export interface AddOrderLineRequest { productId: unknown; quantity: unknown; }',
    );
    expect(source).toContain(
      'export interface AddOrderLineResponse { orderId: unknown; status: unknown; lines: unknown; }',
    );
    expect(source).toContain(
      'export interface CreateOrderResponse { orderId: unknown; }',
    );
    expect(source).toContain(
      'addOrderLine(orderId: string, request: AddOrderLineRequest) { return this.http.post<AddOrderLineResponse>(`/api/orders/${encodeURIComponent(orderId)}/lines`, request); }',
    );
    expect(source).toContain(
      'placeOrder(orderId: string, request: PlaceOrderRequest) { return this.http.post<PlaceOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}/place`, request); }',
    );
  });

  it('posts null when the command has no field beyond the path parameters', async () => {
    const source = flat((await go()).tree.get(client) ?? '');

    expect(source).toContain(
      "createOrder() { return this.http.post<CreateOrderResponse>('/api/orders', null); }",
    );
    expect(source).toContain(
      'cancelOrder(orderId: string) { return this.http.post<CancelOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, null); }',
    );
    expect(source).not.toContain('CreateOrderRequest');
    expect(source).not.toContain('CancelOrderRequest');
  });

  it('reads a GET row as an httpResource that waits for its id', async () => {
    const source = flat((await go()).tree.get(client) ?? '');

    expect(source).toContain(
      'order(orderId: () => string | undefined) { return httpResource<GetOrderResponse>(() => { const id = orderId(); return id === undefined ? undefined : `/api/orders/${encodeURIComponent(id)}`; }); }',
    );
    expect(source).toContain(
      'export interface GetOrderResponse { orderId: unknown; status: unknown; lines: unknown; }',
    );
  });

  it('skips a use case with no route unless it is asked for', async () => {
    const source = (await go()).tree.get(client) ?? '';

    expect(source).not.toContain('ExpireOrders');
    expect(source).not.toContain('expireOrders');
  });

  it('exposes only the use cases it is given', async () => {
    const { tree, error } = await go({ use_cases: 'CreateOrder, GetOrder' });

    throwIfFailed({ error });
    const source = flat(tree.get(client) ?? '');
    expect(source).toContain('createOrder()');
    expect(source).toContain('order(orderId');
    expect(source).not.toContain('addOrderLine');
    expect(source).not.toContain('placeOrder');
  });

  it('imports only what the client uses', async () => {
    const readOnly = flat(
      (await go({ use_cases: 'GetOrder' })).tree.get(client) ?? '',
    );
    const writeOnly = flat(
      (await go({ use_cases: 'CreateOrder' })).tree.get(client) ?? '',
    );

    expect(readOnly).toContain(
      "import { httpResource } from '@angular/common/http';",
    );
    expect(readOnly).not.toContain('HttpClient');
    expect(readOnly).not.toContain('this.http');
    expect(writeOnly).toContain(
      "import { HttpClient } from '@angular/common/http';",
    );
    expect(writeOnly).not.toContain('httpResource');
  });

  it('writes a spec that asserts the method, URL, body and answer of each operation', async () => {
    const { tree } = await go();

    const source = flat(tree.get(spec) ?? '');
    expect(source).toContain("import { OrderingApi } from './ordering-api';");
    expect(source).toContain("describe('OrderingApi', () => {");
    expect(source).toContain(
      'api.createOrder().subscribe((value) => (result = value));',
    );
    expect(source).toContain("http.expectOne('/api/orders');");
    expect(source).toContain(
      "api.addOrderLine('orderId', { productId: 'productId', quantity: 'quantity' })",
    );
    expect(source).toContain("http.expectOne('/api/orders/orderId/lines');");
    expect(source).toContain("expect(request.request.method).toBe('POST');");
    expect(source).toContain('expect(request.request.body).toBeNull();');
    expect(source).toContain(
      "expect(request.request.body).toEqual({ productId: 'productId', quantity: 'quantity' });",
    );
    expect(source).toContain(
      "request.flush({ orderId: 'orderId', status: 'status', lines: 'lines' });",
    );
  });

  it('encodes the path parameter in the spec and covers the resource', async () => {
    const source = flat((await go()).tree.get(spec) ?? '');

    expect(source).toContain("api.addOrderLine('a/b c',");
    expect(source).toContain("http.expectOne('/api/orders/a%2Fb%20c/lines')");
    expect(source).toContain(
      "import { ApplicationRef, signal } from '@angular/core';",
    );
    expect(source).toContain(
      'TestBed.runInInjectionContext(() => api.order(id))',
    );
    expect(source).toContain("http.expectNone('/api/orders/orderId');");
    expect(source).toContain("id.set('orderId');");
    expect(source).toContain(
      "http.expectOne('/api/orders/orderId').flush({ orderId: 'orderId', status: 'status', lines: 'lines' });",
    );
  });

  it('leaves the signal imports out of a spec with no read', async () => {
    const source =
      (await go({ use_cases: 'CreateOrder' })).tree.get(spec) ?? '';

    expect(source).not.toContain('signal');
    expect(source).not.toContain('ApplicationRef');
    expect(source).not.toContain('a%2Fb');
  });

  it('writes error-code.ts and its spec with an error code from the rules', async () => {
    const { tree } = await go();

    expect(tree.get(errorCode)).toContain(
      'export const errorCodeOf = (error: unknown): string => {',
    );
    expect(tree.get(errorCode)).toContain("return 'NETWORK_ERROR';");
    expect(tree.get(errorCode)).toContain(
      "return error.status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN';",
    );
    const source = tree.get(errorSpec) ?? '';
    expect(source).toContain("import { errorCodeOf } from './error-code';");
    expect(source).toContain("code: 'QUANTITY_OUT_OF_RANGE'");
    expect(source).toContain(").toBe('QUANTITY_OUT_OF_RANGE');");
    expect(source).toContain("'NETWORK_ERROR'");
    expect(source).toContain("'SERVER_ERROR'");
  });

  it('keeps an existing error-code.ts and spec', async () => {
    const { tree, error } = await go(
      {},
      { ...seed, [errorCode]: '// mine\n', [errorSpec]: '// mine\n' },
    );

    throwIfFailed({ error });
    expect(tree.has(errorCode)).toBe(false);
    expect(tree.has(errorSpec)).toBe(false);
    expect(tree.has(client)).toBe(true);
  });

  it('exports the client and errorCodeOf from the lib barrel without touching what is there', async () => {
    const { tree, error } = await go(
      {},
      { ...seed, [barrel]: "export * from './lib/order-store/order-store';\n" },
    );

    throwIfFailed({ error });
    expect(tree.get(barrel)).toBe(
      "export * from './lib/order-store/order-store';\nexport * from './lib/ordering-api/ordering-api';\nexport * from './lib/error-code';\n",
    );
  });

  it('reads the routes from another API context when asked', async () => {
    const stock: Record<string, string> = {
      'docs/inventory/README.md': readme.replace('ordering', 'stock'),
      'docs/inventory/rules/get-stock-level.feature': `Feature: Get stock level\n\n${ruleBlock('IN-5', 'An unstocked product is `PRODUCT_NOT_STOCKED`.')}`,
      'docs/inventory/design/domain-model.md': `## Use cases

| Use case | Command | Result | Driven ports | Feature |
| --- | --- | --- | --- | --- |
| \`SetStockLevel\` | \`{ productId, onHand }\` | \`{ productId, onHand, reserved }\` | \`StockItems\` | [f](f.feature) |
| \`GetStockLevel\` | \`{ productId }\` | \`{ productId, onHand, reserved }\` | \`StockItems\` | [g](g.feature) |

## Driving adapters

| Route | Use case | Answers | Caller |
| --- | --- | --- | --- |
| \`PUT /stock/:productId\` | \`SetStockLevel\` | 200 | public |
| \`GET /stock/:productId\` | \`GetStockLevel\` | 200 · 404 IN-5 | public |
`,
      'libs/web/shop/data-access/src/index.ts': '',
    };
    const ok = await runSchematic(
      factory,
      'ng-api-client',
      { context: 'shop', api_context: 'inventory', slice: 'stock' },
      stock,
    );
    throwIfFailed(ok);
    const source = flat(
      ok.tree.get('libs/web/shop/data-access/src/lib/shop-api/shop-api.ts') ??
        '',
    );
    expect(source).toContain('export class ShopApi');
    expect(source).toContain(
      'setStockLevel(productId: string, request: SetStockLevelRequest) { return this.http.put<SetStockLevelResponse>(`/api/stock/${encodeURIComponent(productId)}`, request); }',
    );
    expect(source).toContain('stockLevel(productId: () => string | undefined)');
    expect(
      ok.tree.get('libs/web/shop/data-access/src/lib/error-code.spec.ts'),
    ).toContain('PRODUCT_NOT_STOCKED');
  });

  it('is idempotent: generating again over its own output succeeds and writes nothing', async () => {
    const first = await go();
    throwIfFailed(first);

    const again = await go({}, after(seed, first.tree));

    expect(again.error).toBeUndefined();
    expect([...again.tree.keys()]).toEqual([]);
  });

  it('leaves a client a human has edited alone', async () => {
    const first = await go();
    throwIfFailed(first);
    const edited = {
      ...after(seed, first.tree),
      [client]: 'export class OrderingApi {}\n',
    };

    const again = await go({}, edited);

    expect(again.error).toBeUndefined();
    expect([...again.tree.keys()]).toEqual([]);
  });

  describe('refusals', () => {
    it('refuses a missing domain model, pointing at the docs', async () => {
      const message = await refusal({ [barrel]: '' });

      expect(message).toContain('write the docs first');
    });

    it('refuses a data-access lib that does not exist, pointing at web-context', async () => {
      const message = await refusal(without(seed, barrel));

      expect(message).toContain(barrel);
      expect(message).toContain('web-context --context=ordering');
    });

    it('refuses a named use case that has no route', async () => {
      const message = await refusal(seed, { use_cases: 'ExpireOrders' });

      expect(message).toContain('ExpireOrders');
      expect(message).toContain('Driving adapters');
    });

    it('refuses a named use case the model does not have', async () => {
      const message = await refusal(seed, { use_cases: 'Nope' });

      expect(message).toContain('Nope');
      expect(message).toContain('Use cases');
    });

    it('refuses a model with no routed use case', async () => {
      const message = await refusal(
        withModel(model.replace(/\| `(POST|GET) \/orders.*\n/g, '')),
      );

      expect(message).toContain('no route');
    });

    it('refuses a route row it cannot read, naming it', async () => {
      const message = await refusal(
        withModel(model.replace('`GET /orders/:orderId`', '`GET orders`')),
      );

      expect(message).toContain('GET orders');
    });

    it('refuses a routed use case missing from the Use cases table', async () => {
      const message = await refusal(
        withModel(model.replace(/\| `GetOrder` \| `\{ orderId \}`.*\n/, '')),
      );

      expect(message).toContain('GetOrder');
      expect(message).toContain('Use cases');
    });

    it('refuses a use case routed twice', async () => {
      const message = await refusal(
        withModel(
          model.replace(
            '| `GET /orders/:orderId` | `GetOrder` | 200 · 404 OR-9 | public |',
            '| `GET /orders/:orderId` | `GetOrder` | 200 | public |\n| `GET /orders/:orderId/again` | `GetOrder` | 200 | public |',
          ),
        ),
      );

      expect(message).toContain('GetOrder');
      expect(message).toContain('twice');
    });

    it('refuses a GET that is not a read by one path parameter', async () => {
      const message = await refusal(
        withModel(model.replace('`GET /orders/:orderId`', '`GET /orders`')),
      );

      expect(message).toContain('GET /orders');
      expect(message).toContain('one path parameter');
    });

    it('refuses a DELETE that carries fields beyond its path', async () => {
      const message = await refusal(
        withModel(
          model
            .replace('`GET /orders/:orderId`', '`DELETE /orders/:orderId`')
            .replace(
              '`{ orderId }` | `{ orderId, status, lines }` | `OrderRepository` | [get-order',
              '`{ orderId, reason }` | `{}` | `OrderRepository` | [get-order',
            ),
        ),
      );

      expect(message).toContain('DELETE /orders/:orderId');
      expect(message).toContain('reason');
    });

    it('refuses a command or result that is not an object type', async () => {
      const message = await refusal(
        withModel(
          model.replace(
            '`{ orderId }` | `{ orderId, status }`',
            '`Id` | `{ orderId, status }`',
          ),
        ),
      );

      expect(message).toContain('not an object type');
    });

    it('refuses names that are not dash-case or PascalCase', async () => {
      expect(await refusal(seed, { context: 'Ordering' })).toContain(
        'dash-case',
      );
      expect(await refusal(seed, { use_cases: 'create-order' })).toContain(
        'PascalCase',
      );
    });
  });
});
