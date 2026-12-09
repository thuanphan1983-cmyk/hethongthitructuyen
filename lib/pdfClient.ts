import type { ParsedExamData } from './types';
import {
  cleanEdgeArtifactsOnCanvas,
  doesBoxContainStrictBarrier,
  hasBarrierBetweenNormBoxes,
  recoverGraphicInTerritoryOnCanvas,
  refineFigureBboxOnCanvas,
  refineOrRecoverFigureBboxOnCanvas,
  type EdgeCleanupOptions,
  type FigureCorridorContext,
  type FigureTextLineBarrier,
} from './figureCleanup';
import {
  hasNonVariationQuestionTable,
  hasQuestionTable,
  mentionsStandaloneVisualFigure,
} from './questionContent';
import {
  isAnswerSectionHeadingText,
  normalizeExamLabelKey,
} from './examGroups';
import type {
  PdfNormBox,
  PdfOperatorSummary,
  PdfTextQualityMeta,
} from './pdfDirectParser';
import { parsePdfPageRangeInput } from './pdfPageRange';

export interface RenderedExamPage {
  pageNumber: number; // 1-indexed trong phiên xử lý hiện tại
  sourcePageNumber?: number; // Số trang gốc trong file PDF (1-indexed) nếu đã lọc/tách trang
  hiResCanvas: HTMLCanvasElement | null;
  uploadFile?: File | null;
  extractedText?: string;
  hasTextLayer?: boolean;
  textLines?: FigureTextLineBarrier[];
  operatorMeta?: PdfOperatorSummary;
  textQualityMeta?: PdfTextQualityMeta;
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
  /^(?:Câu|Bài\s+\d|Phần\s+[IVX0-9]|Mục\s|Trang\s|Page\s|Bộ\s*\d+\s*đề|Tổng\s*hợp\s*\d+\s*đề|Tuyển\s*tập\s*\d+\s*đề|Họ\s*(?:và\s*)?tên)/i;

const EXAM_MA_DE_INLINE_RE =
  /(?:^|[\s\-–—:|(\[])(MÃ\s*ĐỀ(?:\s*THI)?\s*[:#\-]?\s*([0-9]{1,4}[A-Z]?|[A-Z]\d{1,4}|[IVX]{1,4}|[A-H]))(?=\s*(?:$|[\s\-–—:.,)\]/]))/i;

const EXAM_BANNER_MARKER_RE =
  /(?:^|[\s\-–—:|(\[])((?:ĐỀ(?:\s+(?:ÔN\s*TẬP|LUYỆN\s*TẬP|THI(?:\s*THỬ)?|MINH\s*HỌA|KIỂM\s*TRA(?:\s*(?:GIỮA|CUỐI)\s*(?:HỌC\s*)?K[ÌI]\s*(?:I{1,3}|1|2))?|THAM\s*KHẢO|CHÍNH\s*THỨC))?\s*(?:SỐ|SO|NO\.?)|MÃ\s*ĐỀ(?:\s*THI)?|PHIẾU(?:\s*BÀI\s*TẬP)?\s*(?:SỐ)?|BÀI\s*(?:THI|KIỂM\s*TRA)\s*(?:SỐ)?)\s*[:#\-]?\s*([0-9]{1,4}[A-Z]?|[A-Z]\d{1,4}|[IVX]{1,4}|[A-H]))(?=\s*(?:$|[\s\-–—:.,)\]/]))/i;

const SHORT_EXAM_HEADER_RE =
  /^(?:MÃ\s*ĐỀ(?:\s*THI)?\s*[:#\-]?\s*(?:[0-9]{1,4}[A-Z]?|[A-Z]\d{1,4}|[IVX]{1,4}|[A-H])|(?:ĐỀ|PHIẾU)\s*[:#\-]?\s*(?:\d{1,3}|[IVX]{1,4}))(?:\b|$)/i;

const RUNNING_PAGE_MARKER_RE = /(?:^|[\s\-–—|,./(\[])(?:Trang|Page)\s+(\d+)(?:\s*\/\s*\d+)?(?:\b|$)/i;
const STUDENT_FORM_META_RE =
  /^(?:Họ\s*(?:và\s*)?tên|Thí\s*sinh|SBD|Số\s*báo\s*danh|Lớp|Trường|Chữ\s*k[ýi]|Phòng\s*thi|Thời\s*gian\s*làm\s*bài)/i;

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
    if (!text) continue;

    // Bỏ qua chân trang chạy lặp (VD: "Mã đề 101 - Trang 2/4" ở đáy trang hoặc Trang 2+ trên đầu trang)
    const pageMarkerMatch = text.match(RUNNING_PAGE_MARKER_RE);
    if (pageMarkerMatch) {
      const pageNum = Number(pageMarkerMatch[1] || 0);
      if (line.bbox[0] >= 885 || pageNum >= 2) {
        continue;
      }
    }

    // Vẫn bắt được "MÃ ĐỀ 0101" ngay cả khi nằm cùng dòng "Họ và tên: ....... SBD: .... Mã đề: 0101"
    const maDeInlineMatch = text.match(EXAM_MA_DE_INLINE_RE);
    const startsWithStudentForm = STUDENT_FORM_META_RE.test(text);
    if (!maDeInlineMatch && (text.length > 110 || EXAM_SERIES_OR_PROSE_PREFIX_RE.test(text))) {
      continue;
    }

    const explicitMatch = maDeInlineMatch || text.match(EXAM_BANNER_MARKER_RE);
    const shortMatch = !explicitMatch && !startsWithStudentForm ? text.match(SHORT_EXAM_HEADER_RE) : null;
    if (!explicitMatch && !shortMatch) continue;

    if (explicitMatch && /^20[2-3]\d$/i.test((explicitMatch[2] || '').trim())) {
      continue;
    }

    // Loại bỏ dòng giải thích dài giữa đoạn văn ("... theo đề số 1 ta có ...")
    if (!shortMatch && !maDeInlineMatch && !/^[A-ZÀ-Ỹ0-9\s\-–—:|()./]+$/.test(text) && text.length > 72) {
      const idxMarker = text.search(EXAM_BANNER_MARKER_RE);
      if (idxMarker > 45) continue;
    }

    const cleanedMaDeMarker = maDeInlineMatch
      ? (maDeInlineMatch[1] || '').replace(/\s*[:#\-]+\s*/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    const rawMarker = (
      cleanedMaDeMarker ||
      explicitMatch?.[1] ||
      text.replace(/\s*[-–—|]\s*(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?/gi, '')
    )
      .replace(/\s+/g, ' ')
      .trim();
    const normKey = normalizeExamLabelKey(rawMarker) || rawMarker;
    const isAnswerSection =
      isAnswerSectionHeadingText(text) ||
      /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN(?:\s+CHI\s*TIẾT)?|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)|LỜI\s*GIẢI(?:\s+CHI\s*TIẾT)?)/i.test(
        text
      );

    // Dựng fullTitle chuẩn sạch: nếu marker nằm trên dòng "Họ và tên... Mã đề 101", lấy tên đề/kỳ thi sạch phía trên
    let fullTitle = '';
    if (startsWithStudentForm) {
      const aboveClean: string[] = [];
      for (let back = i - 1; back >= 0 && aboveClean.length < 2; back -= 1) {
        const prevLine = ordered[back];
        const prevT = (prevLine.text || '').replace(/\s+/g, ' ').trim();
        const gapFromLine = line.bbox[0] - prevLine.bbox[2];
        if (!prevT || gapFromLine > 65) break;
        if (
          prevT.length >= 6 &&
          prevT.length <= 105 &&
          !STUDENT_FORM_META_RE.test(prevT) &&
          !RUNNING_PAGE_MARKER_RE.test(prevT) &&
          !/^BỘ\s*\d+\s*ĐỀ/i.test(prevT)
        ) {
          aboveClean.unshift(prevT);
        }
      }
      fullTitle = aboveClean.length > 0 ? `${aboveClean.join(' — ')} — ${rawMarker}`.slice(0, 160) : rawMarker;
    } else {
      fullTitle = text.replace(/\s*[-–—|]\s*(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?/gi, '').trim().slice(0, 150);
    }

    const nextLine = ordered[i + 1];
    if (!isAnswerSection && !startsWithStudentForm && nextLine) {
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
        !STUDENT_FORM_META_RE.test(nextText) &&
        !RUNNING_PAGE_MARKER_RE.test(nextText) &&
        !/^(?:PHẦN\s+[IVX]|TRẮC\s*NGHIỆM)/i.test(nextText) &&
        fullTitle.length < 48
      ) {
        fullTitle = `${fullTitle} — ${nextText}`.slice(0, 160);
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

  const hasTrueFalsePromptBlock =
    /(?:^|\s)a\s*\)\s*(?!(?:Đúng|Sai|Đ|S)(?:\s*[,;.:]|\s+(?:vì|do|ta\s+có)|$))\S[\s\S]{3,180}(?:\s|^)b\s*\)\s*(?!(?:Đúng|Sai|Đ|S)(?:\s*[,;.:]|\s+(?:vì|do|ta\s+có)|$))\S[\s\S]{3,180}(?:\s|^)c\s*\)\s*\S/i.test(
      text
    );
  const hasExamSectionPartHeader =
    /(?:^|\s)(?:PHẦN\s+(?:I{1,3}|IV|[1-4])\s*[.:]\s*(?:Câu\s+trắc\s+nghiệm|Trắc\s+nghiệm|Tự\s+luận|Đúng\s*[-–/]?\s*Sai|Trả\s+lời\s+ngắn)|CÂU\s+TRẮC\s+NGHIỆM\s+(?:NHIỀU\s+PHƯƠNG\s+ÁN|ĐÚNG\s+SAI|TRẢ\s+LỜI\s+NGẮN))/i.test(
      text
    );

  const topAnswerHeading = Boolean(headings?.some((h) => h.isAnswerSection && h.y <= 320));
  const hasExplicitAnswerBanner =
    /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:VÀ|&)?\s*(?:LỜI|HƯỚNG\s*DẪN)\s*GIẢI|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)\s*(?:CHI\s*TIẾT|ĐỀ)|LỜI\s*GIẢI\s*CHI\s*TIẾT)/i.test(
      text.slice(0, 500)
    );
  const compactKeyHits = (
    text.match(
      /(?:\b\d{1,2}\s*[.:-]\s*[A-D](?=\s+\d|\s*[;,|)]|\s*$)|\b\d{1,2}\s*[a-d]\s*[-–:]\s*[ĐS]\b|Chọn\s+[A-D]\b)/gi
    ) || []
  ).length;
  const solutionStarters = (
    text.match(/(?:^|\s)(?:Câu\s+\d+\s*[.:]\s*(?:Chọn|Đáp\s*án|Ta\s+có|Lời\s+giải)|Lời\s+giải\s*[:.])/gi) ||
    []
  ).length;

  // Trang có mệnh đề Đúng/Sai hoặc tiêu đề Phần I/II/III/IV là trang đề thi trừ khi mang đậm cấu trúc lời giải/đáp án
  if (
    (hasTrueFalsePromptBlock || hasExamSectionPartHeader) &&
    compactKeyHits < 5 &&
    solutionStarters < 3
  ) {
    return false;
  }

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
  posHint?: { ymin: number; ymax: number; xmin?: number; xmax?: number }
): {
  isProseBoundary: boolean;
  isStrictQuestionOrOption: boolean;
} {
  const text = rawText.replace(/\s{2,}/g, ' ').trim();
  if (!text) return { isProseBoundary: false, isStrictQuestionOrOption: false };
  const noSpaceLen = text.replace(/\s+/g, '').length;
  const alphaWords = (text.match(/[A-Za-zÀ-ỹ]{2,}/g) || []).length;
  const widthNorm =
    posHint?.xmin != null && posHint?.xmax != null
      ? Math.max(0, posHint.xmax - posHint.xmin)
      : 260;

  const isResultBoxLabel =
    /^\[?\s*(?:KQ|K\s*\.\s*Q|Kết\s*quả|ĐS|Đ\s*\.\s*S|Đáp\s*số|Trả\s*lời|Điền\s*đáp\s*án)\s*[:.\]]/i.test(
      text
    ) ||
    /^KQ\s*(?:[:.]|$)/i.test(text) ||
    /(?:^|\s)KQ\s*:\s*(?:\S|$)/i.test(text);

  const isStrictQuestionOrOption =
    /^(?:Câu|Bài|Phần|Mục|Ví\s*dụ|Lời\s*giải|Hướng\s*dẫn|Đáp\s*án|Chứng\s*minh)\s*\d*\s*(?:[:.]|\(|$)/i.test(
      text
    ) ||
    isResultBoxLabel ||
    /^[A-D]\s*\.\s*(?:\S|$)/.test(text) ||
    /^[a-d]\s*\)\s*(?:\S|$)/.test(text) ||
    /(?:^|\s)[A-D]\s*\.\s+\S.*?\s+[B-D]\s*\.\s+\S/.test(text);

  // Bảo vệ nhãn chú giải / tiêu đề hẹp bên trong biểu đồ ("Nitrogen", "Hydrogen", "Các nguyên tố khác", "Số học sinh")
  // Chỉ xem là cụm văn bản đề bài nếu dòng nhiều chữ rõ rệt (>= 5 từ & >= 22 ký tự không cách),
  // kết câu văn bản rõ ràng (. ? ! :), hoặc dòng dài rộng bắt đầu bằng từ dẫn câu hỏi.
  const endsWithSentencePunct = /[?:.!]$/.test(text) && !/%$/.test(text);
  const startsWithQuestionLead =
    /^(?:cho|tìm|tính|hỏi|biết|hãy|xét|nếu|từ|với|trên|trong|học\s*sinh|theo|giả\s*sử|khi|vì|do|suy\s*ra|vậy|từ\s*đó)/i.test(
      text
    );
  const isTrailingStemPhrase =
    (alphaWords >= 5 && noSpaceLen >= 22) ||
    (alphaWords >= 3 && endsWithSentencePunct) ||
    (widthNorm >= 260 && alphaWords >= 4 && noSpaceLen >= 18 && startsWithQuestionLead);

  const isRunningHeaderFooter =
    Boolean(posHint && (posHint.ymin <= 48 || posHint.ymax >= 948)) &&
    (/(?:trang|page|bộ\s*\d+\s*đề|ôn\s*tập|kiểm\s*tra|học\s*k[ìi]|^\d{1,3}$)/i.test(text) ||
      alphaWords >= 2);

  const isProseBoundary =
    isStrictQuestionOrOption || isTrailingStemPhrase || isRunningHeaderFooter;
  return { isProseBoundary, isStrictQuestionOrOption };
}

const PDF_OPS_DEFAULT = {
  save: 10,
  restore: 11,
  transform: 12,
  moveTo: 13,
  lineTo: 14,
  curveTo: 15,
  curveTo2: 16,
  curveTo3: 17,
  closePath: 18,
  rectangle: 19,
  stroke: 20,
  closeStroke: 21,
  fill: 22,
  eoFill: 23,
  fillStroke: 24,
  eoFillStroke: 25,
  closeFillStroke: 26,
  closeEOFillStroke: 27,
  endPath: 28,
  clip: 29,
  eoClip: 30,
  shadingFill: 62,
  paintFormXObjectBegin: 74,
  paintFormXObjectEnd: 75,
  beginGroup: 76,
  endGroup: 77,
  paintImageMaskXObject: 83,
  paintImageMaskXObjectGroup: 84,
  paintImageXObject: 85,
  paintInlineImageXObject: 86,
  paintInlineImageXObjectGroup: 87,
  paintImageXObjectRepeat: 88,
  paintImageMaskXObjectRepeat: 89,
  constructPath: 91,
};

function emptyPdfOperatorSummary(): PdfOperatorSummary {
  return {
    inspected: false,
    isFullPageScanImage: false,
    hasInlineEquationImages: false,
    fractionBarCount: 0,
    imageBoxes: [],
    vectorBoxes: [],
    detectedFigureBoxes: [],
  };
}

function mulPdfCtm(m: number[], t: number[]): number[] {
  return [
    m[0] * t[0] + m[2] * t[1],
    m[1] * t[0] + m[3] * t[1],
    m[0] * t[2] + m[2] * t[3],
    m[1] * t[2] + m[3] * t[3],
    m[0] * t[4] + m[2] * t[5] + m[4],
    m[1] * t[4] + m[3] * t[5] + m[5],
  ];
}

function toNumberArrayLike(val: unknown): number[] | null {
  if (Array.isArray(val)) return val.map(Number);
  if (ArrayBuffer.isView(val) && !(val instanceof DataView)) {
    return Array.from(val as unknown as ArrayLike<number>, Number);
  }
  return null;
}

function intersectClipBoxes(a: PdfNormBox | null, b: PdfNormBox | null): PdfNormBox | null {
  if (!a) return b;
  if (!b) return a;
  const ymin = Math.max(a[0], b[0]);
  const xmin = Math.max(a[1], b[1]);
  const ymax = Math.min(a[2], b[2]);
  const xmax = Math.min(a[3], b[3]);
  if (xmax <= xmin || ymax <= ymin) return null;
  return [ymin, xmin, ymax, xmax];
}

export function mergePdfGraphicBoxes(
  boxes: PdfNormBox[],
  hGap = 36,
  vGap = 22,
  barriers: FigureTextLineBarrier[] = []
): PdfNormBox[] {
  const list = boxes.map((b) => [...b] as PdfNormBox);
  let merged = true;
  while (merged && list.length > 1) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        const closeInY = a[0] - vGap <= b[2] && a[2] + vGap >= b[0];
        const closeInX = a[1] - hGap <= b[3] && a[3] + hGap >= b[1];
        if (!closeInY || !closeInX) continue;
        const candW = Math.max(a[3], b[3]) - Math.min(a[1], b[1]);
        const candH = Math.max(a[2], b[2]) - Math.min(a[0], b[0]);
        if (candW >= 860 || candH >= 820) continue;
        if (
          doesBoxContainStrictBarrier(a, barriers) ||
          doesBoxContainStrictBarrier(b, barriers) ||
          hasBarrierBetweenNormBoxes(a, b, barriers)
        ) {
          continue;
        }
        list[i] = [
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[2], b[2]),
          Math.max(a[3], b[3]),
        ];
        list.splice(j, 1);
        merged = true;
        break;
      }
    }
  }
  return list;
}

function mergeNearbyPdfBoxes(boxes: PdfNormBox[], gap = 28): PdfNormBox[] {
  return mergePdfGraphicBoxes(boxes, gap, gap);
}

/**
 * Mở rộng chính xác khung hình PDF từ các nét vector/ảnh gốc để ôm trọn cả nhãn đỉnh (S, A, B, C, O),
 * số trên trục tọa độ (-1, 2), ±∞ và chú giải biểu đồ nằm sát quanh hình mà vẫn chặn cứng tại ranh giới văn bản đề bài.
 */
export function attachDiagramTextLabelsToPdfBoxes(
  opMeta: PdfOperatorSummary,
  textLines: FigureTextLineBarrier[]
): PdfOperatorSummary {
  if (!opMeta.inspected) return opMeta;
  const baseGraphicBoxes = mergePdfGraphicBoxes(
    [...opMeta.imageBoxes, ...opMeta.vectorBoxes],
    44,
    22,
    textLines
  );
  if (baseGraphicBoxes.length === 0 || textLines.length === 0) {
    return {
      ...opMeta,
      detectedFigureBoxes: baseGraphicBoxes,
    };
  }

  const splitX = detectTwoColumnSplitX(textLines);
  const proseBarriers = textLines.filter(
    (ln) => ln.isProseBoundary || ln.isStrictQuestionOrOption
  );

  const labelCandidates = textLines.filter((ln) => {
    if (ln.isProseBoundary || ln.isStrictQuestionOrOption) return false;
    const t = ln.text.replace(/\s+/g, ' ').trim();
    if (!t || t.length > 36) return false;
    if (/^(?:Câu|Bài|Question|Phần|Mục|Trang|Page|HẾT|KQ|ĐS|Kết\s*quả|Đáp\s*số|Trả\s*lời|---)/i.test(t)) return false;
    if (/\b(?:KQ|ĐS|Đáp\s*số|Kết\s*quả)\s*:/i.test(t)) return false;
    if (/^[A-D]\s*\./.test(t) || /^[a-d]\s*\)/.test(t)) return false;
    const words = t.match(/[A-Za-zÀ-ỹ]{2,}/g) || [];
    if (words.length >= 3 && /[?:.!]$/.test(t) && !/%$/.test(t)) return false;
    const bh = ln.bbox[2] - ln.bbox[0];
    const bw = ln.bbox[3] - ln.bbox[1];
    return bh > 0 && bh <= 52 && bw > 0 && bw <= 380;
  });

  const crossesProse = (candBox: PdfNormBox): boolean =>
    proseBarriers.some((pb) => {
      const xOv = Math.min(candBox[3], pb.bbox[3]) - Math.max(candBox[1], pb.bbox[1]);
      const yOv = Math.min(candBox[2], pb.bbox[2]) - Math.max(candBox[0], pb.bbox[0]);
      return xOv > 4 && yOv > 3;
    });

  const expandedBoxes = baseGraphicBoxes.map((origBox) => {
    let cur: PdfNormBox = [...origBox] as PdfNormBox;
    const origCrossesSplit =
      splitX !== null && origBox[1] < splitX - 30 && origBox[3] > splitX + 30;
    const colMinX = splitX !== null && !origCrossesSplit && (origBox[1] + origBox[3]) / 2 > splitX ? splitX - 6 : 0;
    const colMaxX = splitX !== null && !origCrossesSplit && (origBox[1] + origBox[3]) / 2 <= splitX ? splitX + 6 : 1000;

    for (let pass = 0; pass < 2; pass += 1) {
      for (const lbl of labelCandidates) {
        const [ly0, lx0, ly1, lx1] = lbl.bbox;
        if (lx0 < colMinX || lx1 > colMaxX) continue;
        const dx = lx1 < cur[1] ? cur[1] - lx1 : lx0 > cur[3] ? lx0 - cur[3] : 0;
        const dy = ly1 < cur[0] ? cur[0] - ly1 : ly0 > cur[2] ? ly0 - cur[2] : 0;
        const maxDx = lx0 >= cur[3] ? 38 : 34;
        const maxDy = ly0 >= cur[2] ? 36 : 26;
        if (dx > maxDx || dy > maxDy) continue;
        const candidate: PdfNormBox = [
          Math.max(0, Math.min(cur[0], ly0 - 2)),
          Math.max(0, Math.min(cur[1], lx0 - 2)),
          Math.min(1000, Math.max(cur[2], ly1 + 3)),
          Math.min(1000, Math.max(cur[3], lx1 + 3)),
        ];
        if (candidate[3] - candidate[1] >= 860 || candidate[2] - candidate[0] >= 740) continue;
        if (hasBarrierBetweenNormBoxes(cur, lbl.bbox, proseBarriers)) continue;
        if (crossesProse(candidate)) continue;
        cur = candidate;
      }
    }
    return cur;
  });

  const mergedFinal = mergePdfGraphicBoxes(expandedBoxes, 16, 14, proseBarriers);
  return {
    ...opMeta,
    detectedFigureBoxes: mergedFinal,
  };
}

export async function extractPdfPageOperators(
  page: PdfPageLike,
  baseViewport: { width: number; height: number; transform?: number[] },
  opsMap: Record<string, number> = PDF_OPS_DEFAULT
): Promise<PdfOperatorSummary> {
  if (typeof page.getOperatorList !== 'function') {
    return emptyPdfOperatorSummary();
  }
  try {
    const opList = await page.getOperatorList();
    if (!opList || !Array.isArray(opList.fnArray)) {
      return emptyPdfOperatorSummary();
    }

    const pageW = Math.max(1, Number(baseViewport?.width) || 595);
    const pageH = Math.max(1, Number(baseViewport?.height) || 842);
    const vt =
      Array.isArray(baseViewport?.transform) && baseViewport.transform.length >= 6
        ? baseViewport.transform.map(Number)
        : [1, 0, 0, -1, 0, pageH];

    const toNormBoxRaw = (ctm: number[], x0: number, y0: number, x1: number, y1: number): PdfNormBox | null => {
      const corners = [
        [x0, y0],
        [x1, y0],
        [x0, y1],
        [x1, y1],
      ].map(([px, py]) => {
        const ux = ctm[0] * px + ctm[2] * py + ctm[4];
        const uy = ctm[1] * px + ctm[3] * py + ctm[5];
        const sx = vt[0] * ux + vt[2] * uy + vt[4];
        const sy = vt[1] * ux + vt[3] * uy + vt[5];
        return [(sx / pageW) * 1000, (sy / pageH) * 1000];
      });
      const rawY0 = Math.min(...corners.map((c) => c[1]));
      const rawX0 = Math.min(...corners.map((c) => c[0]));
      const rawY1 = Math.max(...corners.map((c) => c[1]));
      const rawX1 = Math.max(...corners.map((c) => c[0]));
      if (rawX1 <= 0 || rawY1 <= 0 || rawX0 >= 1000 || rawY0 >= 1000) return null;
      const ymin = Math.round(Math.max(0, Math.min(1000, rawY0)));
      const xmin = Math.round(Math.max(0, Math.min(1000, rawX0)));
      const ymax = Math.round(Math.max(0, Math.min(1000, rawY1)));
      const xmax = Math.round(Math.max(0, Math.min(1000, rawX1)));
      if (xmax <= xmin || ymax <= ymin) return null;
      return [ymin, xmin, ymax, xmax];
    };

    const saveOp = opsMap.save ?? PDF_OPS_DEFAULT.save;
    const restoreOp = opsMap.restore ?? PDF_OPS_DEFAULT.restore;
    const transformOp = opsMap.transform ?? PDF_OPS_DEFAULT.transform;
    const constructOp = opsMap.constructPath ?? PDF_OPS_DEFAULT.constructPath;
    const moveToSub = opsMap.moveTo ?? PDF_OPS_DEFAULT.moveTo;
    const lineToSub = opsMap.lineTo ?? PDF_OPS_DEFAULT.lineTo;
    const curveToSub = opsMap.curveTo ?? PDF_OPS_DEFAULT.curveTo;
    const curveTo2Sub = opsMap.curveTo2 ?? PDF_OPS_DEFAULT.curveTo2;
    const curveTo3Sub = opsMap.curveTo3 ?? PDF_OPS_DEFAULT.curveTo3;
    const rectSub = opsMap.rectangle ?? PDF_OPS_DEFAULT.rectangle;

    const formBeginOp = opsMap.paintFormXObjectBegin ?? PDF_OPS_DEFAULT.paintFormXObjectBegin;
    const formEndOp = opsMap.paintFormXObjectEnd ?? PDF_OPS_DEFAULT.paintFormXObjectEnd;
    const groupBeginOp = opsMap.beginGroup ?? PDF_OPS_DEFAULT.beginGroup;
    const groupEndOp = opsMap.endGroup ?? PDF_OPS_DEFAULT.endGroup;

    const paintImgOp = opsMap.paintImageXObject ?? PDF_OPS_DEFAULT.paintImageXObject;
    const paintInlineImgOp = opsMap.paintInlineImageXObject ?? PDF_OPS_DEFAULT.paintInlineImageXObject;
    const paintMaskOp = opsMap.paintImageMaskXObject ?? PDF_OPS_DEFAULT.paintImageMaskXObject;
    const paintMaskGroupOp =
      opsMap.paintImageMaskXObjectGroup ?? PDF_OPS_DEFAULT.paintImageMaskXObjectGroup;
    const paintInlineImgGroupOp =
      opsMap.paintInlineImageXObjectGroup ?? PDF_OPS_DEFAULT.paintInlineImageXObjectGroup;
    const paintImgRepeatOp = opsMap.paintImageXObjectRepeat ?? PDF_OPS_DEFAULT.paintImageXObjectRepeat;
    const paintMaskRepeatOp = opsMap.paintImageMaskXObjectRepeat ?? PDF_OPS_DEFAULT.paintImageMaskXObjectRepeat;
    const shadingFillOp = opsMap.shadingFill ?? PDF_OPS_DEFAULT.shadingFill;
    const paintPathOps = new Set<number>([
      opsMap.stroke ?? PDF_OPS_DEFAULT.stroke,
      opsMap.closeStroke ?? PDF_OPS_DEFAULT.closeStroke,
      opsMap.fill ?? PDF_OPS_DEFAULT.fill,
      opsMap.eoFill ?? PDF_OPS_DEFAULT.eoFill,
      opsMap.fillStroke ?? PDF_OPS_DEFAULT.fillStroke,
      opsMap.eoFillStroke ?? PDF_OPS_DEFAULT.eoFillStroke,
      opsMap.closeFillStroke ?? PDF_OPS_DEFAULT.closeFillStroke,
      opsMap.closeEOFillStroke ?? PDF_OPS_DEFAULT.closeEOFillStroke,
    ]);
    const clipOp = opsMap.clip ?? PDF_OPS_DEFAULT.clip;
    const eoClipOp = opsMap.eoClip ?? PDF_OPS_DEFAULT.eoClip;
    const endPathOp = opsMap.endPath ?? PDF_OPS_DEFAULT.endPath;

    const stateStack: Array<{ ctm: number[]; clipBox: PdfNormBox | null }> = [];
    let ctm: number[] = [1, 0, 0, 1, 0, 0];
    let currentClipBox: PdfNormBox | null = null;
    let pendingPathBox: PdfNormBox | null = null;

    let isFullPageScanImage = false;
    let hasInlineEquationImages = false;
    let fractionBarCount = 0;
    const rawImageBoxes: PdfNormBox[] = [];
    const rawVectorPrimitives: PdfNormBox[] = [];

    const toClippedNormBox = (curCtm: number[], x0: number, y0: number, x1: number, y1: number): PdfNormBox | null => {
      const box = toNormBoxRaw(curCtm, x0, y0, x1, y1);
      return box ? intersectClipBoxes(box, currentClipBox) : null;
    };

    const recordImageBox = (box: PdfNormBox | null) => {
      if (!box) return;
      const bw = box[3] - box[1];
      const bh = box[2] - box[0];
      const area = bw * bh;
      if (area > 520_000 || (bw >= 720 && bh >= 680)) {
        isFullPageScanImage = true;
      } else if ((bh <= 28 && bw <= 165 && bh >= 5 && bw >= 6) || (bh <= 20 && bw <= 220 && bh >= 5)) {
        hasInlineEquationImages = true;
      } else if (bw >= 30 && bh >= 24) {
        rawImageBoxes.push(box);
      }
    };

    const fnArray = opList.fnArray;
    const argsArray = opList.argsArray || [];

    for (let i = 0; i < fnArray.length; i += 1) {
      const fn = fnArray[i];
      const args = argsArray[i];

      if (fn === saveOp) {
        stateStack.push({ ctm: [...ctm], clipBox: currentClipBox });
      } else if (fn === restoreOp || fn === formEndOp || fn === groupEndOp) {
        const prev = stateStack.pop();
        ctm = prev ? prev.ctm : [1, 0, 0, 1, 0, 0];
        currentClipBox = prev ? prev.clipBox : null;
      } else if (fn === formBeginOp) {
        stateStack.push({ ctm: [...ctm], clipBox: currentClipBox });
        const formMatrix = Array.isArray(args) ? toNumberArrayLike(args[0]) : null;
        if (formMatrix && formMatrix.length >= 6 && formMatrix.every(Number.isFinite)) {
          ctm = mulPdfCtm(ctm, formMatrix.slice(0, 6));
        }
        const formBbox = Array.isArray(args) ? toNumberArrayLike(args[1]) : null;
        if (formBbox && formBbox.length >= 4 && formBbox.every(Number.isFinite)) {
          const clipped = toNormBoxRaw(ctm, formBbox[0], formBbox[1], formBbox[2], formBbox[3]);
          if (clipped && clipped[3] - clipped[1] >= 10 && clipped[2] - clipped[0] >= 10) {
            currentClipBox = intersectClipBoxes(currentClipBox, clipped);
          }
        }
      } else if (fn === groupBeginOp) {
        stateStack.push({ ctm: [...ctm], clipBox: currentClipBox });
        const grp = Array.isArray(args) ? (args[0] as { matrix?: unknown } | undefined) : undefined;
        const grpMatrix = grp && grp.matrix ? toNumberArrayLike(grp.matrix) : null;
        if (grpMatrix && grpMatrix.length >= 6 && grpMatrix.every(Number.isFinite)) {
          ctm = mulPdfCtm(ctm, grpMatrix.slice(0, 6));
        }
      } else if (fn === transformOp && args) {
        const trArr = toNumberArrayLike(args);
        if (trArr && trArr.length >= 6 && trArr.every(Number.isFinite)) {
          ctm = mulPdfCtm(ctm, trArr.slice(0, 6));
        }
      } else if (
        fn === paintImgOp ||
        fn === paintInlineImgOp ||
        fn === paintMaskOp ||
        fn === paintMaskGroupOp ||
        fn === paintInlineImgGroupOp
      ) {
        recordImageBox(toClippedNormBox(ctm, 0, 0, 1, 1));
      } else if ((fn === paintImgRepeatOp || fn === paintMaskRepeatOp) && Array.isArray(args) && args.length >= 4) {
        const sx = Number(args[1]) || 1;
        const sy = Number(args[2]) || 1;
        const positions = toNumberArrayLike(args[3]);
        if (positions && positions.length >= 2) {
          for (let p = 0; p + 1 < positions.length; p += 2) {
            const repCtm = mulPdfCtm(ctm, [sx, 0, 0, sy, positions[p], positions[p + 1]]);
            recordImageBox(toClippedNormBox(repCtm, 0, 0, 1, 1));
          }
        }
      } else if (fn === constructOp && Array.isArray(args)) {
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;

        const minMax = toNumberArrayLike(args[2]);
        if (
          minMax &&
          minMax.length >= 4 &&
          minMax.slice(0, 4).every(Number.isFinite) &&
          minMax[2] >= minMax[0] &&
          minMax[3] >= minMax[1]
        ) {
          x0 = Math.min(x0, minMax[0]);
          y0 = Math.min(y0, minMax[1]);
          x1 = Math.max(x1, minMax[2]);
          y1 = Math.max(y1, minMax[3]);
        }

        const subOps = toNumberArrayLike(args[0]);
        const coords = toNumberArrayLike(args[1]);
        if (subOps && coords && coords.length >= 2) {
          let ci = 0;
          for (const sop of subOps) {
            if (sop === moveToSub || sop === lineToSub) {
              if (ci + 1 < coords.length) {
                const cx = coords[ci];
                const cy = coords[ci + 1];
                if (Number.isFinite(cx) && Number.isFinite(cy)) {
                  if (cx < x0) x0 = cx;
                  if (cy < y0) y0 = cy;
                  if (cx > x1) x1 = cx;
                  if (cy > y1) y1 = cy;
                }
              }
              ci += 2;
            } else if (sop === curveToSub) {
              for (let p = 0; p < 3 && ci + 1 < coords.length; p += 1) {
                const cx = coords[ci];
                const cy = coords[ci + 1];
                if (Number.isFinite(cx) && Number.isFinite(cy)) {
                  if (cx < x0) x0 = cx;
                  if (cy < y0) y0 = cy;
                  if (cx > x1) x1 = cx;
                  if (cy > y1) y1 = cy;
                }
                ci += 2;
              }
            } else if (sop === curveTo2Sub || sop === curveTo3Sub) {
              for (let p = 0; p < 2 && ci + 1 < coords.length; p += 1) {
                const cx = coords[ci];
                const cy = coords[ci + 1];
                if (Number.isFinite(cx) && Number.isFinite(cy)) {
                  if (cx < x0) x0 = cx;
                  if (cy < y0) y0 = cy;
                  if (cx > x1) x1 = cx;
                  if (cy > y1) y1 = cy;
                }
                ci += 2;
              }
            } else if (sop === rectSub) {
              if (ci + 3 < coords.length) {
                const rx = coords[ci];
                const ry = coords[ci + 1];
                const rw = coords[ci + 2];
                const rh = coords[ci + 3];
                if ([rx, ry, rw, rh].every(Number.isFinite)) {
                  x0 = Math.min(x0, rx, rx + rw);
                  y0 = Math.min(y0, ry, ry + rh);
                  x1 = Math.max(x1, rx, rx + rw);
                  y1 = Math.max(y1, ry, ry + rh);
                }
              }
              ci += 4;
            }
          }
        } else if (coords && coords.length >= 4 && !Number.isFinite(x0)) {
          for (let k = 0; k + 1 < coords.length; k += 2) {
            const cx = coords[k];
            const cy = coords[k + 1];
            if (Number.isFinite(cx) && Number.isFinite(cy)) {
              if (cx < x0) x0 = cx;
              if (cy < y0) y0 = cy;
              if (cx > x1) x1 = cx;
              if (cy > y1) y1 = cy;
            }
          }
        }

        pendingPathBox =
          Number.isFinite(x0) && Number.isFinite(y0) && (x1 > x0 || y1 > y0)
            ? toClippedNormBox(ctm, x0, y0, x1, y1)
            : null;
      } else if (paintPathOps.has(fn)) {
        if (pendingPathBox) {
          const bw = pendingPathBox[3] - pendingPathBox[1];
          const bh = pendingPathBox[2] - pendingPathBox[0];
          const midY = (pendingPathBox[0] + pendingPathBox[2]) / 2;
          // Gạch ngang phân số / căn ngắn nằm giữa trang
          if (bh <= 5 && bw >= 10 && bw <= 130 && midY > 90 && midY < 910) {
            fractionBarCount += 1;
          }
          // Loại trừ viền khung trang & đường kẻ ngang header/footer
          const isPageFrame = bw >= 820 && bh >= 820;
          const isHeaderFooterRule = bh <= 6 && bw >= 420;
          if (!isPageFrame && !isHeaderFooterRule && (bw >= 10 || bh >= 10)) {
            rawVectorPrimitives.push(pendingPathBox);
          }
        }
        pendingPathBox = null;
      } else if (fn === shadingFillOp) {
        if (currentClipBox) {
          const cw = currentClipBox[3] - currentClipBox[1];
          const ch = currentClipBox[2] - currentClipBox[0];
          const isPageFrame = cw >= 820 && ch >= 820;
          if (!isPageFrame && cw >= 12 && ch >= 12) {
            rawVectorPrimitives.push(currentClipBox);
          }
        }
        pendingPathBox = null;
      } else if (fn === clipOp || fn === eoClipOp) {
        if (pendingPathBox) {
          const cw = pendingPathBox[3] - pendingPathBox[1];
          const ch = pendingPathBox[2] - pendingPathBox[0];
          if (cw >= 8 && ch >= 8) {
            currentClipBox = intersectClipBoxes(currentClipBox, pendingPathBox);
          }
        }
        pendingPathBox = null;
      } else if (fn === endPathOp) {
        pendingPathBox = null;
      }
    }

    const imageBoxes = mergePdfGraphicBoxes(rawImageBoxes, 22, 16).filter((b) => {
      const w = b[3] - b[1];
      const h = b[2] - b[0];
      return w >= 44 && h >= 34 && w < 860 && h < 860;
    });

    const clusteredVectors = mergePdfGraphicBoxes(rawVectorPrimitives, 34, 24).filter((b) => {
      const w = b[3] - b[1];
      const h = b[2] - b[0];
      return w >= 54 && h >= 40 && w < 860 && h < 860;
    });

    const detectedFigureBoxes = mergePdfGraphicBoxes([...imageBoxes, ...clusteredVectors], 32, 18);

    return {
      inspected: true,
      isFullPageScanImage,
      hasInlineEquationImages,
      fractionBarCount,
      imageBoxes,
      vectorBoxes: clusteredVectors,
      detectedFigureBoxes,
    };
  } catch {
    return emptyPdfOperatorSummary();
  }
}

export function detectTwoColumnSplitX(
  textLines: FigureTextLineBarrier[] | undefined
): number | null {
  const lines = (textLines || []).filter((l) => {
    const t = (l.text || '').trim();
    return Boolean(t) && l.bbox[2] - l.bbox[0] <= 65;
  });
  if (lines.length < 8) return null;

  const bodyLines = lines.filter((l) => l.bbox[0] >= 75 && l.bbox[2] <= 945);
  const leftOnly = bodyLines.filter((l) => l.bbox[3] <= 492 && l.bbox[3] - l.bbox[1] >= 55);
  const rightOnly = bodyLines.filter((l) => l.bbox[1] >= 505 && l.bbox[3] - l.bbox[1] >= 55);
  if (leftOnly.length < 4 || rightOnly.length < 4) return null;

  // Bỏ qua các trang có dòng lựa chọn 4 cột (A. ... B. ... C. ... D. ...) hoặc bảng >= 3 cột
  const leftQs = leftOnly.filter((l) => /^(?:Câu|Bài|Question)\s+\d+\s*[:.]/i.test(l.text.trim()));
  const rightQs = rightOnly.filter((l) => /^(?:Câu|Bài|Question)\s+\d+\s*[:.]/i.test(l.text.trim()));
  const crossingBodyLines = bodyLines.filter((l) => l.bbox[1] < 445 && l.bbox[3] > 555);

  const hasPairedColumnQs = leftQs.length >= 1 && rightQs.length >= 1;
  const maxLeftX = Math.max(...leftOnly.map((l) => l.bbox[3]));
  const minRightX = Math.min(...rightOnly.map((l) => l.bbox[1]));
  if (minRightX - maxLeftX < 14) return null;

  if (
    hasPairedColumnQs ||
    (leftOnly.length >= 6 && rightOnly.length >= 6 && crossingBodyLines.length <= 2)
  ) {
    return Math.round(Math.max(455, Math.min(545, (maxLeftX + minRightX) / 2)));
  }
  return null;
}

export async function extractOrderedPdfPageTextAndLines(
  page: {
    getTextContent: () => Promise<{ items: unknown[] }>;
  },
  baseViewport?: { width: number; height: number; transform?: number[] },
  figureBoxes: PdfNormBox[] = []
): Promise<{
  text: string;
  textLines: FigureTextLineBarrier[];
  textQualityMeta: PdfTextQualityMeta;
}> {
  const emptyQuality: PdfTextQualityMeta = {
    nonSpaceChars: 0,
    puaGlyphCount: 0,
    verticalStackCount: 0,
    hasAlignedTableGrid: false,
    baseFontHeight: 12,
  };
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
      endsSpace: boolean;
      startsSpace: boolean;
      xStartPt: number;
      spanWPt: number;
      fontH: number;
      ymin: number;
      xmin: number;
      ymax: number;
      xmax: number;
      baseY: number;
    }

    const joinRowSpanTokens = (spans: SpanToken[]): string => {
      if (spans.length === 0) return '';
      let out = spans[0].str;
      for (let k = 1; k < spans.length; k += 1) {
        const prev = spans[k - 1];
        const cur = spans[k];
        const gapPt = cur.xStartPt - (prev.xStartPt + prev.spanWPt);
        const refH = Math.max(prev.fontH, cur.fontH, 8);
        const needSpace =
          prev.endsSpace || cur.startsSpace || gapPt > Math.max(1.5, refH * 0.16);
        out += needSpace ? ` ${cur.str}` : cur.str;
      }
      return out.replace(/\s{2,}/g, ' ').trim();
    };

    let currentRowSpans: SpanToken[] = [];
    let lastBaseY: number | null = null;
    let alignedMultiColumnRows = 0;

    const flushRowSpans = () => {
      if (currentRowSpans.length === 0) return;
      const lineStr = joinRowSpanTokens(currentRowSpans);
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

      if (
        segments.length >= 3 &&
        !/^(?:A|B|C|D)\s*\./.test(lineStr) &&
        !/^[a-d]\s*\)/.test(lineStr)
      ) {
        alignedMultiColumnRows += 1;
      }

      for (const seg of segments) {
        const segText = joinRowSpanTokens(seg);
        if (!segText) continue;
        const ymin = Math.max(0, Math.min(1000, Math.round(Math.min(...seg.map((s) => s.ymin)))));
        const xmin = Math.max(0, Math.min(1000, Math.round(Math.min(...seg.map((s) => s.xmin)))));
        const ymax = Math.max(0, Math.min(1000, Math.round(Math.max(...seg.map((s) => s.ymax)))));
        const xmax = Math.max(0, Math.min(1000, Math.round(Math.max(...seg.map((s) => s.xmax)))));
        const flags = classifyPdfTextLineBarrier(segText, { ymin, ymax, xmin, xmax });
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

    const rawParsedItems: Array<{
      cleanStr: string;
      endsSpace: boolean;
      startsSpace: boolean;
      xStart: number;
      yBaseline: number;
      fontH: number;
      spanW: number;
      hasEOL: boolean;
      hasTr: boolean;
    }> = [];

    let puaGlyphCount = 0;

    for (const rawItem of tc.items || []) {
      const item = rawItem as {
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      };
      if (typeof item?.str !== 'string') continue;
      const puaHits = item.str.match(/[\uFFFD\uE000-\uF8FF]/g);
      if (puaHits) {
        puaGlyphCount += puaHits.length;
      }
      const cleanStr = item.str.trim();
      const endsSpace = /\s$/.test(item.str);
      const startsSpace = /^\s/.test(item.str);
      const tr =
        Array.isArray(item.transform) && item.transform.length >= 6
          ? item.transform.map(Number)
          : null;

      const xStart = tr ? vt[0] * tr[4] + vt[2] * tr[5] + vt[4] : 0;
      const yBaseline = tr ? vt[1] * tr[4] + vt[3] * tr[5] + vt[5] : 0;
      const hVec = tr
        ? Math.hypot(vt[0] * tr[2] + vt[2] * tr[3], vt[1] * tr[2] + vt[3] * tr[3])
        : 0;
      const fontH = Math.max(Number(item.height) || 0, hVec || 0, 4);
      const spanW = Math.max(
        Number(item.width) || 0,
        cleanStr.length > 0 ? cleanStr.length * fontH * 0.45 : 2
      );
      rawParsedItems.push({
        cleanStr,
        endsSpace,
        startsSpace,
        xStart,
        yBaseline,
        fontH,
        spanW,
        hasEOL: Boolean(item.hasEOL),
        hasTr: Boolean(tr),
      });
    }

    const fontHeights = rawParsedItems.map((it) => it.fontH).filter((h) => h > 0).sort((a, b) => a - b);
    const baseFontHeight =
      fontHeights.length > 0 ? fontHeights[Math.floor(fontHeights.length * 0.5)] : 12;

    // Kiểm tra ký tự xếp tầng 2D (số mũ, chỉ số dưới, tử/mẫu số đứng dọc ngoài vùng hình)
    let verticalStackCount = 0;
    for (let i = 0; i < rawParsedItems.length; i += 1) {
      const a = rawParsedItems[i];
      if (!a.cleanStr || !a.hasTr) continue;
      const normY = (a.yBaseline / pageH) * 1000;
      const normX = (a.xStart / pageW) * 1000;
      const insideFig = figureBoxes.some(
        (b) => normY >= b[0] - 8 && normY <= b[2] + 8 && normX >= b[1] - 8 && normX <= b[3] + 8
      );
      if (insideFig) continue;

      if (a.fontH <= baseFontHeight * 0.78 && a.cleanStr.length <= 8 && !/^Trang/i.test(a.cleanStr)) {
        verticalStackCount += 1;
        continue;
      }

      for (let j = i + 1; j < Math.min(rawParsedItems.length, i + 8); j += 1) {
        const b = rawParsedItems[j];
        if (!b.cleanStr || !b.hasTr) continue;
        const dy = Math.abs(a.yBaseline - b.yBaseline);
        const horizOverlap =
          a.xStart <= b.xStart + b.spanW + 2 && b.xStart <= a.xStart + a.spanW + 2;
        if (
          horizOverlap &&
          dy >= 2.2 &&
          dy <= baseFontHeight * 0.96 &&
          (a.cleanStr.length <= 12 || b.cleanStr.length <= 12)
        ) {
          verticalStackCount += 1;
          break;
        }
      }
    }

    // Sắp xếp chuẩn trên-xuống, trái-phải nếu PDF xuất text box / công thức không theo thứ tự dòng
    const orderedItems = [...rawParsedItems].sort((a, b) => {
      const rowA = Math.round(a.yBaseline / 3);
      const rowB = Math.round(b.yBaseline / 3);
      if (Math.abs(a.yBaseline - b.yBaseline) > 3.5 && rowA !== rowB) {
        return a.yBaseline - b.yBaseline;
      }
      return a.xStart - b.xStart;
    });

    for (const parsedItem of orderedItems) {
      const { cleanStr, endsSpace, startsSpace, xStart, yBaseline, fontH, spanW, hasEOL, hasTr } =
        parsedItem;

      if (
        lastBaseY !== null &&
        hasTr &&
        Math.abs(yBaseline - lastBaseY) > Math.max(4.5, fontH * 0.55) &&
        currentRowSpans.length > 0
      ) {
        flushRowSpans();
      }

      if (cleanStr) {
        currentRowSpans.push({
          str: cleanStr,
          endsSpace,
          startsSpace,
          xStartPt: xStart,
          spanWPt: spanW,
          fontH,
          // Bao trọn dấu thanh Tiếng Việt tầng cao & chân chữ g/p/q/y
          ymin: ((yBaseline - fontH * 1.04) / pageH) * 1000,
          xmin: (xStart / pageW) * 1000,
          ymax: ((yBaseline + fontH * 0.30) / pageH) * 1000,
          xmax: ((xStart + spanW) / pageW) * 1000,
          baseY: yBaseline,
        });
      }

      if (hasEOL && currentRowSpans.length > 0) {
        flushRowSpans();
      }
      if (hasTr) {
        lastBaseY = yBaseline;
      }
    }

    flushRowSpans();

    // Pha mở rộng bao dọc cho tử/mẫu số nằm sát các dòng văn bản đề bài/đáp án
    // Bảo vệ các nhãn %, số tick biểu đồ nằm bên dưới dòng dẫn hoặc nằm trong vùng hình
    for (const prose of textLines) {
      if (!prose.isProseBoundary && !prose.isStrictQuestionOrOption) continue;
      for (const frag of textLines) {
        if (frag === prose || frag.isProseBoundary || frag.isStrictQuestionOrOption) continue;
        const fragTrim = frag.text.trim();
        if (fragTrim.replace(/\s+/g, '').length > 10) continue;
        if (/%$/.test(fragTrim) || (/^[+-]?\d+(?:[.,]\d+)?$/.test(fragTrim) && frag.bbox[0] > prose.bbox[2])) {
          continue;
        }
        const fCy = (frag.bbox[0] + frag.bbox[2]) / 2;
        const fCx = (frag.bbox[1] + frag.bbox[3]) / 2;
        if (figureBoxes.some((b) => fCy >= b[0] && fCy <= b[2] && fCx >= b[1] && fCx <= b[3])) {
          continue;
        }
        const horizOverlap =
          frag.bbox[3] >= prose.bbox[1] - 8 && frag.bbox[1] <= prose.bbox[3] + 8;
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

    // Nếu trang chia 2 cột rõ ràng, sắp xếp lại chuỗi văn bản (cột trái từ trên xuống -> cột phải từ trên xuống)
    const twoColSplitX = detectTwoColumnSplitX(textLines);
    let orderedJoinedText = lines.filter(Boolean).join('\n').trim();
    if (twoColSplitX !== null && textLines.length > 0) {
      const twoColStartY = Math.min(
        ...textLines
          .filter((l) => l.bbox[0] >= 75 && /^(?:Câu|Bài|Question)\s+\d+/i.test(l.text.trim()))
          .map((l) => l.bbox[0]),
        140
      );
      const banners = textLines
        .filter((l) => l.bbox[2] < twoColStartY || (l.bbox[1] < twoColSplitX - 40 && l.bbox[3] > twoColSplitX + 40))
        .sort((a, b) => a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1]);
      const colLeft = textLines
        .filter((l) => !banners.includes(l) && (l.bbox[1] + l.bbox[3]) / 2 <= twoColSplitX)
        .sort((a, b) => a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1]);
      const colRight = textLines
        .filter((l) => !banners.includes(l) && (l.bbox[1] + l.bbox[3]) / 2 > twoColSplitX)
        .sort((a, b) => a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1]);

      const linearLines = [...banners, ...colLeft, ...colRight]
        .map((l) => l.text.trim())
        .filter(Boolean);
      if (linearLines.length > 0) {
        orderedJoinedText = linearLines.join('\n').trim();
      }
    }

    return {
      text: orderedJoinedText,
      textLines,
      textQualityMeta: {
        nonSpaceChars: orderedJoinedText.replace(/\s+/g, '').length,
        puaGlyphCount,
        verticalStackCount,
        hasAlignedTableGrid: alignedMultiColumnRows >= 3,
        baseFontHeight,
      },
    };
  } catch {
    return { text: '', textLines: [], textQualityMeta: emptyQuality };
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
  selectedPages: number[];
  ignoredOutOfRangePages?: number[];
  trailingAnswerKeyHint: string;
  inspectSinglePage?: (
    localPageNumber: number,
    globalPageNumber: number
  ) => Promise<RenderedExamPage>;
  renderPageRange: (
    startLocalPage: number,
    endLocalPage: number,
    globalStartOffset?: number,
    onProgress?: (msg: string) => void,
    options?: { renderTier?: 'scan' | 'hires' }
  ) => Promise<RenderedExamPage[]>;
  renderSingleCanvas: (localPageNumber: number) => Promise<HTMLCanvasElement>;
  destroy: () => Promise<void>;
}

interface PdfPageLike {
  getTextContent: () => Promise<{ items: unknown[] }>;
  getOperatorList?: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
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

interface CachedPdfPageTextMeta {
  text: string;
  textLines: FigureTextLineBarrier[];
  textQualityMeta: PdfTextQualityMeta;
  operatorMeta: PdfOperatorSummary;
}

async function renderSinglePdfPageToCanvasAndData(params: {
  pdf: { getPage: (n: number) => Promise<PdfPageLike> };
  localPageNumber: number;
  globalPageNumber: number;
  sourceName: string;
  withUploadFile: boolean;
  cachedText?: CachedPdfPageTextMeta;
  opsMap?: Record<string, number>;
  lazyCanvasFactory?: () => Promise<HTMLCanvasElement>;
  renderTier?: 'scan' | 'hires';
}): Promise<RenderedExamPage> {
  const page = await params.pdf.getPage(params.localPageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1.0 });
    let textInfo: CachedPdfPageTextMeta;
    if (params.cachedText) {
      textInfo = params.cachedText;
    } else {
      const rawOpMeta = await extractPdfPageOperators(page, baseViewport, params.opsMap);
      const tRes = await extractOrderedPdfPageTextAndLines(
        page,
        baseViewport,
        rawOpMeta.detectedFigureBoxes
      );
      const opMeta = attachDiagramTextLabelsToPdfBoxes(rawOpMeta, tRes.textLines);
      textInfo = { ...tRes, operatorMeta: opMeta };
    }
    const detectedHeadings = detectExamHeadingsFromTextLines(textInfo.textLines);
    const isAnswerSectionPage = detectAnswerSectionPage(textInfo.text, detectedHeadings);
    const nonSpaceLen = textInfo.text.replace(/\s+/g, '').length;
    const hasTextLayer = nonSpaceLen >= 40 || (isAnswerSectionPage && nonSpaceLen >= 16);

