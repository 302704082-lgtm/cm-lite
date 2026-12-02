'use client';

import { useState } from 'react';
import { Badge, Card, btnGhost, btnPrimary, inputCls, labelCls, Td, Th, Empty } from '@/components/ui';

export type TraceData = {
  trace: {
    changeId: number; code: string; kind: string; title: string; reason: string;
    ciPn: string; status: string; createdAt: string; ecrCode: string;
    arCode: string; arConclusion: string; needVerify: string;
    closureDone: number; closureTotal: number; docNeeds: number; docDone: number;
  }[];
  deviations: {
    id: number; code: string; kind: string; ciPn: string; unitSn: string;
    reason: string; qtyLimit: number; expireAt: string; status: string;
  }[];
  ars: {
    id: number; code: string; changeId: number | null; needVerify: string;
    exemptReason: string; planNo: string; reportNo: string; conclusion: string;
    status: string; createdBy: string; createdAt: string;
  }[];
  minutes: {
    id: number; code: string; nodeKey: string; nodeName: string;
    targetType: string; targetId: number; meetingDate: string;
    conclusion: string; attachmentNo: string; templateUsed: string;
    createdBy: string; createdAt: string;
  }[];
  nodes: { nodeKey: string; nodeName: string; required: number }[];
  changes: { id: number; code: string; title: string }[];
  kindNames: Record<string, string>;
  statusNames: Record<string, string>;
};

