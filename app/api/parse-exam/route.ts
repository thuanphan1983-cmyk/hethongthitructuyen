import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { put } from '@vercel/blob';
import type { Part } from '@google/genai';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import { isNeonConfigured } from '@/lib/neon';
import { getTeacherByIdNeon } from '@/lib/neonDb';
import { GeminiApiError, parseExamWithGemini } from '@/lib/gemini';
import { normalizeQuestionContent } from '@/lib/questionContent';
import type { ParsedExamData } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface DocxExtractedImage {
  refId: string;
  base64: string;
  mimeType: string;
  width?: number;
  height?: number;
}

function getRasterDimensions(
  buf: Buffer,
  mimeType: string
): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && buf.length >= 24) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
    if (mimeType === 'image/gif' && buf.length >= 10) {
      return {
        width: buf.readUInt16LE(6),
        height: buf.readUInt16LE(8),
      };
    }
    if (mimeType === 'image/jpeg' && buf.length >= 4) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          };
        }
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // Ignore dimension parse failures cleanly
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Quét trực tiếp word/document.xml trong file .docx để tìm các đoạn chữ được đánh dấu đáp án
 * bằng gạch chân, chữ màu (đỏ/xanh...), tô nền vàng (highlight/shading) hoặc in đậm ở nhãn phương án.
 */
