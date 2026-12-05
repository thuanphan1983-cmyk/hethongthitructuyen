import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { generateMatrix7991WithGemini } from '@/lib/geminiMatrix7991';
import {
  normalizeMatrix7991Document,
  type Matrix7991Document,
  type Matrix7991EnabledFormats,
  type Matrix7991PointsConfig,
  type MatrixExamPeriodType,
} from '@/lib/matrix7991';
import { isNeonConfigured } from '@/lib/neon';
import {
  deleteExamMatrixNeon,
  getExamMatrixByIdNeon,
  getTeacherByIdNeon,
  listExamMatricesNeon,
  saveExamMatrixNeon,
} from '@/lib/neonDb';
import type { TeacherSession } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function resolveSession(request: NextRequest): Promise<TeacherSession | null> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) return null;

  if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
    const teacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
    if (!teacher || !teacher.is_active) return null;
  }
  return session;
}

export async function GET(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xem danh sách ma trận.' },
        { status: 401 }
      );
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({
        success: true,
        storage: 'local',
        matrices: [],
      });
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (id) {
      const matrix = await getExamMatrixByIdNeon(id, session.teacherId);
      if (!matrix) {
        return NextResponse.json(
          { error: 'Không tìm thấy khung ma trận hoặc bạn không có quyền truy cập.' },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, matrix });
    }

    const matrices = await listExamMatricesNeon(session.teacherId);
    return NextResponse.json({
      success: true,
      storage: 'neon',
      matrices,
    });
  } catch (err: unknown) {
    console.error('Lỗi GET /api/matrix-7991:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi tải danh sách ma trận.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'generate' | 'save';
      promptText?: string;
      subject?: string;
      grade?: number;
      examType?: MatrixExamPeriodType;
      durationMinutes?: number;
      targetRatios?: { biet: number; hieu: number; vandung: number; vandungCao?: number };
      enabledFormats?: Partial<Matrix7991EnabledFormats>;
      pointsConfig?: Partial<Matrix7991PointsConfig>;
      matchTargetRatios?: boolean;
      requestedCounts?: { mc?: number; tf?: number; sa?: number; es?: number };
      matrix?: Partial<Matrix7991Document>;
      geminiApiKey?: string;
    };

    if (body.action === 'save') {
      const session = await resolveSession(request);
      if (!session) {
        return NextResponse.json(
          { error: 'Yêu cầu đăng nhập Giáo viên để lưu khung ma trận.' },
          { status: 401 }
        );
      }
      if (!body.matrix) {
        return NextResponse.json(
          { error: 'Thiếu dữ liệu khung ma trận cần lưu.' },
          { status: 400 }
        );
      }

      const normalized = normalizeMatrix7991Document(body.matrix);
      if (!isNeonConfigured()) {
        const localSaved: Matrix7991Document = {
          ...normalized,
          id: normalized.id || `local-matrix-${Date.now()}`,
          updatedAt: new Date().toISOString(),
          createdAt: normalized.createdAt || new Date().toISOString(),
        };
        return NextResponse.json({
          success: true,
          storage: 'local',
          matrix: localSaved,
        });
      }

      const saved = await saveExamMatrixNeon(normalized, session.teacherId);
      return NextResponse.json({
        success: true,
        storage: 'neon',
        matrix: saved,
      });
    }

    // action === 'generate'
    const auth = await authenticateTeacherAiRequest(
      request,
      typeof body.geminiApiKey === 'string' ? body.geminiApiKey : undefined
    );
    if (!auth.ok) {
      return auth.response;
    }

    const promptText = typeof body.promptText === 'string' ? body.promptText.trim() : '';
    if (!promptText && !body.subject) {
      return NextResponse.json(
        { error: 'Vui lòng nhập mô tả đề thi hoặc chọn môn học.' },
        { status: 400 }
      );
    }

    const result = await generateMatrix7991WithGemini({
      promptText,
      subject: body.subject,
      grade: body.grade,
      examType: body.examType,
      durationMinutes: body.durationMinutes,
      targetRatios: body.targetRatios,
      enabledFormats: body.enabledFormats,
      pointsConfig: body.pointsConfig,
      matchTargetRatios: body.matchTargetRatios ?? true,
      requestedCounts: body.requestedCounts,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      matrix: result.matrix,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/matrix-7991:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Không thể tạo khung ma trận & bản đặc tả bằng AI. Vui lòng thử lại.'
    );
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xóa ma trận.' },
        { status: 401 }
      );
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Thiếu mã ma trận cần xóa.' }, { status: 400 });
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({ success: true, storage: 'local' });
    }

    await deleteExamMatrixNeon(id, session.teacherId);
    return NextResponse.json({ success: true, storage: 'neon' });
  } catch (err: unknown) {
    console.error('Lỗi DELETE /api/matrix-7991:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi xóa khung ma trận.' },
      { status: 500 }
    );
  }
}
