import { NextRequest, NextResponse } from 'next/server';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import { runPostGradingEssayIntegrityReview } from '@/lib/essayIntegrityReview';
import { isNeonConfigured } from '@/lib/neon';
import {
  listExamResultsDataNeon,
  upsertExamEssayReviewNeon,
} from '@/lib/neonDb';
import { getEnvSupabaseCredentials, getSupabaseClient } from '@/lib/supabase';
import type { ExamQuestionRecord, SubmissionRecord } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      examId?: string;
      examTitle?: string;
      submissions?: SubmissionRecord[];
      essayQuestions?: ExamQuestionRecord[];
      supabaseUrl?: string;
      supabaseAnonKey?: string;
      geminiApiKey?: string;
    };

    const formApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
    const auth = await authenticateTeacherAiRequest(request, formApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    const examId = typeof body.examId === 'string' ? body.examId.trim() : '';
    if (!examId) {
      return NextResponse.json(
        { error: 'Thiếu mã đề thi (examId) để tổng hợp bài nộp tự luận.' },
        { status: 400 }
      );
    }

    let resolvedTitle = typeof body.examTitle === 'string' ? body.examTitle.trim() : '';
    let resolvedSubmissions: SubmissionRecord[] = Array.isArray(body.submissions)
      ? body.submissions
      : [];
    let resolvedEssayQuestions: ExamQuestionRecord[] = Array.isArray(body.essayQuestions)
      ? body.essayQuestions
      : [];

    if (isNeonConfigured()) {
      const resultsData = await listExamResultsDataNeon(examId, auth.session.teacherId);
      resolvedTitle = resolvedTitle || resultsData.exam.title;
      resolvedSubmissions = resultsData.submissions;
      const questionMap = new Map<string, ExamQuestionRecord>();
      for (const q of resultsData.questions) {
        if (q.part === 'essay') questionMap.set(q.id, q);
      }
      for (const qList of Object.values(resultsData.questionsByExamId || {})) {
        for (const q of qList) {
          if (q.part === 'essay' && !questionMap.has(q.id)) {
            questionMap.set(q.id, q);
          }
        }
      }
      resolvedEssayQuestions = Array.from(questionMap.values()).sort(
        (a, b) => a.question_number - b.question_number
      );
    } else if (resolvedSubmissions.length === 0 || resolvedEssayQuestions.length === 0) {
      const envCreds = getEnvSupabaseCredentials();
      const sbUrl = body.supabaseUrl || envCreds?.url;
      const sbKey = body.supabaseAnonKey || envCreds?.anonKey;
      if (sbUrl && sbKey) {
        const supabase = getSupabaseClient({ url: sbUrl, anonKey: sbKey });
        const [examRes, qRes, assignRes] = await Promise.all([
          supabase.from('exams').select('id,title').eq('id', examId).single(),
          supabase
            .from('exam_questions')
            .select('*')
            .eq('exam_id', examId)
            .eq('part', 'essay')
            .order('question_number', { ascending: true }),
          supabase.from('exam_assignments').select('id').eq('exam_id', examId),
        ]);
        if (examRes.data?.title) resolvedTitle = String(examRes.data.title);
        if (Array.isArray(qRes.data) && qRes.data.length > 0) {
          resolvedEssayQuestions = qRes.data as ExamQuestionRecord[];
        }
        const assignIds = (assignRes.data || []).map((a) => String(a.id));
        if (assignIds.length > 0) {
          const { data: subData } = await supabase
            .from('submissions')
            .select('*, students(*, classes(*)), exam_assignments(*)')
            .in('assignment_id', assignIds);
          if (Array.isArray(subData)) {
            resolvedSubmissions = subData as SubmissionRecord[];
          }
        }
      }
    }

    const { summary, warning } = await runPostGradingEssayIntegrityReview({
      examId,
      examTitle: resolvedTitle,
      submissions: resolvedSubmissions,
      essayQuestions: resolvedEssayQuestions,
      requestOrigin: request.nextUrl?.origin,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
      allowSystemKeyFallback: true,
      totalBudgetMs: 44_000,
    });

    if (isNeonConfigured()) {
      await upsertExamEssayReviewNeon(examId, summary, auth.session.teacherId).catch((err) => {
        console.warn('[review-essay-integrity] Lưu exam_essay_reviews:', err);
      });
    } else {
      const envCreds = getEnvSupabaseCredentials();
      const sbUrl = body.supabaseUrl || envCreds?.url;
      const sbKey = body.supabaseAnonKey || envCreds?.anonKey;
      if (sbUrl && sbKey) {
        try {
          const supabase = getSupabaseClient({ url: sbUrl, anonKey: sbKey });
          await supabase.from('exam_essay_reviews').upsert({
            exam_id: examId,
            teacher_id: auth.session.teacherId,
            review_data: summary,
            updated_at: new Date().toISOString(),
          });
        } catch {
          // Không chặn kết quả nếu bảng chưa tạo
        }
      }
    }

    return NextResponse.json({
      success: true,
      summary,
      ...(warning ? { warning } : {}),
    });
  } catch (err) {
    console.error('Lỗi /api/submissions/review-essay-integrity:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Không thể tổng hợp đối chiếu bài tự luận sau khi chấm.',
      },
      { status: 500 }
    );
  }
}
