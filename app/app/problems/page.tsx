import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { q } from '@/lib/db';
import { PageHeader } from '@/components/ui';
import ProblemCenter, { type ProblemData } from '@/components/problem-center';
import { listPrs, listArs } from '@/lib/v4';
import { getConfig, configOn } from '@/lib/platform';

export const dynamic = 'force-dynamic';

export default async function ProblemsPage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const [rows, cfg, ars] = await Promise.all([
    listPrs(user.tenantId), getConfig(user.tenantId), listArs(user.tenantId),
  ]);
  const changes = await q<{ id: number; code: string; title: string }>(
    `SELECT id, code, title FROM changes WHERE tenant_id = ? ORDER BY id DESC`, [user.tenantId],
  );
  const deviations = await q<{ id: number; reason: string }>(
    `SELECT id, reason FROM deviations WHERE tenant_id = ? ORDER BY id DESC`, [user.tenantId],
  ).catch(() => [] as { id: number; reason: string }[]);

  const targets: ProblemData['targets'] = [
    ...changes.map((c) => ({ id: c.id, label: `${c.code} · ${c.title}`, type: 'change' })),
    ...deviations.map((d) => ({ id: d.id, label: `偏离/让步 #${d.id} · ${d.reason.slice(0, 24)}`, type: 'deviation' })),
    ...ars.map((a) => ({ id: a.id, label: `${a.code} 验证`, type: 'ar' })),
  ];

  const initial: ProblemData = {
    rows: rows.map((r) => ({
      id: r.id, code: r.code, title: r.title, reason: r.reason, source: r.source,
      sn: r.sn, batch: r.batch, station: r.station, status: r.status,
      disposition: r.disposition, createdBy: r.createdBy, createdAt: r.createdAt, closedAt: r.closedAt,
      links: r.links,
    })),
    targets,
    snEnabled: configOn(cfg, 'features.problem_sn'),
  };

  return (
    <div>
      <PageHeader title="问题报告" />
      <ProblemCenter initial={initial} />
    </div>
  );
}
