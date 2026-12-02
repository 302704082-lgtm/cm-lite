import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { q } from '@/lib/db';
import { PageHeader } from '@/components/ui';
import TraceCenter, { type TraceData } from '@/components/trace-center';
import { listTrace, listArs, listMinutes, listMinuteNodes } from '@/lib/v4';
import { getDocNames, kindName } from '@/lib/platform';
import { CHANGE_STATUS_NAMES } from '@/lib/constants';

export const dynamic = 'force-dynamic';

type Row = Record<string, unknown>;
const s = (r: Row, k: string) => String(r[k] ?? '');

export default async function TracePage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const [trace, ars, minutes, nodes, names, changes] = await Promise.all([
    listTrace(user.tenantId),
    listArs(user.tenantId),
    listMinutes(user.tenantId),
    listMinuteNodes(user.tenantId),
    getDocNames(user.tenantId),
    q<{ id: number; code: string; title: string }>(
      `SELECT id, code, title FROM changes WHERE tenant_id = ? ORDER BY id DESC`, [user.tenantId],
    ),
  ]);

  let deviations: TraceData['deviations'] = [];
  try {
    const rows = await q<Row>(
      `SELECT d.id, c.code, d.kind, d.ci_pn, d.unit_sn, d.reason, d.qty_limit, d.expire_at, d.status
         FROM deviations d
         LEFT JOIN deviation_codes c ON c.tenant_id = d.tenant_id AND c.deviation_id = d.id
        WHERE d.tenant_id = ? ORDER BY d.id DESC`, [user.tenantId],
    );
    deviations = rows.map((r) => ({
      id: Number(r.id), code: s(r, 'code') || `#${s(r, 'id')}`,
      kind: s(r, 'kind'), ciPn: s(r, 'ci_pn'), unitSn: s(r, 'unit_sn'),
      reason: s(r, 'reason'), qtyLimit: Number(r.qty_limit),
      expireAt: s(r, 'expire_at'), status: s(r, 'status'),
    }));
  } catch { /* 表未升级 */ }

  const kindNames: Record<string, string> = {
    PR: kindName(names, 'PR'), CR: kindName(names, 'CR'), CN: kindName(names, 'CN'),
  };

  const initial: TraceData = {
    trace: trace.map((r) => ({
      changeId: r.changeId, code: r.code, kind: r.kind, title: r.title, reason: r.reason,
      ciPn: r.ciPn, status: r.status, createdAt: r.createdAt, ecrCode: r.ecrCode,
      arCode: r.arCode, arConclusion: r.arConclusion, needVerify: r.needVerify,
      closureDone: r.closureDone, closureTotal: r.closureTotal, docNeeds: r.docNeeds, docDone: r.docDone,
    })),
    deviations, ars, minutes,
    nodes: nodes.map((n) => ({ nodeKey: n.nodeKey, nodeName: n.nodeName, required: n.required })),
    changes,
    kindNames,
    statusNames: CHANGE_STATUS_NAMES,
  };

  return (
    <div>
      <PageHeader title="追溯台账" />
      <TraceCenter initial={initial} />
    </div>
  );
}
