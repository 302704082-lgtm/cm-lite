#!/usr/bin/env node
/**
 * cm-lite v4 升级（只增不改，本地 / 云端通用，幂等）
 *
 *   本地：node scripts/v4-upgrade.mjs --local
 *   云端：node scripts/v4-upgrade.mjs            （读 .env.local 里的 Turso 凭据）
 *
 * 只建新表、只灌默认配置；不修改、不删除任何现有业务表与业务数据。
 * 全部默认值为虚构脱敏值，不含公司名、客户代码、真实单号格式。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import bcrypt from 'bcryptjs';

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

// ---- 1) 新表（executeMultiple 保序，避免索引先于建表） ----
const schema = fs.readFileSync(path.join(root, 'sql/v4_schema.sql'), 'utf8');
await db.executeMultiple(schema);
console.log('· v4_schema.sql 已执行');

// ---- 1b) 回填编号登记表：升级前已发出的单号也算「已占用」 ----
for (const t of ['prs', 'ars', 'minutes', 'deviation_codes', 'changes', 'baselines']) {
  await db.execute({
    sql: `INSERT OR IGNORE INTO id_registry (tenant_id, code, object_type)
          SELECT tenant_id, code, ? FROM ${t} WHERE code IS NOT NULL AND code <> ''`,
    args: [t],
  }).catch(() => {}); // 老库可能没这张表 / 没这列，容错跳过
}
console.log('· 已有单号已回填编号登记表');

const tenant = await db.execute('SELECT id FROM tenants ORDER BY id LIMIT 1');
const tenantId = Number(tenant.rows[0]?.id ?? 1);

async function ignore(sql, args = []) {
  await db.execute({ sql: `INSERT OR IGNORE ${sql}`, args });
}

// ---- 2) 名称字典：内部槽位不变，中文名与代号可配 ----
// 现有 changes.kind 的 PR/CR/CN 是数据库 CHECK 约束，保持不动；
// 界面一律显示中文名，代号只是可改的「显示代号」。
const DOC_TYPES = [
  ['CHANGE_REQUEST', 'ECR', '变更申请', '旧系统内部槽位 PR，界面不再显示 PR'],
  ['CHANGE', 'CR', '变更', '旧系统内部槽位 CR'],
  ['CHANGE_NOTICE', 'ECN', '变更通知', '旧系统内部槽位 CN'],
  ['PROBLEM', 'PR', '问题报告', '制造/现场发现问题的触发源'],
  ['VERIFY', 'AR', '验证', '验证方案、报告与结论'],
  ['DEVIATION', 'DEV', '偏离', ''],
  ['CONCESSION', 'CON', '让步', ''],
  ['BASELINE', 'BL', '基线', ''],
  ['CI', 'CI', '构型项', ''],
  ['DOC', 'DOC', '构型文件', ''],
  ['MINUTE', 'MIN', '会议纪要', '节点证据位，不是受控表单模板'],
  ['EVIDENCE', 'EVP', '证据包', ''],
];
for (const [slot, code, nameZh, note] of DOC_TYPES) {
  await ignore(
    `INTO doc_types (tenant_id, slot, code, name_zh, enabled, note) VALUES (?,?,?,?,1,?)`,
    [tenantId, slot, code, nameZh, note],
  );
}
// 只增不改：把库里可能残留的旧口径显示名纠正为本次拍板口径（不改 slot / 不改业务数据）
await db.execute({
  sql: `UPDATE doc_types SET code = ?, name_zh = ? WHERE tenant_id = ? AND slot = 'CHANGE_REQUEST' AND name_zh = '变更提案'`,
  args: ['ECR', '变更申请', tenantId],
});
console.log(`· 名称字典 ${DOC_TYPES.length} 条`);

// ---- 3) 通用编号规则：每个对象一条，带版本 + 生效日 ----
const ID_RULES = [
  ['CHANGE_REQUEST', 'ECR'], ['CHANGE', 'CR'], ['CHANGE_NOTICE', 'ECN'],
  ['PROBLEM', 'PR'], ['VERIFY', 'AR'], ['DEVIATION', 'DEV'], ['CONCESSION', 'CON'],
  ['BASELINE', 'BL'], ['CI', 'CI'], ['DOC', 'DOC'], ['MINUTE', 'MIN'], ['EVIDENCE', 'EVP'],
];
for (const [objectType, prefix] of ID_RULES) {
  await ignore(
    `INTO id_rules (tenant_id, object_type, prefix, sep, use_year, seq_width, seq_start, version, effective_from, enabled, note)
     VALUES (?,?,?,'-',1,3,1,1,'2026-01-01',1,?)`,
    [tenantId, objectType, prefix, '通用虚构格式，可随时改；改后只影响新建单据'],
  );
}
console.log(`· 编号规则 ${ID_RULES.length} 条（v1）`);

// ---- 3b) 给历史偏离 / 让步补唯一编号（只写新映射表，不动 deviations 表） ----
const devs = await db.execute({
  sql: `SELECT d.id, d.kind FROM deviations d
         WHERE d.tenant_id = ? AND NOT EXISTS (
           SELECT 1 FROM deviation_codes c WHERE c.tenant_id = d.tenant_id AND c.deviation_id = d.id
         ) ORDER BY d.id`,
  args: [tenantId],
});
let devSeq = 0;
for (const d of devs.rows) {
  devSeq += 1;
  const objectType = String(d.kind) === 'CONCESSION' ? 'CONCESSION' : 'DEVIATION';
  const prefix = ID_RULES.find((r) => r[0] === objectType)?.[1] ?? 'DEV';
  await db.execute({
    sql: `INSERT OR IGNORE INTO deviation_codes (tenant_id, deviation_id, code) VALUES (?,?,?)`,
    args: [tenantId, Number(d.id), `${prefix}-2026-${String(devSeq).padStart(3, '0')}`],
  });
}
console.log(`· 历史偏离 / 让步补号 ${devs.rows.length} 条`);

// ---- 4) 系统配置：4 域开关 / 第十菜单口令 / 菜单露出 ----
const CONFIG = [
  ['domain.naming', '1'],
  ['domain.ident', '1'],
  ['domain.flow', '1'],
  ['domain.gate', '1'],
  ['domain.column', '1'],
  ['menu.config.visible', '1'],       // 按客户层级露出；小厂部署时改 0 即完全隐藏
  ['gate.require_identifier', '1'],  // 进审批/冻结/关闭前强制补齐唯一编号
  ['features.problem_sn', '1'],       // 问题报告的 SN/批次/工位字段可关
  ['features.minute_template', '1'], // 会议纪要模板可选、可停用
];
for (const [key, value] of CONFIG) {
  await ignore(`INTO sys_config (tenant_id, key, value) VALUES (?,?,?)`, [tenantId, key, value]);
}
// 默认口令（演示值，管理员进第十菜单后可在配置中心改）
const passRow = await db.execute({
  sql: `SELECT value FROM sys_config WHERE tenant_id = ? AND key = 'config.passcode_hash'`,
  args: [tenantId],
});
if (passRow.rows.length === 0) {
  await db.execute({
    sql: `INSERT INTO sys_config (tenant_id, key, value) VALUES (?, 'config.passcode_hash', ?)`,
    args: [tenantId, bcrypt.hashSync('config2026', 10)],
  });
}
console.log(`· 系统配置 ${CONFIG.length} 项 + 访问口令`);

// ---- 5) 会议纪要节点：只挂节点，不做成表单模板 ----
const NODES = [
  ['CHANGE_REVIEW', '变更可行性评审', 1, 0],
  ['BASELINE_RELEASE', '基线发布', 1, 0],
  ['CONCESSION', '偏离让步评审', 1, 0],
  ['VERIFICATION_REVIEW', '验证评审', 0, 0],
  ['CCB_REVIEW', '构型委员会评审', 0, 0],
];
for (const [key, name, requires, required] of NODES) {
  await ignore(
    `INTO minute_nodes (tenant_id, node_key, node_name, requires, required, template_enabled, enabled)
     VALUES (?,?,?,?,?,1,1)`,
    [tenantId, key, name, requires, required],
  );
}
console.log(`· 纪要节点 ${NODES.length} 个`);

// ---- 6) 一览表列配置：不再写死 13 列 ----
const COLS = [
  ['pn', '编号 / 件号'], ['name', '名称'], ['rev', '当前版本'], ['doc_no', '关联文件号'],
  ['doc_rev', '文件版本'], ['status', '受控状态'], ['change_code', '最新变更单号'],
  ['change_title', '变更内容'], ['class_result', '类别'], ['change_status', '变更状态'],
  ['rev_count', '版本数'], ['complete', '记录完整性'], ['owner', '责任部门 / 人'],
  ['ecr_code', '变更申请编号'], ['ar_code', '验证编号'], ['ar_conclusion', '验证结论'],
  ['closure', '影响项闭环'],
];
for (let i = 0; i < COLS.length; i++) {
  const [key, label] = COLS[i];
  await ignore(`INTO trace_columns (tenant_id, col_key, col_label, enabled, sort_no) VALUES (?,?,?,1,?)`, [tenantId, key, label, i + 1]);
}
console.log(`· 一览表列 ${COLS.length} 列（可增减）`);

// ---- 7) 帮助中心：说明书 / 白话解释 / 示例，界面上不再铺解释文案 ----
const HELP = [
  {
    key: 'overview', title: '这个平台是做什么的', sort: 1,
    summary: '把纸面制度变成系统里绕不过去的规矩，并自动攒出可交付的证据材料。',
    body: [
      { type: 'text', text: '平台管四件事：给每个对象一个唯一编号、让每步动作都留下不可改的记录、把该走的审批变成闸门、最后按配置自动汇编成一套可打印的材料。' },
      { type: 'steps', title: '一条变更从头到尾', items: ['现场发现问题 → 问题报告', '判定后转变更申请或偏离让步', '可行性评审（可挂会议纪要）', '按类别走审批链，每步签署', '验证并出具结论', '关闭后自动进入追溯台账与证据包'] },
      { type: 'figure', fig: 'chain' },
    ],
  },
  {
    key: 'terms', title: '名词对照', sort: 2,
    summary: '本平台用的代号都是可改的显示名，不是行业标准。',
    body: [
      { type: 'table', headers: ['代号', '中文名', '说明'], rows: [
        ['ECR', '变更申请', '提出要改，还没批准'],
        ['CR', '变更', '正式变更单，带审批链'],
        ['ECN', '变更通知', '变更批准后的执行通知'],
        ['PR', '问题报告', '制造/现场发现问题的触发源'],
        ['AR', '验证', '验证方案、报告与结论'],
        ['SoD', '职责分离', '同一个人不能又拟制又批准'],
        ['闸门', '强制拦截', '条件不满足就不许进入下一步'],
      ] },
      { type: 'text', text: '代号和中文名都能在「配置中心 → 名称字典」里改；不同客户叫法不同时，不用改代码。' },
    ],
  },
  {
    key: 'ids', title: '唯一编号怎么来的', sort: 3,
    summary: '一个对象类型一条规则，带版本和生效日，只影响新建单据。',
    body: [
      { type: 'text', text: '编号由「前缀 + 分隔 + 年月 + 流水」拼成，例如 ECR-2026-001。前缀、分隔、是否带年月、流水几位都能改。' },
      { type: 'text', text: '规则一改就生成一个新版本，已经发出去的旧单号永远显示当时的号，不会回溯重算。草稿态可以空着，但一进审批、冻结或关闭，系统会强制补齐。' },
      { type: 'table', headers: ['对象', '默认前缀', '示例'], rows: [
        ['变更申请', 'ECR', 'ECR-2026-001'], ['变更', 'CR', 'CR-2026-001'],
        ['变更通知', 'ECN', 'ECN-2026-001'], ['问题报告', 'PR', 'PR-2026-001'],
        ['验证', 'AR', 'AR-2026-001'], ['会议纪要', 'MIN', 'MIN-2026-001'],
      ] },
    ],
  },
  {
    key: 'trace', title: '追溯台账看什么', sort: 4,
    summary: '只读汇总，不用手工再抄一遍。',
    body: [
      { type: 'text', text: '追溯台账的数据全部来自主流程，页面没有编辑按钮。你要补的「是否需要修改 / 修改是否完毕」在变更详情的影响项里逐项标，标完自动汇总到这里。' },
      { type: 'table', headers: ['列', '来源'], rows: [
        ['变更原因', '变更申请'], ['是否需要验证', '验证单据'],
        ['各部门文件是否需修改', '影响项闭环'], ['修改是否完毕', '影响项闭环'],
        ['验证结论', '验证单据'],
      ] },
      { type: 'text', text: '偏离与让步各有独立台账页签，口径可在名称字典里改，不写死任何行业的叫法。' },
    ],
  },
  {
    key: 'minutes', title: '会议纪要放哪里', sort: 5,
    summary: '只放一个证据位：编号、日期、结论、附件编号。',
    body: [
      { type: 'text', text: '变更可行性评审、基线发布、偏离让步等节点可以挂纪要。模板是可选的，不需要就关掉；本期只记录文件编号或上传通道引用，不强制套模板。' },
      { type: 'text', text: '挂上去的纪要会自动进入证据包「会议纪要与评审记录」一章，不会出现「界面上有、交材料时找不到」。' },
    ],
  },
  {
    key: 'config', title: '配置中心（第十菜单）', sort: 6,
    summary: '改规矩的地方，需要口令才能进入。',
    body: [
      { type: 'text', text: '前九个菜单是干活的地方，这里是改规矩的地方。四个域可以分别开关：编号规则、表单与自定义字段、流程步骤增删、闸门开关与强度。' },
      { type: 'text', text: '每一次改动都会留痕（谁、什么时候、改成什么），随时能一键回到默认。不同层级的客户看到的菜单不一样：刚起步的小厂可以完全不显示这个入口。' },
      { type: 'steps', title: '改动纪律', items: ['改规矩只影响新建单据', '历史数据一律不动', '所有改动只追加留痕', '随时可回到默认'] },
    ],
  },
  {
    key: 'evidence', title: '证据包能直接交吗', sort: 7,
    summary: '按生效规矩的材料清单自动汇编，带封面与目录。',
    body: [
      { type: 'text', text: '证据包是一整套 HTML 材料，浏览器或 WPS 打开后可以打印 / 另存为 PDF。材料清单、类别口径、基线口径都来自配置，换一套规矩不用改代码。' },
      { type: 'text', text: '正式提交前仍需按本单位制度履行签署盖章手续；系统生成的是底稿与证据汇编。' },
    ],
  },
];
for (const h of HELP) {
  await ignore(
    `INTO help_topics (tenant_id, topic_key, title, summary, body_json, sort_no, enabled) VALUES (?,?,?,?,?,?,1)`,
    [tenantId, h.key, h.title, h.summary, JSON.stringify(h.body), h.sort],
  );
}
console.log(`· 帮助主题 ${HELP.length} 条`);

// ---- 8) 留痕一条升级事件（只追加） ----
await db.execute({
  sql: `INSERT INTO config_audit (tenant_id, actor, domain, action, before_json, after_json)
        VALUES (?, '系统', 'SYSTEM', 'V4_UPGRADE', NULL, ?)`,
  args: [tenantId, JSON.stringify({ schema: 'v4', docTypes: DOC_TYPES.length, idRules: ID_RULES.length })],
});

// ---- 核对 ----
const check = await db.execute({
  sql: `SELECT
    (SELECT count(*) FROM doc_types WHERE tenant_id = ?) AS doc_types,
    (SELECT count(*) FROM id_rules WHERE tenant_id = ?) AS id_rules,
    (SELECT count(*) FROM sys_config WHERE tenant_id = ?) AS sys_config,
    (SELECT count(*) FROM minute_nodes WHERE tenant_id = ?) AS minute_nodes,
    (SELECT count(*) FROM help_topics WHERE tenant_id = ?) AS help_topics,
    (SELECT count(*) FROM trace_columns WHERE tenant_id = ?) AS trace_columns,
    (SELECT count(*) FROM changes) AS changes_untouched`,
  args: [tenantId, tenantId, tenantId, tenantId, tenantId, tenantId],
});
console.log('· 核对：', JSON.stringify(check.rows[0]));
console.log('✓ v4 升级完成（现有业务数据未改动）');
