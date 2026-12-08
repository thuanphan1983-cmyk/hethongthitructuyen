import mammoth from 'mammoth';
import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import {
  extractPpctSyllabusWithGemini,
  generateLessonPlan5512WithGemini,
  generateLessonPlanOutlineWithGemini,
  generateLessonPlanPeriodBatchWithGemini,
  generateTutoringOutlineWithGemini,
  generateTutoringSessionsBatchWithGemini,
  type LessonPeriodOutlineItem,
  type TutoringSessionOutlineItem,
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
  type TutoringCollectionDocument,
} from '@/lib/lessonPlan5512';
import { isNeonConfigured } from '@/lib/neon';
import {
  deleteLessonPlanNeon,
  getLessonPlanByIdNeon,
  getTeacherByIdNeon,
  listLessonPlansNeon,
  saveLessonPlanNeon,
} from '@/lib/neonDb';
import { isAdminRole, type TeacherSession } from '@/lib/types';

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

interface LessonPlanApiBody {
  action?:
    | 'generate'
    | 'generate_outline'
    | 'generate_period_batch'
    | 'extract_ppct'
    | 'generate_tutoring_outline'
    | 'generate_tutoring_sessions'
    | 'save';
  promptText?: string;
  rawText?: string;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  lessonTitle?: string;
  periods?: number;
  lessonPlanType?: LessonPlanType;
  localRegionNote?: string;
  ppctLessonLabel?: string;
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
  totalSessions?: number;
  periodsPerSession?: number;
  minutesPerSession?: number;
  tutoringGoal?: string;
  collectionHeader?: Partial<TutoringCollectionDocument>;
  sessionOutlines?: TutoringSessionOutlineItem[];
  startSession?: number;
  endSession?: number;
}

async function parseLessonPlanRequestPayload(request: NextRequest): Promise<LessonPlanApiBody> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const getStr = (key: string): string | undefined => {
      const v = formData.get(key);
      return typeof v === 'string' ? v : undefined;
    };
    const file = formData.get('file');
    let rawText = getStr('rawText') || getStr('promptText') || '';
    let fileBase64: string | undefined;
    let fileMimeType: string | undefined;
    let fileName: string | undefined;

    if (file instanceof File && file.size > 0) {
      fileName = file.name;
      const lowerName = file.name.toLowerCase();
      const buffer = Buffer.from(await file.arrayBuffer());
      if (lowerName.endsWith('.docx')) {
        const extracted = await mammoth.extractRawText({ buffer });
        rawText = [rawText, extracted.value].filter(Boolean).join('\n').trim();
      } else if (lowerName.endsWith('.txt') || lowerName.endsWith('.md') || lowerName.endsWith('.csv')) {
        const txt = buffer.toString('utf8');
        rawText = [rawText, txt].filter(Boolean).join('\n').trim();
      } else {
        fileBase64 = buffer.toString('base64');
        fileMimeType =
          file.type || (lowerName.endsWith('.pdf') ? 'application/pdf' : 'image/png');
      }
    }

    const rawGrade = getStr('grade');
    return {
      action: (getStr('action') as LessonPlanApiBody['action']) || 'extract_ppct',
      rawText,
      promptText: rawText,
      fileBase64,
      fileMimeType,
      fileName,
      educationLevel: getStr('educationLevel') as EducationLevel | undefined,
      grade: rawGrade ? Number(rawGrade) : undefined,
      subject: getStr('subject'),
      lessonPlanType: getStr('lessonPlanType') as LessonPlanType | undefined,
      localRegionNote: getStr('localRegionNote'),
      geminiApiKey: getStr('geminiApiKey'),
    };
  }

  return (await request.json().catch(() => ({}))) as LessonPlanApiBody;
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseLessonPlanRequestPayload(request);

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

    if (action === 'extract_ppct') {
      const rawText = (body.rawText || body.promptText || '').trim();
      if (!rawText && !body.fileBase64) {
        return NextResponse.json(
          { error: 'Vui lòng dán nội dung Phân phối chương trình hoặc tải lên tệp .docx/.pdf/.txt/.png.' },
          { status: 400 }
        );
      }
      const result = await extractPpctSyllabusWithGemini({
        rawText,
        fileBase64: body.fileBase64,
        fileMimeType: body.fileMimeType,
        fileName: body.fileName,
        educationLevel: body.educationLevel,
        grade: body.grade,
        subject: body.subject,
        lessonPlanType: body.lessonPlanType,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
        allowSystemKeyFallback: isAdminRole(auth.session.role),
      });
      return NextResponse.json({
        success: true,
        lessons: result.lessons,
        extractedText: result.rawSummaryText || rawText,
        modelUsed: result.modelUsed,
      });
    }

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
      localRegionNote: body.localRegionNote,
      ppctLessonLabel: body.ppctLessonLabel,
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
      allowSystemKeyFallback: isAdminRole(auth.session.role),
    };

    if (action === 'generate_tutoring_outline') {
      const result = await generateTutoringOutlineWithGemini({
        ...commonInput,
        totalSessions: body.totalSessions,
        periodsPerSession: body.periodsPerSession,
        minutesPerSession: body.minutesPerSession,
        tutoringGoal: body.tutoringGoal,
      });
      return NextResponse.json({
        success: true,
        collectionHeader: result.collectionHeader,
        sessionOutlines: result.sessionOutlines,
        modelUsed: result.modelUsed,
      });
    }

    if (action === 'generate_tutoring_sessions') {
      if (!body.collectionHeader || !Array.isArray(body.sessionOutlines)) {
        return NextResponse.json(
          { error: 'Thiếu dữ liệu khung buổi dạy thêm (collectionHeader / sessionOutlines).' },
          { status: 400 }
        );
      }
      const result = await generateTutoringSessionsBatchWithGemini({
        ...commonInput,
        totalSessions: body.totalSessions,
        periodsPerSession: body.periodsPerSession,
        minutesPerSession: body.minutesPerSession,
        tutoringGoal: body.tutoringGoal,
        collectionHeader: body.collectionHeader,
        sessionOutlines: body.sessionOutlines,
        startSession: Number(body.startSession) || 1,
        endSession: Number(body.endSession) || Number(body.startSession) || 1,
      });
      return NextResponse.json({
        success: true,
        sessions: result.sessions,
        modelUsed: result.modelUsed,
      });
    }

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
