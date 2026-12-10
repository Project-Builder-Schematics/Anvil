import { describe, expect, it } from 'bun:test';
import { format } from 'prettier';
import { runSchematic, workspace } from '../_shared/testing.ts';
import factory from './factory.ts';

const go = (seed: Record<string, string>, context = 'shipping') =>
  runSchematic(factory, 'web-context', { context }, seed);

const LAYERS = ['feature', 'ui', 'data-access', 'domain'] as const;
const dir = (layer: string, context = 'shipping') =>
  `libs/web/${context}/${layer}`;

interface Doc {
  prefix?: string;
  targets?: unknown;
  extends?: string;
  files?: string[];
  include?: string[];
  exclude?: string[];
  references?: { path: string }[];
  angularCompilerOptions?: { strictTemplates?: boolean };
  compilerOptions?: { experimentalDecorators?: boolean; types?: string[] };
}

const json = (tree: Map<string, string>, path: string) =>
  JSON.parse(tree.get(path) ?? '') as Doc;

describe('web-context: the libs', () => {
  it('creates the Angular layers with their six files', async () => {
    const { tree, error } = await go(workspace);

    expect(error).toBeUndefined();
    for (const layer of ['feature', 'ui', 'data-access'])
      expect(
        [...tree.keys()].filter((path) => path.startsWith(dir(layer))).sort(),
      ).toEqual(
        [
          'eslint.config.mjs',
          'project.json',
          'src/index.ts',
          'tsconfig.json',
          'tsconfig.lib.json',
          'tsconfig.spec.json',
        ].map((file) => `${dir(layer)}/${file}`),
      );
  });

  it('creates the domain layer with a vitest config instead of the Angular test target', async () => {
    const { tree } = await go(workspace);

    expect(
      [...tree.keys()].filter((path) => path.startsWith(dir('domain'))).sort(),
    ).toEqual(
      [
        'eslint.config.mjs',
        'project.json',
        'src/index.ts',
        'tsconfig.json',
        'tsconfig.lib.json',
        'tsconfig.spec.json',
        'vitest.config.mts',
      ].map((file) => `${dir('domain')}/${file}`),
    );
  });

  it('writes only the libs, the aliases and the lint registration', async () => {
    const { tree } = await go(workspace);

    expect(
      [...tree.keys()].filter((path) => !path.startsWith('libs/')).sort(),
    ).toEqual(['eslint.config.mjs', 'tsconfig.base.json']);
  });

  it('names each project, its source root and its tags after the context and layer', async () => {
    const { tree } = await go(workspace);

    for (const layer of LAYERS)
      expect(json(tree, `${dir(layer)}/project.json`)).toMatchObject({
        name: `web-shipping-${layer}`,
        $schema: '../../../../node_modules/nx/schemas/project-schema.json',
        sourceRoot: `${dir(layer)}/src`,
        projectType: 'library',
        tags: ['scope:web', 'context:shipping', `type:${layer}`],
      });
  });

  it('gives the Angular layers the selector prefix and the unit-test target', async () => {
    const { tree } = await go(workspace, 'order-items');

    for (const layer of ['feature', 'ui', 'data-access']) {
      const project = json(tree, `${dir(layer, 'order-items')}/project.json`);
      expect(project.prefix).toBe('orderitems');
      expect(project.targets).toEqual({
        test: {
          executor: '@angular/build:unit-test',
          options: {
            tsConfig: `${dir(layer, 'order-items')}/tsconfig.spec.json`,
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
            coverageInclude: [`${dir(layer, 'order-items')}/src/**/*.ts`],
          },
        },
      });
      expect(
        tree.get(`${dir(layer, 'order-items')}/eslint.config.mjs`),
      ).toContain("prefix: 'orderitems'");
    }
  });

  it('gives the domain layer a typecheck target and no selector prefix', async () => {
    const { tree } = await go(workspace);
    const project = json(tree, `${dir('domain')}/project.json`);

    expect(project.prefix).toBeUndefined();
    expect(project.targets).toEqual({
      typecheck: {
        executor: 'nx:run-commands',
        cache: true,
        inputs: [
          'default',
          '^production',
          { externalDependencies: ['typescript'] },
        ],
        options: {
          cwd: dir('domain'),
          commands: [
            'tsc -p tsconfig.lib.json --noEmit',
            'tsc -p tsconfig.spec.json --noEmit',
          ],
          parallel: false,
        },
      },
    });
  });

  it('configures Angular strict templates only on the Angular layers', async () => {
    const { tree } = await go(workspace);

    for (const layer of ['feature', 'ui', 'data-access']) {
      const config = json(tree, `${dir(layer)}/tsconfig.json`);
      expect(config.extends).toBe('../../../../tsconfig.base.json');
      expect(config.angularCompilerOptions?.strictTemplates).toBe(true);
      expect(config.compilerOptions?.experimentalDecorators).toBe(true);
    }
    expect(json(tree, `${dir('domain')}/tsconfig.json`)).toEqual({
      extends: '../../../../tsconfig.base.json',
      files: [],
      include: [],
      references: [
        { path: './tsconfig.lib.json' },
        { path: './tsconfig.spec.json' },
      ],
    });
  });

  it('keeps specs out of the lib build and gives the domain node and vitest types', async () => {
    const { tree } = await go(workspace);
    const lib = (layer: string) =>
      json(tree, `${dir(layer)}/tsconfig.lib.json`);
    const spec = (layer: string) =>
      json(tree, `${dir(layer)}/tsconfig.spec.json`);

    expect(lib('feature').compilerOptions?.types).toEqual([]);
    expect(lib('feature').include).toEqual(['src/**/*.ts']);
    expect(lib('feature').exclude).toContain('src/**/*.spec.ts');
    expect(lib('domain').compilerOptions?.types).toEqual(['node']);
    expect(lib('domain').exclude).toContain('src/**/*.spec.ts');
    expect(spec('feature').compilerOptions?.types).toEqual(['vitest/globals']);
    expect(spec('domain').compilerOptions?.types).toEqual([
      'vitest/globals',
      'vitest/importMeta',
      'vite/client',
      'node',
      'vitest',
    ]);
  });

  it('extends the root eslint config, with the Angular rules on the Angular layers only', async () => {
    const { tree } = await go(workspace);

    for (const layer of ['feature', 'ui', 'data-access']) {
      const config = tree.get(`${dir(layer)}/eslint.config.mjs`) ?? '';
      expect(config).toContain("from '../../../../eslint.config.mjs'");
      expect(config).toContain("nx.configs['flat/angular']");
      expect(config).toContain("type: 'element'");
    }
    expect(tree.get(`${dir('domain')}/eslint.config.mjs`)).toBe(
      "import baseConfig from '../../../../eslint.config.mjs';\n\nexport default [...baseConfig];\n",
    );
  });

  it('runs the domain tests with vitest from the context folder', async () => {
    const config =
      (await go(workspace)).tree.get(`${dir('domain')}/vitest.config.mts`) ??
      '';

    expect(config).toContain("name: 'web-shipping-domain'");
    expect(config).toContain(
      "cacheDir: '../../../../node_modules/.vite/libs/web/shipping/domain'",
    );
    expect(config).toContain(
      "reportsDirectory: '../../../../coverage/libs/web/shipping/domain'",
    );
  });

  it('starts every barrel empty', async () => {
    const { tree } = await go(workspace);

    for (const layer of LAYERS)
      expect(tree.get(`${dir(layer)}/src/index.ts`)).toBe('export {};\n');
  });

  it('writes files that prettier leaves alone', async () => {
    const { tree } = await go(workspace);
    const off: string[] = [];
    for (const [path, content] of tree) {
      if (!path.startsWith('libs/')) continue;
      if (
        (await format(content, { filepath: path, singleQuote: true })) !==
        content
      )
        off.push(path);
    }

    expect(off).toEqual([]);
  });
});

