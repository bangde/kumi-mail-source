// The little of Twenty's GraphQL API the Kumi Assistant needs. Runs on the
// server only: the key never reaches the browser.

export interface TwentyPerson {
  id: string;
  name: string;
  jobTitle: string;
  url: string;
  company: { id: string; name: string; url: string } | null;
}

export interface TwentyOpportunity {
  id: string;
  name: string;
  stage: string;
  amount: { value: number; currency: string } | null;
  closeDate: string | null;
  url: string;
}

export interface TwentyNote {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  url: string;
}

export interface TwentyLookup {
  person: TwentyPerson | null;
  opportunities: TwentyOpportunity[];
  notes: TwentyNote[];
  /** Parts Twenty did not answer, so the card can say so instead of showing "none". */
  missing: ('opportunities' | 'notes')[];
}

export interface AddPersonInput {
  email: string;
  firstName: string;
  lastName: string;
  /** Empty: no company. */
  companyName: string;
}

export type TwentyErrorCode = 'sign_in' | 'unreachable' | 'failed';

export class TwentyError extends Error {
  constructor(readonly code: TwentyErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TwentyError';
  }
}

export interface TwentyOptions {
  apiUrl: string;
  apiKey: string;
  appUrl?: string;
  closedStages?: string[];
  fetch?: typeof fetch;
}

const TIMEOUT_MS = 15_000;
const CLOSED_STAGES = ['WON', 'LOST', 'CUSTOMER'];
const MAX_OPPORTUNITIES = 5;
const MAX_NOTES = 3;
const NOTE_CHARS = 280;

/** Mail providers: an address there says nothing about a company. */
const PUBLIC_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.hk', 'ymail.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'zoho.com', 'mail.com',
  'qq.com', '163.com', '126.com', 'fastmail.com', 'hey.com',
]);

/** The company domain of an address, or null for a mail provider. */
export function companyDomain(email: string): string | null {
  const domain = email.split('@').pop()?.toLowerCase() ?? '';
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) && !PUBLIC_DOMAINS.has(domain) ? domain : null;
}

interface Connection<T> { edges: { node: T }[] }
interface PersonNode {
  id: string;
  name: { firstName: string | null; lastName: string | null } | null;
  jobTitle: string | null;
  company: { id: string; name: string | null } | null;
}
interface OpportunityNode {
  id: string;
  name: string | null;
  stage: string | null;
  amount: { amountMicros: number | string | null; currencyCode: string | null } | null;
  closeDate: string | null;
}
interface NoteNode { id: string; title: string | null; createdAt: string; bodyV2: { markdown: string | null } | null }
interface CompanyNode { id: string; name: string | null; domainName: { primaryLinkUrl: string | null } | null }

const PERSON_FIELDS = 'id name { firstName lastName } jobTitle company { id name }';

