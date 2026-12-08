import type {
  CognitiveLevel,
  EssayRubricStep,
  ExamQuestionContent,
  ExamQuestionRecord,
  ExamRecord,
  FunctionGraphData,
  ParsedExamData,
  QuestionAuditMeta,
  QuestionPart,
  VariationTableData,
} from './types';
import {
  renderFunctionGraphSvg,
  renderVariationTableSvg,
  shouldPreferStructuredSvg,
} from './mathSvgRenderer';
import { normalizeExamSubject } from './subjects';

const VALID_COGNITIVE_LEVELS = new Set<CognitiveLevel>(['NB', 'TH', 'VD', 'VDC']);

export function extractQuestionContentExtras(
  content?: Partial<ExamQuestionContent> | null
): {
  figure_svg?: string;
  figure_url?: string;
  cognitive_level?: CognitiveLevel;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
} {
  if (!content) return {};
  const preferStructured = shouldPreferStructuredSvg(content.figure_svg);
  const compiledSvg =
    (preferStructured
      ? (content.variation_table ? renderVariationTableSvg(content.variation_table) : '') ||
        (content.function_graph ? renderFunctionGraphSvg(content.function_graph) : '')
      : '') ||
    content.figure_svg ||
    (content.variation_table ? renderVariationTableSvg(content.variation_table) : '') ||
    (content.function_graph ? renderFunctionGraphSvg(content.function_graph) : '') ||
    undefined;

  const rawLevel = content.cognitive_level;
  const cognitive_level =
    rawLevel && VALID_COGNITIVE_LEVELS.has(rawLevel) ? rawLevel : undefined;

  const shared_passage_id =
    typeof content.shared_passage_id === 'string' && content.shared_passage_id.trim()
      ? content.shared_passage_id.trim()
      : undefined;
  const shared_passage_title =
    typeof content.shared_passage_title === 'string' && content.shared_passage_title.trim()
      ? content.shared_passage_title.trim()
      : undefined;
  const shared_passage =
    typeof content.shared_passage === 'string' && content.shared_passage.trim()
      ? content.shared_passage.trim()
      : undefined;

  return {
    ...(compiledSvg ? { figure_svg: compiledSvg } : {}),
    ...(content.figure_url ? { figure_url: content.figure_url } : {}),
    ...(cognitive_level ? { cognitive_level } : {}),
    ...(content.variation_table ? { variation_table: content.variation_table } : {}),
    ...(content.function_graph ? { function_graph: content.function_graph } : {}),
    ...(shared_passage_id ? { shared_passage_id } : {}),
    ...(shared_passage_title ? { shared_passage_title } : {}),
    ...(shared_passage ? { shared_passage } : {}),
    ...(content.audit ? { audit: content.audit } : {}),
    ...(content.spec_code ? { spec_code: content.spec_code } : {}),
    ...(content.spec_unit ? { spec_unit: content.spec_unit } : {}),
    ...(content.spec_yccd ? { spec_yccd: content.spec_yccd } : {}),
  };
}

export interface AiSourceQuestionPayload {
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
  prompt: string;
  has_original_figure?: boolean;
  image_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  svg_code?: string;
  options?: Array<{ label: string; text: string }>;
  statements?: Array<{ label: string; text: string; is_true: boolean }>;
  correct_answer?: string;
  accepted_variants?: string[];
  solution?: string;
  rubric?: EssayRubricStep[];
}

export const VALID_QUESTION_PARTS = new Set<QuestionPart>([
  'multiple_choice',
  'true_false',
  'short_answer',
  'essay',
]);

function normalizeForwardedImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) && trimmed.length <= 450_000) {
    return trimmed;
  }
  return undefined;
}

/**
 * Đóng gói câu hỏi từ giao diện (ParsedExamData item) sang payload gửi lên AI
 * (giữ dữ liệu vẽ hình / ảnh gốc gọn nhẹ trong giới hạn serverless payload).
 */
