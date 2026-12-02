import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listMinutes, createMinute, listMinuteNodes } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  node_key: z.string().min(1, '请选择纪要节点'),
  target_type: z.string().min(1),
  target_id: z.coerce.number().int().default(0),
  meeting_date: z.string().nullable().optional(),
  conclusion: z.string().nullable().optional(),
  attachment_no: z.string().nullable().optional(),
  template_used: z.string().nullable().optional(),
});

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const url = new URL(req.url);
    const tt = url.searchParams.get('targetType') ?? undefined;
    const rawId = url.searchParams.get('targetId');
    const tid = rawId ? Number(rawId) : undefined;
    const [rows, nodes] = await Promise.all([
      listMinutes(user.tenantId, tt, tid), listMinuteNodes(user.tenantId),
    ]);
    return ok({ rows, nodes });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createMinute(user, {
      nodeKey: d.node_key, targetType: d.target_type, targetId: d.target_id,
      meetingDate: d.meeting_date ?? undefined, conclusion: d.conclusion ?? undefined,
      attachmentNo: d.attachment_no ?? undefined, templateUsed: d.template_used ?? undefined,
    });
    return ok({ row }, 201);
  });
}
