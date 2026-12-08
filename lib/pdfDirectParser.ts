import type { FigureTextLineBarrier } from './figureCleanup';
import type { ExamSubject } from './subjects';
import type {
  DocumentSourceHint,
  EssayQuestionInput,
  ExamParseMode,
  MultipleChoiceQuestionInput,
  ParsedExamData,
  ShortAnswerQuestionInput,
  TrueFalseQuestionInput,
} from './types';

export type PdfNormBox = [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0..1000

export interface PdfOperatorSummary {
  inspected: boolean;
  isFullPageScanImage: boolean;
  hasInlineEquationImages: boolean;
  fractionBarCount: number;
  imageBoxes: PdfNormBox[];
  vectorBoxes: PdfNormBox[];
  detectedFigureBoxes: PdfNormBox[];
}

export interface PdfTextQualityMeta {
  nonSpaceChars: number;
  puaGlyphCount: number;
  verticalStackCount: number;
  hasAlignedTableGrid: boolean;
  baseFontHeight: number;
}

export interface ExamHeadingEntry {
  label: string;
  title?: string;
  y: number;
  isAnswerSection?: boolean;
}

export type PdfPageStrategyKind =
  | 'skip_empty_or_cover'
  | 'direct_local_answer_key'
  | 'direct_local_questions'
  | 'text_only_ai'
  | 'compact_vision_ai';

export interface PdfPageStrategyResult {
  strategy: PdfPageStrategyKind;
  reason: string;
  directExam?: ParsedExamData;
  figureCandidates?: PdfNormBox[];
}

export type PdfQuestionPart = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export interface ClassifyPdfPageInput {
  pageNumber: number;
  extractedText: string;
  hasTextLayer: boolean;
  textLines: FigureTextLineBarrier[];
  examHeadings: ExamHeadingEntry[];
  isAnswerSectionPage: boolean;
  operatorMeta?: PdfOperatorSummary;
  textQualityMeta?: PdfTextQualityMeta;
  parseMode: ExamParseMode;
  documentSourceHint: DocumentSourceHint;
  subject: ExamSubject;
  skipMissingSolve?: boolean;
  pureConvert?: boolean;
  hasCustomInstruction?: boolean;
  hasTrailingAnswerKey?: boolean;
  initialActivePart?: PdfQuestionPart | null;
  fallbackTitle?: string;
}

const QUESTION_START_RE = /^(?:Câu|Bài|Question)\s+(\d{1,3})\s*(?:[.:)]|\s+[-–]\s+)\s*(.*)$/i;
const STANDALONE_ROMAN_PART_RE = /^(?:PHẦN|Phần)\s+(I{1,3}|IV|[1-4])\.?$/i;
const PART_HEADER_RE =
  /^(?:(?:PHẦN|Phần)\s+(?:I{1,3}|IV|[1-4])\b.*|(?:A|B|C|D|I{1,3}|IV|[1-4])\.\s*(?:PHẦN\s*)?(?:TRẮC\s*NGHIỆM|CÂU\s*TRẮC\s*NGHIỆM|ĐÚNG\s*[-–/]?\s*SAI|TRẢ\s*LỜI\s*NGẮN|TỰ\s*LUẬN).*|(?:CÂU\s*TRẮC\s*NGHIỆM|TRẮC\s*NGHIỆM)\s+(?:NHIỀU\s*(?:PHƯƠNG\s*ÁN|LỰA\s*CHỌN)|ĐÚNG\s*[-–/]?\s*SAI|TRẢ\s*LỜI\s*NGẮN).*)/i;
const INLINE_CHOICE_TOKEN_RE = /(?:^|\s)([A-D])\s*\.\s+/g;
const INLINE_TF_TOKEN_RE = /(?:^|\s)([a-d])\s*\)(?:\s+|(?=[A-ZÀ-Ỹ\\"(]))/g;
const PHONETICS_UNDERLINE_CUE_RE =
  /underlined\s+part|differs\s+from\s+the\s+other\s+three\s+in\s+pronunciation|phần\s+gạch\s+chân|từ\s+có\s+phần\s+gạch\s+chân/i;
const COVER_OR_TOC_BANNER_RE =
  /mục\s*lục|tuyển\s*tập|bộ\s*\d+\s*đề|nhà\s*xuất\s*bản|tài\s*liệu\s*ôn\s*thi|chuyên\s*đề\s*bồi\s*dưỡng|lời\s*nói\s*đầu/i;
const FIGURE_REFERENCE_CUE_RE =
  /hình\s*(?:vẽ\s*)?(?:bên|dưới|sau|trên)|như\s*hình|đồ\s*thị|biểu\s*đồ|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|sơ\s*đồ|mô\s*tả\s*như\s*sau|như\s*sơ\s*đồ/i;
const COMPLEX_TABLE_OR_CHART_CUE_RE =
  /bảng\s*(?:số\s*liệu|thống\s*kê|tần\s*số|ghép\s*nhóm|sau\s*đây|dưới\s*đây)/i;
const SUSPICIOUS_EMPTY_MATH_RE =
  /(?:\blim\s*$|\b(?:lim|sin|cos|tan|cot|log|ln)\s*(?:=|\+|−|-)|=\s*$|[+\-*/=]\s*(?:\r?\n|$)|√\s*$|\u221A\s*$)/;

function cleanLineStr(s: string): string {
  return (s || '').replace(/\s+/g, ' ').trim();
}

function clamp01000(v: number): number {
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function boxesIntersectY(a: PdfNormBox, b: PdfNormBox, pad = 6): boolean {
  return a[0] - pad <= b[2] && a[2] + pad >= b[0];
}

function boxesIntersect(a: PdfNormBox, b: PdfNormBox, pad = 4): boolean {
  return (
    a[0] - pad <= b[2] &&
    a[2] + pad >= b[0] &&
    a[1] - pad <= b[3] &&
    a[3] + pad >= b[1]
  );
}

function isPureEmptyOrCoverPage(input: ClassifyPdfPageInput): boolean {
  const ops = input.operatorMeta;
  if (!ops?.inspected) {
    // Chỉ được phép kết luận trang trống/bìa khi đã đọc đủ operator ảnh/vector của trang PDF
    return false;
  }

  const nonSpace = input.extractedText.replace(/\s+/g, '');
  const hasRealFigures =
    ops.isFullPageScanImage ||
    ops.imageBoxes.length > 0 ||
    ops.vectorBoxes.length > 0;
  if (hasRealFigures) {
    return false;
  }

  const hasAnyQ =
    input.textLines.some((l) => QUESTION_START_RE.test(cleanLineStr(l.text))) ||
    /(?:^|\n)\s*(?:Câu|Bài|Question|PHẦN)\s+(?:\d+|I{1,3}|IV)\b/i.test(input.extractedText);
  if (hasAnyQ) {
    return false;
  }

  if (nonSpace.length < 18) {
    return true;
  }

  const isEarlyCoverOrTocPage =
    input.pageNumber <= 1 ||
    (input.pageNumber === 2 &&
      nonSpace.length < 240 &&
      /^(?:\s)*(?:MỤC\s*LỤC|LỜI\s*NÓI\s*ĐẦU)/im.test(input.extractedText));

  if (
    isEarlyCoverOrTocPage &&
    nonSpace.length < 650 &&
    !input.isAnswerSectionPage &&
    COVER_OR_TOC_BANNER_RE.test(input.extractedText)
  ) {
    const hasAnyOpt = /(?:^|\s)A\s*\.\s+\S[\s\S]{1,120}\sB\s*\.\s+\S/.test(input.extractedText);
    if (!hasAnyOpt) {
      return true;
    }
  }

  return false;
}

function detectCurrentPartFromLine(
  lineText: string
): 'multiple_choice' | 'true_false' | 'short_answer' | 'essay' | null {
  const t = cleanLineStr(lineText).toLowerCase();
  if (!t) return null;
  if (/^(?:phần|a\.|b\.|c\.|i+\.)?\s*(?:phần\s*)?(?:i|1)?\s*[.:]?\s*.*(?:nhiều\s*(?:phương\s*án\s*)?lựa\s*chọn|trắc\s*nghiệm\s*khách\s*quan|khoanh\s*tròn)/i.test(t)) {
    return 'multiple_choice';
  }
  if (/^(?:phần|b\.|c\.|i+\.)?\s*(?:phần\s*)?(?:ii|2)?\s*[.:]?\s*.*(?:đúng\s*[-–/]?\s*sai)/i.test(t)) {
    return 'true_false';
  }
  if (/^(?:phần|c\.|d\.|i+\.)?\s*(?:phần\s*)?(?:iii|3)?\s*[.:]?\s*.*(?:trả\s*lời\s*ngắn)/i.test(t)) {
    return 'short_answer';
  }
  if (/^(?:phần|b\.|d\.|iv\.|i+\.)?\s*(?:phần\s*)?(?:iv|2|4)?\s*[.:]?\s*.*(?:tự\s*luận|phần\s*viết)/i.test(t)) {
    return 'essay';
  }
  return null;
}

function splitInlineChoices(text: string): Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string }> | null {
  const normalized = cleanLineStr(text);
  const matches: Array<{ label: 'A' | 'B' | 'C' | 'D'; idx: number; contentStart: number }> = [];
  INLINE_CHOICE_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_CHOICE_TOKEN_RE.exec(normalized)) !== null) {
    const label = m[1] as 'A' | 'B' | 'C' | 'D';
    matches.push({
      label,
      idx: m.index,
      contentStart: m.index + m[0].length,
    });
  }
  if (matches.length === 0) return null;

  const out: Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].contentStart;
    const end = i + 1 < matches.length ? matches[i + 1].idx : normalized.length;
    const val = normalized.slice(start, end).trim();
    out.push({ label: matches[i].label, text: val });
  }
  return out;
}

