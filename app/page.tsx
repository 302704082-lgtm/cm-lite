import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';

/** 站点根地址：已登录直接进入工作台，未登录进入登录页 */
export default async function LandingPage() {
  const user = await getSession();
  redirect(user ? '/app' : '/login');
}
