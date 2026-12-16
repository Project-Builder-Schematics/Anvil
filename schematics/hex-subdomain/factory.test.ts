import { describe, expect, it } from 'bun:test';
import type { ChildSchematic } from '@pbuilder/sdk/testing';
import { DOCS, billingSeed, runSchematic } from '../_shared/testing.ts';
import hexSubdomain from './factory.ts';

const CHILDREN = ['hex-slice', 'hex-driven-port', 'hex-use-case', 'hex-route'];

/** Fake children that record each invocation, in order; `failOn` makes one of them throw. */
const recorder = (failOn?: string) => {
  const calls: string[] = [];
  const children: Record<string, ChildSchematic> = Object.fromEntries(
    CHILDREN.map((name) => [
      `default:${name}`,
      {
        factory: (input: never) => {
          const call = `${name} ${JSON.stringify(input)}`;
          calls.push(call);
          if (failOn !== undefined && call.includes(failOn))
            throw new Error('the row cannot be generated');
        },
      },
    ]),
  );
  return { calls, children };
};

const twoSubdomains = billingSeed({
  'docs/billing/payouts/design/domain-model.md': `# Payouts — domain model

## Driven ports

| Port | Answers | Adapter today | Contract |
| --- | --- | --- | --- |
| \`PayoutRepository\` | \`save(p)\` | Memory | stores it |
`,
});

describe('hex-subdomain', () => {
  it('runs the slice, then one leaf per Driven ports, Use cases and Driving adapters row, in that order', async () => {
    const { calls, children } = recorder();
    const { error } = await runSchematic(
      hexSubdomain,
      'hex-subdomain',
      { context: 'billing', slice: 'invoicing' },
      billingSeed(),
      children,
    );
    expect(error).toBeUndefined();
    const common = '"context":"billing","slice":"invoicing"';
    expect(calls).toEqual([
      `hex-slice {${common}}`,
      `hex-driven-port {${common},"name":"InvoiceRepository"}`,
      `hex-driven-port {${common},"name":"Clock"}`,
      `hex-driven-port {${common},"name":"LedgerGateway"}`,
      `hex-use-case {${common},"name":"IssueInvoice"}`,
      `hex-use-case {${common},"name":"VoidInvoice"}`,
      `hex-route {${common},"method":"POST","resource":"invoices","path":"/"}`,
      `hex-route {${common},"method":"DELETE","resource":"invoices","path":"/:invoiceId"}`,
    ]);
  });

  it('generates every subdomain of the README when no slice is given', async () => {
    const { calls, children } = recorder();
    const { error } = await runSchematic(
      hexSubdomain,
      'hex-subdomain',
      { context: 'billing' },
      twoSubdomains,
      children,
    );
    expect(error).toBeUndefined();
    expect(calls.filter((c) => c.startsWith('hex-slice'))).toEqual([
      'hex-slice {"context":"billing","slice":"invoicing"}',
      'hex-slice {"context":"billing","slice":"payouts"}',
    ]);
    expect(calls.at(-1)).toBe(
      'hex-driven-port {"context":"billing","slice":"payouts","name":"PayoutRepository"}',
    );
  });

  it('stops at the first row it cannot generate and names it', async () => {
    const { calls, children } = recorder('"VoidInvoice"');
    const { error } = await runSchematic(
      hexSubdomain,
      'hex-subdomain',
      { context: 'billing', slice: 'invoicing' },
      billingSeed(),
      children,
    );
    expect(String(error)).toContain('invoicing: use case VoidInvoice: ');
    expect(String(error)).toContain('the row cannot be generated');
    expect(calls.some((c) => c.startsWith('hex-route'))).toBe(false);
  });

  it('refuses a route cell that is not METHOD /<resource>[/path]', async () => {
    const { children } = recorder();
    const model = billingSeed()[`${DOCS}/design/domain-model.md`] ?? '';
    const { error } = await runSchematic(
      hexSubdomain,
      'hex-subdomain',
      { context: 'billing', slice: 'invoicing' },
      billingSeed({
        [`${DOCS}/design/domain-model.md`]: model.replace(
          '`POST /invoices`',
          '`SEND invoices`',
        ),
      }),
      children,
    );
    expect(String(error)).toContain(
      'route "SEND invoices": expected METHOD /<resource>[/path]',
    );
  });

  it('refuses a context without docs', async () => {
    const { children } = recorder();
    const { error } = await runSchematic(
      hexSubdomain,
      'hex-subdomain',
      { context: 'shipping' },
      billingSeed(),
      children,
    );
    expect(String(error)).toContain(
      'docs/shipping/README.md not found — write the docs first: hex-context-docs --context=shipping',
    );
  });
});
