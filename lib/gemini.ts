import { GoogleGenAI, Part, Schema, Type } from '@google/genai';
import type {
  EssayQuestionGrade,
  EssayRubricStep,
  ParsedExamData,
} from './types';

export const GEMINI_FREE_MODEL_CHAIN = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

export const GEMINI_MODEL = GEMINI_FREE_MODEL_CHAIN[0];

export class GeminiApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

function isAuthErrorMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('401')
  );
}

function isRateLimitOrOverloadMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('503') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('too many requests')
  );
}

function shouldFallbackModel(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  if (isAuthErrorMessage(msg)) {
    return false;
  }
  const lower = msg.toLowerCase();
  return (
    isRateLimitOrOverloadMessage(msg) ||
    lower.includes('500') ||
    lower.includes('504') ||
    lower.includes('404') ||
    lower.includes('400') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('not supported') ||
    lower.includes('no longer available') ||
    lower.includes('timeout') ||
    lower.includes('empty') ||
    lower.includes('syntaxerror') ||
    lower.includes('json')
  );
}

async function generateStructuredJsonWithFallback<T>(params: {
  ai: GoogleGenAI;
  parts: Part[];
  systemInstruction: string;
  responseSchema: Schema;
}): Promise<{ data: T; modelUsed: string }> {
  let lastError: unknown = null;

  for (let i = 0; i < GEMINI_FREE_MODEL_CHAIN.length; i += 1) {
    const model = GEMINI_FREE_MODEL_CHAIN[i];
    const isLastModel = i === GEMINI_FREE_MODEL_CHAIN.length - 1;

    try {
      const response = await params.ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: params.parts,
          },
        ],
        config: {
          systemInstruction: params.systemInstruction,
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });

      const rawText = response.text || '';
      if (!rawText) {
        throw new Error(`Model ${model} returned empty response text.`);
      }

      const data = safeParseGeminiJson<T>(rawText);
      return { data, modelUsed: model };
    } catch (error) {
      lastError = error;
      console.warn(
        `[Gemini Free Tier] Lỗi model ${model}:`,
        error instanceof Error ? error.message : error
      );
      if (isLastModel || !shouldFallbackModel(error)) {
        break;
      }
      console.info(
        `[Gemini Free Tier] Chuyển sang model dự phòng ${GEMINI_FREE_MODEL_CHAIN[i + 1]}...`
      );
    }
  }

  const finalMsg =
    lastError instanceof Error
      ? lastError.message
      : 'Không thể nhận phản hồi từ Gemini API.';

  if (isAuthErrorMessage(finalMsg)) {
    throw new GeminiApiError(finalMsg, 401);
  }
  if (isRateLimitOrOverloadMessage(finalMsg)) {
    throw new GeminiApiError(
      `Hệ thống AI đang quá tải (429/quota) trên toàn bộ ${GEMINI_FREE_MODEL_CHAIN.length} model miễn phí. Chi tiết: ${finalMsg}`,
      429
    );
  }
  throw new GeminiApiError(finalMsg, 500);
}

