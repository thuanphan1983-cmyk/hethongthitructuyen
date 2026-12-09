import type { GoogleGenAI, Part } from '@google/genai';
import {
  EXAM_LITERAL_EXTRACTION_SCHEMA,
  EXAM_PART_NAME_MAP,
  EXPLICIT_SOLUTION_AND_VERIFICATION_RULES,
  GEMINI_DEEP_REASONING_CHAIN,
  GEMINI_FREE_MODEL_CHAIN,
  GeminiApiError,
  type ExamMatrixPartKey,
  type GeminiModelAttempt,
  type SimilarSourceQuestionInput,
  VIETNAMESE_LIMIT_SUM_LATEX_RULE,
  VISUAL_JSON_SCHEMA_NOTE,
  callGeminiSmart,
  enforceSingleQuestionPoints,
  generateStructuredJsonWithFallback,
  getSubjectDomainQualityRules,
  getSubjectExpertPersona,
  getSubjectSolutionAndVerificationRules,
  normalizeParsedExam,
  reconstructHandwrittenFiguresInExamWithGemini,
  safeParseGeminiJson,
  sanitizeParts,
  sanitizeSvgMarkup,
} from './gemini';
import { normalizeQuestionContent } from './questionContent';
import {
  type ExamSubject,
  normalizeExamSubject,
  subjectUsesPythonCodeExecution,
} from './subjects';
import type {
  EssayRubricStep,
  HsgBlueprintSlot,
  HsgExamLevel,
  HsgExamPlan,
  ParsedExamData,
} from './types';

const HSG_CODE_EXECUTION_ATTEMPTS: readonly GeminiModelAttempt[] = [
  {
    model: 'gemini-2.5-flash',
    thinkingBudget: 2048,
    useCodeExecution: true,
    label: 'gemini-2.5-flash (Python)',
  },
  {
    model: 'gemini-2.5-flash-lite',
    useCodeExecution: true,
    label: 'gemini-2.5-flash-lite (Python)',
  },
  {
    model: 'gemini-2.5-flash',
    thinkingBudget: 4096,
    useCodeExecution: false,
    label: 'gemini-2.5-flash (Deep Reasoning)',
  },
  {
    model: 'gemini-2.5-flash-lite',
    useCodeExecution: false,
    label: 'gemini-2.5-flash-lite',
  },
  {
    model: 'gemini-flash-lite-latest',
    useCodeExecution: false,
    label: 'gemini-flash-lite-latest',
  },
];

function stripPythonAndFinalTags(text: string): string {
  return (text || '')
    .replace(/<\/?FINAL_SOLUTION>/gi, '')
    .replace(/```python[\s\S]*?```/gi, '')
    .replace(/```tool_outputs?[\s\S]*?```/gi, '')
    .trim();
}

