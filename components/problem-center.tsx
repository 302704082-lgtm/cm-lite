'use client';

import { useState } from 'react';
import { Badge, Card, btnGhost, btnPrimary, inputCls, labelCls, Td, Th, Empty } from '@/components/ui';

export type ProblemData = {
  rows: {
    id: number; code: string; title: string; reason: string; source: string;
    sn: string; batch: string; station: string; status: string;
    disposition: string; createdBy: string; createdAt: string; closedAt: string;
    links: { targetType: string; targetId: number; label: string }[];
  }[];
  targets: { id: number; label: string; type: string }[];
  snEnabled: boolean;
};

export default function ProblemCenter({ initial }: { initial: ProblemData }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [form, setForm] = useState({ title: '', reason: '', source: '', sn: '', batch: '', station: '' });
  const [linkFor, setLinkFor] = useState<number | null>(null);
  const [link, setLink] = useState({ target_type: 'change', target_id: '' });
  const [disposition, setDisposition] = useState('');

  const flash = (tone: 'ok' | 'err', text: string) => {
    setMsg({ tone, text });
    window.setTimeout(() => setMsg(null), 4000);
  };
  const reload = () => window.setTimeout(() => window.location.reload(), 500);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/prs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '创建失败'); return; }
      flash('ok', `已生成 ${d.row.code}`);
      setShow(false);
      setForm({ title: '', reason: '', source: '', sn: '', batch: '', station: '' });
      reload();
    } finally { setBusy(false); }
  }

  async function act(id: number, action: 'LINK' | 'CLOSE' | 'CLOSE_DIRECT', payload: Record<string, unknown> = {}) {
    setBusy(true);
    try {
      const r = await fetch(`/api/prs/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '操作失败'); return; }
      flash('ok', action === 'LINK' ? '已关联' : '已关闭');
      setLinkFor(null); setDisposition('');
      reload();
    } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <button className={btnPrimary} onClick={() => setShow((v) => !v)}>登记问题</button>
      </div>
      {msg ? (
        <div className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>
      ) : null}

      {show ? (
        <Card className="mb-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">登记问题报告</div>
          <form onSubmit={create} className="grid gap-3 md:grid-cols-3">
            <div className="md:col-span-2"><label className={labelCls}>问题标题</label>
              <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例如：某批次电机安装孔位偏斜" /></div>
            <div><label className={labelCls}>发现环节</label>
              <select className={inputCls} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                <option value="">请选择</option><option value="制造">制造</option><option value="检验">检验</option>
                <option value="试飞">试飞</option><option value="外场">外场</option>
              </select></div>
            <div className="md:col-span-3"><label className={labelCls}>问题描述 / 原因</label>
              <textarea className={inputCls} rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
            {initial.snEnabled ? <>
              <div><label className={labelCls}>序列号 SN</label><input className={inputCls} value={form.sn} onChange={(e) => setForm({ ...form, sn: e.target.value })} /></div>
              <div><label className={labelCls}>批次</label><input className={inputCls} value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} /></div>
              <div><label className={labelCls}>工位</label><input className={inputCls} value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} /></div>
            </> : null}
            <div className="md:col-span-3"><button disabled={busy} className={btnPrimary}>{busy ? '保存中…' : '保存'}</button></div>
          </form>
        </Card>
      ) : null}

      <Card padded={false}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <div className="text-sm font-semibold text-slate-800">问题报告</div>
          <Badge tone="gray">{initial.rows.length} 条</Badge>
        </div>
        {initial.rows.length === 0 ? <div className="p-5"><Empty>还没有问题报告</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm">
              <thead><tr>
                <Th>编号</Th><Th>问题</Th><Th>发现环节</Th><Th>SN / 批次 / 工位</Th>
                <Th>关联</Th><Th>状态</Th><Th>操作</Th>
              </tr></thead>
              <tbody>
                {initial.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <Td className="font-mono text-xs text-indigo-600">{r.code}</Td>
                    <Td className="max-w-[220px]"><div className="truncate text-xs text-slate-800" title={r.title}>{r.title}</div>
                      {r.reason ? <div className="truncate text-[11px] text-slate-400" title={r.reason}>{r.reason}</div> : null}</Td>
                    <Td className="text-xs">{r.source || '—'}</Td>
                    <Td className="font-mono text-[11px]">{[r.sn, r.batch, r.station].filter(Boolean).join(' / ') || '—'}</Td>
                    <Td className="text-[11px]">{r.links.length ? r.links.map((l) => l.label).join('、') : '—'}</Td>
                    <Td><Badge tone={r.status === 'CLOSED' ? 'green' : r.status === 'LINKED' ? 'blue' : 'amber'}>
                      {r.status === 'CLOSED' ? '已关闭' : r.status === 'LINKED' ? '已关联' : '待处置'}</Badge></Td>
                    <Td>
                      {r.status !== 'CLOSED' ? (
                        <div className="flex flex-wrap gap-1.5">
                          <button className="text-xs text-indigo-600 hover:text-indigo-800"
                            onClick={() => { setLinkFor(linkFor === r.id ? null : r.id); setDisposition(''); }}>关联</button>
                          <button className="text-xs text-slate-500 hover:text-slate-700" onClick={() => void act(r.id, 'CLOSE')}>关闭</button>
                          <button className="text-xs text-slate-400 hover:text-slate-600"
                            onClick={() => { setLinkFor(-r.id); setDisposition(''); }}>直接关闭</button>
                        </div>
                      ) : <span className="text-[11px] text-slate-400">{r.disposition || '—'}</span>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 关联面板 */}
      {linkFor !== null && linkFor > 0 ? (
        <Card className="mt-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">关联后续单据</div>
          <div className="grid gap-3 md:grid-cols-3">
            <div><label className={labelCls}>对象类型</label>
              <select className={inputCls} value={link.target_type} onChange={(e) => setLink({ ...link, target_type: e.target.value })}>
                <option value="change">变更</option><option value="deviation">偏离 / 让步</option><option value="ar">验证</option>
              </select></div>
            <div><label className={labelCls}>单据</label>
              <select className={inputCls} value={link.target_id} onChange={(e) => setLink({ ...link, target_id: e.target.value })}>
                <option value="">请选择</option>
                {initial.targets.filter((t) => t.type === link.target_type).map((t) => (
                  <option key={`${t.type}-${t.id}`} value={t.id}>{t.label}</option>
                ))}
              </select></div>
            <div className="flex items-end gap-2">
              <button disabled={busy || !link.target_id} className={btnPrimary}
                onClick={() => void act(linkFor, 'LINK', { target_type: link.target_type, target_id: Number(link.target_id) })}>确认关联</button>
              <button className={btnGhost} onClick={() => setLinkFor(null)}>取消</button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 直接关闭面板 */}
      {linkFor !== null && linkFor < 0 ? (
        <Card className="mt-4">
          <div className="mb-3 text-sm font-semibold text-slate-800">直接关闭</div>
          <p className="mb-3 text-xs text-slate-500">确无需后续变更时，填写处置说明后可直接关闭；系统会留痕。</p>
          <div className="flex flex-wrap gap-2">
            <input className={`${inputCls} !w-auto min-w-[280px] flex-1`} value={disposition}
              onChange={(e) => setDisposition(e.target.value)} placeholder="处置说明（必填）" />
            <button disabled={busy || !disposition.trim()} className={btnPrimary}
              onClick={() => void act(-linkFor, 'CLOSE_DIRECT', { disposition })}>确认关闭</button>
            <button className={btnGhost} onClick={() => setLinkFor(null)}>取消</button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
