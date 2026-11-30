import { NextRequest, NextResponse } from 'next/server';
import { put } from '@vercel/blob';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const examId = String(formData.get('examId') || 'exam').replace(/[^a-zA-Z0-9_-]/g, '');
    const studentId = String(formData.get('studentId') || 'student').replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    );
    const questionId = String(formData.get('questionId') || 'q').replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    );
    const index = String(formData.get('index') || '0').replace(/[^0-9]/g, '');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Thiếu file ảnh tải lên.' }, { status: 400 });
    }

    const contentType = file.type || 'image/jpeg';

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const pathname = `essay-images/${examId}/${studentId}/${questionId}/${Date.now()}-${index}.jpg`;
        const blob = await put(pathname, file, {
          access: 'public',
          contentType,
          addRandomSuffix: true,
        });
        return NextResponse.json({ url: blob.url, storage: 'vercel-blob' });
      } catch (blobErr) {
        console.warn('Vercel Blob upload failed, falling back to inline base64:', blobErr);
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return NextResponse.json({
      url: `data:${contentType};base64,${base64}`,
      storage: 'inline-base64',
    });
  } catch (err) {
    console.error('Lỗi /api/upload-essay-image:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Không thể xử lý ảnh bài làm tự luận.',
      },
      { status: 500 }
    );
  }
}
