import type { Input } from './schema.generated.ts';
import { find, scaffold } from '@pbuilder/sdk/commons';
import { assertDashed, pascal } from '../_shared/lib.ts';
import { exportFromLib, readNgLib } from '../_shared/ng.ts';

export default async (input: Input) => {
  const name = assertDashed(input.name, 'name');
  const folder = input.folder ? assertDashed(input.folder, 'folder') : name;
  const lib = await readNgLib(input.lib);
  if (lib.type !== 'ui')
    throw new Error(
      `${lib.name} is a ${lib.type || 'untyped'} lib: directives live in ui libs`,
    );
  const dir = `${lib.dir}/src/lib/${folder}`;
  if ((await find(`${dir}/${name}.ts`).read()) !== undefined)
    throw new Error(`${dir}/${name}.ts already exists`);

  scaffold({
    from: 'files/directive',
    to: dir,
    options: {
      name,
      selector: `${lib.prefix}${pascal(name)}`,
      cls: `${pascal(lib.prefix)}${pascal(name)}`,
    },
  });
  await exportFromLib(lib, `./lib/${folder}/${name}`);
};
