import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { sanitizeAiSourceQuestion, VALID_QUESTION_PARTS } from '@/lib/examMapper';
import {
  normalizeCognitiveLevel,
  regenerateSingleQuestionWithGemini,
  type SingleQuestionRegenerateMode,
} from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import type { QuestionPart } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      part?: QuestionPart;
      subject?: string;
      mode?: SingleQuestionRegenerateMode;
      customInstruction?: string;
      questionNumber?: number;
      totalInSection?: number;
      points?: number;
      examTitle?: string;
      examDescription?: string;
      currentQuestion?: unknown;
      currentQuestionPrompt?: string;
      matrixContext?: string;
      cognitiveLevel?: string;
      specCode?: string;
      specUnit?: string;
      specYccd?: string;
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
        {
          error:
            'Thiếu hoặc sai loại phần câu hỏi (multiple_choice / true_false / short_answer / essay).',
        },
        { status: 400 }
      );
    }

    const mode: SingleQuestionRegenerateMode =
      body.mode === 'custom_description'
        ? 'custom_description'
        : 'keep_type_new_numbers';

    const customInstruction =
      typeof body.customInstruction === 'string' ? body.customInstruction.trim() : '';

    if (mode === 'custom_description' && !customInstruction) {
      return NextResponse.json(
        { error: 'Vui lòng nhập mô tả yêu cầu cho câu hỏi thay thế.' },
        { status: 400 }
      );
    }

    const questionNumber = Math.max(1, Math.round(Number(body.questionNumber) || 1));
    const points = Number(body.points) > 0 ? Number(body.points) : 0.25;

    const sanitizedCurrent =
      sanitizeAiSourceQuestion(body.currentQuestion, questionNumber - 1) ||
      (typeof body.currentQuestionPrompt === 'string' && body.currentQuestionPrompt.trim()
        ? {
            question_number: questionNumber,
            points,
            prompt: body.currentQuestionPrompt.trim(),
          }
        : null);

    if (!sanitizedCurrent) {
      return NextResponse.json(
        { error: 'Thiếu nội dung câu hỏi hiện tại để AI làm cơ sở đổi câu.' },
        { status: 400 }
      );
    }

    const avoidTopics = Array.isArray(body.avoidTopics)
      ? body.avoidTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
      : [];

    const result = await regenerateSingleQuestionWithGemini({
      part: body.part,
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      mode,
      questionNumber,
      totalInSection:
        Number(body.totalInSection) > 0
          ? Math.max(1, Math.round(Number(body.totalInSection)))
          : undefined,
      points,
      cognitiveLevel: normalizeCognitiveLevel(body.cognitiveLevel) || sanitizedCurrent.cognitive_level,
      specCode:
        (typeof body.specCode === 'string' ? body.specCode.trim() : '') ||
        sanitizedCurrent.spec_code,
      specUnit:
        (typeof body.specUnit === 'string' ? body.specUnit.trim() : '') ||
        sanitizedCurrent.spec_unit,
      specYccd:
        (typeof body.specYccd === 'string' ? body.specYccd.trim() : '') ||
        sanitizedCurrent.spec_yccd,
      examTitle:
        (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') ||
        'Đề kiểm tra',
      examDescription:
        typeof body.examDescription === 'string' ? body.examDescription.trim() : '',
      currentQuestion: sanitizedCurrent,
      customInstruction,
      matrixContext:
        typeof body.matrixContext === 'string' ? body.matrixContext.trim() : '',
      avoidTopics,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      part: result.part,
      question: result.question,
      ...(result.figureOnlyUpdated ? { figureOnlyUpdated: true } : {}),
      ...(result.audit ? { audit: result.audit } : {}),
      modelUsed: result.modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/regenerate-question:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi tạo câu hỏi thay thế.'
    );
    return NextResponse.json(body, { status });
  }
}
