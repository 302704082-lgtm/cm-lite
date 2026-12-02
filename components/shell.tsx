'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type NavItem = { href: string; label: string; lock?: boolean };
type NavGroup = { title: string; items: NavItem[] };
type Tier = { plan: boolean; audit: boolean; doc: boolean };

function groups(showConfig: boolean, tier: Tier): NavGroup[] {
  const tierItems: NavItem[] = [
    ...(tier.plan ? [{ href: '/app/plans', label: '体系文件' }] : []),
    ...(tier.doc ? [{ href: '/app/docs', label: '构型文件' }] : []),
    ...(tier.audit ? [{ href: '/app/audits', label: '构型审核' }] : []),
  ];
  const g: NavGroup[] = [
    { title: '构型', items: [
      { href: '/app', label: '总览' },
      { href: '/app/structure', label: '构型项' },
      { href: '/app/baselines', label: '基线' },
    ] },
    ...(tierItems.length ? [{ title: '体系', items: tierItems }] : []),
    { title: '变更', items: [
      { href: '/app/changes', label: '变更' },
      { href: '/app/problems', label: '问题报告' },
      { href: '/app/deviations', label: '偏离 / 让步' },
    ] },
    { title: '台账与表单', items: [
      { href: '/app/records', label: '台账中心' },
      { href: '/app/trace', label: '追溯台账' },
      { href: '/app/forms', label: '受控表单' },
    ] },
    { title: '管理', items: [
      { href: '/app/flows', label: '流程配置' },
      { href: '/app/rules', label: '规则配置' },
      ...(showConfig ? [{ href: '/app/config', label: '配置中心', lock: true } as NavItem] : []),
    ] },
  ];
  return g;
}

const LOCK = (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export default function Shell({
  children,
  user,
  showConfig = true,
  tier = { plan: true, audit: true, doc: true },
}: {
  children: React.ReactNode;
  user: { name: string; roleLabel: string; tenantName: string };
  showConfig?: boolean;
  tier?: Tier;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // 路由一变就收起抽屉，避免用户点完菜单还挡着内容
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // 抽屉打开时锁住背景滚动
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  async function logout() {
    setBusy(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  function renderNav(onNavigate?: () => void) {
    return (
      <nav className="flex-1 space-y-4 overflow-y-auto px-2 pb-4">
        {groups(showConfig, tier).map((group) => (
          <div key={group.title}>
            <div className="px-3 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wider text-slate-400">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  item.href === '/app' ? pathname === '/app' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                      active
                        ? 'bg-indigo-50 font-medium text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.lock ? (
                      <span className={active ? 'text-indigo-400' : 'text-slate-300'}>{LOCK}</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    );
  }

  const brand = (
    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
      CM
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* 侧栏：吸顶 + 自身可滚，页面再长菜单也不跑 */}
      <aside className="no-print sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2 px-4 py-4">
          {brand}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-800">构型管理平台</div>
            <div className="truncate text-[11px] text-slate-400">{user.tenantName}</div>
          </div>
          <Link
            href="/app/help"
            title="帮助与说明"
            aria-label="帮助与说明"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition ${
              pathname.startsWith('/app/help')
                ? 'border-indigo-300 bg-indigo-50 text-indigo-600'
                : 'border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
            }`}
          >
            ?
          </Link>
        </div>

        {renderNav()}

        <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
          全部数据为虚构演示值
        </div>
      </aside>

      {/* 手机端抽屉菜单 */}
      {menuOpen ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="导航菜单">
          <button
            aria-label="关闭菜单"
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl">
            <div className="flex items-center gap-2 px-4 py-4">
              {brand}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-800">构型管理平台</div>
                <div className="truncate text-[11px] text-slate-400">{user.tenantName}</div>
              </div>
              <button
                aria-label="关闭菜单"
                onClick={() => setMenuOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            {renderNav(() => setMenuOpen(false))}
            <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
              全部数据为虚构演示值
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <button
              aria-label="打开菜单"
              onClick={() => setMenuOpen(true)}
              className="-ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <span className="hidden md:inline">{user.tenantName}</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/app/help" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-sm text-slate-500 transition hover:border-slate-300 hover:text-slate-700 md:hidden" aria-label="帮助">?</Link>
            <div className="text-right">
              <div className="text-sm font-medium text-slate-800">{user.name}</div>
              <div className="text-[11px] text-slate-400">{user.roleLabel}</div>
            </div>
            <button
              onClick={logout}
              disabled={busy}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              退出
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-5 py-6">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