export function getGeminiClient(overrideApiKey?: string): GoogleGenAI {
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  const effectiveEnvKey =
    envKey && !envKey.includes('your-gemini-api-key') ? envKey : '';
  const apiKey = effectiveEnvKey || (overrideApiKey || '').trim();

  if (!apiKey) {
    throw new Error(
      'Chưa cấu hình GEMINI_API_KEY. Hãy thêm biến môi trường trên Vercel/máy chủ hoặc nhập khóa tại mục Cài đặt Gemini Key.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Schema JSON chuẩn để Gemini bóc tách đề thi Toán 4 phần theo cấu trúc Bộ GD&ĐT
 */
export const EXAM_EXTRACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'title',
    'description',
    'multiple_choice',
    'true_false',
    'short_answer',
    'essay',
  ],
  properties: {
    title: {
      type: Type.STRING,
      description: 'Tiêu đề đề thi trích xuất từ tài liệu (hoặc đặt tên phù hợp).',
    },
    description: {
      type: Type.STRING,
      description: 'Mô tả ngắn gọn về đề thi (môn học, khối lớp, thời gian làm bài nếu có).',
    },
    multiple_choice: {
      type: Type.ARRAY,
      description: 'Phần I: Danh sách câu hỏi trắc nghiệm 4 lựa chọn A, B, C, D.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'options',
          'correct_answer',
          'explanation',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: {
            type: Type.NUMBER,
            description: 'Điểm của câu hỏi (mặc định 0.25 nếu đề không ghi khác).',
          },
          prompt: {
            type: Type.STRING,
            description:
              'Nội dung câu hỏi (không kèm tiền tố Câu X:). Mọi công thức Toán bọc trong $...$ hoặc $$...$$, escape backslash chuẩn JSON.',
          },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text'],
              properties: {
                label: { type: Type.STRING, enum: ['A', 'B', 'C', 'D'] },
                text: { type: Type.STRING },
              },
            },
          },
          correct_answer: {
            type: Type.STRING,
            enum: ['A', 'B', 'C', 'D'],
            description: 'Đáp án đúng do AI tự giải kiểm chứng chính xác 100%.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Lời giải ngắn gọn giải thích vì sao chọn đáp án đó.',
          },
        },
      },
    },
    true_false: {
      type: Type.ARRAY,
      description: 'Phần II: Danh sách câu hỏi trắc nghiệm Đúng/Sai gồm 4 ý a, b, c, d.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt', 'statements', 'explanation'],
        properties: {
          question_number: { type: Type.INTEGER },
          points: {
            type: Type.NUMBER,
            description: 'Điểm tối đa của cả câu Đúng/Sai (mặc định 1.0).',
          },
          prompt: { type: Type.STRING },
          statements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text', 'is_true'],
              properties: {
                label: { type: Type.STRING, enum: ['a', 'b', 'c', 'd'] },
                text: { type: Type.STRING },
                is_true: { type: Type.BOOLEAN },
              },
            },
          },
          explanation: { type: Type.STRING },
        },
      },
    },
    short_answer: {
      type: Type.ARRAY,
      description: 'Phần III: Danh sách câu hỏi trả lời ngắn.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'correct_answer',
          'accepted_variants',
          'explanation',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: {
            type: Type.NUMBER,
            description: 'Điểm của câu trả lời ngắn (mặc định 0.5).',
          },
          prompt: {
            type: Type.STRING,
            description:
              'Nội dung câu hỏi. Không chèn dòng Đáp số: .... vào đề bài.',
          },
          correct_answer: {
            type: Type.STRING,
            description: 'Giá trị đáp án số học duy nhất, gọn gàng (ví dụ: 12.5 hoặc -3).',
          },
          accepted_variants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Các cách viết tương đương chấp nhận được (ví dụ: ["12,5", "25/2"]).',
          },
          explanation: { type: Type.STRING },
        },
      },
    },
    essay: {
      type: Type.ARRAY,
      description: 'Phần IV: Danh sách câu hỏi Tự luận kèm lời giải chi tiết và Rubric chấm từng bước.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt', 'solution', 'rubric'],
        properties: {
          question_number: { type: Type.INTEGER },
          points: {
            type: Type.NUMBER,
            description: 'Tổng điểm câu tự luận (phải bằng tổng điểm các bước trong rubric).',
          },
          prompt: { type: Type.STRING },
          solution: {
            type: Type.STRING,
            description: 'Lời giải tự luận mẫu chuẩn sư phạm từng bước.',
          },
          rubric: {
            type: Type.ARRAY,
            description: 'Thang điểm chấm từng bước chi tiết (VD: Bước 1: 0.25đ, Bước 2: 0.5đ).',
            items: {
              type: Type.OBJECT,
              required: ['step', 'description', 'points'],
              properties: {
                step: { type: Type.STRING },
                description: { type: Type.STRING },
                points: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  },
};

/**
 * Schema JSON để Gemini Vision chấm bài tự luận viết tay theo Rubric từng bước
 */
export const ESSAY_GRADING_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['score', 'overall_comment', 'steps'],
  properties: {
    score: {
      type: Type.NUMBER,
      description: 'Tổng điểm học sinh đạt được cho câu tự luận này (bằng tổng earned_points các bước).',
    },
    overall_comment: {
      type: Type.STRING,
      description:
        'Nhận xét tổng quan rõ ràng cho học sinh & giáo viên: chỉ rõ phần làm đúng, vị trí sai sót hoặc thiếu bước.',
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'step',
          'description',
          'max_points',
          'earned_points',
          'status',
          'feedback',
        ],
        properties: {
          step: { type: Type.STRING },
          description: { type: Type.STRING },
          max_points: { type: Type.NUMBER },
          earned_points: { type: Type.NUMBER },
          status: {
            type: Type.STRING,
            enum: ['correct', 'partial', 'incorrect', 'missing'],
          },
          feedback: {
            type: Type.STRING,
            description:
              'Giải thích cụ thể bước này trong ảnh bài làm đúng ở đâu, sai công thức/tính toán ở dòng nào.',
          },
        },
      },
    },
  },
};

