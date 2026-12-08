import { NextRequest, NextResponse } from 'next/server';
import type { Part } from '@google/genai';
import {
  ADMIN_COOKIE_NAME,
  ROOT_TEACHER_ID,
  getAdminSessionFromToken,
} from '@/lib/adminAuth';
import {
  GeminiApiError,
  gradeEssayWithGemini,
} from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import { getEnvSupabaseCredentials, getSupabaseClient } from '@/lib/supabase';
import { isNeonConfigured } from '@/lib/neon';
import {
  getSubmissionWithDetailsNeon,
  getTeacherByIdNeon,
  getTeacherGeminiKeysNeon,
  listExamQuestionsNeon,
  updateSubmissionScoreNeon,
} from '@/lib/neonDb';
import {
  MAX_TEACHER_GEMINI_KEYS,
  normalizeGeminiApiKeysList,
} from '@/lib/geminiKeyPool';
import {
  computeFinalScore,
  gradeObjectiveQuestions,
  preserveSubmissionAntiCheat,
} from '@/lib/scoring';
import {
  isAdminRole,
  type EssayQuestionGrade,
  EssayRubricStep,
  ExamQuestionRecord,
  SubmissionRecord,
} from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function fetchImageUrlAsPart(url: string): Promise<Part | null> {
  try {
    if (url.startsWith('data:')) {
      const match = url.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return null;
      return {
        inlineData: {
          mimeType: match[1] || 'image/jpeg',
          data: match[2],
        },
      };
    }

    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return {
      inlineData: {
        data: base64,
        mimeType: contentType.split(';')[0].trim(),
      },
    };
  } catch (err) {
    console.error(`Không thể tải ảnh từ URL ${url}:`, err);
    return null;
  }
}

interface DirectEssayItemRequest {
  questionId: string;
  questionNumber?: number;
  questionPrompt: string;
  subject?: string;
  solution?: string;
  rubric?: EssayRubricStep[];
  maxScore?: number;
  imageUrls?: string[];
}

