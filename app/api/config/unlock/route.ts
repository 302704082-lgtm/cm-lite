import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { verifyPasscode } from '@/lib/platform';
import { openConfigSession, closeConfigSession } from '@/lib/config-session';
import { audit } from '@/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? 'unlock');
    if (action === 'lock') {
      await closeConfigSession();
      return ok({ unlocked: false });
    }
    const passcode = String(body?.passcode ?? '').trim();
    if (!passcode) throw new ApiError(400, '请输入访问口令');
    if (!(await verifyPasscode(user.tenantId, passcode))) {
      await audit(user.tenantId, user.name, 'DOMAIN', 'UNLOCK_FAILED', null, null);
      throw new ApiError(403, '访问口令不正确');
    }
    await openConfigSession(user.tenantId, user.name);
    await audit(user.tenantId, user.name, 'DOMAIN', 'UNLOCK', null, null);
    return ok({ unlocked: true });
  });
}
