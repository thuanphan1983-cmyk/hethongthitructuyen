import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { sanitizeAiSourceQuestion, VALID_QUESTION_PARTS } from '@/lib/examMapper';
import {
  ExamMatrixPartKey,
  generateSimilarExamSectionWithGemini,
  type SimilarSourceQuestionInput,
  type SimilarVariationMode,
} from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeSourceQuestions(raw: unknown): SimilarSourceQuestionInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => sanitizeAiSourceQuestion(entry, idx))
    .filter((item): item is SimilarSourceQuestionInput => item !== null);
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      part?: ExamMatrixPartKey;
      subject?: string;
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

    if (!body.part || !VALID_QUESTION_PARTS.has(body.part)) {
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
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      variationMode,
      variantIndex: Math.max(1, Math.min(20, Math.round(Number(body.variantIndex) || 1))),
      totalVariants: Math.max(1, Math.min(20, Math.round(Number(body.totalVariants) || 1))),
      examTitle: (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') || 'Đề kiểm tra tương tự',
      sourceTitle: (typeof body.sourceTitle === 'string' ? body.sourceTitle.trim() : '') || 'Đề gốc',
      examDescription: typeof body.examDescription === 'string' ? body.examDescription.trim() : '',
      startQuestionNumber: Math.max(1, Math.round(Number(body.startQuestionNumber) || 1)),
      totalInSection:
        Number(body.totalInSection) > 0
          ? Math.max(1, Math.round(Number(body.totalInSection)))
          : undefined,
      sourceQuestions,
      avoidTopics,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      part: result.part,
      questions: result.questions,
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/generate-similar:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi sinh phần câu hỏi tương tự.'
    );
    return NextResponse.json(body, { status });
  }
}
