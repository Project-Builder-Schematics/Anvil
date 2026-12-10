// Plants one hand-written violation per architecture rule into a generated context, so
// `builder validate` and architecture-report show each rule failing:
//   bun schematics/violations.ts <context>
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const RULES = [
  'composition-wiring',
  'domain-purity',
  'port-token',
  'web-ui-deps',
];

export const plantViolations = (root: string, context: string): string[] => {
  const api = `libs/api/${context}/src`;
  const useCase = readdirSync(`${root}/${api}/application`)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .sort()[0]
    ?.replace(/\.ts$/, '');
  if (useCase === undefined)
    throw new Error(`${api}/application holds no use case`);
  const files: Record<string, string> = {
    [`${api}/domain/leak.ts`]:
      "import { Injectable } from '@nestjs/common';\nexport const leak = Injectable;\n",
    [`${api}/domain/driven-ports/Ledger.ts`]:
      'export interface Ledger { post(): void }\n',
    [`${api}/infrastructure/stray.ts`]: `import { make${useCase} } from '../application/${useCase}';\nexport const stray = make${useCase};\n`,
    [`libs/web/${context}/ui/src/lib/leak.ts`]: `import * as store from '@anvil/web-${context}-data-access';\nexport const leak = store;\n`,
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, content);
  }
  return Object.keys(files);
};

if (import.meta.main) {
  const context = process.argv[2];
  if (context === undefined)
    throw new Error('usage: bun schematics/violations.ts <context>');
  for (const path of plantViolations(process.cwd(), context))
    console.log(`planted ${path}`);
}
