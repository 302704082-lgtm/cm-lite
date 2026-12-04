import { q, q1, exec, insert } from './db';
import { ApiError } from './api';
import { logEvent } from './events';
import { nextId, getDocNames, codeBySlot, getConfig, configOn, esc } from './platform';
import type { SessionUser } from './session';

// ============================================================
// v4 业务层：追溯台账 / AR 验证 / 影响项闭环 / 会议纪要 / PR 问题报告
// 全部只增不改；所有新单据编号走通用编号引擎，历史单号不回溯。
// ============================================================

type Row = Record<string, unknown>;
const s = (r: Row, k: string): string => String(r[k] ?? '');
/** 验证单据状态由「计划号 / 报告号 / 结论」推导而来，留痕时写中文 */
const AR_STATUS_NAMES: Record<string, string> = {
  DRAFT: '待安排', PLANNED: '已编验证计划', REPORTED: '已出验证报告', CLOSED: '已关闭',
};
/** 问题报告可关联的对象：表名（取单号用）与界面名称 */
const PR_LINK_TARGETS: Record<string, { table: string; label: string }> = {
  change: { table: 'changes', label: '变更' },
  deviation: { table: 'deviations', label: '偏离 / 让步' },
  ar: { table: 'ars', label: '验证' },
};

// ------------------------------------------------------------
// 追溯台账：只读汇总，不新开手填表
// ------------------------------------------------------------
export interface TraceRow {
  changeId: number;
  code: string;
  kind: string;
  title: string;
  reason: string;
  ciPn: string;
  status: string;
  createdAt: string;
  ecrCode: string;
  arCode: string;
  arConclusion: string;
  needVerify: string;
  closureDone: number;
  closureTotal: number;
  docNeeds: number;
  docDone: number;
}

export async function listTrace(tenantId: number, kind?: string): Promise<TraceRow[]> {
  const rows = await q<Row>(
    `SELECT c.id, c.code, c.kind, c.title, c.reason, c.ci_pn, c.status, c.created_at,
            c.parent_id,
            (SELECT p.code FROM changes p WHERE p.id = c.parent_id) AS ecr_code
       FROM changes c WHERE c.tenant_id = ? ${kind ? 'AND c.kind = ?' : ''}
       ORDER BY c.id DESC`,
    kind ? [tenantId, kind] : [tenantId],
  );
  let ars: Row[] = [];
  let closures: Row[] = [];
  try {
    ars = await q<Row>(
      `SELECT change_id, code, conclusion, need_verify FROM ars WHERE tenant_id = ?`,
      [tenantId],
    );
  } catch { /* 表未升级 */ }
  try {
    closures = await q<Row>(
      `SELECT change_id, need_change, done, doc_no FROM impact_closures WHERE tenant_id = ?`,
      [tenantId],
    );
  } catch { /* 表未升级 */ }

  const arByChange = new Map<number, Row[]>();
  for (const a of ars) {
    const id = Number(a.change_id);
    arByChange.set(id, [...(arByChange.get(id) ?? []), a]);
  }
  const clByChange = new Map<number, Row[]>();
  for (const c of closures) {
    const id = Number(c.change_id);
    clByChange.set(id, [...(clByChange.get(id) ?? []), c]);
  }

  return rows.map((r) => {
    const id = Number(r.id);
    const ar = arByChange.get(id) ?? [];
    const cl = clByChange.get(id) ?? [];
    const needs = cl.filter((c) => s(c, 'need_change') === 'YES');
    return {
      changeId: id,
      code: s(r, 'code'),
      kind: s(r, 'kind'),
      title: s(r, 'title'),
      reason: s(r, 'reason'),
      ciPn: s(r, 'ci_pn'),
      status: s(r, 'status'),
      createdAt: s(r, 'created_at'),
      ecrCode: s(r, 'ecr_code'),
      arCode: ar.map((a) => s(a, 'code')).filter(Boolean).join('、'),
      arConclusion: ar.map((a) => s(a, 'conclusion')).filter(Boolean).join('、'),
      needVerify: ar.length ? ar.map((a) => s(a, 'need_verify')).join('、') : '—',
      closureDone: cl.filter((c) => s(c, 'done') === 'YES' || s(c, 'done') === 'NA').length,
      closureTotal: cl.length,
      docNeeds: needs.length,
      docDone: needs.filter((c) => s(c, 'done') === 'YES' || s(c, 'done') === 'NA').length,
    };
  });
}

