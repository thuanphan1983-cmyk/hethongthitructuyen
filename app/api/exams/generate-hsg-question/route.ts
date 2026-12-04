import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import {
  generateSingleHsgQuestionWithPythonGemini,
  planHsgExamWithGemini,
} from '@/lib/geminiHsg';
import type { HsgExamLevel } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_LEVELS = new Set<HsgExamLevel>([
  'HSG Cấp Trường/Huyện',
  'HSG Cấp Tỉnh',
  'Ôn thi Chuyên',
]);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      mode?: 'plan' | 'generate';
      title?: string;
      subject?: string;
      examTitle?: string;
      level?: HsgExamLevel;
      totalPoints?: number;
      questionCount?: number;
      topicsPrompt?: string;
      topicsDescription?: string;
      questionNumber?: number;
      totalQuestions?: number;
      points?: number;
      topicHint?: string;
      difficultyNote?: string;
      needsFigure?: boolean;
      avoidTopics?: string[];
      geminiApiKey?: string;
    };

    const bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    const level: HsgExamLevel =
      body.level && VALID_LEVELS.has(body.level) ? body.level : 'HSG Cấp Tỉnh';
    const totalPoints: 20 | 10 = Number(body.totalPoints) === 10 ? 10 : 20;

    const subject = typeof body.subject === 'string' ? body.subject.trim() : undefined;

    if (body.mode === 'plan') {
      const result = await planHsgExamWithGemini({
        title: body.title,
        subject,
        level,
        totalPoints,
        questionCount: Number(body.questionCount) || 5,
        topicsPrompt: String(body.topicsPrompt || ''),
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'plan',
        plan: result.plan,
        modelUsed: result.modelUsed,
      });
    }

    const questionNumber = Math.max(1, Math.round(Number(body.questionNumber) || 1));
    const totalQuestions = Math.max(questionNumber, Math.round(Number(body.totalQuestions) || 5));
    const points =
      Number(body.points) > 0
        ? Math.round(Number(body.points) * 4) / 4
        : Math.round((totalPoints / totalQuestions) * 4) / 4;

    const result = await generateSingleHsgQuestionWithPythonGemini({
      examTitle:
        (typeof body.examTitle === 'string' ? body.examTitle.trim() : '') ||
        (typeof body.title === 'string' ? body.title.trim() : '') ||
        `Đề luyện thi ${level}${subject ? ` môn ${subject}` : ''}`,
      subject,
      level,
      totalPoints,
      questionNumber,
      totalQuestions,
      points,
      topicHint:
        (typeof body.topicHint === 'string' ? body.topicHint.trim() : '') ||
        `Bài toán ${level} số ${questionNumber}`,
      difficultyNote: body.difficultyNote,
      topicsDescription: body.topicsDescription,
      needsFigure: Boolean(body.needsFigure),
      avoidTopics: Array.isArray(body.avoidTopics)
        ? body.avoidTopics.map((s) => String(s)).filter(Boolean)
        : [],
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      mode: 'generate',
      question: result.question,
      modelUsed: result.modelUsed,
      usedPythonTool: result.usedPythonTool,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/generate-hsg-question:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi biên soạn câu hỏi Học sinh giỏi.'
    );
    return NextResponse.json(body, { status });
  }
}
