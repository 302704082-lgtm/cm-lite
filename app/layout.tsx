import type { Metadata } from 'next';
import { BootHint } from '@/components/boot-hint';
import './globals.css';

export const metadata: Metadata = {
  title: '构型管理平台',
  description: '构型项、基线、更改、偏离 / 让步、验证与证据包',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="font-sans antialiased">
        {children}
        <BootHint />
      </body>
    </html>
  );
}
