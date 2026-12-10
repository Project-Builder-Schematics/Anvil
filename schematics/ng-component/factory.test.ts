import { describe, expect, it } from 'bun:test';
import { runSchematic, without } from '../_shared/testing.ts';
import factory from './factory.ts';

const project = (type: string, prefix = 'ordering'): string =>
  JSON.stringify({
    name: `web-ordering-${type}`,
    prefix,
    tags: ['scope:web', 'context:ordering', `type:${type}`],
  });

const UI = 'libs/web/ordering/ui';
const FEATURE = 'libs/web/ordering/feature';
const BARREL = "export * from './lib/order-summary/order-summary';\n";

const seed: Record<string, string> = {
  [`${UI}/project.json`]: project('ui'),
  [`${UI}/src/index.ts`]: BARREL,
  [`${FEATURE}/project.json`]: project('feature'),
  [`${FEATURE}/src/index.ts`]: BARREL,
  'libs/web/ordering/data-access/project.json': project('data-access'),
  'libs/web/ordering/data-access/src/index.ts': '',
  'libs/web/ordering/domain/project.json': JSON.stringify({ name: 'domain' }),
  'libs/web/ordering/domain/src/index.ts': '',
};

const go = (
  over: Record<string, unknown> = {},
  workspace: Record<string, string> = seed,
) =>
  runSchematic(
    factory,
    'ng-component',
    { lib: UI, name: 'order-card', ...over },
    workspace,
  );

const refusal = async (
  over: Record<string, unknown>,
  workspace: Record<string, string> = seed,
): Promise<string> => {
  const { tree, error } = await go(over, workspace);
  expect([...tree.keys()]).toEqual([]);
  return error instanceof Error ? error.message : JSON.stringify(error);
};

const DIR = `${UI}/src/lib/order-card`;