function sanitizeJsonStringsRecursive<T>(value: T): T {
  if (typeof value === 'string') {
    if (/^\s*<svg[\s>]/i.test(value)) {
      return value;
    }
    return stripPythonAndFinalTags(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => sanitizeJsonStringsRecursive(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeJsonStringsRecursive(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Tách sạch khối JSON nằm bên trong cặp thẻ <FINAL_SOLUTION> ... </FINAL_SOLUTION>,
 * loại bỏ hoàn toàn mã Python chạy ngầm và kết quả thực thi trung gian.
 */
export function extractFinalSolutionPayload<T>(rawText: string): T {
  const source = (rawText || '').trim();
  const fullMatches = Array.from(
    source.matchAll(/<FINAL_SOLUTION>([\s\S]*?)<\/FINAL_SOLUTION>/gi)
  );
  let candidate = '';
  if (fullMatches.length > 0) {
    candidate = fullMatches[fullMatches.length - 1][1] || '';
  } else {
    const openMatch = source.match(/<FINAL_SOLUTION>([\s\S]*)$/i);
    if (openMatch && openMatch[1]) {
      candidate = openMatch[1];
    } else {
      // Dự phòng nếu model quên bọc thẻ: cắt sau khối code cuối cùng
      candidate = source
        .replace(/```python[\s\S]*?```/gi, '')
        .replace(/```tool_outputs?[\s\S]*?```/gi, '')
        .trim();
    }
  }

  const parsed = safeParseGeminiJson<T>(candidate);
  return sanitizeJsonStringsRecursive(parsed);
}

/**
 * Thu thập CHỈ văn bản trả lời cuối cùng từ GenerateContentResponse,
 * bỏ qua phần thought nội bộ, executableCode và codeExecutionResult.
 */
function extractCleanTextFromResponse(response: {
  text?: string;
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
        executableCode?: unknown;
        codeExecutionResult?: unknown;
      }>;
    };
  }>;
}): { cleanText: string; usedPythonTool: boolean } {
  const parts = response.candidates?.[0]?.content?.parts || [];
  let usedPythonTool = false;
  const textChunks: string[] = [];

  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    if (part.executableCode || part.codeExecutionResult) {
      usedPythonTool = true;
      continue;
    }
    if (part.thought) continue;
    if (typeof part.text === 'string' && part.text.trim()) {
      textChunks.push(part.text);
    }
  }

  const cleanText =
    textChunks.length > 0 ? textChunks.join('\n') : (response.text || '').trim();
  return { cleanText, usedPythonTool };
}

/**
 * Gọi chuỗi model Python codeExecution (gemini-2.5-pro -> gemini-2.5-flash -> gemini-2.5-flash-lite):
 * - Gặp 429 "PerDay": chuyển ngay sang model kế tiếp (< 0.5s).
 * - Gặp 429 "PerMinute" / 503: chờ 4 giây thử lại rồi mới chuyển model.
 */
export async function generateCodeExecutionJsonWithValve<T>(params: {
  ai?: GoogleGenAI;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  parts: Part[];
  systemInstruction: string;
  temperature?: number;
  totalBudgetMs?: number;
  perAttemptTimeoutMs?: number;
}): Promise<{ data: T; modelUsed: string; usedPythonTool: boolean }> {
  const cleanParts = sanitizeParts(params.parts);
  if (cleanParts.length === 0) {
    throw new GeminiApiError('Nội dung gửi lên Gemini AI bị rỗng.', 400);
  }

  const totalBudgetMs = params.totalBudgetMs ?? 45_000;
  const maxPerAttemptMs =
    typeof params.perAttemptTimeoutMs === 'number' && params.perAttemptTimeoutMs > 0
      ? params.perAttemptTimeoutMs
      : totalBudgetMs >= 30_000
      ? 24_000
      : 16_000;

  const outcome = await callGeminiSmart<{
    data: T;
    modelUsed: string;
    usedPythonTool: boolean;
  }>(
    params.teacherId,
    {
      ...(params.ai ? { aiClient: params.ai } : {}),
      contents: [{ role: 'user', parts: cleanParts }],
      config: {
        systemInstruction: params.systemInstruction,
        temperature: params.temperature ?? 0.05,
        tools: [{ codeExecution: {} }],
      },
      totalBudgetMs,
      perMinuteDelayMs: 0,
      perAttemptTimeoutMs: (_model, remainingMs) =>
        Math.min(remainingMs, maxPerAttemptMs),
      transformResponse: (response, model, candidate) => {
        const { cleanText, usedPythonTool } = extractCleanTextFromResponse(response);
        if (!cleanText.trim()) {
          throw new Error(`Model ${model} trả về phản hồi rỗng.`);
        }
        const candidateObj = typeof candidate === 'string' ? null : candidate;
        const baseLabel = candidateObj?.label || model;
        const data = extractFinalSolutionPayload<T>(cleanText);
        const modelUsed = usedPythonTool ? baseLabel : `${model} (Vision)`;
        return { data, modelUsed, usedPythonTool };
      },
    },
    HSG_CODE_EXECUTION_ATTEMPTS,
    {
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      taskMode: 'deep',
    }
  );

  return outcome.transformed;
}

/**
 * Chuẩn hóa thang điểm rubric tự luận HSG về bội số 0.25 điểm và tổng bằng đúng targetPoints.
 */
export function normalizeHsgRubricToQuarterSteps(
  rawRubric: EssayRubricStep[],
  targetPoints: number
): EssayRubricStep[] {
  const safeTarget = Math.max(0.25, Math.round(targetPoints * 4) / 4);
  if (!Array.isArray(rawRubric) || rawRubric.length === 0) {
    return [
      {
        step: 'Bước 1',
        description: 'Trình bày lập luận đúng, chứng minh chặt chẽ và kết luận chính xác',
        points: safeTarget,
      },
    ];
  }

  const cleaned = rawRubric
    .map((r, idx) => ({
      step: (r.step || `Ý ${idx + 1}`).trim(),
      description: normalizeQuestionContent(r.description || '').trim(),
      points: Math.max(0.25, Math.round((Number(r.points) || 0.25) * 4) / 4),
    }))
    .filter((r) => r.description.length > 0);

  if (cleaned.length === 0) {
    return [
      {
        step: 'Bước 1',
        description: 'Trình bày lời giải hoàn chỉnh đúng đáp án',
        points: safeTarget,
      },
    ];
  }

  const currentSum = cleaned.reduce((acc, s) => acc + s.points, 0);
  if (Math.abs(currentSum - safeTarget) < 0.01) {
    return cleaned;
  }

  let remainingUnits = Math.max(1, Math.round(safeTarget * 4));
  const scaled = cleaned.map((item, idx) => {
    if (idx === cleaned.length - 1) {
      const pts = Math.max(0.25, remainingUnits / 4);
      return { ...item, points: pts };
    }
    const maxAllowedUnits = Math.max(1, remainingUnits - (cleaned.length - 1 - idx));
    const desiredUnits = Math.max(
      1,
      Math.round(((item.points / Math.max(0.25, currentSum)) * safeTarget) * 4)
    );
    const units = Math.min(maxAllowedUnits, desiredUnits);
    remainingUnits -= units;
    return { ...item, points: units / 4 };
  });

  // Nếu tổng vẫn lệch do min 0.25, điều chỉnh vào bước lớn nhất
  const finalSum = scaled.reduce((acc, s) => acc + s.points, 0);
  const diff = Math.round((safeTarget - finalSum) * 100) / 100;
  if (Math.abs(diff) >= 0.01 && scaled.length > 0) {
    const lastIdx = scaled.length - 1;
    scaled[lastIdx] = {
      ...scaled[lastIdx],
      points: Math.max(0.25, Math.round((scaled[lastIdx].points + diff) * 100) / 100),
    };
  }
  return scaled;
}

/**
 * Bóc tách đề HSG từ PDF / Nhiều ảnh chụp / Word (.docx):
 * - Nếu hasFileAnswers = true: trích xuất nguyên văn 100% + ghép lời giải & biểu điểm sẵn từ file (bỏ qua giải lại).
 * - Nếu hasFileAnswers = false: trích xuất nguyên văn danh sách câu hỏi + hình vẽ/ảnh cắt để frontend chạy cuốn chiếu Python giải từng câu.
 */
export async function parseHsgExamFromFileWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  subject?: string;
  hasFileAnswers: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<ParsedExamData> {
  const inputSnippet = params.parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.fallbackTitle || ''} ${inputSnippet}`
  );
  const usesPython = subjectUsesPythonCodeExecution(resolvedSubject);
  const chemNote =
    resolvedSubject === 'Hóa học'
      ? `\n   - Với công thức hóa học / ion / phương trình phản ứng: chuyển sang \`\\\\ce{...}\` trong \`$...$\` hoặc \`$$...$$\`.`
      : '';
  const sharedPassageNote =
    '\n   - Nếu nhiều câu chia sẻ chung ngữ liệu Đọc hiểu / bài thơ / tư liệu, nhóm vào `shared_passage_id`, `shared_passage_title`, `shared_passage` (không lặp lại nguyên văn ở mỗi câu).';

  const systemInstruction = params.hasFileAnswers
    ? `Bạn là chuyên gia số hóa đề thi Học sinh giỏi (HSG) môn ${resolvedSubject} với độ trung thực nguyên văn 100%.
TÀI LIỆU ĐẦU VÀO ĐÃ CÓ SẴN ĐÁP ÁN / HƯỚNG DẪN CHẤM.

NHIỆM VỤ:
1. Bóc tách toàn bộ câu hỏi nguyên văn 100% (từng chữ, từng giả thiết, công thức LaTeX bọc trong $...$ hoặc $$...$$, bảng số liệu chuẩn Markdown/HTML) từ file gốc.
   - Đề HSG chủ yếu là Tự luận ("essay"), KHÔNG gán nhầm câu Tự luận sang "short_answer" hay "multiple_choice" trừ khi đề thực sự có phần Trắc nghiệm riêng.
   - Giữ chính xác điểm số từng câu (VD: 4.0, 3.0, 5.0 điểm — tổng thường là 20 hoặc 10 điểm).
   - TUYỆT ĐỐI KHÔNG tự ý sửa đề bài, không bỏ qua dữ kiện, không viết "Câu 1:" đầu prompt.${chemNote}${sharedPassageNote}
2. KHỚP NGUYÊN VĂN ĐÁP ÁN & BIỂU ĐIỂM TỪ FILE (KHÔNG TỰ GIẢI LẠI):
   - Tìm phần Đáp án / Hướng dẫn giải / Thang điểm ở cuối file cho từng câu:
     + Đặt answer_source = "file", trích xuất đầy đủ lời giải chi tiết có sẵn vào "solution" (hoặc "explanation"/"correct_answer" nếu có phần TN), và trích xuất từng bước chấm vào "rubric" (step, description, points).
     + Nếu file chỉ có câu đề mà thực sự khuyết lời giải cho câu nào -> đặt answer_source = "missing" cho riêng câu đó.
3. BẢO TOÀN HÌNH IN GỐC & DỰNG LẠI HÌNH VẼ TAY CHUẨN SGK:
   - Với đề in sẵn (PDF in / ảnh chụp đề in nét máy tính / Word): đặt \`figure_handwritten = false\`, giữ nguyên ảnh gốc qua \`source_image_ref="DOCX_IMG_k"\` hoặc \`figure_page\` + \`figure_bbox\` (không vẽ SVG/ASCII).
   - Chỉ khi ảnh/trang có HÌNH VẼ TAY (nét bút tay run/sketch): đặt \`figure_handwritten = true\` cùng \`figure_page\` + \`figure_bbox\` (hoặc \`source_image_ref\`) để hệ thống tự dựng lại thành hình chuẩn SGK.
   - Tuyệt đối không dùng <br>, không để sót <img src="DOCX_IMG_..." /> trong prompt.
4. CHUẨN KÝ HIỆU GIỚI HẠN & TỔNG SGK VIỆT NAM:
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`
    : `Bạn là chuyên gia số hóa ĐỀ THI HỌC SINH GIỎI (HSG) môn ${resolvedSubject} (từ PDF, Nhiều ảnh chụp đề thi hoặc Word .docx).
CHẾ ĐỘ HIỆN TẠI: BÓC TÁCH NGUYÊN VĂN ĐỀ TRẮNG (CHƯA CẦN TỰ GIẢI ĐÁP ÁN — BƯỚC GIẢI CHUYÊN SÂU${usesPython ? ' BẰNG PYTHON' : ''} SẼ CHẠY CUỐN CHIẾU TỪNG CÂU SAU ĐÓ).

NHIỆM VỤ:
1. Bóc tách 100% nguyên văn TẤT CẢ các câu hỏi trong đề theo đúng thứ tự, giữ nguyên từng chữ, từng công thức (chuyển sang LaTeX $...$ / $$...$$ escape backslash JSON), bảng số liệu.
   - Đề thi HSG chủ yếu là Tự luận -> đưa vào mảng "essay" (trừ khi đề gốc thực sự có mục Trắc nghiệm rõ ràng).
   - Trích đúng điểm từng câu (nếu đề không ghi điểm từng câu, tự chia đều hợp lý tổng 20 điểm hoặc 10 điểm).
   - TUYỆT ĐỐI KHÔNG viết tiền tố "Câu 1:" vào đầu prompt.${chemNote}${sharedPassageNote}
2. VÌ ĐÂY LÀ ĐỀ TRẮNG CẦN TỐC ĐỘ BÓC TÁCH NHANH:
   - Đặt answer_source = "missing", để solution = "", rubric = [] (hoặc explanation = "", correct_answer = "MISSING" nếu có TN) để chuyển ngay cho mô-đun giải chuyên sâu từng câu một.
3. BẢO TOÀN HÌNH IN GỐC & DỰNG LẠI HÌNH VẼ TAY CHUẨN SGK:
   - Với đề in sẵn (PDF in / ảnh đề in / Word): đặt \`figure_handwritten = false\`, điền \`source_image_ref="DOCX_IMG_k"\` hoặc \`figure_page\` + \`figure_bbox = [ymin, xmin, ymax, xmax]\` giữ nguyên ảnh gốc.
   - Chỉ khi gặp HÌNH VẼ TAY (nét bút tay/sketch): đặt \`figure_handwritten = true\` kèm \`figure_page\` + \`figure_bbox\` để hệ thống tự dựng lại thành hình chuẩn SGK. Không có hình -> figure_page = 0, figure_bbox = [].
4. CHUẨN KÝ HIỆU GIỚI HẠN & TỔNG SGK VIỆT NAM:
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`;

  const { data: parsed, modelUsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: params.parts,
    systemInstruction,
    responseSchema: EXAM_LITERAL_EXTRACTION_SCHEMA,
    modelChain: GEMINI_FREE_MODEL_CHAIN,
    temperature: 0.05,
    firstChunkTimeoutMs: 10_000,
    totalBudgetMs: 42_000,
  });

  const protectDocxTokens = (text?: string): string | undefined =>
    typeof text === 'string'
      ? text.replace(
          /<img\b[^>]*\bsrc\s*=\s*(?:"(DOCX_IMG_\d+)"|'(DOCX_IMG_\d+)')[^>]*>/gi,
          (_full, g1, g2) => `[[__${(g1 || g2).toUpperCase()}__]]`
        )
      : text;
  const restoreDocxTokens = (text: string): string =>
    text.replace(/\[\[__(DOCX_IMG_\d+)__\]\]/gi, '<img src="$1" />');

  const markSource = <T extends Record<string, unknown>>(list: T[], checkSolved: (q: T) => boolean) =>
    list.map((q) => {
      const hasFile = params.hasFileAnswers && q.answer_source !== 'missing' && checkSolved(q);
      return {
        ...q,
        answer_source: hasFile ? 'file' : undefined,
      };
    });

  const prepped: ParsedExamData = {
    title: parsed?.title || params.fallbackTitle || `Đề thi Học sinh giỏi môn ${resolvedSubject}`,
    description: parsed?.description || '',
    subject: resolvedSubject,
    multiple_choice: Array.isArray(parsed?.multiple_choice)
      ? markSource(
          parsed.multiple_choice.map((q) => ({
            ...q,
            options: Array.isArray(q.options)
              ? q.options.map((o) => ({ ...o, text: protectDocxTokens(o?.text) || '' }))
              : [],
          })) as unknown as Array<Record<string, unknown>>,
          (q) => ['A', 'B', 'C', 'D'].includes(String(q.correct_answer || '').trim().toUpperCase())
        ) as unknown as ParsedExamData['multiple_choice']
      : [],
    true_false: Array.isArray(parsed?.true_false)
      ? markSource(
          parsed.true_false.map((q) => ({
            ...q,
            statements: Array.isArray(q.statements)
              ? q.statements.map((st) => ({ ...st, text: protectDocxTokens(st?.text) || '' }))
              : [],
          })) as unknown as Array<Record<string, unknown>>,
          (q) => Array.isArray(q.statements) && q.statements.length > 0
        ) as unknown as ParsedExamData['true_false']
      : [],
    short_answer: Array.isArray(parsed?.short_answer)
      ? markSource(
          parsed.short_answer as unknown as Array<Record<string, unknown>>,
          (q) => Boolean(String(q.correct_answer ?? '').trim())
        ) as unknown as ParsedExamData['short_answer']
      : [],
    essay: Array.isArray(parsed?.essay)
      ? markSource(
          parsed.essay as unknown as Array<Record<string, unknown>>,
          (q) =>
            Boolean(String(q.solution ?? '').trim()) ||
            (Array.isArray(q.rubric) && q.rubric.length > 0)
        ) as unknown as ParsedExamData['essay']
      : [],
  };

  const normalized = normalizeParsedExam(prepped, params.fallbackTitle, resolvedSubject);
  const mappedEssay = normalized.essay.map((q, idx) => {
    const rawQ = parsed?.essay?.[idx];
    const hasFileSol =
      params.hasFileAnswers &&
      q.answer_source === 'file' &&
      (Boolean(q.solution.trim()) || (Array.isArray(rawQ?.rubric) && rawQ.rubric.length > 0));
    return {
      ...q,
      cognitive_level: q.cognitive_level || 'VDC',
      ...(hasFileSol
        ? { answer_source: 'file' as const }
        : {
            solution: params.hasFileAnswers ? q.solution : '',
            rubric: params.hasFileAnswers ? q.rubric : [],
            answer_source: undefined,
          }),
    };
  });

  const resultExam: ParsedExamData = {
    ...normalized,
    parse_mode: params.hasFileAnswers ? 'extract_with_answers' : 'extract_and_solve',
    model_used: modelUsed,
    skipped_deep_solve: Boolean(params.hasFileAnswers),
    multiple_choice: normalized.multiple_choice.map((q) => ({
      ...q,
      options: q.options.map((o) => ({ ...o, text: restoreDocxTokens(o.text) })),
    })),
    true_false: normalized.true_false.map((q) => ({
      ...q,
      statements: q.statements.map((st) => ({ ...st, text: restoreDocxTokens(st.text) })),
    })),
    essay: mappedEssay,
  };

  return reconstructHandwrittenFiguresInExamWithGemini({
    exam: resultExam,
    sourceParts: params.parts,
    subject: resolvedSubject,
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
  });
}

function getDefaultHsgTopics(subject: ExamSubject): string[] {
  switch (subject) {
    case 'Vật lý':
      return [
        'Cơ học vật rắn và Chuyển động',
        'Nhiệt động lực học và Khí lý tưởng',
        'Điện trường, Tụ điện và Mạch điện không đổi',
        'Từ trường và Cảm ứng điện từ',
        'Dao động cơ, Sóng hoặc Quang học thực nghiệm',
      ];
    case 'Hóa học':
      return [
        'Tốc độ phản ứng và Cân bằng hóa học nhiệt động',
        'Điện hóa học và Pin điện',
        'Hóa học vô cơ và Kim loại / Phức chất',
        'Tổng hợp hữu cơ, Ester, Cơ chế phản ứng',
        'Thí nghiệm thực hành, Chuẩn độ và Xác định cấu tạo chất',
      ];
    case 'Sinh học':
      return [
        'Sinh học tế bào và Chuyển hóa vật chất - năng lượng',
        'Sinh lý thực vật / động vật',
        'Di truyền phân tử và Điều hòa hoạt động gen',
        'Quy luật di truyền và Phả hệ học',
        'Di truyền quần thể, Tiến hóa và Sinh thái học',
      ];
    case 'Tin học':
      return [
        'Số học, Xử lý xâu ký tự và Tối ưu độ phức tạp',
        'Tham lam, Hai con trỏ và Tìm kiếm nhị phân',
        'Quy hoạch động và Tổ hợp',
        'Lý thuyết đồ thị (BFS, DFS, Đường đi ngắn nhất, Cây)',
      ];
    case 'Ngữ văn':
      return [
        'Nghị luận xã hội (Bàn luận tư tưởng, đạo lý / vấn đề thế hệ trẻ)',
        'Nghị luận văn học (Lý luận văn học và phân tích tác phẩm)',
      ];
    case 'Tiếng Anh':
      return [
        'Key Word Transformation & Sentence Manipulation',
        'Chart / Table / Process Academic Report',
        'Academic Discursive / Opinion Essay',
      ];
    case 'Lịch sử':
      return [
        'Lịch sử thế giới hiện đại & Quan hệ quốc tế',
        'Cách mạng tháng Tám và Kháng chiến bảo vệ Tổ quốc',
        'Công cuộc Đổi mới, Chủ quyền biển đảo và Đối ngoại Việt Nam',
      ];
    case 'Địa lý':
      return [
        'Địa lý tự nhiên Việt Nam & Biến đổi khí hậu',
        'Địa lý dân cư & Chuyển dịch cơ cấu kinh tế',
        'Phân tích bảng số liệu, biểu đồ các ngành & vùng kinh tế',
      ];
    case 'GDKT & PL':
      return [
        'Tăng trưởng kinh tế, Thị trường & Chính sách kinh tế vĩ mô',
        'Doanh nghiệp, Pháp luật lao động, Thuế & Bảo hiểm',
        'Quyền công dân, Pháp luật dân sự & Hội nhập kinh tế quốc tế',
      ];
    case 'Công nghệ':
      return [
        'Vẽ kĩ thuật và Quy trình thiết kế kĩ thuật',
        'Công nghệ cơ khí, Động cơ và Tự động hóa',
        'Hệ thống điện, Mạch điện – Điện tử ứng dụng',
        'Ứng dụng công nghệ cao trong Nông – Lâm – Thủy sản',
      ];
    case 'Toán học':
    default:
      return [
        'Hàm số, cực trị và tham số / Khảo sát',
        'Phương trình, hệ phương trình và Bất đẳng thức',
        'Dãy số, giới hạn và Phương trình hàm',
        'Hình học phẳng / Hình học không gian tổng hợp',
        'Số học, Chia hết và Tổ hợp - Xác suất nâng cao',
      ];
  }
}

