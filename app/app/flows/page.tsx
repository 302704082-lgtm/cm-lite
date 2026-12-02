import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { q } from '@/lib/db';
import {
  templateChecks,
  templateFields,
  templateSignoffs,
  type FormTemplateRow,
} from '@/lib/flow';
import { PageHeader } from '@/components/ui';
import FlowsEditor from '@/components/flows-editor';

export const dynamic = 'force-dynamic';

export default async function FlowsPage() {
  const user = await getSession();
  if (!user) redirect('/login');

  const [stepRows, templates] = await Promise.all([
    q<Record<string, unknown>>(
      `SELECT scene, step_no, step_name, form_code, role_label, gate, enabled, note
         FROM flow_definitions WHERE tenant_id = ? ORDER BY scene, step_no`,
      [user.tenantId],
    ),
    q<FormTemplateRow>(`SELECT * FROM form_templates WHERE tenant_id = ? ORDER BY id`, [user.tenantId]),
  ]);

  const steps = stepRows.map((s) => ({
    scene: String(s.scene),
    step_no: Number(s.step_no),
    step_name: String(s.step_name ?? ''),
    form_code: String(s.form_code ?? ''),
    role_label: String(s.role_label ?? ''),
    gate: Number(s.gate ?? 0),
    enabled: Number(s.enabled ?? 1),
    note: String(s.note ?? ''),
  }));
  const scenes = Array.from(new Set(steps.map((s) => s.scene)));

  return (
    <div>
      <PageHeader title="流程配置" />
      <FlowsEditor
        initialScenes={scenes}
        initialSteps={steps}
        initialTemplates={templates.map((t) => ({
          id: t.id,
          code: t.code,
          name: t.name,
          scene: t.scene,
          status: t.status,
          requires_items: t.requires_items,
          note: t.note ?? '',
          fields: templateFields(t),
          checks: templateChecks(t),
          signoffs: templateSignoffs(t),
        }))}
      />
    </div>
  );
}