export function serializeQuestionForAi(
  q:
    | ParsedExamData['multiple_choice'][number]
    | ParsedExamData['true_false'][number]
    | ParsedExamData['short_answer'][number]
    | ParsedExamData['essay'][number],
  questionNumber: number
): AiSourceQuestionPayload {
  const imageUrl = normalizeForwardedImageUrl(q.figure_url);
  const svgCode =
    !q.variation_table && !q.function_graph && typeof q.figure_svg === 'string' && q.figure_svg.trim()
      ? q.figure_svg.trim().slice(0, 8000)
      : undefined;

  const base: AiSourceQuestionPayload = {
    question_number: questionNumber,
    points: Number(q.points) > 0 ? Number(q.points) : 0.25,
    ...(q.cognitive_level ? { cognitive_level: q.cognitive_level } : {}),
    ...(q.spec_code ? { spec_code: q.spec_code } : {}),
    ...(q.spec_unit ? { spec_unit: q.spec_unit } : {}),
    ...(q.spec_yccd ? { spec_yccd: q.spec_yccd } : {}),
    prompt: q.prompt,
    has_original_figure: Boolean(
      q.figure_url || q.figure_svg || q.variation_table || q.function_graph
    ),
    ...(imageUrl ? { image_url: imageUrl } : {}),
    ...(q.variation_table ? { variation_table: q.variation_table } : {}),
    ...(q.function_graph ? { function_graph: q.function_graph } : {}),
    ...(q.shared_passage_id ? { shared_passage_id: q.shared_passage_id } : {}),
    ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
    ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
    ...(svgCode ? { svg_code: svgCode } : {}),
  };

  if ('options' in q) {
    base.options = q.options;
    base.correct_answer = q.correct_answer;
    if (q.explanation && q.explanation.trim()) {
      base.solution = q.explanation.trim().slice(0, 600);
    }
  } else if ('statements' in q) {
    base.statements = q.statements;
    if (q.explanation && q.explanation.trim()) {
      base.solution = q.explanation.trim().slice(0, 600);
    }
  } else if ('accepted_variants' in q) {
    base.correct_answer = q.correct_answer;
    base.accepted_variants = q.accepted_variants;
    if (q.explanation && q.explanation.trim()) {
      base.solution = q.explanation.trim().slice(0, 600);
    }
  } else if ('rubric' in q) {
    base.solution = q.solution;
    base.rubric = q.rubric;
  }

  return base;
}

/**
 * Chuẩn hóa & làm sạch một câu hỏi nguồn nhận từ JSON request ở server API.
 */
export function sanitizeAiSourceQuestion(
  entry: unknown,
  fallbackIndex = 0
): AiSourceQuestionPayload | null {
  if (!entry || typeof entry !== 'object') return null;
  const obj = entry as Record<string, unknown>;
  const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
  if (!prompt) return null;

  const points = Number(obj.points) > 0 ? Number(obj.points) : 0.25;
  const imageUrl = normalizeForwardedImageUrl(obj.image_url ?? obj.figure_url);
  const rawSvg =
    typeof obj.svg_code === 'string' && obj.svg_code.trim()
      ? obj.svg_code.trim().slice(0, 12_000)
      : typeof obj.figure_svg === 'string' && obj.figure_svg.trim()
      ? obj.figure_svg.trim().slice(0, 12_000)
      : undefined;
  const variationTable =
    obj.variation_table && typeof obj.variation_table === 'object' && !Array.isArray(obj.variation_table)
      ? (obj.variation_table as VariationTableData)
      : undefined;
  const functionGraph =
    obj.function_graph && typeof obj.function_graph === 'object' && !Array.isArray(obj.function_graph)
      ? (obj.function_graph as FunctionGraphData)
      : undefined;

  const item: AiSourceQuestionPayload = {
    question_number: Number(obj.question_number) || fallbackIndex + 1,
    points,
    ...(typeof obj.cognitive_level === 'string' &&
    VALID_COGNITIVE_LEVELS.has(obj.cognitive_level as CognitiveLevel)
      ? { cognitive_level: obj.cognitive_level as CognitiveLevel }
      : {}),
    ...(typeof obj.spec_code === 'string' && obj.spec_code.trim()
      ? { spec_code: obj.spec_code.trim().slice(0, 30) }
      : {}),
    ...(typeof obj.spec_unit === 'string' && obj.spec_unit.trim()
      ? { spec_unit: obj.spec_unit.trim().slice(0, 240) }
      : {}),
    ...(typeof obj.spec_yccd === 'string' && obj.spec_yccd.trim()
      ? { spec_yccd: obj.spec_yccd.trim().slice(0, 600) }
      : {}),
    prompt,
    has_original_figure: Boolean(
      obj.has_original_figure || imageUrl || rawSvg || variationTable || functionGraph
    ),
    ...(imageUrl ? { image_url: imageUrl } : {}),
    ...(variationTable ? { variation_table: variationTable } : {}),
    ...(functionGraph ? { function_graph: functionGraph } : {}),
    ...(typeof obj.shared_passage_id === 'string' && obj.shared_passage_id.trim()
      ? { shared_passage_id: obj.shared_passage_id.trim() }
      : {}),
    ...(typeof obj.shared_passage_title === 'string' && obj.shared_passage_title.trim()
      ? { shared_passage_title: obj.shared_passage_title.trim() }
      : {}),
    ...(typeof obj.shared_passage === 'string' && obj.shared_passage.trim()
      ? { shared_passage: obj.shared_passage.trim() }
      : {}),
    ...(rawSvg ? { svg_code: rawSvg } : {}),
  };

  if (Array.isArray(obj.options)) {
    item.options = obj.options.slice(0, 4).map((o, optIdx) => {
      const optObj = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
      return {
        label: String(optObj.label || ['A', 'B', 'C', 'D'][optIdx] || 'A'),
        text: String(optObj.text || ''),
      };
    });
  }

  if (Array.isArray(obj.statements)) {
    item.statements = obj.statements.slice(0, 4).map((s, sIdx) => {
      const stObj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      return {
        label: String(stObj.label || ['a', 'b', 'c', 'd'][sIdx] || 'a'),
        text: String(stObj.text || ''),
        is_true: Boolean(stObj.is_true),
      };
    });
  }

  if (typeof obj.correct_answer === 'string') {
    item.correct_answer = obj.correct_answer.trim();
  }

  if (Array.isArray(obj.accepted_variants)) {
    item.accepted_variants = obj.accepted_variants
      .map((v) => String(v).trim())
      .filter(Boolean)
      .slice(0, 10);
  }

  if (typeof obj.solution === 'string' && obj.solution.trim()) {
    item.solution = obj.solution.trim().slice(0, 1200);
  }

  if (Array.isArray(obj.rubric)) {
    item.rubric = obj.rubric.slice(0, 12).map((r, rIdx) => {
      const rObj = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
      return {
        step: String(rObj.step || `Bước ${rIdx + 1}`),
        description: String(rObj.description || ''),
        points: Number(rObj.points) >= 0 ? Number(rObj.points) : 0.25,
      };
    });
  }

  return item;
}