function splitInlineTfStatements(
  text: string
): Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string }> | null {
  const normalized = cleanLineStr(text);
  const matches: Array<{ label: 'a' | 'b' | 'c' | 'd'; idx: number; contentStart: number }> = [];
  INLINE_TF_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_TF_TOKEN_RE.exec(normalized)) !== null) {
    const label = m[1] as 'a' | 'b' | 'c' | 'd';
    matches.push({
      label,
      idx: m.index,
      contentStart: m.index + m[0].length,
    });
  }
  if (matches.length === 0) return null;

  const out: Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].contentStart;
    const end = i + 1 < matches.length ? matches[i + 1].idx : normalized.length;
    const val = normalized.slice(start, end).trim();
    out.push({ label: matches[i].label, text: val });
  }
  return out;
}

/**
 * Thử bóc tách trang Bảng đáp án / Đáp án chi tiết trực tiếp từ lớp văn bản PDF (0 AI).
 */
export function tryParseAnswerKeyPageDirectly(params: {
  pageNumber: number;
  extractedText: string;
  textLines: FigureTextLineBarrier[];
  examHeadings: ExamHeadingEntry[];
  subject: ExamSubject;
  fallbackTitle?: string;
}): ParsedExamData | null {
  const rawText = (params.extractedText || '').trim();
  if (!rawText) return null;

  // Trang chứa văn bản giải chi tiết dài có công thức phức tạp thì nhường AI xử lý nếu không phải bảng key gọn
  const lines = params.textLines.length > 0
    ? [...params.textLines].sort((a, b) => a.bbox[0] - b.bbox[0])
    : rawText.split(/\r?\n/).map((t, idx) => ({
        text: t,
        bbox: [idx * 25, 50, idx * 25 + 18, 950] as PdfNormBox,
      }));

  // Nếu trên trang có cả đề bài câu hỏi thực sự lẫn bảng đáp án ở cuối trang -> không chỉ bóc key kẻo sót câu hỏi
  const hasFullQuestionPromptOnPage = lines.some((ln) => {
    const t = cleanLineStr(ln.text);
    const m = t.match(QUESTION_START_RE);
    if (!m) return false;
    const body = (m[2] || '').trim();
    if (body.length < 18) return false;
    if (/^(?:[A-D]\b|[ĐS]\b|Đúng|Sai|Chọn\s+[A-D]|Đáp\s*án|Lời\s*giải|Ta\s+có|[-+]?\d+(?:[.,]\d+)?\s*$)/i.test(body)) {
      return false;
    }
    return true;
  });
  if (hasFullQuestionPromptOnPage) {
    return null;
  }

  // Nếu trang chứa LỜI GIẢI CHI TIẾT / HƯỚNG DẪN CHẤM TỰ LUẬN (có lập luận/công thức giải chứ không chỉ bảng key A/B/C/D ngắn gọn)
  // -> BẮT BUỘC nhường AI để bóc trọn vẹn 100% lời giải chi tiết từng câu + đáp án thay vì xóa lời giải!
  const solutionNarrativeCueRe =
    /(?:Ta\s+có|Suy\s+ra|Do\s+đó|Khi\s+đó|Từ\s+(?:đó|đồ\s+thị|bảng\s+biến\s+thiên|giả\s+thiết)|Vậy\s+|Phương\s+pháp|ĐKXĐ|Điều\s+kiện|Xét\s+(?:hàm|phương\s+trình|tam\s+giác|hình)|Thay\s+vào|Áp\s+dụng|\\frac|\\int|\\sum|\\sqrt)/i;
  let detailedSolutionLineCount = 0;
  for (const ln of lines) {
    const t = cleanLineStr(ln.text);
    if (!t || t.length < 28) continue;
    if (/^(?:BẢNG\s*ĐÁP\s*ÁN|HƯỚNG\s*DẪN|LỜI\s*GIẢI|PHẦN\s+[IVX]|MÃ\s*ĐỀ)/i.test(t) && !solutionNarrativeCueRe.test(t)) {
      continue;
    }
    if (
      solutionNarrativeCueRe.test(t) ||
      (/[=<>≤≥]/.test(t) && t.length >= 34) ||
      /(?:[a-d]\)\s*(?:Đúng|Sai)[\s.,:;].{12,})/i.test(t)
    ) {
      detailedSolutionLineCount += 1;
    }
  }
  const hasEssayAnswerHeader = /(?:^|\n|\s)(?:PHẦN\s*(?:IV|2)\b.*Tự\s*luận|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)\s*(?:CHI\s*TIẾT|TỰ\s*LUẬN)|Tự\s*luận)\b/i.test(
    rawText
  );
  if (detailedSolutionLineCount >= 2 || (hasEssayAnswerHeader && detailedSolutionLineCount >= 1)) {
    return null;
  }

  const mc: MultipleChoiceQuestionInput[] = [];
  const tf: TrueFalseQuestionInput[] = [];
  const sa: ShortAnswerQuestionInput[] = [];
  const essay: EssayQuestionInput[] = [];

  let activeSection: 'mc' | 'tf' | 'sa' | 'es' = 'mc';
  let activeExamLabel = params.examHeadings.find((h) => h.y <= 220)?.label || '';
  let activeExamTitle = params.examHeadings.find((h) => h.y <= 220)?.title || '';

  const seenMc = new Set<string>();
  const seenTf = new Set<string>();
  const seenSa = new Set<string>();

  for (const line of lines) {
    const t = cleanLineStr(line.text);
    if (!t) continue;

    if (
      /^(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?$/i.test(t) ||
      (line.bbox[0] >= 885 && /(?:Trang|Page)\s+\d+/i.test(t))
    ) {
      continue;
    }

    const headingHit = params.examHeadings.find((h) => Math.abs(h.y - line.bbox[0]) <= 12);
    if (headingHit && headingHit.label) {
      activeExamLabel = headingHit.label;
      if (headingHit.title) activeExamTitle = headingHit.title;
    }

    const detectedPart = detectCurrentPartFromLine(t);
    if (detectedPart === 'multiple_choice') activeSection = 'mc';
    else if (detectedPart === 'true_false') activeSection = 'tf';
    else if (detectedPart === 'short_answer') activeSection = 'sa';
    else if (detectedPart === 'essay') activeSection = 'es';

    // Bắt pattern Đúng/Sai: "1a-Đ 1b-S 1c-Đ 1d-Đ" hoặc "Câu 1: Đ, S, Đ, Đ" hoặc "1. ĐSĐS"
    const tfCompactRe = /(?:^|\s)(\d{1,2})\s*[.:]?\s*([ĐDS]{4})\b/gi;
    let tfMatch: RegExpExecArray | null;
    let matchedTfOnLine = false;
    while ((tfMatch = tfCompactRe.exec(t)) !== null) {
      const qNum = Number(tfMatch[1]);
      const seq = tfMatch[2].toUpperCase();
      if (qNum >= 1 && qNum <= 60 && /^[ĐDS]{4}$/.test(seq)) {
        const dedup = `${activeExamLabel}::${qNum}`;
        if (!seenTf.has(dedup)) {
          seenTf.add(dedup);
          const labels = ['a', 'b', 'c', 'd'] as const;
          tf.push({
            question_number: qNum,
            points: 1.0,
            prompt: `[ĐÁP ÁN] Câu ${qNum}`,
            answer_source: 'file',
            statements: labels.map((lbl, idx) => ({
              label: lbl,
              text: `[ĐÁP ÁN] Ý ${lbl}`,
              is_true: seq[idx] === 'Đ' || seq[idx] === 'D',
            })),
            explanation: '',
            ...(activeExamLabel ? { exam_label: activeExamLabel } : {}),
            ...(activeExamTitle ? { exam_title: activeExamTitle } : {}),
          });
          matchedTfOnLine = true;
        }
      }
    }
    if (matchedTfOnLine) continue;

    // Bắt pattern Đúng/Sai dạng "Câu 1: a) Đúng, b) Sai, c) Đúng, d) Sai"
    const tfVerboseMatch = t.match(
      /(?:Câu|Bài)?\s*(\d{1,2})\s*[:.]?\s*a\s*[):.-]?\s*(Đúng|Sai|Đ|S)[\s,;]+b\s*[):.-]?\s*(Đúng|Sai|Đ|S)[\s,;]+c\s*[):.-]?\s*(Đúng|Sai|Đ|S)[\s,;]+d\s*[):.-]?\s*(Đúng|Sai|Đ|S)/i
    );
    if (tfVerboseMatch) {
      const qNum = Number(tfVerboseMatch[1]);
      const vals = [tfVerboseMatch[2], tfVerboseMatch[3], tfVerboseMatch[4], tfVerboseMatch[5]];
      const dedup = `${activeExamLabel}::${qNum}`;
      if (qNum >= 1 && qNum <= 60 && !seenTf.has(dedup)) {
        seenTf.add(dedup);
        const labels = ['a', 'b', 'c', 'd'] as const;
        tf.push({
          question_number: qNum,
          points: 1.0,
          prompt: `[ĐÁP ÁN] Câu ${qNum}`,
          answer_source: 'file',
          statements: labels.map((lbl, idx) => ({
            label: lbl,
            text: `[ĐÁP ÁN] Ý ${lbl}`,
            is_true: /^đ/i.test(vals[idx]),
          })),
          explanation: '',
          ...(activeExamLabel ? { exam_label: activeExamLabel } : {}),
          ...(activeExamTitle ? { exam_title: activeExamTitle } : {}),
        });
        continue;
      }
    }

    // Bắt pattern TNKQ dạng "1.A 2.B 3.C" hoặc "Câu 1: A"
    const mcPairs = Array.from(
      t.matchAll(/(?:^|\s)(?:Câu\s*)?(\d{1,2})\s*[.:-]\s*([A-D])(?=\s|$|,|;)/gi)
    );
    if (mcPairs.length >= 1 && (activeSection === 'mc' || mcPairs.length >= 2)) {
      for (const m of mcPairs) {
        const qNum = Number(m[1]);
        const ans = m[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
        const dedup = `${activeExamLabel}::${qNum}`;
        if (qNum >= 1 && qNum <= 100 && !seenMc.has(dedup)) {
          seenMc.add(dedup);
          mc.push({
            question_number: qNum,
            points: 0.25,
            prompt: `[ĐÁP ÁN] Câu ${qNum}`,
            answer_source: 'file',
            options: [
              { label: 'A', text: 'A' },
              { label: 'B', text: 'B' },
              { label: 'C', text: 'C' },
              { label: 'D', text: 'D' },
            ],
            correct_answer: ans,
            explanation: '',
            ...(activeExamLabel ? { exam_label: activeExamLabel } : {}),
            ...(activeExamTitle ? { exam_title: activeExamTitle } : {}),
          });
        }
      }
      continue;
    }

    // Bắt pattern Trả lời ngắn trong phần III: "Câu 1: 12,5" hoặc "1. -4.2"
    if (activeSection === 'sa') {
      const saPairs = Array.from(
        t.matchAll(/(?:^|\s)(?:Câu\s*)?(\d{1,2})\s*[.:-]\s*([-+]?\d+(?:[.,]\d+)?)(?=\s|$|;)/gi)
      );
      for (const m of saPairs) {
        const qNum = Number(m[1]);
        const ansVal = m[2].trim();
        const dedup = `${activeExamLabel}::${qNum}`;
        if (qNum >= 1 && qNum <= 30 && ansVal && !seenSa.has(dedup)) {
          seenSa.add(dedup);
          sa.push({
            question_number: qNum,
            points: 0.5,
            prompt: `[ĐÁP ÁN] Câu ${qNum}`,
            answer_source: 'file',
            correct_answer: ansVal,
            accepted_variants: [],
            explanation: '',
            ...(activeExamLabel ? { exam_label: activeExamLabel } : {}),
            ...(activeExamTitle ? { exam_title: activeExamTitle } : {}),
          });
        }
      }
    }
  }

  const totalExtracted = mc.length + tf.length + sa.length + essay.length;
  if (totalExtracted < 4) {
    return null;
  }

  return {
    title: params.fallbackTitle || 'Đề thi trích xuất trực tiếp từ PDF',
    description: `Trích xuất bảng đáp án trực tiếp từ PDF (Trang ${params.pageNumber})`,
    subject: params.subject,
    parse_mode: 'extract_with_answers',
    multiple_choice: mc,
    true_false: tf,
    short_answer: sa,
    essay,
  };
}

