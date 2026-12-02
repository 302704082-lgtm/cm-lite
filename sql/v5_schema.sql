-- ============================================================
-- cm-lite v5 · 航空整机厂取证链路补齐（只增不改，可重复执行）
-- 只补齐「制度内容」，不加元模型层、不引入客户自定义对象结构。
-- 全部默认值为虚构脱敏值，不含公司名、客户代码、真实单号格式、表单版式。
-- ============================================================

-- 1) 体系文件 / 构型管理计划：制度顶层，版本 + 批准 + 生效
CREATE TABLE IF NOT EXISTS cm_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_kind TEXT NOT NULL DEFAULT 'PLAN' CHECK (doc_kind IN ('PLAN','PROCEDURE','SPEC')),
  rev TEXT NOT NULL DEFAULT 'V1.0',
  status TEXT NOT NULL DEFAULT 'EFFECTIVE' CHECK (status IN ('DRAFT','APPROVED','EFFECTIVE','OBSOLETE')),
  approved_by TEXT,
  effective_from TEXT,
  scope TEXT,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_cm_plans_tenant ON cm_plans(tenant_id, id);

-- 2) 构型审核：功能构型审核 FCA / 物理构型审核 PCA / 文实符合性核查
CREATE TABLE IF NOT EXISTS config_audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  audit_type TEXT NOT NULL DEFAULT 'FCA' CHECK (audit_type IN ('FCA','PCA','COMPLIANCE')),
  baseline_id INTEGER,
  title TEXT NOT NULL,
  checklist_json TEXT NOT NULL DEFAULT '[]',
  conclusion TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('DRAFT','OPEN','CLOSED')),
  auditor TEXT,
  audit_date TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_config_audits_tenant ON config_audits(tenant_id, id);

-- 3) 构型文件受控台账：编号 / 版本 / 关联构型项 / 审批发放 / 保存期限
CREATE TABLE IF NOT EXISTS config_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_kind TEXT NOT NULL DEFAULT 'DRAWING',
  rev TEXT NOT NULL DEFAULT 'V1.0',
  ci_pn TEXT,
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','APPROVED','OBSOLETE')),
  issue_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (issue_status IN ('DRAFT','ISSUED','RECALLED')),
  effective_from TEXT,
  retention TEXT,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_config_docs_tenant ON config_docs(tenant_id, id);
CREATE INDEX IF NOT EXISTS idx_config_docs_ci ON config_docs(tenant_id, ci_pn);

-- 4) 证据包额外章节登记：词条联动的落点（新增词条自动带出一章）
CREATE TABLE IF NOT EXISTS evidence_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  section_key TEXT NOT NULL,
  title TEXT NOT NULL,
  domain_key TEXT NOT NULL DEFAULT '',     -- 对应域开关；空=始终显示
  source_key TEXT NOT NULL DEFAULT 'custom', -- plan/audit/doc/custom
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_no INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, section_key)
);
