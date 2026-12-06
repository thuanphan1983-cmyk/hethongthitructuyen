import { NextRequest, NextResponse } from 'next/server';
import {
  checkSingleGameQuestionAnswer,
  gradeInteractiveGameAttempt,
  sanitizeGameForStudentPlay,
  type InteractiveGameMode,
} from '@/lib/interactiveGames';
import { isNeonConfigured } from '@/lib/neon';
import {
  getInteractiveGameByIdNeon,
  submitInteractiveGameAttemptNeon,
} from '@/lib/neonDb';
import { ROOT_TEACHER_ID } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get('code')?.trim() || '';
    if (!code) {
      return NextResponse.json({ error: 'Thiếu mã trò chơi hoặc liên kết bài tập.' }, { status: 400 });
    }

    if (!isNeonConfigured()) {
      return NextResponse.json(
        { error: 'Máy chủ chưa cấu hình cơ sở dữ liệu Neon Postgres.' },
        { status: 503 }
      );
    }

    const game = await getInteractiveGameByIdNeon(code);
    if (!game) {
      return NextResponse.json(
        { error: 'Không tìm thấy trò chơi tương tác với mã này. Hãy kiểm tra lại mã thầy cô gửi.' },
        { status: 404 }
      );
    }

    if (!game.homework_enabled) {
      return NextResponse.json(
        { error: 'Giáo viên đã tạm khóa nhận bài tập về nhà cho trò chơi này.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      game: sanitizeGameForStudentPlay(game),
    });
  } catch (err: unknown) {
    console.error('Lỗi GET /api/games/play:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể tải dữ liệu trò chơi.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'check_question' | 'submit';
      code?: string;
      questionId?: string;
      answer?: string;
      studentName?: string;
      className?: string;
      modePlayed?: InteractiveGameMode;
      answers?: Record<string, string>;
      durationSeconds?: number;
    };

    const code = (body.code || '').trim();
    if (!code) {
      return NextResponse.json({ error: 'Thiếu mã trò chơi.' }, { status: 400 });
    }

    if (!isNeonConfigured()) {
      return NextResponse.json(
        { error: 'Máy chủ chưa cấu hình cơ sở dữ liệu.' },
        { status: 503 }
      );
    }

    const game = await getInteractiveGameByIdNeon(code);
    if (!game) {
      return NextResponse.json({ error: 'Không tìm thấy trò chơi.' }, { status: 404 });
    }
    if (!game.homework_enabled) {
      return NextResponse.json(
        { error: 'Giáo viên đã khóa bài tập trò chơi này.' },
        { status: 403 }
      );
    }

    if (body.action === 'check_question') {
      const q = game.questions.find((item) => item.id === body.questionId);
      if (!q) {
        return NextResponse.json({ error: 'Không tìm thấy câu hỏi.' }, { status: 404 });
      }
      const isCorrect = checkSingleGameQuestionAnswer(q, String(body.answer || ''));
      return NextResponse.json({
        success: true,
        is_correct: isCorrect,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        points_earned: isCorrect ? q.points : 0,
      });
    }

    // action === 'submit'
    const studentName = String(body.studentName || '').trim();
    if (!studentName) {
      return NextResponse.json(
        { error: 'Vui lòng nhập họ và tên học sinh trước khi nộp kết quả.' },
        { status: 400 }
      );
    }

    const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds) || 0));
    const graded = gradeInteractiveGameAttempt(game, body.answers || {}, durationSeconds);
    const attempt = await submitInteractiveGameAttemptNeon({
      gameId: game.id,
      shareCode: game.share_code,
      teacherId: game.teacher_id || ROOT_TEACHER_ID,
      studentName,
      className: String(body.className || '').trim(),
      modePlayed: body.modePlayed || game.mode,
      score: graded.score,
      maxScore: graded.max_score,
      correctCount: graded.correct_count,
      totalQuestions: graded.total_questions,
      durationSeconds,
      answers: graded.answers,
    });

    return NextResponse.json({
      success: true,
      attempt,
      reviewQuestions: game.questions.map((q) => ({
        id: q.id,
        order: q.order,
        prompt: q.prompt,
        options: q.options,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        points: q.points,
      })),
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/games/play:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể chấm & lưu kết quả trò chơi.' },
      { status: 500 }
    );
  }
}
