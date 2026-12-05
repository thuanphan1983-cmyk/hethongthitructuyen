import type { ParsedExamData } from './types';
import {
  cleanEdgeArtifactsOnCanvas,
  refineFigureBboxOnCanvas,
  type FigureTextLineBarrier,
} from './figureCleanup';
import {
  hasQuestionTable,
  mentionsStandaloneVisualFigure,
} from './questionContent';
import {
  isAnswerSectionHeadingText,
  normalizeExamLabelKey,
} from './examGroups';

export interface RenderedExamPage {
  pageNumber: number; // 1-indexed
  hiResCanvas: HTMLCanvasElement | null;
  uploadFile?: File | null;
  extractedText?: string;
  hasTextLayer?: boolean;
  textLines?: FigureTextLineBarrier[];
  /** Tiêu đề từng đề (ĐỀ SỐ k / Mã đề) phát hiện từ lớp văn bản PDF; y là vị trí dọc thang 0..1000. */
  examHeadings?: Array<{
    label: string;
    title?: string;
    y: number;
    isAnswerSection?: boolean;
  }>;
  /** true nếu trang chủ yếu là Bảng đáp án / Hướng dẫn giải chi tiết (không phải trang đề thi mới). */
  isAnswerSectionPage?: boolean;
  sourceName?: string;
  loadHiResCanvas?: () => Promise<HTMLCanvasElement>;
}

const EXAM_SERIES_OR_PROSE_PREFIX_RE =
  /^(?:Câu|Bài\s+\d|Phần\s+[IVX0-9]|Mục\s|Trang\s|Page\s|Bộ\s*\d+\s*đề|Tổng\s*hợp\s*\d+\s*đề|Tuyển\s*tập\s*\d+\s*đề|Họ\s*và\s*tên)/i;

const EXAM_BANNER_MARKER_RE =
  /(?:^|[\s\-–—:|(\[])((?:ĐỀ(?:\s+(?:ÔN\s*TẬP|LUYỆN\s*TẬP|THI(?:\s*THỬ)?|MINH\s*HỌA|KIỂM\s*TRA(?:\s*(?:GIỮA|CUỐI)\s*(?:HỌC\s*)?K[ÌI]\s*(?:I{1,3}|1|2))?|THAM\s*KHẢO|CHÍNH\s*THỨC))?\s*(?:SỐ|SO|NO\.?)|MÃ\s*ĐỀ(?:\s*THI)?|PHIẾU(?:\s*BÀI\s*TẬP)?\s*(?:SỐ)?|BÀI\s*(?:THI|KIỂM\s*TRA)\s*(?:SỐ)?)\s*[:#\-]?\s*(\d{1,3}|[IVX]{1,4})\b)/i;

const SHORT_EXAM_HEADER_RE =
  /^(?:ĐỀ|MÃ\s*ĐỀ|PHIẾU)\s*[:#\-]?\s*(\d{1,3}|[IVX]{1,4})(?:\b|$)/i;

/**
 * Nhận diện dòng tiêu đề từng đề (ĐỀ SỐ 1, ĐỀ ÔN TẬP SỐ 2, MÃ ĐỀ 101...) từ các dòng văn bản PDF
 * và ghép kèm dòng tiêu đề phụ ngay bên dưới nếu có để giữ đúng tên đề gốc khi xuất Word.
 */
export function detectExamHeadingsFromTextLines(
  lines: FigureTextLineBarrier[] | undefined
): Array<{
  label: string;
  title?: string;
  y: number;
  isAnswerSection?: boolean;
}> {
  const ordered = [...(lines || [])].sort((a, b) => a.bbox[0] - b.bbox[0]);
  const out: Array<{
    label: string;
    title?: string;
    y: number;
    isAnswerSection?: boolean;
  }> = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const line = ordered[i];
    const text = (line.text || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 110 || EXAM_SERIES_OR_PROSE_PREFIX_RE.test(text)) {
      continue;
    }

    const explicitMatch = text.match(EXAM_BANNER_MARKER_RE);
    const shortMatch = !explicitMatch ? text.match(SHORT_EXAM_HEADER_RE) : null;
    if (!explicitMatch && !shortMatch) continue;

    // Loại bỏ dòng giải thích dài giữa đoạn văn ("... theo đề số 1 ta có ...")
    if (!shortMatch && !/^[A-ZÀ-Ỹ0-9\s\-–—:|()./]+$/.test(text) && text.length > 72) {
      const idxMarker = text.search(EXAM_BANNER_MARKER_RE);
      if (idxMarker > 45) continue;
    }

    const rawMarker = (explicitMatch?.[1] || text).replace(/\s+/g, ' ').trim();
    const normKey = normalizeExamLabelKey(rawMarker) || rawMarker;
    const isAnswerSection =
      isAnswerSectionHeadingText(text) ||
      /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN(?:\s+CHI\s*TIẾT)?|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)|LỜI\s*GIẢI(?:\s+CHI\s*TIẾT)?)/i.test(
        text
      );

    // Gộp thêm 1 dòng tiêu đề phụ ngay bên dưới (y cách <= 34/1000) nếu không phải Câu/Phần/Thông tin thí sinh
    let fullTitle = text.slice(0, 150);
    const nextLine = ordered[i + 1];
    if (!isAnswerSection && nextLine) {
      const nextText = (nextLine.text || '').replace(/\s+/g, ' ').trim();
      const yGap = nextLine.bbox[0] - line.bbox[2];
      if (
        nextText &&
        nextText.length >= 6 &&
        nextText.length <= 100 &&
        yGap >= -4 &&
        yGap <= 34 &&
        !EXAM_SERIES_OR_PROSE_PREFIX_RE.test(nextText) &&
        !EXAM_BANNER_MARKER_RE.test(nextText) &&
        !/^(?:PHẦN\s+[IVX]|TRẮC\s*NGHIỆM|Thời\s*gian\s*làm\s*bài|Họ\s*tên|Số\s*báo\s*danh)/i.test(
          nextText
        ) &&
        text.length < 48
      ) {
        fullTitle = `${text} — ${nextText}`.slice(0, 160);
      }
    }

    const prev = out[out.length - 1];
    if (
      prev &&
      normalizeExamLabelKey(prev.label) === normKey &&
      Math.abs(Math.round(line.bbox[0]) - prev.y) <= 45
    ) {
      continue;
    }

    out.push({
      label: rawMarker.slice(0, 60),
      title: isAnswerSection ? undefined : fullTitle,
      y: Math.round(line.bbox[0]),
      ...(isAnswerSection ? { isAnswerSection: true } : {}),
    });
  }
  return out.sort((a, b) => a.y - b.y);
}

/**
 * Phát hiện trang chủ yếu chứa Bảng đáp án / Hướng dẫn giải chi tiết (không phải trang đề bài mới),
 * giúp ghép ngược đáp án/lời giải vào đúng đề & tránh sinh thêm câu hỏi giả bị lặp.
 */
export function detectAnswerSectionPage(
  extractedText?: string,
  headings?: Array<{ isAnswerSection?: boolean; y: number }>
): boolean {
  const text = (extractedText || '').replace(/\s+/g, ' ').trim();
  if (!text) return false;

  const hasFullFourOptionBlock =
    /(?:^|\s)A\s*\.\s+\S[\s\S]{1,140}\sB\s*\.\s+\S[\s\S]{1,140}\sC\s*\.\s+\S/.test(text);
  if (hasFullFourOptionBlock) {
    return false;
  }

  const topAnswerHeading = Boolean(headings?.some((h) => h.isAnswerSection && h.y <= 320));
  const hasExplicitAnswerBanner =
    /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:VÀ|&)?\s*(?:LỜI|HƯỚNG\s*DẪN)\s*GIẢI|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)\s*(?:CHI\s*TIẾT|ĐỀ)|LỜI\s*GIẢI\s*CHI\s*TIẾT)/i.test(
      text.slice(0, 500)
    );
  const compactKeyHits = (
    text.match(/(?:\b\d{1,2}\s*[.:-]\s*[A-D]\b|\b\d{1,2}\s*[a-d]\s*[-–:]\s*[ĐS]\b|Chọn\s+[A-D]\b)/gi) || []
  ).length;
  const solutionStarters = (
    text.match(/(?:^|\s)(?:Câu\s+\d+\s*[.:]\s*(?:Chọn|Đáp\s*án|Ta\s+có|Lời\s+giải))/gi) || []
  ).length;

  return (
    topAnswerHeading ||
    (hasExplicitAnswerBanner && (compactKeyHits >= 3 || solutionStarters >= 2)) ||
    compactKeyHits >= 8
  );
}