/**
 * Lập dàn ý khung đề HSG (tự luận chuyên sâu mọi môn GDPT 2018, tổng 20 hoặc 10 điểm).
 */
export async function planHsgExamWithGemini(params: {
  title?: string;
  subject?: string;
  level: HsgExamLevel;
  totalPoints: 20 | 10;
  questionCount: number;
  topicsPrompt: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{ plan: HsgExamPlan; modelUsed: string }> {
  const safeCount = Math.max(1, Math.min(12, Math.round(params.questionCount || 5)));
  const safeTotalPoints = params.totalPoints === 10 ? 10 : 20;
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.title || ''} ${params.topicsPrompt || ''}`
  );
  const defaultTopics = getDefaultHsgTopics(resolvedSubject);

  const systemInstruction = `Bạn là Trưởng ban ra đề Học sinh giỏi môn ${resolvedSubject} (${params.level}).
Hãy lập DÀN Ý CẤU TRÚC ĐỀ THI HSG gồm ĐÚNG ${safeCount} câu Tự luận chuyên sâu với tổng điểm CHÍNH XÁC là ${safeTotalPoints} điểm (điểm mỗi câu là bội số của 0.25 hoặc 0.5).

Trả về JSON hợp lệ theo mẫu:
{
  "title": "Đề luyện thi ${params.level} môn ${resolvedSubject}",
  "description": "Cấu trúc ${safeCount} câu Tự luận · Thang điểm ${safeTotalPoints}",
  "slots": [
    {
      "question_number": 1,
      "points": 4.0,
      "topic": "Chuyên đề / Chủ đề cụ thể của Câu 1",
      "difficulty_note": "Mức độ phân hóa chuyên sâu",
      "needs_figure": false
    }
  ]
}`;

  const userPrompt = [
    `Môn học: ${resolvedSubject}`,
    `Cấp độ thi: ${params.level}`,
    `Thang điểm tổng: ${safeTotalPoints} điểm`,
    `Số câu Tự luận: ${safeCount} câu`,
    params.title?.trim() ? `Tiêu đề mong muốn: ${params.title.trim()}` : '',
    params.topicsPrompt.trim()
      ? `Mô tả / Chuyên đề từ giáo viên:\n${params.topicsPrompt.trim()}`
      : `Phân bổ cân đối các mảng trọng tâm HSG môn ${resolvedSubject}: ${defaultTopics.join('; ')}.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const { data: rawPlan, modelUsed } = await generateStructuredJsonWithFallback<{
    title?: string;
    description?: string;
    slots?: Array<{
      question_number?: number;
      points?: number;
      topic?: string;
      difficulty_note?: string;
      needs_figure?: boolean;
    }>;
  }>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: GEMINI_FREE_MODEL_CHAIN,
    temperature: 0.2,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 28_000,
  });

  // Phân bổ lại điểm về đúng bội số 0.25 và tổng chuẩn xác = safeTotalPoints
  const rawSlots = Array.isArray(rawPlan?.slots) ? rawPlan.slots : [];

  const basePts = Math.floor((safeTotalPoints * 4) / safeCount) / 4;
  let remQuarterUnits = Math.round(safeTotalPoints * 4) - Math.round(basePts * 4) * safeCount;

  const slots: HsgBlueprintSlot[] = Array.from({ length: safeCount }, (_, idx) => {
    const src = rawSlots[idx];
    const extraQuarter = remQuarterUnits > 0 ? 0.25 : 0;
    if (remQuarterUnits > 0) remQuarterUnits -= 1;

    const rawPt = Number(src?.points);
    const defaultPt = Math.round((basePts + extraQuarter) * 100) / 100;
    return {
      question_number: idx + 1,
      points: rawPt > 0 ? Math.round(rawPt * 4) / 4 : defaultPt,
      topic:
        typeof src?.topic === 'string' && src.topic.trim()
          ? src.topic.trim()
          : defaultTopics[idx % defaultTopics.length],
      difficulty_note:
        typeof src?.difficulty_note === 'string' && src.difficulty_note.trim()
          ? src.difficulty_note.trim()
          : params.level,
      needs_figure: Boolean(src?.needs_figure),
    };
  });

  // Đảm bảo tổng điểm các slot bằng chính xác safeTotalPoints
  const sumPts = slots.reduce((s, x) => s + x.points, 0);
  if (Math.abs(sumPts - safeTotalPoints) > 0.01) {
    let rem = Math.round(safeTotalPoints * 4);
    for (let i = 0; i < slots.length; i += 1) {
      if (i === slots.length - 1) {
        slots[i].points = Math.max(0.5, rem / 4);
      } else {
        const share = Math.max(
          1,
          Math.min(rem - (slots.length - 1 - i), Math.round((slots[i].points / Math.max(1, sumPts)) * safeTotalPoints * 4))
        );
        slots[i].points = share / 4;
        rem -= share;
      }
    }
  }

  return {
    plan: {
      title:
        (rawPlan?.title || params.title || `Đề luyện thi ${params.level} môn ${resolvedSubject}`).trim(),
      description:
        (rawPlan?.description || `${params.level} · ${safeCount} câu Tự luận · Thang điểm ${safeTotalPoints}`).trim(),
      total_points: safeTotalPoints,
      level: params.level,
      slots,
    },
    modelUsed,
  };
}

/**
 * Biên soạn DUY NHẤT 01 câu Tự luận HSG theo Môn học (bật Python codeExecution cho KHTN/Tin;
 * dùng suy luận Rubric chuyên sâu không chạy code cho Ngữ văn / Tiếng Anh / Sử / Địa / GDKT&PL).
 */
export async function generateSingleHsgQuestionWithPythonGemini(params: {
  examTitle: string;
  subject?: string;
  level: HsgExamLevel;
  totalPoints: number;
  questionNumber: number;
  totalQuestions: number;
  points: number;
  topicHint: string;
  difficultyNote?: string;
  topicsDescription?: string;
  needsFigure?: boolean;
  avoidTopics?: string[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  question: ParsedExamData['essay'][number];
  modelUsed: string;
  usedPythonTool: boolean;
}> {
  const qNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Math.round(Number(params.points) * 4) / 4 : 4.0;
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.topicHint || ''} ${params.topicsDescription || ''}`
  );
  const usesPython = subjectUsesPythonCodeExecution(resolvedSubject);
  const domainRules = getSubjectDomainQualityRules(resolvedSubject);
  const persona = getSubjectExpertPersona(resolvedSubject, 'hsg');

  const jsonTemplate = `{
  "question_number": ${qNum},
  "points": ${targetPoints},
  "cognitive_level": "${qNum === 1 ? 'VD' : 'VDC'}",
  "question_text": "...",
  "shared_passage_id": null,
  "shared_passage_title": null,
  "shared_passage": null,
  "variation_table": null,
  "function_graph": null,
  "svg_code": null,
  "solution": "Lời giải chi tiết từng bước / dàn ý chuẩn mực...\\n\\n**Vậy ...**",
  "rubric": [
    { "step": "Bước 1", "description": "Tiêu chí / nội dung bước chấm chi tiết", "points": 0.5 },
    { "step": "Bước 2", "description": "Triển khai / phân tích / biến đổi trung gian", "points": 0.5 }
  ]
}`;

  const userPrompt = [
    `ĐỀ THI: ${params.examTitle} (${params.level} · Tổng ${params.totalPoints} điểm)`,
    `MÔN HỌC: ${resolvedSubject}`,
    `CÂU CẦN BIÊN SOẠN: Câu ${qNum}/${params.totalQuestions} (${targetPoints} điểm)`,
    `CHUYÊN ĐỀ / CHỦ ĐỀ: ${params.topicHint}`,
    params.difficultyNote ? `YÊU CẦU PHÂN HÓA: ${params.difficultyNote}` : '',
    params.needsFigure
      ? 'LƯU Ý HÌNH VẼ: Nên kèm hình vẽ minh họa chuẩn nét (`svg_code` hoặc `function_graph` / `variation_table`) phù hợp với bài toán.'
      : '',
    params.topicsDescription ? `BỐI CẢNH ĐỀ TỪ GIÁO VIÊN: ${params.topicsDescription}` : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG NỘI DUNG / SỐ LIỆU VỚI CÁC CÂU ĐÃ TẠO:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  let rawQ: Record<string, unknown>;
  let modelUsed: string;
  let usedPythonTool = false;

  if (usesPython) {
    const systemInstruction = `Bạn là ${persona} (${params.level}, thang điểm ${params.totalPoints}).

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Biên soạn DUY NHẤT 01 câu Tự luận HSG chất lượng cao cho Câu số ${qNum}/${params.totalQuestions} (${targetPoints} điểm) theo đúng chuyên đề yêu cầu.

BẮT BUỘC DÙNG CÔNG CỤ THỰC THI MÃ PYTHON (codeExecution) ĐỂ KIỂM CHỨNG 100%:
- Trước khi chốt đề bài và lời giải, hãy TỰ VIẾT VÀ CHẠY CODE PYTHON (\`sympy\`, \`math\`, \`fractions\`, \`itertools\`) để thiết kế số liệu chuẩn xác, giải độc lập bài toán/cân bằng phản ứng/kiểm tra công thức và thay ngược kết quả vào giả thiết ban đầu để xác nhận đúng tuyệt đối 100%.

${domainRules}

QUY CHUẨN LỜI GIẢI & THANG ĐIỂM HSG (KHÔNG ĐƯỢC VIẾT CHUNG CHUNG):
- \`solution\`: lập luận chặt chẽ từng bước không bỏ bước, kết thúc bằng dòng in đậm \`**Vậy ...**\`.
- \`rubric\`: chia chi tiết từng ý nhỏ tới bước \`0.25 điểm\` và tổng các bước bằng CHÍNH XÁC \`${targetPoints}\`.
- \`question_text\`: bọc công thức Toán/Lý trong \`$...$\` hoặc \`$$...$$\`, Hóa học trong \`$\\\\ce{...}$\`, KHÔNG ghi tiền tố \`Câu ${qNum}:\`.
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}
- ${VISUAL_JSON_SCHEMA_NOTE}

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (ẨN CODE PYTHON KHỎI KẾT QUẢ CUỐI):
Sau khi chạy Python xong, hãy bọc DUY NHẤT JSON kết quả cuối cùng trong cặp thẻ <FINAL_SOLUTION> và </FINAL_SOLUTION>. Không đặt code Python bên trong cặp thẻ này và nhớ escape hai dấu gạch chéo ngược JSON (\\\\frac, \\\\ce, \\\\sqrt...).
<FINAL_SOLUTION>
${jsonTemplate}
</FINAL_SOLUTION>`;

    const execResult = await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: [{ text: userPrompt }],
      systemInstruction,
      temperature: 0.05,
      totalBudgetMs: 54_000,
    });
    rawQ = execResult.data;
    modelUsed = execResult.modelUsed;
    usedPythonTool = execResult.usedPythonTool;
  } else {
    const systemInstruction = `Bạn là ${persona} (${params.level}, thang điểm ${params.totalPoints}).

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Biên soạn DUY NHẤT 01 câu Tự luận HSG chất lượng cao cho Câu số ${qNum}/${params.totalQuestions} (${targetPoints} điểm) theo đúng chuyên đề yêu cầu.

${domainRules}

${getSubjectSolutionAndVerificationRules(resolvedSubject, false)}

${VISUAL_JSON_SCHEMA_NOTE}
- Thang điểm \`rubric\` PHẢI chia chi tiết từng tiêu chí nhỏ đến \`0.25\` hoặc \`0.5\` điểm có tổng bằng CHÍNH XÁC \`${targetPoints}\`.
- KHÔNG ghi tiền tố \`Câu ${qNum}:\` vào đầu \`question_text\`.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU (KHÔNG BỌC MARKDOWN):
${jsonTemplate}`;

    const deepResult = await generateStructuredJsonWithFallback<Record<string, unknown>>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: [{ text: userPrompt }],
      systemInstruction,
      modelChain: GEMINI_DEEP_REASONING_CHAIN,
      temperature: 0.25,
      firstChunkTimeoutMs: 10_000,
      totalBudgetMs: 45_000,
    });
    rawQ = deepResult.data;
    modelUsed = deepResult.modelUsed;
    usedPythonTool = false;
  }

  const promptRaw =
    typeof rawQ.question_text === 'string' && rawQ.question_text.trim()
      ? rawQ.question_text
      : typeof rawQ.prompt === 'string'
      ? rawQ.prompt
      : '';
  const svgCode = sanitizeSvgMarkup(rawQ.svg_code ?? rawQ.figure_svg);
  const rawRubric = Array.isArray(rawQ.rubric)
    ? (rawQ.rubric as Array<Record<string, unknown>>).map((r, idx) => ({
        step: String(r?.step || `Bước ${idx + 1}`),
        description: String(r?.description || ''),
        points: Number(r?.points) || 0.25,
      }))
    : [];

  const normalized = normalizeParsedExam(
    {
      title: params.examTitle,
      description: '',
      subject: resolvedSubject,
      multiple_choice: [],
      true_false: [],
      short_answer: [],
      essay: [
        {
          question_number: qNum,
          points: targetPoints,
          cognitive_level: rawQ.cognitive_level === 'VD' ? 'VD' : 'VDC',
          prompt: promptRaw,
          ...(typeof rawQ.shared_passage_id === 'string' && rawQ.shared_passage_id.trim()
            ? { shared_passage_id: rawQ.shared_passage_id.trim() }
            : {}),
          ...(typeof rawQ.shared_passage_title === 'string' && rawQ.shared_passage_title.trim()
            ? { shared_passage_title: rawQ.shared_passage_title.trim() }
            : {}),
          ...(typeof rawQ.shared_passage === 'string' && rawQ.shared_passage.trim()
            ? { shared_passage: rawQ.shared_passage.trim() }
            : {}),
          ...(svgCode ? { figure_svg: svgCode } : {}),
          ...(rawQ.variation_table && typeof rawQ.variation_table === 'object'
            ? { variation_table: rawQ.variation_table as ParsedExamData['essay'][number]['variation_table'] }
            : {}),
          ...(rawQ.function_graph && typeof rawQ.function_graph === 'object'
            ? { function_graph: rawQ.function_graph as ParsedExamData['essay'][number]['function_graph'] }
            : {}),
          solution: typeof rawQ.solution === 'string' ? rawQ.solution : '',
          rubric: normalizeHsgRubricToQuarterSteps(rawRubric, targetPoints),
        },
      ],
    },
    params.examTitle,
    resolvedSubject
  );

  const item = normalized.essay[0];
  if (!item || !item.prompt.trim()) {
    throw new GeminiApiError(
      `AI chưa trả về nội dung hợp lệ cho Câu ${qNum}. Vui lòng thử lại.`,
      500
    );
  }

  return {
    question: {
      ...item,
      question_number: qNum,
      points: targetPoints,
      rubric: normalizeHsgRubricToQuarterSteps(item.rubric, targetPoints),
      answer_source: 'ai',
    },
    modelUsed,
    usedPythonTool,
  };
}

