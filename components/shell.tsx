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

function isActive(href: string, pathname: string) {
  return href === '/app' ? pathname === '/app' : pathname.startsWith(href);
}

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

  // 路由变化时收起抽屉
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // 抽屉打开时锁定背景滚动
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

  const nav = groups(showConfig, tier);
  const current = nav
    .flatMap((group) => group.items.map((item) => ({ group: group.title, item })))
    .find(({ item }) => isActive(item.href, pathname));

  const brand = (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white text-xs font-bold tracking-tight text-klein-700">
      CM
    </div>
  );

  function renderNav(onNavigate?: () => void) {
    return (
      <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="主导航">
        {nav.map((group) => (
          <div key={group.title} className="mt-4 first:mt-3">
            <div className="px-3 pb-1 text-xs font-medium text-white/50">{group.title}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item.href, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex items-center justify-between rounded-md px-3 py-1.5 text-sm transition ${
                      active
                        ? 'bg-white/15 font-medium text-white'
                        : 'text-white/75 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {active ? (
                      <span aria-hidden="true" className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-white" />
                    ) : null}
                    <span>{item.label}</span>
                    {item.lock ? (
                      <span className={active ? 'text-white/70' : 'text-white/40'}>{LOCK}</span>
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

  const env = (
    <div className="border-t border-white/10 px-4 py-3 text-xs text-white/50">演示环境 · 虚构数据</div>
  );

  return (
    <div className="flex min-h-screen">
      {/* 侧栏 */}
      <aside className="no-print sticky top-0 hidden h-screen w-56 shrink-0 flex-col bg-klein-600 md:flex">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-white/10 px-4">
          {brand}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">构型管理平台</div>
            <div className="truncate text-xs text-white/60">{user.tenantName}</div>
          </div>
        </div>

        {renderNav()}
        {env}
      </aside>

      {/* 手机端抽屉菜单 */}
      {menuOpen ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="导航菜单">
          <button
            aria-label="关闭菜单"
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col bg-klein-600 text-white shadow-xl">
            <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-white/10 px-4">
              {brand}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">构型管理平台</div>
                <div className="truncate text-xs text-white/60">{user.tenantName}</div>
              </div>
              <button
                aria-label="关闭菜单"
                onClick={() => setMenuOpen(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            {renderNav(() => setMenuOpen(false))}
            {env}
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              aria-label="打开菜单"
              onClick={() => setMenuOpen(true)}
              className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            {current ? (
              <nav aria-label="面包屑" className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                <span className="hidden sm:inline">{current.group}</span>
                <span className="hidden text-slate-300 sm:inline" aria-hidden="true">/</span>
                <span className="truncate font-medium text-slate-800">{current.item.label}</span>
              </nav>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="text-right leading-tight">
              <div className="text-sm font-medium text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{user.roleLabel}</div>
            </div>
            <button
              onClick={logout}
              disabled={busy}
              className="h-7 rounded-md border border-slate-300 px-2.5 text-xs text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              退出
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