    // Hai tầng phân giải tối ưu dung lượng:
    // - 'scan' (~155 DPI, tối đa 1180px, JPEG 0.74): gọn nhẹ (~80-140KB) giảm tải & tránh timeout nhưng vẫn sắc nét chữ & LaTeX
    // - 'hires' (~250–300 DPI, 2480x3510px): chỉ render khi trang có hình cần cắt sắc nét
    const isScanTier = params.renderTier === 'scan';
    const maxWTarget = isScanTier ? 1180 : 2480;
    const maxDimSafe = isScanTier ? 1700 : 3510;
    const targetDpiScale = (isScanTier ? 155 : 200) / 72;
    const rawScale = Math.max(
      targetDpiScale,
      Math.min(isScanTier ? 2.25 : 4.17, maxWTarget / Math.max(1, baseViewport.width))
    );
    const renderScale = Math.min(
      rawScale,
      maxDimSafe / Math.max(1, baseViewport.width),
      maxDimSafe / Math.max(1, baseViewport.height)
    );
    const viewport = page.getViewport({ scale: Math.max(1.2, renderScale) });

    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = Math.max(1, Math.round(viewport.width));
    pageCanvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = pageCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    const uploadFile = params.withUploadFile
      ? await encodeCanvasForUpload(
          pageCanvas,
          `page-${params.globalPageNumber}.jpg`,
          1280,
          0.82
        )
      : null;

