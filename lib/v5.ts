import { q, q1, exec, insert } from './db';
import { ApiError } from './api';
import { logEvent } from './events';
import { nextId, audit, getConfig, configOn } from './platform';
import type { SessionUser } from './session';

// ============================================================
// v5 业务层：按航空整机厂取证链路补齐「制度内容」
// 纪律：只增不改、历史业务数据一律不动、全部脱敏、表未升级时静默兜底。
// 这里补的是内容，不是元模型：不引入客户自定义对象结构，不动原有 13 张业务表。
// ============================================================

type Row = Record<string, unknown>;
const s = (r: Row, k: string): string => String(r[k] ?? '');
const n = (r: Row, k: string): number => Number(r[k] ?? 0);

export interface PlanRow {
  id: number; code: string; title: string; docKind: string; rev: string;
  status: string; approvedBy: string; effectiveFrom: string; scope: string;
  note: string; createdBy: string; createdAt: string;
}
export interface AuditCheck { key: string; label: string; result: string; note: string }
export interface AuditRow {
  id: number; code: string; auditType: string; baselineId: number; title: string;
  checklist: AuditCheck[]; conclusion: string; status: string; auditor: string;
  auditDate: string; createdBy: string; createdAt: string;
}
export interface DocRow {
  id: number; code: string; title: string; docKind: string; rev: string;
  ciPn: string; approvalStatus: string; issueStatus: string; effectiveFrom: string;
  retention: string; note: string; createdBy: string; createdAt: string;
}

export const AUDIT_TYPE_NAMES: Record<string, string> = {
  FCA: '功能构型审核', PCA: '物理构型审核', COMPLIANCE: '文实符合性核查',
};
export const PLAN_KIND_NAMES: Record<string, string> = {
  PLAN: '计划', PROCEDURE: '程序', SPEC: '规定 / 规范',
};
export const PLAN_STATUS_NAMES: Record<string, string> = {
  DRAFT: '草稿', APPROVED: '已批准', EFFECTIVE: '生效中', OBSOLETE: '已作废',
};
export const DOC_APPROVAL_NAMES: Record<string, string> = {
  PENDING: '待批准', APPROVED: '已批准', OBSOLETE: '已作废',
};
export const DOC_ISSUE_NAMES: Record<string, string> = {
  DRAFT: '未发放', ISSUED: '已发放', RECALLED: '已回收',
};
export const AUDIT_STATUS_NAMES: Record<string, string> = {
  DRAFT: '草稿', OPEN: '进行中', CLOSED: '已关闭',
};

function parseChecks(raw: unknown): AuditCheck[] {
  try {
    const v = JSON.parse(String(raw ?? '[]'));
    return Array.isArray(v) ? v.map((x) => ({
      key: String(x?.key ?? ''), label: String(x?.label ?? ''),
      result: String(x?.result ?? ''), note: String(x?.note ?? ''),
    })) : [];
  } catch { return []; }
}

// ------------------------------------------------------------
// 1) 体系文件 / 构型管理计划
// ------------------------------------------------------------
export async function listPlans(tenantId: number): Promise<PlanRow[]> {
  try {
    const rows = await q<Row>(
      `SELECT id, code, title, doc_kind, rev, status, approved_by, effective_from,
              scope, note, created_by, created_at
         FROM cm_plans WHERE tenant_id = ? ORDER BY id`,
      [tenantId],
    );
    return rows.map((r) => ({
      id: n(r, 'id'), code: s(r, 'code'), title: s(r, 'title'), docKind: s(r, 'doc_kind'),
      rev: s(r, 'rev'), status: s(r, 'status'), approvedBy: s(r, 'approved_by'),
      effectiveFrom: s(r, 'effective_from'), scope: s(r, 'scope'), note: s(r, 'note'),
      createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'),
    }));
  } catch { return []; }
}

