'use client';

import { useState } from 'react';
import { btnGhost, btnPrimary, inputInlineCls } from './ui';

const BASELINE_STATUS: Record<string, string> = { FROZEN: '已冻结', DRAFT: '草稿' };

export default function ExportPanel({
  baselines,
}: {
  baselines: { id: number; code: string; name: string; model: string; status?: string; items?: number }[];
}) {
  const [id, setId] = useState<number | ''>(baselines[0]?.id ?? '');
  const qs = id ? `?baselineId=${id}` : '';
  const disabled = !id;
  const ghost = btnGhost + (disabled ? ' pointer-events-none opacity-50' : '');

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label className="mb-1.5 block text-xs font-medium text-slate-600">选择机型与基线</label>
        <select
          className={inputInlineCls + ' min-w-[280px]'}
          value={id}
          onChange={(e) => setId(e.target.value ? Number(e.target.value) : '')}
        >
          {baselines.map((b) => (
            <option key={b.id} value={b.id}>
              {b.model} · {b.code} {b.name}（{b.items ?? 0} 项 · {BASELINE_STATUS[b.status ?? ''] ?? b.status}）
            </option>
          ))}
        </select>
      </div>
      <a href={`/api/export${qs}`} className={ghost} download>
        下载一览表
      </a>
      <a href={`/api/export${qs}${qs ? '&' : '?'}mode=history`} className={ghost} target="_blank" rel="noreferrer">
        打印一览表
      </a>
      <a href={`/api/evidence${qs}`} className={btnPrimary + (disabled ? ' pointer-events-none opacity-50' : '')} download>
        下载证据包
      </a>
    </div>
  );
}