/**
 * Giải phóng bộ nhớ Canvas & Blob tạm của một trang sau khi đã gửi AI và cắt hình xong,
 * giúp trình duyệt xử lý mượt file PDF 20, 30, 50+ trang mà không tràn RAM.
 */
export function releaseRenderedPageMemory(pageObj: RenderedExamPage | null | undefined): void {
  if (!pageObj) return;
  if (pageObj.hiResCanvas) {
    try {
      pageObj.hiResCanvas.width = 0;
      pageObj.hiResCanvas.height = 0;
    } catch {
      // Bỏ qua lỗi giải phóng canvas
    }
    pageObj.hiResCanvas = null;
  }
  pageObj.uploadFile = null;
}

/**
 * Chuẩn hóa và kẹp tọa độ khung bao [ymin, xmin, ymax, xmax] trong thang 0..1000,
 * mặc định chừa lề an toàn 10 đơn vị (~1%) để không cắt mất mũi tên, nhãn trục hoặc chữ ở viền BBT.
 */
export function normalizeFigureBbox(
  rawBbox?: number[] | null,
  safetyPad = 10
): [number, number, number, number] | null {
  if (!Array.isArray(rawBbox) || rawBbox.length !== 4) return null;
  const nums = rawBbox.map((v) => Number(v));
  if (nums.some((v) => !Number.isFinite(v))) return null;

  let [ymin, xmin, ymax, xmax] = nums;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];

  const rawHeight = ymax - ymin;
  const rawWidth = xmax - xmin;
  if (rawHeight < 12 || rawWidth < 12) return null;

  const clampedYmin = Math.max(0, Math.min(1000, ymin - safetyPad));
  const clampedXmin = Math.max(0, Math.min(1000, xmin - safetyPad));
  const clampedYmax = Math.max(0, Math.min(1000, ymax + safetyPad));
  const clampedXmax = Math.max(0, Math.min(1000, xmax + safetyPad));

  if (clampedYmax - clampedYmin < 12 || clampedXmax - clampedXmin < 12) {
    return null;
  }

  return [
    Math.round(clampedYmin),
    Math.round(clampedXmin),
    Math.round(clampedYmax),
    Math.round(clampedXmax),
  ];
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Không thể xuất ảnh từ Canvas.'));
        }
      },
      mimeType,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc Data URL từ ảnh cắt.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc FileReader.'));
    reader.readAsDataURL(blob);
  });
}