export async function createPlan(user: SessionUser, d: {
  title: string; docKind: string; rev: string; scope?: string; note?: string; approvedBy?: string;
}): Promise<PlanRow> {
  const code = await nextId(user.tenantId, 'PLAN');
  const id = await insert(
    `INSERT INTO cm_plans (tenant_id, code, title, doc_kind, rev, status, approved_by, effective_from, scope, note, created_by)
     VALUES (?,?,?,?,?, 'APPROVED', ?, date('now'), ?, ?, ?)`,
    [user.tenantId, code, d.title, d.docKind, d.rev || 'V1.0',
      d.approvedBy || user.name, d.scope || '', d.note || '', user.name],
  );
  await logEvent(user.tenantId, user.name, 'PLAN_CREATE', 'cm_plan', id, `体系文件 ${code}：${d.title}`);
  return (await listPlans(user.tenantId)).find((x) => x.id === id)!;
}

export async function setPlanStatus(user: SessionUser, id: number, status: string): Promise<void> {
  if (!['DRAFT', 'APPROVED', 'EFFECTIVE', 'OBSOLETE'].includes(status)) throw new ApiError(400, '状态非法');
  await exec(`UPDATE cm_plans SET status = ? WHERE tenant_id = ? AND id = ?`, [status, user.tenantId, id]);
  await logEvent(user.tenantId, user.name, 'PLAN_STATUS', 'cm_plan', id, `状态改为 ${PLAN_STATUS_NAMES[status] ?? status}`);
}

// ------------------------------------------------------------
// 2) 构型审核（FCA / PCA / 文实符合性）
// ------------------------------------------------------------
export async function listAudits(tenantId: number): Promise<AuditRow[]> {
  try {
    const rows = await q<Row>(
      `SELECT id, code, audit_type, baseline_id, title, checklist_json, conclusion,
              status, auditor, audit_date, created_by, created_at
         FROM config_audits WHERE tenant_id = ? ORDER BY id`,
      [tenantId],
    );
    return rows.map((r) => ({
      id: n(r, 'id'), code: s(r, 'code'), auditType: s(r, 'audit_type'),
      baselineId: n(r, 'baseline_id'), title: s(r, 'title'),
      checklist: parseChecks(r.checklist_json), conclusion: s(r, 'conclusion'),
      status: s(r, 'status'), auditor: s(r, 'auditor'), auditDate: s(r, 'audit_date'),
      createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'),
    }));
  } catch { return []; }
}

export async function createAudit(user: SessionUser, d: {
  auditType: string; title: string; baselineId?: number; items: string[]; auditor?: string;
}): Promise<AuditRow> {
  const code = await nextId(user.tenantId, 'AUDIT');
  const checks = d.items.filter((x) => x.trim()).map((label, i) => ({
    key: `item_${i + 1}`, label: label.trim(), result: '', note: '',
  }));
  const id = await insert(
    `INSERT INTO config_audits
       (tenant_id, code, audit_type, baseline_id, title, checklist_json, conclusion, status, auditor, created_by)
     VALUES (?,?,?,?,?,?, '', 'OPEN', ?, ?)`,
    [user.tenantId, code, d.auditType, d.baselineId ?? 0, d.title,
      JSON.stringify(checks), d.auditor || user.name, user.name],
  );
  await logEvent(user.tenantId, user.name, 'AUDIT_CREATE', 'config_audit', id,
    `构型审核 ${code}：${AUDIT_TYPE_NAMES[d.auditType] ?? d.auditType}`);
  return (await listAudits(user.tenantId)).find((x) => x.id === id)!;
}

