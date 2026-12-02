import { z } from 'zod';
import { handle, ok, requireUser, toId, ApiError } from '@/lib/api';
import { actOnPr } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['LINK', 'CLOSE', 'CLOSE_DIRECT']),
  target_type: z.string().optional(),
  target_id: z.coerce.number().int().optional(),
  disposition: z.string().optional(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    await actOnPr(user, toId(id), d.action, {
      targetType: d.target_type, targetId: d.target_id, disposition: d.disposition,
    });
    return ok({ ok: true });
  });
}
