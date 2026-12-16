import type { Input } from './schema.generated.ts';
import { create, find } from '@pbuilder/sdk/commons';
import type { JsonValue } from '@pbuilder/sdk/json';
import {
  DOMAIN_MODEL,
  RELATIONSHIPS,
  RULES,
  TSCONFIG_BASE,
  apiAlias,
  assertDashed,
  docsDir,
  readRequired,
  title,
} from '../_shared/lib.ts';
import { rulesTable } from '../_shared/rules.ts';

type Level = 'strict' | 'standard';

const LEVEL_TEXT: Record<Level, string> = {
  strict:
    "Use cases receive their driven ports (`make<UseCase>(ports)`) and are wired in the slice's `composition.ts` with `useFactory`/`inject`. " +
    '`application/` and `domain/` import no infrastructure and no framework. Rules are pure functions, tested without a database.',
  standard:
    'Use cases may import their adapters directly; driven ports are optional. ' +
    'Promote a slice to strict when it starts to handle money, access or an external system.',
};

const ASSUMED_NOTE =
  'The classification is an assumption until the person confirms it; the strict level applies meanwhile.';

const parseContextMap = (
  text: string,
  context: string,
): { provider: string; relationship: string }[] => {
  const seen = new Set<string>();
  return text
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [provider, relationship, ...rest] = entry
        .split(':')
        .map((part) => part.trim());
      if (!provider || !relationship || rest.length > 0)
        throw new Error(
          `context_map entry "${entry}" must be <context>:<relationship>`,
        );
      assertDashed(provider, 'context_map context');
      if (provider === context)
        throw new Error(`${context} cannot depend on itself`);
      if (seen.has(provider))
        throw new Error(`${provider} is listed twice in context_map`);
      seen.add(provider);
      if (!RELATIONSHIPS.includes(relationship))
        throw new Error(
          `relationship "${relationship}" must be one of ${RELATIONSHIPS.join(', ')}`,
        );
      return { provider, relationship };
    });
};

/** The engine decodes a text option that holds a JSON list or object, and prints `map[]` for `{}`. */
const readsAsJsonContainer = (text: string): boolean => {
  try {
    return typeof JSON.parse(text) === 'object';
  } catch {
    return false;
  }
};

const relationshipsText = RELATIONSHIPS.map((r) => `\`${r}\``)
  .join(', ')
  .replace(/, ([^,]*)$/, ' or $1');

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  if (readsAsJsonContainer(input.purpose))
    throw new Error(
      `purpose "${input.purpose}" reads as JSON, which the engine decodes before it prints — write a sentence`,
    );
  const assumed = input.classification_status === 'assumed';
  const level: Level =
    assumed || input.subdomain_class === 'core' || input.criticality === 'high'
      ? 'strict'
      : 'standard';
  const relations = parseContextMap(input.context_map ?? '', context);
  const subdomains = (input.subdomains ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => assertDashed(s, 'subdomain'));
  const inline = subdomains.length <= 1;
  const models = (inline ? [subdomains[0] ?? context] : subdomains).map(
    (name) => ({
      name,
      dir: inline ? docsDir(context) : `${docsDir(context)}/${name}`,
      link: inline ? DOMAIN_MODEL : `${name}/${DOMAIN_MODEL}`,
    }),
  );

  if (relations.length > 0) {
    const tsconfig = await readRequired(
      TSCONFIG_BASE,
      'the context map names registered contexts',
    );
    for (const { provider } of relations)
      if (!tsconfig.includes(`"${apiAlias(provider)}":`))
        throw new Error(
          `${provider} is not a registered context — create it first`,
        );
  }

  const docs = docsDir(context);
  const createMissing = async (
    path: string,
    templateFile: string,
    options: Record<string, JsonValue>,
  ): Promise<void> => {
    if ((await find(path).read()) === undefined)
      create(path, { templateFile, options });
  };

  const mark = (value: string): string =>
    assumed ? `${value} (assumed)` : value;
  await createMissing(`${docs}/README.md`, 'files/README.md.template', {
    title: title(context),
    purpose: input.purpose,
    subdomainClass: mark(input.subdomain_class),
    criticality: mark(input.criticality),
    volatility: mark(input.volatility),
    level,
    levelText: LEVEL_TEXT[level],
    assumedNote: assumed ? `\n${ASSUMED_NOTE}\n` : '',
    relationships: relationshipsText,
    relations,
    subdomains: models.map(({ name, link }) => ({ name, link })),
    language: inline
      ? 'See [glossary.md](glossary.md). Every name in `domain/` and every export of the context barrel is a term defined there.'
      : 'See [glossary.md](glossary.md) for the terms two or more subdomains share and the table of contents; each subdomain owns the rest of its vocabulary in its own `glossary.md`. Every name in `domain/` and every export of the context barrel is a term defined in exactly one of them.',
  });
  await createMissing(
    `${docs}/glossary.md`,
    inline ? 'files/glossary.md.template' : 'files/glossary-nested.md.template',
    {
      title: title(context),
      links: inline ? [] : subdomains.map((name) => ({ name })),
    },
  );
  for (const { name, dir } of models) {
    await createMissing(
      `${dir}/${DOMAIN_MODEL}`,
      'files/domain-model.md.template',
      {
        title: title(name),
        intro: inline
          ? `The single subdomain of [${title(context)}](../README.md). Terms are in the [glossary](../glossary.md)`
          : `Subdomain of [${title(context)}](../../README.md). Terms are in the [glossary](../glossary.md), or the [context root's](../../glossary.md) for a term shared with another subdomain`,
      },
    );
    await createMissing(
      `${dir}/${RULES}/README.md`,
      'files/rules-README.md.template',
      { title: title(name), table: rulesTable([]) },
    );
    await createMissing(`${dir}/design/flows.md`, 'files/flows.md.template', {
      title: title(name),
      subdomain: name,
    });
    if (!inline)
      await createMissing(
        `${dir}/glossary.md`,
        'files/subdomain-glossary.md.template',
        {
          title: title(context),
          subdomain: name,
        },
      );
  }
};
