import { handle, ok, requireUser, toId } from '@/lib/api';
import { closeChange } from '@/lib/change-service';
import { q1 } from '@/lib/db';
import { assertIdentifier } from '@/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 关闭：CN 已执行且验证通过（R3） */
export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const { id: rawId } = await ctx.params;
    const id = toId(rawId);
    const row = await q1<{ code: string }>(
      `SELECT code FROM changes WHERE tenant_id = ? AND id = ?`, [user.tenantId, id],
    );
    await assertIdentifier(user.tenantId, row?.code, '关闭单据前');
    await closeChange(user, id);
    return ok();
  });
}
