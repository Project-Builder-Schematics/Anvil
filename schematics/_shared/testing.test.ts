import { describe, expect, it } from 'bun:test';
import { create } from '@pbuilder/sdk/commons';
import { find } from '@pbuilder/sdk/typescript';
import { runSchematic } from './testing.ts';

describe('runSchematic', () => {
  it('renders a created file from its template and options, as the engine does', async () => {
    const factory = (input: { name: string }) => {
      create('out.ts', {
        templateFile: 'files/out.ts.template',
        options: { name: input.name, items: [{ id: 1 }, { id: 2 }] },
      });
    };
    const { tree, error } = await runSchematic(
      factory,
      '_shared/fixture-schematic',
      { name: 'ids' },
    );
    expect(error).toBeUndefined();
    expect(tree.get('out.ts')).toBe('export const ids = [1,2,];\n');
  });

  it('drops the newline after a line that holds only an action, as the engine does', async () => {
    const factory = (input: { name: string }) => {
      create('lines.ts', {
        templateFile: 'files/lines.ts.template',
        options: { name: input.name, items: [{ id: 1 }, { id: 2 }] },
      });
    };
    const { tree, error } = await runSchematic(
      factory,
      '_shared/fixture-schematic',
      { name: 'ids' },
    );
    expect(error).toBeUndefined();
    expect(tree.get('lines.ts')).toBe('export const ids = [\n  1,\n  2,\n];\n');
  });

  it('formats a TypeScript file a dialect edited', async () => {
    const factory = async () => {
      await find('a.ts').addImport('B', './b');
    };
    const { tree, error } = await runSchematic(
      factory,
      '_shared/fixture-schematic',
      { name: 'x' },
      { 'a.ts': 'export const a = 1\n' },
    );
    expect(error).toBeUndefined();
    expect(tree.get('a.ts')).toBe(
      "import { B } from './b';\n\nexport const a = 1;\n",
    );
  });
});