const TABS = [
  { key: 'change', label: '变更追溯' },
  { key: 'deviation', label: '偏离 / 让步' },
  { key: 'ar', label: '验证' },
  { key: 'minute', label: '会议纪要' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export default function TraceCenter({ initial }: { initial: TraceData }) {
  const [tab, setTab] = useState<TabKey>('change');
  const [data] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [showAr, setShowAr] = useState(false);
  const [showMinute, setShowMinute] = useState(false);

  // 新建 AR
  const [ar, setAr] = useState({ change_id: '', need_verify: 'YES', exempt_reason: '', plan_no: '', report_no: '', conclusion: '' });
  // 新建纪要
  const [mn, setMn] = useState({ node_key: '', target_type: 'change', target_id: '', meeting_date: '', conclusion: '', attachment_no: '' });

  const flash = (tone: 'ok' | 'err', text: string) => {
    setMsg({ tone, text });
    window.setTimeout(() => setMsg(null), 4000);
  };
  const reload = () => window.location.reload();

  async function createAr(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/ars', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          change_id: ar.change_id ? Number(ar.change_id) : null,
          need_verify: ar.need_verify, exempt_reason: ar.exempt_reason,
          plan_no: ar.plan_no, report_no: ar.report_no, conclusion: ar.conclusion,
        }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '创建失败'); return; }
      flash('ok', `已生成 ${d.row.code}`);
      setShowAr(false);
      setAr({ change_id: '', need_verify: 'YES', exempt_reason: '', plan_no: '', report_no: '', conclusion: '' });
      setTimeout(reload, 600);
    } finally { setBusy(false); }
  }

  async function createMinute(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/minutes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          node_key: mn.node_key, target_type: mn.target_type,
          target_id: mn.target_id ? Number(mn.target_id) : 0,
          meeting_date: mn.meeting_date, conclusion: mn.conclusion, attachment_no: mn.attachment_no,
        }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '创建失败'); return; }
      flash('ok', `已记录 ${d.row.code}`);
      setShowMinute(false);
      setMn({ node_key: '', target_type: 'change', target_id: '', meeting_date: '', conclusion: '', attachment_no: '' });
      setTimeout(reload, 600);
    } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                tab === t.key ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
              }`}>{t.label}</button>
          ))}
        </div>
        {tab === 'change' ? (
          <div className="flex gap-2">
            <a href="/api/trace?mode=csv" className={btnGhost}>导出 CSV</a>
            <a href="/api/trace?mode=html" target="_blank" className={btnGhost}>打印 / 归档</a>
          </div>
        ) : null}
        {tab === 'ar' ? <button className={btnPrimary} onClick={() => setShowAr((v) => !v)}>新建验证</button> : null}
        {tab === 'minute' ? <button className={btnPrimary} onClick={() => setShowMinute((v) => !v)}>登记纪要</button> : null}
      </div>

      {msg ? (
        <div className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>
      ) : null}

      {/* AR 新建 */}
      {tab === 'ar' && showAr ? (
        <Card className="mb-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">新建验证单据</div>
          <form onSubmit={createAr} className="grid gap-3 md:grid-cols-3">
            <div><label className={labelCls}>关联变更</label>
              <select className={inputCls} value={ar.change_id} onChange={(e) => setAr({ ...ar, change_id: e.target.value })}>
                <option value="">不关联</option>
                {data.changes.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
              </select></div>
            <div><label className={labelCls}>是否需要验证</label>
              <select className={inputCls} value={ar.need_verify} onChange={(e) => setAr({ ...ar, need_verify: e.target.value })}>
                <option value="YES">需要验证</option><option value="NO">免验</option>
              </select></div>
            <div><label className={labelCls}>免验理由</label><input className={inputCls} value={ar.exempt_reason} onChange={(e) => setAr({ ...ar, exempt_reason: e.target.value })} placeholder="选免验时必填" /></div>
            <div><label className={labelCls}>验证方案编号</label><input className={inputCls} value={ar.plan_no} onChange={(e) => setAr({ ...ar, plan_no: e.target.value })} /></div>
            <div><label className={labelCls}>验证报告编号</label><input className={inputCls} value={ar.report_no} onChange={(e) => setAr({ ...ar, report_no: e.target.value })} /></div>
            <div><label className={labelCls}>验证结论</label><input className={inputCls} value={ar.conclusion} onChange={(e) => setAr({ ...ar, conclusion: e.target.value })} /></div>
            <div className="md:col-span-3"><button disabled={busy} className={btnPrimary}>{busy ? '保存中…' : '保存'}</button></div>
          </form>
        </Card>
      ) : null}

      {/* 纪要登记 */}
      {tab === 'minute' && showMinute ? (
        <Card className="mb-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">登记会议纪要</div>
          <form onSubmit={createMinute} className="grid gap-3 md:grid-cols-3">
            <div><label className={labelCls}>节点</label>
              <select className={inputCls} value={mn.node_key} onChange={(e) => setMn({ ...mn, node_key: e.target.value })}>
                <option value="">请选择</option>
                {data.nodes.map((n) => <option key={n.nodeKey} value={n.nodeKey}>{n.nodeName}</option>)}
              </select></div>
            <div><label className={labelCls}>关联对象类型</label>
              <select className={inputCls} value={mn.target_type} onChange={(e) => setMn({ ...mn, target_type: e.target.value })}>
                <option value="change">变更</option><option value="baseline">基线</option><option value="deviation">偏离 / 让步</option>
              </select></div>
            <div><label className={labelCls}>关联单号 ID</label><input className={inputCls} value={mn.target_id} onChange={(e) => setMn({ ...mn, target_id: e.target.value })} placeholder="对象 ID" /></div>
            <div><label className={labelCls}>会议日期</label><input type="date" className={inputCls} value={mn.meeting_date} onChange={(e) => setMn({ ...mn, meeting_date: e.target.value })} /></div>
            <div><label className={labelCls}>文件编号 / 上传通道</label><input className={inputCls} value={mn.attachment_no} onChange={(e) => setMn({ ...mn, attachment_no: e.target.value })} placeholder="纪要文件编号或链接" /></div>
            <div><label className={labelCls}>会议结论</label><input className={inputCls} value={mn.conclusion} onChange={(e) => setMn({ ...mn, conclusion: e.target.value })} /></div>
            <div className="md:col-span-3"><button disabled={busy} className={btnPrimary}>{busy ? '保存中…' : '保存'}</button></div>
          </form>
        </Card>
      ) : null}

      {/* 变更追溯 */}
      {tab === 'change' ? (
        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <div className="text-sm font-semibold text-slate-800">变更追溯台账</div>
            <Badge tone="gray">只读汇总 · {data.trace.length} 条</Badge>
          </div>
          {data.trace.length === 0 ? <div className="p-5"><Empty>还没有变更记录</Empty></div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] text-sm">
                <thead><tr>
                  <Th>单号</Th><Th>类型</Th><Th>变更原因</Th><Th>是否需要验证</Th>
                  <Th>验证编号</Th><Th>验证结论</Th><Th>关联文件需改</Th><Th>修改完毕</Th>
                  <Th>影响项闭环</Th><Th>状态</Th>
                </tr></thead>
                <tbody>
                  {data.trace.map((r) => (
                    <tr key={r.changeId} className="hover:bg-slate-50">
                      <Td className="font-mono text-xs text-indigo-600">{r.code}</Td>
                      <Td className="text-xs text-slate-500">{data.kindNames[r.kind] ?? r.kind}</Td>
                      <Td className="max-w-[220px] truncate text-xs" title={r.reason}>{r.reason || '—'}</Td>
                      <Td className="text-xs">{r.needVerify === 'YES' ? '需要验证' : r.needVerify === 'NO' ? '免验' : '—'}</Td>
                      <Td className="font-mono text-[11px]">{r.arCode || '—'}</Td>
                      <Td className="max-w-[160px] truncate text-xs" title={r.arConclusion}>{r.arConclusion || '—'}</Td>
                      <Td className="text-xs">{r.docNeeds || '—'}</Td>
                      <Td className="text-xs">{r.docNeeds ? `${r.docDone}/${r.docNeeds}` : '—'}</Td>
                      <Td className="text-xs">{r.closureTotal ? `${r.closureDone}/${r.closureTotal}` : '—'}</Td>
                      <Td><Badge tone={r.status === 'CLOSED' ? 'green' : 'gray'}>{data.statusNames[r.status] ?? r.status}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* 偏离 / 让步 */}
      {tab === 'deviation' ? (
        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <div className="text-sm font-semibold text-slate-800">偏离 / 让步台账</div>
            <Badge tone="gray">{data.deviations.length} 条</Badge>
          </div>
          {data.deviations.length === 0 ? <div className="p-5"><Empty>还没有偏离或让步记录</Empty></div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead><tr><Th>单号</Th><Th>类型</Th><Th>构型项</Th><Th>整机</Th><Th>原因与处置</Th><Th>数量上限</Th><Th>有效期至</Th><Th>状态</Th></tr></thead>
                <tbody>
                  {data.deviations.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <Td className="font-mono text-xs text-indigo-600">{d.code}</Td>
                      <Td className="text-xs">{d.kind === 'DEVIATION' ? '偏离' : '让步'}</Td>
                      <Td className="font-mono text-xs">{d.ciPn}</Td>
                      <Td className="font-mono text-xs text-slate-500">{d.unitSn || '—'}</Td>
                      <Td className="max-w-[260px] truncate text-xs" title={d.reason}>{d.reason}</Td>
                      <Td className="text-xs">{d.qtyLimit}</Td>
                      <Td className="text-xs">{d.expireAt?.slice(0, 10) || '—'}</Td>
                      <Td><Badge tone={d.status === 'ACTIVE' ? 'blue' : 'gray'}>{d.status === 'ACTIVE' ? '有效' : d.status}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* 验证 */}
      {tab === 'ar' ? (
        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <div className="text-sm font-semibold text-slate-800">验证单据</div>
            <Badge tone="gray">{data.ars.length} 张</Badge>
          </div>
          {data.ars.length === 0 ? <div className="p-5"><Empty>还没有验证单据</Empty></div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead><tr><Th>编号</Th><Th>关联变更</Th><Th>是否需验证</Th><Th>方案</Th><Th>报告</Th><Th>结论</Th><Th>状态</Th><Th>创建人</Th></tr></thead>
                <tbody>
                  {data.ars.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <Td className="font-mono text-xs text-indigo-600">{a.code}</Td>
                      <Td className="font-mono text-[11px]">{data.changes.find((c) => c.id === a.changeId)?.code ?? '—'}</Td>
                      <Td className="text-xs">{a.needVerify === 'YES' ? '需要验证' : '免验'}{a.exemptReason ? `（${a.exemptReason}）` : ''}</Td>
                      <Td className="font-mono text-[11px]">{a.planNo || '—'}</Td>
                      <Td className="font-mono text-[11px]">{a.reportNo || '—'}</Td>
                      <Td className="max-w-[180px] truncate text-xs" title={a.conclusion}>{a.conclusion || '—'}</Td>
                      <Td><Badge tone={a.status === 'CLOSED' ? 'green' : 'gray'}>{a.status}</Badge></Td>
                      <Td className="text-xs text-slate-500">{a.createdBy}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* 会议纪要 */}
      {tab === 'minute' ? (
        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <div className="text-sm font-semibold text-slate-800">会议纪要</div>
            <Badge tone="gray">{data.minutes.length} 条</Badge>
          </div>
          {data.minutes.length === 0 ? <div className="p-5"><Empty>还没有会议纪要</Empty></div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead><tr><Th>编号</Th><Th>节点</Th><Th>关联对象</Th><Th>会议日期</Th><Th>文件编号 / 通道</Th><Th>结论</Th><Th>登记人</Th></tr></thead>
                <tbody>
                  {data.minutes.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <Td className="font-mono text-xs text-indigo-600">{m.code}</Td>
                      <Td className="text-xs">{m.nodeName}</Td>
                      <Td className="font-mono text-[11px]">{m.targetType} #{m.targetId || '—'}</Td>
                      <Td className="text-xs">{m.meetingDate || '—'}</Td>
                      <Td className="font-mono text-[11px]">{m.attachmentNo || '—'}</Td>
                      <Td className="max-w-[200px] truncate text-xs" title={m.conclusion}>{m.conclusion || '—'}</Td>
                      <Td className="text-xs text-slate-500">{m.createdBy}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
