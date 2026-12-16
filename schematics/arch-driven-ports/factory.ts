import type { Result } from './schema.generated.ts';
import { find, glob } from '@pbuilder/sdk/commons';
import * as nestjs from '@pbuilder/sdk/nestjs';
import {
  DOMAIN_MODEL,
  apiLibDir,
  constant,
  dashed,
  docsDir,
  subdomainNames,
  table,
} from '../_shared/lib.ts';

const HEADING = 'Driven ports';

/** docs/<context>/<slice>/design/domain-model.md is nested; docs/<context>/design/domain-model.md holds the README's one subdomain. */
const sliceOf = async (path: string) => {
  const [, context, nested] =
    /^docs\/([^/]+)\/(?:([^/]+)\/)?design\/domain-model\.md$/.exec(path) ?? [];
  if (context === undefined) return undefined;
  if (nested !== undefined)
    return {
      context,
      slice: nested,
      code: `${apiLibDir(context)}/src/${nested}`,
    };
  const readme = await find(`${docsDir(context)}/README.md`).read();
  const slice = readme === undefined ? undefined : subdomainNames(readme)[0];
  return slice === undefined
    ? undefined
    : { context, slice, code: `${apiLibDir(context)}/src` };
};

const rowLine = (model: string, name: string): number => {
  const lines = model.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${HEADING}`);
  const row = new RegExp(`^\\|\\s*\`?${name}\`?\\s*\\|`);
  const at = lines.findIndex((l, i) => i > start && row.test(l));
  return at + 1;
};

export default async (): Promise<Result> => {
  const items: Result['items'] = [];
  const models = await glob(`docs/**/${DOMAIN_MODEL}`);
  for (const { path } of models.sort((a, b) => a.path.localeCompare(b.path))) {
    const slice = await sliceOf(path);
    if (slice === undefined) continue;
    const compositionPath = `${slice.code}/composition.ts`;
    if ((await find(compositionPath).read()) === undefined) continue;

    const model = (await find(path).read()) ?? '';
    const provided = new Set(
      (await nestjs.find(compositionPath).getModules())
        .flatMap((m) => m.providers)
        .flatMap((p) => p.properties?.filter((q) => q.name === 'provide') ?? [])
        .map((q) => q.text),
    );

    for (const [name = ''] of table(model, HEADING)) {
      const portPath = `${slice.code}/domain/driven-ports/${name}.ts`;
      const token = constant(dashed(name));
      const gaps = [
        (await find(portPath).read()) === undefined &&
          `${portPath} does not exist`,
        !provided.has(token) &&
          `${token} is not provided in ${compositionPath}`,
      ].filter((g): g is string => g !== false);
      if (gaps.length === 0) continue;
      items.push({
        rule: 'driven-port-matches-docs',
        severity: 'error',
        path,
        range: { start: { line: rowLine(model, name), column: 1 } },
        message: `${name} is in the ${HEADING} table, but ${gaps.join(' and ')}`,
        fix: {
          schematic: 'default:hex-driven-port',
          inputs: { context: slice.context, slice: slice.slice, name },
        },
      });
    }
  }
  return { items };
};
