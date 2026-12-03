import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { buildClassAnalyticsSummary } from '@/lib/classAnalytics';
import { isNeonConfigured } from '@/lib/neon';
import { getClassCenterDataNeon, getTeacherByIdNeon } from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: { classId: string } }
) {
  try {
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await getAdminSessionFromToken(token);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để xem thống kê lớp học.' },
        { status: 401 }
      );
    }

    if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
      const dbTeacher = await getTeacherByIdNeon(session.teacherId);
      if (!dbTeacher || !dbTeacher.is_active) {
        return NextResponse.json(
          { error: 'Tài khoản giáo viên không hoạt động.' },
          { status: 401 }
        );
      }
    }

    if (!isNeonConfigured()) {
      return NextResponse.json(
        { error: 'API thống kê server hiện yêu cầu cấu hình Neon Postgres.' },
        { status: 503 }
      );
    }

    const classId = context.params?.classId?.trim();
    if (!classId) {
      return NextResponse.json({ error: 'Thiếu mã lớp classId.' }, { status: 400 });
    }

    const centerData = await getClassCenterDataNeon(classId, session.teacherId);
    const summary = buildClassAnalyticsSummary(
      centerData.classInfo,
      centerData.students,
      centerData.assignments,
      centerData.submissions
    );

    const assignmentIdParam = request.nextUrl.searchParams.get('assignmentId')?.trim();
    const selectedAssignmentStats = assignmentIdParam
      ? summary.assignmentsStats.find((a) => a.assignmentId === assignmentIdParam) || null
      : summary.assignmentsStats[0] || null;

    return NextResponse.json({
      data: {
        ...summary,
        selectedAssignmentStats,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi lấy thống kê lớp học.';
    const status = /không tìm thấy|quyền/i.test(msg) ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
