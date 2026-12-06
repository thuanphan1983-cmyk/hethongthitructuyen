import type { Part } from '@google/genai';
import {
  EXAM_PART_NAME_MAP,
  GEMINI_CONVERT_MODEL_CHAIN,
  VISUAL_JSON_SCHEMA_NOTE,
  generateStructuredJsonWithFallback,
  getSectionJsonTemplate,
  getSubjectDomainQualityRules,
  getSubjectExpertPersona,
  getSubjectSolutionAndVerificationRules,
  normalizeSectionQuestions,
  type ExamMatrixPartKey,
} from './gemini';
import { normalizeExamSubject } from './subjects';
import type { FunctionGraphData, ParsedExamData, VariationTableData } from './types';

export interface RemedialSourceQuestionInput {
  part: ExamMatrixPartKey;
  questionNumber: number;
  points: number;
  prompt: string;
  cognitiveLevel?: string;
  options?: Array<{ label: string; text: string }>;
  statements?: Array<{ label: string; text: string; is_true?: boolean }>;
  correctAnswer?: string;
  acceptedVariants?: string[];
  figureUrl?: string;
  figureSvg?: string;
  variationTable?: VariationTableData;
  functionGraph?: FunctionGraphData;
  wrongCount?: number;
  wrongRate?: number;
  mostCommonWrongChoice?: string;
}

async function resolveInlineImagePart(url?: string): Promise<Part | null> {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const dataMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i);
  if (dataMatch) {
    return {
      inlineData: {
        mimeType: dataMatch[1],
        data: dataMatch[2],
      },
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const res = await fetch(trimmed, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const mimeType = res.headers.get('content-type') || 'image/png';
      if (!mimeType.startsWith('image/')) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) return null;
      return {
        inlineData: {
          mimeType,
          data: buf.toString('base64'),
        },
      };
    } catch {
      return null;
    }
  }
  return null;
}

