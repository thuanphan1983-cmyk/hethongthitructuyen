import mammoth from 'mammoth';
import JSZip from 'jszip';
import { put } from '@vercel/blob';
import type { Part } from '@google/genai';
import { normalizeQuestionContent } from '@/lib/questionContent';
import type { ParsedExamData } from '@/lib/types';

export interface DocxExtractedImage {
  refId: string;
  base64: string;
  mimeType: string;
  width?: number;
  height?: number;
}

const SUPPORTED_DOCX_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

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
 * bằng gạch chân, chữ màu, tô nền (highlight/shading) hoặc in đậm ở nhãn phương án.
 */
export async function extractWordAnswerMarkers(buffer: Buffer): Promise<string[]> {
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
        if (markers.length >= 250) break;
      }
    }

    return markers;
  } catch (err) {
    console.warn('Không đọc được đánh dấu màu/gạch chân từ word/document.xml:', err);
    return [];
  }
}

export async function extractDocxPartsFromBuffer(params: {
  buffer: Buffer;
  fileName: string;
  leadInstructions: string[];
  startImageIndex?: number;
}): Promise<{
  parts: Part[];
  docxImageMap: Map<string, DocxExtractedImage>;
  nextImageIndex: number;
}> {
  const docxImageMap = new Map<string, DocxExtractedImage>();
  const candidateImages: Array<DocxExtractedImage & { isTinyFormulaIcon: boolean }> = [];
  let nonRasterSeq = 0;
  let imageSeq = Math.max(1, Math.round(params.startImageIndex ?? 1));

  const wordAnswerMarkers = await extractWordAnswerMarkers(params.buffer);
  const htmlResult = await mammoth.convertToHtml(
    { buffer: params.buffer },
    {
      styleMap: ['u => u'],
      convertImage: mammoth.images.imgElement(async (image) => {
        const rawMime = (image.contentType || '').toLowerCase().trim();

        if (docxImageMap.size < 80 && SUPPORTED_DOCX_IMAGE_MIME.has(rawMime)) {
          const refId = `DOCX_IMG_${imageSeq}`;
          imageSeq += 1;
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
      ? `Lưu ý (Bảo toàn 100% ${tableCount} bảng số liệu HTML): Tài liệu Word đang chứa ${tableCount} thẻ <table> (có thể có colspan/rowspan). TUYỆT ĐỐI KHÔNG bỏ qua hay tóm tắt nội dung trong <table>! Phải trích xuất đầy đủ mọi hàng <tr>, mọi cột <td>/<th> và mọi số liệu/công thức toán ($...$) trong từng ô vào đúng vị trí câu hỏi dưới dạng HTML <table> (giữ colspan/rowspan nếu có) hoặc bảng Markdown chuẩn (| ... | ... |).`
      : '';

  const parts: Part[] = [];
  const combinedDocText = [
    ...params.leadInstructions,
    tableNotice,
    markerSection,
    `--- NỘI DUNG HTML TÀI LIỆU WORD "${params.fileName}" (từ mammoth.convertToHtml, giữ nguyên bảng <table>, chỉ số & vị trí ảnh) ---\n${docContent}`,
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

  return { parts, docxImageMap, nextImageIndex: imageSeq };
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
    const safeTitle =
      titleHint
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
    console.warn(`[docxParser] Vercel Blob upload failed for ${img.refId}, fallback data URL:`, err);
    return inlineDataUrl;
  }
}

export async function attachDocxEmbeddedFigures(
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
      figure_svg?: string;
      figure_handwritten?: boolean;
      figure_original_url?: string;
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
        const hasRedrawnSgk = Boolean(q.figure_handwritten && q.figure_svg);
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
          ...(resolvedUrl
            ? hasRedrawnSgk
              ? { figure_original_url: resolvedUrl }
              : { figure_url: resolvedUrl }
            : {}),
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
