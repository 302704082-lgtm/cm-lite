import { q, q1, exec } from './db';
import { ApiError } from './api';
import bcrypt from 'bcryptjs';

// ============================================================
// v4 平台层：名称字典 / 通用编号规则 / 配置与审计 / 帮助中心
// 设计纪律：
//  1) 所有新表在「升级脚本未跑」时都必须能兜底，线上绝不因缺表 500；
//  2) 界面一律优先显示中文名；代号只是可改的显示代号；
//  3) 编号规则带版本 + 生效日，改动只影响新建单据，历史号不回溯；
//  4) 配置改动只追加留痕，可一键回到默认。
// ============================================================

export interface DocName {
  slot: string;
  code: string;
  nameZh: string;
  enabled: number;
}

/** 现有 changes.kind 的内部槽位 → 名称字典槽位（数据库 CHECK 约束不动） */
export const KIND_TO_SLOT: Record<string, string> = {
  PR: 'CHANGE_REQUEST',
  CR: 'CHANGE',
  CN: 'CHANGE_NOTICE',
};

/** 表不存在时的内置兜底（与升级脚本默认值一致） */
export const FALLBACK_NAMES: DocName[] = [
  { slot: 'CHANGE_REQUEST', code: 'ECR', nameZh: '变更申请', enabled: 1 },
  { slot: 'CHANGE', code: 'CR', nameZh: '变更', enabled: 1 },
  { slot: 'CHANGE_NOTICE', code: 'ECN', nameZh: '变更通知', enabled: 1 },
  { slot: 'PROBLEM', code: 'PR', nameZh: '问题报告', enabled: 1 },
  { slot: 'VERIFY', code: 'AR', nameZh: '验证', enabled: 1 },
  { slot: 'DEVIATION', code: 'DEV', nameZh: '偏离', enabled: 1 },
  { slot: 'CONCESSION', code: 'CON', nameZh: '让步', enabled: 1 },
  { slot: 'BASELINE', code: 'BL', nameZh: '基线', enabled: 1 },
  { slot: 'CI', code: 'CI', nameZh: '构型项', enabled: 1 },
  { slot: 'DOC', code: 'DOC', nameZh: '构型文件', enabled: 1 },
  { slot: 'MINUTE', code: 'MIN', nameZh: '会议纪要', enabled: 1 },
  { slot: 'EVIDENCE', code: 'EVP', nameZh: '证据包', enabled: 1 },
];

export async function getDocNames(tenantId: number): Promise<DocName[]> {
  try {
    const rows = await q<DocName>(
      `SELECT slot, code, name_zh AS nameZh, enabled FROM doc_types WHERE tenant_id = ? ORDER BY id`,
      [tenantId],
    );
    // 只在「表完全没升级」时兜底；一旦有行就以表为准。
    // v5 起不再自动补齐内置槽位——被停用的词条必须真的从列表里消失，否则「减词条」永远做不到。
    if (rows.length === 0) return FALLBACK_NAMES;
    return rows;
  } catch {
    return FALLBACK_NAMES;
  }
}

/** 业务页面显示用：词条被停用后仍回退到内置中文名，避免界面冒出英文槽位 */
export function nameBySlot(names: DocName[], slot: string): string {
  return names.find((n) => n.slot === slot)?.nameZh
    ?? FALLBACK_NAMES.find((f) => f.slot === slot)?.nameZh
    ?? slot;
}
export function codeBySlot(names: DocName[], slot: string): string {
  return names.find((n) => n.slot === slot)?.code
    ?? FALLBACK_NAMES.find((f) => f.slot === slot)?.code
    ?? slot;
}
/** 给现有 changes.kind（PR/CR/CN）用的中文名 */
export function kindName(names: DocName[], kind: string): string {
  return nameBySlot(names, KIND_TO_SLOT[kind] ?? kind);
}

// ------------------------------------------------------------
// 通用编号规则
// ------------------------------------------------------------
export interface IdRule {
  id: number;
  objectType: string;
  prefix: string;
  sep: string;
  useYear: number;
  seqWidth: number;
  seqStart: number;
  version: number;
  effectiveFrom: string;
  enabled: number;
  note: string;
}

