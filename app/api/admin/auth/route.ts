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
import {
  getTeacherByIdNeon,
  getTeacherByUsernameNeon,
  getTeacherGeminiKeyNeon,
  maskGeminiApiKey,
} from '@/lib/neonDb';
import { verifyTeacherPassword } from '@/lib/passwordHash';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ authenticated: false, session: null });
  }

  const serverGeminiConfigured = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim() &&
      !process.env.GEMINI_API_KEY.includes('your-gemini-api-key')
  );

  let keyExtras = {
    hasGeminiKey: false,
    geminiKeyMasked: null as string | null,
    geminiKeysCount: 0,
    geminiKeysMasked: [] as string[],
    allowSystemKeyFallback: false,
    serverGeminiConfigured,
  };

  if (isNeonConfigured()) {
    const keyInfo = await getTeacherGeminiKeyNeon(session.teacherId).catch(() => null);
    if (keyInfo) {
      const maskedKeys = keyInfo.apiKeys
        .map((k) => maskGeminiApiKey(k))
        .filter((m): m is string => Boolean(m));
      const masked = maskedKeys[0] || maskGeminiApiKey(keyInfo.apiKey);
      keyExtras = {
        hasGeminiKey: Boolean(masked),
        geminiKeyMasked: masked,
        geminiKeysCount: maskedKeys.length,
        geminiKeysMasked: maskedKeys,
        allowSystemKeyFallback: keyInfo.allowSystemKeyFallback,
        serverGeminiConfigured,
      };
    }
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
        ...keyExtras,
      },
    });
  }

  if (session.teacherId === ROOT_TEACHER_ID && isNeonConfigured()) {
    const dbRoot = await getTeacherByIdNeon(ROOT_TEACHER_ID).catch(() => null);
    return NextResponse.json({
      authenticated: true,
      session: {
        ...session,
        fullName: dbRoot?.full_name?.trim() || session.fullName || ROOT_TEACHER_FULLNAME,
        ...keyExtras,
      },
    });
  }

  return NextResponse.json({
    authenticated: true,
    session: {
      ...session,
      ...keyExtras,
    },
  });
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
      let rootFullName = ROOT_TEACHER_FULLNAME;
      if (isNeonConfigured()) {
        const dbRoot = await getTeacherByIdNeon(ROOT_TEACHER_ID).catch(() => null);
        if (dbRoot?.full_name?.trim()) {
          rootFullName = dbRoot.full_name.trim();
        }
      }
      sessionPayload = {
        teacherId: ROOT_TEACHER_ID,
        username: ROOT_TEACHER_USERNAME,
        fullName: rootFullName,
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
                  'Tài khoản giáo viên này hiện đang bị khóa. Vui lòng liên hệ Quản trị viên để mở khóa.',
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

    const serverGeminiConfigured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() &&
        !process.env.GEMINI_API_KEY.includes('your-gemini-api-key')
    );

    let keyExtras = {
      hasGeminiKey: false,
      geminiKeyMasked: null as string | null,
      geminiKeysCount: 0,
      geminiKeysMasked: [] as string[],
      allowSystemKeyFallback: false,
      serverGeminiConfigured,
    };

    if (isNeonConfigured()) {
      const keyInfo = await getTeacherGeminiKeyNeon(sessionPayload.teacherId).catch(() => null);
      if (keyInfo) {
        const maskedKeys = keyInfo.apiKeys
          .map((k) => maskGeminiApiKey(k))
          .filter((m): m is string => Boolean(m));
        const masked = maskedKeys[0] || maskGeminiApiKey(keyInfo.apiKey);
        keyExtras = {
          hasGeminiKey: Boolean(masked),
          geminiKeyMasked: masked,
          geminiKeysCount: maskedKeys.length,
          geminiKeysMasked: maskedKeys,
          allowSystemKeyFallback: keyInfo.allowSystemKeyFallback,
          serverGeminiConfigured,
        };
      }
    }

    const token = await createTeacherSessionToken(sessionPayload);
    const response = NextResponse.json({
      success: true,
      session: {
        ...sessionPayload,
        ...keyExtras,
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
