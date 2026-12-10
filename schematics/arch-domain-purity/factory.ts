import type { Result } from './schema.generated.ts';
import { glob } from '@pbuilder/sdk/commons';
import * as ts from '@pbuilder/sdk/typescript';

const FRAMEWORKS = /^(@nestjs\/|typeorm(\/|$)|pg(\/|$)|knex(\/|$))/;
const ADAPTER = /(^|\/)infrastructure(\/|$)/;
const RING = /\/src\/(?:.+\/)?(domain|application)\//;

export default async (): Promise<Result> => {
  const files = await glob('libs/api/*/src/**/{domain,application}/**/*.ts');
  const items: Result['items'] = [];
  for (const file of files.sort((a, b) => a.path.localeCompare(b.path))) {
    const ring = RING.exec(file.path)?.[1];
    if (ring === undefined) continue;
    for (const { from, line, column } of await ts
      .find(file.path)
      .getImports()) {
      if (!FRAMEWORKS.test(from) && !ADAPTER.test(from)) continue;
      items.push({
        rule: 'domain-purity',
        severity: 'error',
        path: file.path,
        range: { start: { line, column } },
        message: `${ring}/ imports ${from}: the domain and application rings never depend on a framework or an adapter`,
      });
    }
  }
  return { items };
};