async function encodeCanvasForUpload(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
  maxWidth: number,
  quality: number
): Promise<File> {
  let targetCanvas = sourceCanvas;
  if (sourceCanvas.width > maxWidth) {
    const ratio = maxWidth / sourceCanvas.width;
    const resized = document.createElement('canvas');
    resized.width = Math.round(sourceCanvas.width * ratio);
    resized.height = Math.round(sourceCanvas.height * ratio);
    const ctx = resized.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, resized.width, resized.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceCanvas, 0, 0, resized.width, resized.height);
      targetCanvas = resized;
    }
  }
  const blob = await canvasToBlob(targetCanvas, 'image/jpeg', quality);
  return new File([blob], filename, { type: 'image/jpeg' });
}

export function classifyPdfTextLineBarrier(
  rawText: string,
  posHint?: { ymin: number; ymax: number }
): {
  isProseBoundary: boolean;
  isStrictQuestionOrOption: boolean;
} {
  const text = rawText.replace(/\s{2,}/g, ' ').trim();
  if (!text) return { isProseBoundary: false, isStrictQuestionOrOption: false };
  const noSpaceLen = text.replace(/\s+/g, '').length;
  const alphaWords = (text.match(/[A-Za-zÀ-ỹ]{2,}/g) || []).length;
  const isStrictQuestionOrOption =
    /^(?:Câu|Bài|Phần|Mục|Ví\s*dụ|Lời\s*giải|Hướng\s*dẫn|Đáp\s*án|Chứng\s*minh)\s*\d*\s*(?:[:.]|\(|$)/i.test(
      text
    ) ||
    /^[A-D]\s*\.\s*(?:\S|$)/.test(text) ||
    /^[a-d]\s*\)\s*(?:\S|$)/.test(text) ||
    /(?:^|\s)[A-D]\s*\.\s+\S.*?\s+[B-D]\s*\.\s+\S/.test(text);

  const isTrailingStemPhrase =
    (alphaWords >= 3 && noSpaceLen >= 9) ||
    (alphaWords >= 2 && /[?:.!]$/.test(text));

  const isRunningHeaderFooter =
    Boolean(posHint && (posHint.ymin <= 48 || posHint.ymax >= 948)) &&
    (/(?:trang|page|bộ\s*\d+\s*đề|ôn\s*tập|kiểm\s*tra|học\s*k[ìi]|^\d{1,3}$)/i.test(text) ||
      alphaWords >= 2);

  const isProseBoundary =
    isStrictQuestionOrOption || isTrailingStemPhrase || isRunningHeaderFooter;
  return { isProseBoundary, isStrictQuestionOrOption };
}