/**
 * Chuyển đổi một ExamRecord và danh sách ExamQuestionRecord từ database
 * sang cấu trúc ParsedExamData chuẩn để xem trước, chỉnh sửa hoặc nhân bản.
 */
export function examQuestionsToParsedData(
  examRecord: Pick<ExamRecord, 'title' | 'description' | 'subject'>,
  rows: ExamQuestionRecord[]
): ParsedExamData {
  const subject = normalizeExamSubject(
    examRecord.subject,
    `${examRecord.title} ${examRecord.description || ''}`
  );
  return {
    title: examRecord.title,
    description: examRecord.description || '',
    subject,
    multiple_choice: rows
      .filter((q) => q.part === 'multiple_choice')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 0.25,
        prompt: q.content?.prompt || '',
        ...extractQuestionContentExtras(q.content),
        options: q.content?.options || [
          { label: 'A', text: '' },
          { label: 'B', text: '' },
          { label: 'C', text: '' },
          { label: 'D', text: '' },
        ],
        correct_answer: (q.answer?.correct || 'A') as 'A' | 'B' | 'C' | 'D',
        explanation: q.answer?.explanation || '',
        ...(q.answer?.answer_source ? { answer_source: q.answer.answer_source } : {}),
      })),
    true_false: rows
      .filter((q) => q.part === 'true_false')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        prompt: q.content?.prompt || '',
        ...extractQuestionContentExtras(q.content),
        statements: (q.content?.statements || []).map((st) => ({
          label: st.label,
          text: st.text,
          is_true: Boolean(q.answer?.statements?.[st.label]),
        })),
        explanation: q.answer?.explanation || '',
        ...(q.answer?.answer_source ? { answer_source: q.answer.answer_source } : {}),
      })),
    short_answer: rows
      .filter((q) => q.part === 'short_answer')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 0.5,
        prompt: q.content?.prompt || '',
        ...extractQuestionContentExtras(q.content),
        correct_answer: q.answer?.correct || '',
        accepted_variants: q.answer?.accepted_variants || [],
        explanation: q.answer?.explanation || '',
        ...(q.answer?.answer_source ? { answer_source: q.answer.answer_source } : {}),
      })),
    essay: rows
      .filter((q) => q.part === 'essay')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        prompt: q.content?.prompt || '',
        ...extractQuestionContentExtras(q.content),
        solution: q.answer?.solution || '',
        rubric: q.answer?.rubric || [],
        ...(q.answer?.answer_source ? { answer_source: q.answer.answer_source } : {}),
      })),
  };
}

/**
 * Sinh tên đề bản sao duy nhất không trùng lặp trong kho đề.
 */
