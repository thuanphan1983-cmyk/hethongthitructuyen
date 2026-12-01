import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import { getTeacherByIdNeon } from '@/lib/neonDb';
import type { TeacherSession } from '@/lib/types';

export type TeacherAiAuthResult =
  | { ok: true; session: TeacherSession; clientApiKey: string }
  | { ok: false; response: NextResponse };

/**
 * Xác thực phiên Giáo viên & kiểm tra khóa Gemini API dùng chung cho các route sinh/bóc tách đề AI.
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

  if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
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

  const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
  const bodyKey = (formOrBodyApiKey || '').trim();
  const clientApiKey = headerApiKey || bodyKey;

  if (session.role === 'teacher' && !clientApiKey) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'Tài khoản đồng nghiệp cần dán khóa Gemini API Key cá nhân (Google AI Studio) vào ô Cấu hình phía trên để dùng hạn mức riêng.',
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, session, clientApiKey };
}
