import { NextRequest, NextResponse } from 'next/server';
import {
  checkSingleGameQuestionAnswer,
  extractMcChoiceLetter,
  gradeInteractiveGameAttempt,
  sanitizeGameForStudentPlay,
  type InteractiveGameMode,
} from '@/lib/interactiveGames';
import { isNeonConfigured } from '@/lib/neon';
import {
  findInteractiveGameAttemptByPassCodeNeon,
  getInteractiveGameByIdNeon,
  listPublicGameHallOfFameNeon,
  submitInteractiveGameAttemptNeon,
} from '@/lib/neonDb';
import { ROOT_TEACHER_ID } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get('code')?.trim() || '';
    const passCode = request.nextUrl.searchParams.get('p')?.trim().toUpperCase() || '';
    const includeHallOfFame = request.nextUrl.searchParams.get('hallOfFame') === '1';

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

    const matchedPass =
      passCode && Array.isArray(game.student_passes)
        ? game.student_passes.find((item) => item.code.toUpperCase() === passCode) || null
        : null;

    const [existingAttempt, hallOfFame] = await Promise.all([
      matchedPass ? findInteractiveGameAttemptByPassCodeNeon(game.id, matchedPass.code) : Promise.resolve(null),
      includeHallOfFame || game.mode === 'golden_bell'
        ? listPublicGameHallOfFameNeon(game.id, 60)
        : Promise.resolve([]),
    ]);

    return NextResponse.json({
      success: true,
      game: sanitizeGameForStudentPlay(game),
      ...(matchedPass ? { matchedPass } : {}),
      ...(existingAttempt ? { existingAttempt } : {}),
      ...(hallOfFame.length > 0 ? { hallOfFame } : {}),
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
      action?: 'check_question' | 'check_picture_question' | 'verify_pass' | 'submit';
      code?: string;
      questionId?: string;
      answer?: string;
      passCode?: string;
      studentName?: string;
      className?: string;
      modePlayed?: InteractiveGameMode;
      answers?: Record<string, string>;
      puzzleAnswer?: string;
      eliminatedAtQuestion?: number | null;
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

    if (body.action === 'verify_pass') {
      const cleanPass = String(body.passCode || '').trim().toUpperCase();
      if (!cleanPass) {
        return NextResponse.json(
          { error: 'Vui lòng nhập mã vào thi cá nhân được thầy/cô gửi qua Zalo lớp.' },
          { status: 400 }
        );
      }
      const matched =
        game.student_passes?.find((p) => p.code.toUpperCase() === cleanPass) || null;
      if (!matched) {
        return NextResponse.json(
          {
            error:
              'Mã vào thi cá nhân không khớp với danh sách lớp. Vui lòng kiểm tra lại đúng mã của em.',
          },
          { status: 404 }
        );
      }
      const existingAttempt = await findInteractiveGameAttemptByPassCodeNeon(game.id, matched.code);
      return NextResponse.json({
        success: true,
        matchedPass: matched,
        ...(existingAttempt ? { existingAttempt } : {}),
      });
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

    if (body.action === 'check_picture_question') {
      const pic = game.mystery_picture;
      if (!pic) {
        return NextResponse.json(
          { error: 'Trò chơi này chưa cấu hình câu hỏi hình ảnh bí mật.' },
          { status: 404 }
        );
      }
      const given = extractMcChoiceLetter(body.answer || '');
      const isCorrect = Boolean(given && given === pic.correct_answer.toUpperCase());
      const bonusPts = Math.max(10, Number(pic.bonus_points) || 50);
      return NextResponse.json({
        success: true,
        is_correct: isCorrect,
        correct_answer: pic.correct_answer,
        explanation: pic.explanation,
        points_earned: isCorrect ? bonusPts : 0,
      });
    }

    // action === 'submit'
    const cleanPass = String(body.passCode || '').trim().toUpperCase();
    const matchedPass =
      cleanPass && Array.isArray(game.student_passes)
        ? game.student_passes.find((p) => p.code.toUpperCase() === cleanPass) || null
        : null;

    if (game.require_pass_code && (game.student_passes?.length || 0) > 0 && !matchedPass) {
      return NextResponse.json(
        { error: 'Yêu cầu nhập đúng mã vào thi cá nhân hợp lệ trước khi nộp kết quả.' },
        { status: 400 }
      );
    }

    const studentName = matchedPass?.student_name || String(body.studentName || '').trim();
    const className = matchedPass?.class_name || String(body.className || '').trim();
    if (!studentName) {
      return NextResponse.json(
        { error: 'Vui lòng nhập họ và tên học sinh trước khi nộp kết quả.' },
        { status: 400 }
      );
    }

    const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds) || 0));
    const graded = gradeInteractiveGameAttempt(game, body.answers || {}, durationSeconds, {
      puzzleAnswer: body.puzzleAnswer,
      eliminatedAtQuestion: body.eliminatedAtQuestion,
    });
    const attempt = await submitInteractiveGameAttemptNeon({
      gameId: game.id,
      shareCode: game.share_code,
      teacherId: game.teacher_id || ROOT_TEACHER_ID,
      studentName,
      className,
      passCode: matchedPass?.code || cleanPass || undefined,
      modePlayed: body.modePlayed || game.mode,
      score: graded.score,
      maxScore: graded.max_score,
      correctCount: graded.correct_count,
      totalQuestions: graded.total_questions,
      eliminatedAtQuestion: graded.eliminated_at_question,
      isChampion: graded.is_champion,
      puzzleAnswer: graded.puzzle_answer,
      puzzleIsCorrect: graded.puzzle_is_correct,
      puzzlePointsEarned: graded.puzzle_points_earned,
      durationSeconds,
      answers: graded.answers,
    });

    const hallOfFame = await listPublicGameHallOfFameNeon(game.id, 60);

    return NextResponse.json({
      success: true,
      attempt,
      hallOfFame,
      reviewQuestions: game.questions.map((q) => ({
        id: q.id,
        order: q.order,
        prompt: q.prompt,
        options: q.options,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        points: q.points,
      })),
      ...(game.mystery_picture
        ? {
            mysteryPictureReview: {
              title: game.mystery_picture.title,
              image_url: game.mystery_picture.image_url,
              prompt: game.mystery_picture.prompt,
              options: game.mystery_picture.options,
              correct_answer: game.mystery_picture.correct_answer,
              explanation: game.mystery_picture.explanation,
              bonus_points: game.mystery_picture.bonus_points,
            },
          }
        : {}),
    });
  } catch (err: unknown) {
    console.error('Lỗi POST /api/games/play:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể chấm & lưu kết quả trò chơi.' },
      { status: 500 }
    );
  }
}
