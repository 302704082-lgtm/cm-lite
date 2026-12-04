// 规则配置的字段清单 + 校验逻辑
// 前后端共用。本文件只定义「有哪些配置项」和「按填的值是否完整」，
// 不预填任何业务值 —— 空白就是这里一行值都没有。

export type FieldKind = 'text' | 'number' | 'switch';

export interface FieldDef {
  key: string;
  /** 字段名（界面上显示） */
  label: string;
  /** 字段说明（鼠标悬停显示） */
  hint: string;
  /** 示例值，作为输入框占位显示 */
  suggestion: string;
  placeholder: string;
  kind: FieldKind;
  required?: boolean;
}

export interface SectionDef {
  key: string;
  title: string;
  desc: string;
  fields: FieldDef[];
}

export const SECTIONS: SectionDef[] = [
  {
    key: 'IDENT',
    title: '件号规则',
    desc: '',
    fields: [
      {
        key: 'model_code',
        label: '机型代号',
        hint: '用作件号第一段',
        suggestion: 'EX40',
        placeholder: 'EX40',
        kind: 'text',
        required: true,
      },
      {
        key: 'pn_prefix',
        label: '件号前缀',
        hint: '留空则以机型代号作为第一段',
        suggestion: '',
        placeholder: '留空则同机型代号',
        kind: 'text',
      },
      {
        key: 'pn_segments',
        label: '件号段数',
        hint: '如 3 表示「机型-专业-流水」三段式',
        suggestion: '3',
        placeholder: '3',
        kind: 'number',
        required: true,
      },
      {
        key: 'pn_sep',
        label: '段间分隔符',
        hint: '',
        suggestion: '-',
        placeholder: '-',
        kind: 'text',
      },
      {
        key: 'pn_seq_width',
        label: '流水号位数',
        hint: '如 3 位为 001',
        suggestion: '3',
        placeholder: '3',
        kind: 'number',
      },
      {
        key: 'rev_format',
        label: '版本格式',
        hint: '如 A/B/C 或 V1.0',
        suggestion: 'V1.0',
        placeholder: 'V1.0',
        kind: 'text',
        required: true,
      },
      {
        key: 'three_f_new_pn',
        label: '外形 / 配合 / 功能变化时强制换新件号',
        hint: '启用后，大改不可仅升版本',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
    ],
  },
  {
    key: 'CHANGE',
    title: '更改类别',
    desc: '',
    fields: [
      {
        key: 'class_codes',
        label: '更改类别代号',
        hint: '以逗号分隔，与类别名称顺序对应',
        suggestion: 'I,II,III',
        placeholder: 'I,II,III',
        kind: 'text',
        required: true,
      },
      {
        key: 'class_labels',
        label: '更改类别名称',
        hint: '以逗号分隔，与类别代号顺序对应',
        suggestion: '大改,中改,小改',
        placeholder: '大改,中改,小改',
        kind: 'text',
        required: true,
      },
      {
        key: 'roles',
        label: '签署角色',
        hint: '以逗号分隔，审批步骤从中选择',
        suggestion: '设计,构型,质量,适航,技术分管,CCB',
        placeholder: '设计,构型,质量,适航',
        kind: 'text',
        required: true,
      },
      {
        key: 'sod_enabled',
        label: '启用职责分离',
        hint: '拟制人与批准人不得为同一人',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
      {
        key: 'verify_required',
        label: '关闭前须验证通过',
        hint: '',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
      {
        key: 'class_reason_required',
        label: '改级须填写理由',
        hint: '类别与判据建议不一致时必填',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
    ],
  },
  {
    key: 'BASELINE',
    title: '基线',
    desc: '',
    fields: [
      {
        key: 'baseline_kinds',
        label: '基线类型',
        hint: '以逗号分隔',
        suggestion: '需求,设计,取证,生产',
        placeholder: '需求,设计,取证,生产',
        kind: 'text',
      },
      {
        key: 'frozen_no_edit',
        label: '冻结后禁止直接修改版本',
        hint: '修改须走变更流程',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
    ],
  },
  {
    key: 'IMPACT',
    title: '影响分析',
    desc: '',
    fields: [
      {
        key: 'impact_items',
        label: '影响分析项',
        hint: '以逗号分隔，每项须逐项确认',
        suggestion: '互换性,接口,件号,在制品,库存,已交付品,工艺工装,成本进度,通知',
        placeholder: '互换性,接口,在制品',
        kind: 'text',
        required: true,
      },
      {
        key: 'wip_requires_action',
        label: '在制品受影响时须填写处理意见',
        hint: '',
        suggestion: '是',
        placeholder: '是 / 否',
        kind: 'switch',
      },
    ],
  },
  {
    key: 'EVIDENCE',
    title: '证据包',
    desc: '',
    fields: [
      {
        key: 'evidence_title',
        label: '证据包标题',
        hint: '',
        suggestion: '构型状态与更改证据包',
        placeholder: '构型状态与更改证据包',
        kind: 'text',
      },
      {
        key: 'evidence_items',
        label: '证据包材料清单',
        hint: '以逗号分隔，顺序即目录顺序',
        suggestion: '构型清单,设计基线,更改清单,审批记录,验证结果,偏离记录,纪实时间线,符合性矩阵',
        placeholder: '构型清单,更改清单,审批记录',
        kind: 'text',
        required: true,
      },
    ],
  },
];

export const ALL_FIELDS: FieldDef[] = SECTIONS.flatMap((s) => s.fields);

export interface ProfileStep {
  class_code: string;
  step_no: number;
  step_name: string;
  role_code: string;
}

export interface PreviewInput {
  values: Record<string, string>;
  steps: ProfileStep[];
}

export interface PreviewResult {
  ok: boolean;
  missing: string[];
  warnings: string[];
  sample_pn: string | null;
  chains: { cls: string; label: string; steps: string[] }[];
  impact: string[];
  evidence: string[];
  summary: string;
}

function splitList(v: string | undefined): string[] {
  return (v ?? '')
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isYes(v: string | undefined): boolean {
  return (v ?? '').trim() === '是';
}

/** 按填好的配置推演一遍规则（沙盒，不写业务数据） */
export function preview(input: PreviewInput): PreviewResult {
  const v = input.values ?? {};
  const missing: string[] = [];
  const warnings: string[] = [];

  for (const f of ALL_FIELDS) {
    if (f.required && !(v[f.key] ?? '').trim()) missing.push(f.label);
  }

  const classes = splitList(v.class_codes);
  const labels = splitList(v.class_labels);
  const roles = splitList(v.roles);
  const impact = splitList(v.impact_items);
  const evidence = splitList(v.evidence_items);

  if (classes.length === 0 && (v.class_codes ?? '').trim()) {
    warnings.push('类别代号无法解析，请以逗号分隔');
  }
  if (classes.length !== labels.length) {
    warnings.push(`类别代号 ${classes.length} 个、类别名称 ${labels.length} 个，数量不一致`);
  }
  if (roles.length === 0 && (v.roles ?? '').trim()) {
    warnings.push('签署角色无法解析，请以逗号分隔');
  }

  // 件号示例
  const segN = Math.max(1, Math.min(6, Number(v.pn_segments) || 0));
  const sep = (v.pn_sep ?? '').trim() || '-';
  const width = Math.max(1, Math.min(8, Number(v.pn_seq_width) || 3));
  const first = (v.pn_prefix ?? '').trim() || (v.model_code ?? '').trim() || 'XXX';
  const seq = '1'.padStart(width, '0');
  const samplePn = missing.includes('机型代号') || missing.includes('件号段数')
    ? null
    : [first, ...Array.from({ length: Math.max(0, segN - 2) }, () => 'FC'), seq].join(sep);

  // 各类别的审批链
  const chains = classes.map((cls, i) => {
    const label = labels[i] ?? cls;
    const rows = input.steps
      .filter((s) => s.class_code === cls)
      .sort((a, b) => a.step_no - b.step_no);
    return {
      cls,
      label,
      steps: rows.map((s) => `${s.step_no}. ${s.step_name || '（未命名）'} → ${s.role_code || '（未选角色）'}`),
    };
  });

  for (const c of chains) {
    if (c.steps.length === 0) {
      missing.push(`「${c.label}」类别的审批步骤（至少 1 步）`);
    }
    for (const s of input.steps.filter((x) => x.class_code === c.cls)) {
      if (!s.step_name.trim()) warnings.push(`「${c.label}」第 ${s.step_no} 步未填写名称`);
      if (roles.length > 0 && s.role_code.trim() && !roles.includes(s.role_code.trim())) {
        warnings.push(`「${c.label}」第 ${s.step_no} 步的角色「${s.role_code}」不在签署角色清单中`);
      }
    }
  }

  if (isYes(v.sod_enabled)) {
    for (const c of chains) {
      if (c.steps.length === 1) {
        warnings.push(`「${c.label}」仅 1 步，无法实现职责分离（建议至少 2 步）`);
      }
    }
  }
  if (!isYes(v.verify_required)) warnings.push('未启用「关闭前须验证通过」');
  if (!isYes(v.frozen_no_edit)) warnings.push('未启用「冻结后禁止直接修改版本」');
  if (!isYes(v.three_f_new_pn)) warnings.push('未启用「外形 / 配合 / 功能变化时强制换新件号」');
  if (impact.length === 0) warnings.push('影响分析项为空');
  if (evidence.length === 0) warnings.push('证据包材料清单为空');

  const ok = missing.length === 0;
  const firstChain = chains.find((c) => c.steps.length > 0);
  const summary = ok
    ? `校验通过。件号示例 ${samplePn ?? '（未生成）'}；` +
      `${firstChain ? `「${firstChain.label}」审批 ${firstChain.steps.length} 步（${firstChain.steps.map((s) => s.split('. ')[1]?.split(' → ')[0]).join(' → ')}）；` : ''}` +
      `影响分析 ${impact.length} 项；证据包 ${evidence.length} 份。${warnings.length ? `提醒 ${warnings.length} 条。` : ''}`
    : `未通过，缺 ${missing.length} 项：${missing.join('、')}`;

  return {
    ok,
    missing,
    warnings,
    sample_pn: samplePn,
    chains,
    impact,
    evidence,
    summary,
  };
}
