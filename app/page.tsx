import { redirect } from 'next/navigation';

/** 站点根地址直接进入登录页 */
export default function LandingPage() {
  redirect('/login');
}
