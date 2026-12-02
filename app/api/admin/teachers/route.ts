import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import {
  createTeacherNeon,
  deleteTeacherNeon,
  listTeachersNeon,
  updateTeacherNeon,
} from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function requireSuperAdmin(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return { ok: false as const, status: 401, error: 'Chưa đăng nhập.' };
  }
  if (session.role !== 'super_admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Chỉ tài khoản Quản trị gốc (Super Admin) mới có quyền quản lý đồng nghiệp.',
    };
  }
  if (!isNeonConfigured()) {
    return {
      ok: false as const,
      status: 503,
      error: 'Chưa cấu hình cơ sở dữ liệu Neon Postgres.',
    };
  }
  return { ok: true as const, session };
}

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const teachers = await listTeachersNeon();
    return NextResponse.json({ teachers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi tải danh sách giáo viên.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
      full_name?: string;
    };
    const teacher = await createTeacherNeon({
      username: String(body.username || ''),
      password: String(body.password || ''),
      full_name: String(body.full_name || ''),
      role: 'teacher',
    });
    return NextResponse.json({ teacher });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể tạo tài khoản giáo viên.' },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireSuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const body = (await request.json()) as {
      id?: string;
      full_name?: string;
      password?: string;
      is_active?: boolean;
      allow_system_key_fallback?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Thiếu ID giáo viên.' }, { status: 400 });
    }
    const teacher = await updateTeacherNeon(body.id, {
      ...(typeof body.full_name === 'string' ? { full_name: body.full_name } : {}),
      ...(typeof body.password === 'string' ? { password: body.password } : {}),
      ...(typeof body.is_active === 'boolean' ? { is_active: body.is_active } : {}),
      ...(typeof body.allow_system_key_fallback === 'boolean'
        ? { allow_system_key_fallback: body.allow_system_key_fallback }
        : {}),
    });
    return NextResponse.json({ teacher });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể cập nhật tài khoản.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSuperAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const id = request.nextUrl.searchParams.get('id') || '';
    if (!id) {
      return NextResponse.json({ error: 'Thiếu ID tài khoản cần xóa.' }, { status: 400 });
    }
    await deleteTeacherNeon(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể xóa tài khoản giáo viên.' },
      { status: 400 }
    );
  }
}
