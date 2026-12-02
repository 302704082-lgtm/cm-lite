#!/usr/bin/env python3
"""
cm-lite v4 全链路冒烟：名称字典 / 通用编号规则（带版本）/ 追溯闭环 /
AR 验证 / 会议纪要证据位 / PR 问题报告 / 配置中心口令与审计 / 证据包增章 / 导出列可配。

前提：跑过 v4-upgrade.mjs，服务已启动（本地库，不连云端）。
运行：python scripts/smoke-v4.py [http://localhost:3002]

注意：本脚本会写入测试数据，只用于本地库；线上只跑只读检查，不要用本脚本打线上。
"""
import json
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3002'
PASS = 0
FAIL = 0


def check(label, cond, extra=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f'  ✓ {label}')
    else:
        FAIL += 1
        print(f'  ✗ {label}  {extra}')


class Client:
    """手动维护 Cookie：生产构建下 cookie 带 Secure，标准 CookieJar 在 http 上不回送。"""
    def __init__(self):
        self.cookies = {}
        self.opener = urllib.request.build_opener()

    def absorb(self, msg):
        for line in msg.get_all('Set-Cookie') or []:
            first = line.split(';', 1)[0].strip()
            if '=' not in first:
                continue
            k, v = first.split('=', 1)
            k, v = k.strip(), v.strip()
            if not v or 'max-age=0' in line.lower().replace(' ', ''):
                self.cookies.pop(k, None)
            else:
                self.cookies[k] = v

    def req(self, path, data=None, raw=False):
        body = json.dumps(data).encode('utf-8') if data is not None else None
        method = 'POST' if body is not None else 'GET'
        headers = {'Content-Type': 'application/json'} if body is not None else {}
        if self.cookies:
            headers['Cookie'] = '; '.join(f'{k}={v}' for k, v in self.cookies.items())
        r = urllib.request.Request(BASE + path, data=body, method=method, headers=headers)
        try:
            with self.opener.open(r, timeout=25) as resp:
                self.absorb(resp.headers)
                status, text = resp.status, resp.read().decode('utf-8-sig', 'replace')
        except urllib.error.HTTPError as e:
            self.absorb(e.headers)
            status, text = e.code, e.read().decode('utf-8-sig', 'replace')
        if raw:
            return status, text
        try:
            return status, json.loads(text)
        except Exception:
            return status, text

    def login(self, user_id, pin='1234'):
        self.req('/api/auth/tenant', {'slug': 'demo', 'passcode': 'demo123'})
        return self.req('/api/auth/session', {'userId': user_id, 'pin': pin})


RULE = lambda prefix: {
    'objectType': 'PROBLEM', 'prefix': prefix, 'sep': '-', 'useYear': 1,
    'seqWidth': 3, 'seqStart': 1, 'effectiveFrom': '2026-01-01',
    'enabled': 1, 'note': '冒烟测试规则',
}

COLS = [
    ('pn', '编号 / 件号'), ('name', '名称'), ('rev', '当前版本'), ('doc_no', '关联文件号'),
    ('doc_rev', '文件版本'), ('status', '受控状态'), ('change_code', '最新变更单号'),
    ('change_title', '变更内容'), ('class_result', '类别'), ('change_status', '变更状态'),
    ('rev_count', '版本数'), ('complete', '记录完整性'), ('owner', '责任部门 / 人'),
    ('ecr_code', '变更申请编号'), ('ar_code', '验证编号'), ('ar_conclusion', '验证结论'),
    ('closure', '影响项闭环'),
]