/**
 * Sửa chuỗi JSON thô nếu mô hình xuất ký tự backslash LaTeX chưa escape đúng chuẩn JSON
 * (VD: \frac, \text, \sin, \alpha, \le, \ge, \sqrt, ...).
 */
export function repairJsonBackslashes(raw: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];

    if (!inString) {
      out += ch;
      if (ch === '"') {
        inString = true;
      }
      continue;
    }

    if (ch === '"') {
      out += ch;
      inString = false;
      continue;
    }

    if (ch !== '\\') {
      out += ch;
      continue;
    }

    // Đang gặp dấu '\' bên trong string literal
    if (i + 1 >= raw.length) {
      out += '\\\\';
      continue;
    }

    const next = raw[i + 1];

    // Giữ nguyên escape hợp lệ chắc chắn: \", \\, \/ và \uXXXX
    if (next === '"' || next === '\\' || next === '/') {
      out += ch + next;
      i += 1;
      continue;
    }

    if (next === 'u') {
      const hex = raw.slice(i + 2, i + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += raw.slice(i, i + 6);
        i += 5;
        continue;
      }
      out += '\\\\u';
      i += 1;
      continue;
    }

    // Các escape dễ bị trùng với lệnh LaTeX: \f (frac, forall), \t (text, times, tan, theta, to),
    // \b (beta, begin, binom, bar), \r (right, rho, rangle), \n (neq, nabla, not)
    const rest = raw.slice(i + 1);
    const isLatexFormFeed = next === 'f' && /^f(rac|orall|loor)\b/i.test(rest);
    const isLatexTab = next === 't' && /^t(ext|imes|an|heta|o|riangle|au|op)\b/.test(rest);
    const isLatexBackspace = next === 'b' && /^b(eta|egin|inom|ar|ig|mod|ullet)\b/.test(rest);
    const isLatexCarriage = next === 'r' && /^r(ight|ho|angle|ceil|floor|m)\b/.test(rest);
    const isLatexNewline = next === 'n' && /^n(eq|abla|ot|exists|in|parallel|u)\b/.test(rest);

    if (
      isLatexFormFeed ||
      isLatexTab ||
      isLatexBackspace ||
      isLatexCarriage ||
      isLatexNewline
    ) {
      out += '\\\\' + next;
      i += 1;
      continue;
    }

    // Các escape JSON hợp lệ còn lại: \n, \r, \t, \b, \f
    if (next === 'n' || next === 'r' || next === 't' || next === 'b' || next === 'f') {
      out += ch + next;
      i += 1;
      continue;
    }

    // Mọi ký tự khác sau '\' (VD: \s, \l, \c, \a, \d, \p, \m, \v, \{, \}, ...) đều không hợp lệ trong JSON
    out += '\\\\' + next;
    i += 1;
  }

  return out;
}

