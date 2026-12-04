'use client';

import { useState } from 'react';
import { Badge, Card, btnGhost, btnPrimary, inputCls, labelCls } from '@/components/ui';

export type ClosureInit = {
  impactKey: string; impactLabel: string; needChange: string;
  dept: string; owner: string; done: string; docNo: string;
};
export type ArInit = { id: number; code: string; conclusion: string; status: string };
export type MinuteInit = { id: number; code: string; nodeName: string; attachmentNo: string; conclusion: string };
export type NodeInit = { nodeKey: string; nodeName: string; required: number };

const AR_STATUS: Record<string, string> = { OPEN: '进行中', CLOSED: '已关闭' };

export default function ChangeExtras({
  changeId, impacts, closures, ars, minutes, nodes,
}: {
  changeId: number;
  impacts: { key: string; label: string }[];
  closures: ClosureInit[];
  ars: ArInit[];
  minutes: MinuteInit[];
  nodes: NodeInit[];
}) {
  const [tab, setTab] = useState<'closure' | 'ar' | 'minute'>('closure');
  const [rows, setRows] = useState<ClosureInit[]>(() =>
    impacts.map((it) => closures.find((c) => c.impactKey === it.key) ?? {
      impactKey: it.key, impactLabel: it.label, needChange: 'TBD',
      dept: '', owner: '', done: 'NO', docNo: '',
    }),
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [ar, setAr] = useState({ need_verify: 'YES', exempt_reason: '', plan_no: '', report_no: '', conclusion: '' });
  const [mn, setMn] = useState({ node_key: '', meeting_date: '', attachment_no: '', conclusion: '' });

  const flash = (tone: 'ok' | 'err', text: string) => {
    setMsg({ tone, text });
    window.setTimeout(() => setMsg(null), 4000);
  };
  const reload = () => window.setTimeout(() => window.location.reload(), 500);
  const patch = (i: number, p: Partial<ClosureInit>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...p } : r)));

  async function saveClosures() {
    setBusy(true);
    try {
      const r = await fetch('/api/closures', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          change_id: changeId,
          items: rows.map((x) => ({
            impact_key: x.impactKey, impact_label: x.impactLabel,
            need_change: x.needChange, dept: x.dept, owner: x.owner,
            done: x.done, doc_no: x.docNo,
          })),
        }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '保存失败'); return; }
      flash('ok', '影响项闭环已保存');
      reload();
    } finally { setBusy(false); }
  }

  async function createAr(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/ars', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ change_id: changeId, ...ar }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '创建失败'); return; }
      flash('ok', `已生成 ${d.row.code}`);
      setAr({ need_verify: 'YES', exempt_reason: '', plan_no: '', report_no: '', conclusion: '' });
      reload();
    } finally { setBusy(false); }
  }

  async function createMinute(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/minutes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          node_key: mn.node_key, target_type: 'change', target_id: changeId,
          meeting_date: mn.meeting_date, attachment_no: mn.attachment_no, conclusion: mn.conclusion,
        }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '创建失败'); return; }
      flash('ok', `已记录 ${d.row.code}`);
      setMn({ node_key: '', meeting_date: '', attachment_no: '', conclusion: '' });
      reload();
    } finally { setBusy(false); }
  }

  const tabs = [
    { key: 'closure' as const, label: '影响项闭环', n: rows.length },
    { key: 'ar' as const, label: '验证', n: ars.length },
    { key: 'minute' as const, label: '会议纪要', n: minutes.length },
  ];

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`rounded-md px-2.5 py-1.5 text-xs transition ${
                tab === t.key ? 'bg-klein-600 text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
              }`}>{t.label} <span className="opacity-70">{t.n}</span></button>
          ))}
        </div>
      </div>

      {msg ? <div className={`mx-5 mt-3 rounded-lg px-3 py-2 text-xs ${msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div> : null}

      {/* 影响项闭环 */}
      {tab === 'closure' ? (
        <div className="p-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="bg-slate-50"><tr>
                <th className="whitespace-nowrap px-2 py-2 text-left font-medium text-slate-500">影响项</th>
                <th className="px-2 py-2 text-left font-medium text-slate-500">是否需改</th>
                <th className="px-2 py-2 text-left font-medium text-slate-500">归口部门</th>
                <th className="px-2 py-2 text-left font-medium text-slate-500">责任人</th>
                <th className="px-2 py-2 text-left font-medium text-slate-500">完成状态</th>
                <th className="px-2 py-2 text-left font-medium text-slate-500">关联文件号</th>
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.impactKey} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-2 py-1.5 text-slate-700">{r.impactLabel}</td>
                    <td className="px-2 py-1.5"><select className={`${inputCls} !py-1 !text-xs`} value={r.needChange} onChange={(e) => patch(i, { needChange: e.target.value })}>
                      <option value="TBD">待定</option><option value="YES">需要修改</option><option value="NO">不需修改</option>
                    </select></td>
                    <td className="px-2 py-1.5"><input className={`${inputCls} !py-1 !text-xs`} value={r.dept} onChange={(e) => patch(i, { dept: e.target.value })} /></td>
                    <td className="px-2 py-1.5"><input className={`${inputCls} !py-1 !text-xs`} value={r.owner} onChange={(e) => patch(i, { owner: e.target.value })} /></td>
                    <td className="px-2 py-1.5"><select className={`${inputCls} !py-1 !text-xs`} value={r.done} onChange={(e) => patch(i, { done: e.target.value })}>
                      <option value="NO">未完成</option><option value="YES">已完成</option><option value="NA">不适用</option>
                    </select></td>
                    <td className="px-2 py-1.5"><input className={`${inputCls} !py-1 !text-xs`} value={r.docNo} onChange={(e) => patch(i, { docNo: e.target.value })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button disabled={busy} onClick={() => void saveClosures()} className={btnPrimary}>保存</button>
          </div>
        </div>
      ) : null}

      {/* 验证 */}
      {tab === 'ar' ? (
        <div className="p-4">
          {ars.length ? (
            <div className="mb-3 space-y-1">
              {ars.map((a) => (
                <div key={a.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                  <span className="font-mono text-indigo-600">{a.code}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-600">{a.conclusion || '—'}</span>
                  <Badge tone={a.status === 'CLOSED' ? 'green' : 'gray'}>{AR_STATUS[a.status] ?? a.status}</Badge>
                </div>
              ))}
            </div>
          ) : null}
          <form onSubmit={createAr} className="grid gap-2 sm:grid-cols-2">
            <div><label className={labelCls}>是否需要验证</label>
              <select className={inputCls} value={ar.need_verify} onChange={(e) => setAr({ ...ar, need_verify: e.target.value })}>
                <option value="YES">需要验证</option><option value="NO">免验</option></select></div>
            <div><label className={labelCls}>免验理由</label><input className={inputCls} value={ar.exempt_reason} onChange={(e) => setAr({ ...ar, exempt_reason: e.target.value })} /></div>
            <div><label className={labelCls}>方案编号</label><input className={inputCls} value={ar.plan_no} onChange={(e) => setAr({ ...ar, plan_no: e.target.value })} /></div>
            <div><label className={labelCls}>报告编号</label><input className={inputCls} value={ar.report_no} onChange={(e) => setAr({ ...ar, report_no: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>验证结论</label><input className={inputCls} value={ar.conclusion} onChange={(e) => setAr({ ...ar, conclusion: e.target.value })} /></div>
            <div className="sm:col-span-2"><button disabled={busy} className={btnPrimary}>新建验证</button></div>
          </form>
        </div>
      ) : null}

      {/* 会议纪要 */}
      {tab === 'minute' ? (
        <div className="p-4">
          {minutes.length ? (
            <div className="mb-3 space-y-1">
              {minutes.map((m) => (
                <div key={m.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                  <span className="font-mono text-indigo-600">{m.code}</span>
                  <span className="text-slate-500">{m.nodeName}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-600">{m.attachmentNo || m.conclusion || '—'}</span>
                </div>
              ))}
            </div>
          ) : null}
          <form onSubmit={createMinute} className="grid gap-2 sm:grid-cols-2">
            <div><label className={labelCls}>节点</label>
              <select className={inputCls} value={mn.node_key} onChange={(e) => setMn({ ...mn, node_key: e.target.value })}>
                <option value="">请选择</option>
                {nodes.map((n) => <option key={n.nodeKey} value={n.nodeKey}>{n.nodeName}</option>)}
              </select></div>
            <div><label className={labelCls}>会议日期</label><input type="date" className={inputCls} value={mn.meeting_date} onChange={(e) => setMn({ ...mn, meeting_date: e.target.value })} /></div>
            <div><label className={labelCls}>文件编号 / 链接</label><input className={inputCls} value={mn.attachment_no} onChange={(e) => setMn({ ...mn, attachment_no: e.target.value })} placeholder="纪要文件编号或链接" /></div>
            <div><label className={labelCls}>会议结论</label><input className={inputCls} value={mn.conclusion} onChange={(e) => setMn({ ...mn, conclusion: e.target.value })} /></div>
            <div className="sm:col-span-2"><button disabled={busy} className={btnPrimary}>登记纪要</button></div>
          </form>
        </div>
      ) : null}
    </Card>
  );
}
