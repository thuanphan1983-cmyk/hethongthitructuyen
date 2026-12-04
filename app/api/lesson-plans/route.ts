import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import {
  generateLessonPlan5512WithGemini,
  generateLessonPlanOutlineWithGemini,
  generateLessonPlanPeriodBatchWithGemini,
  type LessonPeriodOutlineItem,
} from '@/lib/geminiLessonPlan5512';
import {
  normalizeLessonPlan5512,
  type DigitalIntegrationLevel,
  type DigitalScopeMode,
  type EducationLevel,
  type InclusiveDisabilityType,
  type LessonActivityType,
  type LessonPlan5512Document,
  type LessonPlanType,
} from '@/lib/lessonPlan5512';
import { isNeonConfigured } from '@/lib/neon';
import {
  deleteLessonPlanNeon,
  getLessonPlanByIdNeon,
  getTeacherByIdNeon,
  listLessonPlansNeon,
  saveLessonPlanNeon,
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
        { error: 'Yêu cầu đăng nhập Giáo viên để xem danh sách giáo án.' },
        { status: 401 }
      );
    }

    if (!isNeonConfigured()) {
      return NextResponse.json({
        success: true,
        storage: 'local',
        lessonPlans: [],
      });
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (id) {
      const lessonPlan = await getLessonPlanByIdNeon(id, session.teacherId);
      if (!lessonPlan) {
        return NextResponse.json(
          { error: 'Không tìm thấy giáo án hoặc bạn không có quyền truy cập.' },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, lessonPlan });
    }

    const lessonPlans = await listLessonPlansNeon(session.teacherId);
    return NextResponse.json({
      success: true,
      storage: 'neon',
      lessonPlans,
    });
  } catch (err: unknown) {
    console.error('Lỗi GET /api/lesson-plans:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi tải danh sách giáo án.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'generate' | 'generate_outline' | 'generate_period_batch' | 'save';
      promptText?: string;
      educationLevel?: EducationLevel;
      grade?: number;
      subject?: string;
      lessonTitle?: string;
      periods?: number;
      lessonPlanType?: LessonPlanType;
      inclusiveDisabilities?: InclusiveDisabilityType[];
      inclusiveNote?: string;
      digitalLevel?: DigitalIntegrationLevel;
      digitalScope?: DigitalScopeMode;
      digitalPeriodNumbers?: number[];
      digitalPeriodActivities?: Record<number, LessonActivityType[]>;
      digitalActivities?: LessonActivityType[];
      schoolName?: string;
      departmentName?: string;
      teacherName?: string;
      geminiApiKey?: string;
      lessonPlan?: Partial<LessonPlan5512Document>;
      outlinePlan?: Partial<LessonPlan5512Document>;
      periodOutlines?: LessonPeriodOutlineItem[];
      startPeriod?: number;
      endPeriod?: number;
    };

    const action = body.action || 'generate';

    if (action === 'save') {
      const session = await resolveSession(request);
      if (!session) {
        return NextResponse.json(
          { error: 'Yêu cầu đăng nhập Giáo viên để lưu giáo án.' },
          { status: 401 }
        );
      }
      if (!body.lessonPlan) {
        return NextResponse.json({ error: 'Thiếu dữ liệu giáo án cần lưu.' }, { status: 400 });
      }
      const normalized = normalizeLessonPlan5512(body.lessonPlan);

      if (!isNeonConfigured()) {
        return NextResponse.json({
          success: true,
          storage: 'local',
          lessonPlan: {
            ...normalized,
            id: normalized.id || `local-lp-${Date.now()}`,
            updatedAt: new Date().toISOString(),
          },
        });
      }

      const saved = await saveLessonPlanNeon(normalized, session.teacherId);
      return NextResponse.json({
        success: true,
        storage: 'neon',
        lessonPlan: saved,
      });
    }

    const auth = await authenticateTeacherAiRequest(request, body.geminiApiKey);
    if (!auth.ok) return auth.response;

    const promptText = (body.promptText || '').trim();
    if (!promptText && !body.lessonTitle?.trim()) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tên bài dạy hoặc mô tả yêu cầu soạn giáo án.' },
        { status: 400 }
      );
    }

    const commonInput = {
      promptText,
      educationLevel: body.educationLevel,
      grade: body.grade,
      subject: body.subject,
      lessonTitle: body.lessonTitle,
      periods: body.periods,
      lessonPlanType: body.lessonPlanType,
      inclusiveDisabilities: Array.isArray(body.inclusiveDisabilities)
        ? body.inclusiveDisabilities
        : undefined,
      inclusiveNote: body.inclusiveNote,
      digitalLevel: body.digitalLevel,
      digitalScope: body.digitalScope,
      digitalPeriodNumbers: Array.isArray(body.digitalPeriodNumbers)
        ? body.digitalPeriodNumbers
        : undefined,
      digitalPeriodActivities:
        body.digitalPeriodActivities && typeof body.digitalPeriodActivities === 'object'
          ? body.digitalPeriodActivities
          : undefined,
      digitalActivities: Array.isArray(body.digitalActivities) ? body.digitalActivities : undefined,
      schoolName: body.schoolName,
      departmentName: body.departmentName,
      teacherName: body.teacherName || auth.session.fullName,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
      allowSystemKeyFallback: auth.session.role === 'super_admin',
    };

    if (action === 'generate_outline') {
      const result = await generateLessonPlanOutlineWithGemini(commonInput);
      return NextResponse.json({
        success: true,
        outlinePlan: result.outlinePlan,
        periodOutlines: result.periodOutlines,
        modelUsed: result.modelUsed,
      });
    }

    if (action === 'generate_period_batch') {
      if (!body.outlinePlan || !Array.isArray(body.periodOutlines)) {
        return NextResponse.json(
          { error: 'Thiếu dữ liệu khung phân phối tiết (outlinePlan / periodOutlines).' },
          { status: 400 }
        );
      }
      const result = await generateLessonPlanPeriodBatchWithGemini({
        ...commonInput,
        outlinePlan: body.outlinePlan,
        periodOutlines: body.periodOutlines,
        startPeriod: Number(body.startPeriod) || 1,
        endPeriod: Number(body.endPeriod) || Number(body.startPeriod) || 1,
      });
      return NextResponse.json({
        success: true,
        periodPlans: result.periodPlans,
        modelUsed: result.modelUsed,
      });
    }

    // action === 'generate'
    const result = await generateLessonPlan5512WithGemini(commonInput);

    return NextResponse.json({
      success: true,
      lessonPlan: result.lessonPlan,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/lesson-plans:', err);
    const { status, body: errBody } = buildGeminiErrorPayload(
      err,
      'Không thể soạn giáo án từ yêu cầu đã nhập. Vui lòng thử lại.'
    );
    return NextResponse.json(errBody, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xóa giáo án.' },
        { status: 401 }
      );
    }

    const id = request.nextUrl.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Thiếu ID giáo án cần xóa.' }, { status: 400 });
    }

    if (isNeonConfigured()) {
      await deleteLessonPlanNeon(id, session.teacherId);
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('Lỗi DELETE /api/lesson-plans:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi xóa giáo án.' },
      { status: 500 }
    );
  }
}
