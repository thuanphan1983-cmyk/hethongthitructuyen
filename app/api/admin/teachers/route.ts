import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdminApi } from '@/lib/superAdminApiAuth';
import {
  createTeacherNeon,
  deleteTeacherNeon,
  listTeachersWithStatsNeon,
  updateTeacherNeon,
} from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const { teachers, stats } = await listTeachersWithStatsNeon();
    return NextResponse.json({ teachers, stats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi tải danh sách giáo viên.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
      full_name?: string;
      phone?: string;
    };
    const teacher = await createTeacherNeon({
      username: String(body.username || ''),
      password: String(body.password || ''),
      full_name: String(body.full_name || ''),
      phone: typeof body.phone === 'string' ? body.phone : null,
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
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const body = (await request.json()) as {
      id?: string;
      full_name?: string;
      phone?: string | null;
      password?: string;
      is_active?: boolean;
      allow_system_key_fallback?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Thiếu ID giáo viên.' }, { status: 400 });
    }
    const teacher = await updateTeacherNeon(body.id, {
      ...(typeof body.full_name === 'string' ? { full_name: body.full_name } : {}),
      ...(body.phone !== undefined ? { phone: body.phone } : {}),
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
  const auth = await requireSuperAdminApi(request);
  if (!auth.ok) {
    return auth.response;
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