function getHsgSolveJsonTemplate(part: ExamMatrixPartKey, targetPoints: number): string {
  if (part === 'multiple_choice') {
    return `{
  "correct_answer": "B",
  "explanation": "Nêu gọn ĐKXĐ / mấu chốt phép tính kiểm chứng (1–3 dòng) và chốt: Chọn B."
}`;
  }
  if (part === 'true_false') {
    return `{
  "statements": [
    { "label": "a", "is_true": true },
    { "label": "b", "is_true": false },
    { "label": "c", "is_true": true },
    { "label": "d", "is_true": false }
  ],
  "explanation": "Chốt gọn từng ý: a) Đúng (...); b) Sai (...); c) Đúng (...); d) Sai (...)."
}`;
  }
  if (part === 'short_answer') {
    return `{
  "correct_answer": "12,5",
  "accepted_variants": ["12.5", "25/2"],
  "explanation": "Lời giải chi tiết từng bước (nêu rõ ĐKXĐ, đơn vị, từng bước biến đổi, kiểm chứng ngược, chỉ làm tròn ở bước cuối) dẫn tới con số đáp án duy nhất."
}`;
  }
  return `{
  "solution": "Lời giải Tự luận chi tiết từng bước (nêu rõ ĐKXĐ, dữ kiện hình/đồ thị nếu có, biến đổi trung gian, điều kiện dấu bằng) và kết thúc bằng **Vậy ...**",
  "rubric": [
    { "step": "Ý 1 - Bước 1", "description": "Đặt điều kiện và phân tích giả thiết", "points": 0.25 },
    { "step": "Ý 1 - Bước 2", "description": "Biến đổi đại số / giải tích / hình học trung gian", "points": 0.5 },
    { "step": "Kết luận", "description": "Kiểm tra điều kiện dấu '=' và chốt đáp số", "points": 0.25 }
  ]
}`;
}

export interface SolveConsistencyResult {
  ok: boolean;
  issues: string[];
}

function shouldUsePythonForSolve(resolvedSubject: ExamSubject, promptText: string): boolean {
  if (subjectUsesPythonCodeExecution(resolvedSubject)) {
    return true;
  }
  if (resolvedSubject === 'Địa lý' || resolvedSubject === 'Công nghệ') {
    return /(?:tính|bằng\s*bao\s*nhiêu|làm\s*tròn|tỉ\s*lệ|phần\s*trăm|mật\s*độ|tốc\s*độ\s*tăng\s*trưởng|công\s*suất|điện\s*áp|cường\s*độ|hiệu\s*suất|\d+(?:[.,]\d+)?\s*(?:%|kw|kva|kv|v|a|hz|n|j|w|°))/i.test(
      promptText || ''
    );
  }
  return false;
}

function parseStrictBooleanToken(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') {
    if (raw === 1) return true;
    if (raw === 0) return false;
    return null;
  }
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (['true', 'đúng', 'dung', 'đ', 'd', 't', 'yes', '1'].includes(clean)) return true;
    if (['false', 'sai', 's', 'f', 'no', '0'].includes(clean)) return false;
  }
  return null;
}

function parseMcAnswerLetterStrict(
  rawSolved: Record<string, unknown>,
  explanation: string
): 'A' | 'B' | 'C' | 'D' | null {
  const candidates = [
    rawSolved.correct_answer,
    rawSolved.answer,
    rawSolved.final_answer,
    rawSolved.selected_option,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    const match = trimmed.match(
      /^(?:đáp\s*án(?:\s*đúng)?(?:\s*là)?|chọn|phương\s*án)?\s*[:.]?\s*\*{0,2}\(?([A-D])\)?\*{0,2}(?:\s*[.:)]|$)/i
    );
    if (match) {
      return match[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    }
  }
  // Fallback cuối: chỉ suy luận từ câu chốt cuối cùng trong explanation nếu rõ ràng "Chọn B."
  const tailMatches = Array.from(
    (explanation || '')
      .slice(-300)
      .matchAll(/(?:chọn|đáp\s*án(?:\s*đúng)?(?:\s*là)?)\s*[:.]?\s*(?:\*{0,2}|\$?)\(?([A-D])\)?(?:\*{0,2}|\$?)(?=[\s.,;!?*)]|$)/gi)
  );
  if (tailMatches.length > 0) {
    return tailMatches[tailMatches.length - 1][1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
  }
  return null;
}

function parseTrueFalseStatementsStrict(
  rawSolved: Record<string, unknown>,
  origStatements: Array<{ label?: string; text?: string }>
): Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string; is_true: boolean }> | null {
  const expectedLabels = ['a', 'b', 'c', 'd'] as const;
  const rawArr = Array.isArray(rawSolved.statements)
    ? (rawSolved.statements as unknown[])
    : Array.isArray(rawSolved.results)
    ? (rawSolved.results as unknown[])
    : Array.isArray(rawSolved.answers)
    ? (rawSolved.answers as unknown[])
    : null;

  const rawMapObj =
    !rawArr &&
    rawSolved.statements &&
    typeof rawSolved.statements === 'object' &&
    !Array.isArray(rawSolved.statements)
      ? (rawSolved.statements as Record<string, unknown>)
      : rawSolved.answers &&
        typeof rawSolved.answers === 'object' &&
        !Array.isArray(rawSolved.answers)
      ? (rawSolved.answers as Record<string, unknown>)
      : null;

  const parsedList: Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string; is_true: boolean }> = [];

  for (let idx = 0; idx < expectedLabels.length; idx += 1) {
    const label = expectedLabels[idx];
    const orig =
      origStatements.find((s) => String(s?.label || '').trim().toLowerCase().startsWith(label)) ||
      origStatements[idx];

    let boolVal: boolean | null = null;
    if (rawArr) {
      const matched = rawArr.find((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const rec = entry as Record<string, unknown>;
        const rawLbl = String(rec.label ?? rec.id ?? '').trim().toLowerCase().replace(/[^a-d]/g, '');
        return rawLbl === label;
      });
      const targetEntry = matched ?? rawArr[idx];
      if (targetEntry && typeof targetEntry === 'object') {
        const rec = targetEntry as Record<string, unknown>;
        boolVal = parseStrictBooleanToken(rec.is_true ?? rec.value ?? rec.answer ?? rec.correct);
      } else {
        boolVal = parseStrictBooleanToken(targetEntry);
      }
    } else if (rawMapObj) {
      boolVal = parseStrictBooleanToken(rawMapObj[label] ?? rawMapObj[label.toUpperCase()]);
    } else if (label in rawSolved || label.toUpperCase() in rawSolved) {
      boolVal = parseStrictBooleanToken(rawSolved[label] ?? rawSolved[label.toUpperCase()]);
    }

    if (boolVal === null) {
      return null;
    }

    parsedList.push({
      label,
      text: orig?.text || '',
      is_true: boolVal,
    });
  }

  return parsedList;
}

function parseShortAnswerStrict(rawSolved: Record<string, unknown>): {
  correct_answer: string;
  accepted_variants: string[];
} | null {
  const candidates = [
    rawSolved.correct_answer,
    rawSolved.final_answer,
    rawSolved.answer,
    rawSolved.result,
  ];
  let chosen = '';
  for (const cand of candidates) {
    if (cand === undefined || cand === null) continue;
    const str = String(cand).trim();
    if (!str || /^(?:missing|null|undefined|n\/a|none)$/i.test(str)) continue;
    chosen = str;
    break;
  }
  if (!chosen) return null;

  const variants = Array.isArray(rawSolved.accepted_variants)
    ? rawSolved.accepted_variants.map((v) => String(v ?? '').trim()).filter(Boolean)
    : [];
  return {
    correct_answer: chosen,
    accepted_variants: variants,
  };
}

function normalizeShortAnswerNumericValue(raw: string): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\{,\}/g, '.')
    .replace(/,/g, '.')
    .replace(/\s+/g, '');
  if (!cleaned) return null;
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : null;
  }
  const fracMatch = cleaned.match(/^(-?\d+)\/(-?\d+)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
  }
  return null;
}

/**
 * So sánh tính tương đương đáp án giữa hai lượt giải độc lập (Pass 1 và Pass 2).
 */