export async function generateRemedialVariantsForQuestionWithGemini(params: {
  sourceQuestion: RemedialSourceQuestionInput;
  countPerType?: number;
  className?: string;
  examTitle: string;
  subject?: string;
  keyOffset?: number;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  questions: ParsedExamData[ExamMatrixPartKey];
  modelUsed: string;
}> {
  const src = params.sourceQuestion;
  const count = Math.max(1, Math.min(6, Math.round(Number(params.countPerType) || 4)));
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle} ${src.prompt}`
  );
  const partName = EXAM_PART_NAME_MAP[src.part];
  const conciseMode = count >= 3;

  const domainRules = getSubjectDomainQualityRules(resolvedSubject);
  const solutionRules = getSubjectSolutionAndVerificationRules(resolvedSubject, conciseMode);
  const persona = getSubjectExpertPersona(resolvedSubject, 'similar');

  const systemInstruction = `Bạn là ${persona}.
MÔN HỌC: ${resolvedSubject}
LỚP / ĐỐI TƯỢNG ÔN TẬP: ${params.className?.trim() || 'Học sinh cần củng cố kiến thức'}
NHIỆM VỤ: Từ 01 câu hỏi học sinh làm SAI NHIỀU NHẤT bên dưới (${partName} - Câu ${src.questionNumber} trong đề "${params.examTitle}"), hãy biên soạn ĐÚNG ${count} CÂU HỎI ÔN TẬP CỦNG CỐ cùng dạng kiến thức và đúng định dạng ${partName} (đánh số question_number từ 1 đến ${count}).

CHIẾN LƯỢC SƯ PHẠM CHO ${count} CÂU ÔN TẬP CÙNG DẠNG:
- Câu 1 (Củng cố nền tảng): Tái hiện công thức / định lý / bước làm chuẩn ở mức độ dễ tiếp cận nhất để học sinh gỡ ngay lỗ hổng cốt lõi của câu gốc.
- Câu 2 & Câu 3 (Thực hành thành thạo): Giữ đúng đơn vị kiến thức và phương pháp giải của câu gốc nhưng THAY ĐỔI HOÀN TOÀN 100% số liệu, hàm số, hằng số, tình huống thực tế và đáp án so với câu gốc (triệt tiêu học vẹt).${
    count >= 4
      ? `
- Câu ${count} (Tránh bẫy sai lầm phổ biến): Thiết kế bài tập rèn phản xạ nhận diện đúng lỗi sai mà học sinh hay mắc${
          src.mostCommonWrongChoice ? ` ("${src.mostCommonWrongChoice}")` : ''
        } kèm lời giải nhấn mạnh lưu ý để không lặp lại lỗi.`
      : ''
  }

QUY TẮC BẮT BUỘC:
1. Sinh ĐÚNG ${count} câu thuộc định dạng "${src.part}" (tuyệt đối không đổi sang dạng thức khác), giữ mức điểm mặc định points = ${Number(src.points) > 0 ? src.points : 0.25}.
2. Độ chính xác Toán / Khoa học TUYỆT ĐỐI 100%: tự giải thử lại từng bước, xác nhận chỉ có duy nhất 1 đáp án đúng (hoặc từng ý Đúng/Sai rành mạch), không thêm dòng "Đáp số: ...." dưới câu Trả lời ngắn.
3. Nếu câu gốc là Đúng/Sai (` + '`true_false`' + `), tỷ lệ Đúng/Sai giữa a, b, c, d của ${count} câu mới phải đa dạng tự nhiên, không rập khuôn giống y câu gốc.
4. Nếu câu gốc có hình minh họa (BBT, đồ thị, hình học), hãy sinh mới \`variation_table\` / \`function_graph\` / \`svg_code\` khớp số liệu từng câu mới.
5. Bọc công thức Toán/Lý trong \`$...$\` hoặc \`$$...$$\`, ký hiệu giới hạn viết \`\\\\lim\\\\limits_{...}\`, công thức Hóa trong \`$\\\\ce{...}$\`.

${domainRules}

${solutionRules}

${VISUAL_JSON_SCHEMA_NOTE}

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU SAU:
${getSectionJsonTemplate(src.part, false, conciseMode, resolvedSubject)}`;

  const srcSummaryLines = [
    `CÂU GỐC HỌC SINH SAI NHIỀU (Câu ${src.questionNumber} · ${partName}):`,
    `- Tỉ lệ sai ghi nhận: ${src.wrongCount ?? 0} HS (${src.wrongRate ?? 0}%)${
      src.mostCommonWrongChoice ? ` · Lỗi phổ biến: ${src.mostCommonWrongChoice}` : ''
    }`,
    `- Đề bài gốc: ${src.prompt}`,
  ];
  if (Array.isArray(src.options) && src.options.length > 0) {
    srcSummaryLines.push(
      `- Các phương án gốc:\n${src.options.map((o) => `  ${o.label}. ${o.text}`).join('\n')}`
    );
  }
  if (Array.isArray(src.statements) && src.statements.length > 0) {
    srcSummaryLines.push(
      `- Các mệnh đề Đúng/Sai gốc:\n${src.statements
        .map((s) => `  ${s.label}) ${s.text} [${s.is_true ? 'Đúng' : 'Sai'}]`)
        .join('\n')}`
    );
  }
  if (src.correctAnswer) {
    srcSummaryLines.push(`- Đáp án gốc: ${src.correctAnswer}`);
  }
  if (src.variationTable) {
    srcSummaryLines.push(`- Bảng biến thiên gốc: ${JSON.stringify(src.variationTable)}`);
  }
  if (src.functionGraph) {
    srcSummaryLines.push(`- Đồ thị hàm số gốc: ${JSON.stringify(src.functionGraph)}`);
  }

  const parts: Part[] = [
    {
      text: `${srcSummaryLines.join('\n')}\n\nHãy tạo đúng ${count} câu ôn tập củng cố mới (${src.part}) đánh số 1..${count} theo đúng chuẩn JSON.`,
    },
  ];
  const imgPart = await resolveInlineImagePart(src.figureUrl);
  if (imgPart) {
    parts.push(imgPart);
  }

  const { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    keyOffset: params.keyOffset,
    parts,
    systemInstruction,
    modelChain: GEMINI_CONVERT_MODEL_CHAIN,
    temperature: 0.25,
    maxOutputTokens: 16384,
    firstChunkTimeoutMs: 9500,
    attemptTimeoutMs: 38000,
    totalBudgetMs: 52000,
  });

  const normalizedQs = normalizeSectionQuestions({
    part: src.part,
    rawSection,
    startNum: 1,
    examTitle: `Ôn tập củng cố — ${params.examTitle}`,
    examDescription: '',
    subject: resolvedSubject,
  }).slice(0, count);

  if (normalizedQs.length === 0) {
    throw new Error(`AI chưa trả về câu ôn tập hợp lệ cho Câu ${src.questionNumber}.`);
  }

  return {
    part: src.part,
    questions: normalizedQs as ParsedExamData[ExamMatrixPartKey],
    modelUsed,
  };
}
