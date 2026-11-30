import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import { put } from '@vercel/blob';
import type { Part } from '@google/genai';
import { GeminiApiError, parseExamWithGemini } from '@/lib/gemini';
import type { ParsedExamData } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface DocxExtractedImage {
  refId: string;
  base64: string;
  mimeType: string;
}

async function resolveDocxImageUrl(
  img: DocxExtractedImage,
  titleHint: string
): Promise<string> {
  const inlineDataUrl = `data:${img.mimeType};base64,${img.base64}`;
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return inlineDataUrl;
  }

  try {
    const ext = img.mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const safeTitle = titleHint
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'exam';
    const buffer = Buffer.from(img.base64, 'base64');
    const pathname = `exam-figures/${safeTitle}/${Date.now()}-${img.refId.toLowerCase()}.${ext}`;
    const blob = await put(pathname, buffer, {
      access: 'public',
      contentType: img.mimeType,
      addRandomSuffix: true,
    });
    return blob.url;
  } catch (err) {
    console.warn(`[parse-exam] Vercel Blob upload failed for ${img.refId}, fallback data URL:`, err);
    return inlineDataUrl;
  }
}

async function attachDocxEmbeddedFigures(
  exam: ParsedExamData,
  docxImages: Map<string, DocxExtractedImage>,
  titleHint: string
): Promise<ParsedExamData> {
  if (docxImages.size === 0) return exam;

  const resolvedUrlCache = new Map<string, Promise<string>>();
  const getUrlForRef = (ref?: string): Promise<string | undefined> => {
    if (!ref) return Promise.resolve(undefined);
    const normalizedRef = ref.trim().toUpperCase();
    const img = docxImages.get(normalizedRef);
    if (!img) return Promise.resolve(undefined);
    let cached = resolvedUrlCache.get(normalizedRef);
    if (!cached) {
      cached = resolveDocxImageUrl(img, titleHint);
      resolvedUrlCache.set(normalizedRef, cached);
    }
    return cached;
  };

  const attachQuestionList = async <
    T extends { source_image_ref?: string; figure_url?: string }
  >(
    list: T[]
  ): Promise<T[]> =>
    Promise.all(
      list.map(async (q) => {
        if (q.figure_url) return q;
        const resolvedUrl = await getUrlForRef(q.source_image_ref);
        return resolvedUrl ? { ...q, figure_url: resolvedUrl } : q;
      })
    );

  const [multiple_choice, true_false, short_answer, essay] = await Promise.all([
    attachQuestionList(exam.multiple_choice),
    attachQuestionList(exam.true_false),
    attachQuestionList(exam.short_answer),
    attachQuestionList(exam.essay),
  ]);

  return {
    ...exam,
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}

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
    const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
    const formApiKey =
      typeof formData.get('geminiApiKey') === 'string'
        ? String(formData.get('geminiApiKey')).trim()
        : '';
    const clientApiKey = headerApiKey || formApiKey;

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

    const docxImageMap = new Map<string, DocxExtractedImage>();

    if (ext === 'docx') {
      const embeddedImageParts: Part[] = [];
      let nonRasterSeq = 0;

      const htmlResult = await mammoth.convertToHtml(
        { buffer },
        {
          convertImage: mammoth.images.imgElement(async (image) => {
            const rawMime = (image.contentType || '').toLowerCase().trim();

            if (docxImageMap.size < 30 && SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)) {
              const refId = `DOCX_IMG_${docxImageMap.size + 1}`;
              const base64 = await image.readAsBase64String();
              const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
              docxImageMap.set(refId, { refId, base64, mimeType });
              embeddedImageParts.push({ text: `[Hình đính kèm ${refId}]` });
              embeddedImageParts.push({
                inlineData: {
                  data: base64,
                  mimeType,
                },
              });
              return { src: refId, alt: refId };
            }

            nonRasterSeq += 1;
            return {
              src: `nonraster-shape-${nonRasterSeq}`,
              alt: 'Hình Word/WMF cần vẽ lại bằng figure_svg',
            };
          }),
        }
      );

      const htmlBody = (htmlResult.value || '').trim();
      const docContent =
        htmlBody || (await mammoth.extractRawText({ buffer })).value || '(Trống)';
      const combinedDocText = [
        `Hãy phân tích đề thi Toán từ tài liệu Word (.docx) "${fileName}" dưới đây.`,
        `Lưu ý hình ảnh: Trong HTML có các thẻ <img src="DOCX_IMG_k" /> ứng với từng hình đính kèm [Hình đính kèm DOCX_IMG_k]. Nếu hình nào là hình vẽ/đồ thị/bảng biến thiên minh họa cho câu hỏi, hãy điền source_image_ref="DOCX_IMG_k". Nếu đề gốc có hình vẽ dạng Word Shape/WMF/EMF hoặc bảng biến thiên gõ chữ không có ảnh PNG/JPEG, hãy tái tạo bằng figure_svg chuẩn SVG.`,
        `--- NỘI DUNG TÀI LIỆU WORD ---\n${docContent}`,
      ].join('\n\n');

      parts.push({ text: combinedDocText });
      if (embeddedImageParts.length > 0) {
        parts.push({
          text: `Danh sách ${docxImageMap.size} hình ảnh trích xuất từ file Word theo đúng mã nhận dạng DOCX_IMG_1..DOCX_IMG_${docxImageMap.size}:`,
        });
        parts.push(...embeddedImageParts);
      }
    } else if (ext === 'pdf' || file.type === 'application/pdf') {
      parts.push({
        text: `Hãy đọc toàn bộ các trang của file PDF đề thi Toán "${fileName}", bóc tách chính xác từng câu hỏi theo 4 phần, tái tạo đầy đủ hình vẽ minh họa (đồ thị, bảng biến thiên, hình học 2D/3D) bằng figure_svg giống như đề gốc, tự giải đáp án và lập Rubric cho phần tự luận.`,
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
        text: `Hãy đọc nội dung đề thi Toán từ hình ảnh "${fileName}", bóc tách chính xác các câu hỏi theo 4 phần, tái tạo đầy đủ hình vẽ minh họa (đồ thị, bảng biến thiên, hình học 2D/3D) bằng figure_svg giống như đề gốc, tự giải đáp án đúng và lập Rubric cho phần tự luận.`,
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

    const rawParsedExam = await parseExamWithGemini({
      parts,
      fallbackTitle: titleHint,
      apiKey: clientApiKey,
    });

    const parsedExam = await attachDocxEmbeddedFigures(
      rawParsedExam,
      docxImageMap,
      titleHint
    );

    return NextResponse.json({
      success: true,
      exam: parsedExam,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/parse-exam:', err);
    const status = err instanceof GeminiApiError ? err.status : 500;
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Lỗi xử lý AI khi phân tích đề thi.';
    return NextResponse.json({ error: message }, { status });
  }
}
