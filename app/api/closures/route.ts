import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listClosures, saveClosures } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const item = z.object({
  impact_key: z.string().min(1),
  impact_label: z.string().optional().default(''),
  need_change: z.enum(['YES', 'NO', 'TBD']),
  dept: z.string().nullable().optional(),
  owner: z.string().nullable().optional(),
  done: z.enum(['YES', 'NO', 'NA']),
  doc_no: z.string().nullable().optional(),
});
const schema = z.object({ change_id: z.coerce.number().int(), items: z.array(item) });

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const url = new URL(req.url);
    const changeId = Number(url.searchParams.get('changeId') ?? 0);
    if (!Number.isInteger(changeId) || changeId <= 0) throw new ApiError(400, '缺少 changeId');
    return ok({ rows: await listClosures(user.tenantId, changeId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    await saveClosures(user, d.change_id, d.items.map((i) => ({
      impactKey: i.impact_key, impactLabel: i.impact_label ?? '',
      needChange: i.need_change, dept: i.dept ?? undefined,
      owner: i.owner ?? undefined, done: i.done, docNo: i.doc_no ?? undefined,
    })));
    return ok({ ok: true });
  });
}
