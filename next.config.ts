import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 本地沙箱环境对 .next/trace 有写入限制；用环境变量可把构建产物换到别的目录。
  // 云端（Vercel）不设置此变量，仍使用默认 .next，线上构建行为不变。
  distDir: process.env.BUILD_DIST_DIR || '.next',
  // libsql 带有可选原生绑定，交给 Node 运行时直接加载，避免打包器介入
  serverExternalPackages: ['@libsql/client', 'libsql'],
};

export default nextConfig;