export function areSolvedAnswersEquivalent(
  part: ExamMatrixPartKey,
  candA: ParsedExamData[ExamMatrixPartKey][number],
  candB: ParsedExamData[ExamMatrixPartKey][number]
): boolean {
  if (part === 'multiple_choice') {
    const a = String((candA as ParsedExamData['multiple_choice'][number]).correct_answer || '')
      .trim()
      .toUpperCase();
    const b = String((candB as ParsedExamData['multiple_choice'][number]).correct_answer || '')
      .trim()
      .toUpperCase();
    return Boolean(a && a === b);
  }
  if (part === 'true_false') {
    const stsA = (candA as ParsedExamData['true_false'][number]).statements || [];
    const stsB = (candB as ParsedExamData['true_false'][number]).statements || [];
    return (['a', 'b', 'c', 'd'] as const).every((lbl) => {
      const a = stsA.find((s) => s.label === lbl);
      const b = stsB.find((s) => s.label === lbl);
      return Boolean(a && b && Boolean(a.is_true) === Boolean(b.is_true));
    });
  }
  if (part === 'short_answer') {
    const rawA = String((candA as ParsedExamData['short_answer'][number]).correct_answer || '').trim();
    const rawB = String((candB as ParsedExamData['short_answer'][number]).correct_answer || '').trim();
    if (!rawA || !rawB) return false;
    const normStrA = rawA.replace(/\{,\}/g, '.').replace(/,/g, '.').replace(/\s+/g, '').toLowerCase();
    const normStrB = rawB.replace(/\{,\}/g, '.').replace(/,/g, '.').replace(/\s+/g, '').toLowerCase();
    if (normStrA === normStrB) return true;
    const numA = normalizeShortAnswerNumericValue(rawA);
    const numB = normalizeShortAnswerNumericValue(rawB);
    if (numA !== null && numB !== null) {
      return Math.abs(numA - numB) <= 1e-6;
    }
    return false;
  }
  return true;
}

/**
 * Kiểm tra tính nhất quán cục bộ giữa đáp án chốt (correct_answer / statements.is_true),
 * quy tắc làm tròn yêu cầu trong đề bài và phần kết luận cuối của lời giải.
 */
export function auditSolvedConsistency(
  part: ExamMatrixPartKey,
  solvedItem: ParsedExamData[ExamMatrixPartKey][number],
  originalPrompt: string
): SolveConsistencyResult {
  const issues: string[] = [];

  if (part === 'multiple_choice') {
    const mc = solvedItem as ParsedExamData['multiple_choice'][number];
    const expl = mc.explanation || '';
    const tail = expl.slice(-320);
    const concludeMatches = Array.from(
      tail.matchAll(
        /(?:^|[\n.;])\s*(?:vậy\s+|do\s+đó\s+|=>\s*)?(?:ta\s*)?(?:chọn|đáp\s*án(?:\s*đúng)?(?:\s*là)?)\s*[:.]?\s*\*{0,2}\(?([A-D])\)?\*{0,2}(?=[\s.,;!?*)]|$)/gi
      )
    );
    if (concludeMatches.length > 0) {
      const tailLetter = concludeMatches[concludeMatches.length - 1][1].toUpperCase();
      if (tailLetter !== mc.correct_answer) {
        issues.push(
          `Mâu thuẫn phần Trắc nghiệm: lời giải kết luận chọn "${tailLetter}" nhưng correct_answer đang là "${mc.correct_answer}".`
        );
      }
    }
    // Kiểm tra thêm: nếu kết luận nêu một con số cụ thể trùng khớp duy nhất với 1 phương án khác mà không khớp phương án đang chọn
    const tailNumMatch = tail
      .replace(/\{,\}/g, '.')
      .match(/(?:kết\s*quả(?:\s*là)?|giá\s*trị(?:\s*là)?|tính\s*được)\s*[:=≈]?\s*\*{0,2}(-?\d+(?:[.,]\d+)?)\*{0,2}/i);
    if (tailNumMatch && Array.isArray(mc.options) && mc.options.length === 4) {
      const tailVal = normalizeShortAnswerNumericValue(tailNumMatch[1]);
      if (tailVal !== null) {
        const chosenOpt = mc.options.find((o) => o.label === mc.correct_answer);
        const chosenNum = chosenOpt
          ? normalizeShortAnswerNumericValue(chosenOpt.text.replace(/[$\\]/g, ''))
          : null;
        const otherMatching = mc.options.find((o) => {
          if (o.label === mc.correct_answer) return false;
          const v = normalizeShortAnswerNumericValue(o.text.replace(/[$\\]/g, ''));
          return v !== null && Math.abs(v - tailVal) <= 1e-6;
        });
        if (otherMatching && (chosenNum === null || Math.abs(chosenNum - tailVal) > 1e-6)) {
          issues.push(
            `Mâu thuẫn giá trị Trắc nghiệm: lời giải tính ra "${tailNumMatch[1]}" khớp phương án ${otherMatching.label} nhưng correct_answer lại là ${mc.correct_answer}.`
          );
        }
      }
    }
  } else if (part === 'true_false') {
    const tf = solvedItem as ParsedExamData['true_false'][number];
    const expl = tf.explanation || '';
    for (const label of ['a', 'b', 'c', 'd'] as const) {
      const st = tf.statements.find((s) => s.label === label);
      if (!st) {
        issues.push(`Thiếu trạng thái mệnh đề ${label}) trong câu Đúng/Sai.`);
        continue;
      }
      const verdictRe = new RegExp(
        `(?:^|[\\n.;*]\\s*)(?:[-*•]\\s*)?(?:ý\\s*|mệnh\\s*đề\\s*|phát\\s*biểu\\s*)?${label}\\s*[):.]\\s*(?:\\*{0,2})(đúng|sai)(?:\\*{0,2})(?=[\\s.,:;)]|$)`,
        'gi'
      );
      const matches = Array.from(expl.matchAll(verdictRe));
      if (matches.length > 0) {
        const lastVerdict = matches[matches.length - 1][1].toLowerCase() === 'đúng';
        if (lastVerdict !== Boolean(st.is_true)) {
          issues.push(
            `Mâu thuẫn ý ${label}): lời giải ghi "${lastVerdict ? 'Đúng' : 'Sai'}" nhưng is_true là ${st.is_true}.`
          );
        }
      }
    }
  } else if (part === 'short_answer') {
    const sa = solvedItem as ParsedExamData['short_answer'][number];
    const ansClean = String(sa.correct_answer || '').trim();
    if (!ansClean) {
      issues.push('Thiếu con số đáp án Trả lời ngắn.');
    } else {
      if (/[a-zA-ZÀ-ỹ%°=]/.test(ansClean)) {
        issues.push(
          `Đáp án Trả lời ngắn "${ansClean}" có chứa đơn vị hoặc chữ cái thừa (chỉ được phép ghi con số).`
        );
      }
      const normalizedNumStr = ansClean.replace(/\{,\}/g, '.').replace(/,/g, '.');
      if (/^-?\d+(?:\.\d+)?$/.test(normalizedNumStr)) {
        const decimalPart = normalizedNumStr.split('.')[1] || '';
        const promptLower = (originalPrompt || '').toLowerCase();
        if (/làm\s*tròn(?:\s*kết\s*quả)?\s*(?:đến|tới)\s*hàng\s*phần\s*mười\b/.test(promptLower)) {
          if (decimalPart.length > 1) {
            issues.push(
              `Đề yêu cầu làm tròn đến hàng phần mười (tối đa 1 chữ số thập phân), nhưng đáp án "${ansClean}" có ${decimalPart.length} chữ số thập phân.`
            );
          }
        } else if (
          /làm\s*tròn(?:\s*kết\s*quả)?\s*(?:đến|tới)\s*hàng\s*phần\s*trăm\b/.test(promptLower)
        ) {
          if (decimalPart.length > 2) {
            issues.push(
              `Đề yêu cầu làm tròn đến hàng phần trăm (tối đa 2 chữ số thập phân), nhưng đáp án "${ansClean}" có ${decimalPart.length} chữ số thập phân.`
            );
          }
        } else if (
          /làm\s*tròn(?:\s*kết\s*quả)?\s*(?:đến|tới)\s*hàng\s*phần\s*nghìn\b/.test(promptLower)
        ) {
          if (decimalPart.length > 3) {
            issues.push(
              `Đề yêu cầu làm tròn đến hàng phần nghìn (tối đa 3 chữ số thập phân), nhưng đáp án "${ansClean}" có ${decimalPart.length} chữ số thập phân.`
            );
          }
        } else if (
          /làm\s*tròn(?:\s*kết\s*quả)?\s*(?:đến|tới)\s*(?:hàng\s*đơn\s*vị|số\s*nguyên)\b/.test(
            promptLower
          )
        ) {
          if (decimalPart.length > 0 && Number(decimalPart) !== 0) {
            issues.push(
              `Đề yêu cầu làm tròn đến hàng đơn vị/số nguyên nhưng đáp án "${ansClean}" vẫn còn phần thập phân.`
            );
          }
        }

        const explTail = (sa.explanation || '').slice(-260).replace(/\{,\}/g, '.');
        const explicitAnsMatch = explTail.match(
          /(?:đáp\s*(?:án|số)|kết\s*quả(?:\s*cuối\s*cùng)?)\s*(?:là|:|=|≈)?\s*\*{0,2}\$?(-?\d+(?:[.,]\d+)?)\$?\*{0,2}(?:\s*[.!]?\s*$|\s*[a-zA-ZÀ-ỹ%°$])/i
        );
        if (explicitAnsMatch) {
          const tailNum = Number(explicitAnsMatch[1].replace(/,/g, '.'));
          const ansNum = Number(normalizedNumStr);
          if (
            Number.isFinite(tailNum) &&
            Number.isFinite(ansNum) &&
            Math.abs(tailNum - ansNum) > 1e-6
          ) {
            issues.push(
              `Mâu thuẫn Trả lời ngắn: cuối lời giải chốt "${explicitAnsMatch[1]}" nhưng correct_answer là "${ansClean}".`
            );
          }
        }
      }
      if (!String(sa.explanation || '').trim()) {
        issues.push('Thiếu lời giải chi tiết từng bước cho câu Trả lời ngắn.');
      }
    }
  } else {
    const essay = solvedItem as ParsedExamData['essay'][number];
    if (!String(essay.solution || '').trim()) {
      issues.push('Lời giải Tự luận bị rỗng.');
    }
  }

  return { ok: issues.length === 0, issues };
}

