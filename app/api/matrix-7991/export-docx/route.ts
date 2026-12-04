import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { normalizeMatrix7991Document, type Matrix7991Document } from '@/lib/matrix7991';
import {
  buildSafeMatrixDocxFilename,
  generateMatrix7991DocxBuffer,
  type MatrixDocxPageOrientation,
} from '@/lib/matrix7991DocxExporter';
import { isNeonConfigured } from '@/lib/neon';
import { getExamMatrixByIdNeon, getTeacherByIdNeon } from '@/lib/neonDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await getAdminSessionFromToken(token);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên để xuất file Word Ma trận & Đặc tả.' },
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
      matrix?: Partial<Matrix7991Document>;
      matrixId?: string;
      orientation?: MatrixDocxPageOrientation;
    };

    const orientation: MatrixDocxPageOrientation =
      body.orientation === 'portrait' ? 'portrait' : 'landscape';

    let matrixDoc: Matrix7991Document | null = body.matrix
      ? normalizeMatrix7991Document(body.matrix)
      : null;

    if (!matrixDoc && body.matrixId && isNeonConfigured()) {
      matrixDoc = await getExamMatrixByIdNeon(body.matrixId, session.teacherId);
    }

    if (!matrixDoc) {
      return NextResponse.json(
        { error: 'Thiếu dữ liệu Khung Ma trận & Bản đặc tả để xuất file Word.' },
        { status: 400 }
      );
    }

    const docxBuffer = await generateMatrix7991DocxBuffer(matrixDoc, { orientation });
    const filename = buildSafeMatrixDocxFilename(matrixDoc);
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
    console.error('Lỗi /api/matrix-7991/export-docx:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Không thể xuất file Word Ma trận & Bản đặc tả.',
      },
      { status: 500 }
    );
  }
}
