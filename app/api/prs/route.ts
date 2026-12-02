import { z } from 'zod';
import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { listPrs, createPr } from '@/lib/v4';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  title: z.string().trim().min(1, '请填写问题标题'),
  reason: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  sn: z.string().nullable().optional(),
  batch: z.string().nullable().optional(),
  station: z.string().nullable().optional(),
});

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    return ok({ rows: await listPrs(user.tenantId) });
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? '参数非法');
    const d = parsed.data;
    const row = await createPr(user, {
      title: d.title, reason: d.reason ?? undefined, source: d.source ?? undefined,
      sn: d.sn ?? undefined, batch: d.batch ?? undefined, station: d.station ?? undefined,
    });
    return ok({ row }, 201);
  });
}
