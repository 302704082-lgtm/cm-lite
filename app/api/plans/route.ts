import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listPlans, createPlan, setPlanStatus } from '@/lib/v5';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().min(1, '请填文件名称'),
  doc_kind: z.enum(['PLAN', 'PROCEDURE', 'SPEC']),
  rev: z.string().trim().default('V1.0'),
  scope: z.string().trim().optional(),
  note: z.string().trim().optional(),
  approved_by: z.string().trim().optional(),
});
const statusSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(['DRAFT', 'APPROVED', 'EFFECTIVE', 'OBSOLETE']),
});

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    return ok({ rows: await listPlans(user.tenantId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createPlan(user, {
      title: d.title, docKind: d.doc_kind, rev: d.rev,
      scope: d.scope, note: d.note, approvedBy: d.approved_by,
    });
    return ok({ row }, 201);
  });
}

export async function PATCH(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = statusSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    await setPlanStatus(user, parsed.data.id, parsed.data.status);
    return ok();
  });
}
