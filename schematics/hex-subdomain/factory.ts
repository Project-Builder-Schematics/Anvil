import type { Input } from './schema.generated.ts';
import { invoke } from '@pbuilder/sdk/commons';
import {
  DOMAIN_MODEL,
  assertDashed,
  docsDir,
  parseRoute,
  readRequired,
  resolveSlice,
  subdomainNames,
  table,
} from '../_shared/lib.ts';

/** Runs one leaf schematic, naming the row in any error it raises. */
const step = async (
  label: string,
  schematic: string,
  inputs: Record<string, string>,
): Promise<void> => {
  try {
    await invoke(`default:${schematic}`, inputs);
  } catch (error) {
    throw new Error(`${label}: ${(error as Error).message}`);
  }
};

const generate = async (context: string, slice: string): Promise<void> => {
  const { docs } = await resolveSlice(context, slice);
  const model = await readRequired(
    `${docs}/${DOMAIN_MODEL}`,
    'the subdomain is generated from its domain model',
  );
  const common = { context, slice };
  await step(`${slice}: slice`, 'hex-slice', common);
  for (const [name = ''] of table(model, 'Driven ports'))
    await step(`${slice}: driven port ${name}`, 'hex-driven-port', {
      ...common,
      name,
    });
  for (const [name = ''] of table(model, 'Use cases'))
    await step(`${slice}: use case ${name}`, 'hex-use-case', {
      ...common,
      name,
    });
  for (const [route = ''] of table(model, 'Driving adapters')) {
    const parsed = parseRoute(route);
    if (!parsed)
      throw new Error(
        `route "${route}": expected METHOD /<resource>[/path] in the Driving adapters table`,
      );
    // The runner rewrites an absolute-looking path in an error message, so the label has none.
    await step(
      `${slice}: route ${parsed.method} ${parsed.resource}${parsed.path === '/' ? '' : parsed.path}`,
      'hex-route',
      { ...common, ...parsed },
    );
  }
};

export default async (input: Input) => {
  const context = assertDashed(input.context, 'context');
  const readme = await readRequired(
    `${docsDir(context)}/README.md`,
    `write the docs first: hex-context-docs --context=${context}`,
  );
  const slices = input.slice
    ? [assertDashed(input.slice, 'slice')]
    : subdomainNames(readme);
  if (slices.length === 0)
    throw new Error(
      `${docsDir(context)}/README.md lists no subdomains under "## Subdomains"`,
    );
  for (const slice of slices) await generate(context, slice);
};
