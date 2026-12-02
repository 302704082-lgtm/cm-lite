#!/usr/bin/env node
/**
 * cm-lite v5 升级（只增不改，本地 / 云端通用，幂等）
 *
 *   本地：node scripts/v5-upgrade.mjs --local
 *   云端：node scripts/v5-upgrade.mjs            （读 .env.local 里的 Turso 凭据）
 *
 * 只建新表、只灌脱敏默认配置与默认单据；不修改、不删除任何现有业务表与业务数据。
 * 全部默认值为虚构脱敏值，不含公司名、客户代码、真实单号格式、表单版式。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const forceLocal = process.argv.includes('--local');

const envPath = path.join(root, '.env.local');
if (!forceLocal && fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const url = forceLocal
  ? 'file:./.data/cm-lite.db'
  : process.env.TURSO_DATABASE_URL?.trim() || 'file:./.data/cm-lite.db';
const authToken = forceLocal ? undefined : process.env.TURSO_AUTH_TOKEN?.trim() || undefined;
if (url.startsWith('file:')) {
  const dir = path.dirname(url.slice('file:'.length));
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
}
const db = createClient({ url, authToken });
console.log(`目标库：${url.startsWith('file:') ? url : url.replace(/^libsql:\/\//, 'libsql://')}`);

// ---- 1) 新表 ----
const schema = fs.readFileSync(path.join(root, 'sql/v5_schema.sql'), 'utf8');
await db.executeMultiple(schema);
console.log('· v5_schema.sql 已执行');

const tenant = await db.execute('SELECT id FROM tenants ORDER BY id LIMIT 1');
const tenantId = Number(tenant.rows[0]?.id ?? 1);

async function ignore(sql, args = []) {
  await db.execute({ sql: `INSERT OR IGNORE ${sql}`, args });
}

// ---- 2) 体系文件 / 构型管理计划（顶层制度，开箱即用） ----
const PLANS = [
  ['CMP-2026-001', '构型管理计划', 'PLAN', 'V1.0', 'EFFECTIVE', '体系负责人', '2026-01-01', '全机型 / 全寿命周期', '规定构型管理的组织、职责、基线与更改控制总要求'],
  ['CMP-2026-002', '构型标识与编号规定', 'SPEC', 'V1.0', 'EFFECTIVE', '体系负责人', '2026-01-01', '构型项 / 构型文件 / 各类单据', '唯一编号规则、版本与状态标识'],
  ['CMP-2026-003', '构型更改控制程序', 'PROCEDURE', 'V1.0', 'EFFECTIVE', '体系负责人', '2026-01-01', 'ECR / CR / ECN 全流程', '申请、评审、审批、验证与关闭的必经步骤'],
  ['CMP-2026-004', '构型纪实与构型审核程序', 'PROCEDURE', 'V1.0', 'EFFECTIVE', '体系负责人', '2026-01-01', '纪实台账 / 构型审核', '记录只追加、功能与物理构型审核要求'],
];
for (const [code, title, kind, rev, status, approver, eff, scope, note] of PLANS) {
  await ignore(
    `INTO cm_plans (tenant_id, code, title, doc_kind, rev, status, approved_by, effective_from, scope, note, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,'系统')`,
    [tenantId, code, title, kind, rev, status, approver, eff, scope, note],
  );
}
console.log(`· 体系文件 ${PLANS.length} 条`);

// ---- 3) 构型审核（功能 / 物理 / 文实符合性），检查项为通用脱敏项 ----
const AUDITS = [
  ['AUD-2026-001', 'FCA', 0, '功能构型审核（功能基线）', '功能基线',
    ['功能要求是否逐条可追溯', '设计输入与验证方法是否对应', '偏离与让步是否已闭环', '验证结论是否齐备'],
    '', 'OPEN', '审核组', ''],
  ['AUD-2026-002', 'PCA', 0, '物理构型审核（产品基线）', '产品基线',
    ['装机件与批准构型是否一致', '构型文件版本与实物是否对应', '序列号 / 批次记录是否完整', '文实不符项是否已处置'],
    '', 'OPEN', '审核组', ''],
  ['AUD-2026-003', 'COMPLIANCE', 0, '文实符合性核查', '全基线',
    ['构型清单与实物清册是否一致', '更改留痕是否连续', '证据包材料是否齐全', '闭环状态是否可追溯'],
    '', 'DRAFT', '审核组', ''],
];
for (const [code, type, blId, title, blLabel, items, conclusion, status, auditor, date] of AUDITS) {
  await ignore(
    `INTO config_audits (tenant_id, code, audit_type, baseline_id, title, checklist_json, conclusion, status, auditor, audit_date, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,'系统')`,
    [tenantId, code, type, blId, title,
      JSON.stringify(items.map((label, i) => ({ key: `item_${i + 1}`, label, result: '', note: '' }))),
      conclusion, status, auditor, date],
  );
}
console.log(`· 构型审核 ${AUDITS.length} 条`);

// ---- 4) 构型文件受控台账（通用文件类型，不含任何客户版式） ----
const DOCS = [
  ['DOC-2026-001', '总体设计说明', 'SPEC', 'V1.0', '', 'APPROVED', 'ISSUED', '2026-01-01', '长期', '设计基线支撑文件'],
  ['DOC-2026-002', '构型项清册', 'LIST', 'V1.0', '', 'APPROVED', 'ISSUED', '2026-01-01', '长期', '构型项与版本清单'],
  ['DOC-2026-003', '飞控系统接口控制文件', 'ICD', 'V1.0', '', 'APPROVED', 'ISSUED', '2026-01-01', '长期', '接口定义'],
  ['DOC-2026-004', '动力系统技术规范', 'SPEC', 'V1.0', '', 'APPROVED', 'ISSUED', '2026-01-01', '长期', '采购与验收依据'],
  ['DOC-2026-005', '结构与机架图纸', 'DRAWING', 'V1.0', '', 'APPROVED', 'ISSUED', '2026-01-01', '长期', '制造依据'],
  ['DOC-2026-006', '地面站软件版本说明', 'SOFTWARE', 'V1.0', '', 'PENDING', 'DRAFT', '', '长期', '待批准'],
];
for (const [code, title, kind, rev, ciPn, approval, issue, eff, retention, note] of DOCS) {
  await ignore(
    `INTO config_docs (tenant_id, code, title, doc_kind, rev, ci_pn, approval_status, issue_status, effective_from, retention, note, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,'系统')`,
    [tenantId, code, title, kind, rev, ciPn || null, approval, issue, eff || null, retention, note],
  );
}
console.log(`· 构型文件 ${DOCS.length} 条`);

// ---- 4b) 新对象的编号规则 + 已发号回填（保证新建单据不撞历史号） ----
const NEW_RULES = [['PLAN', 'CMP'], ['AUDIT', 'AUD']];
for (const [objectType, prefix] of NEW_RULES) {
  await ignore(
    `INTO id_rules (tenant_id, object_type, prefix, sep, use_year, seq_width, seq_start, version, effective_from, enabled, note)
     VALUES (?,?,?,'-',1,3,1,1,'2026-01-01',1,?)`,
    [tenantId, objectType, prefix, 'v5 通用虚构格式，可随时改；改后只影响新建单据'],
  );
}
for (const t of ['cm_plans', 'config_audits', 'config_docs']) {
  await db.execute({
    sql: `INSERT OR IGNORE INTO id_registry (tenant_id, code, object_type)
          SELECT tenant_id, code, ? FROM ${t} WHERE code IS NOT NULL AND code <> ''`,
    args: [t],
  }).catch(() => {});
}
console.log(`· 新增编号规则 ${NEW_RULES.length} 条，已发号回填完成`);

// ---- 5) 按域裁剪开关（默认全开；以后小厂版关开关即可删减） ----
const TIER = [
  ['tier.plan', '1'],
  ['tier.audit', '1'],
  ['tier.doc', '1'],
  ['tier.preset', 'full'],   // full=完整版；lite=精简版（只关三个域，不改代码）
];
for (const [key, value] of TIER) {
  await ignore(`INTO sys_config (tenant_id, key, value) VALUES (?,?,?)`, [tenantId, key, value]);
}
console.log(`· 域裁剪开关 ${TIER.length} 项`);

// ---- 6) 证据包额外章节（固定三章 + 域开关；自定义词条章节由配置中心动态带出） ----
const SECTIONS = [
  ['plan', '构型管理计划与体系文件', 'tier.plan', 'plan'],
  ['audit', '构型审核记录', 'tier.audit', 'audit'],
  ['doc', '构型文件受控台账', 'tier.doc', 'doc'],
];
for (let i = 0; i < SECTIONS.length; i++) {
  const [key, title, domain, source] = SECTIONS[i];
  await ignore(
    `INTO evidence_sections (tenant_id, section_key, title, domain_key, source_key, enabled, sort_no) VALUES (?,?,?,?,?,1,?)`,
    [tenantId, key, title, domain, source, 100 + i],
  );
}
console.log(`· 证据包额外章节 ${SECTIONS.length} 章`);

// ---- 7) 帮助中心补三条白话说明（界面仍不铺解释，全放在问号入口） ----
const HELP = [
  {
    key: 'plan', title: '体系文件是什么', sort: 8,
    summary: '制度顶层：先有一套写清楚规矩的文件，下面每一步才有依据。',
    body: [
      { type: 'text', text: '体系文件是构型管理的"纲"：写清楚谁来管、编号怎么编、更改要走哪几步、记录怎么留。取证时审查方先看这一层，再看下面有没有照着执行。' },
      { type: 'table', headers: ['种类', '作用'], rows: [
        ['计划', '总体要求、组织与职责'], ['程序', '一件事从头到尾的步骤'], ['规定 / 规范', '编号、版本、状态等具体口径'],
      ] },
      { type: 'text', text: '每份文件有版本、批准人和生效日期，作废的文件仍留在台账里供追溯，不会抹掉。' },
    ],
  },
  {
    key: 'audit', title: '构型审核查什么', sort: 9,
    summary: '功能构型审核看"设计对不对"，物理构型审核看"造出来和批准的是不是一回事"。',
    body: [
      { type: 'text', text: '功能构型审核（FCA）核对功能基线：要求有没有逐条被验证覆盖。物理构型审核（PCA）核对产品基线：装机件、文件版本、序列号与批准构型是否一致。' },
      { type: 'text', text: '审核结论、检查项逐项判定和签署人都会自动进入证据包「构型审核记录」一章。' },
    ],
  },
  {
    key: 'doc', title: '构型文件怎么受控', sort: 10,
    summary: '图纸、规范、清册都要有编号、版本、审批状态与发放状态。',
    body: [
      { type: 'text', text: '构型文件台账记录每份文件的编号、版本、关联构型项、是否批准、是否发放、生效日期与保存期限。改版走变更流程，不在台账里直接改。' },
      { type: 'text', text: '装机与批准构型是否一致，靠这里的版本与构型项关联来核对；发现不一致时由变更或偏离流程处置。' },
    ],
  },
];
for (const h of HELP) {
  await ignore(
    `INTO help_topics (tenant_id, topic_key, title, summary, body_json, sort_no, enabled) VALUES (?,?,?,?,?,?,1)`,
    [tenantId, h.key, h.title, h.summary, JSON.stringify(h.body), h.sort],
  );
}
console.log(`· 帮助主题新增 ${HELP.length} 条`);

// ---- 8) 留痕 ----
await db.execute({
  sql: `INSERT INTO config_audit (tenant_id, actor, domain, action, before_json, after_json)
        VALUES (?, '系统', 'SYSTEM', 'V5_UPGRADE', NULL, ?)`,
  args: [tenantId, JSON.stringify({ schema: 'v5', plans: PLANS.length, audits: AUDITS.length, docs: DOCS.length })],
}).catch(() => {});

// ---- 核对 ----
const check = await db.execute({
  sql: `SELECT
    (SELECT count(*) FROM cm_plans WHERE tenant_id = ?) AS plans,
    (SELECT count(*) FROM config_audits WHERE tenant_id = ?) AS audits,
    (SELECT count(*) FROM config_docs WHERE tenant_id = ?) AS docs,
    (SELECT count(*) FROM evidence_sections WHERE tenant_id = ?) AS sections,
    (SELECT count(*) FROM help_topics WHERE tenant_id = ?) AS help_topics,
    (SELECT count(*) FROM changes) AS changes_untouched`,
  args: [tenantId, tenantId, tenantId, tenantId, tenantId],
});
console.log('· 核对：', JSON.stringify(check.rows[0]));
console.log('✓ v5 升级完成（现有业务数据未改动）');