const FALLBACK_PREFIX: Record<string, string> = {
  CHANGE_REQUEST: 'ECR', CHANGE: 'CR', CHANGE_NOTICE: 'ECN', PROBLEM: 'PR',
  VERIFY: 'AR', DEVIATION: 'DEV', CONCESSION: 'CON', BASELINE: 'BL',
  CI: 'CI', DOC: 'DOC', MINUTE: 'MIN', EVIDENCE: 'EVP',
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
function ym(): string {
  return new Date().toISOString().slice(0, 7);
}
function year(): string {
  return String(new Date().getFullYear());
}

function fallbackRule(objectType: string): IdRule {
  return {
    id: 0, objectType, prefix: FALLBACK_PREFIX[objectType] ?? objectType.slice(0, 3).toUpperCase(),
    sep: '-', useYear: 1, seqWidth: 3, seqStart: 1, version: 1,
    effectiveFrom: '2026-01-01', enabled: 1, note: '内置兜底规则',
  };
}

/** 当前生效规则：已启用、生效日已到、版本号最大 */
export async function getEffectiveIdRule(tenantId: number, objectType: string): Promise<IdRule> {
  try {
    const r = await q1<Record<string, unknown>>(
      `SELECT id, object_type AS objectType, prefix, sep, use_year AS useYear,
              seq_width AS seqWidth, seq_start AS seqStart, version,
              effective_from AS effectiveFrom, enabled, note
         FROM id_rules
        WHERE tenant_id = ? AND object_type = ? AND enabled = 1 AND effective_from <= ?
        ORDER BY version DESC LIMIT 1`,
      [tenantId, objectType, today()],
    );
    if (!r) return fallbackRule(objectType);
    return {
      id: Number(r.id), objectType: String(r.objectType), prefix: String(r.prefix ?? ''),
      sep: String(r.sep ?? '-'), useYear: Number(r.useYear ?? 1), seqWidth: Number(r.seqWidth ?? 3),
      seqStart: Number(r.seqStart ?? 1), version: Number(r.version ?? 1),
      effectiveFrom: String(r.effectiveFrom ?? '2026-01-01'), enabled: Number(r.enabled ?? 1),
      note: String(r.note ?? ''),
    };
  } catch {
    return fallbackRule(objectType);
  }
}

export async function listIdRules(tenantId: number): Promise<IdRule[]> {
  try {
    // 每个对象类型只列「当前最新版本」；历史版本留在库里供审计，不重复出现在配置界面
    const rows = await q<Record<string, unknown>>(
      `SELECT id, object_type AS objectType, prefix, sep, use_year AS useYear,
              seq_width AS seqWidth, seq_start AS seqStart, version,
              effective_from AS effectiveFrom, enabled, note
         FROM id_rules r
        WHERE r.tenant_id = ?
          AND r.version = (SELECT MAX(x.version) FROM id_rules x
                            WHERE x.tenant_id = r.tenant_id AND x.object_type = r.object_type)
        ORDER BY r.object_type`,
      [tenantId],
    );
    return rows.map((r) => ({
      id: Number(r.id), objectType: String(r.objectType), prefix: String(r.prefix ?? ''),
      sep: String(r.sep ?? '-'), useYear: Number(r.useYear ?? 1), seqWidth: Number(r.seqWidth ?? 3),
      seqStart: Number(r.seqStart ?? 1), version: Number(r.version ?? 1),
      effectiveFrom: String(r.effectiveFrom ?? '2026-01-01'), enabled: Number(r.enabled ?? 1),
      note: String(r.note ?? ''),
    }));
  } catch {
    return [];
  }
}

/** 纯函数：按规则拼一个编号，用于示例预览（不写库） */
export function previewId(rule: IdRule, seq: number): string {
  const sep = rule.sep || '-';
  const parts: string[] = [];
  if (rule.prefix.trim()) parts.push(rule.prefix.trim());
  if (rule.useYear) parts.push(year());
  parts.push(String(Math.max(seq, rule.seqStart)).padStart(rule.seqWidth, '0'));
  return parts.join(sep);
}

// 编号登记表：全局仲裁「这个号是否已发出」。跨规则版本、跨对象类型都唯一。
// 自愈建表 + 每个租户只回填一次，保证升级脚本没跑过时也不会因缺表 500。
const registryReady = new Set<number>();
async function ensureIdRegistry(tenantId: number): Promise<void> {
  await exec(
    `CREATE TABLE IF NOT EXISTS id_registry (
       tenant_id INTEGER NOT NULL,
       code TEXT NOT NULL,
       object_type TEXT NOT NULL,
       created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
       UNIQUE (tenant_id, code)
     )`,
  ).catch(() => {});
  if (registryReady.has(tenantId)) return;
  registryReady.add(tenantId);
  // 把升级前已发出的单号补登记：改回旧前缀、或规则换了版本，都不会撞历史号
  for (const t of ['prs', 'ars', 'minutes', 'deviation_codes', 'changes']) {
    await exec(
      `INSERT OR IGNORE INTO id_registry (tenant_id, code, object_type)
       SELECT tenant_id, code, ? FROM ${t} WHERE code IS NOT NULL AND code <> ''`,
      [t],
    ).catch(() => {});
  }
}

/**
 * 取下一个唯一编号。
 * 纪律：规则换版本不重置流水（序列键固定 version=0），历史单号永不回溯；
 * 候选号先登记再发放，登记冲突就顺延，改回旧前缀也不会撞车。
 */
export async function nextId(tenantId: number, objectType: string): Promise<string> {
  await ensureIdRegistry(tenantId);
  const rule = await getEffectiveIdRule(tenantId, objectType);
  const key = ym();
  const bump = async (): Promise<number> => {
    try {
      const rs = await q<{ last_seq: number }>(
        `INSERT INTO id_sequences (tenant_id, object_type, version, ym, last_seq)
         VALUES (?, ?, 0, ?, ?)
         ON CONFLICT(tenant_id, object_type, version, ym)
         DO UPDATE SET last_seq = last_seq + 1
         RETURNING last_seq`,
        [tenantId, objectType, key, rule.seqStart],
      );
      return Number(rs[0]?.last_seq ?? rule.seqStart);
    } catch {
      return Date.now() % 100000;
    }
  };

  let seq = await bump();
  for (let i = 0; i < 500; i++) {
    const code = previewId(rule, seq);
    try {
      // 插入成功 = 这个号全局没被占用；UNIQUE 冲突就换下一个流水
      await exec(
        `INSERT INTO id_registry (tenant_id, code, object_type) VALUES (?,?,?)`,
        [tenantId, code, objectType],
      );
      return code;
    } catch {
      seq = await bump();
    }
  }
  throw new Error('编号生成失败：连续冲突过多，请检查编号规则');
}

// ------------------------------------------------------------
// 系统配置 / 审计 / 第十菜单口令
// ------------------------------------------------------------
export const CONFIG_DEFAULTS: Record<string, string> = {
  'domain.naming': '1', 'domain.ident': '1', 'domain.flow': '1',
  'domain.gate': '1', 'domain.column': '1', 'menu.config.visible': '1',
  'gate.require_identifier': '1', 'features.problem_sn': '1',
  'features.minute_template': '1',
  // v5：按域裁剪，默认完整版全开；以后小厂版只关开关，不改代码
  'tier.plan': '1', 'tier.audit': '1', 'tier.doc': '1', 'tier.preset': 'full',
};

export async function getConfig(tenantId: number): Promise<Record<string, string>> {
  const out = { ...CONFIG_DEFAULTS };
  try {
    const rows = await q<{ key: string; value: string }>(
      `SELECT key, value FROM sys_config WHERE tenant_id = ? AND key NOT LIKE 'config.passcode%'`,
      [tenantId],
    );
    for (const r of rows) out[r.key] = String(r.value);
  } catch {
    /* 表不存在 → 用默认值 */
  }
  return out;
}

export function configOn(cfg: Record<string, string>, key: string): boolean {
  return (cfg[key] ?? CONFIG_DEFAULTS[key] ?? '0') === '1';
}

export async function setConfig(
  tenantId: number, actor: string, key: string, value: string,
): Promise<void> {
  const before = (await getConfig(tenantId))[key] ?? null;
  await exec(
    `INSERT INTO sys_config (tenant_id, key, value, updated_at)
     VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
     ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value,
       updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    [tenantId, key, value],
  );
  await audit(tenantId, actor, 'DOMAIN', `SET ${key}`, before, value);
}

export async function audit(
  tenantId: number, actor: string, domain: string, action: string,
  before: unknown, after: unknown,
): Promise<void> {
  try {
    await exec(
      `INSERT INTO config_audit (tenant_id, actor, domain, action, before_json, after_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, actor, domain, action,
        before === null || before === undefined ? null : JSON.stringify(before),
        after === null || after === undefined ? null : JSON.stringify(after)],
    );
  } catch {
    /* 留痕失败不阻断业务；表未升级时静默 */
  }
}

