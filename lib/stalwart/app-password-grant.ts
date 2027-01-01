/**
 * The permissions Stalwart names when it refuses a credential, from its
 * "You are not authorized to grant permissions: a, b, c and 3 more". Null for
 * any other refusal.
 */
function refusedGrantPermissions(description: string | undefined): string[] | null {
  const match = /^You are not authorized to grant permissions: (.+)$/.exec(description ?? '');
  if (!match) return null;
  return match[1].replace(/ and \d+ more$/, '').split(', ').map((name) => name.trim()).filter(Boolean);
}

/** The mail server made no credential, in its own words. */
export class CredentialRefusedError extends Error {}

export interface CredentialSetResult {
  created?: Record<string, { id?: string; secret?: string }> | null;
  notCreated?: Record<string, { type?: string; description?: string }> | null;
}

/**
 * Creates an app password or API key that may do what the sign-in asking for it
 * may. Without `permissions` the credential gets all of the account's; a sign-in
 * that holds less may not grant that, so this leaves out what the server names
 * as refused and asks again (Stalwart's `Disable`). Stalwart names up to five
 * per answer, `maxRounds` is where to give up. Throws with the server's words.
 */
export async function createCredentialWithin(
  send: (create: Record<string, unknown>) => Promise<CredentialSetResult>,
  body: Record<string, unknown>,
  { maxRounds, fallbackError }: { maxRounds: number; fallbackError: string },
): Promise<{ id: string; secret: string }> {
  const leftOut: Record<string, true> = {};
  for (let round = 0; ; round++) {
    const result = await send({
      new: round > 0 ? { ...body, permissions: { '@type': 'Disable', permissions: { ...leftOut } } } : body,
    });
    const notCreated = result.notCreated?.new;
    if (!notCreated) {
      const created = result.created?.new;
      if (!created?.id || !created.secret) throw new CredentialRefusedError('Server did not return created credential');
      return { id: created.id, secret: created.secret };
    }
    const refused = notCreated.type === 'forbidden' && round < maxRounds
      ? refusedGrantPermissions(notCreated.description)?.filter((name) => !leftOut[name])
      : null;
    if (!refused?.length) throw new CredentialRefusedError(notCreated.description || notCreated.type || fallbackError);
    for (const name of refused) leftOut[name] = true;
  }
}
