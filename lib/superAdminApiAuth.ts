import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import { isAdminRole, type TeacherSession } from '@/lib/types';

export type SuperAdminCheckResult =
  | { ok: true; session: TeacherSession }
  | { ok: false; response: NextResponse };

export async function requireSuperAdminApi(
  request: NextRequest
): Promise<SuperAdminCheckResult> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 }),
    };
  }
  if (!isAdminRole(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Chỉ tài khoản Quản trị (Admin / Super Admin) mới có quyền thực hiện.' },
        { status: 403 }
      ),
    };
  }
  if (!isNeonConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Chưa cấu hình cơ sở dữ liệu Neon Postgres.' },
        { status: 503 }
      ),
    };
  }
  return { ok: true, session };
}