export async function updateAudit(user: SessionUser, id: number, d: {
  conclusion?: string; status?: string; checklist?: AuditCheck[]; auditor?: string; auditDate?: string;
}): Promise<void> {
  const cur = (await listAudits(user.tenantId)).find((x) => x.id === id);
  if (!cur) throw new ApiError(404, '审核记录不存在');
  const status = d.status ?? cur.status;
  if (!['DRAFT', 'OPEN', 'CLOSED'].includes(status)) throw new ApiError(400, '状态非法');
  await exec(
    `UPDATE config_audits SET conclusion=?, status=?, checklist_json=?, auditor=?, audit_date=?
       WHERE tenant_id = ? AND id = ?`,
    [d.conclusion ?? cur.conclusion, status, JSON.stringify(d.checklist ?? cur.checklist),
      d.auditor ?? cur.auditor, d.auditDate ?? cur.auditDate, user.tenantId, id],
  );
  await logEvent(user.tenantId, user.name, 'AUDIT_UPDATE', 'config_audit', id,
    `审核记录更新：${d.status ? `状态改为 ${AUDIT_STATUS_NAMES[d.status] ?? d.status}` : '检查项 / 结论'}`);
}

// ------------------------------------------------------------
// 3) 构型文件受控台账
// ------------------------------------------------------------
export async function listDocs(tenantId: number): Promise<DocRow[]> {
  try {
    const rows = await q<Row>(
      `SELECT id, code, title, doc_kind, rev, ci_pn, approval_status, issue_status,
              effective_from, retention, note, created_by, created_at
         FROM config_docs WHERE tenant_id = ? ORDER BY id`,
      [tenantId],
    );
    return rows.map((r) => ({
      id: n(r, 'id'), code: s(r, 'code'), title: s(r, 'title'), docKind: s(r, 'doc_kind'),
      rev: s(r, 'rev'), ciPn: s(r, 'ci_pn'), approvalStatus: s(r, 'approval_status'),
      issueStatus: s(r, 'issue_status'), effectiveFrom: s(r, 'effective_from'),
      retention: s(r, 'retention'), note: s(r, 'note'),
      createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'),
    }));
  } catch { return []; }
}

export async function createDoc(user: SessionUser, d: {
  title: string; docKind: string; rev: string; ciPn?: string; retention?: string; note?: string;
}): Promise<DocRow> {
  const code = await nextId(user.tenantId, 'DOC');
  const id = await insert(
    `INSERT INTO config_docs
       (tenant_id, code, title, doc_kind, rev, ci_pn, approval_status, issue_status,
        effective_from, retention, note, created_by)
     VALUES (?,?,?,?,?,?, 'PENDING', 'DRAFT', NULL, ?, ?, ?)`,
    [user.tenantId, code, d.title, d.docKind, d.rev || 'V1.0', d.ciPn || null,
      d.retention || '长期', d.note || '', user.name],
  );
  await logEvent(user.tenantId, user.name, 'DOC_CREATE', 'config_doc', id, `构型文件 ${code}：${d.title}`);
  return (await listDocs(user.tenantId)).find((x) => x.id === id)!;
}

export async function setDocStatus(user: SessionUser, id: number, d: {
  approvalStatus?: string; issueStatus?: string;
}): Promise<void> {
  const cur = (await listDocs(user.tenantId)).find((x) => x.id === id);
  if (!cur) throw new ApiError(404, '构型文件不存在');
  const approval = d.approvalStatus ?? cur.approvalStatus;
  const issue = d.issueStatus ?? cur.issueStatus;
  if (!['PENDING', 'APPROVED', 'OBSOLETE'].includes(approval)) throw new ApiError(400, '审批状态非法');
  if (!['DRAFT', 'ISSUED', 'RECALLED'].includes(issue)) throw new ApiError(400, '发放状态非法');
  const eff = approval === 'APPROVED' && !cur.effectiveFrom
    ? new Date().toISOString().slice(0, 10) : cur.effectiveFrom;
  await exec(
    `UPDATE config_docs SET approval_status=?, issue_status=?, effective_from=? WHERE tenant_id=? AND id=?`,
    [approval, issue, eff, user.tenantId, id],
  );
  await logEvent(user.tenantId, user.name, 'DOC_STATUS', 'config_doc', id,
    `审批状态：${DOC_APPROVAL_NAMES[approval] ?? approval}；发放状态：${DOC_ISSUE_NAMES[issue] ?? issue}`);
}

