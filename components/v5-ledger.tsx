'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Badge, Card, Empty, PageHeader, Th, Td,
  btnGhost, btnPrimary, inputCls, labelCls,
} from '@/components/ui';

type Kind = 'plan' | 'audit' | 'doc';
type R = Record<string, unknown>;
type Check = { key: string; label: string; result: string; note: string };

const API: Record<Kind, string> = { plan: '/api/plans', audit: '/api/audits', doc: '/api/docs' };
const TITLES: Record<Kind, string> = {
  plan: '体系文件', audit: '构型审核', doc: '构型文件',
};
const PLAN_KINDS: Record<string, string> = { PLAN: '计划', PROCEDURE: '程序', SPEC: '规定 / 规范' };
const PLAN_STATUS: Record<string, string> = { DRAFT: '草稿', APPROVED: '已批准', EFFECTIVE: '生效中', OBSOLETE: '已作废' };
const AUDIT_TYPES: Record<string, string> = { FCA: '功能构型审核', PCA: '物理构型审核', COMPLIANCE: '文实符合性核查' };
const AUDIT_STATUS: Record<string, string> = { DRAFT: '草稿', OPEN: '进行中', CLOSED: '已关闭' };
const DOC_APPROVAL: Record<string, string> = { PENDING: '待批准', APPROVED: '已批准', OBSOLETE: '已作废' };
const DOC_ISSUE: Record<string, string> = { DRAFT: '未发放', ISSUED: '已发放', RECALLED: '已回收' };

const g = (r: R, k: string): string => String(r[k] ?? '');
const checks = (r: R): Check[] => {
  const v = r.checklist;
  return Array.isArray(v) ? (v as Check[]) : [];
};
const tone = (status: string): 'gray' | 'green' | 'amber' | 'blue' => {
  if (['EFFECTIVE', 'APPROVED', 'CLOSED', 'ISSUED'].includes(status)) return 'green';
  if (['OBSOLETE', 'RECALLED'].includes(status)) return 'gray';
  if (['PENDING', 'OPEN'].includes(status)) return 'amber';
  return 'blue';
};