// ------------------------------------------------------------
// AR 验证单据
// ------------------------------------------------------------
export interface ArRow {
  id: number; code: string; changeId: number | null; needVerify: string;
  exemptReason: string; planNo: string; reportNo: string; conclusion: string;
  status: string; createdBy: string; createdAt: string;
}

export async function listArs(tenantId: number): Promise<ArRow[]> {
  try {
    const rows = await q<Row>(
      `SELECT id, code, change_id, need_verify, exempt_reason, plan_no, report_no,
              conclusion, status, created_by, created_at
         FROM ars WHERE tenant_id = ? ORDER BY id DESC`,
      [tenantId],
    );
    return rows.map((r) => ({
      id: Number(r.id), code: s(r, 'code'),
      changeId: r.change_id === null ? null : Number(r.change_id),
      needVerify: s(r, 'need_verify'), exemptReason: s(r, 'exempt_reason'),
      planNo: s(r, 'plan_no'), reportNo: s(r, 'report_no'),
      conclusion: s(r, 'conclusion'), status: s(r, 'status'),
      createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'),
    }));
  } catch { return []; }
}

export async function createAr(
  user: SessionUser,
  input: { changeId?: number | null; needVerify: string; exemptReason?: string; planNo?: string; reportNo?: string; conclusion?: string },
): Promise<ArRow> {
  if (input.needVerify === 'NO' && !(input.exemptReason ?? '').trim()) {
    throw new ApiError(400, '选择「不需要验证」时必须填写免验理由');
  }
  const code = await nextId(user.tenantId, 'VERIFY');
  const id = await insert(
    `INSERT INTO ars (tenant_id, code, change_id, need_verify, exempt_reason, plan_no, report_no, conclusion, status, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [user.tenantId, code, input.changeId ?? null, input.needVerify,
      (input.exemptReason ?? '').trim(), (input.planNo ?? '').trim(),
      (input.reportNo ?? '').trim(), (input.conclusion ?? '').trim(),
      input.conclusion?.trim() ? 'CLOSED' : input.reportNo?.trim() ? 'REPORTED' : input.planNo?.trim() ? 'PLANNED' : 'DRAFT',
      user.name],
  );
  await logEvent(user.tenantId, user.name, 'AR_CREATE', 'ar', id,
    `${code} 验证单据：${input.needVerify === 'YES' ? '需要验证' : '免验'}${input.conclusion ? ` · 结论 ${input.conclusion}` : ''}`);
  const created = (await listArs(user.tenantId)).find((a) => a.id === id);
  if (!created) throw new ApiError(500, '验证单据创建失败');
  return created;
}

export async function updateAr(
  user: SessionUser, id: number,
  patch: { planNo?: string; reportNo?: string; conclusion?: string; needVerify?: string; exemptReason?: string; changeId?: number | null },
): Promise<void> {
  const row = await q1<Row>(`SELECT * FROM ars WHERE tenant_id = ? AND id = ?`, [user.tenantId, id]);
  if (!row) throw new ApiError(404, '验证单据不存在');
  const needVerify = patch.needVerify ?? s(row, 'need_verify');
  const exemptReason = patch.exemptReason ?? s(row, 'exempt_reason');
  if (needVerify === 'NO' && !(exemptReason ?? '').trim()) {
    throw new ApiError(400, '选择「不需要验证」时必须填写免验理由');
  }
  const planNo = patch.planNo ?? s(row, 'plan_no');
  const reportNo = patch.reportNo ?? s(row, 'report_no');
  const conclusion = patch.conclusion ?? s(row, 'conclusion');
  const status = conclusion.trim() ? 'CLOSED' : reportNo.trim() ? 'REPORTED' : planNo.trim() ? 'PLANNED' : 'DRAFT';
  const currentChangeId = row.change_id == null ? null : Number(row.change_id);
  await exec(
    `UPDATE ars SET need_verify=?, exempt_reason=?, plan_no=?, report_no=?, conclusion=?,
            change_id=?, status=? WHERE id = ?`,
    [needVerify, exemptReason, planNo, reportNo, conclusion,
      patch.changeId === undefined ? currentChangeId : patch.changeId, status, id],
  );
  await logEvent(user.tenantId, user.name, 'AR_UPDATE', 'ar', id,
    `${s(row, 'code')} 更新：${AR_STATUS_NAMES[status] ?? status}${conclusion.trim() ? `；结论 ${conclusion}` : ''}`);
}

// ------------------------------------------------------------
// 影响项闭环
// ------------------------------------------------------------
export interface ClosureRow {
  changeId: number; impactKey: string; impactLabel: string;
  needChange: string; dept: string; owner: string; done: string; docNo: string;
}

export async function listClosures(tenantId: number, changeId: number): Promise<ClosureRow[]> {
  try {
    const rows = await q<Row>(
      `SELECT change_id, impact_key, impact_label, need_change, dept, owner, done, doc_no
         FROM impact_closures WHERE tenant_id = ? AND change_id = ? ORDER BY id`,
      [tenantId, changeId],
    );
    return rows.map((r) => ({
      changeId: Number(r.change_id), impactKey: s(r, 'impact_key'), impactLabel: s(r, 'impact_label'),
      needChange: s(r, 'need_change'), dept: s(r, 'dept'), owner: s(r, 'owner'),
      done: s(r, 'done'), docNo: s(r, 'doc_no'),
    }));
  } catch { return []; }
}

export async function saveClosures(
  user: SessionUser, changeId: number,
  items: { impactKey: string; impactLabel: string; needChange: string; dept?: string; owner?: string; done: string; docNo?: string }[],
): Promise<void> {
  const ch = await q1<{ id: number; code: string }>(
    `SELECT id, code FROM changes WHERE tenant_id = ? AND id = ?`, [user.tenantId, changeId],
  );
  if (!ch) throw new ApiError(404, '变更不存在');
  for (const it of items) {
    await exec(
      `INSERT INTO impact_closures
         (tenant_id, change_id, impact_key, impact_label, need_change, dept, owner, done, doc_no, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%SZ','now'))
       ON CONFLICT(tenant_id, change_id, impact_key) DO UPDATE SET
         impact_label=excluded.impact_label, need_change=excluded.need_change,
         dept=excluded.dept, owner=excluded.owner, done=excluded.done,
         doc_no=excluded.doc_no, updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
      [user.tenantId, changeId, String(it.impactKey).slice(0, 60),
        String(it.impactLabel).slice(0, 80), it.needChange,
        String(it.dept ?? '').slice(0, 60), String(it.owner ?? '').slice(0, 60),
        it.done, String(it.docNo ?? '').slice(0, 80)],
    );
  }
  await logEvent(user.tenantId, user.name, 'CLOSURE_SAVE', 'change', changeId,
    `${ch.code} 影响项闭环：${items.length} 项，已完成 ${items.filter((i) => i.done === 'YES' || i.done === 'NA').length} 项`);
}

