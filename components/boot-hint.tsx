'use client';

import { useEffect } from 'react';

/** 页面程序加载完成后自动隐藏；线路不佳、程序未加载完（按钮点击无反应）时给出提示 */
export function BootHint() {
  useEffect(() => {
    document.documentElement.classList.add('js-ok');
  }, []);
  return (
    <div className="boot-hint" role="alert">
      页面加载较慢或未完成。若按钮点击没有反应，请按 Ctrl+F5 刷新后重试。
    </div>
  );
}