/**
 * Khôi phục nếu JSON.parse đã lỡ chuyển \frac -> \x0crac, \text -> \x09ext, \beta -> \x08eta...
 */
function restoreAccidentalControlChars(text: string): string {
  return text
    .replace(/\x0c/g, '\\f')
    .replace(/\x08/g, '\\b')
    .replace(/\t(?=(ext|imes|an|heta|o|riangle|au|op)\b)/g, '\\t')
    .replace(/\r(?=(ight|ho|angle|ceil|floor|m)\b)/g, '\\r');
}

function sanitizeDeepStrings<T>(input: T): T {
  if (typeof input === 'string') {
    return restoreAccidentalControlChars(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeDeepStrings(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const record = input as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      next[k] = sanitizeDeepStrings(v);
    }
    return next as T;
  }
  return input;
}

export function safeParseGeminiJson<T>(rawText: string): T {
  let cleaned = (rawText || '').trim();

  // Gỡ markdown code fence nếu có
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Cắt phần ngoài cặp ngoặc nhọn nếu mô hình thêm văn bản thừa
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    const parsed = JSON.parse(cleaned) as T;
    return sanitizeDeepStrings(parsed);
  } catch {
    const repaired = repairJsonBackslashes(cleaned);
    const parsed = JSON.parse(repaired) as T;
    return sanitizeDeepStrings(parsed);
  }
}

export function normalizeParsedExam(raw: ParsedExamData, fallbackTitle?: string): ParsedExamData {
  const cleanPromptPrefix = (text: string) =>
    (text || '')
      .replace(/^\s*(?:\*{0,2})Câu\s+\d+\s*[:.]\s*(?:\*{0,2})\s*/i, '')
      .trim();

  const multiple_choice = (raw.multiple_choice || []).map((q, idx) => ({
    question_number: Number(q.question_number) || idx + 1,
    points: Number(q.points) > 0 ? Number(q.points) : 0.25,
    prompt: cleanPromptPrefix(q.prompt),
    options: (['A', 'B', 'C', 'D'] as const).map((label, optIdx) => {
      const found =
        q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[optIdx];
      const rawOptText = (found?.text || '').replace(/^\s*[A-D]\s*[.:)]\s*/i, '').trim();
      return {
        label,
        text: rawOptText,
      };
    }),
    correct_answer: (['A', 'B', 'C', 'D'].includes(String(q.correct_answer).toUpperCase())
      ? String(q.correct_answer).toUpperCase()
      : 'A') as 'A' | 'B' | 'C' | 'D',
    explanation: (q.explanation || '').trim(),
  }));

  const true_false = (raw.true_false || []).map((q, idx) => ({
    question_number: Number(q.question_number) || idx + 1,
    points: Number(q.points) > 0 ? Number(q.points) : 1.0,
    prompt: cleanPromptPrefix(q.prompt),
    statements: (['a', 'b', 'c', 'd'] as const).map((label, sIdx) => {
      const found =
        q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
        q.statements?.[sIdx];
      const rawText = (found?.text || '').replace(/^\s*[a-d]\s*[.:)]\s*/i, '').trim();
      return {
        label,
        text: rawText,
        is_true: Boolean(found?.is_true),
      };
    }),
    explanation: (q.explanation || '').trim(),
  }));

  const short_answer = (raw.short_answer || []).map((q, idx) => ({
    question_number: Number(q.question_number) || idx + 1,
    points: Number(q.points) > 0 ? Number(q.points) : 0.5,
    prompt: cleanPromptPrefix(q.prompt),
    correct_answer: String(q.correct_answer ?? '').trim(),
    accepted_variants: Array.isArray(q.accepted_variants)
      ? q.accepted_variants.map((v) => String(v).trim()).filter(Boolean)
      : [],
    explanation: (q.explanation || '').trim(),
  }));

  const essay = (raw.essay || []).map((q, idx) => {
    const rubric = (q.rubric || []).map((r, rIdx) => ({
      step: (r.step || `Bước ${rIdx + 1}`).trim(),
      description: (r.description || '').trim(),
      points: Number(r.points) >= 0 ? Number(r.points) : 0.25,
    }));
    const sumRubric = rubric.reduce((sum, item) => sum + item.points, 0);
    const points = sumRubric > 0 ? Math.round(sumRubric * 100) / 100 : Number(q.points) || 1.0;

    return {
      question_number: Number(q.question_number) || idx + 1,
      points,
      prompt: cleanPromptPrefix(q.prompt),
      solution: (q.solution || '').trim(),
      rubric:
        rubric.length > 0
          ? rubric
          : [{ step: 'Bước 1', description: 'Trình bày lời giải đúng và đủ', points }],
    };
  });

  return {
    title: (raw.title || fallbackTitle || 'Đề kiểm tra môn Toán').trim(),
    description: (raw.description || '').trim(),
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}

