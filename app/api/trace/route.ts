import { handle, requireUser } from '@/lib/api';
import { listTrace, esc } from '@/lib/v4';
import { getDocNames, kindName, getTraceColumns } from '@/lib/platform';
import { logEvent } from '@/lib/events';
import { CHANGE_STATUS_NAMES } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function csvCell(v: unknown): string {
  const str = String(v ?? '');
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

/** 变更追溯台账：数据全部来自主流程，只读汇总 + 可导出 */
export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const url = new URL(req.url);
    const kind = url.searchParams.get('kind') ?? undefined;
    const mode = url.searchParams.get('mode') ?? 'json';
    const [rows, names, columns] = await Promise.all([
      listTrace(user.tenantId, kind || undefined),
      getDocNames(user.tenantId),
      getTraceColumns(user.tenantId),
    ]);
    const enabled = columns.filter((c) => Number(c.enabled) === 1);
    const value = (r: (typeof rows)[number], key: string): string => {
      switch (key) {
        case 'change_code': return r.code;
        case 'kind': return kindName(names, r.kind);
        case 'change_title': return r.title;
        case 'reason': return r.reason;
        case 'ci_pn': return r.ciPn;
        case 'change_status': return CHANGE_STATUS_NAMES[r.status] ?? r.status;
        case 'ecr_code': return r.ecrCode;
        case 'ar_code': return r.arCode;
        case 'ar_conclusion': return r.arConclusion;
        case 'need_verify': return r.needVerify === 'YES' ? '需要验证' : r.needVerify === 'NO' ? '免验' : r.needVerify;
        case 'doc_needs': return String(r.docNeeds);
        case 'doc_done': return String(r.docDone);
        case 'closure': return r.closureTotal ? `${r.closureDone}/${r.closureTotal}` : '—';
        case 'created_at': return r.createdAt;
        default: return '';
      }
    };

    if (mode === 'csv' || mode === 'html') {
      // 追溯台账导出用其专属列集（含原因 / 验证 / 各部门文件闭环）
      const TRACE_COLS = [
        ['change_code', '变更单号'], ['kind', '单据类型'], ['change_title', '变更标题'],
        ['reason', '变更原因'], ['ci_pn', '构型项'], ['change_status', '状态'],
        ['ecr_code', '变更申请编号'], ['need_verify', '是否需要验证'],
        ['ar_code', '验证编号'], ['ar_conclusion', '验证结论'],
        ['doc_needs', '关联文件需修改'], ['doc_done', '修改是否完毕'],
        ['closure', '影响项闭环'], ['created_at', '提出时间'],
      ] as const;
      const data = rows.map((r) => TRACE_COLS.map(([k]) => value(r, k)));
      await logEvent(user.tenantId, user.name, 'TRACE_EXPORT', 'trace', 0,
        `导出变更追溯台账 ${rows.length} 条（${mode}）`);
      if (mode === 'csv') {
        const lines = [TRACE_COLS.map(([, l]) => l).join(','), ...data.map((d) => d.map(csvCell).join(','))];
        return new Response(`\uFEFF${lines.join('\r\n')}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="change-trace.csv"',
            'Cache-Control': 'no-store',
          },
        });
      }
      const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>变更追溯台账</title><style>
body{font-family:"Microsoft YaHei","PingFang SC",sans-serif;color:#1e293b;margin:26px;font-size:12px}
h1{font-size:20px;margin:0 0 4px}.sub{color:#64748b;font-size:11px;margin-bottom:16px}
table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left;vertical-align:top}
thead th{background:#f1f5f9;white-space:nowrap}tr:nth-child(even) td{background:#fafafa}
.foot{margin-top:20px;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:8px}
@media print{@page{size:A4 landscape;margin:12mm}}
</style></head><body><h1>变更追溯台账</h1>
<div class="sub">只读汇总视图 · 共 ${rows.length} 条 · 数据自动来自主流程，无需人工抄录</div>
<table><thead><tr>${TRACE_COLS.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead>
<tbody>${data.map((d) => `<tr>${d.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<div class="foot">是否需要修改 / 修改是否完毕来自变更详情里的「影响项闭环」；验证结论来自 AR 验证单据。本文件可直接打印归档。</div>
</body></html>`;
      return new Response(`\uFEFF${html}`, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    return Response.json({ rows, columns: enabled });
  });
}