// ------------------------------------------------------------
// 4) 词条可增删 + 联动（回应用户「配置中心像个字典，没法增减词条」）
// 一次新增，四处自动长出：名称字典 / 编号规则 / 一览表列 / 证据包章节。
// 「删除」一律等于停用，历史单据与已发出的号不回溯。
// ------------------------------------------------------------
const BUILTIN_SLOTS = new Set([
  'CHANGE_REQUEST', 'CHANGE', 'CHANGE_NOTICE', 'PROBLEM', 'VERIFY',
  'DEVIATION', 'CONCESSION', 'BASELINE', 'CI', 'DOC', 'MINUTE', 'EVIDENCE',
]);

export interface CustomEntry {
  slot: string; code: string; nameZh: string; enabled: number;
}

export async function listCustomEntries(tenantId: number): Promise<CustomEntry[]> {
  try {
    const rows = await q<Row>(
      `SELECT slot, code, name_zh AS nameZh, enabled FROM doc_types
        WHERE tenant_id = ? AND note LIKE 'CUSTOM%' ORDER BY id`,
      [tenantId],
    );
    return rows.map((r) => ({
      slot: s(r, 'slot'), code: s(r, 'code'), nameZh: s(r, 'nameZh'), enabled: n(r, 'enabled'),
    }));
  } catch { return []; }
}

/** 新增一个词条：四处联动，一次留痕 */
export async function registerEntry(
  tenantId: number, actor: string, d: { code: string; nameZh: string },
): Promise<CustomEntry> {
  const code = d.code.trim().slice(0, 20).toUpperCase();
  const nameZh = d.nameZh.trim().slice(0, 40);
  if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(code)) throw new ApiError(400, '代号请用 2–20 位大写字母 / 数字 / 下划线');
  if (!nameZh) throw new ApiError(400, '请填中文名');
  const slot = `CUSTOM_${code}`;
  if (BUILTIN_SLOTS.has(slot)) throw new ApiError(400, '与内置槽位冲突');

  const dup = await q1<{ slot: string }>(
    `SELECT slot FROM doc_types WHERE tenant_id = ? AND slot = ?`, [tenantId, slot],
  ).catch(() => null);
  if (dup) throw new ApiError(409, '该词条代号已存在，启用已有词条即可');

  // 1) 名称字典
  await exec(
    `INSERT INTO doc_types (tenant_id, slot, code, name_zh, enabled, note) VALUES (?,?,?,?,1,'CUSTOM')`,
    [tenantId, slot, code, nameZh],
  );
  // 2) 编号规则（新词条自动有出号规则，不必再手工配）
  await exec(
    `INSERT OR IGNORE INTO id_rules
       (tenant_id, object_type, prefix, sep, use_year, seq_width, seq_start, version, effective_from, enabled, note)
     VALUES (?,?,?,'-',1,3,1,1,'2026-01-01',1,?)`,
    [tenantId, slot, code, '词条联动自动生成，可随时改'],
  );
  // 3) 一览表列（自动占位，可改名 / 停用 / 排序）
  const maxCol = await q1<{ m: number }>(
    `SELECT COALESCE(MAX(sort_no),0) AS m FROM trace_columns WHERE tenant_id = ?`, [tenantId],
  ).catch(() => ({ m: 0 }));
  await exec(
    `INSERT OR IGNORE INTO trace_columns (tenant_id, col_key, col_label, enabled, sort_no)
     VALUES (?,?,?,1,?)`,
    [tenantId, `x_${slot.toLowerCase()}_code`, `${nameZh}编号`, Number(maxCol?.m ?? 0) + 1],
  );
  // 4) 证据包章节（自动占位，交材料时不会"界面上有、包里没有"）
  await exec(
    `INSERT OR IGNORE INTO evidence_sections
       (tenant_id, section_key, title, domain_key, source_key, enabled, sort_no)
     VALUES (?,?,?,'','custom',1,300)`,
    [tenantId, `entry_${slot.toLowerCase()}`, `${nameZh}记录`],
  );
  await audit(tenantId, actor, 'ENTRY', 'ADD_ENTRY', null, { slot, code, nameZh, linked: 4 });
  return { slot, code, nameZh, enabled: 1 };
}

