import { describe, expect, it } from 'bun:test';
import {
  after,
  flat,
  runSchematic,
  throwIfFailed,
  without,
} from '../_shared/testing.ts';
import factory from './factory.ts';

const project = (type: string, withTest: boolean): string =>
  `${JSON.stringify(
    {
      name: `web-catalog-${type}`,
      sourceRoot: `libs/web/catalog/${type}/src`,
      prefix: 'catalog',
      projectType: 'library',
      tags: ['scope:web', 'context:catalog', `type:${type}`],
      ...(withTest
        ? { targets: { test: { executor: '@angular/build:unit-test' } } }
        : {}),
    },
    null,
    2,
  )}\n`;

const DATA = 'libs/web/catalog/data-access';
const UI = 'libs/web/catalog/ui';
const DOMAIN = 'libs/web/catalog/domain';

const seed = (over: Record<string, string> = {}): Record<string, string> => ({
  [`${DATA}/project.json`]: project('data-access', true),
  [`${DATA}/src/index.ts`]: `export * from './lib/catalog-api/catalog-api';\n`,
  [`${UI}/project.json`]: project('ui', false),
  [`${UI}/src/index.ts`]: '',
  [`${DOMAIN}/project.json`]: project('domain', false),
  [`${DOMAIN}/src/index.ts`]: '',
  'libs/api/billing/project.json': '{\n  "name": "api-billing"\n}\n',
  ...over,
});

const go = (
  workspace: Record<string, string> = seed(),
  over: Record<string, unknown> = {},
) =>
  runSchematic(
    factory,
    'ng-service',
    { lib: DATA, name: 'cart-store', fields: 'count:number', ...over },
    workspace,
  );

const refusal = async (
  workspace: Record<string, string>,
  over: Record<string, unknown> = {},
): Promise<string> => {
  const { tree, error } = await go(workspace, over);
  expect([...tree.keys()]).toEqual([]);
  return error instanceof Error ? error.message : JSON.stringify(error);
};

