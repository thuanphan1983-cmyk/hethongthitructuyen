import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import {
  createClassNeon,
  deleteAssignmentNeon,
  deleteClassNeon,
  deleteExamNeon,
  deleteStudentNeon,
  fetchDashboardDataNeon,
  getStudentSubmissionNeon,
  listAssignmentsWithDetailsNeon,
  listClassesNeon,
  listExamQuestionsNeon,
  listExamResultsDataNeon,
  listExamsNeon,
  listStudentsByClassNeon,
  loadExamRoomBundleNeon,
  saveExamWithQuestionsNeon,
  updateSubmissionScoreNeon,
  upsertAssignmentsNeon,
  upsertClassByNameNeon,
  upsertStudentsNeon,
  upsertSubmissionNeon,
} from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ActionHandler = (payload: any) => Promise<unknown>;

const ACTION_HANDLERS: Record<string, ActionHandler> = {
  fetchDashboardData: () => fetchDashboardDataNeon(),
  listClasses: () => listClassesNeon(),
  createClass: (p) => createClassNeon(String(p?.name || '')),
  upsertClassByName: (p) => upsertClassByNameNeon(String(p?.name || '')),
  deleteClass: (p) => deleteClassNeon(String(p?.classId || '')),
  listStudentsByClass: (p) => listStudentsByClassNeon(String(p?.classId || '')),
  upsertStudents: (p) => upsertStudentsNeon(Array.isArray(p?.rows) ? p.rows : []),
  deleteStudent: (p) => deleteStudentNeon(String(p?.studentId || '')),
  listExams: () => listExamsNeon(),
  listExamQuestions: (p) => listExamQuestionsNeon(String(p?.examId || '')),
  saveExamWithQuestions: (p) => saveExamWithQuestionsNeon(p),
  deleteExam: (p) => deleteExamNeon(String(p?.examId || '')),
  listAssignmentsWithDetails: () => listAssignmentsWithDetailsNeon(),
  upsertAssignments: (p) => upsertAssignmentsNeon(Array.isArray(p?.rows) ? p.rows : []),
  deleteAssignment: (p) => deleteAssignmentNeon(String(p?.id || '')),
  loadExamRoomBundle: (p) => loadExamRoomBundleNeon(String(p?.examIdOrAssignId || '')),
  getStudentSubmission: (p) =>
    getStudentSubmissionNeon(String(p?.assignmentId || ''), String(p?.studentId || '')),
  upsertSubmission: (p) => upsertSubmissionNeon(p?.payload),
  updateSubmissionScore: (p) =>
    updateSubmissionScoreNeon(String(p?.submissionId || ''), p?.patch),
  listExamResultsData: (p) => listExamResultsDataNeon(String(p?.examId || '')),
};

const STUDENT_ALLOWED_ACTIONS = new Set([
  'loadExamRoomBundle',
  'listStudentsByClass',
  'getStudentSubmission',
  'upsertSubmission',
]);

export async function POST(request: NextRequest) {
  try {
    if (!isNeonConfigured()) {
      return NextResponse.json(
        { error: 'Chưa cấu hình DATABASE_URL / POSTGRES_URL cho Neon Postgres.' },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { action?: string; payload?: unknown };
    const action = body?.action || '';
    const handler = ACTION_HANDLERS[action];

    if (!handler) {
      return NextResponse.json(
        { error: `Thao tác cơ sở dữ liệu không hợp lệ: ${action}` },
        { status: 400 }
      );
    }

    if (!STUDENT_ALLOWED_ACTIONS.has(action)) {
      const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
      const isAuthed = await verifyAdminSessionToken(token);
      if (!isAuthed) {
        return NextResponse.json(
          { error: 'Yêu cầu đăng nhập Giáo viên để thực hiện thao tác này.' },
          { status: 401 }
        );
      }
    }

    const data = await handler(body.payload);
    return NextResponse.json({ data });
  } catch (err) {
    console.error('Lỗi /api/db:', err);
    const message =
      err instanceof Error ? err.message : 'Lỗi truy vấn cơ sở dữ liệu Neon Postgres.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