export default function V5Ledger({ kind }: { kind: Kind }) {
  const [rows, setRows] = useState<R[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [openForm, setOpenForm] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const flash = (ok: boolean, text: string) => {
    setMsg({ ok, text });
    window.setTimeout(() => setMsg(null), 3500);
  };

  const load = useCallback(async () => {
    const r = await fetch(API[kind], { cache: 'no-store' });
    const d = await r.json();
    setRows(Array.isArray(d.rows) ? d.rows : []);
  }, [kind]);

  useEffect(() => { void load(); }, [load]);

  async function post(payload: R, method = 'POST', okText = '已保存') {
    setBusy(true);
    try {
      const r = await fetch(API[kind], {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) { flash(false, d.error ?? '操作失败'); return false; }
      await load();
      flash(true, okText);
      return true;
    } finally { setBusy(false); }
  }

  // ---- 新建表单状态 ----
  const [f, setF] = useState<R>({ doc_kind: 'PLAN', rev: 'V1.0', audit_type: 'FCA', items: '', doc_kind_text: 'SPEC' });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let payload: R;
    if (kind === 'plan') {
      payload = { title: f.title, doc_kind: f.doc_kind, rev: f.rev, scope: f.scope, note: f.note };
    } else if (kind === 'audit') {
      payload = {
        audit_type: f.audit_type, title: f.title,
        items: String(f.items ?? '').split('\n').map((x) => x.trim()).filter(Boolean),
        auditor: f.auditor,
      };
    } else {
      payload = { title: f.title, doc_kind: f.doc_kind_text, rev: f.rev, ci_pn: f.ci_pn, retention: f.retention, note: f.note };
    }
    if (await post(payload, 'POST', '已新增')) {
      setOpenForm(false);
      setF({ doc_kind: 'PLAN', rev: 'V1.0', audit_type: 'FCA', items: '', doc_kind_text: 'SPEC' });
    }
  }

  return (
    <div>
      <PageHeader
        title={TITLES[kind]}
        actions={<button className={btnPrimary} onClick={() => setOpenForm((v) => !v)}>
          {openForm ? '收起' : '＋ 新增'}
        </button>}
      />

      {msg ? (
        <div className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </div>
      ) : null}

      {openForm ? (
        <Card className="mb-5">
          <form onSubmit={submit} className="grid gap-3 md:grid-cols-3">
            {kind === 'plan' ? (
              <>
                <div><label className={labelCls}>文件名称</label><input required className={inputCls} value={g(f, 'title')} onChange={(e) => set('title', e.target.value)} /></div>
                <div><label className={labelCls}>种类</label><select className={inputCls} value={g(f, 'doc_kind')} onChange={(e) => set('doc_kind', e.target.value)}>
                  {Object.entries(PLAN_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
                <div><label className={labelCls}>版本</label><input className={inputCls} value={g(f, 'rev')} onChange={(e) => set('rev', e.target.value)} /></div>
                <div><label className={labelCls}>适用范围</label><input className={inputCls} value={g(f, 'scope')} onChange={(e) => set('scope', e.target.value)} /></div>
                <div className="md:col-span-2"><label className={labelCls}>备注</label><input className={inputCls} value={g(f, 'note')} onChange={(e) => set('note', e.target.value)} /></div>
              </>
            ) : null}
            {kind === 'audit' ? (
              <>
                <div><label className={labelCls}>审核类型</label><select className={inputCls} value={g(f, 'audit_type')} onChange={(e) => set('audit_type', e.target.value)}>
                  {Object.entries(AUDIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
                <div className="md:col-span-2"><label className={labelCls}>审核事项</label><input required className={inputCls} value={g(f, 'title')} onChange={(e) => set('title', e.target.value)} /></div>
                <div className="md:col-span-2"><label className={labelCls}>检查项（一行一项）</label>
                  <textarea rows={4} className={inputCls} value={g(f, 'items')} onChange={(e) => set('items', e.target.value)} />
                </div>
                <div><label className={labelCls}>审核人</label><input className={inputCls} value={g(f, 'auditor')} onChange={(e) => set('auditor', e.target.value)} /></div>
              </>
            ) : null}
            {kind === 'doc' ? (
              <>
                <div><label className={labelCls}>文件名称</label><input required className={inputCls} value={g(f, 'title')} onChange={(e) => set('title', e.target.value)} /></div>
                <div><label className={labelCls}>文件类型</label><input className={inputCls} value={g(f, 'doc_kind_text')} onChange={(e) => set('doc_kind_text', e.target.value)} /></div>
                <div><label className={labelCls}>版本</label><input className={inputCls} value={g(f, 'rev')} onChange={(e) => set('rev', e.target.value)} /></div>
                <div><label className={labelCls}>关联构型项</label><input className={inputCls} value={g(f, 'ci_pn')} onChange={(e) => set('ci_pn', e.target.value)} /></div>
                <div><label className={labelCls}>保存期限</label><input className={inputCls} value={g(f, 'retention')} onChange={(e) => set('retention', e.target.value)} /></div>
                <div><label className={labelCls}>备注</label><input className={inputCls} value={g(f, 'note')} onChange={(e) => set('note', e.target.value)} /></div>
              </>
            ) : null}
            <div className="md:col-span-3 flex gap-2">
              <button disabled={busy} className={btnPrimary} type="submit">保存</button>
              <button type="button" className={btnGhost} onClick={() => setOpenForm(false)}>取消</button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card padded={false}>
        {rows.length === 0 ? <div className="p-5"><Empty>暂无记录</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr>
                  {kind === 'plan' ? <><Th>编号</Th><Th>名称</Th><Th>种类</Th><Th>版本</Th><Th>状态</Th><Th>批准人</Th><Th>生效日期</Th><Th>适用范围</Th><Th>操作</Th></> : null}
                  {kind === 'audit' ? <><Th>编号</Th><Th>类型</Th><Th>审核事项</Th><Th>检查项</Th><Th>结论</Th><Th>状态</Th><Th>审核人</Th><Th>操作</Th></> : null}
                  {kind === 'doc' ? <><Th>编号</Th><Th>名称</Th><Th>类型</Th><Th>版本</Th><Th>关联构型项</Th><Th>审批</Th><Th>发放</Th><Th>生效日期</Th><Th>操作</Th></> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const id = Number(r.id);
                  const isOpen = expanded === id;
                  return (
                    <Fragment key={id}>
                      <tr className="border-b border-slate-100">
                        <Td className="font-mono text-xs">{g(r, 'code')}</Td>
                        <Td>{g(r, 'title')}</Td>
                        {kind === 'plan' ? <>
                          <Td>{PLAN_KINDS[g(r, 'docKind')] ?? g(r, 'docKind')}</Td>
                          <Td>{g(r, 'rev')}</Td>
                          <Td><Badge tone={tone(g(r, 'status'))}>{PLAN_STATUS[g(r, 'status')] ?? g(r, 'status')}</Badge></Td>
                          <Td>{g(r, 'approvedBy') || '—'}</Td>
                          <Td>{g(r, 'effectiveFrom') || '—'}</Td>
                          <Td title={g(r, 'scope')}>{g(r, 'scope') || '—'}</Td>
                          <Td><select className="rounded border border-slate-300 px-2 py-1 text-xs"
                            value={g(r, 'status')} disabled={busy}
                            onChange={(e) => void post({ id, status: e.target.value }, 'PATCH', '状态已更新')}>
                            {Object.entries(PLAN_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select></Td>
                        </> : null}
                        {kind === 'audit' ? <>
                          <Td>{AUDIT_TYPES[g(r, 'auditType')] ?? g(r, 'auditType')}</Td>
                          <Td>{checks(r).length} 项 / 已判定 {checks(r).filter((c) => c.result).length}</Td>
                          <Td title={g(r, 'conclusion')}>{g(r, 'conclusion') || '—'}</Td>
                          <Td><Badge tone={tone(g(r, 'status'))}>{AUDIT_STATUS[g(r, 'status')] ?? g(r, 'status')}</Badge></Td>
                          <Td>{g(r, 'auditor') || '—'}</Td>
                          <Td><button className="text-xs text-indigo-600 hover:text-indigo-800" onClick={() => setExpanded(isOpen ? null : id)}>
                            {isOpen ? '收起' : '检查项 / 结论'}
                          </button></Td>
                        </> : null}
                        {kind === 'doc' ? <>
                          <Td>{g(r, 'docKind')}</Td>
                          <Td>{g(r, 'rev')}</Td>
                          <Td>{g(r, 'ciPn') || '—'}</Td>
                          <Td><Badge tone={tone(g(r, 'approvalStatus'))}>{DOC_APPROVAL[g(r, 'approvalStatus')] ?? g(r, 'approvalStatus')}</Badge></Td>
                          <Td><Badge tone={tone(g(r, 'issueStatus'))}>{DOC_ISSUE[g(r, 'issueStatus')] ?? g(r, 'issueStatus')}</Badge></Td>
                          <Td>{g(r, 'effectiveFrom') || '—'}</Td>
                          <Td><select className="rounded border border-slate-300 px-2 py-1 text-xs"
                            value={g(r, 'approvalStatus')} disabled={busy}
                            onChange={(e) => void post({ id, approval_status: e.target.value }, 'PATCH', '审批状态已更新')}>
                            {Object.entries(DOC_APPROVAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select></Td>
                        </> : null}
                      </tr>
                      {kind === 'audit' && isOpen ? (
                        <tr className="border-b border-slate-100 bg-slate-50/60">
                          <Td colSpan={8}>
                            <AuditDetail row={r} busy={busy} onSave={async (payload, text) => post(payload, 'PATCH', text)} />
                          </Td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function AuditDetail({ row, busy, onSave }: {
  row: R; busy: boolean;
  onSave: (payload: R, text: string) => Promise<boolean>;
}) {
  const id = Number(row.id);
  const [list, setList] = useState<Check[]>(checks(row));
  const [conclusion, setConclusion] = useState(g(row, 'conclusion'));
  const [status, setStatus] = useState(g(row, 'status'));

  const change = (i: number, patch: Partial<Check>) =>
    setList((p) => p.map((x, j) => j === i ? { ...x, ...patch } : x));

  return (
    <div className="py-2">
      <div className="mb-3 grid gap-2">
        {list.length === 0 ? <div className="text-xs text-slate-400">（未设检查项）</div> : null}
        {list.map((c, i) => (
          <div key={c.key || i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <span className="min-w-[220px] flex-1 text-xs text-slate-700">{c.label}</span>
            <select className="rounded border border-slate-300 px-2 py-1 text-xs" value={c.result}
              onChange={(e) => change(i, { result: e.target.value })}>
              <option value="">未判定</option><option value="PASS">符合</option>
              <option value="FAIL">不符合</option><option value="NA">不适用</option>
            </select>
            <input className="w-48 rounded border border-slate-300 px-2 py-1 text-xs" placeholder="说明"
              value={c.note} onChange={(e) => change(i, { note: e.target.value })} />
          </div>
        ))}
      </div>
      <div className="grid gap-2 md:grid-cols-4">
        <div className="md:col-span-2"><label className={labelCls}>审核结论</label>
          <input className={inputCls} value={conclusion} onChange={(e) => setConclusion(e.target.value)} /></div>
        <div><label className={labelCls}>状态</label><select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(AUDIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></div>
        <div className="flex items-end"><button disabled={busy} className={btnPrimary}
          onClick={() => void onSave({ id, checklist: list, conclusion, status }, '审核记录已更新')}>保存</button></div>
      </div>
    </div>
  );
}
