'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** 帮助页左侧目录：吸顶跟随 + 当前章节高亮 */
export default function HelpToc({ topics }: { topics: { topicKey: string; title: string }[] }) {
  const [active, setActive] = useState(topics[0]?.topicKey ?? '');

  useEffect(() => {
    const onScroll = () => {
      let cur = topics[0]?.topicKey ?? '';
      for (const t of topics) {
        const el = document.getElementById(t.topicKey);
        if (el && el.getBoundingClientRect().top <= 140) cur = t.topicKey;
      }
      setActive(cur);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [topics]);

  return (
    <div className="h-fit lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:shadow-sm">
      <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">目录</div>
      <nav className="p-2">
        {topics.map((t, i) => (
          <a
            key={t.topicKey}
            href={`#${t.topicKey}`}
            aria-current={active === t.topicKey ? 'location' : undefined}
            className={`block rounded-lg px-3 py-2 text-sm transition ${
              active === t.topicKey
                ? 'bg-indigo-50 font-medium text-indigo-700'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className="mr-2 text-[11px] text-slate-400">{String(i + 1).padStart(2, '0')}</span>
            {t.title}
          </a>
        ))}
      </nav>
      <div className="border-t border-slate-100 px-4 py-3">
        <Link href="/app" className="text-xs text-indigo-600 hover:text-indigo-800">← 返回总览</Link>
      </div>
    </div>
  );
}
