import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import {
  createClassNeon,
  deleteAssignmentNeon,
  deleteClassNeon,
  deleteExamNeon,
  deleteStudentNeon,
  fetchDashboardDataNeon,
  getClassCenterDataNeon,
  getOpenClassSubmissionsNeon,
  getStudentSubmissionNeon,
  getTeacherByIdNeon,
  listAssignmentsWithDetailsNeon,
  listClassesNeon,
  listExamQuestionsNeon,
  listExamResultsDataNeon,
  listExamsNeon,
  listStudentsByClassNeon,
  loadExamRoomBundleNeon,
  saveExamWithQuestionsNeon,
  startOpenClassAttemptNeon,
  startRetakeSubmissionNeon,
  unlockSubmissionForRetakeNeon,
  updateAssignmentAntiCheatNeon,
  updateAssignmentSolutionVisibilityNeon,
  updateClassNeon,
  updateStudentNeon,
  updateSubmissionScoreNeon,
  upsertAssignmentsNeon,
  upsertClassByNameNeon,
  upsertExamEssayReviewNeon,
  upsertStudentsNeon,
  upsertSubmissionNeon,
} from '@/lib/neonDb';
import { isAdminRole, type TeacherSession } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ActionHandler = (payload: any, session: TeacherSession | null) => Promise<unknown>;

const ACTION_HANDLERS: Record<string, ActionHandler> = {
  fetchDashboardData: (_p, session) => fetchDashboardDataNeon(session!.teacherId),
  listClasses: (_p, session) => listClassesNeon(session!.teacherId),
  createClass: (p, session) =>
    createClassNeon(
      String(p?.name || ''),
      session!.teacherId,
      typeof p?.schoolYear === 'string' ? p.schoolYear : undefined
    ),
  updateClass: (p, session) =>
    updateClassNeon(
      String(p?.classId || ''),
      {
        ...(p?.name !== undefined ? { name: String(p.name) } : {}),
        ...(p?.school_year !== undefined
          ? { school_year: p.school_year === null ? null : String(p.school_year) }
          : {}),
      },
      session!.teacherId
    ),
  upsertClassByName: (p, session) =>
    upsertClassByNameNeon(String(p?.name || ''), session!.teacherId),
  deleteClass: (p, session) => deleteClassNeon(String(p?.classId || ''), session!.teacherId),
  listStudentsByClass: (p, session) =>
    listStudentsByClassNeon(String(p?.classId || ''), {
      ...(p?.assignmentId ? { assignmentId: String(p.assignmentId) } : {}),
      ...(session ? { teacherId: session.teacherId } : {}),
    }),
  upsertStudents: (p, session) =>
    upsertStudentsNeon(Array.isArray(p?.rows) ? p.rows : [], session!.teacherId),
  updateStudent: (p, session) =>
    updateStudentNeon(
      String(p?.studentId || ''),
      {
        ...(p?.full_name !== undefined ? { full_name: String(p.full_name) } : {}),
        ...(p?.student_code !== undefined ? { student_code: String(p.student_code) } : {}),
        ...(p?.access_code !== undefined
          ? { access_code: p.access_code === null ? null : String(p.access_code) }
          : {}),
        ...(p?.order_index !== undefined ? { order_index: Number(p.order_index) } : {}),
        ...(p?.handwriting_sample_url !== undefined
          ? {
              handwriting_sample_url:
                p.handwriting_sample_url === null ? null : String(p.handwriting_sample_url),
            }
          : {}),
        ...(p?.handwriting_sample_note !== undefined
          ? {
              handwriting_sample_note:
                p.handwriting_sample_note === null ? null : String(p.handwriting_sample_note),
            }
          : {}),
        ...(p?.handwriting_sample_updated_at !== undefined
          ? {
              handwriting_sample_updated_at:
                p.handwriting_sample_updated_at === null
                  ? null
                  : String(p.handwriting_sample_updated_at),
            }
          : {}),
      },
      session!.teacherId
    ),
  saveExamEssayReview: (p, session) =>
    upsertExamEssayReviewNeon(
      String(p?.examId || ''),
      p?.reviewData,
      session!.teacherId
    ),
  deleteStudent: (p, session) =>
    deleteStudentNeon(String(p?.studentId || ''), session!.teacherId),
  getClassCenterData: (p, session) =>
    getClassCenterDataNeon(String(p?.classId || ''), session!.teacherId),
  listExams: (_p, session) => listExamsNeon(session!.teacherId),
  listExamQuestions: (p, session) =>
    listExamQuestionsNeon(
      String(p?.examId || ''),
      session!.teacherId,
      isAdminRole(session?.role)
    ),
  saveExamWithQuestions: (p, session) =>
    saveExamWithQuestionsNeon(p, session!.teacherId, isAdminRole(session?.role)),
  deleteExam: (p, session) =>
    deleteExamNeon(String(p?.examId || ''), session!.teacherId, isAdminRole(session?.role)),
  listAssignmentsWithDetails: (_p, session) =>
    listAssignmentsWithDetailsNeon(session!.teacherId),
  upsertAssignments: (p, session) =>
    upsertAssignmentsNeon(
      Array.isArray(p?.rows) ? p.rows : [],
      session!.teacherId,
      isAdminRole(session?.role)
    ),
  updateAssignmentAntiCheat: (p, session) =>
    updateAssignmentAntiCheatNeon(
      String(p?.id || ''),
      Boolean(p?.anti_cheat_enabled),
      session!.teacherId
    ),
  updateAssignmentSolutionVisibility: (p, session) =>
    updateAssignmentSolutionVisibilityNeon(
      String(p?.id || ''),
      p?.solution_visibility === 'after_exam_end' ? 'after_exam_end' : 'on_submit',
      session!.teacherId
    ),
  deleteAssignment: (p, session) =>
    deleteAssignmentNeon(String(p?.id || ''), session!.teacherId),
  loadExamRoomBundle: (p) => loadExamRoomBundleNeon(String(p?.examIdOrAssignId || '')),
  getStudentSubmission: (p) =>
    getStudentSubmissionNeon(String(p?.assignmentId || ''), String(p?.studentId || '')),
  getOpenClassSubmissions: (p) =>
    getOpenClassSubmissionsNeon(
      String(p?.assignmentId || ''),
      String(p?.customStudentName || '')
    ),
  startOpenClassAttempt: (p) =>
    startOpenClassAttemptNeon({
      assignmentId: String(p?.assignmentId || ''),
      customStudentName: String(p?.customStudentName || ''),
      customClassName: p?.customClassName ? String(p.customClassName) : null,
      attemptNumber: p?.attemptNumber ? Number(p.attemptNumber) : 1,
    }),
  upsertSubmission: (p) => upsertSubmissionNeon(p?.payload),
  startRetakeSubmission: (p) =>
    startRetakeSubmissionNeon(
      String(p?.assignmentId || ''),
      p?.studentId ? String(p.studentId) : null,
      p?.submissionId ? String(p.submissionId) : undefined
    ),
  unlockSubmissionForRetake: (p, session) =>
    unlockSubmissionForRetakeNeon(String(p?.submissionId || ''), session!.teacherId),
  updateSubmissionScore: (p, session) =>
    updateSubmissionScoreNeon(String(p?.submissionId || ''), p?.patch, session!.teacherId),
  listExamResultsData: (p, session) =>
    listExamResultsDataNeon(String(p?.examId || ''), session!.teacherId),
};

