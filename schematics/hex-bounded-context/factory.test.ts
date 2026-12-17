import { describe, expect, it } from 'bun:test';
import { format } from 'prettier';
import {
  after,
  runSchematic,
  throwIfFailed,
  without,
  workspace,
} from '../_shared/testing.ts';
import hexContextDocs from '../hex-context-docs/factory.ts';
import factory from './factory.ts';

const docsInput = {
  context: 'tenancy',
  purpose: 'The tenant root: account, settings and membership.',
  subdomain_class: 'supporting',
  criticality: 'high',
  volatility: 'low',
};

/** The workspace with the docs hex-context-docs writes for `tenancy`. */
const withDocs = async (
  over: Record<string, unknown> = {},
  seed: Record<string, string> = workspace,
): Promise<Record<string, string>> => {
  const { tree, error } = await runSchematic(
    hexContextDocs,
    'hex-context-docs',
    { ...docsInput, ...over },
    seed,
  );
  throwIfFailed({ error });
  return after(seed, tree);
};

const go = (seed: Record<string, string>, context = 'tenancy') =>
  runSchematic(factory, 'hex-bounded-context', { context }, seed);

const LIB = 'libs/api/tenancy';
const libFiles = (tree: Map<string, string>): string[] =>
  [...tree.keys()].filter((path) => path.startsWith('libs/')).sort();