async function extractWordAnswerMarkers(buffer: Buffer): Promise<string[]> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) return [];
    const xml = await docEntry.async('string');

    const markers: string[] = [];
    const paraMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];

    for (const paraXml of paraMatches) {
      const runMatches = paraXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
      let fullParaText = '';
      const markedRuns: string[] = [];

      for (const runXml of runMatches) {
        const textMatches = Array.from(runXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g));
        const runText = decodeXmlEntities(textMatches.map((m) => m[1]).join(''));
        if (!runText) continue;
        fullParaText += runText;

        const rPrMatch = runXml.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/);
        if (!rPrMatch) continue;
        const rPr = rPrMatch[0];

        const tags: string[] = [];
        if (/<w:u\b(?![^>]*w:val=["']none["'])/i.test(rPr)) {
          tags.push('gạch chân');
        }
        const colorMatch = rPr.match(/<w:color\b[^>]*w:val=["']([0-9A-Fa-f]{6})["']/i);
        if (colorMatch) {
          const hex = colorMatch[1].toUpperCase();
          if (hex !== '000000' && hex !== 'FFFFFF') {
            tags.push(`màu chữ #${hex}`);
          }
        }
        const hlMatch = rPr.match(/<w:highlight\b[^>]*w:val=["']([^"']+)["']/i);
        if (hlMatch && hlMatch[1].toLowerCase() !== 'none') {
          tags.push(`tô nền ${hlMatch[1]}`);
        }
        const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill=["']([0-9A-Fa-f]{6})["']/i);
        if (shdMatch) {
          const fill = shdMatch[1].toUpperCase();
          if (fill !== 'FFFFFF' && fill !== '000000') {
            tags.push(`bôi nền #${fill}`);
          }
        }

        const isShortOptionBold =
          /<w:b\b(?![^>]*w:val=["'](?:0|false)["'])/i.test(rPr) &&
          /^\s*(?:[A-D]\s*[.:]|[a-d]\s*\)|Đúng|Sai)\s*$/i.test(runText);
        if (isShortOptionBold && tags.length === 0) {
          tags.push('in đậm nhãn đáp án');
        }

        if (tags.length > 0 && runText.trim()) {
          markedRuns.push(`[${tags.join(' + ')}: "${runText.trim()}"]`);
        }
      }

      if (markedRuns.length > 0 && fullParaText.trim()) {
        const preview = fullParaText.trim().replace(/\s+/g, ' ').slice(0, 140);
        markers.push(`- Dòng "${preview}": ${markedRuns.join('; ')}`);
        if (markers.length >= 100) break;
      }
    }

    return markers;
  } catch (err) {
    console.warn('Không đọc được đánh dấu màu/gạch chân từ word/document.xml:', err);
    return [];
  }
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
  const resolvedUrlCache = new Map<string, Promise<string>>();
  const getUrlForRef = (ref?: string): Promise<string | undefined> => {
    if (!ref || docxImages.size === 0) return Promise.resolve(undefined);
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

  const replaceInlineImgRefs = async (text: string): Promise<string> => {
    if (!text) return '';
    let nextText = text;
    if (docxImages.size > 0 && /DOCX_IMG_\d+/i.test(text)) {
      const matches = Array.from(text.matchAll(/\bDOCX_IMG_(\d+)\b/gi));
      for (const m of matches) {
        const refId = `DOCX_IMG_${m[1]}`;
        const resolvedUrl = await getUrlForRef(refId);
        if (resolvedUrl) {
          nextText = nextText.replace(
            new RegExp(`(src\\s*=\\s*["'])${refId}(["'])`, 'gi'),
            `$1${resolvedUrl}$2`
          );
        }
      }
    }
    return normalizeQuestionContent(nextText, {
      stripAllImages: false,
      preserveDocxPlaceholders: false,
    });
  };

  const attachQuestionList = async <
    T extends {
      prompt: string;
      explanation?: string;
      solution?: string;
      source_image_ref?: string;
      figure_url?: string;
      options?: Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string }>;
      statements?: Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string; is_true: boolean }>;
    }
  >(
    list: T[]
  ): Promise<T[]> =>
    Promise.all(
      list.map(async (q) => {
        const inlineDocxRef =
          !q.figure_url && !q.source_image_ref
            ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
            : undefined;
        const resolvedUrl =
          q.figure_url || (await getUrlForRef(q.source_image_ref || inlineDocxRef));
        // Xóa sạch toàn bộ thẻ <img ...> và chuyển <br> -> \n trong văn bản câu hỏi
        const nextPrompt = normalizeQuestionContent(q.prompt, {
          stripAllImages: true,
        });
        const nextOptions = q.options
          ? await Promise.all(
              q.options.map(async (o) => ({
                ...o,
                text: await replaceInlineImgRefs(o.text),
              }))
            )
          : undefined;
        const nextStatements = q.statements
          ? await Promise.all(
              q.statements.map(async (st) => ({
                ...st,
                text: await replaceInlineImgRefs(st.text),
              }))
            )
          : undefined;

        return {
          ...q,
          prompt: nextPrompt,
          ...(typeof q.explanation === 'string'
            ? {
                explanation: normalizeQuestionContent(q.explanation, {
                  stripAllImages: true,
                }),
              }
            : {}),
          ...(typeof q.solution === 'string'
            ? {
                solution: normalizeQuestionContent(q.solution, {
                  stripAllImages: true,
                }),
              }
            : {}),
          ...(nextOptions ? { options: nextOptions } : {}),
          ...(nextStatements ? { statements: nextStatements } : {}),
          ...(resolvedUrl ? { figure_url: resolvedUrl } : {}),
        };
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
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await getAdminSessionFromToken(token);
    if (!session) {
      return NextResponse.json(
        { error: 'Yêu cầu đăng nhập Giáo viên hợp lệ để sử dụng tính năng này.' },
        { status: 401 }
      );
    }
    if (session.teacherId !== ROOT_TEACHER_ID && isNeonConfigured()) {
      const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
      if (!dbTeacher || !dbTeacher.is_active) {
        return NextResponse.json(
          { error: 'Tài khoản giáo viên này đã bị khóa hoặc không còn tồn tại.' },
          { status: 401 }
        );
      }
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const pageFiles = formData
      .getAll('pages')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const customTitle = formData.get('title');
    const rawOriginalName =
      typeof formData.get('fileName') === 'string'
        ? String(formData.get('fileName')).trim()
        : '';
    const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
    const formApiKey =
      typeof formData.get('geminiApiKey') === 'string'
        ? String(formData.get('geminiApiKey')).trim()
        : '';
    const clientApiKey = headerApiKey || formApiKey;

    if (session.role === 'teacher' && !clientApiKey) {
      return NextResponse.json(
        {
          error:
            'Tài khoản đồng nghiệp cần dán khóa Gemini API Key cá nhân (Google AI Studio) vào ô Cấu hình phía trên để bóc tách đề bằng hạn mức riêng.',
        },
        { status: 400 }
      );
    }

    if (pageFiles.length === 0 && !(file instanceof File)) {
      return NextResponse.json(
        { error: 'Vui lòng tải lên tệp đề thi (.pdf, .jpg, .png hoặc .docx).' },
        { status: 400 }
      );
    }

    const fileName =
      (file instanceof File ? file.name : '') || rawOriginalName || 'de-thi';
    const ext = fileName.split('.').pop()?.toLowerCase() || '';

    const parts: Part[] = [];
    const titleHint =
      typeof customTitle === 'string' && customTitle.trim()
        ? customTitle.trim()
        : fileName.replace(/\.[^.]+$/, '');

    const docxImageMap = new Map<string, DocxExtractedImage>();

    if (pageFiles.length > 0) {
      parts.push({
        text: `Hãy đọc toàn bộ ${pageFiles.length} trang đề thi Toán "${fileName}" theo thứ tự Trang 1..Trang ${pageFiles.length}. Trước tiên hãy quét xem đề có Bảng đáp án cuối đề, chữ in đậm/gạch chân/tô đỏ/tô vàng hoặc lời giải sẵn không; nếu có phải giữ đúng 100% đáp án đề gốc. Với câu chưa có đáp án: bắt buộc giải nháp từng bước trong scratchpad_calculation trước khi chốt correct_answer/statements. Nếu câu hỏi chỉ có BẢNG SỐ LIỆU (thống kê tần số ghép nhóm, bảng giá trị, bảng phân bố xác suất...), BẮT BUỘC trích xuất đầy đủ toàn bộ bảng sang bảng Markdown chuẩn (| Cột 1 | Cột 2 | xuống dòng từng hàng rõ ràng) trong prompt và đặt figure_page = 0, figure_bbox = [] (tuyệt đối KHÔNG cắt ảnh bảng số liệu tránh hiển thị lặp 2 lần). CHỈ trả về figure_page và figure_bbox=[ymin, xmin, ymax, xmax] thang 0–1000 khoanh ôm sát khi câu hỏi có đồ thị hàm số, hình học, biểu đồ hoặc bảng biến thiên/xét dấu có mũi tên (không dính văn bản đề bài hay chữ Wrap Text bên cạnh). TUYỆT ĐỐI KHÔNG vẽ SVG hay ASCII art.`,
      });

      for (let i = 0; i < pageFiles.length; i += 1) {
        const pageFile = pageFiles[i];
        const pageBuf = Buffer.from(await pageFile.arrayBuffer());
        const mimeType = pageFile.type || 'image/jpeg';
        parts.push({
          text: `[Trang ${i + 1} — Hệ quy chiếu tọa độ riêng của trang ${i + 1}: 0..1000]`,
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
        return NextResponse.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
      }

      const candidateImages: Array<DocxExtractedImage & { isTinyFormulaIcon: boolean }> = [];
      let nonRasterSeq = 0;

      const wordAnswerMarkers = await extractWordAnswerMarkers(buffer);
      const htmlResult = await mammoth.convertToHtml(
        { buffer },
        {
          styleMap: ['u => u'],
          convertImage: mammoth.images.imgElement(async (image) => {
            const rawMime = (image.contentType || '').toLowerCase().trim();

            if (docxImageMap.size < 80 && SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)) {
              const refId = `DOCX_IMG_${docxImageMap.size + 1}`;
              const base64 = await image.readAsBase64String();
              const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
              const imgBuf = Buffer.from(base64, 'base64');
              const dims = getRasterDimensions(imgBuf, mimeType);
              const isTinyFormulaIcon = Boolean(
                dims && dims.height < 42 && dims.width < 130
              );

              const entry: DocxExtractedImage = {
                refId,
                base64,
                mimeType,
                ...(dims ? { width: dims.width, height: dims.height } : {}),
              };
              docxImageMap.set(refId, entry);
              candidateImages.push({ ...entry, isTinyFormulaIcon });

              return {
                src: refId,
                alt: refId,
                ...(dims ? { 'data-size': `${dims.width}x${dims.height}` } : {}),
              };
            }

            nonRasterSeq += 1;
            return {
              src: `nonraster-shape-${nonRasterSeq}`,
              alt: 'Hình WMF/EMF không thuộc raster PNG/JPEG',
            };
          }),
        }
      );

      const imagesForVision =
        candidateImages.length <= 35
          ? candidateImages
          : [
              ...candidateImages.filter((c) => !c.isTinyFormulaIcon),
              ...candidateImages.filter((c) => c.isTinyFormulaIcon),
            ].slice(0, 40);

      const htmlBody = (htmlResult.value || '').trim();
      const docContent = htmlBody || '(Trống)';
      const tableCount = (htmlBody.match(/<table\b/gi) || []).length;
      const markerSection =
        wordAnswerMarkers.length > 0
          ? `--- DẤU HIỆU ĐÁP ÁN ĐƯỢC ĐÁNH DẤU SẴN TRONG FILE WORD (GẠCH CHÂN / TÔ ĐỎ / TÔ VÀNG / IN ĐẬM) ---\n${wordAnswerMarkers.join('\n')}`
          : '';
      const tableNotice =
        tableCount > 0
          ? `Lưu ý 3 (Bảo toàn 100% ${tableCount} bảng số liệu HTML): Tài liệu Word đang chứa ${tableCount} thẻ <table> (có thể có colspan/rowspan). TUYỆT ĐỐI KHÔNG bỏ qua hay tóm tắt nội dung trong <table>! Phải trích xuất đầy đủ mọi hàng <tr>, mọi cột <td>/<th> và mọi số liệu/công thức toán ($...$) trong từng ô vào đúng vị trí câu hỏi dưới dạng HTML <table> (giữ colspan/rowspan nếu có) hoặc bảng Markdown chuẩn (| ... | ... |).`
          : '';
      const combinedDocText = [
        `Hãy phân tích đề thi Toán từ tài liệu Word (.docx) "${fileName}" dưới đây.`,
        `Lưu ý 1 (Ưu tiên đáp án đề gốc): Quét kỹ cuối đề xem có Bảng đáp án / Lời giải không, đồng thời kiểm tra dấu gạch chân <u>, in đậm <strong> và mục dấu hiệu màu/tô nền bên dưới. Nếu đề đã đánh dấu hoặc cho sẵn đáp án, PHẢI lấy đúng 100%.`,
        `Lưu ý 2 (Ảnh gốc): Trong HTML có các thẻ <img src="DOCX_IMG_k" /> nằm đúng vị trí từng câu hỏi. Nếu ảnh đó là công thức toán ngắn inline -> chuyển thành LaTeX $...$ và KHÔNG gán source_image_ref. Nếu ảnh đó là bảng biến thiên, đồ thị hàm số, hình học hoặc biểu đồ -> BẮT BUỘC điền source_image_ref="DOCX_IMG_k" cho câu đó (KHÔNG vẽ lại SVG hay ASCII).`,
        tableNotice,
        markerSection,
        `--- NỘI DUNG HTML TÀI LIỆU WORD (từ mammoth.convertToHtml, giữ nguyên bảng <table>, chỉ số & vị trí ảnh) ---\n${docContent}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.push({ text: combinedDocText });
      if (imagesForVision.length > 0) {
        parts.push({
          text: `Danh sách ${imagesForVision.length} hình ảnh gốc trích xuất từ file Word theo đúng mã nhận dạng DOCX_IMG_k:`,
        });
        for (const img of imagesForVision) {
          const sizeNote =
            img.width && img.height ? ` (${img.width}x${img.height}px)` : '';
          parts.push({ text: `[Hình đính kèm ${img.refId}${sizeNote}]` });
          parts.push({
            inlineData: {
              data: img.base64,
              mimeType: img.mimeType,
            },
          });
        }
      }
    } else if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
      }

      if (ext === 'pdf' || file.type === 'application/pdf') {
        parts.push({
          text: `Hãy đọc toàn bộ các trang của file PDF đề thi Toán "${fileName}", bóc tách chính xác từng câu hỏi theo 4 phần, tự giải đáp án và lập Rubric cho phần tự luận. Nếu câu hỏi chỉ có bảng số liệu thống kê/tần số/giá trị, trích xuất thành bảng Markdown chuẩn (mỗi hàng 1 dòng |...|) trong prompt và ĐẶT figure_page=0, figure_bbox=[] (không cắt ảnh bảng). TUYỆT ĐỐI không tự vẽ lại SVG hay ASCII art; chỉ trả về figure_page và figure_bbox=[ymin, xmin, ymax, xmax] (0–1000) khoanh vùng ôm sát khi câu hỏi có đồ thị, hình học, biểu đồ hoặc bảng biến thiên có mũi tên.`,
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
          text: `Hãy đọc nội dung đề thi Toán từ hình ảnh "${fileName}" (Trang 1), bóc tách chính xác các câu hỏi theo 4 phần, tự giải đáp án đúng và lập Rubric cho phần tự luận. Nếu câu hỏi chỉ có bảng số liệu thống kê/tần số/giá trị, trích xuất thành bảng Markdown chuẩn (mỗi hàng 1 dòng |...|) trong prompt và ĐẶT figure_page=0, figure_bbox=[] (không cắt ảnh bảng). TUYỆT ĐỐI không vẽ SVG/ASCII; chỉ trả về figure_page=1 và figure_bbox=[ymin, xmin, ymax, xmax] (0–1000) khoanh vùng ôm sát khi câu hỏi có đồ thị, hình học, biểu đồ hoặc bảng biến thiên có mũi tên.`,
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
