'use client';

import { useState } from 'react';

interface UserOption {
  id: number;
  name: string;
  role_code: string;
}

/** 单次登录请求最长等待时间 */
const REQUEST_TIMEOUT_MS = 20000;

/** 登录请求：超时、断网、服务异常统一转成中文提示，不把浏览器原话显示给用户 */
async function postJson<T = unknown>(url: string, body: unknown, fallback: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  let data: { error?: unknown } | null = null;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: ctrl.signal,
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    const aborted = ctrl.signal.aborted || (e instanceof Error && e.name === 'AbortError');
    throw new Error(aborted ? '连接超时，请检查网络后重试' : '网络连接失败，请检查网络后重试');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const serverMsg = typeof data?.error === 'string' ? data.error : '';
    throw new Error(serverMsg || (res.status >= 500 ? `服务暂时不可用（${res.status}），请稍后重试` : fallback));
  }
  return data as T;
}

const ROLE_NAMES: Record<string, string> = {
  DESIGN_ENG: '设计工程师',
  CM_ENGINEER: '构型管理工程师',
  QUALITY_ENG: '质量工程师',
  AIRWORTHINESS: '适航管理',
  PRODUCTION: '生产',
  DEPT_DIRECTOR: '部门总监',
  TECH_DIRECTOR: '技术分管',
  CCB_CHAIR: '构型管理委员会主任',
};

const field =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-klein-600 focus:ring-2 focus:ring-klein-600/20';

export default function LoginPage() {
  const [step, setStep] = useState<'tenant' | 'user'>('tenant');
  const [slug, setSlug] = useState('demo');
  const [passcode, setPasscode] = useState('demo123');
  const [users, setUsers] = useState<UserOption[]>([]);
  const [tenantName, setTenantName] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [pin, setPin] = useState('1234');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitTenant(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const data = await postJson<{ tenant: { name: string }; users: UserOption[] }>(
        '/api/auth/tenant',
        { slug, passcode },
        '通道验证失败',
      );
      setUsers(data.users);
      setTenantName(data.tenant.name);
      setSelected(data.users[0]?.id ?? null);
      setStep('user');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '通道验证失败');
    } finally {
      setBusy(false);
    }
  }

  async function submitUser(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) {
      setErr('请选择用户');
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      await postJson('/api/auth/session', { userId: selected, pin }, '登录失败');
      // 整页进入工作台：不依赖页面内跳转，线路不稳时不会停在「登录中…」
      window.location.assign('/app');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '登录失败';
      // 通道验证结果由浏览器 Cookie 保留；被浏览器拦下时说明原因和处理办法
      setErr(
        msg.includes('请先通过通道密码验证')
          ? '浏览器未保留通道验证结果。请允许本站使用 Cookie，或返回上一步重新验证。'
          : msg,
      );
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen bg-white">
      {/* 品牌区 */}
      <aside className="relative hidden w-[44%] max-w-xl shrink-0 overflow-hidden bg-klein-600 text-white lg:block">
        <div
          aria-hidden="true"
          className="absolute -left-28 top-1/2 h-[460px] w-[460px] -translate-y-1/2 rounded-full border-[72px] border-klein-700"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-36 -right-28 h-[380px] w-[380px] rounded-[56px] bg-klein-500/40"
        />
        <div className="relative flex h-full flex-col justify-between p-10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-white text-sm font-bold tracking-tight text-klein-700">
              CM
            </div>
            <span className="text-base font-semibold">构型管理平台</span>
          </div>
          <div className="text-sm text-white/70">Configuration Management</div>
        </div>
      </aside>

      <section className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-klein-600 text-sm font-bold tracking-tight text-white">
              CM
            </div>
            <span className="text-sm font-semibold text-slate-800">构型管理平台</span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {step === 'tenant' ? '登录' : tenantName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {step === 'tenant' ? '输入通道标识与通道密码' : '选择用户并输入 PIN'}
          </p>

          {step === 'tenant' ? (
            <form onSubmit={submitTenant} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">通道标识</label>
                <input
                  className={field}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="demo"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">通道密码</label>
                <input
                  className={field}
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="demo123"
                />
              </div>
              {err ? <p role="alert" className="text-[13px] text-rose-600">{err}</p> : null}
              <button
                type="submit"
                disabled={busy}
                className="h-9 w-full rounded-md bg-klein-600 text-sm font-medium text-white transition hover:bg-klein-500 disabled:opacity-50"
              >
                {busy ? '验证中…' : '进入通道'}
              </button>
            </form>
          ) : (
            <form onSubmit={submitUser} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">选择用户</label>
                <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-1.5">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelected(u.id)}
                      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition ${
                        selected === u.id
                          ? 'bg-klein-50 text-klein-700 ring-1 ring-inset ring-klein-200'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-medium">{u.name}</span>
                      <span className="text-xs text-slate-500">{ROLE_NAMES[u.role_code] ?? u.role_code}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">PIN</label>
                <input
                  className={`${field} tracking-[0.3em]`}
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="1234"
                  maxLength={8}
                />
              </div>
              {err ? <p role="alert" className="text-[13px] text-rose-600">{err}</p> : null}
              <button
                type="submit"
                disabled={busy}
                className="h-9 w-full rounded-md bg-klein-600 text-sm font-medium text-white transition hover:bg-klein-500 disabled:opacity-50"
              >
                {busy ? '登录中…' : '登录'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('tenant');
                  setErr(null);
                }}
                className="w-full text-center text-xs text-slate-500 hover:text-slate-700"
              >
                返回上一步
              </button>
            </form>
          )}

          <p className="mt-8 text-center text-xs text-slate-400">演示通道 demo / demo123　PIN 1234</p>
        </div>
      </section>
    </main>
  );
}
