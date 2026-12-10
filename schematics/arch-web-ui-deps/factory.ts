import type { Result } from './schema.generated.ts';
import { glob } from '@pbuilder/sdk/commons';
import * as ts from '@pbuilder/sdk/typescript';

const FORBIDDEN =
  /(^@anvil\/web-[a-z0-9-]+-(data-access|feature)$)|(^\.{1,2}\/(.*\/)?(data-access|feature)\/)/;

export default async (): Promise<Result> => {
  const items: Result['items'] = [];
  const files = (await glob('libs/web/*/ui/src/**/*.ts'))
    .map((f) => f.path)
    .sort();
  for (const path of files) {
    for (const { from, line, column } of await ts.find(path).getImports()) {
      if (FORBIDDEN.test(from))
        items.push({
          rule: 'web-ui-deps',
          severity: 'error',
          path,
          range: { start: { line, column } },
          message: `a ui lib imports ${from}: ui components get data through inputs, never from data-access or feature`,
        });
    }
  }
  return { items };
};