export function buildSolvedCandidateStrict(params: {
  part: ExamMatrixPartKey;
  targetNum: number;
  targetPoints: number;
  examTitle: string;
  examDescription: string;
  resolvedSubject: ExamSubject;
  question: SimilarSourceQuestionInput;
  rawSolved: Record<string, unknown>;
}): ParsedExamData[ExamMatrixPartKey][number] {
  const { part, targetNum, targetPoints, examTitle, examDescription, resolvedSubject, question: q, rawSolved } = params;
  const stepSolution =
    typeof rawSolved?.step_by_step_solution === 'string'
      ? rawSolved.step_by_step_solution.trim()
      : '';
  const explanationText =
    typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
      ? rawSolved.explanation.trim()
      : stepSolution;

  const partialRaw: ParsedExamData = {
    title: examTitle,
    description: examDescription,
    subject: resolvedSubject,
    multiple_choice: [],
    true_false: [],
    short_answer: [],
    essay: [],
  };

  if (part === 'multiple_choice') {
    const mcLetter = parseMcAnswerLetterStrict(rawSolved, explanationText);
    if (!mcLetter) {
      throw new GeminiApiError(
        'AI chưa xác định rõ một phương án đúng (A/B/C/D). Vui lòng thử lại.',
        500
      );
    }
    partialRaw.multiple_choice = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        options: (['A', 'B', 'C', 'D'] as const).map((label, idx) => {
          const found =
            q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[idx];
          return { label, text: found?.text || '' };
        }),
        correct_answer: mcLetter,
        explanation: explanationText,
      },
    ];
  } else if (part === 'true_false') {
    const tfStatements = parseTrueFalseStatementsStrict(rawSolved, q.statements || []);
    if (!tfStatements) {
      throw new GeminiApiError(
        'AI chưa trả về đầy đủ trạng thái Đúng/Sai cho cả 4 ý a, b, c, d. Vui lòng thử lại.',
        500
      );
    }
    partialRaw.true_false = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        statements: tfStatements,
        explanation: explanationText,
      },
    ];
  } else if (part === 'short_answer') {
    const saParsed = parseShortAnswerStrict(rawSolved);
    if (!saParsed) {
      throw new GeminiApiError(
        'AI chưa trả về con số đáp án hợp lệ cho câu Trả lời ngắn. Vui lòng thử lại.',
        500
      );
    }
    partialRaw.short_answer = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        correct_answer: saParsed.correct_answer,
        accepted_variants: saParsed.accepted_variants,
        explanation: explanationText,
      },
    ];
  } else {
    const solText =
      typeof rawSolved?.solution === 'string' && rawSolved.solution.trim()
        ? rawSolved.solution.trim()
        : stepSolution;
    if (!solText) {
      throw new GeminiApiError(
        'AI chưa trả về nội dung lời giải Tự luận chi tiết. Vui lòng thử lại.',
        500
      );
    }
    const rawRubric = Array.isArray(rawSolved?.rubric)
      ? (rawSolved.rubric as Array<Record<string, unknown>>).map((r, rIdx) => ({
          step: String(r?.step || `Bước ${rIdx + 1}`),
          description: String(r?.description || ''),
          points: Number(r?.points) >= 0 ? Number(r.points) : 0.25,
        }))
      : [];
    partialRaw.essay = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        solution: solText,
        rubric: normalizeHsgRubricToQuarterSteps(rawRubric, targetPoints),
      },
    ];
  }

  const normalized = normalizeParsedExam(partialRaw, examTitle, resolvedSubject);
  const solvedItem = normalized[part]?.[0];
  if (!solvedItem) {
    throw new GeminiApiError(
      'AI chưa trả về lời giải hợp lệ cho câu hỏi này. Vui lòng thử lại.',
      500
    );
  }

  const preservedItem = {
    ...solvedItem,
    prompt: q.prompt,
    ...(q.shared_passage_id ? { shared_passage_id: q.shared_passage_id } : {}),
    ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
    ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
    ...(q.variation_table ? { variation_table: q.variation_table } : {}),
    ...(q.function_graph ? { function_graph: q.function_graph } : {}),
    ...(part === 'multiple_choice' && q.options
      ? {
          options: (['A', 'B', 'C', 'D'] as const).map((label, idx) => {
            const orig =
              q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[idx];
            return { label, text: orig?.text || '' };
          }),
        }
      : {}),
    ...(part === 'true_false' && q.statements
      ? {
          statements: (['a', 'b', 'c', 'd'] as const).map((label, idx) => {
            const orig =
              q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
              q.statements?.[idx];
            const solvedSt = (solvedItem as ParsedExamData['true_false'][number]).statements[idx];
            return {
              label,
              text: orig?.text || '',
              is_true: Boolean(solvedSt?.is_true),
            };
          }),
        }
      : {}),
    answer_source: 'ai' as const,
  };

  return (
    part === 'essay'
      ? {
          ...enforceSingleQuestionPoints(
            'essay',
            preservedItem as { question_number: number; points: number },
            targetNum,
            targetPoints
          ),
          rubric: normalizeHsgRubricToQuarterSteps(
            (preservedItem as ParsedExamData['essay'][number]).rubric,
            targetPoints
          ),
        }
      : enforceSingleQuestionPoints(
          part,
          preservedItem as { question_number: number; points: number },
          targetNum,
          targetPoints
        )
  ) as ParsedExamData[ExamMatrixPartKey][number];
}

function summarizeCandidateForVerification(
  part: ExamMatrixPartKey,
  item: ParsedExamData[ExamMatrixPartKey][number]
): Record<string, unknown> {
  if (part === 'multiple_choice') {
    const mc = item as ParsedExamData['multiple_choice'][number];
    return { correct_answer: mc.correct_answer, explanation: mc.explanation };
  }
  if (part === 'true_false') {
    const tf = item as ParsedExamData['true_false'][number];
    return {
      statements: tf.statements.map((s) => ({ label: s.label, is_true: s.is_true })),
      explanation: tf.explanation,
    };
  }
  if (part === 'short_answer') {
    const sa = item as ParsedExamData['short_answer'][number];
    return {
      correct_answer: sa.correct_answer,
      accepted_variants: sa.accepted_variants,
      explanation: sa.explanation,
    };
  }
  const essay = item as ParsedExamData['essay'][number];
  return { solution: essay.solution, rubric: essay.rubric };
}

/**
 * Giải chuyên sâu 01 câu hỏi (cho nút "Giải lại (Pro)" & giải đề HSG) với quy trình 2 tầng kiểm chứng:
 * - Tầng 1: Giải độc lập từ dữ kiện gốc (đã xóa đáp án cũ), bắt buộc tính chính xác trung gian (Fraction/sympy),
 *   chỉ làm tròn ở bước cuối cùng theo ROUND_HALF_UP và kiểm tra điều kiện bằng Python.
 * - Kiểm tra nhất quán cục bộ (chốt đáp án vs lời giải & quy tắc làm tròn).
 * - Tầng 2 (Đối chiếu phản biện độc lập): tự giải lại bằng phương pháp kiểm chứng khác / thay ngược kết quả,
 *   săn lỗi đọc đề, sai dấu/hướng vectơ, làm tròn sớm hoặc nhầm phương án, và tự sửa trước khi trả về.
 */
export async function solveHsgQuestionWithPythonGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  questionNumber: number;
  points: number;
  examTitle: string;
  examDescription: string;
  question: SimilarSourceQuestionInput;
  extraParts?: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  enableDualVerification?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
  usedPythonTool: boolean;
  verifiedBySecondPass: boolean;
  discrepancyFixed?: string;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const rawInputQ = params.question;
  // Loại bỏ hoàn toàn đáp án & lời giải cũ để bảo đảm giải độc lập 100%
  const cleanQuestion: SimilarSourceQuestionInput = {
    question_number: rawInputQ.question_number,
    points: rawInputQ.points,
    prompt: rawInputQ.prompt,
    ...(rawInputQ.cognitive_level ? { cognitive_level: rawInputQ.cognitive_level } : {}),
    ...(rawInputQ.shared_passage_id ? { shared_passage_id: rawInputQ.shared_passage_id } : {}),
    ...(rawInputQ.shared_passage_title ? { shared_passage_title: rawInputQ.shared_passage_title } : {}),
    ...(rawInputQ.shared_passage ? { shared_passage: rawInputQ.shared_passage } : {}),
    ...(rawInputQ.variation_table ? { variation_table: rawInputQ.variation_table } : {}),
    ...(rawInputQ.function_graph ? { function_graph: rawInputQ.function_graph } : {}),
    ...(rawInputQ.options ? { options: rawInputQ.options } : {}),
    ...(rawInputQ.statements
      ? {
          statements: rawInputQ.statements.map((s) => ({
            label: s.label,
            text: s.text,
            is_true: false,
          })),
        }
      : {}),
  };

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${cleanQuestion.prompt || ''}`
  );
  const usesPython = shouldUsePythonForSolve(resolvedSubject, cleanQuestion.prompt);
  const persona = getSubjectExpertPersona(resolvedSubject, 'hsg');
  const solutionRules = getSubjectSolutionAndVerificationRules(resolvedSubject, false);
  const jsonTemplate = getHsgSolveJsonTemplate(params.part, targetPoints);

  const promptDetails = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `MÔN HỌC: ${resolvedSubject}`,
    `CÂU CẦN GIẢI CHUYÊN SÂU (Câu ${targetNum} · ${targetPoints} điểm · ${EXAM_PART_NAME_MAP[params.part]}):`,
    JSON.stringify(
      {
        question_number: targetNum,
        points: targetPoints,
        ...(cleanQuestion.shared_passage_title
          ? { shared_passage_title: cleanQuestion.shared_passage_title }
          : {}),
        ...(cleanQuestion.shared_passage ? { shared_passage: cleanQuestion.shared_passage } : {}),
        prompt: cleanQuestion.prompt,
        ...(cleanQuestion.variation_table
          ? { variation_table: cleanQuestion.variation_table }
          : {}),
        ...(cleanQuestion.function_graph ? { function_graph: cleanQuestion.function_graph } : {}),
        ...(cleanQuestion.options ? { options: cleanQuestion.options } : {}),
        ...(cleanQuestion.statements
          ? {
              statements: cleanQuestion.statements.map((s) => ({
                label: s.label,
                text: s.text,
              })),
            }
          : {}),
      },
      null,
      2
    ),
  ].join('\n\n');

  const requestParts: Part[] = [
    { text: promptDetails },
    ...(params.extraParts || []),
  ];

  const totalBudgetMs = Math.max(20_000, params.totalBudgetMs ?? 55_000);
  const deadlineAt = Date.now() + totalBudgetMs;
  const dualVerificationEnabled = params.enableDualVerification !== false;
  const pass1BudgetMs = dualVerificationEnabled
    ? Math.min(24_000, Math.max(15_000, totalBudgetMs - 24_000))
    : totalBudgetMs;

  const mandatoryHypothesesChecklist = `QUY TRÌNH KIỂM SOÁT CHẶT CHẼ TRƯỚC KHI CHỐT ĐÁP ÁN:
