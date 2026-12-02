import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSession } from '@/lib/session';
import { getHelpTopics } from '@/lib/platform';
import { Badge, Card, PageHeader } from '@/components/ui';
import HelpViewer from '@/components/help-viewer';

export const dynamic = 'force-dynamic';

export default async function HelpPage() {
  const user = await getSession();
  if (!user) redirect('/login');
  const topics = await getHelpTopics(user.tenantId);

  return (
    <div>
      <PageHeader title="帮助与说明" actions={<Badge tone="gray">共 {topics.length} 个主题</Badge>} />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <Card padded={false} className="h-fit">
          <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">目录</div>
          <nav className="p-2">
            {topics.map((t, i) => (
              <a
                key={t.topicKey}
                href={`#${t.topicKey}`}
                className="block rounded-lg px-3 py-2 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <span className="mr-2 text-[11px] text-slate-400">{String(i + 1).padStart(2, '0')}</span>
                {t.title}
              </a>
            ))}
          </nav>
          <div className="border-t border-slate-100 px-4 py-3">
            <Link href="/app" className="text-xs text-indigo-600 hover:text-indigo-800">← 返回总览</Link>
          </div>
        </Card>

        <div className="space-y-5">
          {topics.map((t, i) => (
            <Card key={t.topicKey} id={t.topicKey} className="scroll-mt-20">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-400">{String(i + 1).padStart(2, '0')}</span>
                <h2 className="text-base font-semibold text-slate-900">{t.title}</h2>
              </div>
              <p className="mb-4 text-sm text-slate-500">{t.summary}</p>
              <HelpViewer body={t.body} />
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