describe('ng-service', () => {
  it('writes a root-provided service whose state is private signals exposed as readonly', async () => {
    const { tree, error } = await go(seed(), {
      fields: 'count:number, label:string,ready:boolean,ids:string[]',
    });

    expect(error).toBeUndefined();
    expect(tree.get(`${DATA}/src/lib/cart-store/cart-store.ts`)).toBe(
      `import { Service, signal } from '@angular/core';

@Service()
export class CartStore {
  private readonly _count = signal<number>(0);
  readonly count = this._count.asReadonly();
  private readonly _label = signal<string>('');
  readonly label = this._label.asReadonly();
  private readonly _ready = signal<boolean>(false);
  readonly ready = this._ready.asReadonly();
  private readonly _ids = signal<string[]>([]);
  readonly ids = this._ids.asReadonly();
}
`,
    );
  });

  it('writes a spec that injects the service and checks the initial state of each field', async () => {
    const { tree } = await go(seed(), { fields: 'count:number,ids:string[]' });

    expect(tree.get(`${DATA}/src/lib/cart-store/cart-store.spec.ts`)).toBe(
      `import { TestBed } from '@angular/core/testing';
import { CartStore } from './cart-store';

describe('CartStore', () => {
  it('starts with its initial state', () => {
    const service = TestBed.inject(CartStore);

    expect(service.count()).toBe(0);
    expect(service.ids()).toEqual([]);
  });
});
`,
    );
  });

  it('writes a service with no state and a spec that injects it', async () => {
    const { tree, error } = await go(seed(), { fields: '' });

    expect(error).toBeUndefined();
    expect(
      flat(tree.get(`${DATA}/src/lib/cart-store/cart-store.ts`) ?? ''),
    ).toBe(
      `import { Service } from '@angular/core'; @Service() export class CartStore { } `,
    );
    expect(tree.get(`${DATA}/src/lib/cart-store/cart-store.spec.ts`)).toContain(
      'expect(service).toBeInstanceOf(CartStore);',
    );
  });

  it('exports the service from the lib barrel and keeps what it already exports', async () => {
    const { tree } = await go();

    expect(tree.get(`${DATA}/src/index.ts`)).toBe(
      `export * from './lib/catalog-api/catalog-api';\nexport * from './lib/cart-store/cart-store';\n`,
    );
  });

  it('puts the files in the folder when one is given', async () => {
    const { tree, error } = await go(seed(), {
      name: 'experiment-service',
      folder: 'experiments',
    });

    expect(error).toBeUndefined();
    expect([...tree.keys()].sort()).toEqual([
      `${DATA}/src/index.ts`,
      `${DATA}/src/lib/experiments/experiment-service.spec.ts`,
      `${DATA}/src/lib/experiments/experiment-service.ts`,
    ]);
    expect(tree.get(`${DATA}/src/index.ts`)).toContain(
      `export * from './lib/experiments/experiment-service';`,
    );
    expect(
      tree.get(`${DATA}/src/lib/experiments/experiment-service.ts`),
    ).toContain('export class ExperimentService');
  });

  it('accepts a ui lib and gives a lib without a test target its test target', async () => {
    const { tree, error } = await go(seed(), { lib: UI });
    throwIfFailed({ error });

    expect(tree.has(`${UI}/src/lib/cart-store/cart-store.ts`)).toBe(true);
    const parsed = JSON.parse(tree.get(`${UI}/project.json`) ?? '') as {
      name: string;
      targets: { test: Record<string, unknown> };
    };
    expect(parsed.name).toBe('web-catalog-ui');
    expect(parsed.targets.test).toEqual({
      executor: '@angular/build:unit-test',
      options: {
        tsConfig: `${UI}/tsconfig.spec.json`,
        buildTarget: 'web:build:development',
        watch: false,
        coverage: true,
        coverageExclude: ['**/*.spec.ts', '**/index.ts'],
        coverageThresholds: {
          lines: 70,
          branches: 70,
          functions: 70,
          statements: 70,
        },
        coverageInclude: [`${UI}/src/**/*.ts`],
      },
    });
  });

  it('leaves project.json alone when the lib already has a test target', async () => {
    const { tree } = await go();

    expect(tree.has(`${DATA}/project.json`)).toBe(false);
  });

  it('tolerates a trailing slash on the lib', async () => {
    const { tree, error } = await go(seed(), { lib: `${DATA}/` });

    expect(error).toBeUndefined();
    expect(tree.has(`${DATA}/src/lib/cart-store/cart-store.ts`)).toBe(true);
  });

  it('adds a second service next to the first without touching its export', async () => {
    const first = await go();
    throwIfFailed(first);
    const second = await go(after(seed(), first.tree), { name: 'other-store' });

    expect(second.error).toBeUndefined();
    expect(second.tree.get(`${DATA}/src/index.ts`)).toBe(
      `export * from './lib/catalog-api/catalog-api';\nexport * from './lib/cart-store/cart-store';\nexport * from './lib/other-store/other-store';\n`,
    );
  });

  describe('refuses', () => {
    it('an unknown lib', async () => {
      expect(await refusal(seed(), { lib: 'libs/web/nope/data-access' })).toBe(
        'libs/web/nope/data-access/project.json not found — name an existing Angular lib, e.g. libs/web/catalog/data-access',
      );
    });

    it('a lib that is not Angular', async () => {
      expect(await refusal(seed(), { lib: 'libs/api/billing' })).toBe(
        'libs/api/billing is not an Angular lib (project.json has no selector prefix)',
      );
    });

    it('a domain lib', async () => {
      expect(await refusal(seed(), { lib: DOMAIN })).toBe(
        `${DOMAIN} is a domain lib: it has no Angular, so it gets no service`,
      );
    });

    it('a lib without a barrel', async () => {
      const workspace = without(seed(), `${DATA}/src/index.ts`);

      expect(await refusal(workspace)).toBe(
        `${DATA}/src/index.ts not found — the service is exported from the lib barrel`,
      );
    });

    it('a service that already exists', async () => {
      const workspace = seed({
        [`${DATA}/src/lib/cart-store/cart-store.ts`]: 'export {};\n',
      });

      expect(await refusal(workspace)).toBe(
        `${DATA}/src/lib/cart-store/cart-store.ts already exists — a service is never regenerated over`,
      );
    });

    it.each(['CartStore', 'cart_store', 'cart-', '1cart', ''])(
      'the name "%s", which is not dash-case',
      async (name) => {
        expect(await refusal(seed(), { name })).toBe(
          `name "${name}" must be dash-case (e.g. order-items)`,
        );
      },
    );

    it('a folder that is not dash-case', async () => {
      expect(await refusal(seed(), { folder: 'My Folder' })).toBe(
        'folder "My Folder" must be dash-case (e.g. order-items)',
      );
    });

    it.each([
      ['count', 'field "count" must be name:type, e.g. count:number'],
      ['Count:number', 'field "Count" must be camelCase'],
      [
        'count:date',
        'field count has type "date": use string, number or boolean, optionally followed by []',
      ],
      [
        'count:number:1',
        'field "count:number:1" must be name:type, e.g. count:number',
      ],
      ['count:number,count:string', 'field count is listed twice'],
    ])('the field spec "%s"', async (fields, message) => {
      expect(await refusal(seed(), { fields })).toBe(message);
    });
  });
});