// ------------------------------------------------------------
// 会议纪要节点证据位
// ------------------------------------------------------------
export interface MinuteNode { nodeKey: string; nodeName: string; requires: number; required: number; templateEnabled: number; enabled: number }
export interface MinuteRow {
  id: number; code: string; nodeKey: string; nodeName: string;
  targetType: string; targetId: number; meetingDate: string;
  conclusion: string; attachmentNo: string; templateUsed: string;
  createdBy: string; createdAt: string;
}

export async function listMinuteNodes(tenantId: number): Promise<MinuteNode[]> {
  try {
    return await q<MinuteNode>(
      `SELECT node_key AS nodeKey, node_name AS nodeName, requires, required,
              template_enabled AS templateEnabled, enabled
         FROM minute_nodes WHERE tenant_id = ? AND enabled = 1 ORDER BY id`, [tenantId],
    );
  } catch {
    return [
      { nodeKey: 'CHANGE_REVIEW', nodeName: '变更可行性评审', requires: 1, required: 0, templateEnabled: 1, enabled: 1 },
      { nodeKey: 'BASELINE_RELEASE', nodeName: '基线发布', requires: 1, required: 0, templateEnabled: 1, enabled: 1 },
      { nodeKey: 'CONCESSION', nodeName: '偏离让步评审', requires: 1, required: 0, templateEnabled: 1, enabled: 1 },
    ];
  }
}

export async function listMinutes(tenantId: number, targetType?: string, targetId?: number): Promise<MinuteRow[]> {
  try {
    const where = ['tenant_id = ?'];
    const args: (number | string)[] = [tenantId];
    if (targetType) { where.push('target_type = ?'); args.push(targetType); }
    if (targetId !== undefined) { where.push('target_id = ?'); args.push(targetId); }
    const rows = await q<Row>(
      `SELECT id, code, node_key, target_type, target_id, meeting_date, conclusion,
              attachment_no, template_used, created_by, created_at
         FROM minutes WHERE ${where.join(' AND ')} ORDER BY id DESC`, args,
    );
    const nodes = await listMinuteNodes(tenantId);
    return rows.map((r) => ({
      id: Number(r.id), code: s(r, 'code'), nodeKey: s(r, 'node_key'),
      nodeName: nodes.find((n) => n.nodeKey === s(r, 'node_key'))?.nodeName ?? s(r, 'node_key'),
      targetType: s(r, 'target_type'), targetId: Number(r.target_id),
      meetingDate: s(r, 'meeting_date'), conclusion: s(r, 'conclusion'),
      attachmentNo: s(r, 'attachment_no'), templateUsed: s(r, 'template_used'),
      createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'),
    }));
  } catch { return []; }
}