function detectTwoLinePartHeader(
  lineText: string,
  nextLineText?: string
): { part: PdfQuestionPart; headingText: string; consumedNext: boolean } | null {
  const cur = cleanLineStr(lineText);
  const direct = detectCurrentPartFromLine(cur);
  if (direct) {
    return { part: direct, headingText: cur, consumedNext: false };
  }
  if (nextLineText && STANDALONE_ROMAN_PART_RE.test(cur)) {
    const nxt = cleanLineStr(nextLineText);
    const combined = `${cur} ${nxt}`.trim();
    const mergedPart = detectCurrentPartFromLine(combined);
    if (mergedPart) {
      return { part: mergedPart, headingText: combined, consumedNext: true };
    }
  }
  return null;
}

export function extractPartHeadingsFromTextLines(
  textLines: FigureTextLineBarrier[] | undefined
): NonNullable<ParsedExamData['part_headings']> {
  const headings: NonNullable<ParsedExamData['part_headings']> = {};
  const lines = textLines || [];
  for (let i = 0; i < lines.length; i += 1) {
    const t = cleanLineStr(lines[i]?.text || '');
    if (!t || t.length > 140) continue;
    const nextT = i + 1 < lines.length ? cleanLineStr(lines[i + 1]?.text || '') : '';
    const isHeaderCandidate =
      PART_HEADER_RE.test(t) ||
      STANDALONE_ROMAN_PART_RE.test(t) ||
      /^(?:I{1,3}|IV|[A-D])\.\s*(?:TRẮC\s*NGHIỆM|TỰ\s*LUẬN|ĐỌC\s*HIỂU|LÀM\s*VĂN|PHONETICS|READING|WRITING|USE\s*OF\s*ENGLISH)/i.test(
        t
      );
    if (!isHeaderCandidate) continue;
    const hit = detectTwoLinePartHeader(t, nextT);
    if (hit && !headings[hit.part]) {
      headings[hit.part] = hit.headingText;
      if (hit.consumedNext) i += 1;
    }
  }
  return headings;
}

