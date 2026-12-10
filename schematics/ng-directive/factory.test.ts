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
const BARREL = "export * from './lib/order-summary/order-summary';\n";

const seed: Record<string, string> = {
  [`${UI}/project.json`]: project('ui'),
  [`${UI}/src/index.ts`]: BARREL,
  'libs/web/ordering/feature/project.json': project('feature'),
  'libs/web/ordering/feature/src/index.ts': '',
  'libs/web/shared/design-system/project.json': project('ui', 'ds'),
  'libs/web/shared/design-system/src/index.ts': '',
  'libs/web/ordering/domain/project.json': JSON.stringify({ name: 'domain' }),
  'libs/web/ordering/domain/src/index.ts': '',
};

const go = (
  over: Record<string, unknown> = {},
  workspace: Record<string, string> = seed,
) =>
  runSchematic(
    factory,
    'ng-directive',
    { lib: UI, name: 'highlight', ...over },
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

const DIR = `${UI}/src/lib/highlight`;

describe('ng-directive', () => {
  it('writes a standalone attribute directive with the lib prefix in its selector and class, its spec, and exports it from the barrel', async () => {
    const { tree, error } = await go();

    expect(error).toBeUndefined();
    expect([...tree.keys()].sort()).toEqual([
      `${UI}/src/index.ts`,
      `${DIR}/highlight.spec.ts`,
      `${DIR}/highlight.ts`,
    ]);
    expect(tree.get(`${DIR}/highlight.ts`))
      .toBe(`import { Directive } from '@angular/core';

@Directive({ selector: '[orderingHighlight]' })
export class OrderingHighlight {}
`);
    expect(tree.get(`${DIR}/highlight.spec.ts`))
      .toBe(`import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { OrderingHighlight } from './highlight';

@Component({
  imports: [OrderingHighlight],
  template: \`<div orderingHighlight></div>\`,
})
class Host {}

describe('OrderingHighlight', () => {
  it('applies to its host element', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    const host = fixture.debugElement.query(By.directive(OrderingHighlight));

    expect(host).not.toBeNull();
  });
});
`);
    expect(tree.get(`${UI}/src/index.ts`)).toBe(
      `${BARREL}export * from './lib/highlight/highlight';\n`,
    );
  });

  it('camel-cases a multi-word name and takes the prefix of the lib, as DsVariant does', async () => {
    const lib = 'libs/web/shared/design-system';
    const { tree, error } = await go({ lib, name: 'row-hover' });

    expect(error).toBeUndefined();
    expect(tree.get(`${lib}/src/lib/row-hover/row-hover.ts`)).toContain(
      "@Directive({ selector: '[dsRowHover]' })\nexport class DsRowHover {}",
    );
    expect(tree.get(`${lib}/src/index.ts`)).toBe(
      "export * from './lib/row-hover/row-hover';\n",
    );
  });

  it('puts the files in the folder when one is given', async () => {
    const { tree, error } = await go({ folder: 'experiments' });

    expect(error).toBeUndefined();
    expect([...tree.keys()]).toContain(
      `${UI}/src/lib/experiments/highlight.ts`,
    );
    expect(tree.get(`${UI}/src/index.ts`)).toContain(
      "export * from './lib/experiments/highlight';",
    );
  });

  it('refuses a lib that does not exist, is not an Angular lib or is not a ui lib', async () => {
    expect(await refusal({ lib: 'libs/web/ghost/ui' })).toContain(
      'libs/web/ghost/ui/project.json not found',
    );
    expect(await refusal({ lib: 'libs/web/ordering/domain' })).toContain(
      'not an Angular lib',
    );
    expect(await refusal({ lib: 'libs/web/ordering/feature' })).toContain(
      'feature lib: directives live in ui libs',
    );
  });

  it('refuses a lib without a barrel', async () => {
    expect(await refusal({}, without(seed, `${UI}/src/index.ts`))).toContain(
      `${UI}/src/index.ts not found`,
    );
  });

  it('refuses a directive that already exists', async () => {
    expect(
      await refusal(
        {},
        { ...seed, [`${DIR}/highlight.ts`]: 'export class X {}\n' },
      ),
    ).toContain('already exists');
  });

  it('refuses a name or folder that is not dash-case', async () => {
    expect(await refusal({ name: 'Highlight' })).toContain('dash-case');
    expect(await refusal({ name: 'row_hover' })).toContain('dash-case');
    expect(await refusal({ folder: 'Bad Folder' })).toContain('dash-case');
  });
});