export async function parseExamWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  apiKey?: string;
}): Promise<ParsedExamData> {
  const ai = getGeminiClient(params.apiKey);

  const systemInstruction = `Bạn là chuyên gia giáo dục môn Toán cấp THPT tại Việt Nam (chuẩn chương trình Bộ GD&ĐT).
Nhiệm vụ của bạn:
1. Bóc tách toàn bộ đề thi Toán từ tài liệu đầu vào (PDF, ảnh hoặc văn bản/ảnh trích xuất từ Word) thành đúng 4 phần:
   - Phần I (multiple_choice): Trắc nghiệm 4 lựa chọn A, B, C, D.
   - Phần II (true_false): Trắc nghiệm Đúng/Sai (4 mệnh đề a, b, c, d).
   - Phần III (short_answer): Trả lời ngắn (kết quả số học gọn; tuyệt đối KHÔNG thêm dòng "Đáp số: ...." vào prompt).
   - Phần IV (essay): Tự luận.
2. Nếu một phần nào đó không xuất hiện trong đề gốc, hãy trả về mảng rỗng [] cho phần đó.
3. Giải toán chính xác tuyệt đối 100%:
   - Tự giải và kiểm tra lại đáp án đúng cho toàn bộ câu Trắc nghiệm, Đúng/Sai và Trả lời ngắn.
   - Với Tự luận: viết lời giải chi tiết chuẩn sư phạm và chia thang điểm Rubric từng bước cụ thể (Bước 1: ..., Bước 2: ..., sao cho tổng điểm các bước bằng điểm của câu).
4. Định dạng LaTeX & JSON cực kỳ cẩn thận:
   - Bọc mọi biểu thức Toán bằng $...$ (nội tuyến) hoặc $$...$$ (hiển thị riêng dòng).
   - Trong chuỗi JSON trả về, MỌI dấu gạch chéo ngược của LaTeX PHẢI được escape thành hai dấu (ví dụ: "\\\\frac{a}{b}", "\\\\sqrt{x}", "\\\\text{...}", "\\\\in \\\\mathbb{R}", "\\\\sin x", "\\\\le", "\\\\ge") để JSON hợp lệ tuyệt đối.`;

  const { data: parsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    ai,
    parts: params.parts,
    systemInstruction,
    responseSchema: EXAM_EXTRACTION_SCHEMA,
  });

  return normalizeParsedExam(parsed, params.fallbackTitle);
}