export function buildClonedExamTitle(
  sourceTitle: string,
  existingTitles: string[]
): string {
  const baseTitle = sourceTitle.replace(/\s*\(Bản sao(?:\s+\d+)?\)\s*$/i, '').trim();
  const normalizedExisting = new Set(existingTitles.map((t) => t.trim().toLowerCase()));

  const firstCandidate = `${baseTitle} (Bản sao)`;
  if (!normalizedExisting.has(firstCandidate.toLowerCase())) {
    return firstCandidate;
  }

  let seq = 2;
  while (normalizedExisting.has(`${baseTitle} (Bản sao ${seq})`.toLowerCase())) {
    seq += 1;
  }
  return `${baseTitle} (Bản sao ${seq})`;
}

export interface SimilarTitleTemplate {
  prefix: string;
  startNumber: number;
  padLength: number;
}

/**
 * Định dạng tiêu đề đề tương tự từ tiền tố và số thứ tự.
 */
export function formatSimilarExamTitle(
  prefix: string,
  sequenceNumber: number,
  padLength = 2
): string {
  const safeNum = Math.max(1, Math.trunc(sequenceNumber));
  const padded = String(safeNum).padStart(Math.max(1, padLength), '0');
  const trimmedPrefix = prefix.trim();
  if (!trimmedPrefix) {
    return `Đề thi - đề số ${padded}`;
  }
  return `${trimmedPrefix} ${padded}`;
}

/**
 * Tách tiền tố tên đề và số đề tiếp theo từ tên đề gốc
 * (VD: "Đề ôn tập giới hạn dãy số - đề số 02" -> prefix "... - đề số", startNumber = 3, padLength = 2).
 */
export function parseSimilarTitleTemplate(
  sourceTitle: string,
  existingTitles: string[] = []
): SimilarTitleTemplate {
  const cleanSource = sourceTitle
    .replace(/\s*\(Bản sao(?:\s+\d+)?\)\s*$/i, '')
    .trim();

  const existingSet = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const trailingNumberMatch = cleanSource.match(
    /^(.*?(?:đề\s*số|mã\s*đề|đề|số)\s*)(\d+)\s*$/i
  );

  let prefix = '';
  let initialNumber = 1;
  let padLength = 2;

  if (trailingNumberMatch) {
    prefix = trailingNumberMatch[1].trimEnd();
    const numToken = trailingNumberMatch[2];
    initialNumber = Math.max(1, Number.parseInt(numToken, 10) + 1);
    padLength = Math.max(1, numToken.length);
  } else {
    const cleanBase = cleanSource || 'Đề kiểm tra';
    prefix = `${cleanBase} - đề số`;
    initialNumber = 1;
    padLength = 2;
  }

  let candidate = initialNumber;
  while (existingSet.has(formatSimilarExamTitle(prefix, candidate, padLength).toLowerCase())) {
    candidate += 1;
  }

  return {
    prefix,
    startNumber: candidate,
    padLength,
  };
}

/**
 * Sinh danh sách N tên đề tương tự nối tiếp, tự động tránh trùng tên đang có trong kho.
 */
export function buildSimilarExamTitles(params: {
  prefix: string;
  startNumber: number;
  padLength: number;
  count: number;
  existingTitles: string[];
}): string[] {
  const safeCount = Math.max(1, Math.min(10, Math.trunc(params.count) || 1));
  const used = new Set(params.existingTitles.map((t) => t.trim().toLowerCase()));
  const titles: string[] = [];

  let cursor = Math.max(1, Math.trunc(params.startNumber) || 1);
  while (titles.length < safeCount) {
    const candidate = formatSimilarExamTitle(params.prefix, cursor, params.padLength);
    const key = candidate.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      titles.push(candidate);
    }
    cursor += 1;
  }

  return titles;
}

export type ExamGradeFilter = '12' | '11' | '10' | 'other';

/**
 * Tự động nhận diện khối lớp (12 / 11 / 10 / Khác) từ tiêu đề và mô tả đề thi.
 */
export function inferExamGradeLevel(
  exam: Pick<ExamRecord, 'title' | 'description' | 'source_filename'>
): ExamGradeFilter {
  const text = `${exam.title} ${exam.description || ''} ${exam.source_filename || ''}`.toLowerCase();
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*12\b|\b12[a-z]\d*\b|thpt quốc gia|tốt nghiệp thpt/i.test(text)) {
    return '12';
  }
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*11\b|\b11[a-z]\d*\b/i.test(text)) {
    return '11';
  }
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*10\b|\b10[a-z]\d*\b/i.test(text)) {
    return '10';
  }
  return 'other';
}

export function inferExamSubject(
  exam: Pick<ExamRecord, 'title' | 'description' | 'source_filename' | 'subject'>
): string {
  return normalizeExamSubject(
    exam.subject,
    `${exam.title} ${exam.description || ''} ${exam.source_filename || ''}`
  );
}
