import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Every new file is rendered from a template in the folder of the schematic that writes it; a
// schematic that composes others runs them with `invoke`, so each reads its own folder. These
// tests keep the templates dumb and keep every file a factory names there.

const root = resolve(import.meta.dir, '..');
const read = (path: string): string => readFileSync(path, 'utf8');

// A template only prints a field, ranges over a list or writes a literal: no if, pipe or
// arithmetic, so every decision stays in the factory where its tests can see it.
const DUMB_ACTION =
  /^(?:\.(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)?|range \.[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|end|"[^"\\]*")$/;
const actions = (template: string): string[] =>
  [...template.matchAll(/\{=-? ?([\s\S]*?) ?-?=\}/g)].map((m) =>
    (m[1] ?? '').trim(),
  );

const schematics = readdirSync(root).filter(
  (name) => !name.startsWith('_') && existsSync(join(root, name, 'factory.ts')),
);

/** Files below a directory, following symlinked folders as the engine does. */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

const named = (schematic: string): string[] =>
  [
    ...read(join(root, schematic, 'factory.ts')).matchAll(/'(files\/[^']+)'/g),
  ].map((match) => match[1] ?? '');

// A template that is created inline: `template: …`, a `template` shorthand or a quoted key.
const INLINE_TEMPLATE = /(?<![.\w])template(?!\w)/;

/** Schematics whose factory writes from a template; each one must have at least one. */
const templating = schematics.filter((name) =>
  /templateFile|scaffold\(/.test(read(join(root, name, 'factory.ts'))),
);

const sources = [
  ...schematics.map((name) => join(root, name, 'factory.ts')),
  ...readdirSync(join(root, '_shared'))
    .filter(
      (name) => /\.ts$/.test(name) && !/\.test\.ts$|^testing\.ts$/.test(name),
    )
    .map((name) => join(root, '_shared', name)),
];

describe('templates', () => {
  it('use only interpolation, range and literals', () => {
    const templates = schematics.flatMap((name) => {
      const dir = join(root, name, 'files');
      return existsSync(dir) ? filesUnder(dir) : [];
    });

    expect(templates.length).toBeGreaterThanOrEqual(templating.length);
    for (const path of templates) {
      expect(path).toEndWith('.template');
      for (const action of actions(read(path)))
        expect([path, action, DUMB_ACTION.test(action)]).toEqual([
          path,
          action,
          true,
        ]);
    }
  });

  it('are the only way a factory writes a new file: no inline template and no escape helper', () => {
    for (const path of sources) {
      const source = read(path);
      expect([path, INLINE_TEMPLATE.test(source)]).toEqual([path, false]);
      expect([path, source.includes('createFile')]).toEqual([path, false]);
    }
  });

  it.each(schematics)('are all there in the folder of %s', (schematic) => {
    const paths = named(schematic);
    // The pattern reads quoted paths: a factory that names its templates another way would pass vacuously.
    expect(paths.length > 0).toBe(
      /templateFile|scaffold\(/.test(read(join(root, schematic, 'factory.ts'))),
    );
    for (const path of paths)
      expect(existsSync(join(root, schematic, path))).toBe(true);
  });

  it('are never symlinks: a composing schematic invokes the one that owns them', () => {
    for (const schematic of schematics) {
      const dir = join(root, schematic, 'files');
      if (!existsSync(dir)) continue;
      const links = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isSymbolicLink())
        .map((entry) => entry.name);
      expect([schematic, links]).toEqual([schematic, []]);
    }
  });

  it('are named by a pattern that finds them, and an inline template by one that sees its forms', () => {
    expect(templating.flatMap(named).length).toBeGreaterThanOrEqual(
      templating.length,
    );
    for (const inline of [
      'create(p, { template: x })',
      'create(p, { template })',
      "create(p, { 'template': x })",
      'create(p, { ["template"]: x })',
    ])
      expect(INLINE_TEMPLATE.test(inline)).toBe(true);
    expect(
      INLINE_TEMPLATE.test("{ templateFile: 'files/a.ts.template' }"),
    ).toBe(false);
  });
});
