import Link from 'next/link';
import type { ReactNode } from 'react';

export function Card({
  children,
  className = '',
  padded = true,
  id,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={`rounded-lg border border-slate-200 bg-white ${padded ? 'p-4' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

/** 卡片标题行：标题在左，附加信息 / 操作在右，下边一条分隔线 */
export function CardHead({ title, right }: { title: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  desc,
  actions,
}: {
  title: string;
  desc?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold leading-7 text-slate-900">{title}</h1>
        {desc ? <p className="mt-0.5 text-xs text-slate-500">{desc}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

const TONES: Record<string, string> = {
  gray: 'bg-slate-100 text-slate-600 ring-slate-200/80',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  indigo: 'bg-klein-50 text-klein-700 ring-klein-200',
};

export function Badge({
  tone = 'gray',
  children,
}: {
  tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue' | 'indigo';
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export const btnPrimary =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-klein-600 px-3 text-[13px] font-medium text-white transition hover:bg-klein-500 disabled:cursor-not-allowed disabled:opacity-50';
export const btnGhost =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
export const btnDanger =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-rose-300 bg-white px-3 text-[13px] font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50';
const fieldBase =
  'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-500 focus:border-klein-600 focus:ring-2 focus:ring-klein-600/20';
export const inputCls = `min-h-8 w-full ${fieldBase}`;
/** 行内输入 / 下拉：不占满整行 */
export const inputInlineCls = `h-8 ${fieldBase}`;
/** 输入区面板：浅克莱因蓝底，与白色数据表区分 */
export const panelCls = 'rounded-lg border border-klein-200 bg-klein-50/50 p-4';
export const labelCls = 'mb-1 block text-xs font-medium text-slate-600';

export function Th({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={`whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-500 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = '', title, colSpan }: { children?: ReactNode; className?: string; title?: string; colSpan?: number }) {
  return (
    <td title={title} colSpan={colSpan} className={`border-b border-slate-100 px-3 py-2 text-[13px] text-slate-700 ${className}`}>
      {children}
    </td>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 py-8 text-center text-[13px] text-slate-400">{children}</div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="tnum mt-1 text-2xl font-semibold leading-8 text-slate-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-400">{hint}</div> : null}
    </Card>
  );
}

export function LinkBtn({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={btnGhost}>
      {children}
    </Link>
  );
}
