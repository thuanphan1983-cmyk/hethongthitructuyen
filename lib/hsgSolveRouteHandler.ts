import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { sanitizeAiSourceQuestion, VALID_QUESTION_PARTS } from '@/lib/examMapper';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { solveHsgQuestionWithPythonGemini } from '@/lib/geminiHsg';
import { buildOptionalFigureParts } from '@/lib/imageParts';
import type { QuestionPart } from '@/lib/types';

export async function handleSolveHsgQuestionRequest(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      part?: QuestionPart;
      subject?: string;
      questionNumber?: number;
      points?: number;
      examTitle?: string;
      examDescription?: string;
      question?: unknown;
      figureUrl?: string;
      figureSvg?: string;
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    if (!body.part || !VALID_QUESTION_PARTS.has(body.part)) {
      return NextResponse.json(
        {
          error:
            'Thiếu hoặc sai loại phần câu hỏi (multiple_choice / true_false / short_answer / essay).',
        },
        { status: 400 }
      );
    }

    const sanitized = sanitizeAiSourceQuestion(
      body.question,
      Math.max(0, (Number(body.questionNumber) || 1) - 1)
    );
    if (!sanitized) {
      return NextResponse.json(
        { error: 'Thiếu nội dung câu hỏi để giải chuyên sâu bằng Python & Gemini Pro.' },
        { status: 400 }
      );
    }

    const questionNumber = Math.max(
      1,
      Math.round(Number(body.questionNumber) || sanitized.question_number || 1)
    );
    const points = Number(body.points) > 0 ? Number(body.points) : sanitized.points;
    const rawQObj = (body.question && typeof body.question === 'object'
      ? body.question
      : {}) as Record<string, unknown>;

    const extraParts = await buildOptionalFigureParts(
      body.figureUrl || rawQObj.figure_url || rawQObj.image_url,
      body.figureSvg || rawQObj.figure_svg || rawQObj.svg_code,
      request.nextUrl?.origin
    );

    // Xóa sạch đáp án & lời giải cũ trước khi giải lại độc lập để triệt tiêu thiên lệch / kế thừa đáp án sai
    const cleanSourceQuestion = {
      ...sanitized,
      correct_answer: undefined,
      accepted_variants: undefined,
      solution: undefined,
      rubric: undefined,
      ...(sanitized.statements
        ? {
            statements: sanitized.statements.map((st) => ({
              label: st.label,
              text: st.text,
              is_true: false,
            })),
          }
        : {}),
    };

    const result = await solveHsgQuestionWithPythonGemini({
      part: body.part,
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      questionNumber,
      points,
      examTitle:
        (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') ||
        'Đề thi',
      examDescription:
        typeof body.examDescription === 'string' ? body.examDescription.trim() : '',
      question: cleanSourceQuestion,
      extraParts,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      part: result.part,
      question: result.question,
      modelUsed: result.modelUsed,
      usedPythonTool: result.usedPythonTool,
      verifiedBySecondPass: result.verifiedBySecondPass,
      ...(result.discrepancyFixed ? { discrepancyFixed: result.discrepancyFixed } : {}),
    });
  } catch (err: unknown) {
    console.error('Lỗi giải câu hỏi HSG / Pro Python:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi giải chuyên sâu bằng Python & Gemini Pro.'
    );
    return NextResponse.json(body, { status });
  }
}
