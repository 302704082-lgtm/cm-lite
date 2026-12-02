import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getConfig, configOn } from '@/lib/platform';
import { PageHeader } from '@/components/ui';
import ConfigCenter from '@/components/config-center';

export const dynamic = 'force-dynamic';

export default async function ConfigPage() {
  const user = await getSession();
  if (!user) redirect('/login');
  const cfg = await getConfig(user.tenantId);
  if (!configOn(cfg, 'menu.config.visible')) redirect('/app');

  return (
    <div>
      <PageHeader title="配置中心" />
      <ConfigCenter />
    </div>
  );
}
