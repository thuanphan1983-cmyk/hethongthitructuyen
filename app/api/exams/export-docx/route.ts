import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import {
  buildSafeDocxFilename,
  generateExamDocxBuffer,
  type DocxExportMode,
  type DocxMathFormat,
} from '@/lib/examDocxExporter';
import { examQuestionsToParsedData } from '@/lib/examMapper';
import { isNeonConfigured } from '@/lib/neon';
import {
  getExamByIdNeon,
  getTeacherByIdNeon,
  listExamQuestionsNeon,
} from '@/lib/neonDb';
import { isAdminRole, type ParsedExamData, type TeacherSession } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function resolveActiveSession(request: NextRequest): Promise<TeacherSession | null> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) return null;

  if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
    const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
    if (!dbTeacher || (!dbTeacher.is_active && !isAdminRole(dbTeacher.role))) {
      return null;
    }
    return {
      ...session,
      role: dbTeacher.role,
      fullName: dbTeacher.full_name || session.fullName,
    };
  }
  return session;
}

function normalizeMode(rawMode?: string | null): DocxExportMode {
  if (rawMode === 'exam_only' || rawMode === 'answers_only' || rawMode === 'full') {
    return rawMode;
  }
  return 'full';
}

function normalizeMathFormat(rawFormat?: string | null): DocxMathFormat {
  return rawFormat === 'mathtype' ? 'mathtype' : 'omml';
}

function normalizeIncomingParsedExam(raw: unknown): ParsedExamData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ParsedExamData>;
  const hasAnySection =
    Array.isArray(obj.multiple_choice) ||
    Array.isArray(obj.true_false) ||
    Array.isArray(obj.short_answer) ||
    Array.isArray(obj.essay);
  if (!hasAnySection && !obj.title) return null;

  return {
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Đề kiểm tra',
    description: typeof obj.description === 'string' ? obj.description : '',
    ...(typeof obj.subject === 'string' && obj.subject.trim()
      ? { subject: obj.subject.trim() }
      : {}),
    ...(obj.parse_mode === 'extract_with_answers' ||
    obj.parse_mode === 'extract_and_solve' ||
    obj.parse_mode === 'generate_matrix' ||
    obj.parse_mode === 'generate_similar'
      ? { parse_mode: obj.parse_mode }
      : {}),
    multiple_choice: Array.isArray(obj.multiple_choice) ? obj.multiple_choice : [],
    true_false: Array.isArray(obj.true_false) ? obj.true_false : [],
    short_answer: Array.isArray(obj.short_answer) ? obj.short_answer : [],
    essay: Array.isArray(obj.essay) ? obj.essay : [],
  };
}

async function loadExamFromDatabase(
  examId: string,
  teacherId: string,
  isAdmin = false
): Promise<ParsedExamData | null> {
  if (!isNeonConfigured()) return null;
  const record = await getExamByIdNeon(examId, teacherId, isAdmin);
  if (!record) return null;
  const questions = await listExamQuestionsNeon(examId, teacherId, isAdmin);
  return examQuestionsToParsedData(record, questions);
}

function buildDocxDownloadResponse(buffer: Buffer, filename: string): NextResponse {
  const encodedFilename = encodeURIComponent(filename);
  const body = new Uint8Array(buffer);
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const session = await resolveActiveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để tải đề thi Word.' },
        { status: 401 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      examId?: string;
      exam?: unknown;
      mode?: string;
      mathFormat?: string;
    };

    const mode = normalizeMode(body?.mode);
    const mathFormat = normalizeMathFormat(body?.mathFormat);
    let parsedExam = normalizeIncomingParsedExam(body?.exam);

    if (!parsedExam && typeof body?.examId === 'string' && body.examId.trim()) {
      parsedExam = await loadExamFromDatabase(
        body.examId.trim(),
        session.teacherId,
        isAdminRole(session.role)
      );
    }

    if (!parsedExam) {
      return NextResponse.json(
        { error: 'Không tìm thấy dữ liệu đề thi hoặc bạn không có quyền truy cập đề thi này.' },
        { status: 404 }
      );
    }

    const totalQuestions =
      parsedExam.multiple_choice.length +
      parsedExam.true_false.length +
      parsedExam.short_answer.length +
      parsedExam.essay.length;
    if (totalQuestions === 0) {
      return NextResponse.json(
        { error: 'Đề thi chưa có câu hỏi nào để xuất file Word.' },
        { status: 400 }
      );
    }

    const buffer = await generateExamDocxBuffer(parsedExam, mode, { mathFormat });
    const filename = buildSafeDocxFilename(parsedExam.title, mode, mathFormat);
    return buildDocxDownloadResponse(buffer, filename);
  } catch (err) {
    console.error('Lỗi POST /api/exams/export-docx:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Không thể tạo tệp Word (.docx). Vui lòng thử lại.',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await resolveActiveSession(request);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để tải đề thi Word.' },
        { status: 401 }
      );
    }

    const examId = request.nextUrl.searchParams.get('examId')?.trim() || '';
    const mode = normalizeMode(request.nextUrl.searchParams.get('mode'));
    const mathFormat = normalizeMathFormat(request.nextUrl.searchParams.get('mathFormat'));
    if (!examId) {
      return NextResponse.json({ error: 'Thiếu tham số examId.' }, { status: 400 });
    }

    const parsedExam = await loadExamFromDatabase(
      examId,
      session.teacherId,
      isAdminRole(session.role)
    );
    if (!parsedExam) {
      return NextResponse.json(
        { error: 'Không tìm thấy đề thi hoặc bạn không có quyền truy cập.' },
        { status: 404 }
      );
    }

    const buffer = await generateExamDocxBuffer(parsedExam, mode, { mathFormat });
    const filename = buildSafeDocxFilename(parsedExam.title, mode, mathFormat);
    return buildDocxDownloadResponse(buffer, filename);
  } catch (err) {
    console.error('Lỗi GET /api/exams/export-docx:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Không thể tạo tệp Word (.docx). Vui lòng thử lại.',
      },
      { status: 500 }
    );
  }
}
