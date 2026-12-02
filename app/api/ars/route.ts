import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listArs, createAr } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  change_id: z.coerce.number().int().nullable().optional(),
  need_verify: z.enum(['YES', 'NO']),
  exempt_reason: z.string().nullable().optional(),
  plan_no: z.string().nullable().optional(),
  report_no: z.string().nullable().optional(),
  conclusion: z.string().nullable().optional(),
});

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    return ok({ rows: await listArs(user.tenantId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createAr(user, {
      changeId: d.change_id ?? null,
      needVerify: d.need_verify,
      exemptReason: d.exempt_reason ?? undefined,
      planNo: d.plan_no ?? undefined,
      reportNo: d.report_no ?? undefined,
      conclusion: d.conclusion ?? undefined,
    });
    return ok({ row }, 201);
  });
}
