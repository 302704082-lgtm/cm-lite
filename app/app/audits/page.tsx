import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getConfig, configOn } from '@/lib/platform';
import { Card, Empty } from '@/components/ui';
import V5Ledger from '@/components/v5-ledger';

export const dynamic = 'force-dynamic';

export default async function AuditsPage() {
  const user = await getSession();
  if (!user) redirect('/login');
  const cfg = await getConfig(user.tenantId);
  if (!configOn(cfg, 'tier.audit')) {
    return <Card><Empty>该模块在当前客户层级未启用</Empty></Card>;
  }
  return <V5Ledger kind="audit" />;
}
