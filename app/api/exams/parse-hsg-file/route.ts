import { NextRequest, NextResponse } from 'next/server';
import type { Part } from '@google/genai';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import {
  attachDocxEmbeddedFigures,
  type DocxExtractedImage,
  extractDocxPartsFromBuffer,
} from '@/lib/docxParser';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { parseHsgExamFromFileWithGemini } from '@/lib/geminiHsg';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData().catch(() => null);
    const formApiKey =
      formData && typeof formData.get('geminiApiKey') === 'string'
        ? String(formData.get('geminiApiKey')).trim()
        : '';

    const auth = await authenticateTeacherAiRequest(request, formApiKey);
    if (!auth.ok) {
      return auth.response;
    }
    if (!formData) {
      return NextResponse.json(
        { error: 'Yêu cầu gửi dữ liệu tải lên hợp lệ (FormData).' },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    const pageFiles = formData
      .getAll('pages')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const customTitle = formData.get('title');
    const subject =
      typeof formData.get('subject') === 'string' ? String(formData.get('subject')).trim() : '';
    const rawOriginalName =
      typeof formData.get('fileName') === 'string'
        ? String(formData.get('fileName')).trim()
        : '';
    const hasFileAnswers =
      String(formData.get('hasFileAnswers') ?? 'true').trim().toLowerCase() !== 'false';

    if (pageFiles.length === 0 && !(file instanceof File)) {
      return NextResponse.json(
        { error: 'Vui lòng tải lên tệp PDF, ảnh chụp hoặc Word (.docx) của đề thi HSG.' },
        { status: 400 }
      );
    }

    const fileName =
      (file instanceof File ? file.name : '') || rawOriginalName || 'de-thi-hsg';
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    const titleHint =
      typeof customTitle === 'string' && customTitle.trim()
        ? customTitle.trim()
        : fileName.replace(/\.[^.]+$/, '') || 'Đề thi Học sinh giỏi môn Toán';

    const parts: Part[] = [];
    let docxImageMap = new Map<string, DocxExtractedImage>();

    if (pageFiles.length > 0) {
      parts.push({
        text: hasFileAnswers
          ? `[ĐỀ HSG ĐÃ CÓ ĐÁP ÁN / HƯỚNG DẪN CHẤM] Hãy đọc toàn bộ ${pageFiles.length} trang/ảnh đề thi HSG "${fileName}" (Trang 1..Trang ${pageFiles.length}). Bóc tách nguyên văn 100% các câu hỏi (chủ yếu Tự luận đưa vào essay), bảo toàn công thức LaTeX ($...$, $$...$$), bảng số liệu, tọa độ hình vẽ figure_page & figure_bbox=[ymin, xmin, ymax, xmax] thang 0–1000, và ghép chính xác lời giải & thang điểm có sẵn từ file (answer_source="file", không tự giải lại).`
          : `[ĐỀ HSG TRẮNG CHƯA CÓ LỜI GIẢI] Hãy đọc toàn bộ ${pageFiles.length} trang/ảnh đề thi HSG "${fileName}" (Trang 1..Trang ${pageFiles.length}). Chỉ bóc tách nguyên văn 100% đề bài từng câu (đưa vào essay, giữ nguyên điểm nếu có), công thức LaTeX ($...$, $$...$$), bảng số liệu và tọa độ cắt hình gốc figure_page + figure_bbox=[ymin, xmin, ymax, xmax] thang 0–1000. Đặt answer_source="missing", solution="", rubric=[] để hệ thống tự giải bằng Python & Gemini Pro ở bước tiếp theo.`,
      });

      for (let i = 0; i < pageFiles.length; i += 1) {
        const pageFile = pageFiles[i];
        const pageBuf = Buffer.from(await pageFile.arrayBuffer());
        const mimeType = pageFile.type || 'image/jpeg';
        parts.push({
          text: `[Trang ${i + 1} — Hệ quy chiếu tọa độ 0..1000]`,
        });
        parts.push({
          inlineData: {
            data: pageBuf.toString('base64'),
            mimeType,
          },
        });
      }
    } else if (ext === 'docx' && file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp Word tải lên bị rỗng.' }, { status: 400 });
      }

      const extracted = await extractDocxPartsFromBuffer({
        buffer,
        fileName,
        leadInstructions: [
          hasFileAnswers
            ? `[ĐỀ HSG WORD ĐÃ CÓ ĐÁP ÁN] Bóc tách nguyên văn 100% đề HSG từ "${fileName}" (đưa các câu tự luận vào mảng essay) và ghép đúng lời giải / biểu điểm có sẵn từ file (answer_source="file", không giải lại).`
            : `[ĐỀ HSG WORD TRẮNG] Chỉ bóc tách nguyên văn 100% câu hỏi HSG từ "${fileName}" (đưa vào essay), đặt answer_source="missing", solution="", rubric=[] để Python & Gemini Pro giải từng câu ngay sau đây.`,
          `Lưu ý hình vẽ Word: giữ nguyên ảnh minh họa (hình học, đồ thị, bảng biến thiên) qua source_image_ref="DOCX_IMG_k"; ảnh công thức toán inline chuyển sang LaTeX $...$.`,
        ],
      });
      docxImageMap = extracted.docxImageMap;
      parts.push(...extracted.parts);
    } else if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
      }
      if (ext === 'pdf' || file.type === 'application/pdf') {
        parts.push({
          text: `Đọc toàn bộ file PDF đề thi HSG "${fileName}", bóc tách nguyên văn 100% các câu hỏi (đưa vào essay), ${
            hasFileAnswers
              ? 'lấy đúng lời giải & biểu điểm có sẵn từ file.'
              : 'để trống lời giải (answer_source="missing") để chuyển sang bước giải Python từng câu.'
          }`,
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
          text: `Đọc đề thi HSG từ ảnh "${fileName}" (Trang 1), bóc tách nguyên văn 100% câu hỏi (đưa vào essay) và figure_page=1 + figure_bbox nếu có hình vẽ.`,
        });
        parts.push({
          inlineData: {
            data: buffer.toString('base64'),
            mimeType,
          },
        });
      } else {
        return NextResponse.json(
          { error: 'Định dạng file chưa hỗ trợ. Vui lòng dùng .pdf, .docx hoặc ảnh .jpg/.png.' },
          { status: 400 }
        );
      }
    }

    const rawParsedExam = await parseHsgExamFromFileWithGemini({
      parts,
      fallbackTitle: titleHint,
      subject: subject || undefined,
      hasFileAnswers,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    const parsedExam = await attachDocxEmbeddedFigures(
      rawParsedExam,
      docxImageMap,
      titleHint
    );

    return NextResponse.json({
      success: true,
      exam: parsedExam,
      hasFileAnswers,
      modelUsed: parsedExam.model_used || 'gemini-2.5-flash-lite',
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/parse-hsg-file:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi bóc tách đề thi Học sinh giỏi.'
    );
    return NextResponse.json(body, { status });
  }
}
