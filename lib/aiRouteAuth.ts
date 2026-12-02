import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import { getTeacherByIdNeon, getTeacherGeminiKeyNeon } from '@/lib/neonDb';
import type { TeacherSession } from '@/lib/types';

export type TeacherAiAuthResult =
  | { ok: true; session: TeacherSession; clientApiKey: string }
  | { ok: false; response: NextResponse };

/**
 * Xác thực phiên Giáo viên & ưu tiên lấy khóa Gemini API Key đã lưu trong DB của chính giáo viên đang đăng nhập.
 */
export async function authenticateTeacherAiRequest(
  request: NextRequest,
  formOrBodyApiKey?: string
): Promise<TeacherAiAuthResult> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để sử dụng tính năng này.' },
        { status: 401 }
      ),
    };
  }

  let dbGeminiKey = '';
  let allowSystemKeyFallback = false;

  if (isNeonConfigured()) {
    if (session.teacherId !== ROOT_TEACHER_ID) {
      const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
      if (!dbTeacher || !dbTeacher.is_active) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Tài khoản giáo viên này đã bị khóa hoặc không còn tồn tại.' },
            { status: 401 }
          ),
        };
      }
    }

    const keyInfo = await getTeacherGeminiKeyNeon(session.teacherId).catch(() => ({
      apiKey: null,
      allowSystemKeyFallback: false,
      isActive: true,
    }));
    if (!keyInfo.isActive) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Tài khoản giáo viên này đã bị khóa.' },
          { status: 401 }
        ),
      };
    }
    dbGeminiKey = (keyInfo.apiKey || '').trim();
    allowSystemKeyFallback = keyInfo.allowSystemKeyFallback;
  }

  const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
  const bodyKey = (formOrBodyApiKey || '').trim();
  const clientApiKey = dbGeminiKey || headerApiKey || bodyKey;

  if (session.role === 'teacher' && !clientApiKey && !allowSystemKeyFallback) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          code: 'MISSING_TEACHER_GEMINI_KEY',
          error:
            'Tài khoản giáo viên chưa lưu Google Gemini API Key cá nhân. Vui lòng bấm "Cài đặt API Key" để dán mã AIzaSy... hoặc AQ.... miễn phí từ Google AI Studio.',
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, session, clientApiKey };
}
