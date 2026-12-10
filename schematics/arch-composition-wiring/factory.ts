import type { Result } from './schema.generated.ts';
import { glob } from '@pbuilder/sdk/commons';
import * as ts from '@pbuilder/sdk/typescript';

// Steps and specs build use cases with fakes on purpose; production code gets them by token.
const TEST_CODE = /(\.spec\.ts$|\/steps\/)/;

export default async (): Promise<Result> => {
  const items: Result['items'] = [];
  const files = (await glob('libs/api/*/src/**/*.ts'))
    .map((f) => f.path)
    .filter(
      (path) => !path.endsWith('/composition.ts') && !TEST_CODE.test(path),
    )
    .sort();
  for (const path of files) {
    for (const { from, line, column, bindings } of await ts
      .find(path)
      .getImports()) {
      for (const { name } of bindings) {
        const message =
          from === '@nestjs/common' && name === 'Module'
            ? 'Module is imported outside composition.ts: a context declares its Nest module only in composition.ts'
            : /(^|\/)application\//.test(from) && /^make[A-Z]/.test(name)
              ? `${name} is imported outside composition.ts: use cases are wired only in composition.ts and injected by token`
              : undefined;
        if (message)
          items.push({
            rule: 'composition-wiring',
            severity: 'error',
            path,
            range: { start: { line, column } },
            message,
          });
      }
    }
  }
  return { items };
};
