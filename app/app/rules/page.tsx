import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { q, q1 } from '@/lib/db';
import { Badge, PageHeader } from '@/components/ui';
import RulesForm from '@/components/rules-form';
import type { ProfileStep } from '@/lib/rule-config';

export const dynamic = 'force-dynamic';

export default async function RulesPage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const p = await q1<{ id: number; status: string; name: string }>(
    'SELECT id, status, name FROM rule_profiles WHERE tenant_id = ? ORDER BY id DESC LIMIT 1',
    [user.tenantId],
  );
  let values: Record<string, string> = {};
  let steps: ProfileStep[] = [];
  if (p) {
    const settings = await q<{ field_key: string; field_value: string }>(
      'SELECT field_key, field_value FROM profile_settings WHERE profile_id = ?',
      [p.id],
    );
    for (const s of settings) values[s.field_key] = s.field_value;
    steps = await q<ProfileStep>(
      'SELECT class_code, step_no, step_name, role_code FROM profile_steps WHERE profile_id = ? ORDER BY class_code, step_no',
      [p.id],
    );
  }
  const blank = !p || Object.values(values).every((v) => !v);
  const active = p?.status === 'ACTIVE';

  return (
    <div>
      <PageHeader
        title="规则配置"
        actions={
          <Badge tone={active ? 'green' : blank ? 'gray' : 'blue'}>
            {active ? '已生效' : blank ? '空白' : '草稿'}
          </Badge>
        }
      />

      <RulesForm initialValues={values} initialSteps={steps} initialBlank={blank} initialActive={active} />
    </div>
  );
}