/** 停用 / 启用词条：四处一起收回或恢复，不做物理删除 */
export async function setEntryEnabled(
  tenantId: number, actor: string, slot: string, enabled: boolean,
): Promise<void> {
  if (!/^CUSTOM_[A-Z0-9_]+$/.test(slot)) throw new ApiError(400, '内置槽位不能停用');
  const v = enabled ? 1 : 0;
  await exec(`UPDATE doc_types SET enabled=? WHERE tenant_id=? AND slot=?`, [v, tenantId, slot]);
  await exec(`UPDATE id_rules SET enabled=? WHERE tenant_id=? AND object_type=?`, [v, tenantId, slot]);
  await exec(
    `UPDATE trace_columns SET enabled=? WHERE tenant_id=? AND col_key=?`,
    [v, tenantId, `x_${slot.toLowerCase()}_code`],
  );
  await exec(
    `UPDATE evidence_sections SET enabled=? WHERE tenant_id=? AND section_key=?`,
    [v, tenantId, `entry_${slot.toLowerCase()}`],
  );
  await audit(tenantId, actor, 'ENTRY', enabled ? 'ENABLE_ENTRY' : 'DISABLE_ENTRY', null, slot);
}

/** 一览表列增删：新增一列 / 停用一列（不物理删，导出列同步） */
export async function addColumn(tenantId: number, actor: string, colKey: string, colLabel: string): Promise<void> {
  const key = colKey.trim().slice(0, 40);
  const label = colLabel.trim().slice(0, 40);
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(key)) throw new ApiError(400, '列标识请用小写字母 / 数字 / 下划线');
  if (!label) throw new ApiError(400, '请填列标题');
  const dup = await q1<{ col_key: string }>(
    `SELECT col_key FROM trace_columns WHERE tenant_id=? AND col_key=?`, [tenantId, key],
  ).catch(() => null);
  if (dup) throw new ApiError(409, '该列已存在');
  const maxCol = await q1<{ m: number }>(
    `SELECT COALESCE(MAX(sort_no),0) AS m FROM trace_columns WHERE tenant_id=?`, [tenantId],
  ).catch(() => ({ m: 0 }));
  await exec(
    `INSERT INTO trace_columns (tenant_id, col_key, col_label, enabled, sort_no) VALUES (?,?,?,1,?)`,
    [tenantId, key, label, Number(maxCol?.m ?? 0) + 1],
  );
  await audit(tenantId, actor, 'COLUMN', 'ADD_COLUMN', null, { key, label });
}

export async function removeColumn(tenantId: number, actor: string, colKey: string): Promise<void> {
  await exec(`UPDATE trace_columns SET enabled=0 WHERE tenant_id=? AND col_key=?`, [tenantId, colKey]);
  await audit(tenantId, actor, 'COLUMN', 'REMOVE_COLUMN', colKey, null);
}

// ------------------------------------------------------------
// 5) 按域裁剪：完整版 / 精简版一键切换（以后小厂版只关开关，不改代码）
// ------------------------------------------------------------
export const TIER_DOMAINS = ['tier.plan', 'tier.audit', 'tier.doc'] as const;

