import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { ROLE_NAMES } from '@/lib/constants';
import { getConfig, configOn } from '@/lib/platform';
import Shell from '@/components/shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect('/login');

  const cfg = await getConfig(user.tenantId);

  return (
    <Shell
      user={{
        name: user.name,
        roleLabel: ROLE_NAMES[user.role] ?? user.role,
        tenantName: user.tenantName,
      }}
      showConfig={configOn(cfg, 'menu.config.visible')}
      tier={{
        plan: configOn(cfg, 'tier.plan'),
        audit: configOn(cfg, 'tier.audit'),
        doc: configOn(cfg, 'tier.doc'),
      }}
    >
      {children}
    </Shell>
  );
}
