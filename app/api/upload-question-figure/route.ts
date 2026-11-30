import { NextRequest, NextResponse } from 'next/server';
import { put } from '@vercel/blob';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Thiếu tệp hình ảnh tải lên.' }, { status: 400 });
    }

    const contentType = file.type || 'image/png';
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'Chỉ chấp nhận tệp hình ảnh.' }, { status: 400 });
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Hình minh họa tối đa 5MB.' },
        { status: 400 }
      );
    }

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const ext = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        const pathname = `exam-figures/manual/${Date.now()}.${ext}`;
        const blob = await put(pathname, file, {
          access: 'public',
          contentType,
          addRandomSuffix: true,
        });
        return NextResponse.json({ url: blob.url, storage: 'vercel-blob' });
      } catch (blobErr) {
        console.warn('Vercel Blob upload failed for question figure, using base64:', blobErr);
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return NextResponse.json({
      url: `data:${contentType};base64,${base64}`,
      storage: 'inline-base64',
    });
  } catch (err) {
    console.error('Lỗi /api/upload-question-figure:', err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Không thể tải hình minh họa lên.',
      },
      { status: 500 }
    );
  }
}