describe('hex-bounded-context: the lib', () => {
  it('creates the whole Nx lib with the ring folders of an inline context', async () => {
    const { tree, error } = await go(await withDocs());

    expect(error).toBeUndefined();
    expect(libFiles(tree)).toEqual(
      [
        'COD100.md',
        'eslint.config.mjs',
        'project.json',
        'src/application/.gitkeep',
        'src/composition.ts',
        'src/domain/driven-ports/.gitkeep',
        'src/index.ts',
        'src/infrastructure/.gitkeep',
        'src/steps/index.ts',
        'tsconfig.json',
        'tsconfig.lib.json',
        'tsconfig.spec.json',
        'vitest.config.mts',
        'vitest.rules.config.mts',
      ].map((path) => `${LIB}/${path}`),
    );
  });

  it('keeps no ring folders at the root of a context with several subdomains', async () => {
    const { tree } = await go(
      await withDocs({ subdomains: 'invoicing,payouts' }),
    );

    expect(libFiles(tree).some((path) => path.endsWith('.gitkeep'))).toBe(
      false,
    );
    expect(libFiles(tree)).toHaveLength(11);
  });

  it('writes only the lib, the alias and the lint registration', async () => {
    const { tree } = await go(await withDocs());

    expect(
      [...tree.keys()].filter((path) => !path.startsWith('libs/')).sort(),
    ).toEqual(['eslint.config.mjs', 'tsconfig.base.json']);
  });

  it('names the project, its tags and its source root after the context', async () => {
    const { tree } = await go(await withDocs());

    expect(JSON.parse(tree.get(`${LIB}/project.json`) ?? '')).toEqual({
      name: 'api-tenancy',
      $schema: '../../../node_modules/nx/schemas/project-schema.json',
      sourceRoot: 'libs/api/tenancy/src',
      projectType: 'library',
      tags: ['scope:api', 'context:tenancy', 'type:domain'],
      targets: {
        test: {
          outputs: ['{workspaceRoot}/reports/coverage/api-tenancy/specs.blob'],
        },
        rules: {
          executor: 'nx:run-commands',
          cache: false,
          options: {
            cwd: '{projectRoot}',
            command:
              'rm -f ../../../reports/rules/api-tenancy.json; vitest run -c vitest.rules.config.mts; test -s ../../../reports/rules/api-tenancy.json',
          },
        },
        coverage: {
          executor: 'nx:run-commands',
          dependsOn: ['test', 'rules'],
          cache: false,
          options: {
            cwd: '{projectRoot}',
            command:
              'vitest --mergeReports ../../../reports/coverage/api-tenancy --reporter=default --coverage.thresholds.lines=90 --coverage.thresholds.branches=90 --coverage.thresholds.functions=90 --coverage.thresholds.statements=90',
          },
        },
      },
    });
  });

  it('writes the README purpose to COD100.md', async () => {
    const { tree } = await go(await withDocs());

    expect(tree.get(`${LIB}/COD100.md`)).toBe(
      'The tenant root: account, settings and membership.\n',
    );
  });

  it('exposes the context as a Nest module through the barrel', async () => {
    const { tree } = await go(await withDocs());

    expect(tree.get(`${LIB}/src/composition.ts`)).toBe(
      "import { Module } from '@nestjs/common';\n\n@Module({})\nexport class TenancyModule {}\n",
    );
    expect(tree.get(`${LIB}/src/index.ts`)).toBe(
      "export { TenancyModule } from './composition';\n",
    );
  });

  it('measures the specs on the inner rings and leaves the docs features to the rules config', async () => {
    const config =
      (await go(await withDocs())).tree.get(`${LIB}/vitest.config.mts`) ?? '';

    expect(config).not.toContain('quickpickle');
    expect(config).not.toContain('.feature');
    expect(config).not.toContain('thresholds');
    expect(config).toContain("reporters: ['default', 'blob']");
    expect(config).toContain(
      "outputFile: { blob: '../../../reports/coverage/api-tenancy/specs.blob' }",
    );
    expect(config).toContain("name: 'api-tenancy'");
    expect(config).toContain(
      "cacheDir: '../../../node_modules/.vite/libs/api/tenancy'",
    );
    expect(config).toContain(
      "reportsDirectory: '../../../coverage/libs/api/tenancy'",
    );
    expect(config).toContain(
      "include: ['src/**/{domain,application}/**/*.ts']",
    );
  });

  it('runs the docs features through quickpickle and writes their results as JSON', async () => {
    const config =
      (await go(await withDocs())).tree.get(`${LIB}/vitest.rules.config.mts`) ??
      '';

    expect(config).toContain('quickpickle()');
    expect(config).toContain("include: ['../../../docs/tenancy/**/*.feature']");
    expect(config).toContain("setupFiles: ['./src/steps/index.ts']");
    expect(config).toContain("reporters: ['json', 'blob']");
    expect(config).toContain("json: '../../../reports/rules/api-tenancy.json'");
    expect(config).toContain(
      "blob: '../../../reports/coverage/api-tenancy/rules.blob'",
    );
    // The specs run beside it and write their coverage under the other directory; sharing one loses files.
    expect(config).toContain(
      "reportsDirectory: '../../../coverage/libs/api/tenancy-rules'",
    );
    expect(config).toContain(
      "include: ['src/**/{domain,application}/**/*.ts']",
    );
    expect(config).not.toContain('thresholds');
  });

  it('loads the world and the step files from src/steps/index.ts', async () => {
    const steps = (await go(await withDocs())).tree.get(
      `${LIB}/src/steps/index.ts`,
    );

    expect(steps).toContain(
      "['./world.ts', './*.steps.ts', '../*/steps/*.steps.ts']",
    );
  });

  it('keeps step files out of the lib project and in the spec project', async () => {
    const { tree } = await go(await withDocs());
    const lib = JSON.parse(tree.get(`${LIB}/tsconfig.lib.json`) ?? '') as {
      exclude: string[];
    };
    const spec = JSON.parse(tree.get(`${LIB}/tsconfig.spec.json`) ?? '') as {
      include: string[];
    };

    expect(lib.exclude).toContain('src/**/steps/*.ts');
    expect(spec.include).toContain('src/**/steps/*.ts');
    expect(tree.get(`${LIB}/eslint.config.mjs`)).toContain(
      "from '../../../eslint.config.mjs'",
    );
  });

  it('writes files that prettier leaves alone', async () => {
    const { tree } = await go(await withDocs());
    const off: string[] = [];
    for (const path of libFiles(tree)) {
      if (/\.(md|gitkeep)$/.test(path)) continue;
      const content = tree.get(path) ?? '';
      if (
        (await format(content, { filepath: path, singleQuote: true })) !==
        content
      )
        off.push(path);
    }

    expect(off).toEqual([]);
  });
});

