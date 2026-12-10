import { Glob } from 'bun';

/** The schema of every API lib, `libs/api/<lib>/sql/NNNN-<name>.sql`, in lib then version order. */
export const schemaFiles = (root: string): string[] =>
  [...new Glob('libs/api/*/sql/*.sql').scanSync({ cwd: root })].sort();
