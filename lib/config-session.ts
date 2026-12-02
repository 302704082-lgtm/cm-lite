import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { ApiError } from './api';

// 配置中心独立会话：登录态之外再加一道短时口令，退出即失效
const COOKIE = 'cm_config';
const HOURS = 2;

function secret(): Uint8Array {
  const s = process.env.JWT_SECRET?.trim();
  if (!s || s.length < 32) {
    return new TextEncoder().encode('cm-lite-dev-only-secret-key-please-change-32');
  }
  return new TextEncoder().encode(s);
}

export async function openConfigSession(tenantId: number, name: string): Promise<void> {
  const token = await new SignJWT({ tenantId, name, scope: 'config' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${HOURS}h`)
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: HOURS * 3600,
  });
}

export async function closeConfigSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

/** 配置类接口统一走这道校验：没解锁 → 403 */
export async function requireConfigAccess(tenantId: number): Promise<string> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) throw new ApiError(403, '配置中心未解锁，请先输入访问口令');
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.scope !== 'config' || Number(payload.tenantId) !== tenantId) {
      throw new ApiError(403, '配置会话无效，请重新解锁');
    }
    return String(payload.name ?? '管理员');
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(403, '配置会话已过期，请重新解锁');
  }
}

export async function hasConfigAccess(tenantId: number): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.scope === 'config' && Number(payload.tenantId) === tenantId;
  } catch {
    return false;
  }
}
