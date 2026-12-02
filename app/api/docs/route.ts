import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listDocs, createDoc, setDocStatus } from '@/lib/v5';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().min(1, '请填文件名称'),
  doc_kind: z.string().trim().min(1),
  rev: z.string().trim().default('V1.0'),
  ci_pn: z.string().trim().optional(),
  retention: z.string().trim().optional(),
  note: z.string().trim().optional(),
});
const statusSchema = z.object({
  id: z.coerce.number().int().positive(),
  approval_status: z.enum(['PENDING', 'APPROVED', 'OBSOLETE']).optional(),
  issue_status: z.enum(['DRAFT', 'ISSUED', 'RECALLED']).optional(),
});

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    return ok({ rows: await listDocs(user.tenantId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createDoc(user, {
      title: d.title, docKind: d.doc_kind, rev: d.rev,
      ciPn: d.ci_pn, retention: d.retention, note: d.note,
    });
    return ok({ row }, 201);
  });
}

export async function PATCH(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = statusSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    await setDocStatus(user, parsed.data.id, {
      approvalStatus: parsed.data.approval_status, issueStatus: parsed.data.issue_status,
    });
    return ok();
  });
}
