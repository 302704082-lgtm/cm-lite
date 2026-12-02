import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listAudits, createAudit, updateAudit } from '@/lib/v5';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  audit_type: z.enum(['FCA', 'PCA', 'COMPLIANCE']),
  title: z.string().trim().min(1, '请填审核事项'),
  baseline_id: z.coerce.number().int().default(0),
  items: z.array(z.string()).default([]),
  auditor: z.string().trim().optional(),
});
const checkSchema = z.object({
  key: z.string(), label: z.string(), result: z.string(), note: z.string(),
});
const updateSchema = z.object({
  id: z.coerce.number().int().positive(),
  conclusion: z.string().optional(),
  status: z.enum(['DRAFT', 'OPEN', 'CLOSED']).optional(),
  checklist: z.array(checkSchema).optional(),
  auditor: z.string().optional(),
  audit_date: z.string().optional(),
});

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    return ok({ rows: await listAudits(user.tenantId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createAudit(user, {
      auditType: d.audit_type, title: d.title, baselineId: d.baseline_id,
      items: d.items, auditor: d.auditor,
    });
    return ok({ row }, 201);
  });
}

export async function PATCH(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = updateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    await updateAudit(user, d.id, {
      conclusion: d.conclusion, status: d.status, checklist: d.checklist,
      auditor: d.auditor, auditDate: d.audit_date,
    });
    return ok();
  });
}
