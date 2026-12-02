-- ============================================================
-- cm-lite v4 · 名称 / 编号 / 追溯 / 配置中心（只增不改）
-- 不碰任何现有业务表及其 CHECK 约束；可重复执行。
-- 全部默认值为虚构脱敏值，不含任何公司名、客户代码、单号格式。
-- ============================================================

-- 1) 单据名称字典：内部槽位不变（受现有 CHECK 约束），中文名与显示代号可配
CREATE TABLE IF NOT EXISTS doc_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  slot TEXT NOT NULL,                 -- 内部槽位：CHANGE_REQUEST / CHANGE / CHANGE_NOTICE / PROBLEM / VERIFY ...
  code TEXT NOT NULL,                 -- 显示代号：ECR / CR / ECN / PR / AR ...
  name_zh TEXT NOT NULL,              -- 界面优先显示的中文名
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  UNIQUE (tenant_id, slot)
);

-- 2) 通用编号规则：一个对象类型一条规则，带版本 + 生效日，只影响新建单据
CREATE TABLE IF NOT EXISTS id_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  object_type TEXT NOT NULL,          -- doc_types.slot 或 CI / BASELINE / DOC / MINUTE / EVIDENCE
  prefix TEXT NOT NULL DEFAULT '',
  sep TEXT NOT NULL DEFAULT '-',
  use_year INTEGER NOT NULL DEFAULT 1,
  seq_width INTEGER NOT NULL DEFAULT 3,
  seq_start INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  effective_from TEXT NOT NULL DEFAULT '2026-01-01',
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, object_type, version)
);

-- 3) 编号流水：按对象+年月计数（版本固定 0，换规则版本不重置流水）
CREATE TABLE IF NOT EXISTS id_sequences (
  tenant_id INTEGER NOT NULL,
  object_type TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  ym TEXT NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, object_type, version, ym)
);

-- 3b) 编号登记表：全局唯一仲裁，保证改规则 / 改回旧前缀 / 并发都不撞历史号
CREATE TABLE IF NOT EXISTS id_registry (
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  object_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);

-- 4) 配置改动留痕（只追加；应用层不提供修改/删除）
CREATE TABLE IF NOT EXISTS config_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  actor TEXT NOT NULL,
  domain TEXT NOT NULL,               -- NAMING / IDENT / DOMAIN / FLOW / GATE / COLUMN
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- 5) 系统配置：4 域开关、第十菜单口令、菜单露出、帮助版本等
CREATE TABLE IF NOT EXISTS sys_config (
  tenant_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (tenant_id, key)
);

-- 6) AR 验证单据：验证从「一个布尔开关」升为有编号的独立单据
CREATE TABLE IF NOT EXISTS ars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,                 -- 由编号规则生成
  change_id INTEGER,                  -- 关联变更（CR）
  need_verify TEXT NOT NULL DEFAULT 'YES' CHECK (need_verify IN ('YES','NO')),
  exempt_reason TEXT,
  plan_no TEXT,
  report_no TEXT,
  conclusion TEXT,                    -- 验证结论（台账里缺的那一列）
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PLANNED','REPORTED','CLOSED')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);

-- 7) 影响项闭环：给现有影响分析补「是否需改 / 归口 / 责任人 / 是否改完 / 关联文件号」
CREATE TABLE IF NOT EXISTS impact_closures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  change_id INTEGER NOT NULL,
  impact_key TEXT NOT NULL,
  impact_label TEXT NOT NULL DEFAULT '',
  need_change TEXT NOT NULL DEFAULT 'TBD' CHECK (need_change IN ('YES','NO','TBD')),
  dept TEXT,
  owner TEXT,
  done TEXT NOT NULL DEFAULT 'NO' CHECK (done IN ('YES','NO','NA')),
  doc_no TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, change_id, impact_key)
);

-- 8) 会议纪要「节点证据位」：不做成第 7 张受控表单，只记编号/日期/结论/附件通道
CREATE TABLE IF NOT EXISTS minutes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  node_key TEXT NOT NULL,             -- 挂在哪类节点：CHANGE_REVIEW / CONCESSION / BASELINE_RELEASE ...
  target_type TEXT NOT NULL DEFAULT '',
  target_id INTEGER NOT NULL DEFAULT 0,
  meeting_date TEXT,
  conclusion TEXT,
  attachment_no TEXT,                 -- 文件编号 / 上传通道引用（不存正文）
  template_used TEXT,                 -- 可选模板代号，空=不用模板
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);

-- 9) 节点配置：哪些节点要纪要、是否必填、模板是否启用
CREATE TABLE IF NOT EXISTS minute_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  node_key TEXT NOT NULL,
  node_name TEXT NOT NULL,
  requires INTEGER NOT NULL DEFAULT 1,
  required INTEGER NOT NULL DEFAULT 0,
  template_enabled INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, node_key)
);

-- 10) PR 问题报告：制造/现场发现问题的触发源
CREATE TABLE IF NOT EXISTS prs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT,
  source TEXT,                        -- 发现环节：制造 / 检验 / 试飞 / 外场
  sn TEXT,
  batch TEXT,
  station TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','LINKED','CLOSED')),
  disposition TEXT,                   -- TO_CHANGE / TO_DEVIATION / CLOSED_DIRECT
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  closed_at TEXT,
  UNIQUE (tenant_id, code)
);

-- 11) 问题报告多对多关联：一个问题可引多个变更，多个问题可并成一个变更
CREATE TABLE IF NOT EXISTS pr_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  pr_id INTEGER NOT NULL,
  target_type TEXT NOT NULL,          -- change / deviation / ar
  target_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, pr_id, target_type, target_id)
);

-- 12) 帮助中心：说明书 / 白话解释 / 示例，界面上不再铺解释文案
CREATE TABLE IF NOT EXISTS help_topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  topic_key TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body_json TEXT NOT NULL DEFAULT '[]',
  sort_no INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, topic_key)
);

-- 13) 状态一览表列配置：列不再写死
CREATE TABLE IF NOT EXISTS trace_columns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  col_key TEXT NOT NULL,
  col_label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_no INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, col_key)
);

-- 14) 偏离 / 让步唯一编号映射：不改 deviations 表结构，历史单据也能补号
CREATE TABLE IF NOT EXISTS deviation_codes (
  tenant_id INTEGER NOT NULL,
  deviation_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  PRIMARY KEY (tenant_id, deviation_id)
);

CREATE INDEX IF NOT EXISTS idx_ars_change ON ars(tenant_id, change_id);
CREATE INDEX IF NOT EXISTS idx_impact_change ON impact_closures(tenant_id, change_id);
CREATE INDEX IF NOT EXISTS idx_minutes_target ON minutes(tenant_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_prs_status ON prs(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_pr_links_pr ON pr_links(tenant_id, pr_id);
CREATE INDEX IF NOT EXISTS idx_config_audit ON config_audit(tenant_id, id);