describe('web-context: the workspace', () => {
  it('registers the four @anvil/web-<context>-<layer> aliases in tsconfig.base.json', async () => {
    const { tree } = await go(workspace);
    const base = json(tree, 'tsconfig.base.json') as {
      compilerOptions: { paths: Record<string, string[]> };
    };

    expect(base.compilerOptions.paths).toEqual({
      '@anvil/api-ledger': ['./libs/api/ledger/src/index.ts'],
      '@anvil/api-billing': ['./libs/api/billing/src/index.ts'],
      '@anvil/web-shipping-feature': [
        './libs/web/shipping/feature/src/index.ts',
      ],
      '@anvil/web-shipping-ui': ['./libs/web/shipping/ui/src/index.ts'],
      '@anvil/web-shipping-data-access': [
        './libs/web/shipping/data-access/src/index.ts',
      ],
      '@anvil/web-shipping-domain': ['./libs/web/shipping/domain/src/index.ts'],
    });
  });

  it('adds the context to the lint boundary list', async () => {
    const { tree } = await go(workspace);

    expect(tree.get('eslint.config.mjs')).toContain(
      "const contexts = ['ledger', 'billing', 'shipping'];",
    );
    expect(tree.get('eslint.config.mjs')).toContain(
      'const contextRelations = [];',
    );
  });

  it('leaves the lint list alone for a context an API lib already registered', async () => {
    const { tree, error } = await go(workspace, 'billing');

    expect(error).toBeUndefined();
    expect(tree.has('eslint.config.mjs')).toBe(false);
    expect(tree.has(`${dir('domain', 'billing')}/project.json`)).toBe(true);
    expect(tree.has('tsconfig.base.json')).toBe(true);
  });
});

describe('web-context: refusals', () => {
  it('refuses a context that already has web libs, writing nothing', async () => {
    const { tree, error } = await go({
      ...workspace,
      [`${dir('ui')}/project.json`]: '{}\n',
    });

    expect(String(error)).toContain(
      `${dir('ui')}/project.json already exists — shipping already has web libs`,
    );
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses the second run on the workspace the first one left', async () => {
    const first = await go(workspace);
    const seed = { ...workspace, ...Object.fromEntries(first.tree) };
    const second = await go(seed);

    expect(String(second.error)).toContain('already has web libs');
    expect([...second.tree.keys()]).toEqual([]);
  });

  it('refuses a workspace without tsconfig.base.json, writing nothing', async () => {
    const seed = Object.fromEntries(
      Object.entries(workspace).filter(
        ([path]) => path !== 'tsconfig.base.json',
      ),
    );
    const { tree, error } = await go(seed);

    expect(String(error)).toContain('tsconfig.base.json not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a workspace without eslint.config.mjs, writing nothing', async () => {
    const seed = Object.fromEntries(
      Object.entries(workspace).filter(
        ([path]) => path !== 'eslint.config.mjs',
      ),
    );
    const { tree, error } = await go(seed);

    expect(String(error)).toContain('eslint.config.mjs not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('rejects a context that is not dash-case, writing nothing', async () => {
    for (const bad of ['Shipping', 'order_items', '-x', 'a--b', '']) {
      const { tree, error } = await go(workspace, bad);

      expect(String(error)).toContain('dash-case');
      expect([...tree.keys()]).toEqual([]);
    }
  });
});
