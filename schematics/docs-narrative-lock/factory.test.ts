import { describe, expect, it } from 'bun:test';
import { buildLock } from '../_shared/docs-narrative.ts';
import { runSchematic } from '../_shared/testing.ts';
import factory from './factory.ts';

const feature = {
  path: 'docs/billing/rules/pay.feature',
  text: 'Feature: pay\n  @decided\n  Rule: BI-1 Title\n    Source: decided\n    Sentence.\n',
};
const chapter = { path: 'docs/narrative/01-pay.md', text: 'Pay (BI-1).\n' };

describe('docs-narrative-lock', () => {
  it('writes docs/narrative.lock.json from the chapters and rules', async () => {
    const { tree, error } = await runSchematic(
      factory,
      'docs-narrative-lock',
      {},
      { [feature.path]: feature.text, [chapter.path]: chapter.text },
    );

    expect(error).toBeUndefined();
    expect(tree.get('docs/narrative.lock.json')).toBe(
      `${JSON.stringify(buildLock([chapter], [feature]), null, 2)}\n`,
    );
  });
});