function hostOf(link: string | null | undefined): string {
  if (!link) return '';
  try {
    return new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export class TwentyClient {
  private readonly api: string;
  private readonly app: string;
  private readonly closed: Set<string>;

  constructor(private readonly options: TwentyOptions) {
    this.api = base(options.apiUrl);
    this.app = options.appUrl ? base(options.appUrl) : this.api;
    this.closed = new Set(options.closedStages ?? CLOSED_STAGES);
  }

  async lookup(email: string): Promise<TwentyLookup> {
    const person = await this.findPerson(email);
    if (!person) return { person: null, opportunities: [], notes: [], missing: [] };
    const [opportunities, notes] = await Promise.allSettled([this.opportunities(person), this.notes(person.id)]);
    const missing: TwentyLookup['missing'] = [];
    if (opportunities.status === 'rejected') missing.push('opportunities');
    if (notes.status === 'rejected') missing.push('notes');
    return {
      person,
      opportunities: opportunities.status === 'fulfilled' ? opportunities.value : [],
      notes: notes.status === 'fulfilled' ? notes.value : [],
      missing,
    };
  }

  /** Adds the person, and their company when Twenty has none for the domain. Someone already there is left as they are. */
  async add(input: AddPersonInput): Promise<{ person: TwentyPerson; created: boolean }> {
    const existing = await this.findPerson(input.email);
    if (existing) return { person: existing, created: false };
    const companyId = input.companyName ? await this.companyFor(input.companyName, companyDomain(input.email)) : null;
    const data = await this.query<{ createPerson: PersonNode }>(
      `mutation AddPerson($data: PersonCreateInput!) { createPerson(data: $data) { ${PERSON_FIELDS} } }`,
      {
        data: {
          name: { firstName: input.firstName, lastName: input.lastName },
          emails: { primaryEmail: input.email.toLowerCase() },
          ...(companyId ? { companyId } : {}),
        },
      },
    );
    return { person: this.toPerson(data.createPerson), created: true };
  }

  private async findPerson(email: string): Promise<TwentyPerson | null> {
    const matches = [...new Set([email.toLowerCase(), email])].map((value) => ({ emails: { primaryEmail: { eq: value } } }));
    const data = await this.query<{ people: Connection<PersonNode> }>(
      `query FindPerson($filter: PersonFilterInput) { people(filter: $filter, first: 1) { edges { node { ${PERSON_FIELDS} } } } }`,
      { filter: { or: matches } },
    );
    const node = data.people.edges[0]?.node;
    return node ? this.toPerson(node) : null;
  }

  private async companyFor(name: string, domain: string | null): Promise<string> {
    const matches: Record<string, unknown>[] = [{ name: { eq: name } }];
    if (domain) matches.push({ domainName: { primaryLinkUrl: { ilike: `%${domain}%` } } });
    const data = await this.query<{ companies: Connection<CompanyNode> }>(
      'query FindCompany($filter: CompanyFilterInput) { companies(filter: $filter, first: 20) { edges { node { id name domainName { primaryLinkUrl } } } } }',
      { filter: { or: matches } },
    );
    const found = data.companies.edges.map((edge) => edge.node);
    const match = (domain && found.find((c) => hostOf(c.domainName?.primaryLinkUrl) === domain)) || found.find((c) => c.name === name);
    if (match) return match.id;
    const created = await this.query<{ createCompany: { id: string } }>(
      'mutation AddCompany($data: CompanyCreateInput!) { createCompany(data: $data) { id } }',
      { data: { name, ...(domain ? { domainName: { primaryLinkUrl: `https://${domain}`, primaryLinkLabel: '' } } : {}) } },
    );
    return created.createCompany.id;
  }

  private async opportunities(person: TwentyPerson): Promise<TwentyOpportunity[]> {
    const matches: Record<string, unknown>[] = [{ pointOfContactId: { eq: person.id } }];
    if (person.company) matches.push({ companyId: { eq: person.company.id } });
    const data = await this.query<{ opportunities: Connection<OpportunityNode> }>(
      `query Opportunities($filter: OpportunityFilterInput) { opportunities(filter: $filter, first: 50, orderBy: [{ updatedAt: DescNullsLast }]) {
        edges { node { id name stage amount { amountMicros currencyCode } closeDate } } } }`,
      { filter: { or: matches } },
    );
    return data.opportunities.edges
      .map((edge) => edge.node)
      .filter((o) => !this.closed.has(o.stage ?? ''))
      .slice(0, MAX_OPPORTUNITIES)
      .map((o) => ({
        id: o.id,
        name: o.name ?? '',
        stage: o.stage ?? '',
        amount: o.amount?.amountMicros != null && o.amount.currencyCode
          ? { value: Number(o.amount.amountMicros) / 1_000_000, currency: o.amount.currencyCode }
          : null,
        closeDate: o.closeDate,
        url: this.link('opportunity', o.id),
      }));
  }

  private async notes(personId: string): Promise<TwentyNote[]> {
    const ask = (field: string) => this.query<{ noteTargets: Connection<{ note: NoteNode | null }> }>(
      `query Notes($filter: NoteTargetFilterInput) { noteTargets(filter: $filter, first: ${MAX_NOTES}, orderBy: [{ createdAt: DescNullsLast }]) {
        edges { node { note { id title createdAt bodyV2 { markdown } } } } } }`,
      { filter: { [field]: { eq: personId } } },
    );
    // Older Twenty versions call the link personId.
    const data = await ask('targetPersonId').catch((error: unknown) => {
      if (error instanceof TwentyError && error.code === 'failed') return ask('personId');
      throw error;
    });
    return data.noteTargets.edges.flatMap(({ node: { note } }) => (note ? [{
      id: note.id,
      title: note.title ?? '',
      text: shorten(note.bodyV2?.markdown ?? ''),
      createdAt: note.createdAt,
      url: this.link('note', note.id),
    }] : []));
  }

  private toPerson(node: PersonNode): TwentyPerson {
    return {
      id: node.id,
      name: [node.name?.firstName, node.name?.lastName].filter(Boolean).join(' '),
      jobTitle: node.jobTitle ?? '',
      url: this.link('person', node.id),
      company: node.company ? { id: node.company.id, name: node.company.name ?? '', url: this.link('company', node.company.id) } : null,
    };
  }

  private link(object: string, id: string): string {
    return `${this.app}/object/${object}/${encodeURIComponent(id)}`;
  }

  private async query<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(`${this.api}/graphql`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
        body: JSON.stringify({ query, variables }),
        // The key must not follow a redirect to another host.
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (cause) {
      throw new TwentyError('unreachable', 'Twenty did not answer', { cause });
    }
    if (response.status === 401 || response.status === 403) throw new TwentyError('sign_in', 'Twenty refused the key');
    const body = await response.json().catch(() => null) as { data?: T | null; errors?: { message?: string; extensions?: { code?: string } }[] } | null;
    if (body?.errors?.some((e) => e.extensions?.code === 'UNAUTHENTICATED' || e.extensions?.code === 'FORBIDDEN')) {
      throw new TwentyError('sign_in', 'Twenty refused the key');
    }
    if (!response.ok || !body?.data || body.errors?.length) {
      throw new TwentyError('failed', `Twenty answered ${response.status}${body?.errors?.[0]?.message ? `: ${body.errors[0].message}` : ''}`);
    }
    return body.data;
  }
}

function base(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (cause) {
    throw new TwentyError('unreachable', 'The Twenty address is not a web address', { cause });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new TwentyError('unreachable', 'The Twenty address is not a web address');
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

function shorten(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > NOTE_CHARS ? `${flat.slice(0, NOTE_CHARS).trimEnd()}…` : flat;
}