const PUBLIC_STUDENT_ACTIONS = new Set([
  'loadExamRoomBundle',
  'getStudentSubmission',
  'getOpenClassSubmissions',
  'startOpenClassAttempt',
  'upsertSubmission',
  'startRetakeSubmission',
]);

async function resolveActiveSession(request: NextRequest): Promise<TeacherSession | null> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) return null;

  if (session.teacherId !== ROOT_TEACHER_ID) {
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
  const dbRoot = await getTeacherByIdNeon(ROOT_TEACHER_ID).catch(() => null);
  return {
    ...session,
    role: dbRoot?.role && isAdminRole(dbRoot.role) ? dbRoot.role : session.role,
    fullName: dbRoot?.full_name?.trim() || session.fullName,
  };
}

export async function POST(request: NextRequest) {
  try {
    if (!isNeonConfigured()) {
      return NextResponse.json(
        { error: 'Chưa cấu hình DATABASE_URL / POSTGRES_URL cho Neon Postgres.' },
        { status: 503 }
      );
    }

    const body = (await request.json()) as {
      action?: string;
      payload?: Record<string, unknown>;
    };
    const action = body?.action || '';
    const handler = ACTION_HANDLERS[action];

    if (!handler) {
      return NextResponse.json(
        { error: `Thao tác cơ sở dữ liệu không hợp lệ: ${action}` },
        { status: 400 }
      );
    }

    let session: TeacherSession | null = null;
    const isPublicListStudentsWithAssign =
      action === 'listStudentsByClass' &&
      typeof body?.payload?.assignmentId === 'string' &&
      body.payload.assignmentId.trim().length > 0;

    if (!PUBLIC_STUDENT_ACTIONS.has(action) && !isPublicListStudentsWithAssign) {
      session = await resolveActiveSession(request);
      if (!session) {
        return NextResponse.json(
          { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để thực hiện thao tác này.' },
          { status: 401 }
        );
      }
    }

    const data = await handler(body.payload, session);
    return NextResponse.json({ data });
  } catch (err) {
    console.error('Lỗi /api/db:', err);
    const message =
      err instanceof Error ? err.message : 'Lỗi truy vấn cơ sở dữ liệu Neon Postgres.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
