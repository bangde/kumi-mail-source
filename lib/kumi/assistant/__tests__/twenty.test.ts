import { describe, expect, it, vi } from 'vitest';
import { TwentyClient, companyDomain } from '../twenty';

type Answer = Record<string, unknown> | { status: number; body: unknown };
/** A Twenty that answers each named operation; a missing one is a GraphQL error. */
function twenty(answers: Record<string, Answer | ((variables: Record<string, unknown>) => Answer)>) {
  const calls: { name: string; variables: Record<string, unknown> }[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: Record<string, unknown> };
    const name = /(?:query|mutation) (\w+)/.exec(query)![1];
    calls.push({ name, variables });
    const answer = typeof answers[name] === 'function' ? (answers[name] as (v: typeof variables) => Answer)(variables) : answers[name];
    if (!answer) return Response.json({ errors: [{ message: 'unknown field' }] });
    if ('status' in answer) return Response.json(answer.body, { status: answer.status as number });
    return Response.json({ data: answer });
  });
  const client = new TwentyClient({ apiUrl: 'https://crm.test/', apiKey: 'k', fetch: fetcher as unknown as typeof fetch });
  return { client, calls, fetcher };
}
const edges = (...nodes: unknown[]) => ({ edges: nodes.map((node) => ({ node })) });
const ann = { id: 'p1', name: { firstName: 'Ann', lastName: 'Lee' }, jobTitle: 'CEO', company: { id: 'c1', name: 'Acme' } };

describe('TwentyClient.lookup', () => {
  it('shows the person, open opportunities and notes, with links', async () => {
    const { client, calls, fetcher } = twenty({
      FindPerson: { people: edges(ann) },
      Opportunities: { opportunities: edges(
        { id: 'o1', name: 'Site', stage: 'PROPOSAL', amount: { amountMicros: 5_000_000_000, currencyCode: 'HKD' }, closeDate: null },
        { id: 'o2', name: 'Old', stage: 'WON', amount: null, closeDate: null },
      ) },
      Notes: { noteTargets: edges({ note: { id: 'n1', title: 'Call', createdAt: '2026-12-01T00:00:00Z', bodyV2: { markdown: 'Likes\n\ntea' } } }, { note: null }) },
    });
    const found = await client.lookup('Ann@Acme.com');
    expect(found.person).toMatchObject({ name: 'Ann Lee', url: 'https://crm.test/object/person/p1', company: { name: 'Acme' } });
    expect(found.opportunities).toEqual([{ id: 'o1', name: 'Site', stage: 'PROPOSAL', amount: { value: 5000, currency: 'HKD' }, closeDate: null, url: 'https://crm.test/object/opportunity/o1' }]);
    expect(found.notes).toMatchObject([{ title: 'Call', text: 'Likes tea' }]);
    expect(calls[0].variables).toEqual({ filter: { or: [{ emails: { primaryEmail: { eq: 'ann@acme.com' } } }, { emails: { primaryEmail: { eq: 'Ann@Acme.com' } } }] } });
    expect(fetcher).toHaveBeenCalledWith('https://crm.test/graphql', expect.objectContaining({ redirect: 'error' }));
  });

  it('says which part is missing instead of showing it as empty, and tries the older note link', async () => {
    const { client, calls } = twenty({ FindPerson: { people: edges(ann) }, Opportunities: { opportunities: edges() } });
    expect(await client.lookup('ann@acme.com')).toMatchObject({ notes: [], missing: ['notes'] });
    expect(calls.filter((c) => c.name === 'Notes').map((c) => Object.keys(c.variables.filter as object)[0])).toEqual(['targetPersonId', 'personId']);
  });

  it('stops after an unknown sender', async () => {
    const { client, calls } = twenty({ FindPerson: { people: edges() } });
    expect(await client.lookup('new@acme.com')).toEqual({ person: null, opportunities: [], notes: [], missing: [] });
    expect(calls).toHaveLength(1);
  });

  it('tells a refused key from a server that does not answer', async () => {
    await expect(twenty({ FindPerson: { status: 401, body: {} } }).client.lookup('a@b.co')).rejects.toMatchObject({ code: 'sign_in' });
    // A live Twenty answers a bad key with HTTP 200 and this error.
    const badKey = { status: 200, body: { errors: [{ message: 'Token invalid.', extensions: { subCode: 'UNAUTHENTICATED', code: 'UNAUTHENTICATED' } }] } };
    await expect(twenty({ FindPerson: badKey }).client.lookup('a@b.co')).rejects.toMatchObject({ code: 'sign_in' });
    const down = new TwentyClient({ apiUrl: 'https://crm.test', apiKey: 'k', fetch: () => Promise.reject(new TypeError('down')) });
    await expect(down.lookup('a@b.co')).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('TwentyClient.add', () => {
  const input = { email: 'New@Acme.com', firstName: 'New', lastName: 'Person', companyName: 'Acme' };
  it('uses the company Twenty has for the domain', async () => {
    const { client, calls } = twenty({
      FindPerson: { people: edges() },
      FindCompany: { companies: edges({ id: 'x', name: 'Not Acme', domainName: { primaryLinkUrl: 'https://notacme.com' } }, { id: 'c1', name: 'Acme Ltd', domainName: { primaryLinkUrl: 'https://www.acme.com/about' } }) },
      AddPerson: { createPerson: ann },
    });
    expect((await client.add(input)).created).toBe(true);
    expect(calls.map((c) => c.name)).toEqual(['FindPerson', 'FindCompany', 'AddPerson']);
    expect(calls[2].variables).toEqual({ data: { name: { firstName: 'New', lastName: 'Person' }, emails: { primaryEmail: 'new@acme.com' }, companyId: 'c1' } });
  });
  it('creates a missing company, and none when the name is empty', async () => {
    const answers = { FindPerson: { people: edges() }, FindCompany: { companies: edges() }, AddCompany: { createCompany: { id: 'c9' } }, AddPerson: { createPerson: ann } };
    const full = twenty(answers);
    await full.client.add(input);
    expect(full.calls.map((c) => c.name)).toEqual(['FindPerson', 'FindCompany', 'AddCompany', 'AddPerson']);
    const alone = twenty(answers);
    await alone.client.add({ ...input, companyName: '' });
    expect(alone.calls.map((c) => c.name)).toEqual(['FindPerson', 'AddPerson']);
  });
  it('writes nothing for someone already in Twenty', async () => {
    const { client, calls } = twenty({ FindPerson: { people: edges(ann) } });
    expect((await client.add(input)).created).toBe(false);
    expect(calls).toHaveLength(1);
  });
});

it('companyDomain leaves out mail providers', () => {
  expect(companyDomain('a@Acme.com')).toBe('acme.com');
  expect(companyDomain('a@gmail.com')).toBeNull();
  expect(companyDomain('a@%')).toBeNull();
});