async function extractOrderedPdfPageTextAndLines(
  page: {
    getTextContent: () => Promise<{ items: unknown[] }>;
  },
  baseViewport?: { width: number; height: number; transform?: number[] }
): Promise<{ text: string; textLines: FigureTextLineBarrier[] }> {
  try {
    const tc = await page.getTextContent();
    const lines: string[] = [];
    const textLines: FigureTextLineBarrier[] = [];

    const pageW = Math.max(1, Number(baseViewport?.width) || 595);
    const pageH = Math.max(1, Number(baseViewport?.height) || 842);
    const vt =
      Array.isArray(baseViewport?.transform) && baseViewport.transform.length >= 6
        ? baseViewport.transform.map(Number)
        : [1, 0, 0, -1, 0, pageH];

    interface SpanToken {
      str: string;
      ymin: number;
      xmin: number;
      ymax: number;
      xmax: number;
      baseY: number;
    }

    let currentRowSpans: SpanToken[] = [];
    let lastBaseY: number | null = null;

    const flushRowSpans = () => {
      if (currentRowSpans.length === 0) return;
      const lineStr = currentRowSpans
        .map((s) => s.str)
        .join(' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (lineStr) lines.push(lineStr);

      // Tách cụm ngang khi có khoảng trắng rộng (VD văn bản Wrap Text hoặc đề 2 cột bên cạnh hình)
      const segments: SpanToken[][] = [];
      for (const span of currentRowSpans) {
        const curSeg = segments[segments.length - 1];
        if (!curSeg) {
          segments.push([span]);
          continue;
        }
        const prevSpan = curSeg[curSeg.length - 1];
        if (span.xmin - prevSpan.xmax > 55) {
          segments.push([span]);
        } else {
          curSeg.push(span);
        }
      }

      for (const seg of segments) {
        const segText = seg
          .map((s) => s.str)
          .join(' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        if (!segText) continue;
        const ymin = Math.max(0, Math.min(1000, Math.round(Math.min(...seg.map((s) => s.ymin)))));
        const xmin = Math.max(0, Math.min(1000, Math.round(Math.min(...seg.map((s) => s.xmin)))));
        const ymax = Math.max(0, Math.min(1000, Math.round(Math.max(...seg.map((s) => s.ymax)))));
        const xmax = Math.max(0, Math.min(1000, Math.round(Math.max(...seg.map((s) => s.xmax)))));
        const flags = classifyPdfTextLineBarrier(segText, { ymin, ymax });
        if (xmax > xmin && ymax > ymin) {
          textLines.push({
            text: segText,
            bbox: [ymin, xmin, ymax, xmax],
            ...flags,
          });
        }
      }
      currentRowSpans = [];
    };

    for (const rawItem of tc.items || []) {
      const item = rawItem as {
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      };
      if (typeof item?.str !== 'string') continue;
      const cleanStr = item.str.trim();
      const tr =
        Array.isArray(item.transform) && item.transform.length >= 6
          ? item.transform.map(Number)
          : null;

      const xStart = tr ? vt[0] * tr[4] + vt[2] * tr[5] + vt[4] : 0;
      const yBaseline = tr ? vt[1] * tr[4] + vt[3] * tr[5] + vt[5] : 0;
      const hVec = tr
        ? Math.hypot(vt[0] * tr[2] + vt[2] * tr[3], vt[1] * tr[2] + vt[3] * tr[3])
        : 0;
      const fontH = Math.max(Number(item.height) || 0, hVec || 0, 8);
      const spanW = Math.max(
        Number(item.width) || 0,
        cleanStr.length > 0 ? cleanStr.length * fontH * 0.45 : 2
      );

      if (
        lastBaseY !== null &&
        tr &&
        Math.abs(yBaseline - lastBaseY) > Math.max(4.5, fontH * 0.55) &&
        currentRowSpans.length > 0
      ) {
        flushRowSpans();
      }

      if (cleanStr) {
        currentRowSpans.push({
          str: cleanStr,
          ymin: ((yBaseline - fontH * 0.88) / pageH) * 1000,
          xmin: (xStart / pageW) * 1000,
          ymax: ((yBaseline + fontH * 0.24) / pageH) * 1000,
          xmax: ((xStart + spanW) / pageW) * 1000,
          baseY: yBaseline,
        });
      }

      if (item.hasEOL && currentRowSpans.length > 0) {
        flushRowSpans();
      }
      if (tr) {
        lastBaseY = yBaseline;
      }
    }

    flushRowSpans();

    // Pha mở rộng bao dọc cho tử/mẫu số hoặc số mũ nằm sát các dòng văn bản đề bài/đáp án
    for (const prose of textLines) {
      if (!prose.isProseBoundary && !prose.isStrictQuestionOrOption) continue;
      for (const frag of textLines) {
        if (frag === prose || frag.isProseBoundary || frag.isStrictQuestionOrOption) continue;
        if (frag.text.replace(/\s+/g, '').length > 10) continue;
        const horizOverlap =
          frag.bbox[3] >= prose.bbox[1] - 12 && frag.bbox[1] <= prose.bbox[3] + 12;
        const nearBaselineY =
          frag.bbox[2] >= prose.bbox[0] - 11 && frag.bbox[0] <= prose.bbox[2] + 11;
        if (horizOverlap && nearBaselineY) {
          prose.bbox = [
            Math.min(prose.bbox[0], frag.bbox[0]),
            prose.bbox[1],
            Math.max(prose.bbox[2], frag.bbox[2]),
            prose.bbox[3],
          ];
        }
      }
    }

    return {
      text: lines.filter(Boolean).join('\n').trim(),
      textLines,
    };
  } catch {
    return { text: '', textLines: [] };
  }
}

export function extractTrailingAnswerKeyHintFromTexts(
  pageTexts: Array<{ pageNumber: number; extractedText?: string }>
): string {
  const texts = pageTexts
    .map((p) => (p.extractedText ? `[Trang ${p.pageNumber}]\n${p.extractedText}` : ''))
    .filter(Boolean);
  if (texts.length === 0) return '';

  const combined = texts.join('\n\n');
  const keyMatch = combined.match(
    /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:VÀ|&)?\s*HƯỚNG\s*DẪN|HƯỚNG\s*DẪN\s*CHẤM)[\s\S]*/i
  );
  if (keyMatch && keyMatch[0].trim().length >= 20) {
    return keyMatch[0].trim().slice(0, 5200);
  }

  const lastText = pageTexts[pageTexts.length - 1]?.extractedText?.trim() || '';
  if (lastText && /(?:\b[1-9]\d?\s*[.:-]?\s*[A-D]\b|đúng|sai|đáp\s*số)/i.test(lastText)) {
    return lastText.slice(-3000);
  }
  return '';
}

export function extractTrailingAnswerKeyHint(pages: RenderedExamPage[]): string {
  return extractTrailingAnswerKeyHintFromTexts(pages);
}

export interface PdfStreamingDocumentHandle {
  fileName: string;
  numPages: number;
  trailingAnswerKeyHint: string;
  renderPageRange: (
    startLocalPage: number,
    endLocalPage: number,
    globalStartOffset?: number,
    onProgress?: (msg: string) => void
  ) => Promise<RenderedExamPage[]>;
  renderSingleCanvas: (localPageNumber: number) => Promise<HTMLCanvasElement>;
  destroy: () => Promise<void>;
}

interface PdfPageLike {
  getTextContent: () => Promise<{ items: unknown[] }>;
  getViewport: (opts: { scale: number }) => {
    width: number;
    height: number;
    transform?: number[];
  };
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => {
    promise: Promise<void>;
  };
  cleanup?: (resetStats?: boolean) => void;
}