export async function listAudit(tenantId: number, limit = 100): Promise<{
  id: number; actor: string; domain: string; action: string;
  before_json: string | null; after_json: string | null; created_at: string;
}[]> {
  try {
    return await q(
      `SELECT id, actor, domain, action, before_json, after_json, created_at
         FROM config_audit WHERE tenant_id = ? ORDER BY id DESC LIMIT ?`,
      [tenantId, limit],
    );
  } catch {
    return [];
  }
}

export async function verifyPasscode(tenantId: number, passcode: string): Promise<boolean> {
  try {
    const row = await q1<{ value: string }>(
      `SELECT value FROM sys_config WHERE tenant_id = ? AND key = 'config.passcode_hash'`,
      [tenantId],
    );
    if (!row) return false;
    return bcrypt.compareSync(passcode, row.value);
  } catch {
    return false;
  }
}

export async function setPasscode(tenantId: number, actor: string, passcode: string): Promise<void> {
  if (passcode.length < 6) throw new ApiError(400, '口令至少 6 位');
  await exec(
    `INSERT INTO sys_config (tenant_id, key, value, updated_at)
     VALUES (?, 'config.passcode_hash', ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
     ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value,
       updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    [tenantId, bcrypt.hashSync(passcode, 10)],
  );
  await audit(tenantId, actor, 'DOMAIN', 'SET_PASSCODE', null, '***');
}

// ------------------------------------------------------------
// 帮助中心 / 一览表列配置
// ------------------------------------------------------------
export interface HelpTopic {
  topicKey: string;
  title: string;
  summary: string;
  body: { type: string; text?: string; title?: string; items?: string[]; headers?: string[]; rows?: string[][]; fig?: string }[];
  sortNo: number;
}

const FALLBACK_HELP: HelpTopic[] = [
  { topicKey: 'overview', title: '这个平台是做什么的', sortNo: 1,
    summary: '把纸面制度变成系统里绕不过去的规矩，并自动攒出可交付的证据材料。',
    body: [{ type: 'text', text: '详细说明请在完成升级后查看帮助中心。' }] },
];

export async function getHelpTopics(tenantId: number): Promise<HelpTopic[]> {
  try {
    const rows = await q<{
      topic_key: string; title: string; summary: string; body_json: string; sort_no: number;
    }>(
      `SELECT topic_key, title, summary, body_json, sort_no FROM help_topics
        WHERE tenant_id = ? AND enabled = 1 ORDER BY sort_no`,
      [tenantId],
    );
    if (rows.length === 0) return FALLBACK_HELP;
    return rows.map((r) => {
      let body: HelpTopic['body'] = [];
      try { body = JSON.parse(r.body_json); } catch { /* keep empty */ }
      return { topicKey: r.topic_key, title: r.title, summary: r.summary, body, sortNo: Number(r.sort_no) };
    });
  } catch {
    return FALLBACK_HELP;
  }
}

export interface TraceColumn { colKey: string; colLabel: string; enabled: number; sortNo: number }

export const FALLBACK_COLUMNS: TraceColumn[] = [
  { colKey: 'pn', colLabel: '编号 / 件号', enabled: 1, sortNo: 1 },
  { colKey: 'name', colLabel: '名称', enabled: 1, sortNo: 2 },
  { colKey: 'rev', colLabel: '当前版本', enabled: 1, sortNo: 3 },
  { colKey: 'doc_no', colLabel: '关联文件号', enabled: 1, sortNo: 4 },
  { colKey: 'doc_rev', colLabel: '文件版本', enabled: 1, sortNo: 5 },
  { colKey: 'status', colLabel: '受控状态', enabled: 1, sortNo: 6 },
  { colKey: 'change_code', colLabel: '最新变更单号', enabled: 1, sortNo: 7 },
  { colKey: 'change_title', colLabel: '变更内容', enabled: 1, sortNo: 8 },
  { colKey: 'class_result', colLabel: '类别', enabled: 1, sortNo: 9 },
  { colKey: 'change_status', colLabel: '变更状态', enabled: 1, sortNo: 10 },
  { colKey: 'rev_count', colLabel: '版本数', enabled: 1, sortNo: 11 },
  { colKey: 'complete', colLabel: '记录完整性', enabled: 1, sortNo: 12 },
  { colKey: 'owner', colLabel: '责任部门 / 人', enabled: 1, sortNo: 13 },
  { colKey: 'ecr_code', colLabel: '变更申请编号', enabled: 1, sortNo: 14 },
  { colKey: 'ar_code', colLabel: '验证编号', enabled: 1, sortNo: 15 },
  { colKey: 'ar_conclusion', colLabel: '验证结论', enabled: 1, sortNo: 16 },
  { colKey: 'closure', colLabel: '影响项闭环', enabled: 1, sortNo: 17 },
];

export async function getTraceColumns(tenantId: number): Promise<TraceColumn[]> {
  try {
    const rows = await q<TraceColumn>(
      `SELECT col_key AS colKey, col_label AS colLabel, enabled, sort_no AS sortNo
         FROM trace_columns WHERE tenant_id = ? ORDER BY sort_no`,
      [tenantId],
    );
    return rows.length ? rows : FALLBACK_COLUMNS;
  } catch {
    return FALLBACK_COLUMNS;
  }
}

// ------------------------------------------------------------
// 闸门：进审批 / 冻结 / 关闭前强制补齐唯一编号
// ------------------------------------------------------------
export async function assertIdentifier(
  tenantId: number, code: string | null | undefined, hint: string,
): Promise<void> {
  const cfg = await getConfig(tenantId);
  if (!configOn(cfg, 'gate.require_identifier')) return;
  if (!code || !code.trim()) {
    throw new ApiError(409, `${hint}：请先补齐唯一编号（可在配置中心调整编号规则）`);
  }
}

/** HTML 转义（帮助中心 / 证据包共用） */
export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
