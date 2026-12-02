import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import {
  ExamMatrixPartKey,
  GeminiApiError,
  generateSimilarExamSectionWithGemini,
  type SimilarSourceQuestionInput,
  type SimilarVariationMode,
} from '@/lib/gemini';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_PARTS = new Set<ExamMatrixPartKey>([
  'multiple_choice',
  'true_false',
  'short_answer',
  'essay',
]);

function normalizeSourceQuestions(raw: unknown): SimilarSourceQuestionInput[] {
  if (!Array.isArray(raw)) return [];
  const items: SimilarSourceQuestionInput[] = [];

  raw.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
    if (!prompt) return;

    const points = Number(obj.points) > 0 ? Number(obj.points) : 0.25;
    const item: SimilarSourceQuestionInput = {
      question_number: Number(obj.question_number) || idx + 1,
      points,
      prompt,
      has_original_figure: Boolean(obj.has_original_figure),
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

    items.push(item);
  });

  return items;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      part?: ExamMatrixPartKey;
      variationMode?: SimilarVariationMode;
      variantIndex?: number;
      totalVariants?: number;
      examTitle?: string;
      sourceTitle?: string;
      examDescription?: string;
      startQuestionNumber?: number;
      totalInSection?: number;
      sourceQuestions?: unknown;
      avoidTopics?: unknown;
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    if (!body.part || !VALID_PARTS.has(body.part)) {
      return NextResponse.json(
        { error: 'Thiếu hoặc sai loại phần câu hỏi (multiple_choice / true_false / short_answer / essay).' },
        { status: 400 }
      );
    }

    const sourceQuestions = normalizeSourceQuestions(body.sourceQuestions);
    if (sourceQuestions.length === 0) {
      return NextResponse.json(
        { error: 'Thiếu danh sách câu hỏi gốc để tạo đề tương tự.' },
        { status: 400 }
      );
    }
    if (sourceQuestions.length > 15) {
      return NextResponse.json(
        { error: 'Mỗi lượt API tối đa 15 câu để đảm bảo tốc độ và không bị timeout.' },
        { status: 400 }
      );
    }

    const variationMode: SimilarVariationMode =
      body.variationMode === 'equivalent_matrix'
        ? 'equivalent_matrix'
        : 'numbers_and_expressions';

    const avoidTopics = Array.isArray(body.avoidTopics)
      ? body.avoidTopics.map((t) => String(t).trim()).filter(Boolean).slice(-30)
      : [];

    const result = await generateSimilarExamSectionWithGemini({
      part: body.part,
      variationMode,
      variantIndex: Math.max(1, Math.min(20, Math.round(Number(body.variantIndex) || 1))),
      totalVariants: Math.max(1, Math.min(20, Math.round(Number(body.totalVariants) || 1))),
      examTitle: (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') || 'Đề kiểm tra Toán tương tự',
      sourceTitle: (typeof body.sourceTitle === 'string' ? body.sourceTitle.trim() : '') || 'Đề gốc',
      examDescription: typeof body.examDescription === 'string' ? body.examDescription.trim() : '',
      startQuestionNumber: Math.max(1, Math.round(Number(body.startQuestionNumber) || 1)),
      totalInSection:
        Number(body.totalInSection) > 0
          ? Math.max(1, Math.round(Number(body.totalInSection)))
          : undefined,
      sourceQuestions,
      avoidTopics,
      apiKey: auth.clientApiKey,
    });

    return NextResponse.json({
      success: true,
      part: result.part,
      questions: result.questions,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/generate-similar:', err);
    const status = err instanceof GeminiApiError ? err.status : 500;
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Lỗi AI khi sinh phần câu hỏi tương tự.';
    return NextResponse.json({ error: message }, { status });
  }
}