interface DirectGradeRequest {
  submissionId?: string;
  questionId?: string;
  questionNumber?: number;
  questionPrompt?: string;
  subject?: string;
  examTitle?: string;
  examDescription?: string;
  solution?: string;
  rubric?: EssayRubricStep[];
  maxScore?: number;
  imageUrls?: string[];
  items?: DirectEssayItemRequest[];
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  geminiApiKey?: string;
}

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await getAdminSessionFromToken(token);
    let sessionDbGeminiKeys: string[] = [];
    let allowSystemKeyFallback = false;
    let effectiveTeacherId = session?.teacherId;

    if (session && isNeonConfigured()) {
      if (session.teacherId !== ROOT_TEACHER_ID) {
        const dbTeacher = await getTeacherByIdNeon(session.teacherId).catch(() => null);
        if (!dbTeacher || (!dbTeacher.is_active && !isAdminRole(dbTeacher.role))) {
          return NextResponse.json(
            { error: 'Tài khoản giáo viên này đã bị khóa.' },
            { status: 401 }
          );
        }
      }
      const keyInfo = await getTeacherGeminiKeysNeon(session.teacherId).catch(() => ({
        apiKeys: [] as string[],
        allowSystemKeyFallback: false,
        isActive: true,
      }));
      sessionDbGeminiKeys = keyInfo.apiKeys || [];
      allowSystemKeyFallback = keyInfo.allowSystemKeyFallback;
    }

    const body = (await request.json()) as DirectGradeRequest;
    const headerApiKey = request.headers.get('x-gemini-api-key')?.trim() || '';
    let effectiveGeminiKeys = normalizeGeminiApiKeysList(
      [...sessionDbGeminiKeys, headerApiKey, (body.geminiApiKey || '').trim()],
      MAX_TEACHER_GEMINI_KEYS
    );
    let effectiveGeminiKey = effectiveGeminiKeys[0] || '';

    if (session && !isAdminRole(session.role) && effectiveGeminiKeys.length === 0 && !allowSystemKeyFallback) {
      return NextResponse.json(
        {
          code: 'MISSING_TEACHER_GEMINI_KEY',
          error:
            'Tài khoản giáo viên chưa lưu Google Gemini API Key cá nhân. Vui lòng bấm "Cài đặt API Key" để dán mã AIzaSy... hoặc AQ.... miễn phí từ Google AI Studio.',
        },
        { status: 400 }
      );
    }

    // Trường hợp 1: Chấm toàn bộ (hoặc 1 câu) trong bản ghi submission trên Cloud DB (Supabase hoặc Neon Postgres)
    if (body.submissionId) {
      const useSupabase =
        Boolean(body.supabaseUrl && body.supabaseAnonKey) ||
        Boolean(getEnvSupabaseCredentials());

      const supabase = useSupabase
        ? getSupabaseClient(
            body.supabaseUrl && body.supabaseAnonKey
              ? { url: body.supabaseUrl, anonKey: body.supabaseAnonKey }
              : undefined
          )
        : null;

      let submission: SubmissionRecord | null = null;
      let questions: ExamQuestionRecord[] = [];
      let cloudExamSubject = '';
      let cloudExamTitle = '';
      let cloudExamDescription = '';

      if (supabase) {
        const { data: submissionData, error: subError } = await supabase
          .from('submissions')
          .select('*, exam_assignments(*)')
          .eq('id', body.submissionId)
          .single();

        if (subError || !submissionData) {
          return NextResponse.json(
            { error: subError?.message || 'Không tìm thấy bài nộp của học sinh.' },
            { status: 404 }
          );
        }

        submission = submissionData as SubmissionRecord;
        const examId = submission.assigned_exam_id || submission.exam_assignments?.exam_id;
        if (!examId) {
          return NextResponse.json(
            { error: 'Không xác định được đề thi của bài nộp này.' },
            { status: 400 }
          );
        }

        const [{ data: questionsData, error: qError }, { data: examMetaRow }] = await Promise.all([
          supabase
            .from('exam_questions')
            .select('*')
            .eq('exam_id', examId)
            .order('question_number', { ascending: true }),
          supabase.from('exams').select('*').eq('id', examId).maybeSingle(),
        ]);

        if (qError) {
          return NextResponse.json({ error: qError.message }, { status: 500 });
        }
        questions = (questionsData || []) as ExamQuestionRecord[];
        const examObj = examMetaRow as { subject?: unknown; title?: unknown; description?: unknown } | null;
        cloudExamSubject = typeof examObj?.subject === 'string' ? examObj.subject.trim() : '';
        cloudExamTitle = typeof examObj?.title === 'string' ? examObj.title.trim() : '';
        cloudExamDescription =
          typeof examObj?.description === 'string' ? examObj.description.trim() : '';
      } else if (isNeonConfigured()) {
        submission = await getSubmissionWithDetailsNeon(body.submissionId);
        if (!submission) {
          return NextResponse.json(
            { error: 'Không tìm thấy bài nộp của học sinh.' },
            { status: 404 }
          );
        }
        if (
          session &&
          submission.exam_assignments?.teacher_id &&
          submission.exam_assignments.teacher_id !== session.teacherId
        ) {
          return NextResponse.json(
            { error: 'Bạn không có quyền chấm bài nộp thuộc phòng thi của giáo viên khác.' },
            { status: 403 }
          );
        }
        const examId = submission.assigned_exam_id || submission.exam_assignments?.exam_id;
        if (!examId) {
          return NextResponse.json(
            { error: 'Không xác định được đề thi của bài nộp này.' },
            { status: 400 }
          );
        }
        questions = await listExamQuestionsNeon(examId);
        const neonExam =
          submission.exam_assignments?.pool_exams?.find((e) => e.id === examId) ||
          submission.exam_assignments?.exams;
        cloudExamSubject = typeof neonExam?.subject === 'string' ? neonExam.subject.trim() : '';
        cloudExamTitle = typeof neonExam?.title === 'string' ? neonExam.title.trim() : '';
        cloudExamDescription =
          typeof neonExam?.description === 'string' ? neonExam.description.trim() : '';
      } else {
        return NextResponse.json(
          { error: 'Chưa cấu hình cơ sở dữ liệu Cloud để truy vấn bài nộp.' },
          { status: 500 }
        );
      }
      const essayQuestions = questions.filter((q) => q.part === 'essay');
      const targetEssayQuestions = body.questionId
        ? essayQuestions.filter((q) => q.id === body.questionId)
        : essayQuestions;

      // Khi học sinh tự nộp bài (không có session giáo viên), ưu tiên lấy danh sách key của giáo viên sở hữu phòng thi
      if (effectiveGeminiKeys.length === 0 && !session && isNeonConfigured()) {
        const ownerTeacherId =
          submission.exam_assignments?.teacher_id || submission.teacher_id || '';
        if (ownerTeacherId) {
          effectiveTeacherId = ownerTeacherId;
          const ownerKeyInfo = await getTeacherGeminiKeysNeon(ownerTeacherId).catch(() => null);
          if (ownerKeyInfo?.apiKeys?.length) {
            effectiveGeminiKeys = ownerKeyInfo.apiKeys;
            effectiveGeminiKey = effectiveGeminiKeys[0] || '';
            allowSystemKeyFallback = allowSystemKeyFallback || ownerKeyInfo.allowSystemKeyFallback;
          } else if (
            ownerTeacherId !== ROOT_TEACHER_ID &&
            ownerKeyInfo &&
            !ownerKeyInfo.allowSystemKeyFallback
          ) {
            return NextResponse.json(
              {
                code: 'MISSING_TEACHER_GEMINI_KEY',
                error:
                  'Giáo viên sở hữu phòng thi chưa cấu hình Google Gemini API Key cá nhân để chấm tự luận AI.',
              },
              { status: 400 }
            );
          }
        }
      }

      const updatedEssayGrading: Record<string, EssayQuestionGrade> = {
        ...(submission.auto_score?.essay_grading || {}),
      };

      for (const eq of targetEssayQuestions) {
        const rubric = Array.isArray(eq.answer?.rubric) ? eq.answer.rubric : [];
        const rubricSum = rubric.reduce((acc, step) => acc + (Number(step.points) || 0), 0);
        const maxScore = rubricSum > 0 ? rubricSum : Number(eq.points) || 1;
        const imageUrls = Array.isArray(submission.essay_images?.[eq.id])
          ? submission.essay_images[eq.id]
          : [];

        if (imageUrls.length === 0) {
          updatedEssayGrading[eq.id] = {
            question_id: eq.id,
            question_number: eq.question_number,
            score: 0,
            max_score: maxScore,
            overall_comment: 'Học sinh chưa nộp ảnh bài làm cho câu hỏi này.',
            steps: [],
            graded_at: new Date().toISOString(),
          };
          continue;
        }

        const fetchedParts = await Promise.all(imageUrls.map((url) => fetchImageUrlAsPart(url)));
        const validImageParts = fetchedParts.filter((p): p is Part => p !== null);

        if (validImageParts.length === 0) {
          throw new GeminiApiError(
            `Không tải được ảnh bài làm từ Storage cho câu tự luận ${eq.question_number}.`,
            500
          );
        }

        updatedEssayGrading[eq.id] = await gradeEssayWithGemini({
          questionId: eq.id,
          questionNumber: eq.question_number,
          questionPrompt: eq.content?.prompt || '',
          subject:
            (typeof body.subject === 'string' && body.subject.trim()) ||
            cloudExamSubject ||
            undefined,
          examTitle:
            (typeof body.examTitle === 'string' && body.examTitle.trim()) ||
            cloudExamTitle ||
            undefined,
          examDescription:
            (typeof body.examDescription === 'string' && body.examDescription.trim()) ||
            cloudExamDescription ||
            undefined,
          solution: eq.answer?.solution || '',
          rubric,
          maxScore,
          imageParts: validImageParts,
          teacherId: effectiveTeacherId,
          apiKey: effectiveGeminiKey,
          apiKeys: effectiveGeminiKeys,
          allowSystemKeyFallback,
        });
      }

      const rawAutoScore = gradeObjectiveQuestions(
        questions,
        submission.mc_answers || {},
        submission.tf_answers || {},
        submission.short_answers || {},
        updatedEssayGrading
      );
      const recomputedAutoScore = preserveSubmissionAntiCheat(rawAutoScore, submission);

      const finalScore = computeFinalScore(recomputedAutoScore);

      let updatedSubmission: SubmissionRecord;
      if (supabase) {
        const { data: updatedRow, error: updateError } = await supabase
          .from('submissions')
          .update({
            auto_score: recomputedAutoScore,
            final_score: finalScore,
            status: 'graded',
          })
          .eq('id', submission.id)
          .select('*')
          .single();

        if (updateError || !updatedRow) {
          return NextResponse.json(
            { error: updateError?.message || 'Không thể cập nhật điểm.' },
            { status: 500 }
          );
        }
        updatedSubmission = updatedRow as SubmissionRecord;
      } else {
        updatedSubmission = await updateSubmissionScoreNeon(
          submission.id,
          {
            auto_score: recomputedAutoScore,
            final_score: finalScore,
            status: 'graded',
            tab_switch_count: recomputedAutoScore.tab_switch_count ?? 0,
            penalty_percent: recomputedAutoScore.penalty_percent ?? 0,
            violation_note: recomputedAutoScore.violation_note || null,
          },
          session?.teacherId
        );
      }

      return NextResponse.json({
        success: true,
        auto_score: recomputedAutoScore,
        final_score: finalScore,
        submission: updatedSubmission,
      });
    }

    // Trường hợp 2: Chấm danh sách câu trực tiếp (Local DB mode)
    if (Array.isArray(body.items) && body.items.length > 0) {
      const gradings: Record<string, EssayQuestionGrade> = {};

      for (let idx = 0; idx < body.items.length; idx += 1) {
        const item = body.items[idx];
        const rubric = Array.isArray(item.rubric) ? item.rubric : [];
        const maxScore =
          Number(item.maxScore) ||
          rubric.reduce((sum, r) => sum + (Number(r.points) || 0), 0) ||
          1;
        const urls = Array.isArray(item.imageUrls) ? item.imageUrls : [];
        const fetchedParts = await Promise.all(urls.map((u) => fetchImageUrlAsPart(u)));
        const validImageParts = fetchedParts.filter((p): p is Part => p !== null);

        gradings[item.questionId] = await gradeEssayWithGemini({
          questionId: item.questionId,
          questionNumber: Number(item.questionNumber) || idx + 1,
          questionPrompt: item.questionPrompt || '',
          subject:
            (typeof item.subject === 'string' && item.subject.trim()) ||
            (typeof body.subject === 'string' && body.subject.trim()) ||
            undefined,
          examTitle:
            typeof body.examTitle === 'string' && body.examTitle.trim()
              ? body.examTitle.trim()
              : undefined,
          examDescription:
            typeof body.examDescription === 'string' && body.examDescription.trim()
              ? body.examDescription.trim()
              : undefined,
          solution: item.solution || '',
          rubric,
          maxScore,
          imageParts: validImageParts,
          teacherId: effectiveTeacherId,
          apiKey: effectiveGeminiKey,
          apiKeys: effectiveGeminiKeys,
          allowSystemKeyFallback,
        });
      }

      return NextResponse.json({
        success: true,
        gradings,
      });
    }

    if (!body.questionPrompt || !Array.isArray(body.imageUrls) || body.imageUrls.length === 0) {
      return NextResponse.json(
        {
          error:
            'Thiếu thông tin chấm bài: cần submissionId hoặc (questionPrompt + imageUrls).',
        },
        { status: 400 }
      );
    }

    const fetchedParts = await Promise.all(
      body.imageUrls.map((url) => fetchImageUrlAsPart(url))
    );
    const validImageParts = fetchedParts.filter((p): p is Part => p !== null);

    if (validImageParts.length === 0) {
      return NextResponse.json(
        { error: 'Không thể tải được ảnh bài làm để gửi sang Gemini Vision.' },
        { status: 400 }
      );
    }

    const rubric = Array.isArray(body.rubric) ? body.rubric : [];
    const maxScore =
      Number(body.maxScore) ||
      rubric.reduce((sum, item) => sum + (Number(item.points) || 0), 0) ||
      1;

    const singleQId = body.questionId || 'direct';
    const grading = await gradeEssayWithGemini({
      questionId: singleQId,
      questionNumber: Number(body.questionNumber) || 1,
      questionPrompt: body.questionPrompt,
      subject:
        typeof body.subject === 'string' && body.subject.trim()
          ? body.subject.trim()
          : undefined,
      examTitle:
        typeof body.examTitle === 'string' && body.examTitle.trim()
          ? body.examTitle.trim()
          : undefined,
      examDescription:
        typeof body.examDescription === 'string' && body.examDescription.trim()
          ? body.examDescription.trim()
          : undefined,
      solution: body.solution || '',
      rubric,
      maxScore,
      imageParts: validImageParts,
      teacherId: effectiveTeacherId,
      apiKey: effectiveGeminiKey,
      apiKeys: effectiveGeminiKeys,
      allowSystemKeyFallback,
    });

    return NextResponse.json({
      success: true,
      grading,
    });
  } catch (error) {
    console.error('Lỗi /api/grade-essay:', error);
    const { status, body } = buildGeminiErrorPayload(
      error,
      'Không thể hoàn tất chấm tự luận bằng AI. Vui lòng thử lại.'
    );
    return NextResponse.json(body, { status });
  }
}
