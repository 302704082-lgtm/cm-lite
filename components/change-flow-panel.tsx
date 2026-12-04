'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, btnGhost } from './ui';

interface Step {
  step_no: number;
  step_name: string;
  form_code: string;
  role_label: string;
  gate: number;
}
interface Form {
  id: number;
  code: string;
  scene: string;
  status: string;
  title: string;
}

const ST: Record<string, { text: string; tone: 'gray' | 'green' | 'amber' | 'red' }> = {
  DRAFT: { text: '草稿', tone: 'gray' },
  SUBMITTED: { text: '待签署', tone: 'amber' },
  APPROVED: { text: '已批准', tone: 'green' },
  REJECTED: { text: '已驳回', tone: 'red' },
};

/** 变更单上的「流程步骤与表单」：显示流程配置里定义的每一步和该步的表单 */
export default function ChangeFlowPanel({
  changeId,
  steps,
  forms,
}: {
  changeId: number;
  steps: Step[];
  forms: Form[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function createForm(formCode: string, stepNo: number) {
    setBusy(stepNo);
    setErr(null);
    try {
      const res = await fetch(`/api/changes/${changeId}/form`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formCode }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(`${res.status} · ${d.error}`);
        return;
      }
      router.push(`/app/forms/${d.id}`);
    } catch {
      setErr('网络异常，请重试');
    } finally {
      setBusy(null);
    }
  }

  if (steps.length === 0) {
    return (
      <div className="p-4 text-xs text-slate-500">
        未配置流程步骤，请到 <Link href="/app/flows" className="font-medium text-klein-600">流程配置</Link> 添加。
      </div>
    );
  }

  return (
    <div className="p-4">
      <ol className="space-y-2">
        {steps.map((s) => {
          const related = forms.filter((f) => f.scene === s.form_code);
          const approved = related.find((f) => f.status === 'APPROVED');
          return (
            <li key={s.step_no} className="rounded-md border border-slate-200 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-800">
                  {s.step_no}. {s.step_name}
                </div>
                <div className="flex items-center gap-1.5">
                  {s.gate ? <Badge tone="amber">闸门</Badge> : null}
                  {approved ? <Badge tone="green">已批准</Badge> : related.length ? <Badge tone="amber">待签</Badge> : <Badge tone="gray">未出单</Badge>}
                </div>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.form_code ? `表单：${s.form_code}　·　` : ''}岗位：{s.role_label || '—'}
              </div>
              {related.length ? (
                <div className="mt-1.5 space-y-1">
                  {related.map((f) => {
                    const st = ST[f.status] ?? { text: f.status, tone: 'gray' as const };
                    return (
                      <div key={f.id} className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-slate-500">{f.code}</span>
                        <Badge tone={st.tone}>{st.text}</Badge>
                        <Link href={`/app/forms/${f.id}`} className="font-medium text-klein-600 hover:text-klein-800">打开</Link>
                        <a href={`/api/forms/${f.id}?format=html`} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-slate-700">打印</a>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {s.form_code && !approved ? (
                <button
                  className={btnGhost + ' mt-2 !h-7 !px-2 !text-xs'}
                  onClick={() => void createForm(s.form_code, s.step_no)}
                  disabled={busy !== null}
                >
                  {busy === s.step_no ? '创建中…' : '创建表单'}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {err ? <div className="mt-2 text-xs text-rose-600">{err}</div> : null}
    </div>
  );
}