export async function gradeEssayWithGemini(params: {
  questionId: string;
  questionNumber: number;
  questionPrompt: string;
  solution?: string;
  rubric: EssayRubricStep[];
  maxScore: number;
  imageParts: Part[];
  apiKey?: string;
}): Promise<EssayQuestionGrade> {
  const ai = getGeminiClient(params.apiKey);

  const rubricText = params.rubric
    .map(
      (step, idx) =>
        `- ${step.step || `Bước ${idx + 1}`} (${step.points} điểm): ${step.description}`
    )
    .join('\n');

  const prompt = `Hãy chấm bài làm tự luận viết tay trong ảnh của học sinh cho câu hỏi Toán sau:

ĐỀ BÀI (Câu ${params.questionNumber} - tối đa ${params.maxScore} điểm):
${params.questionPrompt}

${params.solution ? `LỜI GIẢI THAM KHẢO:\n${params.solution}\n` : ''}
THANG ĐIỂM RUBRIC BẮT BUỘC:
${rubricText}

YÊU CẦU CHẤM ĐIỂM:
1. Đọc kỹ từng dòng chữ viết tay và phép biến đổi Toán học trong các ảnh bài làm.
2. Đối chiếu chặt chẽ với từng bước trong Rubric. Cho điểm công tâm:
   - "correct": làm đúng và đủ ý của bước (đạt tối đa điểm bước đó).
   - "partial": hướng giải đúng nhưng tính toán nhầm dấu, thiếu điều kiện hoặc trình bày chưa trọn vẹn (cho điểm thành phần hợp lý, làm tròn bội số 0.05 hoặc 0.125/0.25).
   - "incorrect": biến đổi sai bản chất Toán học.
   - "missing": học sinh không làm hoặc bỏ qua bước này.
3. Nếu học sinh giải theo cách khác đúng hoàn toàn về mặt Toán học, vẫn cho đủ điểm tương đương các bước Rubric.
4. Trong overall_comment và feedback từng bước, chỉ rõ học sinh đúng ở đâu và sai cụ thể ở phép tính/dòng nào (dùng LaTeX $...$ khi trích công thức, nhớ escape backslash chuẩn JSON).
5. Đảm bảo tổng "score" bằng đúng tổng "earned_points" của các bước và không vượt quá ${params.maxScore}.`;

  const { data: parsed } = await generateStructuredJsonWithFallback<{
    score: number;
    overall_comment: string;
    steps: EssayQuestionGrade['steps'];
  }>({
    ai,
    parts: [{ text: prompt }, ...params.imageParts],
    systemInstruction:
      'Bạn là giáo viên Toán THPT giàu kinh nghiệm đang chấm thi tự luận viết tay trên giấy. Luôn trả về JSON hợp lệ theo schema và escape chuẩn ký tự LaTeX (\\\\frac, \\\\sqrt...).',
    responseSchema: ESSAY_GRADING_SCHEMA,
  });

  const clampedSteps = (parsed.steps || []).map((st, idx) => {
    const fallbackRubric = params.rubric[idx];
    const stepMax = Number(st.max_points) || fallbackRubric?.points || 0;
    const rawEarned = Number(st.earned_points) || 0;
    const earned = Math.max(0, Math.min(stepMax, Math.round(rawEarned * 100) / 100));
    return {
      step: st.step || fallbackRubric?.step || `Bước ${idx + 1}`,
      description: st.description || fallbackRubric?.description || '',
      max_points: stepMax,
      earned_points: earned,
      status: st.status || 'partial',
      feedback: st.feedback || '',
    };
  });

  const summedScore =
    clampedSteps.length > 0
      ? Math.round(clampedSteps.reduce((acc, s) => acc + s.earned_points, 0) * 100) / 100
      : Math.max(0, Math.min(params.maxScore, Math.round((Number(parsed.score) || 0) * 100) / 100));

  return {
    question_id: params.questionId,
    question_number: params.questionNumber,
    score: Math.min(params.maxScore, summedScore),
    max_score: params.maxScore,
    overall_comment: parsed.overall_comment || '',
    steps: clampedSteps,
    graded_at: new Date().toISOString(),
  };
}
