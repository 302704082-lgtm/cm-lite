import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getTemplates, listInstances } from '@/lib/flow';
import { listBaselines } from '@/lib/queries';
import { PageHeader } from '@/components/ui';
import FormsCenter from '@/components/forms-center';

export const dynamic = 'force-dynamic';

export default async function FormsPage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const [templates, instances, baselines] = await Promise.all([
    getTemplates(user.tenantId),
    listInstances(user.tenantId),
    listBaselines(user.tenantId),
  ]);

  return (
    <div>
      <PageHeader title="受控表单中心" />
      <FormsCenter
        templates={templates.map((t) => ({
          code: t.code,
          name: t.name,
          scene: t.scene,
          status: t.status,
          note: t.note ?? '',
          requires_items: t.requires_items,
        }))}
        instances={instances.map((i) => ({
          id: i.id,
          code: i.code,
          title: i.title,
          scene: i.scene,
          status: i.status,
          created_by: i.created_by,
          created_at: i.created_at,
          template_name: i.template_name ?? '',
        }))}
        baselines={baselines.map((b) => ({ id: b.id, code: b.code, name: b.name, status: b.status }))}
      />
    </div>
  );
}