export async function createMinute(
  user: SessionUser,
  input: { nodeKey: string; targetType: string; targetId: number; meetingDate?: string; conclusion?: string; attachmentNo?: string; templateUsed?: string },
): Promise<MinuteRow> {
  const node = (await listMinuteNodes(user.tenantId)).find((n) => n.nodeKey === input.nodeKey);
  if (!node) throw new ApiError(400, '纪要节点不存在');
  if (node.required && !(input.conclusion ?? '').trim()) {
    throw new ApiError(400, '该节点的会议结论为必填');
  }
  const code = await nextId(user.tenantId, 'MINUTE');
  const cfg = await getConfig(user.tenantId);
  const templateUsed = configOn(cfg, 'features.minute_template') ? (input.templateUsed ?? '') : '';
  const id = await insert(
    `INSERT INTO minutes (tenant_id, code, node_key, target_type, target_id, meeting_date, conclusion, attachment_no, template_used, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [user.tenantId, code, input.nodeKey, input.targetType, input.targetId,
      (input.meetingDate ?? '').trim(), (input.conclusion ?? '').trim(),
      (input.attachmentNo ?? '').trim(), templateUsed, user.name],
  );
  await logEvent(user.tenantId, user.name, 'MINUTE_CREATE', 'minute', id,
    `${code} ${node.nodeName} 纪要${input.attachmentNo ? ` · 附件 ${input.attachmentNo}` : ''}`);
  const created = (await listMinutes(user.tenantId)).find((m) => m.id === id);
  if (!created) throw new ApiError(500, '纪要创建失败');
  return created;
}

// ------------------------------------------------------------
// PR 问题报告（触发源）
// ------------------------------------------------------------
export interface PrRow {
  id: number; code: string; title: string; reason: string; source: string;
  sn: string; batch: string; station: string; status: string;
  disposition: string; createdBy: string; createdAt: string; closedAt: string;
  links: { targetType: string; targetId: number; label: string }[];
}

export async function listPrs(tenantId: number): Promise<PrRow[]> {
  let rows: Row[] = [];
  try {
    rows = await q<Row>(
      `SELECT id, code, title, reason, source, sn, batch, station, status,
              disposition, created_by, created_at, closed_at
         FROM prs WHERE tenant_id = ? ORDER BY id DESC`, [tenantId],
    );
  } catch { return []; }
  let links: Row[] = [];
  try {
    links = await q<Row>(
      `SELECT pr_id, target_type, target_id FROM pr_links WHERE tenant_id = ?`, [tenantId],
    );
  } catch { /* 表未升级 */ }
  const byPr = new Map<number, Row[]>();
  for (const l of links) {
    const id = Number(l.pr_id);
    byPr.set(id, [...(byPr.get(id) ?? []), l]);
  }
  const names = await getDocNames(tenantId);
  return rows.map((r) => ({
    id: Number(r.id), code: s(r, 'code'), title: s(r, 'title'), reason: s(r, 'reason'),
    source: s(r, 'source'), sn: s(r, 'sn'), batch: s(r, 'batch'), station: s(r, 'station'),
    status: s(r, 'status'), disposition: s(r, 'disposition'),
    createdBy: s(r, 'created_by'), createdAt: s(r, 'created_at'), closedAt: s(r, 'closed_at'),
    links: (byPr.get(Number(r.id)) ?? []).map((l) => ({
      targetType: s(l, 'target_type'), targetId: Number(l.target_id),
      label: s(l, 'target_type') === 'change'
        ? `${codeBySlot(names, 'CHANGE')} #${Number(l.target_id)}`
        : s(l, 'target_type') === 'deviation' ? '偏离/让步' : '验证',
    })),
  }));
}

