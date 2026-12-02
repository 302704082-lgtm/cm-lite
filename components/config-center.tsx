'use client';

import { useCallback, useEffect, useState } from 'react';
import { Badge, Card, btnGhost, btnPrimary, inputCls, labelCls } from '@/components/ui';
import { toCST } from '@/lib/format';

type DocName = { slot: string; code: string; nameZh: string };
type IdRule = {
  id: number; objectType: string; prefix: string; sep: string; useYear: number;
  seqWidth: number; seqStart: number; version: number; effectiveFrom: string;
  enabled: number; note: string;
};
type TraceCol = { colKey: string; colLabel: string; enabled: number; sortNo: number };
type CustomEntry = { slot: string; code: string; nameZh: string; enabled: number };
type AuditRow = { id: number; actor: string; domain: string; action: string; before_json: string | null; after_json: string | null; created_at: string };
type ConfigPayload = {
  unlocked: boolean;
  cfg: Record<string, string>;
  domains: string[];
  names: DocName[];
  rules: IdRule[];
  columns: TraceCol[];
  entries: CustomEntry[];
  audit: AuditRow[];
};

const SECTIONS = [
  { key: 'naming', label: '名称字典', domain: 'domain.naming' },
  { key: 'ident', label: '编号规则', domain: 'domain.ident' },
  { key: 'column', label: '一览表列', domain: 'domain.column' },
  { key: 'flow', label: '流程与闸门', domain: 'domain.flow' },
] as const;

const DOMAIN_LABELS: Record<string, string> = {
  'domain.naming': '名称字典', 'domain.ident': '编号规则', 'domain.flow': '流程步骤增删',
  'domain.gate': '闸门开关与强度', 'domain.column': '一览表列',
  'menu.config.visible': '显示配置中心菜单', 'gate.require_identifier': '编号必填闸门',
  'features.problem_sn': '问题报告 SN / 批次 / 工位', 'features.minute_template': '会议纪要模板',
  'tier.plan': '体系文件模块', 'tier.audit': '构型审核模块', 'tier.doc': '构型文件模块',
};

