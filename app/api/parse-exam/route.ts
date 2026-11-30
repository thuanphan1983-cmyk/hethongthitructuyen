import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import type { Part } from '@google/genai';
import { GeminiApiError, parseExamWithGemini } from '@/lib/gemini';

export const runtime = 'nodejs';
export const maxDuration = 120;

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const SUPPORTED_DOCX_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const customTitle = formData.get('title');
    const clientApiKey =
      (typeof formData.get('geminiApiKey') === 'string'
        ? String(formData.get('geminiApiKey'))
        : '') || request.headers.get('x-gemini-api-key') || '';

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Vui lòng tải lên tệp đề thi (.pdf, .jpg, .png hoặc .docx).' },
        { status: 400 }
      );
    }

    const fileName = file.name || 'de-thi';
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      return NextResponse.json(
        { error: 'Tệp tải lên bị rỗng.' },
        { status: 400 }
      );
    }

    const parts: Part[] = [];
    const titleHint =
      typeof customTitle === 'string' && customTitle.trim()
        ? customTitle.trim()
        : fileName.replace(/\.[^.]+$/, '');

    if (ext === 'docx') {
      const embeddedImages: Part[] = [];

      const htmlResult = await mammoth.convertToHtml(
        { buffer },
        {
          convertImage: mammoth.images.imgElement(async (image) => {
            const rawMime = (image.contentType || '').toLowerCase().trim();
            if (embeddedImages.length < 15 && SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)) {
              const base64 = await image.readAsBase64String();
              embeddedImages.push({
                inlineData: {
                  data: base64,
                  mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
                },
              });
            }
            return { src: `embedded-image-${embeddedImages.length}` };
          }),
        }
      );

      const textResult = await mammoth.extractRawText({ buffer });
      const combinedDocText = [
        `Hãy phân tích đề thi Toán từ tài liệu Word (.docx) "${fileName}" dưới đây.`,
        `--- NỘI DUNG VĂN BẢN THUẦN ---\n${textResult.value || '(Trống)'}`,
        `--- NỘI DUNG HTML (giữ chỉ số trên/dưới & bảng) ---\n${htmlResult.value || '(Trống)'}`,
      ].join('\n\n');

      parts.push({ text: combinedDocText });
      if (embeddedImages.length > 0) {
        parts.push({
          text: `Tài liệu Word còn có ${embeddedImages.length} hình ảnh đính kèm (công thức hoặc hình vẽ) theo thứ tự sau:`,
        });
        parts.push(...embeddedImages);
      }
    } else if (ext === 'pdf' || file.type === 'application/pdf') {
      parts.push({
        text: `Hãy đọc toàn bộ các trang của file PDF đề thi Toán "${fileName}" và bóc tách chính xác từng câu hỏi theo 4 phần, đồng thời tự giải đáp án và lập Rubric cho phần tự luận.`,
      });
      parts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType: 'application/pdf',
        },
      });
    } else if (ext in ALLOWED_IMAGE_MIME || file.type.startsWith('image/')) {
      const mimeType = ALLOWED_IMAGE_MIME[ext] || file.type || 'image/jpeg';
      parts.push({
        text: `Hãy đọc nội dung đề thi Toán từ hình ảnh "${fileName}", bóc tách chính xác các câu hỏi theo 4 phần, tự giải đáp án đúng và lập Rubric cho phần tự luận.`,
      });
      parts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType,
        },
      });
    } else {
      return NextResponse.json(
        {
          error:
            'Định dạng file chưa hỗ trợ. Vui lòng dùng .pdf, .jpg, .jpeg, .png, .webp hoặc .docx.',
        },
        { status: 400 }
      );
    }

    const parsedExam = await parseExamWithGemini({
      parts,
      fallbackTitle: titleHint,
      apiKey: clientApiKey,
    });

    return NextResponse.json({
      success: true,
      exam: parsedExam,
    });
  } catch (error) {
    console.error('Lỗi /api/parse-exam:', error);
    const status = error instanceof GeminiApiError ? error.status : 500;
    const message =
      error instanceof Error ? error.message : 'Lỗi không xác định khi phân tích đề thi.';
    return NextResponse.json({ error: message }, { status });
  }
}