async function renderSinglePdfPageToCanvasAndData(params: {
  pdf: { getPage: (n: number) => Promise<PdfPageLike> };
  localPageNumber: number;
  globalPageNumber: number;
  sourceName: string;
  withUploadFile: boolean;
  cachedText?: { text: string; textLines: FigureTextLineBarrier[] };
  lazyCanvasFactory?: () => Promise<HTMLCanvasElement>;
}): Promise<RenderedExamPage> {
  const page = await params.pdf.getPage(params.localPageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1.0 });
    const textInfo =
      params.cachedText ?? (await extractOrderedPdfPageTextAndLines(page, baseViewport));
    const hasTextLayer = textInfo.text.replace(/\s+/g, '').length >= 40;

    // Render chuẩn ~250–300 DPI (A4 595x842pt -> ~2480x3508px) để cắt hình gốc sắc nét tuyệt đối
    const maxDimSafe = 3510;
    const minScaleFor200Dpi = 200 / 72;
    const rawScale = Math.max(minScaleFor200Dpi, Math.min(4.17, 2480 / Math.max(1, baseViewport.width)));
    const hiResScale = Math.min(
      rawScale,
      maxDimSafe / Math.max(1, baseViewport.width),
      maxDimSafe / Math.max(1, baseViewport.height)
    );
    const hiResViewport = page.getViewport({ scale: Math.max(1.2, hiResScale) });

    const hiResCanvas = document.createElement('canvas');
    hiResCanvas.width = Math.max(1, Math.round(hiResViewport.width));
    hiResCanvas.height = Math.max(1, Math.round(hiResViewport.height));

    const ctx = hiResCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, hiResCanvas.width, hiResCanvas.height);

    await page.render({ canvasContext: ctx, viewport: hiResViewport }).promise;

    const uploadFile = params.withUploadFile
      ? await encodeCanvasForUpload(
          hiResCanvas,
          `page-${params.globalPageNumber}.jpg`,
          1560,
          0.86
        )
      : null;

    const detectedHeadings = detectExamHeadingsFromTextLines(textInfo.textLines);
    const isAnswerSectionPage = detectAnswerSectionPage(textInfo.text, detectedHeadings);

    return {
      pageNumber: params.globalPageNumber,
      hiResCanvas,
      uploadFile,
      extractedText: textInfo.text,
      hasTextLayer,
      textLines: textInfo.textLines,
      examHeadings: detectedHeadings,
      ...(isAnswerSectionPage ? { isAnswerSectionPage: true } : {}),
      sourceName: params.sourceName,
      ...(params.lazyCanvasFactory ? { loadHiResCanvas: params.lazyCanvasFactory } : {}),
    };
  } finally {
    try {
      page.cleanup?.(true);
    } catch {
      // Bỏ qua lỗi cleanup pdfjs
    }
  }
}

/**
 * Mở tệp PDF một lần ở chế độ truyền phát (streaming theo từng 1–2 trang):
 * - KHÔNG giới hạn 16 trang (xử lý toàn bộ 20, 30, 50+ trang).
 * - Đọc nhẹ lớp văn bản + Bảng đáp án cuối đề mà không cấp phát hàng chục Canvas tốn RAM.
 * - Cho phép render từng trang/nhóm nhỏ và giải phóng Canvas ngay sau khi cắt hình.
 */
export async function openPdfDocumentForStreaming(
  pdfFile: File,
  onProgress?: (msg: string) => void
): Promise<PdfStreamingDocumentHandle> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = (await loadingTask.promise) as unknown as {
    numPages: number;
    getPage: (n: number) => Promise<PdfPageLike>;
    destroy?: () => Promise<void>;
  };

  const numPages = Math.max(0, Number(pdf.numPages) || 0);
  const textCache = new Map<number, { text: string; textLines: FigureTextLineBarrier[] }>();
  const trailingTextScanEntries: Array<{ pageNumber: number; extractedText: string }> = [];

  // Đọc nhẹ text layer ở tối đa 24 trang nửa sau (không render Canvas) để lập chỉ mục Bảng đáp án nhiều đề
  const scanStartPage =
    numPages > 12 ? Math.max(1, Math.min(numPages - 11, Math.max(numPages - 24, Math.floor(numPages * 0.5)))) : 1;
  if (numPages > 0) {
    onProgress?.(
      `Đang đọc cấu trúc ${numPages} trang PDF (${pdfFile.name})...`
    );
    for (let p = scanStartPage; p <= numPages; p += 1) {
      const page = await pdf.getPage(p);
      try {
        const baseViewport = page.getViewport({ scale: 1.0 });
        const textInfo = await extractOrderedPdfPageTextAndLines(page, baseViewport);
        textCache.set(p, textInfo);
        if (textInfo.text) {
          trailingTextScanEntries.push({ pageNumber: p, extractedText: textInfo.text });
        }
      } finally {
        try {
          page.cleanup?.(true);
        } catch {
          // ignore
        }
      }
    }
  }

  let destroyed = false;
  const ensureFreshPdf = async () => {
    if (!destroyed) return pdf;
    const freshBuf = await pdfFile.arrayBuffer();
    const freshTask = pdfjs.getDocument({ data: freshBuf });
    return (await freshTask.promise) as unknown as {
      numPages: number;
      getPage: (n: number) => Promise<PdfPageLike>;
      destroy?: () => Promise<void>;
    };
  };

  const renderSingleCanvas = async (localPageNumber: number): Promise<HTMLCanvasElement> => {
    const activePdf = await ensureFreshPdf();
    const rendered = await renderSinglePdfPageToCanvasAndData({
      pdf: activePdf,
      localPageNumber,
      globalPageNumber: localPageNumber,
      sourceName: pdfFile.name,
      withUploadFile: false,
      cachedText: textCache.get(localPageNumber),
    });
    if (destroyed) {
      await activePdf.destroy?.().catch(() => {});
    }
    if (!rendered.hiResCanvas) {
      throw new Error(`Không thể render lại trang ${localPageNumber}.`);
    }
    return rendered.hiResCanvas;
  };

  const renderPageRange = async (
    startLocalPage: number,
    endLocalPage: number,
    globalStartOffset = 0,
    rangeProgress?: (msg: string) => void
  ): Promise<RenderedExamPage[]> => {
    const safeStart = Math.max(1, startLocalPage);
    const safeEnd = Math.min(numPages, endLocalPage);
    const results: RenderedExamPage[] = [];

    for (let localP = safeStart; localP <= safeEnd; localP += 1) {
      const globalP = globalStartOffset + localP;
      rangeProgress?.(
        `Đang render trang ${localP}/${numPages} (${pdfFile.name})...`
      );
      const rendered = await renderSinglePdfPageToCanvasAndData({
        pdf,
        localPageNumber: localP,
        globalPageNumber: globalP,
        sourceName: pdfFile.name,
        withUploadFile: true,
        cachedText: textCache.get(localP),
        lazyCanvasFactory: () => renderSingleCanvas(localP),
      });
      textCache.delete(localP);
      results.push(rendered);
    }

    return results;
  };

  return {
    fileName: pdfFile.name,
    numPages,
    trailingAnswerKeyHint: extractTrailingAnswerKeyHintFromTexts(trailingTextScanEntries),
    renderPageRange,
    renderSingleCanvas,
    destroy: async () => {
      if (destroyed) return;
      destroyed = true;
      textCache.clear();
      try {
        await pdf.destroy?.();
      } catch {
        // ignore pdf.destroy error
      }
    },
  };
}

