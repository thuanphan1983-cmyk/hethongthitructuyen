import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import {
  normalizeLessonPlan5512,
  normalizeTutoringCollection,
  type EducationLevel,
  type LessonPlan5512Document,
  type TutoringCollectionDocument,
} from '@/lib/lessonPlan5512';
import {
  buildSafeLessonPlanDocxFilename,
  buildSafePpctDocxFilename,
  buildSafeTutoringDocxFilename,
  generateLessonPlan5512DocxBuffer,
  generatePpctCollectionDocxBuffer,
  generateTutoringCollectionDocxBuffer,
} from '@/lib/lessonPlanDocxExporter';
import { isNeonConfigured } from '@/lib/neon';
import { getLessonPlanByIdNeon, getTeacherByIdNeon } from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await getAdminSessionFromToken(token);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xuất file Word Giáo án CV 5512.' },
        { status: 401 }
      );
    }

    if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
      const teacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
      if (!teacher || !teacher.is_active) {
        return NextResponse.json({ error: 'Tài khoản giáo viên không hoạt động.' }, { status: 401 });
      }
    }

    const body = (await request.json().catch(() => ({}))) as {
      lessonPlan?: Partial<LessonPlan5512Document>;
      lessonPlanId?: string;
      ppctCollection?: {
        title?: string;
        subject?: string;
        grade?: number;
        educationLevel?: EducationLevel;
        schoolName?: string;
        departmentName?: string;
        teacherName?: string;
        bookSeries?: string;
        lessons?: Array<Partial<LessonPlan5512Document>>;
      };
      tutoringCollection?: Partial<TutoringCollectionDocument>;
      sessionNumber?: number;
      worksheetOnly?: boolean;
    };

    if (body.ppctCollection && Array.isArray(body.ppctCollection.lessons) && body.ppctCollection.lessons.length > 0) {
      const normalizedLessons = body.ppctCollection.lessons.map((l) => normalizeLessonPlan5512(l));
      const subject = body.ppctCollection.subject || normalizedLessons[0].subject;
      const grade = body.ppctCollection.grade || normalizedLessons[0].grade;
      const educationLevel = body.ppctCollection.educationLevel || normalizedLessons[0].educationLevel;
      const title = body.ppctCollection.title || `Bộ giáo án theo PPCT ${subject} Lớp ${grade}`;
      const docxBuffer = await generatePpctCollectionDocxBuffer({
        title,
        subject,
        grade,
        educationLevel,
        schoolName: body.ppctCollection.schoolName,
        departmentName: body.ppctCollection.departmentName,
        teacherName: body.ppctCollection.teacherName,
        bookSeries: body.ppctCollection.bookSeries,
        lessons: normalizedLessons,
      });
      const filename = buildSafePpctDocxFilename(title, subject, grade);
      const encodedFilename = encodeURIComponent(filename);
      return new NextResponse(new Uint8Array(docxBuffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (body.tutoringCollection) {
      const normalizedCollection = normalizeTutoringCollection(body.tutoringCollection);
      const sessionNum =
        typeof body.sessionNumber === 'number' && body.sessionNumber >= 1
          ? Math.round(body.sessionNumber)
          : undefined;
      const worksheetOnly = Boolean(body.worksheetOnly);
      const docxBuffer = await generateTutoringCollectionDocxBuffer(
        normalizedCollection,
        sessionNum,
        worksheetOnly
      );
      const filename = buildSafeTutoringDocxFilename(normalizedCollection, sessionNum, worksheetOnly);
      const encodedFilename = encodeURIComponent(filename);
      return new NextResponse(new Uint8Array(docxBuffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    let planDoc: LessonPlan5512Document | null = body.lessonPlan
      ? normalizeLessonPlan5512(body.lessonPlan)
      : null;

    if (!planDoc && body.lessonPlanId && isNeonConfigured()) {
      planDoc = await getLessonPlanByIdNeon(body.lessonPlanId, session.teacherId);
    }

    if (!planDoc) {
      return NextResponse.json(
        { error: 'Thiếu dữ liệu Kế hoạch bài dạy để xuất file Word (.docx).' },
        { status: 400 }
      );
    }

    const docxBuffer = await generateLessonPlan5512DocxBuffer(planDoc);
    const filename = buildSafeLessonPlanDocxFilename(planDoc);
    const encodedFilename = encodeURIComponent(filename);

    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/lesson-plans/export-docx:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Không thể xuất file Word Kế hoạch bài dạy CV 5512.',
      },
      { status: 500 }
    );
  }
}