def main():
    print(f'目标：{BASE}\n')
    boot = Client()
    st, tenant = boot.req('/api/auth/tenant', {'slug': 'demo', 'passcode': 'demo123'})
    check('通道登录 demo/demo123', st == 200 and isinstance(tenant, dict) and 'users' in tenant, str(tenant)[:160])
    if not isinstance(tenant, dict) or 'users' not in tenant:
        return 1
    by_role = {}
    for u in tenant['users']:
        by_role.setdefault(u['role_code'], u['id'])

    def cli(role):
        c = Client()
        st, _ = c.login(by_role[role])
        check(f'{role} 登录', st == 200)
        return c

    c = cli('DESIGN_ENG')
    stamp = str(int(time.time()))[-6:]

    # ---------- A. 新页面与底座 ----------
    for path, kw in [
        ('/app/problems', '问题报告'), ('/app/trace', '追溯台账'),
        ('/app/config', '配置中心'), ('/app/help', '帮助与说明'),
    ]:
        st, page = c.req(path, raw=True)
        check(f'页面可打开 {path}', st == 200 and kw in page, str(st))
    st, page = c.req('/app/help', raw=True)
    check('帮助中心收录说明书主题（不在业务页铺解释）',
          st == 200 and all(x in page for x in ['唯一编号', '名词对照', '会议纪要', '配置中心']), str(st))
    st, page = c.req('/app/flows', raw=True)
    check('流程配置页已移除大白话说明卡', st == 200 and '大白话' not in page and '这是什么' not in page, str(st))
    st, page = c.req('/app/forms', raw=True)
    check('受控表单页已移除一句话说明卡', st == 200 and '一句话说明白' not in page, str(st))

    # ---------- B. 配置中心：口令 + 审计 + 名称字典 ----------
    st, j = c.req('/api/config/unlock', {'action': 'lock'})
    st, j = c.req('/api/config')
    check('未解锁时配置中心只露开关、不给明细',
          st == 200 and isinstance(j, dict) and j.get('unlocked') is False and j.get('names') == [], str(j)[:160])
    st, j = c.req('/api/config/unlock', {'action': 'unlock', 'passcode': 'wrong-pass'})
    check('错误口令被拒（403）', st == 403, f'{st} {j}'[:180])
    st, j = c.req('/api/config/unlock', {'action': 'unlock', 'passcode': 'config2026'})
    check('正确口令解锁配置中心', st == 200 and isinstance(j, dict) and j.get('unlocked') is True, f'{st} {j}'[:180])
    st, j = c.req('/api/config')
    # v5 起客户可自行新增词条，配置中心条数不再固定；回归只校验「出厂项仍在 + 新项不破坏」
    check('解锁后可读名称字典（出厂项齐全）',
          st == 200 and len(j.get('names', [])) >= 12
          and {n['slot'] for n in j.get('names', [])} >= {'CHANGE_REQUEST', 'CHANGE', 'CHANGE_NOTICE', 'PROBLEM', 'VERIFY'},
          str(len(j.get('names', []))))
    check('解锁后可读编号规则（出厂项齐全）',
          st == 200 and len(j.get('rules', [])) >= 12
          and any(r['objectType'] == 'CHANGE' for r in j.get('rules', [])),
          str(len(j.get('rules', []))))
    check('解锁后可读一览表列（出厂项齐全）',
          st == 200 and len(j.get('columns', [])) >= 17
          and any(c['colKey'] == 'pn' for c in j.get('columns', [])),
          str(len(j.get('columns', []))))
    check('配置改动只追加留痕', st == 200 and len(j.get('audit', [])) >= 1, str(len(j.get('audit', []))))
    names = {n['slot']: n for n in j.get('names', [])}
    check('名称字典 ECR＝变更申请', names.get('CHANGE_REQUEST', {}).get('code') == 'ECR'
          and names.get('CHANGE_REQUEST', {}).get('nameZh') == '变更申请')
    check('名称字典 PR＝问题报告', names.get('PROBLEM', {}).get('code') == 'PR'
          and names.get('PROBLEM', {}).get('nameZh') == '问题报告')
    check('名称字典 AR＝验证', names.get('VERIFY', {}).get('code') == 'AR')
    check('名称字典 ECN＝变更通知', names.get('CHANGE_NOTICE', {}).get('code') == 'ECN')
    check('名称字典 CR＝变更', names.get('CHANGE', {}).get('code') == 'CR')

    # ---------- C. 编号规则：示例预览 / 版本化 / 只影响新单 ----------
    st, j = c.req('/api/config', {'section': 'preview', 'item': RULE('PRE')})
    check('编号规则示例预览', st == 200 and 'PRE-2026-001' in j.get('samples', []), str(j)[:200])
    st, j = c.req('/api/config', {'section': 'ident', 'item': RULE('PRX')})
    check('保存规则生成新版本', st == 200 and int(j.get('version', 0)) >= 2, str(j)[:200])
    st, j = c.req('/api/prs', {'title': f'冒烟问题 A-{stamp}', 'reason': '规则版本验证',
                                 'source': '制造', 'sn': 'SN-001', 'batch': 'B1', 'station': '总装'})
    prx_code = j.get('row', {}).get('code', '') if isinstance(j, dict) else ''
    check('新问题报告按新规则出号（PRX-）', st == 201 and prx_code.startswith('PRX-'), f'{st} {j}'[:220])
    st, j = c.req('/api/config', {'section': 'ident', 'item': RULE('PR')})
    check('规则改回默认前缀 PR', st == 200, str(j)[:160])
    st, j = c.req('/api/prs', {'title': f'冒烟问题 B-{stamp}', 'reason': '规则回退验证'})
    pr_code = j.get('row', {}).get('code', '') if isinstance(j, dict) else ''
    check('改回后新单用 PR-', st == 201 and pr_code.startswith('PR-'), f'{st} {j}'[:200])
    st, j = c.req('/api/prs')
    codes = [r['code'] for r in j.get('rows', [])]
    check('已发出的老单号不回溯重算', prx_code in codes and prx_code.startswith('PRX-'), prx_code)

    # ---------- D. 追溯台账取一个真实变更 id ----------
    st, j = c.req('/api/trace?mode=json')
    rows = j.get('rows', []) if isinstance(j, dict) else []
    change_id = rows[0].get('changeId') if rows else None
    check('追溯台账 JSON 可读且有数据', st == 200 and bool(change_id), str(j)[:200])
    if not change_id:
        print('\n结果：无法取得变更 id，后续链路跳过')
        print(f'\n结果：通过 {PASS} 项，失败 {FAIL} 项')
        return 1

    st, page = c.req(f'/app/changes/{change_id}', raw=True)
    check('变更详情页挂出影响项闭环 / 验证 / 会议纪要',
          st == 200 and all(x in page for x in ['影响项闭环', '验证', '会议纪要']), str(st))

    # ---------- E. AR 验证单据 ----------
    st, j = c.req('/api/ars', {'change_id': change_id, 'need_verify': 'NO'})
    check('免验不填理由 → 400', st == 400, f'{st} {j}'[:200])
    st, j = c.req('/api/ars', {'change_id': change_id, 'need_verify': 'YES',
                                'plan_no': f'PLAN-{stamp}', 'report_no': f'RPT-{stamp}',
                                'conclusion': '验证通过，符合批准构型'})
    ar_code = j.get('row', {}).get('code', '') if isinstance(j, dict) else ''
    check('AR 验证单据有唯一编号', st == 201 and ar_code.startswith('AR-'), f'{st} {j}'[:220])
    check('AR 填了结论即闭环', isinstance(j, dict) and j.get('row', {}).get('status') == 'CLOSED', str(j)[:200])
    st, j = c.req('/api/ars')
    check('验证列表可读到新单据', st == 200 and any(r['code'] == ar_code for r in j.get('rows', [])), str(st))
    ar_id = next((r['id'] for r in j.get('rows', []) if r['code'] == ar_code), None)
    if ar_id:
        st, j = c.req(f'/api/ars/{ar_id}', {'report_no': f'RPT2-{stamp}'})
        check('验证单据可补充更新', st == 200, f'{st} {j}'[:180])

    # ---------- F. 会议纪要节点证据位 ----------
    st, j = c.req('/api/minutes')
    nodes = j.get('nodes', []) if isinstance(j, dict) else []
    check('纪要节点配置可读', st == 200 and len(nodes) >= 3, str(len(nodes)))
    node_key = nodes[0]['nodeKey'] if nodes else 'CHANGE_REVIEW'
    st, j = c.req('/api/minutes', {'node_key': node_key, 'target_type': 'change',
                                   'target_id': change_id, 'meeting_date': '2026-11-29',
                                   'attachment_no': f'MIN-FILE-{stamp}', 'conclusion': '评审通过，同意转正式变更'})
    mn_code = j.get('row', {}).get('code', '') if isinstance(j, dict) else ''
    check('会议纪要有唯一编号', st == 201 and mn_code.startswith('MIN-'), f'{st} {j}'[:220])
    st, j = c.req('/api/minutes')
    check('纪要列表可读到新记录', st == 200 and any(r['code'] == mn_code for r in j.get('rows', [])), str(st))
    st, j = c.req('/api/minutes', {'node_key': 'NOT_EXIST_NODE', 'target_type': 'change', 'target_id': change_id})
    check('不存在的纪要节点被拒', st == 400, f'{st} {j}'[:180])

    # ---------- G. 影响项闭环 ----------
    items = [
        {'impact_key': 'interchange', 'impact_label': '互换性', 'need_change': 'YES',
         'dept': '设计部', 'owner': '张工', 'done': 'YES', 'doc_no': f'DOC-{stamp}-A'},
        {'impact_key': 'interface', 'impact_label': '接口影响', 'need_change': 'YES',
         'dept': '工艺部', 'owner': '李工', 'done': 'NO', 'doc_no': ''},
        {'impact_key': 'stock', 'impact_label': '库存', 'need_change': 'NO',
         'dept': '', 'owner': '', 'done': 'NA', 'doc_no': ''},
    ]
    st, j = c.req('/api/closures', {'change_id': change_id, 'items': items})
    check('影响项闭环可保存', st == 200, f'{st} {j}'[:200])
    st, j = c.req(f'/api/closures?changeId={change_id}')
    saved = j.get('rows', []) if isinstance(j, dict) else []
    check('闭环状态读回（含是否需改 / 是否改完 / 关联文件号）',
          st == 200 and len(saved) == 3 and any(x['done'] == 'YES' and x['docNo'] for x in saved),
          str(saved)[:240])

    # ---------- H. 追溯台账自动汇总（无需人工抄录） ----------
    st, j = c.req('/api/trace?mode=json')
    target = next((r for r in j.get('rows', []) if r['changeId'] == change_id), None)
    check('追溯台账自动出现验证编号与结论',
          bool(target) and ar_code in (target.get('arCode') or '') and '验证通过' in (target.get('arConclusion') or ''),
          str(target)[:260])
    check('追溯台账自动汇总关联文件需改 / 修改完毕',
          bool(target) and target.get('docNeeds', 0) >= 2 and target.get('docDone', 0) >= 1, str(target)[:260])
    check('追溯台账自动汇总影响项闭环', bool(target) and target.get('closureTotal', 0) == 3, str(target)[:260])
    st, csv = c.req('/api/trace?mode=csv', raw=True)
    head = csv.splitlines()[0] if csv else ''
    check('追溯台账可导出 CSV（含原因 / 验证 / 文件闭环列）',
          st == 200 and all(x in head for x in ['变更原因', '是否需要验证', '验证结论', '修改是否完毕']), head[:220])
    st, html = c.req('/api/trace?mode=html', raw=True)
    check('追溯台账可导出可打印 HTML', st == 200 and '变更追溯台账' in html and '@media print' in html, str(st))

    # ---------- I. PR 问题报告：触发源与关闭闸门 ----------
    st, j = c.req('/api/prs', {'title': f'冒烟问题 C-{stamp}', 'reason': '制造现场装不上，需要变更',
                                 'source': '制造', 'sn': 'SN-002', 'batch': 'B2', 'station': '总装'})
    pr_id = j.get('row', {}).get('id') if isinstance(j, dict) else None
    pr_c = j.get('row', {}).get('code', '') if isinstance(j, dict) else ''
    check('问题报告带 SN / 批次 / 工位', st == 201 and isinstance(j, dict)
          and j.get('row', {}).get('sn') == 'SN-002', f'{st} {j}'[:220])
    if pr_id:
        st, j = c.req(f'/api/prs/{pr_id}', {'action': 'CLOSE'})
        check('未关联任何后续单据就关闭 → 409', st == 409, f'{st} {j}'[:200])
        st, j = c.req(f'/api/prs/{pr_id}', {'action': 'CLOSE_DIRECT'})
        check('直接关闭不写处置说明 → 409', st == 409, f'{st} {j}'[:200])
        st, j = c.req(f'/api/prs/{pr_id}', {'action': 'LINK', 'target_type': 'change', 'target_id': change_id})
        check('问题报告可关联变更（多对多）', st == 200, f'{st} {j}'[:200])
        st, j = c.req(f'/api/prs/{pr_id}', {'action': 'CLOSE'})
        check('关联后关闭成功', st == 200, f'{st} {j}'[:200])
        st, j = c.req('/api/prs')
        pr_row = next((r for r in j.get('rows', []) if r['code'] == pr_c), None)
        check('问题报告状态变为已关闭且保留关联', bool(pr_row) and pr_row.get('status') == 'CLOSED'
              and len(pr_row.get('links', [])) >= 1, str(pr_row)[:240])
    st, j = c.req('/api/prs', {'title': f'冒烟问题 D-{stamp}', 'reason': '无需后续动作'})
    pr2_id = j.get('row', {}).get('id') if isinstance(j, dict) else None
    if pr2_id:
        st, j = c.req(f'/api/prs/{pr2_id}', {'action': 'CLOSE_DIRECT', 'disposition': '判定为误报，无需变更'})
        check('直接关闭（填处置说明）成功', st == 200, f'{st} {j}'[:200])

    # ---------- J. 证据包增章 ----------
    st, ev = c.req('/api/evidence', raw=True)
    check('证据包 HTTP 200', st == 200, str(st))
    check('证据包仍含原 8 份材料',
          all(x in ev for x in ['构型清单', '基线快照', '更改清单', '审批记录', '验证结果', '偏离记录', '纪实时间线', '符合性矩阵']))
    check('证据包含受控表单与签署记录', '受控表单与签署记录' in ev)
    check('证据包新增会议纪要 / 问题报告 / 验证 / 追溯台账章节',
          all(x in ev for x in ['会议纪要', '问题报告', '追溯台账']), str(st))
    check('证据包能查到刚登记的纪要编号与验证结论',
          mn_code in ev and '验证通过，符合批准构型' in ev, str(st))
    check('证据包列出材料份数', '材料份数' in ev, str(st))

    # ---------- K. 一览表列可配（导出列不再写死） ----------
    baseline_id = None
    for bid in range(1, 9):
        st, csv = c.req(f'/api/export?baselineId={bid}', raw=True)
        if st == 200:
            baseline_id = bid
            break
    check('状态一览表可导出（找到有效基线）', baseline_id is not None, str(baseline_id))
    if baseline_id:
        st, csv = c.req(f'/api/export?baselineId={baseline_id}', raw=True)
        n_all = csv.splitlines()[0].count(',') + 1
        check('默认导出 17 列（含 PR/AR/闭环列）',
              n_all == 17 and all(x in csv.splitlines()[0] for x in ['验证编号', '验证结论', '影响项闭环']),
              f'{n_all} 列')
        patched = [{'colKey': k, 'colLabel': l, 'enabled': 0 if k == 'owner' else 1} for k, l in COLS]
        st, j = c.req('/api/config', {'section': 'column', 'items': patched})
        check('关闭一列可保存', st == 200, f'{st} {j}'[:180])
        st, csv2 = c.req(f'/api/export?baselineId={baseline_id}', raw=True)
        n_few = csv2.splitlines()[0].count(',') + 1
        check('导出列随配置减少一列（无需改代码）', n_few == 16, f'{n_few} 列')
        st, j = c.req('/api/config', {'section': 'reset'})
        check('一键回到默认', st == 200, f'{st} {j}'[:180])
        st, csv3 = c.req(f'/api/export?baselineId={baseline_id}', raw=True)
        check('回到默认后导出恢复 17 列', csv3.splitlines()[0].count(',') + 1 == 17, str(st))

    # ---------- L. 编号必填闸门（配置化） ----------
    st, j = c.req('/api/config', {'section': 'domain', 'patch': {'gate.require_identifier': '1'}})
    check('编号闸门开关可配置', st == 200, f'{st} {j}'[:180])
    st, j = c.req('/api/config', {'section': 'reset'})
    check('末尾复位配置，不污染演示数据', st == 200, f'{st} {j}'[:180])
    st, j = c.req('/api/config/unlock', {'action': 'lock'})
    check('退出配置中心后重新上锁', st == 200 and isinstance(j, dict) and j.get('unlocked') is False, f'{st} {j}'[:180])

    print(f'\n结果：通过 {PASS} 项，失败 {FAIL} 项')
    return 0 if FAIL == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