/**
 * Đọc lớp văn bản PDF và render toàn bộ (hoặc dải trang chỉ định) sang Canvas độ phân giải cao.
 * Đã gỡ bỏ giới hạn mặc định 16 trang để hỗ trợ tài liệu 20, 30, 50+ trang.
 */
export async function renderPdfToPages(
  pdfFile: File,
  onProgress?: (msg: string) => void,
  startPageNumber = 1,
  options?: { maxPages?: number }
): Promise<RenderedExamPage[]> {
  const handle = await openPdfDocumentForStreaming(pdfFile, onProgress);
  try {
    const pageCount =
      typeof options?.maxPages === 'number' && options.maxPages > 0
        ? Math.min(handle.numPages, options.maxPages)
        : handle.numPages;
    if (pageCount === 0) return [];
    const globalOffset = startPageNumber - 1;
    const pages: RenderedExamPage[] = [];
    for (let i = 1; i <= pageCount; i += 1) {
      onProgress?.(`Đang đọc & xử lý trang PDF ${i}/${pageCount} (${pdfFile.name})...`);
      const renderedSlice = await handle.renderPageRange(i, i, globalOffset);
      pages.push(...renderedSlice);
    }
    return pages;
  } finally {
    await handle.destroy();
  }
}

/**
 * Nén nhẹ danh sách ảnh trang trong từng lượt gửi (mặc định 1–2 trang/lượt)
 * sao cho dung lượng mỗi lượt nằm gọn dưới ngưỡng giới hạn (~3.7 MB) của Vercel
 * mà vẫn giữ độ nét tối ưu cho từng trang.
 */
export async function fitRenderedPagesIntoBudget(
  pages: RenderedExamPage[],
  maxTotalBytes = 3.7 * 1024 * 1024
): Promise<RenderedExamPage[]> {
  if (pages.length === 0) return pages;
  const totalSize = () => pages.reduce((sum, p) => sum + (p.uploadFile?.size || 0), 0);
  if (totalSize() <= maxTotalBytes) return pages;

  const tiers = [
    { maxWidth: 1500, quality: 0.84 },
    { maxWidth: 1320, quality: 0.78 },
    { maxWidth: 1120, quality: 0.68 },
    { maxWidth: 960, quality: 0.56 },
  ];

  for (const tier of tiers) {
    for (let i = 0; i < pages.length; i += 1) {
      const srcCanvas = pages[i].hiResCanvas;
      if (!srcCanvas) continue;
      pages[i].uploadFile = await encodeCanvasForUpload(
        srcCanvas,
        `page-${pages[i].pageNumber}.jpg`,
        tier.maxWidth,
        tier.quality
      );
    }
    if (totalSize() <= maxTotalBytes) {
      return pages;
    }
  }

  if (totalSize() > 4.25 * 1024 * 1024) {
    throw new Error(
      `Tổng dung lượng lượt tải lên sau nén (${(totalSize() / (1024 * 1024)).toFixed(1)} MB) vượt quá giới hạn 4.25 MB của Vercel.`
    );
  }
  return pages;
}

/**
 * Đọc ảnh đề thi gốc vào Canvas độ phân giải nguyên bản để cắt hình minh họa chuẩn xác.
 */
