import { handle, ok, requireUser, ApiError } from '@/lib/api';
import { requireConfigAccess, hasConfigAccess } from '@/lib/config-session';
import {
  getDocNames, getConfig, listIdRules, listAudit, getTraceColumns,
  CONFIG_DEFAULTS, setConfig, setPasscode, audit, previewId, getEffectiveIdRule,
  FALLBACK_NAMES, FALLBACK_COLUMNS,
} from '@/lib/platform';
import {
  listCustomEntries, registerEntry, setEntryEnabled, addColumn, removeColumn, setTierPreset,
} from '@/lib/v5';
import { q1, exec } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// tier.preset 是「客户层级标记」，不是开关，不进域开关页签
const DOMAIN_KEYS = Object.keys(CONFIG_DEFAULTS).filter((k) => k !== 'tier.preset');

export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const unlocked = await hasConfigAccess(user.tenantId);
    const [names, rules, columns] = await Promise.all([
      getDocNames(user.tenantId),
      listIdRules(user.tenantId),
      getTraceColumns(user.tenantId),
    ]);
    const cfg = await getConfig(user.tenantId);
    // 未解锁也能看到域开关，方便知道「这个入口存在」；明细与审计要解锁后才给
    if (!unlocked) {
      return ok({ unlocked: false, cfg, domains: DOMAIN_KEYS, names: [], rules: [], columns: [], entries: [], audit: [] });
    }
    const [auditRows, entries] = await Promise.all([
      listAudit(user.tenantId, 60), listCustomEntries(user.tenantId),
    ]);
    return ok({ unlocked: true, cfg, domains: DOMAIN_KEYS, names, rules, columns, entries, audit: auditRows });
  });
}

