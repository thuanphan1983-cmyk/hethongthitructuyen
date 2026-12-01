import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import type { Part } from '@google/genai';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { GeminiApiError, generateExamFromMatrixWithGemini } from '@/lib/gemini';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const SUPPORTED_DOCX_MATRIX_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function deriveFallbackTitle(promptText: string, matrixFileName: string): string {
  if (promptText.trim()) {
    const firstLine = promptText.trim().split(/\r?\n/)[0].trim();
    const cleaned = firstLine.replace(/^[-*#>\s]+/, '').slice(0, 90).trim();
    if (cleaned.length >= 6) {
      return cleaned;
    }
  }
  if (matrixFileName) {
    return matrixFileName.replace(/\.[^.]+$/, '');
  }
  return 'Đề kiểm tra Toán theo Ma trận BGD';
}

export async function POST(request: NextRequest) {
  try {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    let promptText = '';
    let customTitle = '';
    let bodyApiKey = '';
    let matrixFile: File | null = null;
    let matrixPages: File[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      promptText =
        typeof formData.get('promptText') === 'string'
          ? String(formData.get('promptText')).trim()
          : '';
      customTitle =
        typeof formData.get('title') === 'string'
          ? String(formData.get('title')).trim()
          : '';
      bodyApiKey =
        typeof formData.get('geminiApiKey') === 'string'
          ? String(formData.get('geminiApiKey')).trim()
          : '';
      const rawFile = formData.get('matrixFile');
      if (rawFile instanceof File && rawFile.size > 0) {
        matrixFile = rawFile;
      }
      matrixPages = formData
        .getAll('matrixPages')
        .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        promptText?: string;
        title?: string;
        geminiApiKey?: string;
      };
      promptText = typeof body.promptText === 'string' ? body.promptText.trim() : '';
      customTitle = typeof body.title === 'string' ? body.title.trim() : '';
      bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    }

    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    if (!promptText && !matrixFile && matrixPages.length === 0) {
      return NextResponse.json(
        {
          error:
            'Vui lòng nhập mô tả đề thi / dán bảng ma trận hoặc tải lên tệp Ma trận (.docx, .pdf, ảnh).',
        },
        { status: 400 }
      );
    }

    const parts: Part[] = [];
    const matrixFileName = matrixFile?.name || '';
    const fallbackTitle = customTitle || deriveFallbackTitle(promptText, matrixFileName);

    const introLines = [
      'Hãy biên soạn MỘT ĐỀ THI HOÀN CHỈNH MỚI 100% theo chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và cấu trúc chuẩn Bộ GD&ĐT dựa trên yêu cầu & ma trận dưới đây.',
      'Nhớ kiểm chứng mọi phép tính trong scratchpad_calculation trước khi chốt đáp án, xuất LaTeX $...$ / $$...$$ chuẩn KaTeX, bảng số liệu dạng Markdown |...| và lập đầy đủ lời giải + Rubric chi tiết cho câu tự luận.',
    ];
    if (promptText) {
      introLines.push(`--- YÊU CẦU / MÔ TẢ / MA TRẬN TỪ GIÁO VIÊN ---\n${promptText}`);
    }
    parts.push({ text: introLines.join('\n\n') });

    if (matrixPages.length > 0) {
      parts.push({
        text: `Đính kèm ${matrixPages.length} trang ảnh bảng Ma trận / Bản đặc tả (${matrixFileName || 'ma-tran.pdf'}): hãy đọc đầy đủ mọi hàng, cột, chủ đề, số câu và tỷ lệ NB–TH–VD–VDC trong các trang này.`,
      });
      for (let i = 0; i < matrixPages.length; i += 1) {
        const pageBuf = Buffer.from(await matrixPages[i].arrayBuffer());
        parts.push({ text: `[Trang Ma trận ${i + 1}]` });
        parts.push({
          inlineData: {
            data: pageBuf.toString('base64'),
            mimeType: matrixPages[i].type || 'image/jpeg',
          },
        });
      }
    } else if (matrixFile) {
      const ext = matrixFile.name.split('.').pop()?.toLowerCase() || '';
      const buffer = Buffer.from(await matrixFile.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp ma trận tải lên bị rỗng.' }, { status: 400 });
      }

      if (ext === 'docx') {
        const embeddedMatrixImages: Array<{ base64: string; mimeType: string; index: number }> = [];
        const htmlResult = await mammoth.convertToHtml(
          { buffer },
          {
            styleMap: ['u => u'],
            convertImage: mammoth.images.imgElement(async (image) => {
              const rawMime = (image.contentType || '').toLowerCase().trim();
              if (
                embeddedMatrixImages.length < 10 &&
                SUPPORTED_DOCX_MATRIX_IMAGE_MIME.has(rawMime)
              ) {
                const idx = embeddedMatrixImages.length + 1;
                const base64 = await image.readAsBase64String();
                embeddedMatrixImages.push({
                  base64,
                  mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
                  index: idx,
                });
                return { src: `MATRIX_IMG_${idx}`, alt: `MATRIX_IMG_${idx}` };
              }
              return { src: '', alt: '' };
            }),
          }
        );

        const htmlContent = (htmlResult.value || '').trim();
        if (!htmlContent && embeddedMatrixImages.length === 0) {
          return NextResponse.json(
            { error: 'Không đọc được nội dung văn bản hoặc bảng ma trận từ tệp .docx.' },
            { status: 400 }
          );
        }

        parts.push({
          text: `--- NỘI DUNG FILE MA TRẬN WORD (${matrixFile.name}) — giữ nguyên thẻ <table>, colspan, rowspan ---\n${htmlContent}`,
        });
        for (const img of embeddedMatrixImages) {
          parts.push({ text: `[Ảnh đính kèm trong file Ma trận #${img.index}]` });
          parts.push({
            inlineData: {
              data: img.base64,
              mimeType: img.mimeType,
            },
          });
        }
      } else if (ext === 'pdf' || matrixFile.type === 'application/pdf') {
        parts.push({
          text: `Đọc kỹ toàn bộ nội dung bảng Ma trận / Bản đặc tả trong tệp PDF "${matrixFile.name}" dưới đây để ra đề khớp chính xác 100% số câu, chủ đề, mức độ tư duy và điểm số.`,
        });
        parts.push({
          inlineData: {
            data: buffer.toString('base64'),
            mimeType: 'application/pdf',
          },
        });
      } else if (ext in IMAGE_MIME_BY_EXT || matrixFile.type.startsWith('image/')) {
        const mimeType = IMAGE_MIME_BY_EXT[ext] || matrixFile.type || 'image/jpeg';
        parts.push({
          text: `Đọc kỹ bảng Ma trận / Bản đặc tả trong hình ảnh "${matrixFile.name}" dưới đây để ra đề khớp chính xác 100%.`,
        });
        parts.push({
          inlineData: {
            data: buffer.toString('base64'),
            mimeType,
          },
        });
      } else if (['txt', 'md', 'csv'].includes(ext) || matrixFile.type.startsWith('text/')) {
        parts.push({
          text: `--- NỘI DUNG TỆP MA TRẬN (${matrixFile.name}) ---\n${buffer.toString('utf8')}`,
        });
      } else {
        return NextResponse.json(
          {
            error:
              'Định dạng file ma trận chưa hỗ trợ. Vui lòng dùng .docx, .pdf, ảnh (.jpg/.png/.webp) hoặc .txt/.csv.',
          },
          { status: 400 }
        );
      }
    }

    const { exam, modelUsed } = await generateExamFromMatrixWithGemini({
      parts,
      fallbackTitle,
      apiKey: auth.clientApiKey,
    });

    return NextResponse.json({
      success: true,
      exam,
      modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/generate-from-matrix:', err);
    const status = err instanceof GeminiApiError ? err.status : 500;
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Lỗi AI khi biên soạn đề thi theo mô tả / ma trận.';
    return NextResponse.json({ error: message }, { status });
  }
}