/**
 * Suy ra Phần/Mục hiện hành ở cuối trang PDF (theo đúng thứ tự đọc 1 hoặc 2 cột)
 * để truyền ngữ cảnh nối tiếp sang trang tiếp theo (tránh rớt phần III/IV khi sang trang mới).
 */
export function detectEndingActivePartFromTextLines(
  textLines: FigureTextLineBarrier[] | undefined,
  initialPart?: PdfQuestionPart | null
): PdfQuestionPart | null {
  const raw = textLines || [];
  let activePart: PdfQuestionPart | null = initialPart ?? null;
  if (raw.length === 0) return activePart;

  const twoColSplitX = detectSimpleTwoColumnSplitX(raw);
  const ordered = [...raw].sort((a, b) => {
    if (twoColSplitX !== null) {
      const colA = (a.bbox[1] + a.bbox[3]) / 2 <= twoColSplitX ? 0 : 1;
      const colB = (b.bbox[1] + b.bbox[3]) / 2 <= twoColSplitX ? 0 : 1;
      const crossA = a.bbox[1] < twoColSplitX - 35 && a.bbox[3] > twoColSplitX + 35;
      const crossB = b.bbox[1] < twoColSplitX - 35 && b.bbox[3] > twoColSplitX + 35;
      if (crossA && !crossB && a.bbox[0] < b.bbox[0]) return -1;
      if (!crossA && crossB && b.bbox[0] < a.bbox[0]) return 1;
      if (!crossA && !crossB && colA !== colB) return colA - colB;
    }
    return a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1];
  });

  let sawQuestionSinceHeader = false;
  let blockHasMcTokens = 0;
  let blockHasTfTokens = 0;

  for (let i = 0; i < ordered.length; i += 1) {
    const t = cleanLineStr(ordered[i]?.text || '');
    if (!t) continue;
    const nextT = i + 1 < ordered.length ? cleanLineStr(ordered[i + 1]?.text || '') : '';
    if (
      PART_HEADER_RE.test(t) ||
      STANDALONE_ROMAN_PART_RE.test(t) ||
      /^(?:I{1,3}|IV|[A-D])\.\s*(?:TRẮC\s*NGHIỆM|TỰ\s*LUẬN|ĐỌC\s*HIỂU|LÀM\s*VĂN)/i.test(t)
    ) {
      const hit = detectTwoLinePartHeader(t, nextT);
      if (hit) {
        activePart = hit.part;
        sawQuestionSinceHeader = false;
        blockHasMcTokens = 0;
        blockHasTfTokens = 0;
        if (hit.consumedNext) i += 1;
        continue;
      }
    }
    if (QUESTION_START_RE.test(t)) {
      sawQuestionSinceHeader = true;
      blockHasMcTokens = 0;
      blockHasTfTokens = 0;
      continue;
    }
    if (sawQuestionSinceHeader || activePart === null) {
      const mcTok = splitInlineChoices(t);
      if (mcTok) blockHasMcTokens += mcTok.length;
      const tfTok = splitInlineTfStatements(t);
      if (tfTok) blockHasTfTokens += tfTok.length;
      if (activePart === null) {
        if (blockHasMcTokens >= 3) activePart = 'multiple_choice';
        else if (blockHasTfTokens >= 3) activePart = 'true_false';
      }
    }
  }
  return activePart;
}

function detectSimpleTwoColumnSplitX(lines: FigureTextLineBarrier[]): number | null {
  const body = lines.filter((l) => l.bbox[0] >= 75 && l.bbox[2] <= 945 && l.bbox[2] - l.bbox[0] <= 65);
  if (body.length < 8) return null;
  const leftOnly = body.filter((l) => l.bbox[3] <= 492 && l.bbox[3] - l.bbox[1] >= 55);
  const rightOnly = body.filter((l) => l.bbox[1] >= 505 && l.bbox[3] - l.bbox[1] >= 55);
  if (leftOnly.length < 4 || rightOnly.length < 4) return null;
  const maxL = Math.max(...leftOnly.map((l) => l.bbox[3]));
  const minR = Math.min(...rightOnly.map((l) => l.bbox[1]));
  if (minR - maxL < 14) return null;
  const leftQs = leftOnly.filter((l) => QUESTION_START_RE.test(cleanLineStr(l.text)));
  const rightQs = rightOnly.filter((l) => QUESTION_START_RE.test(cleanLineStr(l.text)));
  const crossing = body.filter((l) => l.bbox[1] < 445 && l.bbox[3] > 555);
  if ((leftQs.length >= 1 && rightQs.length >= 1) || (leftOnly.length >= 6 && rightOnly.length >= 6 && crossing.length <= 2)) {
    return Math.round(Math.max(455, Math.min(545, (maxL + minR) / 2)));
  }
  return null;
}

/**
 * Thử bóc tách câu hỏi đầy đủ trực tiếp từ trang PDF có lớp văn bản sạch (không qua AI).
 * Chỉ trả về kết quả khi 100% câu hỏi, phương án và hình minh họa được nhận diện trọn vẹn và an toàn.
 */
