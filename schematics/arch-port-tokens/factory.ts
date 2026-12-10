import type { Result } from './schema.generated.ts';
import { glob } from '@pbuilder/sdk/commons';
import * as ts from '@pbuilder/sdk/typescript';

type Item = Result['items'][number];
const TOKEN = /^[A-Z][A-Z0-9_]*$/;
const INJECTABLE = /(^|\/)(domain\/driven-ports|application)(\/|$)/;

const finding = (path: string, line: number, message: string): Item => ({
  rule: 'port-token',
  severity: 'error',
  path,
  range: { start: { line, column: 1 } },
  message,
});

const portsWithoutToken = async (): Promise<Item[]> => {
  const items: Item[] = [];
  for (const { path } of await glob(
    'libs/api/*/src/**/domain/driven-ports/*.ts',
  )) {
    if (path.endsWith('.spec.ts')) continue;
    const tokened = await ts
      .find(path)
      .inspect((ast) =>
        ast
          .getVariableDeclarations()
          .some(
            (v) =>
              v.isExported() &&
              /^Symbol\(/.test(v.getInitializer()?.getText() ?? ''),
          ),
      );
    const name = path.split('/').pop()?.replace(/\.ts$/, '') ?? path;
    if (!tokened)
      items.push(
        finding(
          path,
          1,
          `driven port ${name} exports no Symbol token: export const <NAME> = Symbol('${name}') and inject it with @Inject`,
        ),
      );
  }
  return items;
};

const providersByClass = async (): Promise<Item[]> => {
  const items: Item[] = [];
  for (const { path } of await glob('libs/api/*/src/**/composition.ts')) {
    const found = await ts.find(path).inspect((ast) =>
      ast.getClasses().flatMap((cls) => {
        const config = cls.getDecorator('Module')?.getArguments()[0];
        const providers = config
          ?.getDescendantsOfKind(ts.astLibrary.SyntaxKind.PropertyAssignment)
          .find((p) => p.getName() === 'providers')
          ?.getInitializerIfKind(
            ts.astLibrary.SyntaxKind.ArrayLiteralExpression,
          );
        return (providers?.getElements() ?? []).flatMap((element) => {
          const line = element.getStartLineNumber();
          if (element.getKind() === ts.astLibrary.SyntaxKind.Identifier)
            return [
              {
                line,
                message: `provider ${element.getText()} is registered by class: register it as { provide: <TOKEN>, useClass: ${element.getText()} }`,
              },
            ];
          const provide = element
            .getDescendantsOfKind(ts.astLibrary.SyntaxKind.PropertyAssignment)
            .find((p) => p.getName() === 'provide')
            ?.getInitializer()
            ?.getText();
          return provide === undefined || TOKEN.test(provide)
            ? []
            : [
                {
                  line,
                  message: `provider { provide: ${provide} } is registered by class: provide a Symbol token instead`,
                },
              ];
        });
      }),
    );
    items.push(...found.map((f) => finding(path, f.line, f.message)));
  }
  return items;
};

const injectedByType = async (): Promise<Item[]> => {
  const items: Item[] = [];
  for (const { path } of await glob(
    'libs/api/*/src/**/infrastructure/**/*.ts',
  )) {
    if (path.endsWith('.spec.ts')) continue;
    const handle = ts.find(path);
    const injectable = new Set(
      (await handle.getImports())
        .filter((i) => INJECTABLE.test(i.from))
        .flatMap((i) => i.bindings.map((b) => b.local)),
    );
    if (injectable.size === 0) continue;
    const found = await handle.inspect((ast) =>
      ast.getClasses().flatMap((cls) =>
        cls.getConstructors().flatMap((ctor) =>
          ctor
            .getParameters()
            .filter(
              (p) =>
                p.getDecorators().length === 0 &&
                injectable.has(p.getTypeNode()?.getText() ?? ''),
            )
            .map((p) => ({
              line: p.getStartLineNumber(),
              message: `${cls.getName() ?? 'a class'} receives ${p.getName()}: ${p.getTypeNode()?.getText() ?? ''} by type: inject it with @Inject(<TOKEN>)`,
            })),
        ),
      ),
    );
    items.push(...found.map((f) => finding(path, f.line, f.message)));
  }
  return items;
};

export default async (): Promise<Result> => ({
  items: [
    ...(await portsWithoutToken()),
    ...(await providersByClass()),
    ...(await injectedByType()),
  ],
});