describe('ng-component', () => {
  it('writes a standalone component with no class suffix, its template, style and spec, and exports it from the barrel', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect([...tree.keys()].sort()).toEqual(
      [
        `${UI}/src/index.ts`,
        `${DIR}/order-card.css`,
        `${DIR}/order-card.html`,
        `${DIR}/order-card.spec.ts`,
        `${DIR}/order-card.ts`,
      ].sort(),
    );
    expect(tree.get(`${DIR}/order-card.ts`))
      .toBe(`import { Component } from '@angular/core';

@Component({
  selector: 'ordering-order-card',
  templateUrl: './order-card.html',
  styleUrl: './order-card.css',
})
export class OrderCard {}
`);
    expect(tree.get(`${DIR}/order-card.html`)).toBe('<ng-content />\n');
    expect(tree.get(`${DIR}/order-card.css`)).toBe(
      ':host {\n  display: block;\n}\n',
    );
    expect(tree.get(`${DIR}/order-card.spec.ts`))
      .toBe(`import { TestBed } from '@angular/core/testing';
import { OrderCard } from './order-card';

describe('OrderCard', () => {
  it('renders', async () => {
    const fixture = TestBed.createComponent(OrderCard);
    await fixture.whenStable();

    expect(fixture.nativeElement as HTMLElement).toBeInstanceOf(HTMLElement);
  });
});
`);
    expect(tree.get(`${UI}/src/index.ts`)).toBe(
      `${BARREL}export * from './lib/order-card/order-card';\n`,
    );
  });

  it('writes readonly signal inputs, optional inputs with their default, outputs and the type import', async () => {
    const { tree, error } = await go({
      inputs:
        "label:string, lines:OrderLine[], disabled:boolean=false, size:number=2, hint:string='none'",
      outputs: 'dismissed, lineAdded:AddLine',
      type_import: '@anvil/web-ordering-domain',
    });

    expect(error).toBeUndefined();
    expect(tree.get(`${DIR}/order-card.ts`))
      .toBe(`import { Component, input, output } from '@angular/core';
import type { AddLine, OrderLine } from '@anvil/web-ordering-domain';

@Component({
  selector: 'ordering-order-card',
  templateUrl: './order-card.html',
  styleUrl: './order-card.css',
})
export class OrderCard {
  readonly label = input.required<string>();
  readonly lines = input.required<OrderLine[]>();
  readonly disabled = input(false);
  readonly size = input(2);
  readonly hint = input('none');
  readonly dismissed = output();
  readonly lineAdded = output<AddLine>();
}
`);
    expect(tree.get(`${DIR}/order-card.spec.ts`)).toContain(
      `    const fixture = TestBed.createComponent(OrderCard);
    fixture.componentRef.setInput('label', 'sample');
    fixture.componentRef.setInput('lines', []);
    await fixture.whenStable();
`,
    );
  });

  it('writes a container in a feature lib, with the lib prefix, and refuses inputs there', async () => {
    const { tree, error } = await go({ lib: `${FEATURE}/` });

    expect(error).toBeUndefined();
    expect(tree.get(`${FEATURE}/src/lib/order-card/order-card.ts`)).toContain(
      "selector: 'ordering-order-card'",
    );
    expect(tree.get(`${FEATURE}/src/index.ts`)).toContain(
      "export * from './lib/order-card/order-card';",
    );
    expect(await refusal({ lib: FEATURE, inputs: 'a:string' })).toContain(
      'a container takes no inputs or outputs',
    );
    expect(await refusal({ lib: FEATURE, outputs: 'done' })).toContain(
      'a container takes no inputs or outputs',
    );
  });

  it('puts the files in the folder when one is given', async () => {
    const { tree, error } = await go({ folder: 'cards' });

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toContain(`${UI}/src/lib/cards/order-card.ts`);
    expect(tree.get(`${UI}/src/index.ts`)).toContain(
      "export * from './lib/cards/order-card';",
    );
  });

  it('refuses a lib that does not exist, is not an Angular lib or is not ui or feature', async () => {
    expect(await refusal({ lib: 'libs/web/ghost/ui' })).toContain(
      'libs/web/ghost/ui/project.json not found',
    );
    expect(await refusal({ lib: 'libs/web/ordering/domain' })).toContain(
      'not an Angular lib',
    );
    expect(await refusal({ lib: 'libs/web/ordering/data-access' })).toContain(
      'data-access lib, not an Angular lib that holds components (ui or feature)',
    );
  });

  it('refuses a lib without a barrel', async () => {
    expect(await refusal({}, without(seed, `${UI}/src/index.ts`))).toContain(
      `${UI}/src/index.ts not found`,
    );
  });

  it('refuses a component that already exists, without touching it', async () => {
    const existing = {
      ...seed,
      [`${DIR}/order-card.ts`]: 'export class OrderCard {}\n',
    };

    expect(await refusal({}, existing)).toContain('already exists');
  });

  it('refuses a name that is not dash-case, and a folder that is not', async () => {
    expect(await refusal({ name: 'OrderCard' })).toContain('dash-case');
    expect(await refusal({ name: 'order_card' })).toContain('dash-case');
    expect(await refusal({ folder: 'My Folder' })).toContain('dash-case');
  });

  it.each([
    ['label', 'input "label" has no type'],
    ['Label:string', 'must be camelCase'],
    ['a:string:b', 'more than one colon'],
    ['a:Map<string>', 'use string, number, boolean or a PascalCase type'],
    ['a:string,a:number', 'a is listed twice'],
    ['a:string=1', 'default 1 is not a string'],
    ["a:number='x'", "default 'x' is not a number"],
    ['a:boolean=yes', 'default yes is not a boolean'],
    ['a:Order=x', 'a default is only for string, number and boolean'],
    ['a:string[]=[]', 'a default is only for string, number and boolean'],
    ["a:string='x,y'", "default 'x is not a string"],
  ])('refuses the input spec "%s"', async (spec, message) => {
    expect(await refusal({ inputs: spec, type_import: 'x' })).toContain(
      message,
    );
  });

  it('refuses a bad output, an input that is also an output and a PascalCase type without a valid type_import', async () => {
    expect(await refusal({ outputs: 'Done' })).toContain('must be camelCase');
    expect(await refusal({ outputs: 'a:lower' })).toContain(
      'use string, number, boolean or a PascalCase type',
    );
    expect(await refusal({ inputs: 'a:string', outputs: 'a' })).toContain(
      'a is both an input and an output',
    );
    expect(await refusal({ inputs: 'a:Order' })).toContain(
      'Order must be imported from a module: pass type_import',
    );
    expect(
      await refusal({ outputs: 'a:Order', type_import: "x'; boom" }),
    ).toContain('must be a package or a relative path');
    expect(
      await refusal({ outputs: 'a:OrderCard', type_import: 'x' }),
    ).toContain('is the component class');
    expect(
      await refusal({ outputs: 'a:Component', type_import: 'x' }),
    ).toContain('imported from @angular/core');
  });
});
