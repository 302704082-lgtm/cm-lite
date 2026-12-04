'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, Card, Empty, btnGhost, btnPrimary, inputCls, inputInlineCls, labelCls } from './ui';

interface Step {
  scene: string;
  step_no: number;
  step_name: string;
  form_code: string;
  role_label: string;
  gate: number;
  enabled: number;
  note: string;
}
interface Field {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'date' | 'select';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}
interface Tpl {
  id: number;
  code: string;
  name: string;
  scene: string;
  status: string;
  requires_items: number;
  note: string;
  fields: Field[];
  checks: { key: string; label: string }[];
  signoffs: { step_no: number; step_name: string; role_label: string }[];
}

const cell =
  'h-7 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 outline-none transition focus:border-klein-600 focus:ring-2 focus:ring-klein-600/20';
const smBtn = btnGhost + ' !h-7 !px-2.5 !text-xs';
const addLink = 'text-xs font-medium text-klein-600 hover:text-klein-800';
const delBtn = 'text-xs text-slate-400 hover:text-rose-600';
const th = 'px-2 py-2 text-left text-xs font-medium text-slate-500';
const thHead = 'border-b border-slate-200 bg-slate-50';

export default function FlowsEditor({
  initialScenes,
  initialSteps,
  initialTemplates,
}: {
  initialScenes: string[];
  initialSteps: Step[];
  initialTemplates: Tpl[];
}) {
  const router = useRouter();
  const [scenes, setScenes] = useState(initialScenes);
  const [steps, setSteps] = useState(initialSteps);
  const [templates, setTemplates] = useState(initialTemplates);
  const [scene, setScene] = useState(initialScenes[0] ?? '');
  const [code, setCode] = useState(initialTemplates[0]?.code ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [newScene, setNewScene] = useState('');
  const [newTpl, setNewTpl] = useState({ code: '', name: '', scene: '' });

  const curSteps = steps.filter((s) => s.scene === scene);
  const tpl = templates.find((t) => t.code === code);

  async function post(body: unknown, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ type: 'err', text: `${res.status} · ${d.error}` });
        return false;
      }
      setMsg({ type: 'ok', text: okText });
      router.refresh();
      return true;
    } catch {
      setMsg({ type: 'err', text: '网络异常，请重试' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function setStep(i: number, patch: Partial<Step>) {
    const globalIdx = steps.findIndex((s) => s === curSteps[i]);
    const next = steps.slice();
    next[globalIdx] = { ...next[globalIdx], ...patch };
    setSteps(next);
  }
  function delStep(i: number) {
    const target = curSteps[i];
    setSteps(steps.filter((s) => s !== target));
  }
  function addStep() {
    setSteps([
      ...steps,
      {
        scene,
        step_no: curSteps.length + 1,
        step_name: '',
        form_code: '',
        role_label: '',
        gate: 0,
        enabled: 1,
        note: '',
      },
    ]);
  }
  function saveFlow() {
    void post(
      { action: 'save_flow', scene, steps: curSteps.map((s, i) => ({ ...s, step_no: i + 1 })) },
      `流程「${scene}」已保存（${curSteps.length} 步）`,
    );
  }

  function patchTpl(patch: Partial<Tpl>) {
    setTemplates(templates.map((t) => (t.code === code ? { ...t, ...patch } : t)));
  }
  function saveTpl() {
    if (!tpl) return;
    void post(
      {
        action: 'save_template',
        code: tpl.code,
        name: tpl.name,
        scene: tpl.scene,
        note: tpl.note,
        requires_items: tpl.requires_items,
        fields: tpl.fields,
        checks: tpl.checks,
        signoffs: tpl.signoffs,
      },
      `表单模板「${tpl.name}」已保存`,
    );
  }
  async function toggleTpl() {
    if (!tpl) return;
    const status = tpl.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE';
    const ok = await post(
      { action: 'toggle_template', code: tpl.code, status },
      `模板已${status === 'ACTIVE' ? '启用' : '停用'}`,
    );
    if (ok) patchTpl({ status });
  }
  function addTemplate() {
    if (!newTpl.code.trim() || !newTpl.name.trim()) {
      setMsg({ type: 'err', text: '请填写代号与名称' });
      return;
    }
    const t: Tpl = {
      id: 0,
      code: newTpl.code.trim(),
      name: newTpl.name.trim(),
      scene: newTpl.scene.trim() || newTpl.code.trim(),
      status: 'ACTIVE',
      requires_items: 0,
      note: '',
      fields: [{ key: 'f1', label: '说明', kind: 'text', required: true, placeholder: '' }],
      checks: [{ key: 'c1', label: '检查项一' }],
      signoffs: [{ step_no: 1, step_name: '申请', role_label: '设计工程师' }],
    };
    void (async () => {
      const ok = await post(
        {
          action: 'save_template',
          ...t,
          fields: t.fields,
          checks: t.checks,
          signoffs: t.signoffs,
        },
        `已新增模板「${t.name}」`,
      );
      if (ok) {
        setTemplates([...templates, t]);
        setCode(t.code);
        setNewTpl({ code: '', name: '', scene: '' });
      }
    })();
  }

  return (
    <div className="space-y-4">
      {msg ? (
        <div className={`rounded-md border px-4 py-2.5 text-xs ${msg.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
          {msg.text}
        </div>
      ) : null}

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-800">流程步骤</div>
          <div className="flex items-center gap-2">
            <select className={inputInlineCls} value={scene} onChange={(e) => setScene(e.target.value)}>
              {scenes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              className={inputInlineCls}
              style={{ width: 140 }}
              placeholder="新场景代号"
              value={newScene}
              onChange={(e) => setNewScene(e.target.value)}
            />
            <button
              className={smBtn}
              onClick={() =>
                void (async () => {
                  if (!newScene.trim()) return;
                  const ok = await post({ action: 'add_scene', scene: newScene.trim() }, `已新增流程「${newScene.trim()}」`);
                  if (ok) {
                    setScenes([...scenes, newScene.trim()]);
                    setScene(newScene.trim());
                    setSteps([
                      ...steps,
                      { scene: newScene.trim(), step_no: 1, step_name: '提交申请', form_code: '', role_label: '设计工程师', gate: 1, enabled: 1, note: '' },
                    ]);
                    setNewScene('');
                  }
                })()
              }
              disabled={busy}
            >
              新增场景
            </button>
          </div>
        </div>

        {curSteps.length === 0 ? (
          <Empty>该流程暂无步骤</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-xs">
              <thead>
                <tr className={thHead}>
                  <th className={`w-12 ${th}`}>步</th>
                  <th className={th}>环节名称</th>
                  <th className={`w-52 ${th}`}>表单</th>
                  <th className={`w-36 ${th}`}>签署岗位</th>
                  <th className={`w-20 ${th} text-center`}>闸门</th>
                  <th className={`w-20 ${th} text-center`}>启用</th>
                  <th className={`w-14 ${th}`}></th>
                </tr>
              </thead>
              <tbody>
                {curSteps.map((s, i) => (
                  <tr key={`${s.scene}-${i}`} className="border-b border-slate-100">
                    <td className="px-2 py-1.5 text-slate-500">{i + 1}</td>
                    <td className="px-2 py-1.5">
                      <input className={cell} value={s.step_name} onChange={(e) => setStep(i, { step_name: e.target.value })} placeholder="环节名称" />
                    </td>
                    <td className="px-2 py-1.5">
                      <select className={cell} value={s.form_code} onChange={(e) => setStep(i, { form_code: e.target.value })}>
                        <option value="">（不出单）</option>
                        {templates.map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input className={cell} value={s.role_label} onChange={(e) => setStep(i, { role_label: e.target.value })} placeholder="岗位" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" className="accent-klein-600" checked={!!s.gate} onChange={(e) => setStep(i, { gate: e.target.checked ? 1 : 0 })} />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" className="accent-klein-600" checked={!!s.enabled} onChange={(e) => setStep(i, { enabled: e.target.checked ? 1 : 0 })} />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button className={delBtn} onClick={() => delStep(i)}>
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 flex items-center justify-between">
          <button className={smBtn} onClick={addStep}>
            新增步骤
          </button>
          <button className={btnPrimary} onClick={saveFlow} disabled={busy || !scene}>
            {busy ? '处理中…' : '保存'}
          </button>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-800">表单模板</div>
          <select className={inputInlineCls} value={code} onChange={(e) => setCode(e.target.value)}>
            {templates.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}（{t.code}）
              </option>
            ))}
          </select>
        </div>

        {!tpl ? (
          <Empty>暂无模板</Empty>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>单据名称</label>
                <input className={inputCls} value={tpl.name} onChange={(e) => patchTpl({ name: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>场景代号</label>
                <input className={inputCls} value={tpl.scene} onChange={(e) => patchTpl({ scene: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>说明</label>
                <input className={inputCls} value={tpl.note} onChange={(e) => patchTpl({ note: e.target.value })} />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">字段</span>
                <button
                  className={addLink}
                  onClick={() => patchTpl({ fields: [...tpl.fields, { key: `f${tpl.fields.length + 1}`, label: '新字段', kind: 'text', required: false, placeholder: '' }] })}
                >
                  新增字段
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-xs">
                  <thead>
                    <tr className={thHead}>
                      <th className={`w-32 ${th}`}>键</th>
                      <th className={th}>名称</th>
                      <th className={`w-28 ${th}`}>类型</th>
                      <th className={`w-16 ${th} text-center`}>必填</th>
                      <th className={`w-12 ${th}`}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {tpl.fields.map((f, i) => (
                      <tr key={i} className="border-b border-slate-100">
                        <td className="px-1 py-1"><input className={cell} value={f.key} onChange={(e) => { const n = tpl.fields.slice(); n[i] = { ...f, key: e.target.value }; patchTpl({ fields: n }); }} /></td>
                        <td className="px-1 py-1"><input className={cell} value={f.label} onChange={(e) => { const n = tpl.fields.slice(); n[i] = { ...f, label: e.target.value }; patchTpl({ fields: n }); }} /></td>
                        <td className="px-1 py-1">
                          <select className={cell} value={f.kind} onChange={(e) => { const n = tpl.fields.slice(); n[i] = { ...f, kind: e.target.value as Field['kind'] }; patchTpl({ fields: n }); }}>
                            <option value="text">单行</option><option value="textarea">多行</option><option value="date">日期</option><option value="select">下拉</option>
                          </select>
                        </td>
                        <td className="px-1 py-1 text-center">
                          <input type="checkbox" className="accent-klein-600" checked={!!f.required} onChange={(e) => { const n = tpl.fields.slice(); n[i] = { ...f, required: e.target.checked }; patchTpl({ fields: n }); }} />
                        </td>
                        <td className="px-1 py-1 text-center"><button className={delBtn} onClick={() => patchTpl({ fields: tpl.fields.filter((_, x) => x !== i) })}>删除</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">检查单</span>
                <button className={addLink} onClick={() => patchTpl({ checks: [...tpl.checks, { key: `c${tpl.checks.length + 1}`, label: '新检查项' }] })}>新增检查项</button>
              </div>
              {tpl.checks.map((c, i) => (
                <div key={i} className="mb-1 flex items-center gap-2">
                  <input className={cell + ' !w-28'} value={c.key} onChange={(e) => { const n = tpl.checks.slice(); n[i] = { ...c, key: e.target.value }; patchTpl({ checks: n }); }} />
                  <input className={cell} value={c.label} onChange={(e) => { const n = tpl.checks.slice(); n[i] = { ...c, label: e.target.value }; patchTpl({ checks: n }); }} />
                  <button className={delBtn} onClick={() => patchTpl({ checks: tpl.checks.filter((_, x) => x !== i) })}>删除</button>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">签署顺序</span>
                <button className={addLink} onClick={() => patchTpl({ signoffs: [...tpl.signoffs, { step_no: tpl.signoffs.length + 1, step_name: '新环节', role_label: '设计工程师' }] })}>新增签署</button>
              </div>
              {tpl.signoffs.map((s, i) => (
                <div key={i} className="mb-1 flex items-center gap-2">
                  <span className="w-6 text-xs text-slate-500">{i + 1}</span>
                  <input className={cell + ' !w-40'} value={s.step_name} onChange={(e) => { const n = tpl.signoffs.slice(); n[i] = { ...s, step_name: e.target.value }; patchTpl({ signoffs: n }); }} />
                  <input className={cell + ' !w-52'} value={s.role_label} onChange={(e) => { const n = tpl.signoffs.slice(); n[i] = { ...s, role_label: e.target.value }; patchTpl({ signoffs: n }); }} />
                  <button className={delBtn} onClick={() => patchTpl({ signoffs: tpl.signoffs.filter((_, x) => x !== i) })}>删除</button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2">
                <Badge tone={tpl.status === 'ACTIVE' ? 'green' : 'gray'}>{tpl.status === 'ACTIVE' ? '已启用' : '已停用'}</Badge>
                <button className={smBtn} onClick={() => void toggleTpl()} disabled={busy}>
                  {tpl.status === 'ACTIVE' ? '停用' : '启用'}
                </button>
              </div>
              <button className={btnPrimary} onClick={saveTpl} disabled={busy}>
                {busy ? '处理中…' : '保存'}
              </button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3 text-sm font-semibold text-slate-800">新增表单模板</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={labelCls}>代号 *</label><input className={inputCls} value={newTpl.code} onChange={(e) => setNewTpl({ ...newTpl, code: e.target.value })} placeholder="MY_FORM" /></div>
          <div><label className={labelCls}>名称 *</label><input className={inputCls} value={newTpl.name} onChange={(e) => setNewTpl({ ...newTpl, name: e.target.value })} placeholder="设计评审单" /></div>
          <div><label className={labelCls}>场景代号</label><input className={inputCls} value={newTpl.scene} onChange={(e) => setNewTpl({ ...newTpl, scene: e.target.value })} placeholder="留空则同代号" /></div>
        </div>
        <div className="mt-3 flex justify-end">
          <button className={btnGhost} onClick={addTemplate} disabled={busy}>新增</button>
        </div>
      </Card>
    </div>
  );
}
