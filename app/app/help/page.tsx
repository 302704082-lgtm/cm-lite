import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getHelpTopics } from '@/lib/platform';
import { Badge, Card, PageHeader } from '@/components/ui';
import HelpViewer from '@/components/help-viewer';
import HelpToc from '@/components/help-toc';

export const dynamic = 'force-dynamic';

export default async function HelpPage() {
  const user = await getSession();
  if (!user) redirect('/login');
  const topics = await getHelpTopics(user.tenantId);

  return (
    <div>
      <PageHeader title="帮助与说明" actions={<Badge tone="gray">共 {topics.length} 个主题</Badge>} />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <HelpToc topics={topics.map((t) => ({ topicKey: t.topicKey, title: t.title }))} />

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
