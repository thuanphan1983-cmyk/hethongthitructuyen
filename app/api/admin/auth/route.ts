import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_FULLNAME,
  ROOT_TEACHER_ID,
  ROOT_TEACHER_USERNAME,
  createTeacherSessionToken,
  getAdminSessionFromToken,
  verifyAdminPassword,
} from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import { getTeacherByIdNeon, getTeacherByUsernameNeon } from '@/lib/neonDb';
import { verifyTeacherPassword } from '@/lib/passwordHash';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ authenticated: false, session: null });
  }

  if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
    const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
    if (!dbTeacher || !dbTeacher.is_active) {
      const res = NextResponse.json({ authenticated: false, session: null });
      res.cookies.set(ADMIN_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      });
      return res;
    }
    return NextResponse.json({
      authenticated: true,
      session: {
        ...session,
        fullName: dbTeacher.full_name,
        role: dbTeacher.role,
      },
    });
  }

  return NextResponse.json({ authenticated: true, session });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
    };
    const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!password) {
      return NextResponse.json(
        { error: 'Vui lòng nhập mật khẩu.' },
        { status: 400 }
      );
    }

    let sessionPayload: {
      teacherId: string;
      username: string;
      fullName: string;
      role: 'super_admin' | 'teacher';
    } | null = null;

    // 1. Tài khoản Quản trị gốc (thuanphan / admin_thuan hoặc bỏ trống tên đăng nhập + mật khẩu gốc)
    const isRootAlias =
      !rawUsername ||
      rawUsername === ROOT_TEACHER_USERNAME ||
      rawUsername === ROOT_TEACHER_ID;

    if (isRootAlias && verifyAdminPassword(password)) {
      sessionPayload = {
        teacherId: ROOT_TEACHER_ID,
        username: ROOT_TEACHER_USERNAME,
        fullName: ROOT_TEACHER_FULLNAME,
        role: 'super_admin',
      };
    } else if (rawUsername && isNeonConfigured()) {
      // 2. Tài khoản đồng nghiệp hoặc tài khoản giáo viên lưu trong bảng teachers
      const teacher = await getTeacherByUsernameNeon(rawUsername);
      if (teacher) {
        const validPwd = await verifyTeacherPassword(password, teacher.password);
        if (validPwd) {
          if (!teacher.is_active) {
            return NextResponse.json(
              {
                error:
                  'Tài khoản giáo viên này hiện đang bị khóa. Vui lòng liên hệ Thầy Thuấn Phan để mở khóa.',
              },
              { status: 403 }
            );
          }
          sessionPayload = {
            teacherId: teacher.id,
            username: teacher.username,
            fullName: teacher.full_name,
            role: teacher.role,
          };
        }
      }
    }

    if (!sessionPayload) {
      return NextResponse.json(
        { error: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' },
        { status: 401 }
      );
    }

    const token = await createTeacherSessionToken(sessionPayload);
    const response = NextResponse.json({
      success: true,
      session: {
        ...sessionPayload,
        exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
      },
    });
    response.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    console.error('Lỗi đăng nhập giáo viên:', err);
    return NextResponse.json(
      { error: 'Không thể xác thực tài khoản giáo viên.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