    return {
      pageNumber: params.globalPageNumber,
      sourcePageNumber: params.localPageNumber,
      hiResCanvas: pageCanvas,
      uploadFile,
      extractedText: textInfo.text,
      hasTextLayer,
      textLines: textInfo.textLines,
      operatorMeta: textInfo.operatorMeta,
      textQualityMeta: textInfo.textQualityMeta,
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
 * Đọc nhanh tổng số trang của một file PDF (không render trang nào, không giữ RAM).
 */
export async function inspectPdfPageCount(pdfFile: File): Promise<number> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: arrayBuffer,
    disableAutoFetch: true,
    disableStream: true,
  });
  let pdf: { numPages?: number; destroy?: () => Promise<void> } | null = null;
  try {
    pdf = (await loadingTask.promise) as unknown as {
      numPages?: number;
      destroy?: () => Promise<void>;
    };
    return Math.max(0, Number(pdf?.numPages) || 0);
  } finally {
    try {
      await pdf?.destroy?.();
    } catch {
      // ignore destroy error
    }
  }
}

/**
 * Mở tệp PDF một lần ở chế độ truyền phát (streaming theo từng 1–2 trang):
 * - KHÔNG giới hạn 16 trang (xử lý toàn bộ 20, 30, 50+ trang hoặc chỉ đúng danh sách trang được chọn).
 * - Hỗ trợ bóc tách lớp văn bản & cấu trúc hình/vector trực tiếp trước khi quyết định có gọi AI hay không.
 * - Đọc nhẹ lớp văn bản + Bảng đáp án cuối đề trong phạm vi các trang đã chọn mà không cấp phát Canvas tốn RAM.
 * - Cho phép render từng trang/nhóm nhỏ và giải phóng Canvas ngay sau khi cắt hình.
 */
