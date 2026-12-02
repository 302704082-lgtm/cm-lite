'use client';

import { useState } from 'react';
import { btnGhost, btnPrimary } from './ui';

const BASELINE_STATUS: Record<string, string> = { FROZEN: '已冻结', DRAFT: '草稿' };

export default function ExportPanel({
  baselines,
  ruleName,
  evidenceTitle,
  evidenceCount,
}: {
  baselines: { id: number; code: string; name: string; model: string; status?: string; items?: number }[];
  ruleName?: string;
  evidenceTitle?: string;
  evidenceCount?: number;
}) {
  const [id, setId] = useState<number | ''>(baselines[0]?.id ?? '');
  const qs = id ? `?baselineId=${id}` : '';
  const disabled = !id;
  const ghost = btnGhost + (disabled ? ' pointer-events-none opacity-50' : '');

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600">选择机型与基线</label>
          <select
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
          下载一览表（Excel 表格文件）
        </a>
        <a href={`/api/export${qs}${qs ? '&' : '?'}mode=history`} className={ghost} target="_blank" rel="noreferrer">
          打印一览表（带版本履历）
        </a>
        <a href={`/api/evidence${qs}`} className={btnPrimary + (disabled ? ' pointer-events-none opacity-50' : '')} download>
          下载证据包（整套材料 · 可打印成 PDF）
        </a>
      </div>
      <p className="mt-2.5 text-xs text-slate-500">
        证据包按「{ruleName ?? '内置默认规则'}」的 {evidenceCount ?? 0} 份材料清单自动汇编。
        <a href="/app/help#evidence" className="ml-1 text-indigo-600 hover:text-indigo-800">三个出口有什么区别？</a>
      </p>
    </div>
  );
}
