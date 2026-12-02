import type { HelpTopic } from '@/lib/platform';

type Block = HelpTopic['body'][number];

function Figure({ fig }: { fig: string }) {
  if (fig !== 'chain') return null;
  const steps = [
    { code: 'PR', name: '问题报告' },
    { code: 'ECR', name: '变更申请' },
    { code: 'CR', name: '变更' },
    { code: 'AR', name: '验证' },
    { code: 'ECN', name: '变更通知' },
  ];
  return (
    <div className="my-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <div className="mb-3 text-[11px] font-medium text-slate-500">示意图 · 一条变更的主线</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {steps.map((s, i) => (
          <div key={s.code} className="flex items-center gap-1.5">
            <div className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-center shadow-sm">
              <div className="font-mono text-[11px] font-semibold text-indigo-600">{s.code}</div>
              <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-700">{s.name}</div>
            </div>
            {i < steps.length - 1 ? (
              <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true" className="text-slate-400">
                <path d="M0 5h13M10 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-amber-400" />会议纪要可挂在评审 / 发布节点</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />每一步自动进追溯台账与证据包</span>
      </div>
    </div>
  );
}

export default function HelpViewer({ body }: { body: Block[] }) {
  return (
    <div className="space-y-4">
      {body.map((b, i) => {
        if (b.type === 'text') {
          return <p key={i} className="text-sm leading-7 text-slate-600">{b.text}</p>;
        }
        if (b.type === 'steps') {
          return (
            <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              {b.title ? <div className="mb-3 text-xs font-semibold text-slate-700">{b.title}</div> : null}
              <ol className="space-y-2">
                {(b.items ?? []).map((item, n) => (
                  <li key={n} className="flex gap-3 text-sm text-slate-600">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-medium text-indigo-700">{n + 1}</span>
                    <span className="leading-6">{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          );
        }
        if (b.type === 'table') {
          return (
            <div key={i} className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50">
                  <tr>{(b.headers ?? []).map((h, n) => (
                    <th key={n} className="border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold text-slate-600">{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {(b.rows ?? []).map((r, n) => (
                    <tr key={n} className="hover:bg-slate-50">
                      {r.map((c, m) => (
                        <td key={m} className={`border-b border-slate-100 px-3 py-2 text-slate-600 ${m === 0 ? 'font-mono text-xs text-indigo-600' : ''}`}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === 'figure') return <Figure key={i} fig={b.fig ?? ''} />;
        return null;
      })}
    </div>
  );
}