export default function ConfigCenter() {
  const [data, setData] = useState<ConfigPayload | null>(null);
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [tab, setTab] = useState<string>('domain');
  const [names, setNames] = useState<DocName[]>([]);
  const [rules, setRules] = useState<IdRule[]>([]);
  const [columns, setColumns] = useState<TraceCol[]>([]);
  const [entries, setEntries] = useState<CustomEntry[]>([]);
  const [editRule, setEditRule] = useState<IdRule | null>(null);
  const [samples, setSamples] = useState<string[]>([]);
  const [newPass, setNewPass] = useState('');
  const [newEntry, setNewEntry] = useState({ code: '', nameZh: '' });
  const [newCol, setNewCol] = useState({ key: '', label: '' });

  const flash = (tone: 'ok' | 'err', text: string) => {
    setMsg({ tone, text });
    window.setTimeout(() => setMsg(null), 4000);
  };

  const sync = useCallback((d: ConfigPayload) => {
    setData(d);
    if (d.unlocked) {
      setNames(d.names);
      setRules(d.rules);
      setColumns(d.columns);
      setEntries(d.entries ?? []);
    }
  }, []);

  const load = useCallback(async () => {
    const r = await fetch('/api/config', { cache: 'no-store' });
    const d = (await r.json()) as ConfigPayload;
    sync(d);
  }, [sync]);

  useEffect(() => { void load(); }, [load]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/config/unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', passcode }),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '解锁失败'); return; }
      setPasscode('');
      await load();
      flash('ok', '已解锁，配置会话 2 小时内有效');
    } finally { setBusy(false); }
  }

  async function lock() {
    await fetch('/api/config/unlock', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'lock' }),
    });
    setData(null); setNames([]); setRules([]); setColumns([]); setEntries([]);
    flash('ok', '已锁定');
  }

  async function post(payload: Record<string, unknown>, okText: string) {
    setBusy(true);
    try {
      const r = await fetch('/api/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) { flash('err', d.error ?? '保存失败'); return false; }
      await load();
      flash('ok', okText);
      return true;
    } finally { setBusy(false); }
  }

  async function preview(rule: IdRule) {
    const r = await fetch('/api/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: 'preview', item: rule }),
    });
    const d = await r.json();
    if (r.ok) setSamples(d.samples ?? []);
  }

  // ---- 未解锁 ----
  if (!data?.unlocked) {
    return (
      <Card className="mx-auto max-w-md">
        <div className="mb-1 flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-slate-500" aria-hidden="true">
            <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          <h2 className="text-base font-semibold text-slate-900">配置中心</h2>
        </div>
        <p className="mb-5 text-sm text-slate-500">此入口需要访问口令。解锁后所有改动都会留痕，并可一键回到默认。</p>
        <form onSubmit={unlock} className="space-y-3">
          <div>
            <label className={labelCls}>访问口令</label>
            <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)}
              className={inputCls} placeholder="请输入访问口令" autoFocus />
          </div>
          <button type="submit" disabled={busy || !passcode} className={`${btnPrimary} w-full`}>
            {busy ? '校验中…' : '解锁'}
          </button>
        </form>
        {msg ? <div className={`mt-3 text-xs ${msg.tone === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>{msg.text}</div> : null}
      </Card>
    );
  }

  const cfg = data.cfg;
  const tabs = [
    { key: 'domain', label: '域开关' }, { key: 'entries', label: '词条与裁剪' },
    { key: 'naming', label: '名称字典' }, { key: 'ident', label: '编号规则' },
    { key: 'column', label: '一览表列' },
    { key: 'audit', label: '改动留痕' }, { key: 'security', label: '访问与安全' },
  ];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                tab === t.key ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
              }`}>{t.label}</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="green">已解锁</Badge>
          <button onClick={lock} className={btnGhost}>锁定</button>
        </div>
      </div>

      {msg ? (
        <div className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </div>
      ) : null}

      {/* 域开关 */}
      {tab === 'domain' ? (
        <Card>
          <div className="mb-4 text-sm font-semibold text-slate-800">四个可独立开关的域</div>
          <div className="grid gap-3 md:grid-cols-2">
            {Object.entries(DOMAIN_LABELS).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                <div>
                  <div className="text-sm text-slate-700">{label}</div>
                  <div className="font-mono text-[11px] text-slate-400">{key}</div>
                </div>
                <input type="checkbox" checked={(cfg[key] ?? '0') === '1'} disabled={busy}
                  onChange={(e) => void post({ section: 'domain', patch: { [key]: e.target.checked ? '1' : '0' } }, '域开关已更新')}
                  className="h-4 w-4 accent-indigo-600" />
              </label>
            ))}
          </div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <button disabled={busy}
              onClick={() => { if (window.confirm('回到默认会重置名称字典、域开关与列配置，业务数据不受影响。确认继续？')) void post({ section: 'reset' }, '已回到默认'); }}
              className={btnGhost}>回到默认</button>
            <p className="mt-2 text-[11px] text-slate-400">只重置配置层；历史单据、事件与审批记录一律不动。</p>
          </div>
        </Card>
      ) : null}

      {/* 词条与裁剪 */}
      {tab === 'entries' ? (
        <div className="space-y-5">
          <Card>
            <div className="mb-4 text-sm font-semibold text-slate-800">客户层级</div>
            <div className="flex flex-wrap items-center gap-2">
              <button disabled={busy} className={cfg['tier.preset'] === 'lite' ? btnGhost : btnPrimary}
                onClick={() => void post({ section: 'tier_preset', preset: 'full' }, '已切换为完整版')}>完整版</button>
              <button disabled={busy} className={cfg['tier.preset'] === 'lite' ? btnPrimary : btnGhost}
                onClick={() => void post({ section: 'tier_preset', preset: 'lite' }, '已切换为精简版')}>精简版</button>
              <span className="ml-2 text-xs text-slate-500">当前：{cfg['tier.preset'] === 'lite' ? '精简版' : '完整版'}</span>
            </div>
          </Card>

          <Card>
            <div className="mb-4 text-sm font-semibold text-slate-800">新增词条</div>
            <div className="grid gap-3 md:grid-cols-3">
              <div><label className={labelCls}>显示代号</label>
                <input className={inputCls} value={newEntry.code} placeholder="如 FCR"
                  onChange={(e) => setNewEntry({ ...newEntry, code: e.target.value })} /></div>
              <div><label className={labelCls}>中文名</label>
                <input className={inputCls} value={newEntry.nameZh} placeholder="如 快改申请"
                  onChange={(e) => setNewEntry({ ...newEntry, nameZh: e.target.value })} /></div>
              <div className="flex items-end"><button disabled={busy || !newEntry.code || !newEntry.nameZh}
                className={btnPrimary}
                onClick={async () => {
                  if (await post({ section: 'entry_add', code: newEntry.code, nameZh: newEntry.nameZh }, '词条已新增，编号 / 列 / 证据包章节同步生成'))
                    setNewEntry({ code: '', nameZh: '' });
                }}>新增</button></div>
            </div>
          </Card>

          <Card padded={false}>
            <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-800">自定义词条</div>
            {entries.length === 0 ? <div className="px-5 py-8 text-center text-sm text-slate-400">（暂无自定义词条）</div> : (
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="px-5 py-2 font-medium">显示代号</th><th className="px-5 py-2 font-medium">中文名</th>
                    <th className="px-5 py-2 font-medium">内部槽位</th><th className="px-5 py-2 font-medium">状态</th>
                    <th className="px-5 py-2 font-medium">操作</th></tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.slot} className="border-b border-slate-100">
                      <td className="px-5 py-2 font-mono text-xs text-indigo-600">{e.code}</td>
                      <td className="px-5 py-2">{e.nameZh}</td>
                      <td className="px-5 py-2 font-mono text-[11px] text-slate-400">{e.slot}</td>
                      <td className="px-5 py-2"><Badge tone={e.enabled ? 'green' : 'gray'}>{e.enabled ? '启用' : '已停用'}</Badge></td>
                      <td className="px-5 py-2"><button disabled={busy} className="text-xs text-indigo-600 hover:text-indigo-800"
                        onClick={() => void post({ section: 'entry_toggle', slot: e.slot, enabled: !e.enabled }, e.enabled ? '已停用' : '已启用')}>
                        {e.enabled ? '停用' : '启用'}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      ) : null}

      {/* 名称字典 */}
      {tab === 'naming' ? (
        <Card>
          <div className="mb-1 text-sm font-semibold text-slate-800">名称字典</div>
          <p className="mb-4 text-xs text-slate-500">界面优先显示中文名；代号可改，内部槽位不变。改完保存即可全局生效。</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 pr-3 font-medium">内部槽位</th>
                <th className="py-2 pr-3 font-medium">显示代号</th>
                <th className="py-2 font-medium">中文名</th>
              </tr></thead>
              <tbody>
                {names.map((n, i) => (
                  <tr key={n.slot} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{n.slot}</td>
                    <td className="py-2 pr-3">
                      <input value={n.code} className={`${inputCls} !w-24 !py-1 font-mono text-xs`}
                        onChange={(e) => setNames((prev) => prev.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} />
                    </td>
                    <td className="py-2">
                      <input value={n.nameZh} className={`${inputCls} !py-1`}
                        onChange={(e) => setNames((prev) => prev.map((x, j) => j === i ? { ...x, nameZh: e.target.value } : x))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><button disabled={busy} onClick={() => void post({ section: 'naming', items: names }, '名称字典已保存')} className={btnPrimary}>保存</button></div>
        </Card>
      ) : null}

      {/* 编号规则 */}
      {tab === 'ident' ? (
        <Card>
          <div className="mb-1 text-sm font-semibold text-slate-800">通用编号规则</div>
          <p className="mb-4 text-xs text-slate-500">每次保存生成一个新版本，已发出的旧单号不回溯；草稿可空，进审批 / 冻结 / 关闭时闸门强制补齐。</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 pr-3 font-medium">对象</th><th className="py-2 pr-3 font-medium">前缀</th>
                <th className="py-2 pr-3 font-medium">示例</th><th className="py-2 pr-3 font-medium">版本</th>
                <th className="py-2 pr-3 font-medium">生效日</th><th className="py-2 font-medium">操作</th>
              </tr></thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={`${r.objectType}-${r.version}`} className={`border-b border-slate-100 ${r.enabled ? '' : 'opacity-45'}`}>
                    <td className="py-2 pr-3"><div className="font-mono text-[11px] text-slate-500">{r.objectType}</div><div className="text-xs text-slate-700">{names.find((n) => n.slot === r.objectType)?.nameZh ?? ''}</div></td>
                    <td className="py-2 pr-3 font-mono text-xs text-indigo-600">{r.prefix}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">{r.prefix}{r.sep}{r.useYear ? '2026' : ''}{r.sep}{String(r.seqStart).padStart(r.seqWidth, '0')}</td>
                    <td className="py-2 pr-3 text-xs text-slate-500">v{r.version}{r.enabled ? '' : '（停用）'}</td>
                    <td className="py-2 pr-3 text-xs text-slate-500">{r.effectiveFrom}</td>
                    <td className="py-2"><button className="text-xs text-indigo-600 hover:text-indigo-800" onClick={() => { setEditRule({ ...r }); setSamples([]); }}>编辑</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editRule ? (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 text-sm font-semibold text-slate-800">编辑 · {editRule.objectType}</div>
              <div className="grid gap-3 md:grid-cols-3">
                <div><label className={labelCls}>前缀</label><input className={inputCls} value={editRule.prefix} onChange={(e) => setEditRule({ ...editRule, prefix: e.target.value })} /></div>
                <div><label className={labelCls}>分隔符</label><input className={inputCls} value={editRule.sep} onChange={(e) => setEditRule({ ...editRule, sep: e.target.value })} /></div>
                <div><label className={labelCls}>流水位数</label><input type="number" min={1} max={8} className={inputCls} value={editRule.seqWidth} onChange={(e) => setEditRule({ ...editRule, seqWidth: Number(e.target.value) })} /></div>
                <div><label className={labelCls}>起始流水</label><input type="number" min={1} className={inputCls} value={editRule.seqStart} onChange={(e) => setEditRule({ ...editRule, seqStart: Number(e.target.value) })} /></div>
                <div><label className={labelCls}>生效日期</label><input type="date" className={inputCls} value={editRule.effectiveFrom} onChange={(e) => setEditRule({ ...editRule, effectiveFrom: e.target.value })} /></div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!editRule.useYear} onChange={(e) => setEditRule({ ...editRule, useYear: e.target.checked ? 1 : 0 })} />带年份</label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!editRule.enabled} onChange={(e) => setEditRule({ ...editRule, enabled: e.target.checked ? 1 : 0 })} />启用</label>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className={btnGhost} onClick={() => void preview(editRule)}>试跑看示例</button>
                {samples.length ? <span className="font-mono text-xs text-slate-600">{samples.join('　/　')}</span> : null}
              </div>
              <div className="mt-4 flex gap-2">
                <button disabled={busy} className={btnPrimary}
                  onClick={async () => { if (await post({ section: 'ident', item: editRule }, `已生成 v${editRule.version + 1} 规则（旧单号不变）`)) setEditRule(null); }}>保存为新版本</button>
                <button className={btnGhost} onClick={() => { setEditRule(null); setSamples([]); }}>取消</button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* 一览表列 */}
      {tab === 'column' ? (
        <Card>
          <div className="mb-4 text-sm font-semibold text-slate-800">状态一览表列</div>
          <div className="grid gap-2 md:grid-cols-2">
            {columns.map((c, i) => (
              <div key={c.colKey} className={`flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 ${c.enabled ? '' : 'opacity-50'}`}>
                <input className={`${inputCls} !py-1 text-sm`} value={c.colLabel}
                  onChange={(e) => setColumns((prev) => prev.map((x, j) => j === i ? { ...x, colLabel: e.target.value } : x))} />
                <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={!!c.enabled}
                  onChange={(e) => setColumns((prev) => prev.map((x, j) => j === i ? { ...x, enabled: e.target.checked ? 1 : 0 } : x))} />
                <button disabled={busy} className="shrink-0 text-xs text-slate-400 hover:text-rose-600"
                  onClick={async () => {
                    if (window.confirm(`停用列「${c.colLabel}」？导出与一览表将不再出现，可随时重新勾选启用。`))
                      await post({ section: 'column_remove', colKey: c.colKey }, '列已停用');
                  }}>移除</button>
              </div>
            ))}
          </div>
          <div className="mt-4"><button disabled={busy} onClick={() => void post({ section: 'column', items: columns }, '列配置已保存')} className={btnPrimary}>保存</button></div>
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 text-sm font-semibold text-slate-800">新增一列</div>
            <div className="grid gap-3 md:grid-cols-3">
              <div><label className={labelCls}>列标识</label>
                <input className={inputCls} value={newCol.key} placeholder="如 audit_result"
                  onChange={(e) => setNewCol({ ...newCol, key: e.target.value })} /></div>
              <div><label className={labelCls}>列标题</label>
                <input className={inputCls} value={newCol.label} placeholder="如 审核结论"
                  onChange={(e) => setNewCol({ ...newCol, label: e.target.value })} /></div>
              <div className="flex items-end"><button disabled={busy || !newCol.key || !newCol.label} className={btnPrimary}
                onClick={async () => {
                  if (await post({ section: 'column_add', colKey: newCol.key, colLabel: newCol.label }, '列已新增'))
                    setNewCol({ key: '', label: '' });
                }}>新增列</button></div>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 审计 */}
      {tab === 'audit' ? (
        <Card padded={false}>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-800">改动留痕（只追加）</div>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 bg-slate-50"><tr className="text-left text-xs text-slate-500">
                <th className="px-4 py-2 font-medium">时间</th><th className="px-4 py-2 font-medium">操作人</th>
                <th className="px-4 py-2 font-medium">域</th><th className="px-4 py-2 font-medium">动作</th>
                <th className="px-4 py-2 font-medium">变更后</th>
              </tr></thead>
              <tbody>
                {data.audit.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-500 tnum">{toCST(a.created_at)}</td>
                    <td className="px-4 py-2 text-xs text-slate-700">{a.actor}</td>
                    <td className="px-4 py-2 font-mono text-[11px] text-indigo-600">{a.domain}</td>
                    <td className="px-4 py-2 text-xs text-slate-700">{a.action}</td>
                    <td className="max-w-[240px] truncate px-4 py-2 font-mono text-[11px] text-slate-400" title={a.after_json ?? ''}>{a.after_json ?? '—'}</td>
                  </tr>
                ))}
                {data.audit.length === 0 ? <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">暂无改动记录</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* 安全 */}
      {tab === 'security' ? (
        <Card>
          <div className="mb-4 text-sm font-semibold text-slate-800">访问与安全</div>
          <div className="max-w-sm space-y-3">
            <div><label className={labelCls}>新访问口令（至少 6 位）</label>
              <input type="password" className={inputCls} value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="留空不修改" /></div>
            <button disabled={busy || !newPass} className={btnPrimary}
              onClick={async () => { if (await post({ section: 'passcode', passcode: newPass }, '口令已更新')) setNewPass(''); }}>更新口令</button>
          </div>
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-600">
            <div className="mb-1 font-semibold text-slate-700">改动纪律</div>
            改规矩只影响新建单据 · 历史数据一律不动 · 所有改动只追加留痕 · 随时可回到默认<br />
            小厂部署时把「显示配置中心菜单」关掉，这个入口会完全隐藏。
          </div>
        </Card>
      ) : null}
    </div>
  );
}