- ĐỌC KỸ TOÀN BỘ GIẢ THIẾT & DỮ KIỆN TRỰC QUAN: kiểm tra điều kiện xác định (ĐKXĐ, điều kiện nghiệm nguyên/dương, mẫu số khác 0, điều kiện dấu "="), đơn vị đo (độ vs radian, %, m vs cm, phút vs giờ, đơn vị trên trục), yêu cầu làm tròn (hàng phần mười/trăm/nghìn/đơn vị) VÀ toàn bộ thông số từ hình vẽ đính kèm, đồ thị (\`function_graph\`), bảng biến thiên (\`variation_table\`), bảng số liệu hoặc \`shared_passage\`.
- THAY NGƯỢC KIỂM CHỨNG: sau khi tính ra kết quả, BẮT BUỘC thay ngược lại vào phương trình/bất đẳng thức/hệ ràng buộc ban đầu (hoặc kiểm tra cả 4 lựa chọn A/B/C/D / cả 4 ý a/b/c/d) trước khi xuất đáp án cuối cùng.
- ĐỊNH DẠNG LỜI GIẢI THEO LOẠI CÂU:
  + Nếu là Trắc nghiệm (\`multiple_choice\`) hoặc Đúng/Sai (\`true_false\`): chốt ĐÁP ÁN CHUẨN XÁC kèm kiểm chứng gọn gàng 1–3 dòng (không lan man dông dài).
  + Nếu là Trả lời ngắn (\`short_answer\` - TLN) hoặc Tự luận (\`essay\`): trình bày LỜI GIẢI CHI TIẾT TỪNG BƯỚC rõ ràng (từ ĐKXĐ, công thức, phép biến đổi trung gian tới đáp số cuối cùng); với TLN \`correct_answer\` CHỈ ghi con số duy nhất không kèm đơn vị.`;

  let rawSolved: Record<string, unknown>;
  let modelUsed: string;
  let usedPythonTool = false;

  if (usesPython) {
    const systemInstruction = `Bạn là ${persona}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Giải ĐỘC LẬP & CHUYÊN SÂU từ đầu câu hỏi dưới đây (Câu số ${targetNum}, ${targetPoints} điểm, thuộc ${EXAM_PART_NAME_MAP[params.part]}), giữ nguyên 100% nội dung đề bài gốc.

${mandatoryHypothesesChecklist}

BẮT BUỘC SỬ DỤNG CÔNG CỤ THỰC THI MÃ PYTHON (codeExecution) ĐỂ ĐẢM BẢO CHÍNH XÁC TUYỆT ĐỐI 100%:
1. Hãy viết và chạy code Python (\`sympy\`, \`fractions.Fraction\`, \`decimal.Decimal\`, \`math\`) giải trực tiếp toàn bộ bài toán (đặc biệt hệ phương trình, hình học tọa độ Oxyz, lực cân bằng, đạo hàm/tích phân, xác suất, thống kê, đọc đúng điểm/tiệm cận trên BBT/đồ thị).
2. CẤM LÀM TRÒN TRUNG GIAN: Giữ nguyên giá trị chính xác (\`Fraction\` / \`sympy\` hoặc số thực đầy đủ chữ số) trong mọi phép tính trung gian (VD: tính $T_1, T_2, T_3$ dưới dạng phân số chính xác rồi mới cộng $T_1 + T_2 + T_3$, TUYỆT ĐỐI KHÔNG làm tròn từng thành phần rồi mới cộng lại).
3. QUY TẮC LÀM TRÒN CHUẨN SGK VIỆT NAM: Nếu đề yêu cầu làm tròn (hàng phần mười / phần trăm / phần nghìn / đơn vị), chỉ làm tròn DUY NHẤT ở kết quả cuối cùng bằng \`Decimal(str(x)).quantize(..., rounding=ROUND_HALF_UP)\` (không dùng hàm \`round()\` mặc định của Python vì \`round()\` làm tròn chẵn/banker's rounding dễ sai lệch 0,1).
4. TỰ KIỂM CHỨNG NGƯỢC BẰNG \`assert\` TRONG PYTHON: Kiểm tra đúng chiều/hướng vectơ, đơn vị SI (độ vs radian), điều kiện xác định, đúng đại lượng đề hỏi và thay ngược nghiệm vào hệ phương trình / ràng buộc ban đầu (sai số $< 10^{-9}$) trước khi kết luận.
5. Nếu là Phần I (Trắc nghiệm), kiểm tra trong Python xem kết quả khớp duy nhất phương án nào trong A/B/C/D. Nếu là Phần II (Đúng/Sai), kiểm tra riêng trong Python cho từng ý a, b, c, d.

${solutionRules}
- Nếu là Tự luận (essay): trình bày đầy đủ mọi bước lập luận chặt chẽ không bỏ bước, chia thang điểm \`rubric\` chi tiết tới \`0.25 điểm\` có tổng bằng ĐÚNG \`${targetPoints}\`, và in đậm dòng kết luận \`**Vậy ...**\` ở cuối \`solution\`.
- Bọc công thức Toán/Lý trong \`$...$\` hoặc \`$$...$$\`, Hóa học trong \`$\\\\ce{...}$\`, escape 2 backslash trong JSON (\\\\frac, \\\\ce, \\\\sqrt...).
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (CHỈ TRẢ VỀ JSON SẠCH TRONG THẺ <FINAL_SOLUTION>, ẨN HOÀN TOÀN CODE PYTHON):
<FINAL_SOLUTION>
${jsonTemplate}
</FINAL_SOLUTION>`;

    const execResult = await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: requestParts,
      systemInstruction,
      temperature: 0.05,
      totalBudgetMs: pass1BudgetMs,
      perAttemptTimeoutMs: Math.min(20_000, pass1BudgetMs),
    });
    rawSolved = execResult.data;
    modelUsed = execResult.modelUsed;
    usedPythonTool = execResult.usedPythonTool;
  } else {
    const systemInstruction = `Bạn là ${persona}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Giải ĐỘC LẬP & CHUYÊN SÂU từ đầu câu hỏi dưới đây (Câu số ${targetNum}, ${targetPoints} điểm, thuộc ${EXAM_PART_NAME_MAP[params.part]}), giữ nguyên 100% nội dung đề bài gốc.

${mandatoryHypothesesChecklist}

${getSubjectDomainQualityRules(resolvedSubject)}

${solutionRules}
- Nếu là Tự luận (essay): trình bày đáp án/dàn ý chuẩn mực chi tiết, chia thang điểm \`rubric\` chi tiết bậc \`0.25 - 0.5 điểm\` có tổng bằng ĐÚNG \`${targetPoints}\`.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU (KHÔNG BỌC MARKDOWN):
${jsonTemplate}`;

    const deepResult = await generateStructuredJsonWithFallback<Record<string, unknown>>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: requestParts,
      systemInstruction,
      modelChain: GEMINI_DEEP_REASONING_CHAIN,
      temperature: 0.15,
      firstChunkTimeoutMs: 14_000,
      totalBudgetMs: pass1BudgetMs,
    });
    rawSolved = deepResult.data;
    modelUsed = deepResult.modelUsed;
    usedPythonTool = false;
  }

  let candidateQuestion: ParsedExamData[ExamMatrixPartKey][number] | null = null;
  let pass1Error: unknown = null;
  try {
    candidateQuestion = buildSolvedCandidateStrict({
      part: params.part,
      targetNum,
      targetPoints,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
      resolvedSubject,
      question: cleanQuestion,
      rawSolved,
    });
  } catch (err) {
    pass1Error = err;
  }

  const pass1Consistency = candidateQuestion
    ? auditSolvedConsistency(params.part, candidateQuestion, cleanQuestion.prompt)
    : { ok: false, issues: [pass1Error instanceof Error ? pass1Error.message : 'Đáp án Tầng 1 không hợp lệ.'] };

  let verifiedBySecondPass = false;
  let discrepancyFixed: string | undefined;

  const remainingMsForPass2 = deadlineAt - Date.now();
  const shouldRunPass2 =
    dualVerificationEnabled && remainingMsForPass2 >= 11_000;

  if (shouldRunPass2 && params.part !== 'essay') {
    // TẦNG 2 ĐỘC LẬP MÙ (BLIND CROSS-CHECK): Giải hoàn toàn từ đầu KHÔNG nhìn bài giải Tầng 1 để triệt tiêu thiên lệch xác nhận
    const blindPass2BudgetMs = Math.min(18_000, Math.max(10_000, remainingMsForPass2 - 9_000));
    const blindPromptText = `${promptDetails}

YÊU CẦU GIẢI ĐỘC LẬP LƯỢT 2 (KIỂM CHỨNG MÙ):
Hãy tự giải hoàn toàn từ đầu theo một hướng kiểm tra chéo khác (hoặc lập hệ ràng buộc + thay ngược nghiệm).
Kiểm tra thật kỹ: ĐKXĐ, đơn vị SI (độ vs radian, %, bước quy đổi), hướng vectơ/dấu âm dương, dữ kiện trên hình vẽ/BBT/đồ thị đính kèm, giữ phân số/biểu thức chính xác trung gian và CHỈ làm tròn bằng ROUND_HALF_UP ở kết quả cuối cùng.`;

    const blindParts: Part[] = [
      { text: blindPromptText },
      ...(params.extraParts || []),
    ];

    try {
      let rawPass2: Record<string, unknown>;
      let pass2Model = modelUsed;
      let pass2UsedPython = false;

      if (usesPython) {
        const blindSystem = `Bạn là ${persona} đang giải KIỂM CHỨNG ĐỘC LẬP LƯỢT 2 bằng Python (codeExecution).
- Viết và chạy mã Python (\`sympy\`, \`fractions.Fraction\`, \`decimal.Decimal\`) kiểm tra toàn bộ điều kiện, đơn vị, đại lượng đề hỏi và dùng \`assert\` thay ngược nghiệm vào giả thiết ban đầu.
- CHỈ trả về JSON sạch đặt trong <FINAL_SOLUTION>...</FINAL_SOLUTION> (ẩn code Python):
<FINAL_SOLUTION>
${jsonTemplate}
</FINAL_SOLUTION>`;
        const p2Res = await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: blindParts,
          systemInstruction: blindSystem,
          temperature: 0.1,
          totalBudgetMs: blindPass2BudgetMs,
          perAttemptTimeoutMs: Math.min(16_000, blindPass2BudgetMs),
        });
        rawPass2 = p2Res.data;
        pass2Model = p2Res.modelUsed;
        pass2UsedPython = p2Res.usedPythonTool;
      } else {
        const blindSystem = `Bạn là ${persona} đang giải KIỂM CHỨNG ĐỘC LẬP LƯỢT 2 từ dữ kiện gốc (không bỏ bước, rà soát kỹ giả thiết, điều kiện, đơn vị và ngữ liệu).
TRẢ VỀ DUY NHẤT JSON HỢP LỆ (KHÔNG BỌC MARKDOWN):
${jsonTemplate}`;
        const p2Res = await generateStructuredJsonWithFallback<Record<string, unknown>>({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: blindParts,
          systemInstruction: blindSystem,
          modelChain: GEMINI_DEEP_REASONING_CHAIN,
          temperature: 0.15,
          firstChunkTimeoutMs: 11_000,
          totalBudgetMs: blindPass2BudgetMs,
        });
        rawPass2 = p2Res.data;
        pass2Model = p2Res.modelUsed;
        pass2UsedPython = false;
      }

      let pass2Candidate: ParsedExamData[ExamMatrixPartKey][number] | null = null;
      try {
        pass2Candidate = buildSolvedCandidateStrict({
          part: params.part,
          targetNum,
          targetPoints,
          examTitle: params.examTitle,
          examDescription: params.examDescription,
          resolvedSubject,
          question: cleanQuestion,
          rawSolved: rawPass2,
        });
      } catch {
        pass2Candidate = null;
      }

      const pass2Consistency = pass2Candidate
        ? auditSolvedConsistency(params.part, pass2Candidate, cleanQuestion.prompt)
        : { ok: false, issues: ['Lượt giải độc lập 2 chưa hợp lệ.'] };

      usedPythonTool = usedPythonTool || pass2UsedPython;

      const answersMatch =
        candidateQuestion &&
        pass2Candidate &&
        pass1Consistency.ok &&
        pass2Consistency.ok &&
        areSolvedAnswersEquivalent(params.part, candidateQuestion, pass2Candidate);

      if (answersMatch && candidateQuestion && pass2Candidate) {
        verifiedBySecondPass = true;
        if (!usedPythonTool && pass2UsedPython) {
          candidateQuestion = pass2Candidate;
          modelUsed = pass2Model;
        }
      } else {
        // CÓ KHÁC BIỆT HOẶC CẢNH BÁO GIỮA LƯỢT 1 VÀ LƯỢT 2 -> TẦNG 3 THẨM ĐỊNH TRỌNG TÀI BẰNG PYTHON/LẬP LUẬN
        const remainingForRefereeMs = deadlineAt - Date.now();
        if (remainingForRefereeMs >= 9_000) {
          const p1Summary = candidateQuestion
            ? JSON.stringify(summarizeCandidateForVerification(params.part, candidateQuestion), null, 2)
            : JSON.stringify(rawSolved || {}, null, 2);
          const p2Summary = pass2Candidate
            ? JSON.stringify(summarizeCandidateForVerification(params.part, pass2Candidate), null, 2)
            : JSON.stringify(rawPass2 || {}, null, 2);

          const refereePromptText = `${promptDetails}

--- KẾT QUẢ LƯỢT 1 ---
${p1Summary}
${!pass1Consistency.ok ? `Cảnh báo Lượt 1: ${pass1Consistency.issues.join('; ')}` : ''}

--- KẾT QUẢ LƯỢT 2 (GIẢI MÙ ĐỘC LẬP) ---
${p2Summary}
${!pass2Consistency.ok ? `Cảnh báo Lượt 2: ${pass2Consistency.issues.join('; ')}` : ''}

NHIỆM VỤ TRỌNG TÀI PHÂN XỬ CUỐI CÙNG:
Hai lượt giải độc lập đang có điểm chưa khớp hoặc cảnh báo nhất quán. Hãy kiểm tra thật kỹ:
1. Đọc lại từng giả thiết, ĐKXĐ, đơn vị đo, dữ kiện trên hình vẽ/đồ thị/BBT, thứ tự phép tính và quy tắc làm tròn cuối (\`ROUND_HALF_UP\`).
2. Tự tính lại hoàn toàn bằng phương pháp chắc chắn nhất và THAY NGƯỢC từng nghiệm/đáp số của Lượt 1 & Lượt 2 vào giả thiết gốc để chỉ ra lượt nào sai và vì sao.
3. Trả về \`"discrepancy_found": true\`, \`"discrepancy_reason"\` ngắn gọn, và điền ĐẦY ĐỦ lời giải + đáp án đúng 100% vào \`"corrected_solution"\`.`;

          const refereeParts: Part[] = [
            { text: refereePromptText },
            ...(params.extraParts || []),
          ];

          let rawReferee: Record<string, unknown>;
          let refereeModel = modelUsed;
          let refereeUsedPython = false;

          if (usesPython) {
            const refereeSystem = `Bạn là ${persona} đóng vai TRỌNG TÀI THẨM ĐỊNH ĐỘC LẬP bằng Python (codeExecution).
- Chạy mã Python (\`sympy\`, \`fractions.Fraction\`, \`decimal.Decimal\`) đối chiếu cả 2 phương án bằng thay ngược \`assert\` và xuất DUY NHẤT JSON trong <FINAL_SOLUTION>...</FINAL_SOLUTION>:
<FINAL_SOLUTION>
{
  "independent_python_result": "Kết luận thay ngược bằng Python",
  "discrepancy_found": true,
  "discrepancy_reason": "Nêu rõ điểm sai được hiệu chỉnh",
  "corrected_solution": ${jsonTemplate.replace(/\n/g, ' ')}
}
</FINAL_SOLUTION>`;
            const refRes = await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
              teacherId: params.teacherId,
              apiKey: params.apiKey,
              apiKeys: params.apiKeys,
              allowSystemKeyFallback: params.allowSystemKeyFallback,
              parts: refereeParts,
              systemInstruction: refereeSystem,
              temperature: 0.05,
              totalBudgetMs: Math.max(8_000, remainingForRefereeMs - 1_000),
              perAttemptTimeoutMs: Math.min(16_000, remainingForRefereeMs - 1_000),
            });
            rawReferee = refRes.data;
            refereeModel = refRes.modelUsed;
            refereeUsedPython = refRes.usedPythonTool;
          } else {
            const refereeSystem = `Bạn là ${persona} đóng vai TRỌNG TÀI THẨM ĐỊNH ĐỘC LẬP.
Soát lại toàn bộ giả thiết, điều kiện, đơn vị và phân xử chính xác 100% giữa 2 lượt giải. Trả DUY NHẤT JSON:
{
  "independent_python_result": "Tóm tắt đối chiếu",
  "discrepancy_found": true,
  "discrepancy_reason": "Nêu rõ điểm hiệu chỉnh",
  "corrected_solution": ${jsonTemplate.replace(/\n/g, ' ')}
}`;
            const refRes = await generateStructuredJsonWithFallback<Record<string, unknown>>({
              teacherId: params.teacherId,
              apiKey: params.apiKey,
              apiKeys: params.apiKeys,
              allowSystemKeyFallback: params.allowSystemKeyFallback,
              parts: refereeParts,
              systemInstruction: refereeSystem,
              modelChain: GEMINI_DEEP_REASONING_CHAIN,
              temperature: 0.1,
              firstChunkTimeoutMs: 10_000,
              totalBudgetMs: Math.max(8_000, remainingForRefereeMs - 1_000),
            });
            rawReferee = refRes.data;
            refereeModel = refRes.modelUsed;
          }

          usedPythonTool = usedPythonTool || refereeUsedPython;
          const rawCorrected =
            rawReferee?.corrected_solution &&
            typeof rawReferee.corrected_solution === 'object' &&
            !Array.isArray(rawReferee.corrected_solution)
              ? (rawReferee.corrected_solution as Record<string, unknown>)
              : rawReferee;

          const rebuilt = buildSolvedCandidateStrict({
            part: params.part,
            targetNum,
            targetPoints,
            examTitle: params.examTitle,
            examDescription: params.examDescription,
            resolvedSubject,
            question: cleanQuestion,
            rawSolved: rawCorrected,
          });
          const refConsistency = auditSolvedConsistency(
            params.part,
            rebuilt,
            cleanQuestion.prompt
          );
          if (refConsistency.ok || !candidateQuestion || !pass1Consistency.ok) {
            candidateQuestion = rebuilt;
            modelUsed = refereeModel || modelUsed;
            discrepancyFixed =
              typeof rawReferee?.discrepancy_reason === 'string' &&
              rawReferee.discrepancy_reason.trim()
                ? rawReferee.discrepancy_reason.trim()
                : 'Đã phân xử độc lập và hiệu chỉnh sai lệch giữa 2 lượt giải.';
            verifiedBySecondPass = refConsistency.ok;
          }
        } else if (pass2Candidate && pass2Consistency.ok && (!candidateQuestion || !pass1Consistency.ok)) {
          candidateQuestion = pass2Candidate;
          modelUsed = pass2Model || modelUsed;
          discrepancyFixed = 'Đã tự động dùng kết quả hợp lệ từ lượt giải độc lập thứ 2.';
          verifiedBySecondPass = true;
        }
      }
    } catch (pass2Err) {
      // Nếu Tầng 1 đã hợp lệ & nhất quán hoàn toàn, giữ kết quả Tầng 1 khi Tầng 2 gặp lỗi mạng/rate-limit tạm thời
      console.warn('[solveHsgQuestionWithPythonGemini] Pass 2 verification fallback:', pass2Err);
    }
  } else if (shouldRunPass2) {
    const candidateSummaryText = candidateQuestion
      ? JSON.stringify(
          summarizeCandidateForVerification(params.part, candidateQuestion),
          null,
          2
        )
      : JSON.stringify(rawSolved || {}, null, 2);

    const criticIssuesNote =
      !pass1Consistency.ok && pass1Consistency.issues.length > 0
        ? `\nCẢNH BÁO TỰ ĐỘNG TỪ KIỂM TRA CỤC BỘ:\n- ${pass1Consistency.issues.join('\n- ')}\n`
        : '';

    const pass2PromptText = `${promptDetails}

--- BÀI GIẢI DỰ KIẾN CẦN THẨM ĐỊNH ĐỘC LẬP ---
${candidateSummaryText}
${criticIssuesNote}
${!usedPythonTool && usesPython ? '[LƯU Ý QUAN TRỌNG: Lượt 1 chưa chạy công cụ Python — BẮT BUỘC lượt này phải chạy Python kiểm chứng lại toàn bộ phép tính!]\n' : ''}
YÊU CẦU THẨM ĐỊNH PHẢN BIỆN ĐỘC LẬP CHO TỰ LUẬN:
Hãy đóng vai GIÁM KHẢO PHẢN BIỆN CHẤM CHÉO (không tin vào kết quả dự kiến ở trên):
1. Tự thiết lập lại mô hình/phương trình từ ĐẦU theo đề bài và hình vẽ gốc (dùng thay ngược / tính chính xác bằng \`Fraction\` / \`sympy\`).
2. Soi kỹ các lỗi dễ mắc: đọc nhầm số liệu/hình vẽ, bỏ sót ĐKXĐ/nghiệm biên/dấu "=", làm tròn sớm trung gian, thiếu bước biến đổi, sai tổng điểm \`rubric\`.
3. Nếu kết quả độc lập KHỚP 100% bài giải dự kiến: đặt \`"discrepancy_found": false\`, \`"corrected_solution": null\`.
4. Nếu phát hiện BẤT KỲ sai lệch dù nhỏ: đặt \`"discrepancy_found": true\`, nêu rõ lý do ở \`"discrepancy_reason"\` và điền ĐẦY ĐỦ lời giải + rubric chuẩn vào \`"corrected_solution"\`.`;

    const pass2Parts: Part[] = [
      { text: pass2PromptText },
      ...(params.extraParts || []),
    ];
    const pass2BudgetMs = Math.max(10_000, remainingMsForPass2 - 1_200);

    try {
      let rawCritic: Record<string, unknown>;
      let pass2Model = modelUsed;
      let pass2UsedPython = false;

      if (usesPython) {
        const criticSystem = `Bạn là ${persona} đóng vai GIÁM KHẢO PHẢN BIỆN ĐỘC LẬP chấm chéo bằng Python (codeExecution).
- BẮT BUỘC viết và chạy mã Python (\`sympy\`, \`fractions.Fraction\`, \`decimal.Decimal\`) kiểm chứng lại TỪ ĐẦU toàn bộ bài toán và thay ngược kết quả vào giả thiết gốc.
- CHỈ trả về DUY NHẤT JSON sạch đặt trong thẻ <FINAL_SOLUTION>...</FINAL_SOLUTION> (ẩn code Python):
<FINAL_SOLUTION>
{
  "independent_python_result": "Tóm tắt kết quả chạy Python độc lập và kiểm chứng thay ngược",
  "discrepancy_found": false,
  "discrepancy_reason": "",
  "corrected_solution": null
}
</FINAL_SOLUTION>
(Khi "discrepancy_found": true, đặt "corrected_solution" đúng cấu trúc JSON: ${jsonTemplate.replace(/\n/g, ' ')})`;

        const criticRes = await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: pass2Parts,
          systemInstruction: criticSystem,
          temperature: 0.05,
          totalBudgetMs: pass2BudgetMs,
          perAttemptTimeoutMs: Math.min(20_000, pass2BudgetMs),
        });
        rawCritic = criticRes.data;
        pass2Model = criticRes.modelUsed;
        pass2UsedPython = criticRes.usedPythonTool;
      } else {
        const criticSystem = `Bạn là ${persona} đóng vai GIÁM KHẢO PHẢN BIỆN ĐỘC LẬP.
Kiểm tra chéo từng bước suy luận, trích dẫn và tính hợp lệ của đáp án dự kiến.
TRẢ VỀ DUY NHẤT JSON HỢP LỆ (KHÔNG BỌC MARKDOWN):
{
  "independent_python_result": "Tóm tắt kiểm tra độc lập",
  "discrepancy_found": false,
  "discrepancy_reason": "",
  "corrected_solution": null
}`;

        const criticRes = await generateStructuredJsonWithFallback<Record<string, unknown>>({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: pass2Parts,
          systemInstruction: criticSystem,
          modelChain: GEMINI_DEEP_REASONING_CHAIN,
          temperature: 0.1,
          firstChunkTimeoutMs: 12_000,
          totalBudgetMs: pass2BudgetMs,
        });
        rawCritic = criticRes.data;
        pass2Model = criticRes.modelUsed;
        pass2UsedPython = false;
      }

      usedPythonTool = usedPythonTool || pass2UsedPython;

      const discrepancyFound = Boolean(rawCritic?.discrepancy_found);
      const rawCorrected =
        rawCritic?.corrected_solution &&
        typeof rawCritic.corrected_solution === 'object' &&
        !Array.isArray(rawCritic.corrected_solution)
          ? (rawCritic.corrected_solution as Record<string, unknown>)
          : rawCritic?.correct_answer !== undefined ||
            Array.isArray(rawCritic?.statements) ||
            typeof rawCritic?.solution === 'string'
          ? rawCritic
          : null;

      if ((discrepancyFound || !candidateQuestion || !pass1Consistency.ok) && rawCorrected) {
        const rebuilt = buildSolvedCandidateStrict({
          part: params.part,
          targetNum,
          targetPoints,
          examTitle: params.examTitle,
          examDescription: params.examDescription,
          resolvedSubject,
          question: cleanQuestion,
          rawSolved: rawCorrected,
        });
        const pass2Consistency = auditSolvedConsistency(
          params.part,
          rebuilt,
          cleanQuestion.prompt
        );
        if (pass2Consistency.ok || !candidateQuestion || !pass1Consistency.ok) {
          candidateQuestion = rebuilt;
          modelUsed = pass2Model || modelUsed;
          discrepancyFixed =
            typeof rawCritic?.discrepancy_reason === 'string' &&
            rawCritic.discrepancy_reason.trim()
              ? rawCritic.discrepancy_reason.trim()
              : 'Đã đối chiếu và hiệu chỉnh kết quả ở lượt kiểm chứng độc lập.';
          verifiedBySecondPass = pass2Consistency.ok;
        }
      } else if (discrepancyFound && !pass1Consistency.ok) {
        throw new GeminiApiError(
          'Phát hiện sai lệch giữa đáp án và lời giải trong quá trình đối chiếu. Vui lòng thử giải lại.',
          500
        );
      } else if (discrepancyFound) {
        verifiedBySecondPass = false;
      } else if (!discrepancyFound && candidateQuestion && pass1Consistency.ok) {
        verifiedBySecondPass = true;
        if (!usedPythonTool && pass2UsedPython) {
          modelUsed = pass2Model;
        }
      }
    } catch (pass2Err) {
      console.warn('[solveHsgQuestionWithPythonGemini] Pass 2 verification fallback:', pass2Err);
    }
  }

  if (!candidateQuestion) {
    if (pass1Error instanceof Error) {
      throw pass1Error;
    }
    throw new GeminiApiError(
      'AI chưa trả về đáp án & lời giải hợp lệ cho câu hỏi này. Vui lòng thử lại.',
      500
    );
  }

  return {
    part: params.part,
    question: candidateQuestion,
    modelUsed,
    usedPythonTool,
    verifiedBySecondPass,
    ...(discrepancyFixed ? { discrepancyFixed } : {}),
  };
}
