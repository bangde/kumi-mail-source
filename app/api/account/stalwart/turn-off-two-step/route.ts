import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { changeWithTypedCode } from '@/app/api/account/stalwart/typed-code';
import { jsonError } from '@/lib/api/responses';
import { noStore } from '@/lib/api/no-store';

/**
 * POST /api/account/stalwart/turn-off-two-step
 *
 * Turns two-step sign-in off for the account of the cookie slot, with the
 * password and code the user just typed (see changeWithTypedCode).
 */
export const POST = noStore(async function POST(request: NextRequest) {
  return changeWithTypedCode(request, 'Turning two-step sign-in off', () => ({
    run: async ({ accountId, password, code, send }) => {
      const { status, answers } = await send([['x:AccountPassword/set', {
        accountId,
        update: { singleton: { currentSecret: password, otpAuth: { otpUrl: null, otpCode: code } } },
      }, '0']]);
      const [method, result] = answers[0] ?? [];
      const updated = method === 'x:AccountPassword/set' && (result?.updated as Record<string, unknown> | null | undefined);
      if (!updated || !('singleton' in updated)) {
        // The status only: an answer can repeat what was sent.
        logger.warn('Two-step sign-in was not turned off', { status });
        return jsonError('not_changed', 502);
      }
      return NextResponse.json({ ok: true });
    },
  }), { codeRequired: true });
});
