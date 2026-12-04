'use client';

import { useMemo, useState } from 'react';
import { Badge, Card, CardHead, btnDanger, btnGhost, btnPrimary, Empty, inputCls } from '@/components/ui';
import {
  SECTIONS,
  type PreviewResult,
  type ProfileStep,
} from '@/lib/rule-config';

function splitList(v: string | undefined): string[] {
  return (v ?? '')
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function RulesForm({
  initialValues,
  initialSteps,
  initialBlank,
  initialActive,
}: {
  initialValues: Record<string, string>;
  initialSteps: ProfileStep[];
  initialBlank: boolean;
  initialActive?: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [steps, setSteps] = useState<ProfileStep[]>(initialSteps);
  const [busy, setBusy] = useState<'save' | 'preview' | 'activate' | null>(null);
  const [active, setActive] = useState(!!initialActive);
  const [msg, setMsg] = useState<string>(initialBlank ? '尚未填写' : '已载入草稿');
  const [result, setResult] = useState<PreviewResult | null>(null);

  const classes = useMemo(() => splitList(values.class_codes), [values.class_codes]);
  const labels = useMemo(() => splitList(values.class_labels), [values.class_labels]);
  const roles = useMemo(() => splitList(values.roles), [values.roles]);

  function set(key: string, val: string) {
    setValues((prev) => ({ ...prev, [key]: val }));
  }

  function stepsOf(cls: string) {
    return steps.filter((s) => s.class_code === cls).sort((a, b) => a.step_no - b.step_no);
  }

  function addStep(cls: string) {
    const next = Math.max(0, ...stepsOf(cls).map((s) => s.step_no)) + 1;
    setSteps((prev) => [
      ...prev,
      { class_code: cls, step_no: next, step_name: '', role_code: roles[0] ?? '' },
    ]);
  }

  function updateStep(cls: string, no: number, patch: Partial<ProfileStep>) {
    setSteps((prev) =>
      prev.map((s) => (s.class_code === cls && s.step_no === no ? { ...s, ...patch } : s)),
    );
  }

  function removeStep(cls: string, no: number) {
    const kept = steps
      .filter((s) => !(s.class_code === cls && s.step_no === no))
      .sort((a, b) => a.step_no - b.step_no);
    let n = 1;
    for (const s of kept) {
      if (s.class_code === cls) s.step_no = n++;
    }
    setSteps(kept);
  }

  async function save() {
    setBusy('save');
    setMsg('保存中…');
    try {
      const r = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values, steps }),
      });
      const j = await r.json();
      setMsg(j.error ? `保存失败：${j.error}` : `草稿已保存（${j.filled} 项，${steps.length} 条步骤）`);
    } catch (e) {
      setMsg(`保存失败：${e instanceof Error ? e.message : '网络异常'}`);
    } finally {
      setBusy(null);
    }
  }

  async function runPreview() {
    setBusy('preview');
    setResult(null);
    setMsg('校验中…');
    try {
      const r = await fetch('/api/rules/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values, steps }),
      });
      const j = (await r.json()) as PreviewResult;
      setResult(j);
      setMsg(j.ok ? '校验通过' : '校验未通过');
    } catch (e) {
      setMsg(`校验失败：${e instanceof Error ? e.message : '网络异常'}`);
    } finally {
      setBusy(null);
    }
  }

  /** 启用：先保存、再校验、通过后接入主流程 */
  async function toggleActive() {
    setBusy('activate');
    setMsg(active ? '停用中…' : '启用中…');
    try {
      if (!active) {
        const s = await fetch('/api/rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values, steps }),
        });
        const sj = await s.json();
        if (sj.error) { setMsg(`保存失败：${sj.error}`); return; }
      }
      const r = await fetch('/api/rules/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activate: !active }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(`${r.status} · ${j.error}`);
        return;
      }
      setActive(j.active);
      setMsg(j.active ? `已启用「${j.name}」` : '已停用，恢复内置默认规则');
    } catch (e) {
      setMsg(`操作失败：${e instanceof Error ? e.message : '网络异常'}`);
    } finally {
      setBusy(null);
    }
  }

  function clearAll() {
    setValues({});
    setSteps([]);
    setResult(null);
    setMsg('已清空（未保存）');
  }

  return (
    <div className="space-y-4">
      {/* 操作栏吸顶 */}
      <Card className="sticky top-12 z-10 border-slate-200 bg-white/95 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-[13px] text-slate-700">{msg}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={btnGhost} onClick={clearAll} disabled={busy !== null}>
              清空
            </button>
            <button className={btnGhost} onClick={save} disabled={busy !== null}>
              {busy === 'save' ? '保存中…' : '保存草稿'}
            </button>
            <button className={btnGhost} onClick={runPreview} disabled={busy !== null}>
              {busy === 'preview' ? '校验中…' : '校验'}
            </button>
            <button
              className={active ? btnGhost : btnPrimary}
              onClick={toggleActive}
              disabled={busy !== null}
            >
              {busy === 'activate' ? '处理中…' : active ? '停用' : '启用'}
            </button>
          </div>
        </div>
      </Card>

      {SECTIONS.map((sec) => (
        <Card key={sec.key}>
          <CardHead title={sec.title} />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {sec.fields.map((f) => (
              <div key={f.key}>
                <label className="text-xs font-medium text-slate-700" htmlFor={`f_${f.key}`} title={f.hint || undefined}>
                  {f.label}
                  {f.required ? <span className="ml-1 text-rose-500">*</span> : null}
                </label>
                <div className="mt-1.5">
                  {f.kind === 'switch' ? (
                    <select
                      id={`f_${f.key}`}
                      className={inputCls}
                      value={values[f.key] ?? ''}
                      onChange={(e) => set(f.key, e.target.value)}
                    >
                      <option value="">（未设置）</option>
                      <option value="是">是</option>
                      <option value="否">否</option>
                    </select>
                  ) : (
                    <input
                      id={`f_${f.key}`}
                      className={inputCls}
                      type={f.kind === 'number' ? 'number' : 'text'}
                      placeholder={f.suggestion || f.placeholder}
                      value={values[f.key] ?? ''}
                      onChange={(e) => set(f.key, e.target.value)}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}

      <Card padded={false}>
        <CardHead title="审批步骤" />
        {classes.length === 0 ? (
          <div className="p-4">
            <Empty>请先填写更改类别代号</Empty>
          </div>
        ) : (
          <div className="space-y-3 p-4">
            {classes.map((cls, i) => (
              <div key={cls} className="rounded-md border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <Badge tone="indigo">{cls}</Badge>
                    <span>{labels[i] ?? '（未命名）'}</span>
                    <span className="text-xs font-normal text-slate-500">{stepsOf(cls).length} 步</span>
                  </div>
                  <button
                    className={btnGhost + ' !h-7 !px-2.5 !text-xs'}
                    onClick={() => addStep(cls)}
                  >
                    新增步骤
                  </button>
                </div>
                {stepsOf(cls).length === 0 ? (
                  <div className="px-3 py-3 text-xs text-slate-500">暂无步骤</div>
                ) : (
                  <div className="space-y-2 p-3">
                    {stepsOf(cls).map((s) => (
                      <div key={s.step_no} className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-1 text-xs text-slate-500">{s.step_no}</div>
                        <input
                          className={`${inputCls} col-span-6`}
                          placeholder="步骤名称"
                          value={s.step_name}
                          onChange={(e) => updateStep(cls, s.step_no, { step_name: e.target.value })}
                        />
                        <select
                          className={`${inputCls} col-span-4`}
                          value={s.role_code}
                          onChange={(e) => updateStep(cls, s.step_no, { role_code: e.target.value })}
                        >
                          <option value="">请选择角色</option>
                          {(roles.length ? roles : ['设计', '构型', '质量', '适航']).map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                          {roles.length > 0 && s.role_code && !roles.includes(s.role_code) ? (
                            <option value={s.role_code}>{s.role_code}（不在清单中）</option>
                          ) : null}
                        </select>
                        <button
                          className={btnDanger + ' col-span-1 !px-0'}
                          onClick={() => removeStep(cls, s.step_no)}
                          title="删除此步骤"
                        >
                          删除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {result ? (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="text-sm font-semibold text-slate-800">校验结果</div>
            <Badge tone={result.ok ? 'green' : 'red'}>{result.ok ? '通过' : '未通过'}</Badge>
          </div>
          <div className="mb-4 rounded-md bg-slate-50 px-4 py-3 text-[13px] leading-6 text-slate-700">
            {result.summary}
          </div>

          {result.missing.length > 0 ? (
            <div className="mb-4">
              <div className="mb-1.5 text-xs font-semibold text-rose-700">缺项</div>
              <ul className="list-inside list-disc space-y-1 text-xs text-rose-700">
                {result.missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {result.warnings.length > 0 ? (
            <div className="mb-4">
              <div className="mb-1.5 text-xs font-semibold text-amber-700">提醒</div>
              <ul className="list-inside list-disc space-y-1 text-xs text-amber-700">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-700">件号示例</div>
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-klein-700">
                {result.sample_pn ?? '未配置件号规则'}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-700">证据包目录（{result.evidence.length}）</div>
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs leading-6 text-slate-600">
                {result.evidence.length ? result.evidence.join(' / ') : '无'}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 text-xs font-semibold text-slate-700">审批链</div>
            <div className="space-y-2">
              {result.chains.map((c) => (
                <div key={c.cls} className="rounded-md border border-slate-200 px-3 py-2">
                  <div className="mb-1 text-xs font-medium text-slate-800">
                    {c.cls} · {c.label}
                  </div>
                  {c.steps.length ? (
                    <div className="text-xs leading-6 text-slate-600">{c.steps.join('　→　')}</div>
                  ) : (
                    <div className="text-xs text-rose-600">未配置步骤</div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 text-xs font-semibold text-slate-700">影响分析项（{result.impact.length}）</div>
            <div className="text-xs leading-6 text-slate-600">
              {result.impact.length ? result.impact.join('、') : '无'}
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