export async function createPr(
  user: SessionUser,
  input: { title: string; reason?: string; source?: string; sn?: string; batch?: string; station?: string },
): Promise<PrRow> {
  if (!(input.title ?? '').trim()) throw new ApiError(400, '请填写问题标题');
  const cfg = await getConfig(user.tenantId);
  const snEnabled = configOn(cfg, 'features.problem_sn');
  const code = await nextId(user.tenantId, 'PROBLEM');
  const id = await insert(
    `INSERT INTO prs (tenant_id, code, title, reason, source, sn, batch, station, status, created_by)
     VALUES (?,?,?,?,?,?,?,?,'OPEN',?)`,
    [user.tenantId, code, input.title.trim(), (input.reason ?? '').trim(),
      (input.source ?? '').trim(), snEnabled ? (input.sn ?? '').trim() : '',
      snEnabled ? (input.batch ?? '').trim() : '', snEnabled ? (input.station ?? '').trim() : '',
      user.name],
  );
  await logEvent(user.tenantId, user.name, 'PR_CREATE', 'problem', id, `${code} 问题报告：${input.title.trim()}`);
  const created = (await listPrs(user.tenantId)).find((p) => p.id === id);
  if (!created) throw new ApiError(500, '问题报告创建失败');
  return created;
}

export async function actOnPr(
  user: SessionUser, id: number,
  action: 'LINK' | 'CLOSE' | 'CLOSE_DIRECT',
  payload?: { targetType?: string; targetId?: number; disposition?: string },
): Promise<void> {
  const row = await q1<Row>(`SELECT * FROM prs WHERE tenant_id = ? AND id = ?`, [user.tenantId, id]);
  if (!row) throw new ApiError(404, '问题报告不存在');
  if (s(row, 'status') === 'CLOSED') throw new ApiError(409, '该问题报告已关闭');
  const code = s(row, 'code');

  if (action === 'LINK') {
    const tt = String(payload?.targetType ?? '').trim();
    const tid = Number(payload?.targetId ?? 0);
    if (!['change', 'deviation', 'ar'].includes(tt) || !Number.isInteger(tid) || tid <= 0) {
      throw new ApiError(400, '请选择要关联的变更 / 偏离 / 验证单据');
    }
    await exec(
      `INSERT OR IGNORE INTO pr_links (tenant_id, pr_id, target_type, target_id) VALUES (?,?,?,?)`,
      [user.tenantId, id, tt, tid],
    );
    await exec(`UPDATE prs SET status = 'LINKED' WHERE id = ?`, [id]);
    // 留痕写对方单号，不写内部类型码与行号
    const linked = await q1<Row>(
      `SELECT code FROM ${PR_LINK_TARGETS[tt].table} WHERE tenant_id = ? AND id = ?`,
      [user.tenantId, tid],
    );
    await logEvent(
      user.tenantId, user.name, 'PR_LINK', 'problem', id,
      `${code} 关联${PR_LINK_TARGETS[tt].label} ${linked ? s(linked, 'code') : `#${tid}`}`,
    );
    return;
  }

  if (action === 'CLOSE_DIRECT') {
    // 直接关闭：闸门要求先说明处置理由，避免「没关联就悄悄关掉」
    const disposition = String(payload?.disposition ?? '').trim();
    if (!disposition) throw new ApiError(409, '直接关闭前必须填写处置说明');
    await exec(
      `UPDATE prs SET status = 'CLOSED', disposition = ?, closed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`,
      [disposition, id],
    );
    await logEvent(user.tenantId, user.name, 'PR_CLOSE_DIRECT', 'problem', id, `${code} 直接关闭：${disposition}`);
    return;
  }

  // CLOSE：必须至少有一条关联，否则拦住
  const n = await q1<{ n: number }>(
    `SELECT COUNT(*) AS n FROM pr_links WHERE tenant_id = ? AND pr_id = ?`, [user.tenantId, id],
  );
  if (Number(n?.n ?? 0) === 0) {
    throw new ApiError(409, '关闭前请先关联一张变更 / 偏离 / 验证单据；确无需后续动作请选「直接关闭」并填写说明');
  }
  await exec(
    `UPDATE prs SET status = 'CLOSED', closed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`, [id],
  );
  await logEvent(user.tenantId, user.name, 'PR_CLOSE', 'problem', id, `${code} 关闭（已关联后续单据）`);
}

// ------------------------------------------------------------
// 给证据包用的原始材料（章节数据）
// ------------------------------------------------------------
export async function evidenceExtras(tenantId: number): Promise<{
  minutes: MinuteRow[];
  prs: PrRow[];
  ars: ArRow[];
  trace: TraceRow[];
}> {
  const [minutes, prs, ars, trace] = await Promise.all([
    listMinutes(tenantId), listPrs(tenantId), listArs(tenantId), listTrace(tenantId),
  ]);
  return { minutes, prs, ars, trace };
}

export { esc };
