import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { VALID_QUESTION_PARTS } from '@/lib/examMapper';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import {
  generateRemedialVariantsForQuestionWithGemini,
  type RemedialSourceQuestionInput,
} from '@/lib/geminiRemedialExam';
import type { ExamMatrixPartKey } from '@/lib/gemini';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      sourceQuestion?: Partial<RemedialSourceQuestionInput>;
      countPerType?: number;
      className?: string;
      examTitle?: string;
      subject?: string;
      keyOffset?: number;
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    const src = body.sourceQuestion;
    if (!src || !src.part || !VALID_QUESTION_PARTS.has(src.part) || !String(src.prompt || '').trim()) {
      return NextResponse.json(
        { error: 'Thiếu dữ liệu câu hỏi hay sai gốc cần tạo đề ôn tập.' },
        { status: 400 }
      );
    }

    const normalizedSource: RemedialSourceQuestionInput = {
      part: src.part as ExamMatrixPartKey,
      questionNumber: Math.max(1, Number(src.questionNumber) || 1),
      points: Number(src.points) > 0 ? Number(src.points) : 0.25,
      prompt: String(src.prompt || '').trim(),
      ...(src.cognitiveLevel ? { cognitiveLevel: String(src.cognitiveLevel) } : {}),
      ...(Array.isArray(src.options) ? { options: src.options } : {}),
      ...(Array.isArray(src.statements) ? { statements: src.statements } : {}),
      ...(src.correctAnswer ? { correctAnswer: String(src.correctAnswer) } : {}),
      ...(Array.isArray(src.acceptedVariants) ? { acceptedVariants: src.acceptedVariants } : {}),
      ...(src.figureUrl ? { figureUrl: String(src.figureUrl) } : {}),
      ...(src.figureSvg ? { figureSvg: String(src.figureSvg) } : {}),
      ...(src.variationTable ? { variationTable: src.variationTable } : {}),
      ...(src.functionGraph ? { functionGraph: src.functionGraph } : {}),
      ...(typeof src.wrongCount === 'number' ? { wrongCount: src.wrongCount } : {}),
      ...(typeof src.wrongRate === 'number' ? { wrongRate: src.wrongRate } : {}),
      ...(src.mostCommonWrongChoice ? { mostCommonWrongChoice: String(src.mostCommonWrongChoice) } : {}),
    };

    const result = await generateRemedialVariantsForQuestionWithGemini({
      sourceQuestion: normalizedSource,
      countPerType: Math.max(1, Math.min(6, Math.round(Number(body.countPerType) || 4))),
      className: typeof body.className === 'string' ? body.className.trim() : undefined,
      examTitle: (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') || 'Đề kiểm tra',
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      keyOffset: typeof body.keyOffset === 'number' ? body.keyOffset : 0,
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
    console.error('Lỗi POST /api/exams/generate-remedial:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Không thể tạo câu hỏi ôn tập củng cố bằng AI. Vui lòng thử lại.'
    );
    return NextResponse.json(body, { status });
  }
}
