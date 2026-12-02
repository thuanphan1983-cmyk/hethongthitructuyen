import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import {
  classifyGeminiKeyTestError,
  isValidGeminiKeyFormat,
  verifyGeminiKeyWithFlashLite,
} from '@/lib/geminiKeyVerify';
import { isNeonConfigured } from '@/lib/neon';
import {
  getTeacherGeminiKeyNeon,
  maskGeminiApiKey,
  updateTeacherGeminiKeyNeon,
} from '@/lib/neonDb';

export const maxDuration = 30;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập giáo viên.' }, { status: 401 });
  }

  if (!isNeonConfigured()) {
    return NextResponse.json({
      hasGeminiKey: false,
      maskedKey: null,
      allowSystemKeyFallback: false,
      serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  }

  try {
    const info = await getTeacherGeminiKeyNeon(session.teacherId);
    const maskedKey = maskGeminiApiKey(info.apiKey);
    return NextResponse.json({
      hasGeminiKey: Boolean(maskedKey),
      maskedKey,
      allowSystemKeyFallback: info.allowSystemKeyFallback,
      serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi đọc cấu hình API Key.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json(
      { error: 'Vui lòng đăng nhập Giáo viên trước khi lưu API Key.' },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { apiKey?: string };
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Vui lòng dán mã Gemini API Key (bắt đầu bằng AIzaSy...).' },
        { status: 400 }
      );
    }

    if (!isValidGeminiKeyFormat(apiKey)) {
      return NextResponse.json(
        {
          error:
            'Định dạng mã API Key chưa đúng (mã hợp lệ của Google AI Studio thường bắt đầu bằng "AIzaSy..." và dài khoảng 39 ký tự).',
        },
        { status: 400 }
      );
    }

    // Kiểm tra thực tế với gemini-3.5-flash-lite trước khi lưu vào CSDL
    try {
      await verifyGeminiKeyWithFlashLite(apiKey);
    } catch (testErr) {
      return NextResponse.json(
        { error: classifyGeminiKeyTestError(testErr) },
        { status: 400 }
      );
    }

    if (!isNeonConfigured()) {
      const maskedKey = maskGeminiApiKey(apiKey);
      return NextResponse.json({
        success: true,
        hasGeminiKey: true,
        maskedKey,
        persistedToDb: false,
      });
    }

    const saved = await updateTeacherGeminiKeyNeon(session.teacherId, apiKey);
    return NextResponse.json({
      success: true,
      hasGeminiKey: saved.hasGeminiKey,
      maskedKey: saved.maskedKey,
      persistedToDb: true,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể kiểm tra & lưu API Key.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập giáo viên.' }, { status: 401 });
  }

  try {
    if (isNeonConfigured()) {
      await updateTeacherGeminiKeyNeon(session.teacherId, null);
    }
    return NextResponse.json({
      success: true,
      hasGeminiKey: false,
      maskedKey: null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể xóa API Key.' },
      { status: 500 }
    );
  }
}
