import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createTeacherSessionToken,
} from '@/lib/adminAuth';
import {
  GEMINI_KEY_FORMAT_ERROR,
  classifyGeminiKeyTestError,
  isValidGeminiKeyFormat,
  verifyGeminiKeyWithFlashLite,
} from '@/lib/geminiKeyVerify';
import { isNeonConfigured } from '@/lib/neon';
import {
  maskGeminiApiKey,
  precheckInviteRegistrationNeon,
  registerTeacherWithInviteNeon,
} from '@/lib/neonDb';

export const maxDuration = 30;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isNeonConfigured()) {
    return NextResponse.json(
      { error: 'Hệ thống chưa cấu hình cơ sở dữ liệu Neon Postgres.' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      inviteCode?: string;
      fullName?: string;
      phone?: string;
      username?: string;
      password?: string;
      geminiApiKey?: string;
    };

    const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const geminiApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';

    if (!inviteCode) {
      return NextResponse.json({ error: 'Vui lòng nhập Mã mời từ Admin.' }, { status: 400 });
    }
    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: 'Vui lòng nhập Họ và tên giáo viên.' }, { status: 400 });
    }
    if (!phone || phone.replace(/\D/g, '').length < 8) {
      return NextResponse.json(
        { error: 'Vui lòng nhập Số điện thoại / Zalo hợp lệ.' },
        { status: 400 }
      );
    }
    if (!/^[a-z0-9_.@+-]{3,80}$/.test(username)) {
      return NextResponse.json(
        { error: 'Email / Tên đăng nhập dài 3–80 ký tự, không chứa khoảng trắng.' },
        { status: 400 }
      );
    }
    if (!password || password.length < 4) {
      return NextResponse.json(
        { error: 'Mật khẩu phải có ít nhất 4 ký tự.' },
        { status: 400 }
      );
    }
    if (!geminiApiKey) {
      return NextResponse.json(
        {
          error:
            'Vui lòng nhập Google Gemini API Key cá nhân (bắt đầu bằng AIzaSy... hoặc AQ....).',
        },
        { status: 400 }
      );
    }
    if (!isValidGeminiKeyFormat(geminiApiKey)) {
      return NextResponse.json(
        { error: GEMINI_KEY_FORMAT_ERROR },
        { status: 400 }
      );
    }

    // Kiểm tra mã mời & tài khoản trước khi gọi xác thực Gemini
    await precheckInviteRegistrationNeon({ inviteCode, username });

    // Xác thực Gemini API Key hoạt động thực tế trước khi kích hoạt tài khoản
    try {
      await verifyGeminiKeyWithFlashLite(geminiApiKey);
    } catch (keyErr) {
      return NextResponse.json(
        { error: classifyGeminiKeyTestError(keyErr) },
        { status: 400 }
      );
    }

    const teacher = await registerTeacherWithInviteNeon({
      inviteCode,
      fullName,
      phone,
      username,
      password,
      geminiApiKey,
    });

    const token = await createTeacherSessionToken({
      teacherId: teacher.id,
      username: teacher.username,
      fullName: teacher.full_name,
      role: 'teacher',
    });

    const serverGeminiConfigured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() &&
        !process.env.GEMINI_API_KEY.includes('your-gemini-api-key')
    );

    const response = NextResponse.json({
      success: true,
      teacher,
      session: {
        teacherId: teacher.id,
        username: teacher.username,
        fullName: teacher.full_name,
        role: 'teacher' as const,
        hasGeminiKey: true,
        geminiKeyMasked: maskGeminiApiKey(geminiApiKey),
        geminiKeysCount: 1,
        geminiKeysMasked: [maskGeminiApiKey(geminiApiKey) || '••••••'],
        allowSystemKeyFallback: false,
        serverGeminiConfigured,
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể hoàn tất đăng ký tài khoản.' },
      { status: 400 }
    );
  }
}