export async function openPdfDocumentForStreaming(
  pdfFile: File,
  onProgress?: (msg: string) => void,
  options?: {
    pageRangeInput?: string;
    selectedPages?: number[];
  }
): Promise<PdfStreamingDocumentHandle> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  const opsMap = (pdfjs.OPS as unknown as Record<string, number>) || PDF_OPS_DEFAULT;

  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = (await loadingTask.promise) as unknown as {
    numPages: number;
    getPage: (n: number) => Promise<PdfPageLike>;
    destroy?: () => Promise<void>;
  };

  const numPages = Math.max(0, Number(pdf.numPages) || 0);
  const textCache = new Map<number, CachedPdfPageTextMeta>();
  const trailingTextScanEntries: Array<{ pageNumber: number; extractedText: string }> = [];

  let targetPages: number[] = [];
  let ignoredOutOfRangePages: number[] = [];

  if (numPages > 0) {
    if (Array.isArray(options?.selectedPages) && options.selectedPages.length > 0) {
      const normalizedSet = new Set<number>();
      for (const rawP of options.selectedPages) {
        const p = Math.floor(Number(rawP));
        if (Number.isFinite(p) && p >= 1 && p <= numPages) {
          normalizedSet.add(p);
        } else if (Number.isFinite(p) && p > numPages) {
          ignoredOutOfRangePages.push(p);
        }
      }
      targetPages = Array.from(normalizedSet).sort((a, b) => a - b);
      if (targetPages.length === 0) {
        await pdf.destroy?.().catch(() => {});
        throw new Error(
          `Các trang đã chọn của tệp "${pdfFile.name}" đều nằm ngoài phạm vi 1-${numPages}.`
        );
      }
    } else if (options?.pageRangeInput && options.pageRangeInput.trim()) {
      const parsedRange = parsePdfPageRangeInput(options.pageRangeInput, numPages);
      if (!parsedRange.isValid) {
        await pdf.destroy?.().catch(() => {});
        throw new Error(`Tệp "${pdfFile.name}": ${parsedRange.error || 'Phạm vi trang không hợp lệ.'}`);
      }
      targetPages = parsedRange.pages;
      ignoredOutOfRangePages = parsedRange.ignoredPages;
    } else {
      targetPages = Array.from({ length: numPages }, (_, idx) => idx + 1);
    }
  }

  // Chỉ quét văn bản tối đa 24 trang cuối TRONG PHẠM VI ĐÃ CHỌN (tuyệt đối không chạm vào các trang không chọn)
  if (targetPages.length > 0) {
    const isSubset = targetPages.length < numPages;
    const scanStartIdx =
      targetPages.length > 12
        ? Math.max(
            0,
            Math.min(
              targetPages.length - 12,
              Math.max(targetPages.length - 24, Math.floor(targetPages.length * 0.5))
            )
          )
        : 0;
    const pagesToPreScan = targetPages.slice(scanStartIdx);
    onProgress?.(
      isSubset
        ? `Đang đọc cấu trúc ${targetPages.length}/${numPages} trang đã chọn (${pdfFile.name})...`
        : `Đang đọc cấu trúc ${numPages} trang PDF (${pdfFile.name})...`
    );
    for (const p of pagesToPreScan) {
      const page = await pdf.getPage(p);
      try {
        const baseViewport = page.getViewport({ scale: 1.0 });
        const rawOpMeta = await extractPdfPageOperators(page, baseViewport, opsMap);
        const tRes = await extractOrderedPdfPageTextAndLines(
          page,
          baseViewport,
          rawOpMeta.detectedFigureBoxes
        );
        const opMeta = attachDiagramTextLabelsToPdfBoxes(rawOpMeta, tRes.textLines);
        textCache.set(p, { ...tRes, operatorMeta: opMeta });
        if (tRes.text) {
          trailingTextScanEntries.push({ pageNumber: p, extractedText: tRes.text });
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
      opsMap,
    });
    if (destroyed) {
      await activePdf.destroy?.().catch(() => {});
    }
    if (!rendered.hiResCanvas) {
      throw new Error(`Không thể render lại trang ${localPageNumber}.`);
    }
    return rendered.hiResCanvas;
  };

  const inspectSinglePage = async (
    localPageNumber: number,
    globalPageNumber: number
  ): Promise<RenderedExamPage> => {
    let cached = textCache.get(localPageNumber);
    if (!cached) {
      const page = await pdf.getPage(localPageNumber);
      try {
        const baseViewport = page.getViewport({ scale: 1.0 });
        const rawOpMeta = await extractPdfPageOperators(page, baseViewport, opsMap);
        const tRes = await extractOrderedPdfPageTextAndLines(
          page,
          baseViewport,
          rawOpMeta.detectedFigureBoxes
        );
        const opMeta = attachDiagramTextLabelsToPdfBoxes(rawOpMeta, tRes.textLines);
        cached = { ...tRes, operatorMeta: opMeta };
        textCache.set(localPageNumber, cached);
      } finally {
        try {
          page.cleanup?.(true);
        } catch {
          // ignore
        }
      }
    }

    const detectedHeadings = detectExamHeadingsFromTextLines(cached.textLines);
    const isAnswerSectionPage = detectAnswerSectionPage(cached.text, detectedHeadings);
    const nonSpaceLen = cached.text.replace(/\s+/g, '').length;
    const hasTextLayer = nonSpaceLen >= 40 || (isAnswerSectionPage && nonSpaceLen >= 16);

    return {
      pageNumber: globalPageNumber,
      sourcePageNumber: localPageNumber,
      hiResCanvas: null,
      uploadFile: null,
      extractedText: cached.text,
      hasTextLayer,
      textLines: cached.textLines,
      operatorMeta: cached.operatorMeta,
      textQualityMeta: cached.textQualityMeta,
      examHeadings: detectedHeadings,
      ...(isAnswerSectionPage ? { isAnswerSectionPage: true } : {}),
      sourceName: pdfFile.name,
      loadHiResCanvas: () => renderSingleCanvas(localPageNumber),
    };
  };

  const renderPageRange = async (
    startLocalPage: number,
    endLocalPage: number,
    globalStartOffset = 0,
    rangeProgress?: (msg: string) => void,
    options?: { renderTier?: 'scan' | 'hires' }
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
        opsMap,
        lazyCanvasFactory: () => renderSingleCanvas(localP),
        renderTier: options?.renderTier ?? 'hires',
      });
      textCache.delete(localP);
      results.push(rendered);
    }

    return results;
  };

  return {
    fileName: pdfFile.name,
    numPages,
    selectedPages: targetPages,
    ...(ignoredOutOfRangePages.length > 0 ? { ignoredOutOfRangePages } : {}),
    trailingAnswerKeyHint: extractTrailingAnswerKeyHintFromTexts(trailingTextScanEntries),
    inspectSinglePage,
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
 * Đọc lớp văn bản PDF và render toàn bộ (hoặc các trang chỉ định) sang Canvas độ phân giải cao.
 * Đã gỡ bỏ giới hạn mặc định 16 trang để hỗ trợ tài liệu 20, 30, 50+ trang hoặc phạm vi trang tùy chọn.
 */
export async function renderPdfToPages(
  pdfFile: File,
  onProgress?: (msg: string) => void,
  startPageNumber = 1,
  options?: { maxPages?: number; pageRangeInput?: string; selectedPages?: number[] }
): Promise<RenderedExamPage[]> {
  const handle = await openPdfDocumentForStreaming(pdfFile, onProgress, {
    pageRangeInput: options?.pageRangeInput,
    selectedPages: options?.selectedPages,
  });
  try {
    const baseSelected =
      handle.selectedPages.length > 0
        ? handle.selectedPages
        : Array.from({ length: handle.numPages }, (_, idx) => idx + 1);
    const targetPages =
      typeof options?.maxPages === 'number' && options.maxPages > 0
        ? baseSelected.slice(0, options.maxPages)
        : baseSelected;
    if (targetPages.length === 0) return [];
    const pages: RenderedExamPage[] = [];
    for (let idx = 0; idx < targetPages.length; idx += 1) {
      const localP = targetPages[idx];
      const globalP = startPageNumber + idx;
      onProgress?.(
        targetPages.length < handle.numPages
          ? `Đang đọc & xử lý trang PDF ${localP}/${handle.numPages} (${idx + 1}/${targetPages.length} trang đã chọn · ${pdfFile.name})...`
          : `Đang đọc & xử lý trang PDF ${localP}/${handle.numPages} (${pdfFile.name})...`
      );
      const renderedSlice = await handle.renderPageRange(
        localP,
        localP,
        globalP - localP
      );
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
      imageFile.size <= 450 * 1024 && w <= 1250
        ? new File([imageFile], `page-${pageNumber}.jpg`, { type: imageFile.type || 'image/jpeg' })
        : await encodeCanvasForUpload(hiResCanvas, `page-${pageNumber}.jpg`, 1250, 0.8);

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
    hasTextLayer?: boolean;
    peerBboxes?: Array<[number, number, number, number]>;
    textBarriers?: FigureTextLineBarrier[];
    corridorContext?: FigureCorridorContext;
    autoRefine?: boolean;
  }
): HTMLCanvasElement | null {
  const effectiveBbox = options?.autoRefine
    ? refineFigureBboxOnCanvas(
        hiResCanvas,
        bbox,
        options?.peerBboxes || [],
        options?.textBarriers || [],
        options?.corridorContext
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
    // Chuyển các dòng chữ đề/đáp án bị lẹm một phần (góc hoặc Wrap Text) sang tọa độ cục bộ của ảnh cắt để tẩy sạch chính xác
    const explicitEraseMasks: NonNullable<EdgeCleanupOptions['explicitEraseMasks']> = [];
    for (const barrier of options.textBarriers || []) {
      if (!barrier?.isProseBoundary && !barrier?.isStrictQuestionOrOption) continue;
      if (!Array.isArray(barrier.bbox) || barrier.bbox.length !== 4) continue;
      const [by0, bx0, by1, bx1] = barrier.bbox;
      const padM = barrier.isStrictQuestionOrOption ? 2 : 1;
      const bsx = Math.floor((Math.min(bx0, bx1) / 1000) * hiResCanvas.width) - padM;
      const bsy = Math.floor((Math.min(by0, by1) / 1000) * hiResCanvas.height) - padM;
      const bex = Math.ceil((Math.max(bx0, bx1) / 1000) * hiResCanvas.width) + padM;
      const bey = Math.ceil((Math.max(by0, by1) / 1000) * hiResCanvas.height) + padM;
      const ix0 = Math.max(sx, bsx) - sx;
      const iy0 = Math.max(sy, bsy) - sy;
      const ix1 = Math.min(ex, bex) - sx;
      const iy1 = Math.min(ey, bey) - sy;
      if (ix1 > ix0 + 2 && iy1 > iy0 + 2) {
        const coveredArea = (ix1 - ix0) * (iy1 - iy0);
        // Không xóa nhầm nếu vùng chiếm gần hết ảnh; chỉ xóa dải chữ lẹm góc/cạnh bên (< 45% diện tích)
        if (coveredArea < sw * sh * 0.45) {
          explicitEraseMasks.push({ sx: ix0, sy: iy0, ex: ix1, ey: iy1 });
        }
      }
    }
    cropCanvas = cleanEdgeArtifactsOnCanvas(cropCanvas, {
      hasTextLayer: options.hasTextLayer,
      explicitEraseMasks,
    });
  }
  return cropCanvas;
}

export async function cropFigureFromCanvas(
  hiResCanvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
  outputName = 'crop.png',
  options?: {
    cleanEdges?: boolean;
    hasTextLayer?: boolean;
    peerBboxes?: Array<[number, number, number, number]>;
    textBarriers?: FigureTextLineBarrier[];
    corridorContext?: FigureCorridorContext;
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
    figureBoxes?: PdfNormBox[];
  }
): FigureTextLineBarrier[] {
  const base = textLines || [];
  if (base.length === 0) return base;

  const normStem = normalizeAnchorText(qContext.prompt);
  const normStemTail = normStem.slice(-110);
  const normFirstOpt = normalizeAnchorText(qContext.firstOptionText).slice(0, 75);
  const normNextHead = normalizeAnchorText(qContext.nextPrompt).slice(0, 95);
  const figBoxes = qContext.figureBoxes || [];

  return base.map((line) => {
    if (line.isProseBoundary && line.isStrictQuestionOrOption) return line;
    const normLine = normalizeAnchorText(line.text);
    const words = normLine.split(' ').filter((w) => w.length >= 2);
    const boxW = Math.abs((line.bbox?.[3] ?? 0) - (line.bbox?.[1] ?? 0));
    if (normLine.length < 8 || words.length < 2) return line;

    // Nếu dòng nằm bên trong hộp đồ họa/biểu đồ đã biết và không kết thúc câu hỏi/không phải dòng rộng -> KHÔNG gắn cờ barrier cho tiêu đề/chú giải bên trong biểu đồ
    const lCy = ((line.bbox?.[0] ?? 0) + (line.bbox?.[2] ?? 0)) / 2;
    const lCx = ((line.bbox?.[1] ?? 0) + (line.bbox?.[3] ?? 0)) / 2;
    const insideKnownFig = figBoxes.some(
      (b) => lCy >= b[0] - 4 && lCy <= b[2] + 4 && lCx >= b[1] - 4 && lCx <= b[3] + 4
    );

    const fourWordNeedle = words.length >= 4 ? words.slice(0, 4).join(' ') : '';
    const longEnoughForStem = (normLine.length >= 16 && boxW >= 150) || words.length >= 4;

    const matchesStemTail =
      Boolean(normStemTail) &&
      longEnoughForStem &&
      !(insideKnownFig && boxW < 340 && !/[?:.!]$/.test(line.text.trim())) &&
      (normStemTail.includes(normLine) ||
        (Boolean(fourWordNeedle) && normStemTail.includes(fourWordNeedle)));
    const matchesFirstOpt =
      Boolean(normFirstOpt) &&
      (normFirstOpt.includes(normLine) ||
        (Boolean(fourWordNeedle) && normFirstOpt.includes(fourWordNeedle)));
    const matchesNextHead =
      Boolean(normNextHead) &&
      (normNextHead.includes(normLine) ||
        (Boolean(fourWordNeedle) && normNextHead.includes(fourWordNeedle)));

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

interface QuestionPageTerritory {
  topY: number;
  bottomY: number;
  colX0: number;
  colX1: number;
  confident: boolean;
}

const ANCHOR_QUESTION_RE = /^(?:Câu|Bài|Question)\s+(\d{1,3})\s*(?:[:.]|\(|$)/i;
const ANCHOR_SECTION_DIVIDER_RE =
  /^(?:PHẦN|Phần)\s+(?:I{1,3}|IV|[1-4])\b|^(?:ĐỀ|MÃ\s*ĐỀ|PHIẾU)\s*(?:ÔN\s*TẬP|LUYỆN\s*TẬP|THI|KIỂM\s*TRA|SỐ)?\s*(?:[:#\-]?\s*(?:\d{1,3}|[IVX]{1,4}))\b|^(?:HẾT|---+\s*HẾT)/i;

function computeQuestionTerritoryOnPage(
  textLines: FigureTextLineBarrier[] | undefined,
  qContext: {
    question_number?: number;
    prompt?: string;
    shared_passage?: string;
    figure_bbox?: number[];
  },
  splitX: number | null
): QuestionPageTerritory {
  const unconstrained: QuestionPageTerritory = {
    topY: 0,
    bottomY: 1000,
    colX0: 0,
    colX1: 1000,
    confident: false,
  };
  if (!textLines || textLines.length === 0) return unconstrained;

  const getColForBox = (bbox: [number, number, number, number]): 0 | 1 => {
    if (splitX === null) return 0;
    const cx = (bbox[1] + bbox[3]) / 2;
    return cx <= splitX ? 0 : 1;
  };

  interface AnchorNode {
    type: 'question' | 'divider';
    qNum: number | null;
    col: 0 | 1;
    isFullWidth: boolean;
    bbox: [number, number, number, number];
    idxInLines: number;
  }

  const orderedLines = [...textLines].sort((a, b) => {
    if (splitX !== null) {
      const colA = (a.bbox[1] + a.bbox[3]) / 2 <= splitX ? 0 : 1;
      const colB = (b.bbox[1] + b.bbox[3]) / 2 <= splitX ? 0 : 1;
      const crossA = a.bbox[1] < splitX - 35 && a.bbox[3] > splitX + 35;
      const crossB = b.bbox[1] < splitX - 35 && b.bbox[3] > splitX + 35;
      if (crossA && !crossB && a.bbox[0] < b.bbox[0]) return -1;
      if (!crossA && crossB && b.bbox[0] < a.bbox[0]) return 1;
      if (!crossA && !crossB && colA !== colB) return colA - colB;
    }
    return a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1];
  });

  const anchors: AnchorNode[] = [];
  for (let i = 0; i < orderedLines.length; i += 1) {
    const ln = orderedLines[i];
    const t = ln.text.replace(/\s+/g, ' ').trim();
    const qm = t.match(ANCHOR_QUESTION_RE);
    const isCross = splitX !== null && ln.bbox[1] < splitX - 35 && ln.bbox[3] > splitX + 35;
    if (qm) {
      anchors.push({
        type: 'question',
        qNum: Number(qm[1]) || null,
        col: getColForBox(ln.bbox),
        isFullWidth: isCross,
        bbox: ln.bbox,
        idxInLines: i,
      });
    } else if (ANCHOR_SECTION_DIVIDER_RE.test(t)) {
      anchors.push({
        type: 'divider',
        qNum: null,
        col: getColForBox(ln.bbox),
        isFullWidth: isCross || ln.bbox[3] - ln.bbox[1] > 520,
        bbox: ln.bbox,
        idxInLines: i,
      });
    }
  }

  const qAnchors = anchors.filter((a) => a.type === 'question');
  if (qAnchors.length === 0) return unconstrained;

  const promptWords = normalizeAnchorText(qContext.prompt)
    .split(' ')
    .filter((w) => w.length >= 3)
    .slice(0, 12);
  const rawBox =
    Array.isArray(qContext.figure_bbox) && qContext.figure_bbox.length === 4
      ? (qContext.figure_bbox as [number, number, number, number])
      : null;
  const rawCy = rawBox ? (rawBox[0] + rawBox[2]) / 2 : null;
  const rawCol = rawBox && splitX !== null ? ((rawBox[1] + rawBox[3]) / 2 <= splitX ? 0 : 1) : null;

  let bestAnchor: AnchorNode | null = null;
  let bestNextAnchor: AnchorNode | null = null;
  let bestScore = -1;

  for (const a of qAnchors) {
    const nextInCol = anchors.find(
      (n) =>
        n !== a &&
        n.bbox[0] > a.bbox[0] + 6 &&
        (n.col === a.col || n.isFullWidth || a.isFullWidth)
    );
    const candBotY = nextInCol ? nextInCol.bbox[0] - 2 : 990;
    const regionText = orderedLines
      .filter(
        (ln) =>
          ln.bbox[0] >= a.bbox[0] - 4 &&
          ln.bbox[0] <= candBotY &&
          (splitX === null || a.isFullWidth || getColForBox(ln.bbox) === a.col)
      )
      .map((ln) => normalizeAnchorText(ln.text))
      .join(' ');

    let score = 0;
    const qNumMatches = qContext.question_number != null && a.qNum === qContext.question_number;
    if (qNumMatches) {
      score += 10;
    }
    let wordHits = 0;
    for (const w of promptWords) {
      if (regionText.includes(w)) {
        wordHits += 1;
        score += 6;
      }
    }
    const rawInAnchorBand =
      rawCy !== null &&
      rawCy >= a.bbox[0] - 4 &&
      rawCy <= candBotY + 8 &&
      (rawCol === null || rawCol === a.col || a.isFullWidth);
    if (rawInAnchorBand) {
      score += 4;
    }
    const minValid =
      wordHits >= 2 ||
      (qNumMatches && (promptWords.length <= 2 || rawInAnchorBand));
    if (minValid && score > bestScore) {
      bestScore = score;
      bestAnchor = a;
      bestNextAnchor = nextInCol || null;
    }
  }

  if (!bestAnchor) return unconstrained;

  let topY = Math.max(0, bestAnchor.bbox[0] - 2);
  if (qContext.shared_passage && rawCy !== null && rawCy < topY) {
    const prevQAnchor = [...qAnchors]
      .reverse()
      .find(
        (p) =>
          p.bbox[0] < bestAnchor!.bbox[0] - 8 &&
          (splitX === null || p.col === bestAnchor!.col)
      );
    topY = prevQAnchor ? Math.max(0, prevQAnchor.bbox[2] + 2) : 0;
  }

  const bottomY = bestNextAnchor ? Math.max(topY + 30, bestNextAnchor.bbox[0] - 2) : 990;
  const colX0 =
    splitX !== null && !bestAnchor.isFullWidth && bestAnchor.col === 1
      ? Math.max(0, splitX - 8)
      : 0;
  const colX1 =
    splitX !== null && !bestAnchor.isFullWidth && bestAnchor.col === 0
      ? Math.min(1000, splitX + 8)
      : 1000;

  return {
    topY: Math.round(topY),
    bottomY: Math.round(bottomY),
    colX0: Math.round(colX0),
    colX1: Math.round(colX1),
    confident: true,
  };
}

function deriveCorridorContextForQuestion(
  textLines: FigureTextLineBarrier[],
  rawBbox: [number, number, number, number],
  qContext: {
    question_number?: number;
    prompt?: string;
    firstOptionText?: string;
    nextPrompt?: string;
  },
  territory?: QuestionPageTerritory
): FigureCorridorContext {
  const baseTerritory: FigureCorridorContext = territory?.confident
    ? {
        territoryTopY: territory.topY,
        territoryBottomY: territory.bottomY,
        colXmin: territory.colX0 > 0 ? territory.colX0 : 25,
        colXmax: territory.colX1 < 1000 ? territory.colX1 : 975,
      }
    : {};

  if (textLines.length === 0) return { stemBottomY: null, nextBarrierTopY: null, ...baseTerritory };

  const normStem = normalizeAnchorText(qContext.prompt);
  const stemSlices = [normStem.slice(0, 45), normStem.slice(-55)].filter((s) => s.length >= 10);
  const normNextHead = normalizeAnchorText(qContext.nextPrompt).slice(0, 45);
  const normFirstOpt = normalizeAnchorText(qContext.firstOptionText).slice(0, 45);

  const colMin = territory?.confident ? territory.colX0 : 0;
  const colMax = territory?.confident ? territory.colX1 : 1000;
  const tMinY = territory?.confident ? territory.topY : 0;
  const tMaxY = territory?.confident ? territory.bottomY : 1000;

  const sortedLines = [...textLines]
    .filter(
      (ln) =>
        ln.bbox[0] >= tMinY - 4 &&
        ln.bbox[2] <= tMaxY + 8 &&
        ln.bbox[3] >= colMin &&
        ln.bbox[1] <= colMax
    )
    .sort((a, b) => a.bbox[0] - b.bbox[0]);

  const rawTopY = Math.min(rawBbox[0], rawBbox[2]);
  const rawBotY = Math.max(rawBbox[0], rawBbox[2]);
  const rawLeftX = Math.min(rawBbox[1], rawBbox[3]);
  const rawRightX = Math.max(rawBbox[1], rawBbox[3]);

  let stemBottomY: number | null = null;
  for (const line of sortedLines) {
    const normL = normalizeAnchorText(line.text);
    const words = normL.split(' ').filter((w) => w.length >= 2);
    const needle = words.slice(0, Math.min(4, words.length)).join(' ');
    const isQNumLine =
      qContext.question_number != null &&
      new RegExp(`^(?:câu|bài)\\s*${qContext.question_number}\\b`, 'i').test(line.text.trim()) &&
      (!territory?.confident || line.bbox[0] <= territory.topY + 40);
    const matchesStem =
      isQNumLine ||
      (needle.length >= 10 &&
        stemSlices.some((sl) => sl.includes(needle) || normL.includes(sl.slice(0, 22))));
    if (!matchesStem) continue;

    // Không bao giờ để dòng ý hỏi nằm PHÍA DƯỚI hình ("a) Tính...", "Hãy tính...") kéo stemBottomY vượt quá đáy hình
    const sitsClearlyBelowFigure = line.bbox[0] >= rawBotY - 6;
    const isWrapBesideFigure =
      line.bbox[3] < rawLeftX - 8 || line.bbox[1] > rawRightX + 8;
    const overlapsTopOrTrapped = line.bbox[0] <= rawTopY + 24;
    if (!sitsClearlyBelowFigure && !isWrapBesideFigure && overlapsTopOrTrapped) {
      if (stemBottomY === null || line.bbox[2] > stemBottomY) {
        stemBottomY = line.bbox[2];
      }
    }
  }

  let nextBarrierTopY: number | null = null;
  const searchAfterY = Math.max(stemBottomY != null ? stemBottomY + 26 : rawTopY + 26, rawTopY + 20);
  for (const line of sortedLines) {
    if (line.bbox[0] <= searchAfterY) continue;
    // Bỏ qua dòng chữ Wrap Text nằm lệch hẳn sang trái/phải ở thân giữa hình (nhưng KHÔNG bỏ qua mốc KQ: / Câu / Bài ở mép dưới)
    const isHardFooterOrResultMarker =
      /^\[?\s*(?:KQ|K\s*\.\s*Q|Kết\s*quả|ĐS|Đ\s*\.\s*S|Đáp\s*số|Trả\s*lời|Câu|Bài)\b/i.test(
        line.text.trim()
      );
    const horizOv = Math.min(rawRightX, line.bbox[3]) - Math.max(rawLeftX, line.bbox[1]);
    const isBesideOnly = !isHardFooterOrResultMarker && horizOv <= 8 && line.bbox[0] < rawBotY - 4;
    if (isBesideOnly) continue;

    const normL = normalizeAnchorText(line.text);
    const isNextAnchor =
      line.isStrictQuestionOrOption ||
      (normNextHead.length >= 10 && normL.includes(normNextHead.slice(0, 20))) ||
      (normFirstOpt.length >= 8 && normL.includes(normFirstOpt.slice(0, 18)));
    if (isNextAnchor) {
      nextBarrierTopY = line.bbox[0];
      break;
    }
  }
  if (nextBarrierTopY === null && territory?.confident && territory.bottomY < 988) {
    nextBarrierTopY = territory.bottomY;
  }

  return { stemBottomY, nextBarrierTopY, ...baseTerritory };
}

/**
 * Đối chiếu lớp văn bản PDF gốc để vá phần câu hỏi / các ý a), b), c) đứng sau hình/biểu đồ
 * trong trường hợp AI dừng trích xuất ngay ở chữ "như sau:" trước hình minh họa.
 */
export function repairTruncatedPromptsFromPageText(
  exam: ParsedExamData,
  pages: RenderedExamPage[]
): ParsedExamData {
  if (pages.length === 0) return exam;

  const isTruncatedLeadIn = (prompt: string): boolean => {
    const clean = (prompt || '').trim();
    if (!clean) return false;
    return /(?:như\s+sau|dưới\s+đây|hình\s*(?:vẽ\s*)?bên|như\s+hình|biểu\s*đồ\s*(?:bên|dưới\s+đây|sau)|bảng\s+sau)\s*[:.]?\s*$/i.test(
      clean
    );
  };

  const resolveTextPageForQuestion = <
    T extends { question_number?: number; prompt?: string; figure_page?: number }
  >(
    q: T
  ): RenderedExamPage | null => {
    const fp = Number(q.figure_page) || 0;
    if (fp >= 1) {
      const byExact = pages.find((p) => p.pageNumber === fp);
      if (byExact?.extractedText) return byExact;
    }
    const anchor = normalizeAnchorText(q.prompt).slice(0, 28);
    if (anchor.length >= 12) {
      const found = pages.find((p) => normalizeAnchorText(p.extractedText).includes(anchor));
      if (found) return found;
    }
    return pages.length === 1 && pages[0].extractedText ? pages[0] : null;
  };

  const isInsideBboxText = (
    lineText: string,
    pageLines: FigureTextLineBarrier[] | undefined,
    bbox: number[] | undefined
  ): boolean => {
    if (!pageLines || !Array.isArray(bbox) || bbox.length !== 4) return false;
    const normT = normalizeAnchorText(lineText);
    if (!normT) return false;
    const [bY0, bX0, bY1, bX1] = bbox;
    const boxW = Math.abs(bX1 - bX0);
    return pageLines.some((pl) => {
      if (pl.isStrictQuestionOrOption) return false;
      const pNorm = normalizeAnchorText(pl.text);
      if (!pNorm || (!pNorm.includes(normT.slice(0, 20)) && !normT.includes(pNorm.slice(0, 20)))) {
        return false;
      }
      const cy = (pl.bbox[0] + pl.bbox[2]) / 2;
      const cx = (pl.bbox[1] + pl.bbox[3]) / 2;
      const w = pl.bbox[3] - pl.bbox[1];
      return cy >= bY0 - 8 && cy <= bY1 + 8 && cx >= bX0 - 8 && cx <= bX1 + 8 && w <= boxW + 16;
    });
  };

  const patchList = <
    T extends {
      question_number?: number;
      prompt?: string;
      figure_page?: number;
      figure_bbox?: number[];
    }
  >(
    list: T[],
    partType: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay',
    nextPartFirstPrompt?: string
  ): T[] =>
    list.map((q, idx) => {
      const origPrompt = (q.prompt || '').trim();
      if (!isTruncatedLeadIn(origPrompt)) return q;

      const pageObj = resolveTextPageForQuestion(q);
      if (!pageObj?.extractedText) return q;

      const rawLines = pageObj.extractedText
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (rawLines.length === 0) return q;

      const promptTailAnchor = normalizeAnchorText(origPrompt.slice(-55));
      const promptHeadAnchor = normalizeAnchorText(origPrompt.slice(0, 55));
      let startIdx = -1;
      for (let i = 0; i < rawLines.length; i += 1) {
        const nl = normalizeAnchorText(rawLines[i]);
        if (
          nl.length >= 10 &&
          ((promptTailAnchor && (nl.includes(promptTailAnchor.slice(-18)) || promptTailAnchor.includes(nl))) ||
            (promptHeadAnchor && nl.includes(promptHeadAnchor.slice(0, 24))))
        ) {
          startIdx = i;
        }
      }
      if (startIdx < 0) return q;

      const nextQPrompt = list[idx + 1]?.prompt || nextPartFirstPrompt || '';
      const nextQAnchor = normalizeAnchorText(nextQPrompt).slice(0, 26);

      const recoveredLines: string[] = [];
      for (let j = startIdx + 1; j < rawLines.length && recoveredLines.length < 14; j += 1) {
        const line = rawLines[j];
        const nl = normalizeAnchorText(line);
        if (
          /^(?:Câu|Bài)\s*\d+\s*[:.]|^(?:PHẦN|Phần)\s+[IVX0-9]|^(?:ĐỀ|MÃ\s*ĐỀ)\s*(?:SỐ)?\s*\d+/i.test(
            line
          ) ||
          /^(?:HẾT|---+\s*HẾT)/i.test(line)
        ) {
          break;
        }
        if (nextQAnchor.length >= 12 && nl.includes(nextQAnchor)) {
          break;
        }
        if (partType === 'multiple_choice' && /^[A-D]\s*\./.test(line)) {
          break;
        }
        if (partType === 'true_false' && /^[a-d]\s*\)/.test(line)) {
          break;
        }
        if (isInsideBboxText(line, pageObj.textLines, q.figure_bbox)) {
          continue;
        }
        // Bỏ qua mảnh nhãn ngắn chỉ có số/%/1 từ rời rạc nằm trong hình
        const isChartTickOrLegend =
          /^(?:[\d.,]+\s*%?|[A-Z]|O|x|y)$/i.test(line) ||
          (line.length <= 24 &&
            !/[?:.!]$/.test(line) &&
            !/^(?:[a-d]\)|Hãy|Tính|Tìm|Hỏi|Biết|Chứng\s*minh|Giải|Lập|Viết)/i.test(line) &&
            (line.match(/[A-Za-zÀ-ỹ]{2,}/g) || []).length <= 3);
        if (isChartTickOrLegend) continue;

        if (!normalizeAnchorText(origPrompt).includes(nl)) {
          recoveredLines.push(line);
        }
      }

      if (recoveredLines.length === 0) return q;
      const addition = recoveredLines.join('\n').trim();
      if (addition.length < 8) return q;
      return {
        ...q,
        prompt: `${origPrompt}\n${addition}`,
      };
    });

  return {
    ...exam,
    multiple_choice: patchList(
      exam.multiple_choice,
      'multiple_choice',
      exam.true_false[0]?.prompt || exam.short_answer[0]?.prompt || exam.essay[0]?.prompt
    ),
    true_false: patchList(
      exam.true_false,
      'true_false',
      exam.short_answer[0]?.prompt || exam.essay[0]?.prompt
    ),
    short_answer: patchList(exam.short_answer, 'short_answer', exam.essay[0]?.prompt),
    essay: patchList(exam.essay, 'essay'),
  };
}

function boxCenterInsideTerritory(
  box: [number, number, number, number],
  t: QuestionPageTerritory,
  tol = 18
): boolean {
  if (!t.confident) return true;
  const cy = (Math.min(box[0], box[2]) + Math.max(box[0], box[2])) / 2;
  const cx = (Math.min(box[1], box[3]) + Math.max(box[1], box[3])) / 2;
  return (
    cy >= t.topY - tol &&
    cy <= t.bottomY + tol &&
    cx >= t.colX0 - tol &&
    cx <= t.colX1 + tol
  );
}

function computeBoxIoU(
  a: [number, number, number, number],
  b: [number, number, number, number]
): number {
  const ay0 = Math.min(a[0], a[2]);
  const ax0 = Math.min(a[1], a[3]);
  const ay1 = Math.max(a[0], a[2]);
  const ax1 = Math.max(a[1], a[3]);
  const by0 = Math.min(b[0], b[2]);
  const bx0 = Math.min(b[1], b[3]);
  const by1 = Math.max(b[0], b[2]);
  const bx1 = Math.max(b[1], b[3]);
  const iy0 = Math.max(ay0, by0);
  const ix0 = Math.max(ax0, bx0);
  const iy1 = Math.min(ay1, by1);
  const ix1 = Math.min(ax1, bx1);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = Math.max(1, (ax1 - ax0) * (ay1 - ay0));
  const areaB = Math.max(1, (bx1 - bx0) * (by1 - by0));
  return inter / (areaA + areaB - inter);
}

function clampBoxExtensionAgainstBarriers(
  opUnion: PdfNormBox,
  desiredBox: PdfNormBox,
  barriers: FigureTextLineBarrier[],
  territory?: { colX0: number; colX1: number; confident: boolean }
): PdfNormBox {
  let [y0, x0, y1, x1] = desiredBox;
  for (const b of barriers) {
    if (!b.isProseBoundary && !b.isStrictQuestionOrOption) continue;
    const [by0, bx0, by1, bx1] = b.bbox;
    const xOv = Math.min(x1, bx1) - Math.max(x0, bx0);
    const yOv = Math.min(y1, by1) - Math.max(y0, by0);
    const bCx = (bx0 + bx1) / 2;
    const inSameColumn = territory?.confident
      ? bCx >= territory.colX0 - 8 && bCx <= territory.colX1 + 8
      : true;
    const isStrictMarkerInColumn = Boolean(b.isStrictQuestionOrOption && inSameColumn);
    if ((xOv > 10 || isStrictMarkerInColumn) && by1 <= opUnion[0] + 2 && y0 < by1 + 3) {
      y0 = Math.max(y0, Math.min(opUnion[0], Math.ceil(by1) + 4));
    }
    if ((xOv > 10 || isStrictMarkerInColumn) && by0 >= opUnion[2] - 2 && y1 > by0 - 3) {
      y1 = Math.min(y1, Math.max(opUnion[2], Math.floor(by0) - 4));
    }
    if (yOv > 6 && bx1 <= opUnion[1] + 2 && x0 < bx1 + 3) {
      x0 = Math.max(x0, Math.min(opUnion[1], Math.ceil(bx1) + 4));
    }
    if (yOv > 6 && bx0 >= opUnion[3] - 2 && x1 > bx0 - 3) {
      x1 = Math.min(x1, Math.max(opUnion[3], Math.floor(bx0) - 4));
    }
  }
  return [y0, x0, y1, x1];
}

/**
 * Căn chỉnh khung `figure_bbox` do AI ước lượng khớp trực tiếp vào khung vector / ảnh gốc
 * phát hiện từ PDF operators (+ nhãn đỉnh/trục gắn kèm), vừa tránh cắt cụt nét vẽ vừa loại bỏ chữ thừa ở rìa.
 */
export function reconcileQuestionBboxWithPdfOperators(
  rawBox: PdfNormBox,
  candidateOpBoxes: PdfNormBox[] | undefined,
  territory: { topY: number; bottomY: number; colX0: number; colX1: number; confident: boolean } | undefined,
  peerBoxes: PdfNormBox[],
  barriers: FigureTextLineBarrier[],
  isScannedPage: boolean
): PdfNormBox {
  if (isScannedPage || !candidateOpBoxes || candidateOpBoxes.length === 0) {
    return rawBox;
  }

  const rawArea = Math.max(1, (rawBox[2] - rawBox[0]) * (rawBox[3] - rawBox[1]));
  const inTerritory = (b: PdfNormBox) => {
    if (!territory?.confident) {
      const dx = b[3] < rawBox[1] ? rawBox[1] - b[3] : b[1] > rawBox[3] ? b[1] - rawBox[3] : 0;
      const dy = b[2] < rawBox[0] ? rawBox[0] - b[2] : b[0] > rawBox[2] ? b[0] - rawBox[2] : 0;
      return dx <= 75 && dy <= 75;
    }
    const cy = (b[0] + b[2]) / 2;
    const cx = (b[1] + b[3]) / 2;
    return (
      cy >= territory.topY - 12 &&
      cy <= territory.bottomY + 12 &&
      cx >= territory.colX0 - 12 &&
      cx <= territory.colX1 + 12
    );
  };

  const rawPadded: PdfNormBox = [
    Math.max(0, rawBox[0] - 18),
    Math.max(0, rawBox[1] - 18),
    Math.min(1000, rawBox[2] + 18),
    Math.min(1000, rawBox[3] + 18),
  ];

  const scoredMatches = candidateOpBoxes
    .filter(inTerritory)
    .map((op) => {
      const ix0 = Math.max(rawBox[1], op[1]);
      const iy0 = Math.max(rawBox[0], op[0]);
      const ix1 = Math.min(rawBox[3], op[3]);
      const iy1 = Math.min(rawBox[2], op[2]);
      const inter = ix1 > ix0 && iy1 > iy0 ? (ix1 - ix0) * (iy1 - iy0) : 0;
      const opArea = Math.max(1, (op[2] - op[0]) * (op[3] - op[1]));
      const iou = computeBoxIoU(rawBox, op);
      const smallRatio = inter / Math.min(rawArea, opArea);
      const opCy = (op[0] + op[2]) / 2;
      const opCx = (op[1] + op[3]) / 2;
      const centerInPaddedRaw =
        opCy >= rawPadded[0] &&
        opCy <= rawPadded[2] &&
        opCx >= rawPadded[1] &&
        opCx <= rawPadded[3];
      const maxPeerIou = peerBoxes.reduce((mx, pb) => Math.max(mx, computeBoxIoU(pb, op)), 0);
      const ownedCloserByPeer = maxPeerIou > iou + 0.12 && maxPeerIou >= 0.3;
      const isMatch =
        !ownedCloserByPeer && (iou >= 0.22 || smallRatio >= 0.45 || centerInPaddedRaw);
      return { op, iou, smallRatio, isMatch };
    })
    .filter((m) => m.isMatch)
    .sort((a, b) => b.iou - a.iou || b.smallRatio - a.smallRatio);

  if (scoredMatches.length === 0) {
    return rawBox;
  }

  const primaryOp = scoredMatches[0].op;
  const acceptedOps: PdfNormBox[] = [primaryOp];
  for (const m of scoredMatches.slice(1)) {
    if (
      !doesBoxContainStrictBarrier(m.op, barriers) &&
      !hasBarrierBetweenNormBoxes(primaryOp, m.op, barriers)
    ) {
      acceptedOps.push(m.op);
    }
  }

  const opUnion: PdfNormBox = [
    Math.min(...acceptedOps.map((b) => b[0])),
    Math.min(...acceptedOps.map((b) => b[1])),
    Math.max(...acceptedOps.map((b) => b[2])),
    Math.max(...acceptedOps.map((b) => b[3])),
  ];

  // Top/Left bám chặt ±12; Bottom/Right ưu tiên giữ trọn nhãn đỉnh (tối đa +24) nhưng vẫn dừng cứng trước văn bản / KQ:
  const topLeftSlack = 12;
  const bottomRightSlack = 24;
  const desiredBox: PdfNormBox = [
    Math.max(0, Math.max(opUnion[0] - topLeftSlack, Math.min(opUnion[0] - 4, rawBox[0]))),
    Math.max(0, Math.max(opUnion[1] - topLeftSlack, Math.min(opUnion[1] - 4, rawBox[1]))),
    Math.min(1000, Math.min(opUnion[2] + bottomRightSlack, Math.max(opUnion[2] + 5, rawBox[2]))),
    Math.min(1000, Math.min(opUnion[3] + bottomRightSlack, Math.max(opUnion[3] + 5, rawBox[3]))),
  ];

  const clipped = clampBoxExtensionAgainstBarriers(opUnion, desiredBox, barriers, territory);
  if (territory?.confident) {
    return [
      Math.max(territory.topY, clipped[0]),
      Math.max(territory.colX0, clipped[1]),
      Math.min(territory.bottomY, clipped[2]),
      Math.min(territory.colX1, clipped[3]),
    ];
  }
  return clipped;
}

/**
 * Tự động cắt toàn bộ hình minh họa theo tọa độ Gemini trả về từ ảnh trang PDF/Ảnh gốc độ phân giải cao,
 * kết hợp đối chiếu 1-1 hành lang câu hỏi (1 cột & 2 cột) để tránh cắt nhầm hình giữa các câu.
 */
export async function attachCroppedFiguresFromPages(
  rawExam: ParsedExamData,
  pages: RenderedExamPage[],
  onProgress?: (msg: string) => void
): Promise<ParsedExamData> {
  if (pages.length === 0) return rawExam;

  const exam = repairTruncatedPromptsFromPageText(rawExam, pages);

  type CropTarget = {
    question_number?: number;
    prompt?: string;
    shared_passage_id?: string;
    shared_passage?: string;
    options?: Array<{ label?: string; text?: string }>;
    statements?: Array<{ label?: string; text?: string }>;
    figure_url?: string;
    figure_svg?: string;
    figure_handwritten?: boolean;
    figure_original_url?: string;
    figure_page?: number;
    figure_bbox?: number[];
  };

  const hasDuplicateTableOnly = (q: CropTarget) => {
    if (!hasNonVariationQuestionTable(q.prompt) || mentionsStandaloneVisualFigure(q.prompt)) {
      return false;
    }
    const rawBbox = normalizeFigureBbox(q.figure_bbox, 0);
    if (rawBbox) {
      const pIdx = Number(q.figure_page) || 0;
      const pObj = pIdx >= 1 ? pages.find((p) => p.pageNumber === pIdx) || pages[pIdx - 1] : pages.length === 1 ? pages[0] : undefined;
      if (pObj?.operatorMeta?.imageBoxes?.some((ib) => computeBoxIoU(ib, rawBbox) >= 0.25)) {
        return false;
      }
    }
    return true;
  };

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

  // Hỗ trợ tìm trang theo cả global pageNumber (khi truyền lát cắt trang [17, 18]) lẫn chỉ số mảng (1..N)
  const resolvePageObj = (q: CropTarget): RenderedExamPage | null => {
    const rawPage = Number(q.figure_page) || 0;
    if (rawPage >= 1) {
      const byExactNum = pages.find((p) => p.pageNumber === rawPage);
      if (byExactNum) return byExactNum;
      if (rawPage <= pages.length) return pages[rawPage - 1];
    }
    if (pages.length === 1) return pages[0];
    const anchor = normalizeAnchorText(q.prompt).slice(0, 28);
    if (anchor.length >= 12) {
      const found = pages.find((p) => normalizeAnchorText(p.extractedText).includes(anchor));
      if (found) return found;
    }
    return null;
  };

  const pageSplitXCache = new Map<number, number | null>();
  const getPageSplitX = (pageObj: RenderedExamPage): number | null => {
    if (pageSplitXCache.has(pageObj.pageNumber)) {
      return pageSplitXCache.get(pageObj.pageNumber)!;
    }
    const sx = detectTwoColumnSplitX(pageObj.textLines);
    pageSplitXCache.set(pageObj.pageNumber, sx);
    return sx;
  };

  // Ánh xạ hành lang từng câu trên trang gốc (để phát hiện câu cắt nhầm hình của câu khác hoặc bỏ sót hình)
  const territoryMap = new Map<CropTarget, QuestionPageTerritory>();
  const questionPageMap = new Map<CropTarget, RenderedExamPage>();
  for (const q of orderedAll) {
    const pObj = resolvePageObj(q);
    if (!pObj) continue;
    questionPageMap.set(q, pObj);
    const sx = getPageSplitX(pObj);
    territoryMap.set(
      q,
      computeQuestionTerritoryOnPage(
        pObj.textLines,
        {
          question_number: q.question_number,
          prompt: q.prompt,
          shared_passage: q.shared_passage,
          figure_bbox: q.figure_bbox,
        },
        sx
      )
    );
  }

  // Phát hiện 2 câu (không chung shared_passage_id) bị gắn trùng 1 khung figure_bbox trên cùng trang -> chỉ giữ cho câu chủ sở hữu thật
  for (let i = 0; i < orderedAll.length; i += 1) {
    const qA = orderedAll[i];
    if (!needsCrop(qA)) continue;
    const boxA = normalizeFigureBbox(qA.figure_bbox, 0);
    const pA = questionPageMap.get(qA);
    if (!boxA || !pA) continue;
    for (let j = i + 1; j < orderedAll.length; j += 1) {
      const qB = orderedAll[j];
      if (!needsCrop(qB)) continue;
      const boxB = normalizeFigureBbox(qB.figure_bbox, 0);
      const pB = questionPageMap.get(qB);
      if (!boxB || !pB || pA.pageNumber !== pB.pageNumber) continue;
      if (qA.shared_passage_id && qA.shared_passage_id === qB.shared_passage_id) continue;
      if (computeBoxIoU(boxA, boxB) <= 0.72) continue;

      const terA = territoryMap.get(qA);
      const terB = territoryMap.get(qB);
      const aOwns = Boolean(terA?.confident && boxCenterInsideTerritory(boxA, terA, 14));
      const bOwns = Boolean(terB?.confident && boxCenterInsideTerritory(boxB, terB, 14));
      if (aOwns && !bOwns) {
        delete qB.figure_bbox;
      } else if (bOwns && !aOwns) {
        delete qA.figure_bbox;
        break;
      }
    }
  }

  const canvasPromiseCache = new Map<number, Promise<HTMLCanvasElement | null>>();
  const getPageCanvas = (pageObj: RenderedExamPage): Promise<HTMLCanvasElement | null> => {
    const cached = canvasPromiseCache.get(pageObj.pageNumber);
    if (cached) return cached;

    const existing = pageObj.hiResCanvas;
    if (existing && existing.width >= 1900) {
      const ready = Promise.resolve(existing);
      canvasPromiseCache.set(pageObj.pageNumber, ready);
      return ready;
    }

    if (pageObj.loadHiResCanvas) {
      const upgraded = pageObj
        .loadHiResCanvas()
        .then((hiRes) => {
          if (hiRes && hiRes.width >= (existing?.width || 0)) {
            if (existing && existing !== hiRes) {
              existing.width = 0;
              existing.height = 0;
            }
            pageObj.hiResCanvas = hiRes;
            return hiRes;
          }
          return existing;
        })
        .catch(() => existing);
      canvasPromiseCache.set(pageObj.pageNumber, upgraded);
      return upgraded;
    }

    const fallback = Promise.resolve(existing);
    canvasPromiseCache.set(pageObj.pageNumber, fallback);
    return fallback;
  };

  // Kiểm tra hộp nằm sai hành lang câu hỏi OR câu hỏi nhắc rõ hình vẽ nhưng bị sót figure_bbox -> giải cứu từ PDF operators / pixel hành lang của đúng câu đó
  const pageAssignedBoxes = new Map<number, Array<[number, number, number, number]>>();
  for (const q of orderedAll) {
    if (!needsCrop(q)) continue;
    const pObj = questionPageMap.get(q);
    const box = normalizeFigureBbox(q.figure_bbox, 0);
    const ter = territoryMap.get(q);
    if (pObj && box && (!ter?.confident || boxCenterInsideTerritory(box, ter, 18))) {
      const list = pageAssignedBoxes.get(pObj.pageNumber) || [];
      list.push(box);
      pageAssignedBoxes.set(pObj.pageNumber, list);
    }
  }

  for (const q of orderedAll) {
    const pObj = questionPageMap.get(q);
    const ter = territoryMap.get(q);
    if (!pObj || !ter?.confident) continue;

    const rawBox = needsCrop(q) ? normalizeFigureBbox(q.figure_bbox, 0) : null;
    const wrongTerritory = Boolean(rawBox && !boxCenterInsideTerritory(rawBox, ter, 18));
    const missingVisualFigure =
      !q.figure_bbox &&
      !q.figure_url &&
      !q.figure_svg &&
      !hasQuestionTable(q.prompt) &&
      mentionsStandaloneVisualFigure(q.prompt);

    if (!wrongTerritory && !missingVisualFigure) continue;

    const assignedOnPage = pageAssignedBoxes.get(pObj.pageNumber) || [];
    const candidateFigs = pObj.operatorMeta?.detectedFigureBoxes || [];
    const unusedCandidate = candidateFigs.find((fb) => {
      if (!boxCenterInsideTerritory(fb, ter, 8)) return false;
      return !assignedOnPage.some((ab) => computeBoxIoU(fb, ab) >= 0.45);
    });

    if (unusedCandidate) {
      q.figure_bbox = [...unusedCandidate];
      q.figure_page = pObj.pageNumber;
      assignedOnPage.push(unusedCandidate);
      pageAssignedBoxes.set(pObj.pageNumber, assignedOnPage);
      continue;
    }

    const canvas = await getPageCanvas(pObj);
    if (canvas) {
      const firstOpt = q.options?.[0]?.text || q.statements?.[0]?.text || '';
      const barriers = enrichTextBarriersForQuestion(pObj.textLines, {
        prompt: q.prompt,
        firstOptionText: firstOpt,
        nextPrompt: nextPromptMap.get(q),
        figureBoxes: pObj.operatorMeta?.detectedFigureBoxes,
      });
      const recovered = recoverGraphicInTerritoryOnCanvas(
        canvas,
        [ter.topY, Math.max(20, ter.colX0), ter.bottomY, Math.min(980, ter.colX1)],
        assignedOnPage,
        barriers
      );
      if (recovered) {
        q.figure_bbox = recovered;
        q.figure_page = pObj.pageNumber;
        assignedOnPage.push(recovered);
        pageAssignedBoxes.set(pObj.pageNumber, assignedOnPage);
        continue;
      }
    }

    if (wrongTerritory) {
      // Hộp AI trỏ sang câu khác và bên trong hành lang câu này hoàn toàn không có hình -> xóa hộp sai để không cắt nhầm hình câu khác
      delete q.figure_bbox;
      delete q.figure_page;
    }
  }

  const targets: CropTarget[] = orderedAll.filter(needsCrop);
  if (targets.length === 0) return exam;

  onProgress?.(`Đang cắt ${targets.length} hình minh họa sắc nét từ trang đề gốc...`);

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
      figureBoxes: pageObj.operatorMeta?.detectedFigureBoxes,
    });
    const ter = territoryMap.get(q as CropTarget);
    const operatorAlignedBbox = reconcileQuestionBboxWithPdfOperators(
      rawNormalized,
      pageObj.operatorMeta?.detectedFigureBoxes,
      ter,
      peersOnPage,
      enrichedBarriers,
      Boolean(pageObj.operatorMeta?.isFullPageScanImage) || !pageObj.hasTextLayer
    );

    const corridorCtx = deriveCorridorContextForQuestion(
      enrichedBarriers,
      operatorAlignedBbox,
      {
        question_number: q.question_number,
        prompt: q.prompt,
        firstOptionText: firstOpt,
        nextPrompt: nextPromptMap.get(q),
      },
      ter
    );

    const refinedBbox = refineOrRecoverFigureBboxOnCanvas(
      pageCanvas,
      operatorAlignedBbox,
      peersOnPage,
      enrichedBarriers,
      corridorCtx
    );
    if (!refinedBbox) {
      // AI khoanh nhầm đúng dòng văn bản chữ (VD: "ọc sinh tại một trường") mà không có đồ thị -> bỏ hộp cắt lỗi
      const copy = { ...q };
      delete copy.figure_bbox;
      delete copy.figure_page;
      return copy;
    }

    const croppedFile = await cropFigureFromCanvas(
      pageCanvas,
      refinedBbox,
      `${prefix}-q${q.question_number || 1}.png`,
      {
        cleanEdges: true,
        hasTextLayer: Boolean(pageObj.hasTextLayer && (pageObj.textLines?.length || 0) > 0),
        textBarriers: enrichedBarriers,
      }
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