describe('hex-bounded-context: the workspace', () => {
  it('registers the @anvil/api-<context> alias in tsconfig.base.json', async () => {
    const { tree } = await go(await withDocs());
    const base = JSON.parse(tree.get('tsconfig.base.json') ?? '') as {
      compilerOptions: { paths: Record<string, string[]> };
    };

    expect(base.compilerOptions.paths['@anvil/api-tenancy']).toEqual([
      './libs/api/tenancy/src/index.ts',
    ]);
    expect(Object.keys(base.compilerOptions.paths)).toEqual([
      '@anvil/api-ledger',
      '@anvil/api-billing',
      '@anvil/api-tenancy',
    ]);
  });

  it('adds the context to the lint boundary list', async () => {
    const { tree } = await go(await withDocs());

    expect(tree.get('eslint.config.mjs')).toContain(
      "const contexts = ['ledger', 'billing', 'tenancy'];",
    );
    expect(tree.get('eslint.config.mjs')).toContain(
      'const contextRelations = [];',
    );
  });

  it('declares a lint edge for each provider of the README Context map', async () => {
    const { tree, error } = await go(
      await withDocs({ context_map: 'ledger:acl, billing:conformist' }),
    );

    expect(error).toBeUndefined();
    expect(tree.get('eslint.config.mjs')).toContain(
      "const contextRelations = [\n  ['tenancy', 'ledger'],\n  ['tenancy', 'billing'],\n];",
    );
  });

  it('follows a hand-written README Context map', async () => {
    const seed = await withDocs();
    const readme = (seed['docs/tenancy/README.md'] ?? '').replace(
      '| --- | --- |\n\n## Architecture',
      '| --- | --- |\n| ledger | acl |\n\n## Architecture',
    );
    const { tree } = await go({ ...seed, 'docs/tenancy/README.md': readme });

    expect(tree.get('eslint.config.mjs')).toContain("['tenancy', 'ledger']");
  });

  it('leaves an alias and a lint entry that are already registered alone', async () => {
    const seed = await withDocs();
    const { tree, error } = await go({
      ...seed,
      'tsconfig.base.json': (seed['tsconfig.base.json'] ?? '').replace(
        '"@anvil/api-billing"',
        '"@anvil/api-tenancy": ["./libs/api/tenancy/src/index.ts"],\n      "@anvil/api-billing"',
      ),
      'eslint.config.mjs': (seed['eslint.config.mjs'] ?? '').replace(
        "'billing',",
        "'billing',\n  'tenancy',",
      ),
    });

    expect(error).toBeUndefined();
    expect(tree.has('tsconfig.base.json')).toBe(false);
    expect(tree.has('eslint.config.mjs')).toBe(false);
    expect(tree.has(`${LIB}/project.json`)).toBe(true);
  });
});

describe('hex-bounded-context: refusals', () => {
  it('refuses a context without docs, writing nothing', async () => {
    const { tree, error } = await go(workspace);

    expect(String(error)).toContain('docs/tenancy/README.md not found');
    expect(String(error)).toContain('run hex-context-docs first');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses to overwrite an existing lib, writing nothing', async () => {
    const seed = await withDocs();
    const { tree, error } = await go({
      ...seed,
      [`${LIB}/project.json`]: '{}\n',
    });

    expect(String(error)).toContain(
      `create failed at ${LIB}/project.json: path-collision`,
    );
    expect(tree.has('tsconfig.base.json')).toBe(false);
    expect(tree.has('eslint.config.mjs')).toBe(false);
  });

  it('refuses a workspace without tsconfig.base.json, writing nothing', async () => {
    const withoutBase = without(await withDocs(), 'tsconfig.base.json');
    const { tree, error } = await go(withoutBase);

    expect(String(error)).toContain('tsconfig.base.json not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a workspace without eslint.config.mjs, writing nothing', async () => {
    const { tree, error } = await go(
      without(await withDocs(), 'eslint.config.mjs'),
    );

    expect(String(error)).toContain('eslint.config.mjs not found');
    expect([...tree.keys()]).toEqual([]);
  });

  it('refuses a README provider that is not a registered context, writing nothing', async () => {
    const seed = await withDocs({ context_map: 'ledger:acl' });
    const readme = (seed['docs/tenancy/README.md'] ?? '').replace(
      '| ledger |',
      '| shipping |',
    );
    const { tree, error } = await go({
      ...seed,
      'docs/tenancy/README.md': readme,
    });

    expect(String(error)).toContain('shipping is not a registered context');
    expect([...tree.keys()]).toEqual([]);
  });

  it('rejects a context that is not dash-case', async () => {
    expect(String((await go(workspace, 'Tenancy')).error)).toContain(
      'dash-case',
    );
  });
});
