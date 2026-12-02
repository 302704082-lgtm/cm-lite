#!/usr/bin/env python3
"""
cm-lite v5 全链路冒烟：体系文件 / 构型审核 / 构型文件 / 词条增删联动 /
一览表列增删 / 客户层级裁剪 / 证据包增章 / 老数据不变。

前提：跑过 v5-upgrade.mjs，服务已用「本地库」启动（不连云端 Turso）。
运行：python scripts/smoke-v5.py [http://localhost:3002]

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
STAMP = time.strftime('%H%M%S')


def check(label, cond, extra=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f'  OK  {label}')
    else:
        FAIL += 1
        print(f'  FAIL  {label}  {str(extra)[:200]}')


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

    def req(self, path, data=None, raw=False, method=None):
        body = json.dumps(data).encode('utf-8') if data is not None else None
        m = method or ('POST' if body is not None else 'GET')
        headers = {'Content-Type': 'application/json'} if body is not None else {}
        if self.cookies:
            headers['Cookie'] = '; '.join(f'{k}={v}' for k, v in self.cookies.items())
        r = urllib.request.Request(BASE + path, data=body, method=m, headers=headers)
        try:
            with self.opener.open(r, timeout=25) as resp:
                self.absorb(resp.headers)
                status, text = resp.status, resp.read().decode('utf-8-sig', 'replace')
        except urllib.error.HTTPError as e:
            self.absorb(e.headers)
            status, text = e.code, e.read().decode('utf-8-sig', 'replace')
        except Exception as e:
            return 0, str(e)
        if raw:
            return status, text
        try:
            return status, json.loads(text)
        except Exception:
            return status, text

    def login(self, user_id, pin='1234'):
        self.req('/api/auth/tenant', {'slug': 'demo', 'passcode': 'demo123'})
        return self.req('/api/auth/session', {'userId': user_id, 'pin': pin})


c = Client()
st, tenant = c.req('/api/auth/tenant', {'slug': 'demo', 'passcode': 'demo123'})
check('通道登录', st == 200 and isinstance(tenant, dict) and 'users' in tenant, tenant)
uid = next((u['id'] for u in tenant['users'] if u['role_code'] == 'DESIGN_ENG'), None)
st, _ = c.req('/api/auth/session', {'userId': uid, 'pin': '1234'})
check('选人登录', st == 200, st)

# ---- 老数据基线 ----
st, trace_before = c.req('/api/trace?mode=json')
before_count = len(trace_before) if isinstance(trace_before, list) else len(trace_before.get('rows', [])) if isinstance(trace_before, dict) else 0

# ---- 1) 新页面 ----
for path, kw in [('/app/plans', '体系文件'), ('/app/audits', '构型审核'),
                 ('/app/docs', '构型文件'), ('/app/help', '帮助')]:
    st, page = c.req(path, raw=True)
    check(f'新页面 {path}', st == 200 and kw in page, st)

# ---- 2) 三块接口读 ----
st, plans = c.req('/api/plans')
check('体系文件列表可读', st == 200 and len(plans.get('rows', [])) >= 4, st)
st, audits = c.req('/api/audits')
check('构型审核列表可读', st == 200 and len(audits.get('rows', [])) >= 3, st)
st, docs = c.req('/api/docs')
check('构型文件列表可读', st == 200 and len(docs.get('rows', [])) >= 6, st)

# ---- 3) 三块新建 + 编号唯一 ----
st, p = c.req('/api/plans', {
    'title': f'冒烟体系文件 {STAMP}', 'doc_kind': 'PROCEDURE', 'rev': 'V1.0',
    'scope': '冒烟', 'note': '自动测试'}, raw=False)
check('新建体系文件', st == 201 and bool(p.get('row', {}).get('code')), (st, p))
plan_code = p.get('row', {}).get('code', '')

st, a = c.req('/api/audits', {
    'audit_type': 'FCA', 'title': f'冒烟审核 {STAMP}',
    'items': ['检查项一', '检查项二', '检查项三'], 'auditor': '冒烟'})
check('新建构型审核', st == 201 and len(a.get('row', {}).get('checklist', [])) == 3, (st, a))
audit_id = a.get('row', {}).get('id', 0)
audit_code = a.get('row', {}).get('code', '')

st, d = c.req('/api/docs', {
    'title': f'冒烟构型文件 {STAMP}', 'doc_kind': 'SPEC', 'rev': 'V1.0',
    'ci_pn': 'EX-TEST-001', 'retention': '长期'})
check('新建构型文件', st == 201 and bool(d.get('row', {}).get('code')), (st, d))
doc_id = d.get('row', {}).get('id', 0)
doc_code = d.get('row', {}).get('code', '')

codes = [x for x in [plan_code, audit_code, doc_code] if x]
check('新建单据均有唯一编号', len(codes) == 3 and len(set(codes)) == 3, codes)
st, plans2 = c.req('/api/plans')
all_codes = [r['code'] for r in plans2.get('rows', [])]
check('新号不与历史号撞车', all_codes.count(plan_code) == 1, plan_code)

# ---- 4) 状态推进（PATCH） ----
st, _ = c.req('/api/plans', {'id': p['row']['id'], 'status': 'EFFECTIVE'}, method='PATCH')
check('体系文件状态推进', st == 200, st)

checks = [{'key': 'item_1', 'label': '检查项一', 'result': 'PASS', 'note': ''},
          {'key': 'item_2', 'label': '检查项二', 'result': 'PASS', 'note': ''},
          {'key': 'item_3', 'label': '检查项三', 'result': 'NA', 'note': ''}]
st, _ = c.req('/api/audits', {
    'id': audit_id, 'checklist': checks, 'conclusion': '冒烟结论：符合', 'status': 'CLOSED'}, method='PATCH')
check('审核检查项与结论保存', st == 200, st)
st, audits2 = c.req('/api/audits')
one = next((x for x in audits2.get('rows', []) if x['id'] == audit_id), {})
check('审核结论已落库', one.get('conclusion') == '冒烟结论：符合' and one.get('status') == 'CLOSED', one)

st, _ = c.req('/api/docs', {
    'id': doc_id, 'approval_status': 'APPROVED', 'issue_status': 'ISSUED'}, method='PATCH')
check('构型文件审批发放', st == 200, st)
st, docs2 = c.req('/api/docs')
one = next((x for x in docs2.get('rows', []) if x['id'] == doc_id), {})
check('审批与发放状态已落库', one.get('approvalStatus') == 'APPROVED' and one.get('issueStatus') == 'ISSUED', one)

# ---- 5) 证据包增章 ----
st, ev = c.req('/api/evidence', raw=True)
check('证据包可导出', st == 200 and len(ev) > 1500, st)
for name in ['构型管理计划与体系文件', '构型审核记录', '构型文件受控台账']:
    check(f'证据包含新章「{name}」', name in ev, name)
check('证据包仍含原有章节', all(x in ev for x in ['会议纪要', '问题报告', '验证', '追溯台账', '受控表单']))
check('证据包含新建记录', f'冒烟体系文件 {STAMP}' in ev and '冒烟结论：符合' in ev)

# ---- 6) 配置中心：口令 ----
st, _ = c.req('/api/config/unlock', {'action': 'lock'})
st, j = c.req('/api/config')
check('未解锁不给明细', st == 200 and j.get('unlocked') is False and j.get('entries') == [], str(j)[:120])
st, _ = c.req('/api/config/unlock', {'action': 'unlock', 'passcode': 'wrong'})
check('错误口令被拒', st == 403, st)
st, j = c.req('/api/config/unlock', {'action': 'unlock', 'passcode': 'config2026'})
check('正确口令解锁', st == 200 and j.get('unlocked') is True, str(j)[:120])

# ---- 7) 词条增删联动（一次新增，四处自动长出） ----
entry_code = f'T{STAMP}'
entry_name = f'冒烟词条{STAMP}'
st, j = c.req('/api/config', {'section': 'entry_add', 'code': entry_code, 'nameZh': entry_name})
check('新增词条', st == 201 and j.get('entry', {}).get('slot', '').startswith('CUSTOM_'), (st, j))
slot = j.get('entry', {}).get('slot', '')

st, j = c.req('/api/config')
entries = j.get('entries', [])
rules = j.get('rules', [])
columns = j.get('columns', [])
check('联动①名称字典出现新词条', any(e['slot'] == slot for e in entries), slot)
check('联动②编号规则自动带出', any(r['objectType'] == slot for r in rules), slot)
check('联动③一览表列自动带出', any(x['colKey'].startswith('x_' + slot.lower()) for x in columns), slot)
st, ev2 = c.req('/api/evidence', raw=True)
check('联动④证据包章节自动带出', f'{entry_name}记录' in ev2, entry_name)

st, _ = c.req('/api/config', {'section': 'entry_toggle', 'slot': slot, 'enabled': False})
st, ev3 = c.req('/api/evidence', raw=True)
check('停用词条后证据包章节收回', f'{entry_name}记录' not in ev3)
st, j = c.req('/api/config')
check('停用词条后列同步停用',
      any(x['colKey'].startswith('x_' + slot.lower()) and not x['enabled'] for x in j.get('columns', [])))
st, _ = c.req('/api/config', {'section': 'entry_toggle', 'slot': slot, 'enabled': True})
st, ev4 = c.req('/api/evidence', raw=True)
check('重新启用后章节恢复', f'{entry_name}记录' in ev4)

# ---- 8) 一览表列增删 ----
col_key = f'x_smoke_{STAMP}'
st, _ = c.req('/api/config', {'section': 'column_add', 'colKey': col_key, 'colLabel': '冒烟列'})
check('新增一览表列', st == 200, st)
st, j = c.req('/api/config')
check('新列已出现在配置', any(x['colKey'] == col_key for x in j.get('columns', [])))
st, _ = c.req('/api/config', {'section': 'column_remove', 'colKey': col_key})
st, j = c.req('/api/config')
check('移除列后停用且不物理删', any(x['colKey'] == col_key and not x['enabled'] for x in j.get('columns', [])))

# ---- 9) 客户层级裁剪（未来小厂版删减） ----
st, _ = c.req('/api/config', {'section': 'tier_preset', 'preset': 'lite'})
check('切换精简版', st == 200, st)
st, j = c.req('/api/config')
check('精简版关掉三个域', all(j['cfg'][k] == '0' for k in ['tier.plan', 'tier.audit', 'tier.doc']), j.get('cfg'))
st, page = c.req('/app', raw=True)
check('精简版菜单不再显示体系组', st == 200 and '体系文件' not in page and '构型审核' not in page, st)
for path in ['/app/plans', '/app/audits', '/app/docs']:
    st, page = c.req(path, raw=True)
    check(f'精简版 {path} 不可用', st == 200 and '未启用' in page, st)
st, ev5 = c.req('/api/evidence', raw=True)
check('精简版证据包自动删掉三章',
      all(x not in ev5 for x in ['构型管理计划与体系文件', '构型审核记录', '构型文件受控台账']))
st, _ = c.req('/api/config', {'section': 'tier_preset', 'preset': 'full'})
st, ev6 = c.req('/api/evidence', raw=True)
check('切回完整版章节恢复', all(x in ev6 for x in ['构型管理计划与体系文件', '构型审核记录', '构型文件受控台账']))

# ---- 10) 留痕与老数据 ----
st, j = c.req('/api/config')
check('配置改动全程留痕', len(j.get('audit', [])) >= 5, len(j.get('audit', [])))

# ---- 11) 复位到出厂（保证本地库干净，后续 v4 回归不受本脚本影响） ----
st, _ = c.req('/api/config', {'section': 'reset'})
check('回到默认', st == 200, st)
st, j = c.req('/api/config')
enabled_cols = [x for x in j.get('columns', []) if x['enabled']]
check('回到默认后内置列恢复 17 列', len(enabled_cols) == 17, len(enabled_cols))
check('回到默认后自定义词条停用', all(not e['enabled'] for e in j.get('entries', [])), j.get('entries'))
st, ev7 = c.req('/api/evidence', raw=True)
check('回到默认后自定义章节收回', f'{entry_name}记录' not in ev7)
check('回到默认后三个体系章节仍在', all(x in ev7 for x in ['构型管理计划与体系文件', '构型审核记录', '构型文件受控台账']))

st, _ = c.req('/api/config/unlock', {'action': 'lock'})
check('验证后重新上锁', st == 200, st)

st, trace_after = c.req('/api/trace?mode=json')
after_count = len(trace_after) if isinstance(trace_after, list) else len(trace_after.get('rows', [])) if isinstance(trace_after, dict) else 0
check('既有变更数据未被改动', before_count == after_count, (before_count, after_count))

print(f'\nv5 冒烟：通过 {PASS} 项，失败 {FAIL} 项')
raise SystemExit(1 if FAIL else 0)
