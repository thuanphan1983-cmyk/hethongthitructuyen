import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { MAX_TEACHER_GEMINI_KEYS, normalizeGeminiApiKeysList } from '@/lib/geminiKeyPool';
import { isNeonConfigured } from '@/lib/neon';
import { getTeacherByIdNeon, getTeacherGeminiKeysNeon } from '@/lib/neonDb';
import { isAdminRole, type TeacherSession } from '@/lib/types';

export type TeacherAiAuthResult =
  | {
      ok: true;
      session: TeacherSession;
      clientApiKey: string;
      clientApiKeys: string[];
    }
  | { ok: false; response: NextResponse };

/**
 * Xác thực phiên Giáo viên & ưu tiên lấy toàn bộ danh sách Gemini API Key đã lưu trong DB
 * của chính giáo viên đang đăng nhập (kèm fallback key trình duyệt nếu DB chưa có).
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

  let dbGeminiKeys: string[] = [];
  let allowSystemKeyFallback = false;

  if (isNeonConfigured()) {
    let effectiveRole = session.role;
    if (session.teacherId !== ROOT_TEACHER_ID) {
      const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
      if (!dbTeacher || (!dbTeacher.is_active && !isAdminRole(dbTeacher.role))) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Tài khoản giáo viên này đã bị khóa hoặc không còn tồn tại.' },
            { status: 401 }
          ),
        };
      }
      effectiveRole = dbTeacher.role;
    }

    const keyInfo = await getTeacherGeminiKeysNeon(session.teacherId).catch(() => ({
      apiKeys: [] as string[],
      allowSystemKeyFallback: false,
      isActive: true,
    }));
    if (!keyInfo.isActive && !isAdminRole(effectiveRole) && session.teacherId !== ROOT_TEACHER_ID) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Tài khoản giáo viên này đã bị khóa.' },
          { status: 401 }
        ),
      };
    }
    dbGeminiKeys = keyInfo.apiKeys;
    allowSystemKeyFallback = keyInfo.allowSystemKeyFallback;
  }

  const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
  const bodyKey = (formOrBodyApiKey || '').trim();
  const clientApiKeys = normalizeGeminiApiKeysList(
    [...dbGeminiKeys, headerApiKey, bodyKey],
    MAX_TEACHER_GEMINI_KEYS
  );
  const clientApiKey = clientApiKeys[0] || '';

  if (!isAdminRole(session.role) && clientApiKeys.length === 0 && !allowSystemKeyFallback) {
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

  return { ok: true, session, clientApiKey, clientApiKeys };
}
