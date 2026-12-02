import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import {
  getTeacherGeminiKeyNeon,
  maskGeminiApiKey,
  updateTeacherGeminiKeyNeon,
} from '@/lib/neonDb';

export const maxDuration = 30;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function classifyGeminiKeyTestError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/API_KEY_INVALID|API key not valid|invalid api key|403|401/i.test(msg)) {
    return 'API Key không hợp lệ hoặc đã bị thu hồi. Vui lòng kiểm tra lại mã AIzaSy... từ Google AI Studio.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return 'API Key này hiện đã hết hạn mức (Quota 429) trên Google AI Studio. Vui lòng tạo Key ở dự án mới hoặc đợi hồi hạn mức.';
  }
  if (/timeout|abort|ECONNRESET|fetch failed/i.test(msg)) {
    return 'Kết nối kiểm tra tới Google AI bị quá thời gian chờ. Vui lòng bấm kiểm tra lại sau vài giây.';
  }
  return msg
    ? `Không thể xác thực API Key với Gemini: ${msg.slice(0, 180)}`
    : 'Không thể xác thực API Key với Google Gemini.';
}

async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const ai = new GoogleGenAI({ apiKey });
  const testCall = ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: 'Trả lời đúng 1 chữ: OK',
    config: {
      temperature: 0,
      maxOutputTokens: 8,
    },
  });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), 12_000)
  );

  const response = await Promise.race([testCall, timeoutPromise]);
  const text = (response.text || '').trim();
  if (!text && !response.candidates?.length) {
    throw new Error('Google Gemini không trả về phản hồi hợp lệ cho API Key này.');
  }
}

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

    if (!/^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey)) {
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
