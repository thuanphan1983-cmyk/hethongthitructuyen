import type { GoogleGenAI, Part } from '@google/genai';
import {
  EXAM_LITERAL_EXTRACTION_SCHEMA,
  EXAM_PART_NAME_MAP,
  EXPLICIT_SOLUTION_AND_VERIFICATION_RULES,
  GEMINI_FREE_MODEL_CHAIN,
  GeminiApiError,
  type ExamMatrixPartKey,
  type SimilarSourceQuestionInput,
  VIETNAMESE_LIMIT_SUM_LATEX_RULE,
  VISUAL_JSON_SCHEMA_NOTE,
  enforceSingleQuestionPoints,
  generateStructuredJsonWithFallback,
  getGeminiClient,
  isAuthErrorMessage,
  isModelNotFoundOrDeprecatedError,
  isRateLimitOrOverloadMessage,
  normalizeParsedExam,
  safeParseGeminiJson,
  sanitizeParts,
  sanitizeSvgMarkup,
  shouldFallbackModel,
} from './gemini';
import { normalizeQuestionContent } from './questionContent';
import type {
  EssayRubricStep,
  HsgBlueprintSlot,
  HsgExamLevel,
  HsgExamPlan,
  ParsedExamData,
} from './types';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const HSG_RETRY_VALVE_DELAY_MS = 4_000;

interface CodeExecutionAttemptConfig {
  model: string;
  useCodeExecution: boolean;
  label: string;
  allow429RetrySameModel?: boolean;
}