export async function renderImageFileToPage(
  imageFile: File,
  pageNumber = 1
): Promise<RenderedExamPage[]> {
  const objectUrl = URL.createObjectURL(imageFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh đề thi.'));
      el.src = objectUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const hiResCanvas = document.createElement('canvas');
    hiResCanvas.width = w;
    hiResCanvas.height = h;
    const ctx = hiResCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const uploadFile =
      imageFile.size <= 750 * 1024 && w <= 1350
        ? new File([imageFile], `page-${pageNumber}.jpg`, { type: imageFile.type || 'image/jpeg' })
        : await encodeCanvasForUpload(hiResCanvas, `page-${pageNumber}.jpg`, 1350, 0.8);

    return [{ pageNumber, hiResCanvas, uploadFile, sourceName: imageFile.name }];
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Cắt trực tiếp vùng ảnh [ymin, xmin, ymax, xmax] từ Canvas trang độ phân giải cao.
 * Tùy chọn `cleanEdges` tự động tẩy chữ thừa rời rạc ở dải lề ngoài cùng (trên/dưới/trái).
 */
export function renderCroppedFigureCanvas(
  hiResCanvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
  options?: {
    cleanEdges?: boolean;
    peerBboxes?: Array<[number, number, number, number]>;
    textBarriers?: FigureTextLineBarrier[];
    autoRefine?: boolean;
  }
): HTMLCanvasElement | null {
  const effectiveBbox = options?.autoRefine
    ? refineFigureBboxOnCanvas(
        hiResCanvas,
        bbox,
        options?.peerBboxes || [],
        options?.textBarriers || []
      )
    : bbox;
  const [ymin, xmin, ymax, xmax] = effectiveBbox;
  const sx = Math.max(0, Math.floor((xmin / 1000) * hiResCanvas.width));
  const sy = Math.max(0, Math.floor((ymin / 1000) * hiResCanvas.height));
  const ex = Math.min(hiResCanvas.width, Math.ceil((xmax / 1000) * hiResCanvas.width));
  const ey = Math.min(hiResCanvas.height, Math.ceil((ymax / 1000) * hiResCanvas.height));

  const sw = ex - sx;
  const sh = ey - sy;
  if (sw < 12 || sh < 12) return null;

  let cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;

  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(hiResCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  if (options?.cleanEdges) {
    cropCanvas = cleanEdgeArtifactsOnCanvas(cropCanvas);
  }
  return cropCanvas;
}

export async function cropFigureFromCanvas(
  hiResCanvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
  outputName = 'crop.png',
  options?: {
    cleanEdges?: boolean;
    peerBboxes?: Array<[number, number, number, number]>;
    textBarriers?: FigureTextLineBarrier[];
    autoRefine?: boolean;
  }
): Promise<File | null> {
  const cropCanvas = renderCroppedFigureCanvas(hiResCanvas, bbox, options);
  if (!cropCanvas) return null;

  let blob = await canvasToBlob(cropCanvas, 'image/png');
  let mime = 'image/png';
  if (blob.size > 2.4 * 1024 * 1024) {
    blob = await canvasToBlob(cropCanvas, 'image/jpeg', 0.94);
    mime = 'image/jpeg';
  }
  return new File([blob], outputName, { type: mime });
}

export async function uploadOrInlineCroppedFile(file: File): Promise<string> {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/upload-question-figure', {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      const data = (await res.json()) as { url?: string };
      if (data.url) return data.url;
    }
  } catch (err) {
    console.warn('Upload ảnh cắt thất bại, fallback Data URL:', err);
  }
  return blobToDataUrl(file);
}

function normalizeAnchorText(s: string | undefined): string {
  return (s || '')
    .replace(/\$\$?/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}()[\].,;:!?'"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function enrichTextBarriersForQuestion(
  textLines: FigureTextLineBarrier[] | undefined,
  qContext: {
    prompt?: string;
    firstOptionText?: string;
    nextPrompt?: string;
  }
): FigureTextLineBarrier[] {
  const base = textLines || [];
  if (base.length === 0) return base;

  const normStem = normalizeAnchorText(qContext.prompt);
  const normStemTail = normStem.slice(-80);
  const normFirstOpt = normalizeAnchorText(qContext.firstOptionText).slice(0, 70);
  const normNextHead = normalizeAnchorText(qContext.nextPrompt).slice(0, 80);

  return base.map((line) => {
    if (line.isProseBoundary && line.isStrictQuestionOrOption) return line;
    const normLine = normalizeAnchorText(line.text);
    const words = normLine.split(' ').filter((w) => w.length >= 2);
    if (normLine.length < 6 && words.length < 2) return line;

    const twoWordNeedle = words.length >= 2 ? words.slice(0, 2).join(' ') : normLine;
    const matchesStemTail =
      Boolean(normStemTail) &&
      (normStemTail.includes(normLine) ||
        (words.length >= 2 && normStemTail.includes(twoWordNeedle)));
    const matchesFirstOpt =
      Boolean(normFirstOpt) &&
      (normFirstOpt.includes(normLine) ||
        (words.length >= 2 && normFirstOpt.includes(twoWordNeedle)));
    const matchesNextHead =
      Boolean(normNextHead) &&
      (normNextHead.includes(normLine) ||
        (words.length >= 2 && normNextHead.includes(twoWordNeedle)));

    if (matchesStemTail || matchesFirstOpt || matchesNextHead) {
      return {
        ...line,
        isProseBoundary: true,
        ...(matchesFirstOpt || matchesNextHead ? { isStrictQuestionOrOption: true } : {}),
      };
    }
    return line;
  });
}

/**
 * Tự động cắt toàn bộ hình minh họa theo tọa độ Gemini trả về từ ảnh trang PDF/Ảnh gốc độ phân giải cao.
 */
export async function attachCroppedFiguresFromPages(
  exam: ParsedExamData,
  pages: RenderedExamPage[],
  onProgress?: (msg: string) => void
): Promise<ParsedExamData> {
  if (pages.length === 0) return exam;

  type CropTarget = {
    question_number?: number;
    prompt?: string;
    options?: Array<{ label?: string; text?: string }>;
    statements?: Array<{ label?: string; text?: string }>;
    figure_url?: string;
    figure_svg?: string;
    figure_handwritten?: boolean;
    figure_original_url?: string;
    figure_page?: number;
    figure_bbox?: number[];
  };

  const hasDuplicateTableOnly = (q: CropTarget) =>
    hasQuestionTable(q.prompt) && !mentionsStandaloneVisualFigure(q.prompt);

  const needsCrop = (q: CropTarget) =>
    !hasDuplicateTableOnly(q) &&
    Array.isArray(q.figure_bbox) &&
    q.figure_bbox.length === 4 &&
    (q.figure_handwritten ? !q.figure_original_url && !q.figure_url : !q.figure_url);

  const orderedAll: CropTarget[] = [
    ...exam.multiple_choice,
    ...exam.true_false,
    ...exam.short_answer,
    ...exam.essay,
  ];
  const nextPromptMap = new Map<CropTarget, string>();
  for (let i = 0; i < orderedAll.length; i += 1) {
    if (i + 1 < orderedAll.length) {
      nextPromptMap.set(orderedAll[i], orderedAll[i + 1]?.prompt || '');
    }
  }

  const targets: CropTarget[] = orderedAll.filter(needsCrop);

  if (targets.length === 0) return exam;

  onProgress?.(`Đang cắt ${targets.length} hình minh họa sắc nét từ trang đề gốc...`);

  // Hỗ trợ tìm trang theo cả global pageNumber (khi truyền lát cắt trang [17, 18]) lẫn chỉ số mảng (1..N)
  const resolvePageObj = (q: CropTarget): RenderedExamPage | null => {
    const rawPage = Number(q.figure_page) || 0;
    if (rawPage >= 1) {
      const byExactNum = pages.find((p) => p.pageNumber === rawPage);
      if (byExactNum) return byExactNum;
      if (rawPage <= pages.length) return pages[rawPage - 1];
    }
    return pages.length === 1 ? pages[0] : null;
  };

  const pageRawBoxes = new Map<number, Array<{ ref: CropTarget; box: [number, number, number, number] }>>();
  for (const t of targets) {
    const rawBox = normalizeFigureBbox(t.figure_bbox, 0);
    const pObj = resolvePageObj(t);
    if (rawBox && pObj) {
      const list = pageRawBoxes.get(pObj.pageNumber) || [];
      list.push({ ref: t, box: rawBox });
      pageRawBoxes.set(pObj.pageNumber, list);
    }
  }

  const canvasPromiseCache = new Map<number, Promise<HTMLCanvasElement | null>>();
  const getPageCanvas = (pageObj: RenderedExamPage): Promise<HTMLCanvasElement | null> => {
    if (pageObj.hiResCanvas) return Promise.resolve(pageObj.hiResCanvas);
    const cached = canvasPromiseCache.get(pageObj.pageNumber);
    if (cached) return cached;
    const p = pageObj.loadHiResCanvas
      ? pageObj.loadHiResCanvas().catch(() => null)
      : Promise.resolve(null);
    canvasPromiseCache.set(pageObj.pageNumber, p);
    return p;
  };

  const cropOne = async <T extends CropTarget>(q: T, prefix: string): Promise<T> => {
    if (!needsCrop(q)) return q;
    const rawNormalized = normalizeFigureBbox(q.figure_bbox, 0);
    if (!rawNormalized) return q;

    const pageObj = resolvePageObj(q);
    if (!pageObj) return q;

    const pageCanvas = await getPageCanvas(pageObj);
    if (!pageCanvas) return q;

    const peersOnPage = (pageRawBoxes.get(pageObj.pageNumber) || [])
      .filter((entry) => entry.ref !== (q as CropTarget))
      .map((entry) => entry.box);

    const firstOpt =
      q.options?.[0]?.text || q.statements?.[0]?.text || '';
    const enrichedBarriers = enrichTextBarriersForQuestion(pageObj.textLines, {
      prompt: q.prompt,
      firstOptionText: firstOpt,
      nextPrompt: nextPromptMap.get(q),
    });

    const refinedBbox = refineFigureBboxOnCanvas(
      pageCanvas,
      rawNormalized,
      peersOnPage,
      enrichedBarriers
    );

    const croppedFile = await cropFigureFromCanvas(
      pageCanvas,
      refinedBbox,
      `${prefix}-q${q.question_number || 1}.png`,
      { cleanEdges: true }
    );
    if (!croppedFile) return q;

    const url = await uploadOrInlineCroppedFile(croppedFile);
    // Nếu hình vẽ tay đã được dựng lại sang SVG chuẩn SGK: giữ ảnh gốc trong figure_original_url
    // để xem trước/đối chiếu trên web, KHÔNG gán figure_url nhằm đảm bảo file Word (.docx) chỉ dùng hình chuẩn SGK.
    const hasRedrawnSgk = Boolean(q.figure_handwritten && q.figure_svg);
    return {
      ...q,
      ...(hasRedrawnSgk
        ? { figure_original_url: url }
        : { figure_url: url, ...(q.figure_handwritten ? { figure_original_url: url } : {}) }),
      figure_bbox: refinedBbox,
      figure_page: pageObj.pageNumber,
    };
  };

  const [multiple_choice, true_false, short_answer, essay] = await Promise.all([
    Promise.all(exam.multiple_choice.map((q) => cropOne(q, 'mc'))),
    Promise.all(exam.true_false.map((q) => cropOne(q, 'tf'))),
    Promise.all(exam.short_answer.map((q) => cropOne(q, 'sa'))),
    Promise.all(exam.essay.map((q) => cropOne(q, 'es'))),
  ]);

  return {
    ...exam,
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}
