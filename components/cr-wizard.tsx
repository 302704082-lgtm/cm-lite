'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IMPACT_VALUES, CRITICALITY_NAMES } from '@/lib/constants';
import type { PublicRules } from '@/lib/profile';
import { btnGhost, btnPrimary, Card, inputCls, labelCls } from './ui';

type ImpactValue = 'YES' | 'NO' | 'TBD';

const CHECK3F = [
  { key: 'f_fit', label: 'Fit · 配合', hint: '安装接口、配合尺寸是否变化' },
  { key: 'f_form', label: 'Form · 外形', hint: '外形、重量、包络是否变化' },
  { key: 'f_function', label: 'Function · 功能', hint: '功能、性能、软件逻辑是否变化' },
] as const;

const CRITERIA = [
  { key: 'abca', label: 'A', text: '触及功能/性能，或超出分配基线限值' },
  { key: 'abcb', label: 'B', text: '设计冻结之后更改，且影响质量一致性' },
  { key: 'abcc', label: 'C', text: '对互换性、手册、成本进度、适航有重大影响' },
] as const;

const optionBtn = (active: boolean) =>
  `flex-1 rounded-md px-1.5 py-1 text-xs transition ${
    active ? 'bg-klein-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
  }`;

export default function CrWizard({
  prId,
  prCode,
  model,
  ci,
  title,
  reason,
  rules,
}: {
  prId: number;
  prCode: string;
  model: string;
  ci: { pn: string; name: string; rev: string; criticality: string };
  title: string;
  reason: string | null;
  rules: PublicRules;
}) {
  const router = useRouter();
  const [screen, setScreen] = useState<1 | 2 | 3>(1);
  const [f3, setF3] = useState({ f_fit: false, f_form: false, f_function: false });
  const [abc, setAbc] = useState({ abca: false, abcb: false, abcc: false });
  const [cls, setCls] = useState<string>('');
  const [classReason, setClassReason] = useState('');
  const [impact, setImpact] = useState<Record<string, ImpactValue | ''>>(
    Object.fromEntries(rules.impacts.map((i) => [i.key, ''])),
  );
  const [wipAction, setWipAction] = useState('');
  const [toRev, setToRev] = useState('');
  const [newPn, setNewPn] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const anyF3 = f3.f_fit || f3.f_form || f3.f_function;
  const anyAbc = abc.abca || abc.abcb || abc.abcc;
  const strictCode = rules.classes[0]?.code ?? '';
  const looseCode = rules.classes[rules.classes.length - 1]?.code ?? '';
  const normalCode = rules.classes[1]?.code ?? strictCode;
  const strictLabel = rules.classes[0]?.label ?? strictCode;
  const looseLabel = rules.classes.find((c) => c.code === looseCode)?.label ?? looseCode;
  const recommended = anyAbc ? strictCode : normalCode;
  const critical = ci.criticality === 'KEY' || ci.criticality === 'IMPORTANT';
  const looseBlocked = anyAbc || critical;
  const impactDone = rules.impacts.every((i) => impact[i.key] !== '');
  const wipKey = rules.impacts.find((i) => /在制品|WIP/i.test(i.label))?.key;
  const wipYes = !!wipKey && impact[wipKey] === 'YES';

  const missingImpact = useMemo(
    () => rules.impacts.filter((i) => impact[i.key] === '').map((i) => i.label),
    [impact, rules.impacts],
  );

  async function submit() {
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/changes/${prId}/to-cr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          ci_pn: ci.pn,
          from_rev: ci.rev,
          to_rev: toRev || null,
          new_pn: newPn || null,
          title,
          reason,
          ...f3,
          ...abc,
          class_result: cls || recommended,
          class_reason: classReason || null,
          impact,
          wip_action: wipAction || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(`${res.status} · ${data.error}`);
        return;
      }
      router.push(`/app/changes/${data.id}`);
    } catch {
      setErr('网络异常，请重试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-xs">
        {(
          [
            [1, '3F 预判'],
            [2, '严格判据'],
            [3, '定级与影响分析'],
          ] as const
        ).map(([n, label]) => (
          <div key={n} className="flex items-center gap-2">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                screen === n
                  ? 'bg-klein-600 text-white'
                  : screen > n
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-400'
              }`}
            >
              {screen > n ? '✓' : n}
            </div>
            <span className={screen === n ? 'font-medium text-slate-800' : 'text-slate-400'}>{label}</span>
            {n < 3 ? <span className="mx-1 text-slate-300">→</span> : null}
          </div>
        ))}
      </div>

      <Card>
        <div className="mb-5 rounded-md bg-slate-50 px-4 py-3 text-xs leading-6 text-slate-600">
          单号 {prCode} · 对象 <span className="font-mono text-slate-800">{ci.pn}</span> {ci.name}（当前版本{' '}
          <span className="font-mono">{ci.rev}</span>）
          {critical ? (
            <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-rose-700 ring-1 ring-inset ring-rose-200">
              {CRITICALITY_NAMES[ci.criticality]} · 应定为「{strictLabel}」
            </span>
          ) : null}
          {rules.enabled ? (
            <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 ring-1 ring-inset ring-emerald-200">
              规则「{rules.name}」
            </span>
          ) : null}
        </div>

        {screen === 1 ? (
          <div>
            <div className="mb-3 text-sm font-semibold text-slate-800">3F 预判</div>
            <div className="space-y-2">
              {CHECK3F.map((c) => (
                <label
                  key={c.key}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 px-4 py-3 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-klein-600"
                    checked={f3[c.key]}
                    onChange={(e) => setF3({ ...f3, [c.key]: e.target.checked })}
                  />
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{c.label}</span>
                    <span className="block text-xs text-slate-500">{c.hint}</span>
                  </span>
                </label>
              ))}
            </div>

            {anyF3 ? (
              <div className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                任一项命中：建议定为「{strictLabel}」{rules.switches.threeFNewPn ? '，并须填写新件号' : ''}
              </div>
            ) : null}

            <div className="mt-6 flex justify-end">
              <button className={btnPrimary} onClick={() => setScreen(2)}>
                下一步
              </button>
            </div>
          </div>
        ) : null}

        {screen === 2 ? (
          <div>
            <div className="mb-3 text-sm font-semibold text-slate-800">严格判据</div>
            <div className="space-y-2">
              {CRITERIA.map((c) => (
                <label
                  key={c.key}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 px-4 py-3 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-klein-600"
                    checked={abc[c.key]}
                    onChange={(e) => setAbc({ ...abc, [c.key]: e.target.checked })}
                  />
                  <span>
                    <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded bg-slate-100 text-xs font-semibold text-slate-600">
                      {c.label}
                    </span>
                    <span className="text-sm text-slate-800">{c.text}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="mt-4 rounded-md bg-slate-50 px-4 py-3 text-xs text-slate-600">
              系统建议：
              <span className="ml-1 font-semibold text-slate-900">
                「{rules.classes.find((c) => c.code === recommended)?.label ?? recommended}」
              </span>
              {anyAbc ? '（严格判据已命中）' : '（严格判据均未命中）'}
            </div>

            <div className="mt-6 flex justify-between">
              <button className={btnGhost} onClick={() => setScreen(1)}>
                上一步
              </button>
              <button className={btnPrimary} onClick={() => setScreen(3)}>
                下一步
              </button>
            </div>
          </div>
        ) : null}

        {screen === 3 ? (
          <div>
            <div className="mb-3 text-sm font-semibold text-slate-800">定级</div>

            <div className="grid gap-3 sm:grid-cols-3">
              {rules.classes.map((c) => {
                const disabled = c.code === looseCode && looseBlocked;
                const activeCls = (cls || recommended) === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    disabled={disabled}
                    onClick={() => setCls(c.code)}
                    className={`rounded-md border px-4 py-3 text-left text-sm transition ${
                      activeCls
                        ? 'border-klein-400 bg-klein-50 text-klein-900 ring-1 ring-klein-200'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
                  >
                    <div className="font-semibold">
                      {c.label}
                      {c.code === recommended ? (
                        <span className="ml-1.5 rounded bg-white px-1 text-xs text-klein-600">判据建议</span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {rules.chainLengths[c.code] ?? 0} 步审批
                      {rules.chainRoles[c.code]?.length
                        ? `：${rules.chainRoles[c.code].join(' → ')}`
                        : ''}
                    </div>
                  </button>
                );
              })}
            </div>

            {looseBlocked ? (
              <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
                {critical
                  ? `关键件 / 重要件应定为「${strictLabel}」，不可改级。`
                  : `严格判据已命中，不可定为「${looseLabel}」。`}
              </div>
            ) : null}

            {rules.switches.classReason && (cls || recommended) !== recommended ? (
              <div className="mt-3">
                <label className={labelCls}>改级理由 *</label>
                <input
                  className={inputCls}
                  value={classReason}
                  onChange={(e) => setClassReason(e.target.value)}
                  placeholder="说明与判据建议不一致的原因"
                />
              </div>
            ) : null}

            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-800">影响分析（{rules.impacts.length} 项）</div>
                <div className={`text-xs ${impactDone ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {impactDone ? '已完成' : `未完成 ${missingImpact.length} 项`}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {rules.impacts.map((item) => (
                  <div key={item.key} className="rounded-md border border-slate-200 px-3 py-2">
                    <div className="mb-1.5 text-xs font-medium text-slate-700">{item.label}</div>
                    <div className="flex gap-1">
                      {IMPACT_VALUES.map((v) => (
                        <button
                          key={v.value}
                          type="button"
                          onClick={() => setImpact({ ...impact, [item.key]: v.value })}
                          className={optionBtn(impact[item.key] === v.value)}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {wipYes && rules.switches.wipAction ? (
                <div className="mt-3">
                  <label className={labelCls}>在制品处理意见 *</label>
                  <input
                    className={inputCls}
                    value={wipAction}
                    onChange={(e) => setWipAction(e.target.value)}
                    placeholder="例：在制品 3 台，拆解回用旧件"
                  />
                </div>
              ) : null}
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="mb-3 text-sm font-semibold text-slate-800">落库方式</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>目标版本{anyF3 ? '' : ' *'}</label>
                  <input
                    className={inputCls}
                    value={toRev}
                    onChange={(e) => setToRev(e.target.value)}
                    placeholder={ci.rev.startsWith('V') ? 'V1.2' : 'B'}
                  />
                </div>
                <div>
                  <label className={labelCls}>新件号{anyF3 && rules.switches.threeFNewPn ? ' *' : ''}</label>
                  <input
                    className={inputCls}
                    value={newPn}
                    onChange={(e) => setNewPn(e.target.value)}
                    placeholder={`${rules.ident.pn_prefix || rules.ident.model_code}${rules.ident.pn_sep}XXX${rules.ident.pn_sep}001A`}
                  />
                </div>
              </div>
            </div>

            {err ? (
              <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
                {err}
              </div>
            ) : null}

            <div className="mt-6 flex justify-between">
              <button className={btnGhost} onClick={() => setScreen(2)}>
                上一步
              </button>
              <button className={btnPrimary} onClick={submit} disabled={busy}>
                {busy ? '提交中…' : '提交'}
              </button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
