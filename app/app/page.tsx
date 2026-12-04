import Link from 'next/link';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { getOverview } from '@/lib/queries';
import { ROLE_NAMES } from '@/lib/constants';
import { toCST } from '@/lib/format';
import { Card, Empty, PageHeader, Stat, Badge, Th, Td, CardHead } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const data = await getOverview(user);
  const redCount = data.expiredDeviations.length + data.mismatches.length;

  return (
    <div>
      <PageHeader title="总览" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="构型项" value={data.stats.ciCount} hint="不含已作废" />
        <Stat label="基线" value={data.stats.baselineCount} hint="含草稿与已冻结" />
        <Stat label="进行中变更" value={data.stats.runningChanges} hint="未执行完毕" />
        <Stat
          label="红线预警"
          value={<span className={redCount > 0 ? 'text-rose-600' : undefined}>{redCount}</span>}
          hint="过期偏离 + 文实不符"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card padded={false}>
          <CardHead
            title="待我签署"
            right={<Badge tone={data.todo.length > 0 ? 'amber' : 'gray'}>{data.todo.length} 单</Badge>}
          />
          {data.todo.length === 0 ? (
            <Empty>无待办</Empty>
          ) : (
            <table className="w-full">
              <tbody>
                {data.todo.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <Td className="w-28 font-mono text-xs">{t.code}</Td>
                    <Td>
                      <Link href={`/app/changes/${t.id}`} className="text-slate-800 hover:text-klein-600">
                        {t.title}
                      </Link>
                    </Td>
                    <Td className="w-40 text-xs text-slate-500">
                      第 {t.step_no} 步 · {t.step_name}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card padded={false}>
          <CardHead
            title="红线预警"
            right={<Badge tone={redCount > 0 ? 'red' : 'green'}>{redCount > 0 ? '需处理' : '正常'}</Badge>}
          />
          <div className="divide-y divide-slate-100">
            <div className="px-4 py-3">
              <div className="mb-1.5 text-xs font-medium text-slate-500">
                偏离 / 让步已过期（{data.expiredDeviations.length}）
              </div>
              {data.expiredDeviations.length === 0 ? (
                <div className="text-[13px] text-slate-400">无</div>
              ) : (
                <ul className="space-y-1">
                  {data.expiredDeviations.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700"
                    >
                      <span>
                        {d.kind === 'DEVIATION' ? '偏离' : '让步'} · {d.ci_pn}
                        {d.unit_sn ? ` · ${d.unit_sn}` : ''}
                      </span>
                      <span>有效期至 {toCST(d.expire_at).slice(0, 10)}（已过期）</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="px-4 py-3">
              <div className="mb-1.5 text-xs font-medium text-slate-500">文实不符（{data.mismatches.length}）</div>
              {data.mismatches.length === 0 ? (
                <div className="text-[13px] text-slate-400">实物台账与基线一致</div>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr>
                      <Th className="w-24">整机</Th>
                      <Th>件号</Th>
                      <Th className="w-20">装机</Th>
                      <Th className="w-20">基线</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.mismatches.map((m, i) => (
                      <tr key={`${m.sn}-${m.ci_pn}-${i}`}>
                        <Td className="font-mono text-xs">{m.sn}</Td>
                        <Td className="font-mono text-xs">{m.ci_pn}</Td>
                        <Td className="font-mono text-xs">{m.installed}</Td>
                        <Td className="font-mono text-xs text-rose-600">{m.baseline_rev}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