/** 统一配置写入。section 决定改哪个域，所有改动先留痕再落库。 */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await requireUser();
    const actor = await requireConfigAccess(user.tenantId);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new ApiError(400, '参数非法');
    const section = String((body as Record<string, unknown>).section ?? '');

    // 1) 名称字典：改中文名 / 显示代号，不动内部槽位
    if (section === 'naming') {
      const items = (body as { items?: { slot: string; code: string; nameZh: string }[] }).items;
      if (!Array.isArray(items)) throw new ApiError(400, '缺少名称列表');
      const before = await getDocNames(user.tenantId);
      for (const it of items) {
        const slot = String(it.slot ?? '').trim();
        const code = String(it.code ?? '').trim().slice(0, 20);
        const nameZh = String(it.nameZh ?? '').trim().slice(0, 40);
        if (!slot || !code || !nameZh) continue;
        await exec(
          `INSERT INTO doc_types (tenant_id, slot, code, name_zh, enabled) VALUES (?,?,?,?,1)
           ON CONFLICT(tenant_id, slot) DO UPDATE SET code = excluded.code, name_zh = excluded.name_zh`,
          [user.tenantId, slot, code, nameZh],
        );
      }
      await audit(user.tenantId, actor, 'NAMING', 'UPDATE_DOC_TYPES', before, items);
      return ok({ ok: true });
    }

    // 2) 编号规则：每次保存生成「新版本」，历史版本保留、历史单号不回溯
    if (section === 'ident') {
      const it = (body as {
        item?: { objectType: string; prefix: string; sep: string; useYear: number; seqWidth: number; seqStart: number; effectiveFrom: string; enabled: number; note: string };
      }).item;
      if (!it?.objectType) throw new ApiError(400, '缺少对象类型');
      const before = await getEffectiveIdRule(user.tenantId, String(it.objectType));
      const maxRow = await q1<{ v: number }>(
        `SELECT COALESCE(MAX(version), 0) AS v FROM id_rules WHERE tenant_id = ? AND object_type = ?`,
        [user.tenantId, String(it.objectType)],
      ).catch(() => ({ v: 0 }));
      const nextVersion = Number(maxRow?.v ?? 0) + 1;
      await exec(
        `INSERT INTO id_rules
           (tenant_id, object_type, prefix, sep, use_year, seq_width, seq_start, version, effective_from, enabled, note, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%SZ','now'))`,
        [
          user.tenantId, String(it.objectType), String(it.prefix ?? '').trim().slice(0, 20),
          String(it.sep || '-').slice(0, 4), it.useYear ? 1 : 0,
          Math.max(1, Math.min(8, Number(it.seqWidth) || 3)),
          Math.max(1, Number(it.seqStart) || 1), nextVersion,
          String(it.effectiveFrom || '2026-01-01').slice(0, 10),
          it.enabled === 0 ? 0 : 1, String(it.note ?? '').slice(0, 200),
        ],
      );
      // 同对象只保留最新一版启用
      await exec(
        `UPDATE id_rules SET enabled = 0 WHERE tenant_id = ? AND object_type = ? AND version <> ?`,
        [user.tenantId, String(it.objectType), nextVersion],
      );
      await audit(user.tenantId, actor, 'IDENT', 'NEW_RULE_VERSION', before, { ...it, version: nextVersion });
      return ok({ ok: true, version: nextVersion });
    }

    // 3) 域开关 / 功能开关
    if (section === 'domain') {
      const patch = (body as { patch?: Record<string, string> }).patch;
      if (!patch || typeof patch !== 'object') throw new ApiError(400, '缺少配置');
      for (const [k, v] of Object.entries(patch)) {
        if (!DOMAIN_KEYS.includes(k)) continue;
        await setConfig(user.tenantId, actor, k, String(v) === '1' ? '1' : '0');
      }
      return ok({ ok: true });
    }

    // 4) 一览表列：开关与改名
    if (section === 'column') {
      const items = (body as { items?: { colKey: string; colLabel: string; enabled: number }[] }).items;
      if (!Array.isArray(items)) throw new ApiError(400, '缺少列列表');
      const before = await getTraceColumns(user.tenantId);
      for (let i = 0; i < items.length; i++) {
        const c = items[i];
        await exec(
          `INSERT INTO trace_columns (tenant_id, col_key, col_label, enabled, sort_no) VALUES (?,?,?,?,?)
           ON CONFLICT(tenant_id, col_key) DO UPDATE SET col_label = excluded.col_label,
             enabled = excluded.enabled, sort_no = excluded.sort_no`,
          [user.tenantId, String(c.colKey), String(c.colLabel).slice(0, 40), c.enabled ? 1 : 0, i + 1],
        );
      }
      await audit(user.tenantId, actor, 'COLUMN', 'UPDATE_COLUMNS', before, items);
      return ok({ ok: true });
    }

    // 5) 改口令
    if (section === 'passcode') {
      const passcode = String((body as { passcode?: string }).passcode ?? '');
      await setPasscode(user.tenantId, actor, passcode);
      return ok({ ok: true });
    }

    // 5b) 词条增删联动：新增一个词条，自动长出编号规则 / 一览表列 / 证据包章节
    if (section === 'entry_add') {
      const d = (body as { code?: string; nameZh?: string });
      const entry = await registerEntry(user.tenantId, actor, {
        code: String(d.code ?? ''), nameZh: String(d.nameZh ?? ''),
      });
      return ok({ entry }, 201);
    }

    // 5c) 停用 / 启用词条：四处一起收回或恢复，不物理删除
    if (section === 'entry_toggle') {
      const d = (body as { slot?: string; enabled?: boolean });
      const slot = String(d.slot ?? '');
      await setEntryEnabled(user.tenantId, actor, slot, !!d.enabled);
      return ok();
    }

    // 5d) 一览表列增删（停用而非物理删，导出列同步）
    if (section === 'column_add') {
      const d = (body as { colKey?: string; colLabel?: string });
      await addColumn(user.tenantId, actor, String(d.colKey ?? ''), String(d.colLabel ?? ''));
      return ok();
    }
    if (section === 'column_remove') {
      await removeColumn(user.tenantId, actor, String((body as { colKey?: string }).colKey ?? ''));
      return ok();
    }

    // 5e) 客户层级一键切换：完整版 / 精简版（只是关域开关，不改代码）
    if (section === 'tier_preset') {
      await setTierPreset(user.tenantId, actor, String((body as { preset?: string }).preset ?? ''));
      return ok();
    }

    // 6) 回到默认：只重置配置层，绝不碰业务数据
    if (section === 'reset') {
      const before = await getConfig(user.tenantId);
      for (const [k, v] of Object.entries(CONFIG_DEFAULTS)) {
        await setConfig(user.tenantId, actor, k, v);
      }
      for (const n of FALLBACK_NAMES) {
        await exec(
          `INSERT INTO doc_types (tenant_id, slot, code, name_zh, enabled) VALUES (?,?,?,?,1)
           ON CONFLICT(tenant_id, slot) DO UPDATE SET code = excluded.code, name_zh = excluded.name_zh`,
          [user.tenantId, n.slot, n.code, n.nameZh],
        );
      }
      for (let i = 0; i < FALLBACK_COLUMNS.length; i++) {
        const c = FALLBACK_COLUMNS[i];
        await exec(
          `INSERT INTO trace_columns (tenant_id, col_key, col_label, enabled, sort_no) VALUES (?,?,?,?,?)
           ON CONFLICT(tenant_id, col_key) DO UPDATE SET col_label = excluded.col_label,
             enabled = excluded.enabled, sort_no = excluded.sort_no`,
          [user.tenantId, c.colKey, c.colLabel, 1, i + 1],
        );
      }
      // v5：回到默认要真的恢复出厂——停用所有自定义词条（含联动出的列与证据包章节），
      // 内置列重新启用、自定义列停用；词条本身保留在列表里可随时重新启用，不做物理删。
      const customs = await listCustomEntries(user.tenantId);
      for (const e of customs) {
        if (e.enabled) await setEntryEnabled(user.tenantId, actor, e.slot, false);
      }
      await exec(
        `UPDATE trace_columns SET enabled = 0
          WHERE tenant_id = ? AND col_key NOT IN (${FALLBACK_COLUMNS.map(() => '?').join(',')})`,
        [user.tenantId, ...FALLBACK_COLUMNS.map((c) => c.colKey)],
      ).catch(() => {});
      await exec(
        `UPDATE evidence_sections SET enabled = CASE WHEN source_key = 'custom' THEN 0 ELSE 1 END
          WHERE tenant_id = ?`,
        [user.tenantId],
      ).catch(() => {});
      await audit(user.tenantId, actor, 'DOMAIN', 'RESET_DEFAULTS', before, CONFIG_DEFAULTS);
      return ok({ ok: true });
    }

    // 7) 编号示例预览（不写库）
    if (section === 'preview') {
      const it = (body as { item?: Record<string, unknown> }).item;
      if (!it) throw new ApiError(400, '缺少规则');
      const rule = {
        id: 0, objectType: String(it.objectType ?? ''),
        prefix: String(it.prefix ?? ''), sep: String(it.sep || '-'),
        useYear: it.useYear ? 1 : 0, seqWidth: Math.max(1, Math.min(8, Number(it.seqWidth) || 3)),
        seqStart: Math.max(1, Number(it.seqStart) || 1), version: 1,
        effectiveFrom: String(it.effectiveFrom || '2026-01-01'), enabled: 1, note: '',
      };
      return ok({ samples: [1, 2, 12].map((n) => previewId(rule, n)) });
    }

    throw new ApiError(400, `未知的配置分区：${section}`);
  });
}
