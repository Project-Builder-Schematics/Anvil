import { find } from '@pbuilder/sdk/typescript';
import { readRequired } from './lib.ts';

export interface NgLib {
  dir: string;
  /** Nx project name. */
  name: string;
  /** Selector prefix of the lib. */
  prefix: string;
  /** The `type:` tag, e.g. "ui". */
  type: string;
}

/** Reads the lib's project.json and checks its barrel exists; a lib without a selector prefix is not an Angular lib. */
export const readNgLib = async (path: string): Promise<NgLib> => {
  const dir = path.replace(/\/+$/, '');
  const project = JSON.parse(
    await readRequired(
      `${dir}/project.json`,
      'create the lib first: web-context',
    ),
  ) as { name?: string; prefix?: string; tags?: string[] };
  if (!project.prefix)
    throw new Error(
      `${dir} is not an Angular lib (project.json has no selector prefix)`,
    );
  await readRequired(
    `${dir}/src/index.ts`,
    'create the lib first: web-context',
  );
  return {
    dir,
    name: project.name ?? dir,
    prefix: project.prefix,
    type:
      project.tags
        ?.find((tag) => tag.startsWith('type:'))
        ?.slice('type:'.length) ?? '',
  };
};

/** Exports `./lib/<folder>/<name>` from the lib's barrel. */
export const exportFromLib = async (
  lib: NgLib,
  path: string,
): Promise<void> => {
  await find(`${lib.dir}/src/index.ts`).addExportAll(path);
};