export async function setTierPreset(tenantId: number, actor: string, preset: string): Promise<void> {
  if (!['full', 'lite'].includes(preset)) throw new ApiError(400, '客户层级只支持 full / lite');
  const value = preset === 'full' ? '1' : '0';
  for (const key of TIER_DOMAINS) {
    await exec(
      `INSERT INTO sys_config (tenant_id, key, value, updated_at)
       VALUES (?,?,?,strftime('%Y-%m-%dT%H:%M:%SZ','now'))
       ON CONFLICT(tenant_id, key) DO UPDATE SET value=excluded.value,
         updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
      [tenantId, key, value],
    );
  }
  await exec(
    `INSERT INTO sys_config (tenant_id, key, value, updated_at)
     VALUES (?,'tier.preset',?,strftime('%Y-%m-%dT%H:%M:%SZ','now'))
     ON CONFLICT(tenant_id, key) DO UPDATE SET value=excluded.value,
       updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    [tenantId, preset],
  );
  await audit(tenantId, actor, 'TIER', 'SET_PRESET', null, preset);
}

// ------------------------------------------------------------
// 6) 证据包额外章节：按域开关过滤，词条联动章节自动带出
// ------------------------------------------------------------
export interface EvidenceSection {
  sectionKey: string; title: string; sourceKey: string; domainKey: string;
}

export async function listEvidenceSections(tenantId: number): Promise<EvidenceSection[]> {
  const cfg = await getConfig(tenantId);
  try {
    const rows = await q<Row>(
      `SELECT section_key, title, source_key, domain_key FROM evidence_sections
        WHERE tenant_id = ? AND enabled = 1 ORDER BY sort_no, id`,
      [tenantId],
    );
    return rows
      .filter((r) => {
        const dk = s(r, 'domain_key');
        return !dk || configOn(cfg, dk);
      })
      .map((r) => ({
        sectionKey: s(r, 'section_key'), title: s(r, 'title'),
        sourceKey: s(r, 'source_key'), domainKey: s(r, 'domain_key'),
      }));
  } catch { return []; }
}

/** 给证据包取一章的数据（表未升级时给空表，不报错、不漏章节） */
export async function evidenceSectionData(
  tenantId: number, sourceKey: string,
): Promise<{ desc: string; headers: string[]; rows: (string | number)[][] }> {
  if (sourceKey === 'plan') {
    const rows = await listPlans(tenantId);
    return {
      desc: '构型管理计划与各层体系文件：种类、版本、批准人、生效日期与适用范围',
      headers: ['编号', '名称', '种类', '版本', '状态', '批准人', '生效日期', '适用范围', '备注'],
      rows: rows.map((r) => [r.code, r.title, PLAN_KIND_NAMES[r.docKind] ?? r.docKind, r.rev,
        PLAN_STATUS_NAMES[r.status] ?? r.status, r.approvedBy || '—', r.effectiveFrom || '—',
        r.scope || '—', r.note || '—']),
    };
  }
  if (sourceKey === 'audit') {
    const rows = await listAudits(tenantId);
    return {
      desc: '功能构型审核 / 物理构型审核 / 文实符合性核查：检查项逐项判定、结论与状态',
      headers: ['编号', '类型', '审核事项', '检查项数', '已判定', '结论', '状态', '审核人', '日期'],
      rows: rows.map((r) => [r.code, AUDIT_TYPE_NAMES[r.auditType] ?? r.auditType, r.title,
        String(r.checklist.length), String(r.checklist.filter((x) => x.result).length),
        r.conclusion || '—', r.status === 'CLOSED' ? '已关闭' : r.status === 'OPEN' ? '进行中' : '草稿',
        r.auditor || '—', r.auditDate || '—']),
    };
  }
  if (sourceKey === 'doc') {
    const rows = await listDocs(tenantId);
    return {
      desc: '构型文件受控台账：版本、关联构型项、审批与发放状态、保存期限',
      headers: ['编号', '名称', '类型', '版本', '关联构型项', '审批状态', '发放状态', '生效日期', '保存期限'],
      rows: rows.map((r) => [r.code, r.title, r.docKind, r.rev, r.ciPn || '—',
        DOC_APPROVAL_NAMES[r.approvalStatus] ?? r.approvalStatus,
        DOC_ISSUE_NAMES[r.issueStatus] ?? r.issueStatus, r.effectiveFrom || '—', r.retention || '—']),
    };
  }
  return {
    desc: '自定义词条章节位：新增词条时由配置中心自动带出，可在此挂接对应记录',
    headers: [], rows: [],
  };
}