export function tryParseDigitalPdfPageDirectly(params: {
  pageNumber: number;
  extractedText: string;
  textLines: FigureTextLineBarrier[];
  examHeadings: ExamHeadingEntry[];
  operatorMeta?: PdfOperatorSummary;
  subject: ExamSubject;
  fallbackTitle?: string;
  pureConvert?: boolean;
  initialActivePart?: PdfQuestionPart | null;
}): ParsedExamData | null {
  const rawTextLines = params.textLines || [];
  if (rawTextLines.length === 0) return null;

  const twoColSplitX = detectSimpleTwoColumnSplitX(rawTextLines);
  const orderedLines = [...rawTextLines].sort((a, b) => {
    if (twoColSplitX !== null) {
      const colA = (a.bbox[1] + a.bbox[3]) / 2 <= twoColSplitX ? 0 : 1;
      const colB = (b.bbox[1] + b.bbox[3]) / 2 <= twoColSplitX ? 0 : 1;
      const crossA = a.bbox[1] < twoColSplitX - 35 && a.bbox[3] > twoColSplitX + 35;
      const crossB = b.bbox[1] < twoColSplitX - 35 && b.bbox[3] > twoColSplitX + 35;
      if (crossA && !crossB && a.bbox[0] < b.bbox[0]) return -1;
      if (!crossA && crossB && b.bbox[0] < a.bbox[0]) return 1;
      if (!crossA && !crossB && colA !== colB) return colA - colB;
    }
    return a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1];
  });

  // Bỏ qua các nhãn/tọa độ rời rạc nhỏ nằm gọn bên trong hình ảnh/đồ thị đã phát hiện từ PDF operators
  const candidateFigs = params.operatorMeta?.detectedFigureBoxes || [];
  const filteredLines = orderedLines.filter((line) => {
    const t = cleanLineStr(line.text);
    if (!t) return false;
    if (QUESTION_START_RE.test(t) || PART_HEADER_RE.test(t)) return true;
    const isShortNonProse = t.length <= 24 && !/[?:.!]$/.test(t);
    if (!isShortNonProse) return true;
    const cy = (line.bbox[0] + line.bbox[2]) / 2;
    const cx = (line.bbox[1] + line.bbox[3]) / 2;
    const insideFig = candidateFigs.some(
      (b) => cy >= b[0] - 4 && cy <= b[2] + 4 && cx >= b[1] - 4 && cx <= b[3] + 4
    );
    return !insideFig;
  });

  // Gom các dòng thuộc câu hỏi liên tiếp trên trang
  interface RawBlock {
    questionNumber: number;
    partHint: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay' | null;
    examLabel: string;
    examTitle: string;
    sharedPassage?: string;
    sharedPassageTitle?: string;
    sharedPassageId?: string;
    startY: number;
    endY: number;
    col: 0 | 1 | -1;
    lines: Array<{ text: string; bbox: PdfNormBox }>;
  }

  let activePart: PdfQuestionPart | null = params.initialActivePart ?? null;
  let activeExamLabel = '';
  let activeExamTitle = '';
  let activeSharedPassage = '';
  let activeSharedTitle = '';
  let activeSharedId = '';
  let passageCounter = 0;
  const partHeadings = extractPartHeadingsFromTextLines(rawTextLines);

  const blocks: RawBlock[] = [];
  let currentBlock: RawBlock | null = null;
  let orphanLinesBeforeFirstQ: string[] = [];

  for (let i = 0; i < filteredLines.length; i += 1) {
    const line = filteredLines[i];
    const t = cleanLineStr(line.text);
    if (!t) continue;

    // Bỏ qua chân trang / tiêu đề trang chạy lặp (VD: "Trang 1/10", "Mã đề 101 - Trang 2/4", "Trang 2 - Mã đề 101")
    const isFooterOrContinuationMarker =
      /^(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?$/i.test(t) ||
      (line.bbox[0] >= 885 && /(?:Trang|Page)\s+\d+/i.test(t)) ||
      /^(?:Trang|Page)\s+[2-9]\d*(?:\s*\/\s*\d+)?\s*[-–—|]\s*(?:MÃ\s*ĐỀ|ĐỀ)/i.test(t) ||
      /^(?:MÃ\s*ĐỀ(?:\s*THI)?\s*[:#\-]?\s*[A-Z0-9-]+)\s*[-–—|]\s*(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?$/i.test(t);
    if (isFooterOrContinuationMarker) {
      // Nếu là dòng Trang 1 trên đầu trang có nhãn Mã đề mới, vẫn cập nhật activeExamLabel trước khi bỏ qua text
      const topPage1Hit =
        line.bbox[0] < 885
          ? params.examHeadings.find((h) => !h.isAnswerSection && Math.abs(h.y - line.bbox[0]) <= 12)
          : undefined;
      if (topPage1Hit) {
        activeExamLabel = topPage1Hit.label;
        if (topPage1Hit.title) activeExamTitle = topPage1Hit.title;
      }
      continue;
    }

    const headingHit = params.examHeadings.find((h) => Math.abs(h.y - line.bbox[0]) <= 12);
    if (headingHit && !headingHit.isAnswerSection) {
      activeExamLabel = headingHit.label;
      if (headingHit.title) activeExamTitle = headingHit.title;
      activeSharedPassage = '';
      activeSharedTitle = '';
      activeSharedId = '';
      continue;
    }

    if (PART_HEADER_RE.test(t) || STANDALONE_ROMAN_PART_RE.test(t)) {
      const nextT =
        i + 1 < filteredLines.length ? cleanLineStr(filteredLines[i + 1]?.text || '') : '';
      const hit = detectTwoLinePartHeader(t, nextT);
      if (hit) {
        activePart = hit.part;
        if (!partHeadings[hit.part]) partHeadings[hit.part] = hit.headingText;
        if (hit.consumedNext) i += 1;
      } else {
        const pHint = detectCurrentPartFromLine(t);
        if (pHint) {
          activePart = pHint;
          if (!partHeadings[pHint]) partHeadings[pHint] = t;
        }
      }
      continue;
    }

    const qMatch = t.match(QUESTION_START_RE);
    if (qMatch) {
      if (currentBlock) {
        blocks.push(currentBlock);
      } else if (orphanLinesBeforeFirstQ.length > 0) {
        const joinedOrphan = orphanLinesBeforeFirstQ.join('\n').trim();
        const looksLikePassageLead =
          /(?:Read\s+the\s+following\s+(?:passage|advertisement|announcement|leaflet)|Đọc\s+(?:văn\s*bản|đoạn\s*(?:văn|trích))|Dựa\s+vào\s+(?:thông\s*tin|đoạn\s*tư\s*liệu|bảng\s*số\s*liệu))/i.test(
            joinedOrphan
          ) && joinedOrphan.length >= 80;
        const looksLikeBannerMeta =
          /^(?:SỞ\s+GD|BỘ\s+GD|UBND|TRƯỜNG\s+|PHÒNG\s+GD|KỲ\s+THI|ĐỀ\s+(?:THI|KIỂM\s+TRA|CHÍNH\s+THỨC|MINH\s+HỌA|THAM\s+KHẢO|ÔN\s+TẬP)|MÔN\s*[: ]|THỜI\s+GIAN\s+LÀM\s+BÀI|HỌ\s*(?:VÀ)?\s*TÊN|SỐ\s+BÁO\s+DANH|MÃ\s+ĐỀ)/i.test(
            joinedOrphan
          );
        if (looksLikePassageLead) {
          passageCounter += 1;
          activeSharedId = `pdf-p${params.pageNumber}-pass-${passageCounter}`;
          activeSharedTitle = orphanLinesBeforeFirstQ[0].slice(0, 140);
          activeSharedPassage = joinedOrphan;
        } else if (params.pageNumber >= 2 && !looksLikeBannerMeta && joinedOrphan.length >= 20) {
          // Có đoạn văn/câu bị vắt từ trang trước sang trước Câu 1 trên trang này -> nhường AI nối chuẩn ngữ cảnh
          return null;
        }
        orphanLinesBeforeFirstQ = [];
      }

      const qNum = Number(qMatch[1]);
      const rest = (qMatch[2] || '').trim();
      const col: 0 | 1 | -1 =
        twoColSplitX === null
          ? -1
          : (line.bbox[1] + line.bbox[3]) / 2 <= twoColSplitX
          ? 0
          : 1;
      currentBlock = {
        questionNumber: qNum,
        partHint: activePart,
        examLabel: activeExamLabel,
        examTitle: activeExamTitle,
        ...(activeSharedPassage
          ? {
              sharedPassage: activeSharedPassage,
              sharedPassageTitle: activeSharedTitle,
              sharedPassageId: activeSharedId,
            }
          : {}),
        startY: line.bbox[0],
        endY: line.bbox[2],
        col,
        lines: rest ? [{ text: rest, bbox: line.bbox }] : [],
      };
      continue;
    }

    if (currentBlock) {
      // Nếu xuất hiện đoạn ngữ liệu đọc hiểu mới sau một câu, dừng chế độ direct để AI gom shared_passage an toàn
      if (
        /^(?:Read\s+the\s+following\s+(?:passage|advertisement|announcement|leaflet)|Đọc\s+(?:đoạn|văn\s*bản)\s*(?:sau|dưới))/i.test(
          t
        )
      ) {
        return null;
      }
      currentBlock.lines.push({ text: t, bbox: line.bbox });
      currentBlock.endY = Math.max(currentBlock.endY, line.bbox[2]);
    } else {
      orphanLinesBeforeFirstQ.push(t);
    }
  }
  if (currentBlock) {
    blocks.push(currentBlock);
  }

  if (blocks.length === 0) return null;

  const mc: MultipleChoiceQuestionInput[] = [];
  const tf: TrueFalseQuestionInput[] = [];
  const sa: ShortAnswerQuestionInput[] = [];
  const essay: EssayQuestionInput[] = [];

  const assignedFigureBoxes = new Set<number>();

  for (let bIdx = 0; bIdx < blocks.length; bIdx += 1) {
    const blk = blocks[bIdx];
    const nextInSameCol = blocks.find(
      (b, idx) => idx > bIdx && (twoColSplitX === null || b.col === blk.col || b.col === -1)
    );
    const nextStartY = nextInSameCol && nextInSameCol.startY > blk.startY ? nextInSameCol.startY : 985;
    const rawJoined = blk.lines.map((l) => l.text).join('\n');

    if (SUSPICIOUS_EMPTY_MATH_RE.test(rawJoined)) {
      return null;
    }

    // Phân loại phần + bóc prompt / options / statements
    const mcOptionsMap = new Map<'A' | 'B' | 'C' | 'D', string>();
    const tfStatementsMap = new Map<'a' | 'b' | 'c' | 'd', string>();
    const stemLines: Array<{ text: string; bbox: PdfNormBox }> = [];

    let inOptionsArea = false;
    let inTfArea = false;
    let lastMcLabel: 'A' | 'B' | 'C' | 'D' | null = null;
    let lastTfLabel: 'a' | 'b' | 'c' | 'd' | null = null;

    for (const ln of blk.lines) {
      const lineTxt = ln.text;
      const inlineMc = splitInlineChoices(lineTxt);
      const startsWithMc = /^[A-D]\s*\.\s+/.test(lineTxt);
      const inlineTf = splitInlineTfStatements(lineTxt);
      const startsWithTf = /^[a-d]\s*\)(?:\s+|(?=[A-ZÀ-Ỹ\\"(]))/.test(lineTxt);

      if (
        blk.partHint !== 'true_false' &&
        (startsWithMc || (inlineMc && (inOptionsArea || inlineMc.length >= 2)))
      ) {
        inOptionsArea = true;
        const firstTokPos = lineTxt.search(/(?:^|\s)[A-D]\s*\.\s+/);
        if (firstTokPos > 0) {
          const pre = lineTxt.slice(0, firstTokPos).trim();
          if (pre && !lastMcLabel) {
            stemLines.push({ text: pre, bbox: ln.bbox });
          }
        }
        const chunks = inlineMc || [];
        for (const ch of chunks) {
          mcOptionsMap.set(ch.label, ch.text);
          lastMcLabel = ch.label;
        }
        continue;
      }

      if (
        blk.partHint !== 'multiple_choice' &&
        blk.partHint !== 'essay' &&
        blk.partHint !== 'short_answer' &&
        (startsWithTf || (inlineTf && (inTfArea || inlineTf.length >= 2)))
      ) {
        inTfArea = true;
        const firstTokPos = lineTxt.search(/(?:^|\s)[a-d]\s*\)(?:\s+|(?=[A-ZÀ-Ỹ\\"(]))/);
        if (firstTokPos > 0) {
          const pre = lineTxt.slice(0, firstTokPos).trim();
          if (pre && !lastTfLabel) {
            stemLines.push({ text: pre, bbox: ln.bbox });
          }
        }
        const chunks = inlineTf || [];
        for (const ch of chunks) {
          tfStatementsMap.set(ch.label, ch.text);
          lastTfLabel = ch.label;
        }
        continue;
      }

      if (inOptionsArea && lastMcLabel) {
        mcOptionsMap.set(lastMcLabel, `${mcOptionsMap.get(lastMcLabel) || ''} ${lineTxt}`.trim());
      } else if (inTfArea && lastTfLabel) {
        tfStatementsMap.set(
          lastTfLabel,
          `${tfStatementsMap.get(lastTfLabel) || ''} ${lineTxt}`.trim()
        );
      } else {
        stemLines.push(ln);
      }
    }

    const promptText = stemLines.map((l) => l.text).join('\n').trim();
    if (promptText.length < 6) {
      return null;
    }
    if (PHONETICS_UNDERLINE_CUE_RE.test(promptText)) {
      // Câu phát âm Tiếng Anh cần thị giác để đọc phần gạch chân <u>...</u>
      return null;
    }

    // Kiểm tra hình vẽ nhúng/vector nằm trong hành lang & cùng cột của câu này
    const stemBottomY =
      stemLines.length > 0 ? Math.max(...stemLines.map((s) => s.bbox[2])) : blk.startY + 14;
    const corridorTopY = Math.max(0, blk.startY - 6);
    const corridorBottomY = Math.min(1000, Math.max(blk.endY + 16, nextStartY - 4));
    const colMinX = twoColSplitX !== null && blk.col === 1 ? twoColSplitX - 8 : 0;
    const colMaxX = twoColSplitX !== null && blk.col === 0 ? twoColSplitX + 8 : 1000;

    let matchedFigBox: PdfNormBox | undefined;
    const matchedFigIndices: number[] = [];
    for (let fIdx = 0; fIdx < candidateFigs.length; fIdx += 1) {
      if (assignedFigureBoxes.has(fIdx)) continue;
      const box = candidateFigs[fIdx];
      const boxCy = (box[0] + box[2]) / 2;
      const boxCx = (box[1] + box[3]) / 2;
      if (
        boxCy >= corridorTopY &&
        boxCy <= corridorBottomY &&
        boxCx >= colMinX &&
        boxCx <= colMaxX
      ) {
        matchedFigIndices.push(fIdx);
      }
    }

    if (matchedFigIndices.length === 1) {
      const fIdx = matchedFigIndices[0];
      matchedFigBox = candidateFigs[fIdx];
      assignedFigureBoxes.add(fIdx);
    } else if (matchedFigIndices.length >= 2) {
      // Nếu 2 mảnh đồ họa/chú giải nằm cạnh nhau trong cùng hành lang câu mà KHÔNG có dòng chữ đề ngăn cách ở giữa -> gộp thành 1 khung cắt chuẩn
      const matchedBoxes = matchedFigIndices.map((idx) => candidateFigs[idx]);
      const minY = Math.min(...matchedBoxes.map((b) => b[0]));
      const minX = Math.min(...matchedBoxes.map((b) => b[1]));
      const maxY = Math.max(...matchedBoxes.map((b) => b[2]));
      const maxX = Math.max(...matchedBoxes.map((b) => b[3]));
      const hasVerticalProseSplit = filteredLines.some((ln) => {
        const lCy = (ln.bbox[0] + ln.bbox[2]) / 2;
        const lCx = (ln.bbox[1] + ln.bbox[3]) / 2;
        const t = cleanLineStr(ln.text);
        if (t.length < 18) return false;
        return (
          lCy > minY + 12 &&
          lCy < maxY - 12 &&
          lCx >= colMinX &&
          lCx <= colMaxX &&
          matchedBoxes.some((b) => lCy > b[2] + 4) &&
          matchedBoxes.some((b) => lCy < b[0] - 4)
        );
      });
      if (!hasVerticalProseSplit && maxY - minY <= 360) {
        matchedFigBox = [minY, minX, maxY, maxX];
        matchedFigIndices.forEach((idx) => assignedFigureBoxes.add(idx));
      } else {
        // Có chữ xen giữa nhiều hình -> nhường Vision AI ánh xạ chính xác từng hình
        return null;
      }
    }

    // Nếu đề nhắc tới hình/đồ thị nhưng trên PDF không bóc được box rõ ràng -> nhường Vision AI
    if (FIGURE_REFERENCE_CUE_RE.test(promptText) && !matchedFigBox && candidateFigs.length > 0) {
      return null;
    }
    if (
      (FIGURE_REFERENCE_CUE_RE.test(promptText) || COMPLEX_TABLE_OR_CHART_CUE_RE.test(promptText)) &&
      !matchedFigBox
    ) {
      return null;
    }

    const sharedFields = {
      ...(blk.examLabel ? { exam_label: blk.examLabel } : {}),
      ...(blk.examTitle ? { exam_title: blk.examTitle } : {}),
      ...(blk.sharedPassage
        ? {
            shared_passage: blk.sharedPassage,
            shared_passage_title: blk.sharedPassageTitle,
            shared_passage_id: blk.sharedPassageId,
          }
        : {}),
      ...(matchedFigBox
        ? {
            figure_page: params.pageNumber,
            figure_bbox: matchedFigBox,
            figure_handwritten: false,
          }
        : {}),
    };

    const hasAllMc =
      mcOptionsMap.has('A') &&
      mcOptionsMap.has('B') &&
      mcOptionsMap.has('C') &&
      mcOptionsMap.has('D') &&
      (['A', 'B', 'C', 'D'] as const).every((lbl) => (mcOptionsMap.get(lbl) || '').length > 0);
    const hasPartialMc = mcOptionsMap.size > 0 && !hasAllMc;

    const hasAllTf =
      tfStatementsMap.has('a') &&
      tfStatementsMap.has('b') &&
      tfStatementsMap.has('c') &&
      tfStatementsMap.has('d') &&
      (['a', 'b', 'c', 'd'] as const).every((lbl) => (tfStatementsMap.get(lbl) || '').length > 0);
    const hasPartialTf = tfStatementsMap.size > 0 && !hasAllTf;

    // Câu bị cắt dở phương án A..D hoặc ý a..d sang trang tiếp -> để AI nối an toàn
    if (hasPartialMc || hasPartialTf) {
      return null;
    }

    if (hasAllMc) {
      mc.push({
        question_number: blk.questionNumber,
        points: 0.25,
        prompt: promptText,
        options: (['A', 'B', 'C', 'D'] as const).map((label) => ({
          label,
          text: mcOptionsMap.get(label) || '',
        })),
        correct_answer: 'A',
        explanation: '',
        ...sharedFields,
      });
    } else if (hasAllTf) {
      tf.push({
        question_number: blk.questionNumber,
        points: 1.0,
        prompt: promptText,
        statements: (['a', 'b', 'c', 'd'] as const).map((label) => ({
          label,
          text: tfStatementsMap.get(label) || '',
          is_true: true,
        })),
        explanation: '',
        ...sharedFields,
      });
    } else if (blk.partHint === 'short_answer') {
      sa.push({
        question_number: blk.questionNumber,
        points: 0.5,
        prompt: promptText,
        correct_answer: '',
        accepted_variants: [],
        explanation: '',
        ...sharedFields,
      });
    } else if (blk.partHint === 'essay' || stemBottomY > 0) {
      // Nếu không xác định được rõ Phần III hay Tự luận trên đề nhiều phần khi không có header, nhường AI kiểm tra
      if (blk.partHint !== 'essay' && params.subject !== 'Ngữ văn') {
        return null;
      }
      essay.push({
        question_number: blk.questionNumber,
        points: 1.0,
        prompt: promptText,
        solution: '',
        rubric: [],
        ...sharedFields,
      });
    }
  }

  // Đảm bảo toàn bộ hình phát hiện trên trang đều đã được gán đúng 1-1 cho câu hỏi (tránh sót hình)
  if (candidateFigs.length > assignedFigureBoxes.size) {
    return null;
  }

  const totalParsed = mc.length + tf.length + sa.length + essay.length;
  if (totalParsed === 0) return null;

  return {
    title: params.fallbackTitle || 'Tài liệu chuyển đổi trực tiếp từ PDF',
    description: params.pureConvert
      ? ''
      : `Trích xuất trực tiếp từ lớp văn bản & hình PDF (Trang ${params.pageNumber})`,
    subject: params.subject,
    parse_mode: 'extract_with_answers',
    ...(params.pureConvert ? { pure_convert: true } : {}),
    ...(Object.keys(partHeadings).length > 0 ? { part_headings: partHeadings } : {}),
    multiple_choice: mc,
    true_false: tf,
    short_answer: sa,
    essay,
  };
}

/**
 * Xác định chiến lược tối ưu cho từng trang PDF:
 * 1) skip_empty_or_cover: trang bìa/trống/mục lục -> bỏ qua (0 AI)
 * 2) direct_local_answer_key: trang bảng đáp án gọn -> đọc trực tiếp (0 AI)
 * 3) direct_local_questions: trang có lớp text sạch & hình chuẩn -> bóc tách trực tiếp + cắt hình 300 DPI (0 AI)
 * 4) text_only_ai: trang văn bản sạch (không scan/không hình phức tạp) nhưng cần AI giải/tạo LaTeX -> gửi text thuần (không gửi ảnh)
 * 5) compact_vision_ai: trang scan / viết tay / công thức xếp tầng 2D / bảng phức tạp / gạch chân phát âm -> gửi ảnh nén gọn ~155 DPI + gợi ý text/hình
 */
export function classifyPdfPageExtractionStrategy(
  input: ClassifyPdfPageInput
): PdfPageStrategyResult {
  const ops = input.operatorMeta;
  const tQual = input.textQualityMeta;
  const figureCandidates = ops?.detectedFigureBoxes || [];

  if (isPureEmptyOrCoverPage(input)) {
    return {
      strategy: 'skip_empty_or_cover',
      reason: 'Trang trống hoặc bìa / mục lục không chứa câu hỏi',
      directExam: {
        title: input.fallbackTitle || 'Tài liệu PDF',
        description: '',
        subject: input.subject,
        parse_mode: input.parseMode,
        multiple_choice: [],
        true_false: [],
        short_answer: [],
        essay: [],
      },
    };
  }

  const isScannedOrHandwritten =
    input.documentSourceHint === 'handwritten' ||
    Boolean(ops?.isFullPageScanImage) ||
    !input.hasTextLayer;

  if (isScannedOrHandwritten) {
    return {
      strategy: 'compact_vision_ai',
      reason: input.documentSourceHint === 'handwritten'
        ? 'Bài viết tay -> cần Vision AI đọc nét viết & dựng hình'
        : ops?.isFullPageScanImage
        ? 'Trang ảnh scan toàn trang -> cần Vision AI'
        : 'Trang chưa có lớp văn bản nhúng -> dùng Vision AI',
      figureCandidates,
    };
  }

  const hasBrokenGlyphs = Boolean(tQual && tQual.puaGlyphCount >= 1);
  const hasInlineEqImgs = Boolean(ops?.hasInlineEquationImages);
  const hasComplex2DMathSymbol = /[∫∑∏√]/.test(input.extractedText);
  const has2DMathLayout =
    Boolean(ops && ops.fractionBarCount > 0) ||
    Boolean(tQual && tQual.verticalStackCount > 0) ||
    hasComplex2DMathSymbol;
  const hasTabularLayout = Boolean(tQual?.hasAlignedTableGrid);
  const hasUnderlinePhonetics = PHONETICS_UNDERLINE_CUE_RE.test(input.extractedText);

  const isCleanDigitalText =
    !hasBrokenGlyphs &&
    !hasInlineEqImgs &&
    !has2DMathLayout &&
    !hasTabularLayout &&
    !hasUnderlinePhonetics &&
    Boolean(ops?.inspected);

  // Chế độ 1 (Ưu tiên giữ nguyên gốc): thử bóc trực tiếp trang đáp án hoặc trang câu hỏi sạch trước khi gọi AI
  if (input.parseMode === 'extract_with_answers') {
    if (input.isAnswerSectionPage && !hasBrokenGlyphs && !hasInlineEqImgs) {
      const directKeyExam = tryParseAnswerKeyPageDirectly({
        pageNumber: input.pageNumber,
        extractedText: input.extractedText,
        textLines: input.textLines,
        examHeadings: input.examHeadings,
        subject: input.subject,
        fallbackTitle: input.fallbackTitle,
      });
      if (directKeyExam) {
        return {
          strategy: 'direct_local_answer_key',
          reason: 'Bảng đáp án văn bản sạch -> bóc trực tiếp từ PDF (0 gọi AI)',
          directExam: directKeyExam,
        };
      }
    }

    const canUseDirectLocalQuestions =
      !input.hasCustomInstruction &&
      (Boolean(input.pureConvert) ||
        input.skipMissingSolve !== false ||
        Boolean(input.hasTrailingAnswerKey));
    if (isCleanDigitalText && canUseDirectLocalQuestions) {
      const directExam = tryParseDigitalPdfPageDirectly({
        pageNumber: input.pageNumber,
        extractedText: input.extractedText,
        textLines: input.textLines,
        examHeadings: input.examHeadings,
        operatorMeta: ops,
        subject: input.subject,
        fallbackTitle: input.fallbackTitle,
        pureConvert: input.pureConvert,
        initialActivePart: input.initialActivePart,
      });
      if (directExam) {
        return {
          strategy: 'direct_local_questions',
          reason:
            figureCandidates.length > 0
              ? 'Văn bản PDF chuẩn & khớp hình nhúng -> bóc trực tiếp + cắt hình gốc (0 gọi AI)'
              : 'Văn bản PDF chuẩn & cấu trúc rõ -> bóc trực tiếp từ PDF (0 gọi AI)',
          directExam,
          figureCandidates,
        };
      }
    }
  }

  // Nếu trang là chữ sạch 100%, không có hình nhúng/vector, không gạch chân/2D/bảng -> có thể gửi AI dạng Text thuần (không gửi ảnh trang!)
  const hasStandaloneVisualFigureCue =
    figureCandidates.length > 0 ||
    FIGURE_REFERENCE_CUE_RE.test(input.extractedText) ||
    COMPLEX_TABLE_OR_CHART_CUE_RE.test(input.extractedText);

  if (
    isCleanDigitalText &&
    !hasStandaloneVisualFigureCue &&
    !hasBrokenGlyphs &&
    !hasUnderlinePhonetics
  ) {
    return {
      strategy: 'text_only_ai',
      reason: 'Trang văn bản sạch không hình -> gửi AI dạng Text thuần (giảm 90% dung lượng)',
      figureCandidates: [],
    };
  }

  return {
    strategy: 'compact_vision_ai',
    reason: has2DMathLayout || hasInlineEqImgs
      ? 'Trang chứa công thức xếp tầng 2D / ảnh công thức -> quét AI ảnh nén gọn ~155 DPI'
      : hasBrokenGlyphs
      ? 'Trang chứa ký tự font toán đặc biệt -> quét AI ảnh nén gọn ~155 DPI'
      : 'Trang chứa hình / bảng / bố cục cần thị giác -> quét AI ảnh nén gọn ~155 DPI',
    figureCandidates,
  };
}

/**
 * Nén tọa độ danh sách vùng hình ứng viên phát hiện trực tiếp từ PDF kèm câu hỏi gần nhất (giúp AI ánh xạ đúng 1-1 câu <-> hình).
 */
export function formatPdfFigureCandidatesHint(
  boxes: PdfNormBox[] | undefined,
  textLines?: FigureTextLineBarrier[]
): string {
  if (!boxes || boxes.length === 0) return '';
  const questionAnchors = (textLines || [])
    .filter((ln) => QUESTION_START_RE.test(cleanLineStr(ln.text)))
    .sort((a, b) => a.bbox[0] - b.bbox[0]);
  const splitX = textLines ? detectSimpleTwoColumnSplitX(textLines) : null;

  const list = boxes
    .slice(0, 8)
    .map((b, i) => {
      const boxCoords = `[${clamp01000(b[0])},${clamp01000(b[1])},${clamp01000(b[2])},${clamp01000(b[3])}]`;
      if (questionAnchors.length === 0) return `Hình#${i + 1}=${boxCoords}`;
      const figCy = (b[0] + b[2]) / 2;
      const figCol = splitX !== null ? ((b[1] + b[3]) / 2 <= splitX ? 0 : 1) : 0;
      const preceding = [...questionAnchors]
        .reverse()
        .find((q) => {
          const qCol = splitX !== null ? ((q.bbox[1] + q.bbox[3]) / 2 <= splitX ? 0 : 1) : 0;
          return qCol === figCol && q.bbox[0] <= figCy + 20;
        });
      const nearText = preceding ? cleanLineStr(preceding.text).slice(0, 68) : '';
      return nearText
        ? `Hình#${i + 1}=${boxCoords} (của "${nearText}")`
        : `Hình#${i + 1}=${boxCoords}`;
    })
    .join(', ');
  return `\n[VÙNG HÌNH PHÁT HIỆN SẴN TỪ CẤU TRÚC PDF (0..1000): ${list}]`;
}
