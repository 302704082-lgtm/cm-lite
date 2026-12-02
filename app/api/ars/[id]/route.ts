import { z } from 'zod';
import { handle, ok, requireUser, toId, ApiError } from '@/lib/api';
import { updateAr } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  change_id: z.coerce.number().int().nullable().optional(),
  need_verify: z.enum(['YES', 'NO']).optional(),
  exempt_reason: z.string().nullable().optional(),
  plan_no: z.string().nullable().optional(),
  report_no: z.string().nullable().optional(),
  conclusion: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    await updateAr(user, toId(id), {
      changeId: d.change_id === undefined ? undefined : d.change_id,
      needVerify: d.need_verify, exemptReason: d.exempt_reason ?? undefined,
      planNo: d.plan_no ?? undefined, reportNo: d.report_no ?? undefined,
      conclusion: d.conclusion ?? undefined,
    });
    return ok({ ok: true });
  });
}
