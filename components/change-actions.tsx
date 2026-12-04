'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, btnDanger, btnGhost, btnPrimary, inputCls, labelCls, panelCls } from './ui';

function usePost() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function post(url: string, body?: unknown): Promise<boolean> {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(`${res.status} · ${data.error ?? '请求失败'}`);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setErr('网络异常，请重试');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, err, post, setErr };
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="mt-3 rounded-md border border-rose-200 bg-white px-3 py-2 text-xs leading-5 text-rose-700">{text}</div>
  );
}

/** 签署面板：对所有登录用户可见；不可签时置灰并说明原因，判定仍全在服务端（先 SoD 后角色） */
export function SignPanel({
  changeId,
  stepNo,
  stepName,
  roleLabel,
  myRoleLabel,
  blockReason,
}: {
  changeId: number;
  stepNo: number;
  stepName: string;
  roleLabel: string;
  myRoleLabel: string;
  /** null = 当前账号可签；否则为不可签的原因 */
  blockReason: string | null;
}) {
  const { busy, err, post } = usePost();
  const [comment, setComment] = useState('');
  const canSign = blockReason === null;

  return (
    <div className={panelCls}>
      <div className="mb-1 text-sm font-semibold text-slate-800">
        签署 · 第 {stepNo} 步「{stepName}」
      </div>
      <div className="mb-3 text-xs text-slate-500">
        签署角色：{roleLabel}　当前用户：{myRoleLabel}
      </div>
      <label className={labelCls}>签署意见</label>
      <input
        className={inputCls}
        value={comment}
        disabled={!canSign}
        onChange={(e) => setComment(e.target.value)}
        placeholder="例：接口影响已确认"
      />
      {err ? <ErrorBox text={err} /> : null}
      {blockReason ? <div className="mt-3 text-xs text-slate-500">{blockReason}</div> : null}
      <div className="mt-3 flex gap-2">
        <button
          className={btnPrimary}
          disabled={busy || !canSign}
          onClick={() => post(`/api/changes/${changeId}/sign`, { stepNo, decision: 'APPROVE', comment })}
        >
          {busy ? '提交中…' : '同意'}
        </button>
        <button
          className={btnDanger}
          disabled={busy || !canSign}
          onClick={() => post(`/api/changes/${changeId}/sign`, { stepNo, decision: 'REJECT', comment })}
        >
          驳回
        </button>
      </div>
    </div>
  );
}

/** 执行确认：执行说明 + 验证通过勾选 */
export function ExecutePanel({ changeId }: { changeId: number }) {
  const { busy, err, post } = usePost();
  const [note, setNote] = useState('');
  const [verified, setVerified] = useState(true);

  return (
    <div className={panelCls}>
      <div className="mb-3 text-sm font-semibold text-slate-800">执行确认</div>
      <label className={labelCls}>执行说明 *</label>
      <input
        className={inputCls}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="例：已按新图纸换装并完成验证"
      />
      <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-slate-300 accent-klein-600"
          checked={verified}
          onChange={(e) => setVerified(e.target.checked)}
        />
        验证通过
      </label>
      {err ? <ErrorBox text={err} /> : null}
      <div className="mt-3">
        <button
          className={btnPrimary}
          disabled={busy || !note.trim()}
          onClick={() => post(`/api/changes/${changeId}/execute`, { note, verified })}
        >
          {busy ? '执行中…' : '执行'}
        </button>
      </div>
    </div>
  );
}

export function CloseButton({ changeId }: { changeId: number }) {
  const { busy, err, post } = usePost();
  return (
    <div>
      <button className={btnPrimary} disabled={busy} onClick={() => post(`/api/changes/${changeId}/close`)}>
        {busy ? '处理中…' : '关闭单据'}
      </button>
      {err ? <div className="mt-2 text-xs text-rose-700">{err}</div> : null}
    </div>
  );
}

export function ToCrButton({ prId }: { prId: number }) {
  return (
    <a href={`/app/changes/new?pr=${prId}`} className={btnGhost}>
      进入定级向导
    </a>
  );
}