const HSG_CODE_EXECUTION_ATTEMPTS: readonly CodeExecutionAttemptConfig[] = [
  {
    model: 'gemini-2.5-pro',
    useCodeExecution: true,
    label: 'gemini-2.5-pro (Python)',
    allow429RetrySameModel: true,
  },
  {
    model: 'gemini-3.5-flash',
    useCodeExecution: true,
    label: 'gemini-3.5-flash (Python)',
  },
  {
    model: 'gemini-3.8-flash',
    useCodeExecution: true,
    label: 'gemini-3.8-flash (Python)',
  },
  {
    model: 'gemini-3.5-flash-lite',
    useCodeExecution: true,
    label: 'gemini-3.5-flash-lite (Python)',
  },
  {
    model: 'gemini-3.5-flash-lite',
    useCodeExecution: false,
    label: 'gemini-3.5-flash-lite',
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
 * Gọi Gemini 2.5 Pro bật Python codeExecution (KHÔNG set responseMimeType JSON),
 * kèm van điều áp: chờ 4s thử lại 1 lần nếu gặp 429/503, sau đó fallback sang gemini-3.5-flash (vẫn bật Python).
 */
export async function generateCodeExecutionJsonWithValve<T>(params: {
  ai: GoogleGenAI;
  parts: Part[];
  systemInstruction: string;
  temperature?: number;
  totalBudgetMs?: number;
}): Promise<{ data: T; modelUsed: string; usedPythonTool: boolean }> {
  const cleanParts = sanitizeParts(params.parts);
  if (cleanParts.length === 0) {
    throw new GeminiApiError('Nội dung gửi lên Gemini AI bị rỗng.', 400);
  }

  const deadlineAt = Date.now() + (params.totalBudgetMs ?? 54_000);
  let lastError: unknown = null;

  const invokeOnce = async (
    attempt: CodeExecutionAttemptConfig,
    timeoutMs: number
  ): Promise<{ data: T; modelUsed: string; usedPythonTool: boolean }> => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)),
      timeoutMs
    );

    try {
      // QUAN TRỌNG: Khi bật codeExecution, TUYỆT ĐỐI KHÔNG set responseMimeType / responseSchema
      const requestConfig = attempt.useCodeExecution
        ? {
            systemInstruction: params.systemInstruction,
            temperature: params.temperature ?? 0.05,
            tools: [{ codeExecution: {} }],
            abortSignal: controller.signal,
            httpOptions: {
              timeout: timeoutMs,
              retryOptions: { attempts: 1 },
            },
          }
        : {
            systemInstruction: params.systemInstruction,
            temperature: params.temperature ?? 0.05,
            responseMimeType: 'application/json' as const,
            abortSignal: controller.signal,
            httpOptions: {
              timeout: timeoutMs,
              retryOptions: { attempts: 1 },
            },
          };

      const response = await params.ai.models.generateContent({
        model: attempt.model,
        contents: [{ role: 'user', parts: cleanParts }],
        config: requestConfig,
      });

      const { cleanText, usedPythonTool } = extractCleanTextFromResponse(response);
      if (!cleanText.trim()) {
        throw new Error(`Model ${attempt.model} trả về phản hồi rỗng.`);
      }

      const data = extractFinalSolutionPayload<T>(cleanText);
      const modelLabel = usedPythonTool
        ? attempt.label
        : attempt.useCodeExecution
        ? `${attempt.model} (Python ready)`
        : attempt.model;

      return { data, modelUsed: modelLabel, usedPythonTool };
    } finally {
      clearTimeout(timer);
    }
  };

  for (let i = 0; i < HSG_CODE_EXECUTION_ATTEMPTS.length; i += 1) {
    const attempt = HSG_CODE_EXECUTION_ATTEMPTS[i];
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 3000) {
      lastError =
        lastError ||
        new GeminiApiError(
          'Hết thời gian chờ phản hồi từ Gemini Pro & Python. Vui lòng thử lại.',
          504
        );
      break;
    }

    const firstTimeoutMs = Math.min(
      remainingMs,
      attempt.model === 'gemini-2.5-pro' ? 28_000 : 22_000
    );

    try {
      return await invokeOnce(attempt, firstTimeoutMs);
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err || '');
      console.warn(`[HSG Python Valve] Lỗi lần đầu trên ${attempt.model}:`, errMsg);

      if (isAuthErrorMessage(errMsg, err)) {
        break;
      }

      // Van điều áp: Nếu gemini-2.5-pro gặp 429 hoặc 503 -> chờ 4 giây rồi thử lại 1 lần
      if (
        attempt.allow429RetrySameModel &&
        isRateLimitOrOverloadMessage(errMsg) &&
        !isModelNotFoundOrDeprecatedError(errMsg, err)
      ) {
        const msAfterErr = deadlineAt - Date.now();
        if (msAfterErr > HSG_RETRY_VALVE_DELAY_MS + 6000) {
          await sleep(HSG_RETRY_VALVE_DELAY_MS);
          const retryBudget = Math.max(4000, deadlineAt - Date.now() - 8000);
          try {
            return await invokeOnce(
              {
                ...attempt,
                label: `${attempt.model} (Python · retry)`,
              },
              retryBudget
            );
          } catch (retryErr) {
            lastError = retryErr;
            const retryMsg =
              retryErr instanceof Error ? retryErr.message : String(retryErr || '');
            console.warn(`[HSG Python Valve] Retry ${attempt.model} thất bại:`, retryMsg);
            if (isAuthErrorMessage(retryMsg, retryErr)) {
              break;
            }
          }
        }
      }

      if (!shouldFallbackModel(err)) {
        break;
      }
    }
  }

  const finalMsg =
    lastError instanceof Error && lastError.message
      ? lastError.message
      : 'Không thể xử lý câu hỏi HSG bằng Gemini Pro & Python.';

  if (isAuthErrorMessage(finalMsg, lastError)) {
    throw new GeminiApiError(
      'Google Gemini API Key cá nhân chưa hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong "Cài đặt API Key".',
      401
    );
  }
  if (isRateLimitOrOverloadMessage(finalMsg)) {
    throw new GeminiApiError(
      'Google Gemini API Key đang chạm giới hạn lưu lượng (429 / 503). Vui lòng đợi vài giây rồi thử lại.',
      429
    );
  }
  throw new GeminiApiError(finalMsg, 500);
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
  hasFileAnswers: boolean;
  apiKey?: string;
}): Promise<ParsedExamData> {
  const ai = getGeminiClient(params.apiKey);

  const systemInstruction = params.hasFileAnswers
    ? `Bạn là chuyên gia số hóa đề thi Học sinh giỏi (HSG) môn Toán với độ trung thực nguyên văn 100%.
TÀI LIỆU ĐẦU VÀO ĐÃ CÓ SẴN ĐÁP ÁN / HƯỚNG DẪN CHẤM.

NHIỆM VỤ:
1. Bóc tách toàn bộ câu hỏi nguyên văn 100% (từng chữ, từng giả thiết, công thức LaTeX bọc trong $...$ hoặc $$...$$, bảng số liệu chuẩn Markdown/HTML) từ file gốc.
   - Đề HSG chủ yếu là Tự luận ("essay"), KHÔNG gán nhầm câu Tự luận sang "short_answer" hay "multiple_choice" trừ khi đề thực sự có phần Trắc nghiệm riêng.
   - Giữ chính xác điểm số từng câu (VD: 4.0, 3.0, 5.0 điểm — tổng thường là 20 hoặc 10 điểm).
   - TUYỆT ĐỐI KHÔNG tự ý sửa đề bài, không bỏ qua dữ kiện, không viết "Câu 1:" đầu prompt.
2. KHỚP NGUYÊN VĂN ĐÁP ÁN & BIỂU ĐIỂM TỪ FILE (KHÔNG TỰ GIẢI LẠI):
   - Tìm phần Đáp án / Hướng dẫn giải / Thang điểm ở cuối file cho từng câu:
     + Đặt answer_source = "file", trích xuất đầy đủ lời giải chi tiết có sẵn vào "solution" (hoặc "explanation"/"correct_answer" nếu có phần TN), và trích xuất từng bước chấm vào "rubric" (step, description, points).
     + Nếu file chỉ có câu đề mà thực sự khuyết lời giải cho câu nào -> đặt answer_source = "missing" cho riêng câu đó.
3. BẢO TOÀN 100% HÌNH VẼ GỐC (CẤM VẼ SVG/ASCII):
   - Với Word (.docx): gắn mã ảnh minh họa đúng dạng source_image_ref="DOCX_IMG_k" (không đưa ảnh công thức inline vào source_image_ref).
   - Với PDF / Ảnh chụp: nếu câu hỏi có hình học, đồ thị, bảng biến thiên hoặc biểu đồ -> trả figure_page (1..N) và figure_bbox = [ymin, xmin, ymax, xmax] thang 0–1000 khoanh ôm sát chỉ phần hình vẽ của chính câu đó. Không có hình -> figure_page = 0, figure_bbox = [].
   - Tuyệt đối không dùng <br>, không để sót <img src="DOCX_IMG_..." /> trong prompt.
4. CHUẨN KÝ HIỆU GIỚI HẠN & TỔNG SGK VIỆT NAM:
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`
    : `Bạn là chuyên gia số hóa ĐỀ THI HỌC SINH GIỎI (HSG) môn Toán (từ PDF, Nhiều ảnh chụp đề thi hoặc Word .docx).
CHẾ ĐỘ HIỆN TẠI: BÓC TÁCH NGUYÊN VĂN ĐỀ TRẮNG (CHƯA CẦN TỰ GIẢI ĐÁP ÁN — BƯỚC GIẢI CHUYÊN SÂU BẰNG PYTHON SẼ CHẠY CUỐN CHIẾU TỪNG CÂU SAU ĐÓ).

NHIỆM VỤ:
1. Bóc tách 100% nguyên văn TẤT CẢ các câu hỏi trong đề theo đúng thứ tự, giữ nguyên từng chữ, từng công thức Toán (chuyển sang LaTeX $...$ / $$...$$ escape backslash JSON), bảng số liệu.
   - Đề thi HSG chủ yếu là Tự luận -> đưa vào mảng "essay" (trừ khi đề gốc thực sự có mục Trắc nghiệm rõ ràng).
   - Trích đúng điểm từng câu (nếu đề không ghi điểm từng câu, tự chia đều hợp lý tổng 20 điểm hoặc 10 điểm).
   - TUYỆT ĐỐI KHÔNG viết tiền tố "Câu 1:" vào đầu prompt.
2. VÌ ĐÂY LÀ ĐỀ TRẮNG CẦN TỐC ĐỘ BÓC TÁCH NHANH:
   - Đặt answer_source = "missing", để solution = "", rubric = [] (hoặc explanation = "", correct_answer = "MISSING" nếu có TN) để chuyển ngay cho mô-đun Python + Gemini Pro giải từng câu một.
3. BẢO TOÀN 100% HÌNH VẼ GỐC (CẤM VẼ SVG/ASCII):
   - Với Word (.docx): điền source_image_ref="DOCX_IMG_k" cho hình học / đồ thị / bảng biến thiên.
   - Với PDF / Nhiều ảnh chụp ([Trang 1], [Trang 2]...): câu có hình vẽ -> trả về chính xác figure_page (đúng số trang chứa hình) và figure_bbox = [ymin, xmin, ymax, xmax] thang 0–1000 khoanh ôm sát đúng hình vẽ (không dính đề bài chữ). Không có hình -> figure_page = 0, figure_bbox = [].
4. CHUẨN KÝ HIỆU GIỚI HẠN & TỔNG SGK VIỆT NAM:
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`;

  const { data: parsed, modelUsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    ai,
    parts: params.parts,
    systemInstruction,
    responseSchema: EXAM_LITERAL_EXTRACTION_SCHEMA,
    modelChain: GEMINI_FREE_MODEL_CHAIN,
    temperature: 0.05,
    firstChunkTimeoutMs: 18_000,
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
    title: parsed?.title || params.fallbackTitle || 'Đề thi Học sinh giỏi môn Toán',
    description: parsed?.description || '',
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

  const normalized = normalizeParsedExam(prepped, params.fallbackTitle);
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

  return {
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
}

/**
 * Lập dàn ý khung đề HSG (5-7 câu Tự luận chuyên sâu, tổng 20 hoặc 10 điểm).
 */
export async function planHsgExamWithGemini(params: {
  title?: string;
  level: HsgExamLevel;
  totalPoints: 20 | 10;
  questionCount: number;
  topicsPrompt: string;
  apiKey?: string;
}): Promise<{ plan: HsgExamPlan; modelUsed: string }> {
  const ai = getGeminiClient(params.apiKey);
  const safeCount = Math.max(1, Math.min(12, Math.round(params.questionCount || 5)));
  const safeTotalPoints = params.totalPoints === 10 ? 10 : 20;

  const systemInstruction = `Bạn là Trưởng ban ra đề Học sinh giỏi môn Toán (${params.level}).
Hãy lập DÀN Ý CẤU TRÚC ĐỀ THI HSG gồm ĐÚNG ${safeCount} câu Tự luận chuyên sâu với tổng điểm CHÍNH XÁC là ${safeTotalPoints} điểm (điểm mỗi câu là bội số của 0.25 hoặc 0.5).

Trả về JSON hợp lệ theo mẫu:
{
  "title": "Đề luyện thi ${params.level} môn Toán",
  "description": "Cấu trúc ${safeCount} câu Tự luận · Thang điểm ${safeTotalPoints}",
  "slots": [
    {
      "question_number": 1,
      "points": 4.0,
      "topic": "Chuyên đề / Dạng toán cụ thể của Câu 1",
      "difficulty_note": "Mức độ phân hóa (VD: Khảo sát hàm số chứa tham số / Phương trình hàm)",
      "needs_figure": false
    }
  ]
}`;

  const userPrompt = [
    `Cấp độ thi: ${params.level}`,
    `Thang điểm tổng: ${safeTotalPoints} điểm`,
    `Số câu Tự luận: ${safeCount} câu`,
    params.title?.trim() ? `Tiêu đề mong muốn: ${params.title.trim()}` : '',
    params.topicsPrompt.trim()
      ? `Mô tả / Chuyên đề từ giáo viên:\n${params.topicsPrompt.trim()}`
      : 'Phân bổ cân đối các mảng trọng tâm HSG Toán (Đại số - Giải tích / Bất đẳng thức / Phương trình hàm / Dãy số / Hình học / Số học - Tổ hợp).',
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
    ai,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: GEMINI_FREE_MODEL_CHAIN,
    temperature: 0.2,
    firstChunkTimeoutMs: 14_000,
    totalBudgetMs: 28_000,
  });

  // Phân bổ lại điểm về đúng bội số 0.25 và tổng chuẩn xác = safeTotalPoints
  const rawSlots = Array.isArray(rawPlan?.slots) ? rawPlan.slots : [];
  const defaultTopics = [
    'Hàm số, cực trị và tham số / Khảo sát',
    'Phương trình, hệ phương trình và Bất đẳng thức',
    'Dãy số, giới hạn và Phương trình hàm',
    'Hình học phẳng / Hình học không gian tổng hợp',
    'Số học, Chia hết và Tổ hợp - Xác suất nâng cao',
    'Bài toán tối ưu thực tế / Hình học tọa độ',
    'Bài toán tổng hợp phân hóa cao',
  ];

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
        (rawPlan?.title || params.title || `Đề luyện thi ${params.level} môn Toán`).trim(),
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
 * Biên soạn DUY NHẤT 01 câu Tự luận HSG bằng Gemini 2.5 Pro + công cụ Python codeExecution.
 */
export async function generateSingleHsgQuestionWithPythonGemini(params: {
  examTitle: string;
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
  apiKey?: string;
}): Promise<{
  question: ParsedExamData['essay'][number];
  modelUsed: string;
  usedPythonTool: boolean;
}> {
  const ai = getGeminiClient(params.apiKey);
  const qNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Math.round(Number(params.points) * 4) / 4 : 4.0;

  const systemInstruction = `Bạn là giáo sư trưởng ban ra đề & chấm thi Học sinh giỏi Toán (${params.level}, thang điểm ${params.totalPoints}).

NHIỆM VỤ: Biên soạn DUY NHẤT 01 câu Tự luận HSG chất lượng cao cho Câu số ${qNum}/${params.totalQuestions} (${targetPoints} điểm) theo đúng chuyên đề yêu cầu.

BẮT BUỘC DÙNG CÔNG CỤ THỰC THI MÃ PYTHON (codeExecution) ĐỂ KIỂM CHỨNG 100%:
- Trước khi chốt đề bài và lời giải, hãy TỰ VIẾT VÀ CHẠY CODE PYTHON (có thể dùng \`sympy\`, \`math\`, \`fractions\`, \`itertools\`) để:
  1. Thiết kế số liệu/tham số chuẩn xác, đẹp, có nghiệm/cực trị chặt chẽ;
  2. Giải độc lập bài toán, kiểm tra tất cả nghiệm, điều kiện xác định và điểm rơi dấu bằng ("=");
  3. Thay ngược kết quả vào giả thiết ban đầu để xác nhận chính xác tuyệt đối 100%.

QUY CHUẨN LỜI GIẢI & THANG ĐIỂM HSG (KHÔNG ĐƯỢC VIẾT CHUNG CHUNG):
- Lời giải trong trường \`solution\` PHẢI chặt chẽ từng bước: nêu rõ Điều kiện xác định, từng biến đổi đại số/hình học/giải tích trung gian, chứng minh dấu "=" xảy ra tại giá trị nào (với BĐT/cực trị), và kết thúc bằng dòng in đậm \`**Vậy ...**\`.
- Thang điểm \`rubric\` PHẢI chia chi tiết từng ý nhỏ tới bước \`0.25 điểm\` và tổng các bước bằng CHÍNH XÁC \`${targetPoints}\`.
- Đề bài \`question_text\` bọc công thức Toán trong \`$...$\` hoặc \`$$...$$\`, KHÔNG ghi tiền tố \`Câu ${qNum}:\`.
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}
- ${VISUAL_JSON_SCHEMA_NOTE}
- Nếu đây là câu Hình học không gian/Hình học phẳng hoặc Khảo sát/Đồ thị cần hình minh họa, BẮT BUỘC điền \`svg_code\` (thuần SVG \`viewBox="0 0 320 240"\`, nền trắng không viền ngoài, nét thấy \`1.5px #0f172a\`, nét khuất \`stroke-dasharray="4,3" #475569\`, góc vuông \`8x8\`, chấm đỉnh \`r="2"\`, nhãn đỉnh \`Times New Roman 14px\` in nghiêng đặt ngoài đỉnh \`12px\`, không dùng \`<foreignObject>\`) hoặc \`function_graph\` / \`variation_table\`. Nếu không cần hình -> để \`null\`.

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (ẨN CODE PYTHON KHỎI KẾT QUẢ CUỐI):
Sau khi chạy Python xong, hãy bọc DUY NHẤT JSON kết quả cuối cùng trong cặp thẻ <FINAL_SOLUTION> và </FINAL_SOLUTION>. Không đặt code Python bên trong cặp thẻ này và nhớ escape hai dấu gạch chéo ngược JSON (\\\\frac, \\\\sqrt, \\\\mathbb{R}...).
<FINAL_SOLUTION>
{
  "question_number": ${qNum},
  "points": ${targetPoints},
  "cognitive_level": "${qNum === 1 ? 'VD' : 'VDC'}",
  "question_text": "...",
  "variation_table": null,
  "function_graph": null,
  "svg_code": null,
  "solution": "Lời giải chi tiết từng bước...\\n\\n**Vậy ...**",
  "rubric": [
    { "step": "Bước 1", "description": "Nêu ĐKXĐ và thiết lập phương trình/bất đẳng thức", "points": 0.5 },
    { "step": "Bước 2", "description": "Biến đổi trung gian và đánh giá", "points": 0.5 }
  ]
}
</FINAL_SOLUTION>`;

  const userPrompt = [
    `ĐỀ THI: ${params.examTitle} (${params.level} · Tổng ${params.totalPoints} điểm)`,
    `CÂU CẦN BIÊN SOẠN: Câu ${qNum}/${params.totalQuestions} (${targetPoints} điểm)`,
    `CHUYÊN ĐỀ / DẠNG TOÁN: ${params.topicHint}`,
    params.difficultyNote ? `YÊU CẦU PHÂN HÓA: ${params.difficultyNote}` : '',
    params.needsFigure
      ? 'LƯU Ý HÌNH VẼ: Nên kèm hình vẽ minh họa chuẩn nét (`svg_code` hoặc `function_graph` / `variation_table`) phù hợp với bài toán.'
      : '',
    params.topicsDescription ? `BỐI CẢNH ĐỀ TỪ GIÁO VIÊN: ${params.topicsDescription}` : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG DẠNG/SỐ LIỆU VỚI CÁC CÂU ĐÃ TẠO:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const { data: rawQ, modelUsed, usedPythonTool } =
    await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
      ai,
      parts: [{ text: userPrompt }],
      systemInstruction,
      temperature: 0.05,
      totalBudgetMs: 54_000,
    });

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
      multiple_choice: [],
      true_false: [],
      short_answer: [],
      essay: [
        {
          question_number: qNum,
          points: targetPoints,
          cognitive_level: rawQ.cognitive_level === 'VD' ? 'VD' : 'VDC',
          prompt: promptRaw,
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
    params.examTitle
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
  "explanation": "Lời giải chi tiết từng bước từ đầu đến cuối, nêu ĐKXĐ và kết luận Chọn B."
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
  "explanation": "Phân tích và tính toán cụ thể từng ý a) Đúng/Sai, b) Đúng/Sai, c) Đúng/Sai, d) Đúng/Sai."
}`;
  }
  if (part === 'short_answer') {
    return `{
  "correct_answer": "12,5",
  "accepted_variants": ["12.5", "25/2"],
  "explanation": "Lời giải chi tiết từng bước dẫn tới con số đáp án duy nhất."
}`;
  }
  return `{
  "solution": "Lời giải Tự luận HSG chi tiết từng bước (nêu rõ ĐKXĐ, biến đổi trung gian, điều kiện dấu bằng xảy ra khi nào) và kết thúc bằng **Vậy ...**",
  "rubric": [
    { "step": "Ý 1 - Bước 1", "description": "Đặt điều kiện và phân tích giả thiết", "points": 0.25 },
    { "step": "Ý 1 - Bước 2", "description": "Biến đổi đại số / giải tích / hình học trung gian", "points": 0.5 },
    { "step": "Kết luận", "description": "Kiểm tra điều kiện dấu '=' và chốt đáp số", "points": 0.25 }
  ]
}`;
}

/**
 * Giải chuyên sâu 01 câu hỏi (cho cả nút "Giải lại chuyên sâu (Pro)" và luồng cuốn chiếu giải đề trắng HSG)
 * bằng Gemini 2.5 Pro + công cụ Python codeExecution + van điều áp 429/503.
 */
export async function solveHsgQuestionWithPythonGemini(params: {
  part: ExamMatrixPartKey;
  questionNumber: number;
  points: number;
  examTitle: string;
  examDescription: string;
  question: SimilarSourceQuestionInput;
  extraParts?: Part[];
  apiKey?: string;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
  usedPythonTool: boolean;
}> {
  const ai = getGeminiClient(params.apiKey);
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const q = params.question;

  const systemInstruction = `Bạn là giáo sư chuyên gia giải đề Toán Học sinh giỏi (HSG) & Vận dụng cao THPT Việt Nam.

NHIỆM VỤ: Giải ĐỘC LẬP & CHUYÊN SÂU từ đầu câu hỏi dưới đây (Câu số ${targetNum}, ${targetPoints} điểm, thuộc ${EXAM_PART_NAME_MAP[params.part]}), giữ nguyên 100% nội dung đề bài gốc.

BẮT BUỘC SỬ DỤNG CÔNG CỤ THỰC THI MÃ PYTHON (codeExecution):
- Hãy tự viết và chạy code Python (\`sympy\`, \`math\`, \`fractions\`, \`itertools\`) để giải phương trình, tìm GTLN/GTNN, tính tích phân/xác suất/số học, kiểm tra điều kiện xác định, xét dấu "=" và THAY NGƯỢC kết quả vào giả thiết đề bài để kiểm chứng chính xác 100% trước khi xuất đáp án.
- TUYỆT ĐỐI không tin vào đáp án cũ đang có sẵn trên câu hỏi (nếu có).

${EXPLICIT_SOLUTION_AND_VERIFICATION_RULES}
- Nếu là Tự luận (essay): trình bày đầy đủ mọi bước lập luận chặt chẽ không bỏ bước, nêu rõ điều kiện xác định, chỉ rõ dấu "=" xảy ra khi nào, chia thang điểm \`rubric\` chi tiết tới \`0.25 điểm\` có tổng bằng ĐÚNG \`${targetPoints}\`, và in đậm dòng kết luận \`**Vậy ...**\` ở cuối \`solution\`.
- Bọc công thức Toán trong \`$...$\` hoặc \`$$...$$\`, escape 2 backslash trong JSON (\\\\frac, \\\\sqrt...).
${VIETNAMESE_LIMIT_SUM_LATEX_RULE}

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (CHỈ TRẢ VỀ JSON SẠCH TRONG THẺ <FINAL_SOLUTION>, ẨN HOÀN TOÀN CODE PYTHON):
<FINAL_SOLUTION>
${getHsgSolveJsonTemplate(params.part, targetPoints)}
</FINAL_SOLUTION>`;

  const promptDetails = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `CÂU CẦN GIẢI CHUYÊN SÂU BẰNG PYTHON (Câu ${targetNum} · ${targetPoints} điểm · ${EXAM_PART_NAME_MAP[params.part]}):`,
    JSON.stringify(
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        ...(q.options ? { options: q.options } : {}),
        ...(q.statements
          ? { statements: q.statements.map((s) => ({ label: s.label, text: s.text })) }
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

  const { data: rawSolved, modelUsed, usedPythonTool } =
    await generateCodeExecutionJsonWithValve<Record<string, unknown>>({
      ai,
      parts: requestParts,
      systemInstruction,
      temperature: 0.05,
      totalBudgetMs: 54_000,
    });

  const stepSolution =
    typeof rawSolved?.step_by_step_solution === 'string'
      ? rawSolved.step_by_step_solution.trim()
      : '';

  const partialRaw: ParsedExamData = {
    title: params.examTitle,
    description: params.examDescription,
    multiple_choice: [],
    true_false: [],
    short_answer: [],
    essay: [],
  };

  if (params.part === 'multiple_choice') {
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
        correct_answer: (['A', 'B', 'C', 'D'].includes(
          String(rawSolved?.correct_answer || '').trim().toUpperCase()
        )
          ? String(rawSolved.correct_answer).trim().toUpperCase()
          : (q.correct_answer as 'A' | 'B' | 'C' | 'D') || 'A') as 'A' | 'B' | 'C' | 'D',
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else if (params.part === 'true_false') {
    const rawSts = Array.isArray(rawSolved?.statements)
      ? (rawSolved.statements as Array<Record<string, unknown>>)
      : [];
    partialRaw.true_false = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        statements: (['a', 'b', 'c', 'd'] as const).map((label, idx) => {
          const orig =
            q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
            q.statements?.[idx];
          const solved =
            rawSts.find((s) => String(s?.label || '').toLowerCase() === label) || rawSts[idx];
          return {
            label,
            text: orig?.text || '',
            is_true:
              typeof solved?.is_true === 'boolean'
                ? solved.is_true
                : Boolean(orig?.is_true),
          };
        }),
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else if (params.part === 'short_answer') {
    partialRaw.short_answer = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        correct_answer:
          rawSolved?.correct_answer !== undefined
            ? String(rawSolved.correct_answer)
            : q.correct_answer || '',
        accepted_variants: Array.isArray(rawSolved?.accepted_variants)
          ? rawSolved.accepted_variants.map((v) => String(v))
          : q.accepted_variants || [],
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else {
    const rawRubric = Array.isArray(rawSolved?.rubric)
      ? (rawSolved.rubric as Array<Record<string, unknown>>).map((r, rIdx) => ({
          step: String(r?.step || `Bước ${rIdx + 1}`),
          description: String(r?.description || ''),
          points: Number(r?.points) >= 0 ? Number(r.points) : 0.25,
        }))
      : q.rubric || [];
    partialRaw.essay = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        solution:
          typeof rawSolved?.solution === 'string' && rawSolved.solution.trim()
            ? rawSolved.solution.trim()
            : stepSolution || q.solution || '',
        rubric: normalizeHsgRubricToQuarterSteps(rawRubric, targetPoints),
      },
    ];
  }

  const normalized = normalizeParsedExam(partialRaw, params.examTitle);
  const solvedItem = normalized[params.part]?.[0];
  if (!solvedItem) {
    throw new GeminiApiError(
      'AI chưa trả về lời giải hợp lệ cho câu hỏi này. Vui lòng thử lại.',
      500
    );
  }

  const preservedItem = {
    ...solvedItem,
    prompt: q.prompt,
    ...(params.part === 'multiple_choice' && q.options
      ? {
          options: (['A', 'B', 'C', 'D'] as const).map((label, idx) => {
            const orig =
              q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[idx];
            return { label, text: orig?.text || '' };
          }),
        }
      : {}),
    ...(params.part === 'true_false' && q.statements
      ? {
          statements: (['a', 'b', 'c', 'd'] as const).map((label, idx) => {
            const orig =
              q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
              q.statements?.[idx];
            const solvedSt = (solvedItem as ParsedExamData['true_false'][number]).statements[idx];
            return {
              label,
              text: orig?.text || '',
              is_true: solvedSt ? Boolean(solvedSt.is_true) : Boolean(orig?.is_true),
            };
          }),
        }
      : {}),
    answer_source: 'ai' as const,
  };

  const fixedQuestion =
    params.part === 'essay'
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
          params.part,
          preservedItem as { question_number: number; points: number },
          targetNum,
          targetPoints
        );

  return {
    part: params.part,
    question: fixedQuestion as ParsedExamData[ExamMatrixPartKey][number],
    modelUsed,
    usedPythonTool,
  };
}
