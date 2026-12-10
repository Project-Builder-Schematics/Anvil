import { describe, expect, it } from 'bun:test';
import factory from './factory.ts';
import { evaluate } from '../_shared/testing.ts';

const UI = 'libs/web/ordering/ui/src/lib/line-list';
const run = (seed: Record<string, string>) =>
  evaluate(factory, 'arch-web-ui-deps', seed);

const clean = {
  [`${UI}/line-list.ts`]:
    "import { Component, input } from '@angular/core';\nimport type { Order } from '@anvil/web-ordering-domain';\nimport { Button } from '@anvil/web-shared-design-system';\n@Component({ selector: 'ordering-line-list', template: '' })\nexport class LineList { readonly order = input.required<Order>(); b = Button }\n",
  'libs/web/ordering/feature/src/lib/order-page/order-page.ts':
    "import { OrderStore } from '@anvil/web-ordering-data-access';\nimport { LineList } from '@anvil/web-ordering-ui';\nexport const page = [OrderStore, LineList];\n",
};

describe('arch-web-ui-deps', () => {
  it('passes ui code that depends on domain and shared libs only; features may use anything', async () => {
    expect(await run(clean)).toEqual([]);
  });

  it('reports a ui import of data-access or feature, by alias or relative path', async () => {
    const findings = await run({
      ...clean,
      [`${UI}/line-list.ts`]:
        "import { OrderStore } from '@anvil/web-ordering-data-access';\nimport { orderingRoutes } from '@anvil/web-catalog-feature';\nimport { OrderApi } from '../../../../data-access/src/lib/ordering-api/ordering-api';\nimport { Order } from '@anvil/web-ordering-domain';\nexport const x = [OrderStore, orderingRoutes, OrderApi, Order];\n",
    });

    expect(
      findings.map((f) => [f.path, f.range?.start.line, f.rule, f.severity]),
    ).toEqual([
      [`${UI}/line-list.ts`, 1, 'web-ui-deps', 'error'],
      [`${UI}/line-list.ts`, 2, 'web-ui-deps', 'error'],
      [`${UI}/line-list.ts`, 3, 'web-ui-deps', 'error'],
    ]);
    expect(findings[0]?.message).toBe(
      'a ui lib imports @anvil/web-ordering-data-access: ui components get data through inputs, never from data-access or feature',
    );
  });
});
