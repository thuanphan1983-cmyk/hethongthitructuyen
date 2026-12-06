'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BellRing,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Gift,
  Grid,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Mountain,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { gameSoundEffects } from '@/lib/gameSoundEffects';
import {
  INTERACTIVE_GAME_MODES,
  computeMysteryGridDimensions,
  type InteractiveGameAttempt,
  type InteractiveGamePackage,
  type InteractiveGameStudentPass,
  type MysteryPicturePuzzle,
  type StudentPlayGamePackage,
  type StudentPlayGameQuestion,
} from '@/lib/interactiveGames';
import type { PublicGameHallOfFameEntry } from '@/lib/neonDb';

interface CheckFeedback {
  given: string;
  is_correct: boolean;
  correct_answer: string;
  explanation: string;
  points_earned: number;
}

interface ReviewQuestionItem {
  id: string;
  order: number;
  prompt: string;
  options: Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string }>;
  correct_answer: string;
  explanation: string;
  points: number;
}

export function GameHomeworkPlayer({
  code,
  initialPassCode = '',
}: {
  code: string;
  initialPassCode?: string;
}) {
  const [game, setGame] = useState<StudentPlayGamePackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Player & Individual Pass Code info
  const [passCode, setPassCode] = useState(initialPassCode);
  const [matchedPass, setMatchedPass] = useState<InteractiveGameStudentPass | null>(null);
  const [verifyingPass, setVerifyingPass] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'intro' | 'playing' | 'submitting' | 'finished'>('intro');

  // Playing state (100% local smooth animation + 1-shot answer check)
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mysteryView, setMysteryView] = useState<'grid' | 'question' | 'puzzle'>('grid');
  const [shortInput, setShortInput] = useState('');
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, CheckFeedback>>({});
  const [checkingQuestion, setCheckingQuestion] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timeLeft, setTimeLeft] = useState(20);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [streak, setStreak] = useState(0);
  const [liveScore, setLiveScore] = useState(0);

  // Golden Bell Elimination & Hall of Fame
  const [eliminatedAtQuestion, setEliminatedAtQuestion] = useState<number | null>(null);
  const [hallOfFame, setHallOfFame] = useState<PublicGameHallOfFameEntry[]>([]);
  const submittedOnceRef = useRef(false);

  // Mystery Picture final question (+50 pts)
  const [puzzleAnswer, setPuzzleAnswer] = useState('');
  const [puzzleFeedback, setPuzzleFeedback] = useState<{
    is_correct: boolean;
    correct_answer: string;
    explanation: string;
    points_earned: number;
  } | null>(null);
  const [checkingPuzzle, setCheckingPuzzle] = useState(false);

  // Result state
  const [attemptResult, setAttemptResult] = useState<InteractiveGameAttempt | null>(null);
  const [reviewQuestions, setReviewQuestions] = useState<ReviewQuestionItem[]>([]);
  const [mysteryPictureReview, setMysteryPictureReview] = useState<MysteryPicturePuzzle | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadGame = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const qs = new URLSearchParams({ code });
        if (initialPassCode) qs.set('p', initialPassCode);
        const res = await fetch(`/api/games/play?${qs.toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          game?: StudentPlayGamePackage;
          matchedPass?: InteractiveGameStudentPass;
          hallOfFame?: PublicGameHallOfFameEntry[];
          error?: string;
        };
        if (!active) return;

        if (res.ok && data.game) {
          setGame(data.game);
          setSoundEnabled(data.game.sound_enabled_default !== false);
          setMysteryView(data.game.mode === 'mystery_boxes' ? 'grid' : 'question');
          if (data.matchedPass) {
            setMatchedPass(data.matchedPass);
            setPassCode(data.matchedPass.code);
            setStudentName(data.matchedPass.student_name);
            if (data.matchedPass.class_name) setClassName(data.matchedPass.class_name);
          }
          if (Array.isArray(data.hallOfFame)) {
            setHallOfFame(data.hallOfFame);
          }
        } else {
          // LocalStorage fallback nếu giáo viên dùng chế độ offline không có Neon DB
          let localMatched: StudentPlayGamePackage | null = null;
          let localMatchedPass: InteractiveGameStudentPass | null = null;
          try {
            const rawLocal = window.localStorage.getItem('exam_system_local_games_v1');
            if (rawLocal) {
              const list = JSON.parse(rawLocal) as InteractiveGamePackage[];
              const found = list.find(
                (g) =>
                  g.id === code ||
                  g.share_code.toUpperCase() === code.trim().toUpperCase()
              );
              if (found) {
                localMatched = {
                  id: found.id,
                  share_code: found.share_code,
                  title: found.title,
                  description: found.description,
                  subject: found.subject,
                  grade: found.grade,
                  lesson_name: found.lesson_name,
                  mode: found.mode,
                  seconds_per_question: found.seconds_per_question,
                  homework_enabled: found.homework_enabled,
                  homework_deadline: found.homework_deadline ?? null,
                  allow_retry: found.allow_retry,
                  sound_enabled_default: found.sound_enabled_default,
                  secret_picture_caption: found.secret_picture_caption,
                  golden_bell_elimination: found.golden_bell_elimination,
                  require_pass_code: found.require_pass_code,
                  has_student_passes: (found.student_passes?.length || 0) > 0,
                  ...(found.mystery_picture
                    ? {
                        mystery_picture: {
                          title: found.mystery_picture.title,
                          image_url: found.mystery_picture.image_url,
                          prompt: found.mystery_picture.prompt,
                          options: found.mystery_picture.options,
                          bonus_points: found.mystery_picture.bonus_points,
                        },
                      }
                    : {}),
                  questions: found.questions,
                };
                if (initialPassCode && found.student_passes) {
                  localMatchedPass =
                    found.student_passes.find(
                      (p) => p.code.toUpperCase() === initialPassCode.toUpperCase()
                    ) || null;
                }
              }
            }
          } catch {
            // ignore
          }
          if (localMatched) {
            setGame(localMatched);
            setSoundEnabled(localMatched.sound_enabled_default !== false);
            setMysteryView(localMatched.mode === 'mystery_boxes' ? 'grid' : 'question');
            if (localMatchedPass) {
              setMatchedPass(localMatchedPass);
              setPassCode(localMatchedPass.code);
              setStudentName(localMatchedPass.student_name);
              if (localMatchedPass.class_name) setClassName(localMatchedPass.class_name);
            }
          } else {
            setLoadError(data.error || 'Không tìm thấy trò chơi tương tác.');
          }
        }
      } catch {
        if (active) {
          setLoadError('Không thể kết nối máy chủ để tải trò chơi.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadGame();
    return () => {
      active = false;
    };
  }, [code, initialPassCode]);

  const currentQuestion: StudentPlayGameQuestion | undefined = game?.questions[currentIdx];
  const currentFeedback = currentQuestion ? feedbackMap[currentQuestion.id] : undefined;
  const isGoldenBellElimination =
    game?.mode === 'golden_bell' && game?.golden_bell_elimination !== false;

  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;
    if (currentFeedback || eliminatedAtQuestion !== null) return;
    if (game?.mode === 'mystery_boxes' && mysteryView !== 'question') return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (isGoldenBellElimination) {
            setEliminatedAtQuestion((old) => old ?? currentQuestion.order);
            gameSoundEffects.wrong(soundEnabled);
          }
          return 0;
        }
        if (prev <= 6) gameSoundEffects.tick(soundEnabled);
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    phase,
    currentQuestion,
    currentFeedback,
    eliminatedAtQuestion,
    game?.mode,
    mysteryView,
    soundEnabled,
    isGoldenBellElimination,
  ]);

  const modeMeta = useMemo(
    () =>
      INTERACTIVE_GAME_MODES.find((m) => m.id === (game?.mode || 'golden_bell')) ||
      INTERACTIVE_GAME_MODES[0],
    [game?.mode]
  );

  const handleVerifyPassCode = async (rawInput?: string): Promise<InteractiveGameStudentPass | null> => {
    if (!game) return null;
    const clean = (rawInput ?? passCode).trim().toUpperCase();
    if (!clean) {
      setFormError('Vui lòng nhập mã vào thi cá nhân được thầy/cô gửi qua Zalo lớp.');
      return null;
    }
    setVerifyingPass(true);
    setFormError(null);
    try {
      const res = await fetch('/api/games/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_pass',
          code: game.share_code || game.id,
          passCode: clean,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        matchedPass?: InteractiveGameStudentPass;
        error?: string;
      };
      if (res.ok && data.success && data.matchedPass) {
        setMatchedPass(data.matchedPass);
        setPassCode(data.matchedPass.code);
        setStudentName(data.matchedPass.student_name);
        if (data.matchedPass.class_name) setClassName(data.matchedPass.class_name);
        return data.matchedPass;
      }
      setFormError(
        data.error || 'Mã vào thi cá nhân chưa chính xác. Em hãy kiểm tra lại mã gửi trên Zalo.'
      );
      return null;
    } finally {
      setVerifyingPass(false);
    }
  };

  const handleStartGame = async (e: React.FormEvent) => {
    e.preventDefault();
    let effectiveName = studentName.trim();
    if (game?.has_student_passes && passCode.trim() && (!matchedPass || matchedPass.code !== passCode.trim().toUpperCase())) {
      const verified = await handleVerifyPassCode(passCode);
      if (!verified) return;
      effectiveName = verified.student_name;
    } else if (game?.require_pass_code && !matchedPass) {
      setFormError('Trò chơi này yêu cầu nhập đúng Mã vào thi cá nhân thầy/cô phát qua Zalo lớp.');
      return;
    }

    if (!effectiveName) {
      setFormError(
        game?.mode === 'mystery_boxes'
          ? 'Vui lòng nhập Tên Nhóm hoặc Họ và tên trước khi bắt đầu.'
          : 'Vui lòng nhập họ và tên của em trước khi bắt đầu.'
      );
      return;
    }
    setFormError(null);
    submittedOnceRef.current = false;
    setCurrentIdx(0);
    setAnswersMap({});
    setFeedbackMap({});
    setEliminatedAtQuestion(null);
    setPuzzleAnswer('');
    setPuzzleFeedback(null);
    setMysteryPictureReview(null);
    setStreak(0);
    setLiveScore(0);
    setShortInput('');
    setAttemptResult(null);
    setReviewQuestions([]);
    setStartedAtMs(Date.now());
    if (game?.questions[0]) {
      setTimeLeft(game.questions[0].time_limit_seconds || game.seconds_per_question || 20);
    }
    setMysteryView(game?.mode === 'mystery_boxes' ? 'grid' : 'question');
    setPhase('playing');
    gameSoundEffects.flip(soundEnabled);
  };

  const handleFinishAndSubmit = async (
    finalAnswers: Record<string, string>,
    elimQuestion: number | null = eliminatedAtQuestion,
    finalPuzzleAns = puzzleAnswer,
    silentBackground = false
  ) => {
    if (!game) return;
    if (submittedOnceRef.current) {
      if (!silentBackground) {
        setPhase('finished');
      }
      return;
    }
    submittedOnceRef.current = true;
    if (!silentBackground) {
      setPhase('submitting');
    }
    setSubmitError(null);
    const durationSec = startedAtMs > 0 ? Math.max(1, Math.round((Date.now() - startedAtMs) / 1000)) : 0;

    try {
      const res = await fetch('/api/games/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          code: game.share_code || game.id,
          passCode: matchedPass?.code || passCode.trim() || undefined,
          studentName: studentName.trim(),
          className: className.trim(),
          modePlayed: game.mode,
          answers: finalAnswers,
          puzzleAnswer: finalPuzzleAns || undefined,
          eliminatedAtQuestion: elimQuestion ?? undefined,
          durationSeconds: durationSec,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        attempt?: InteractiveGameAttempt;
        hallOfFame?: PublicGameHallOfFameEntry[];
        reviewQuestions?: ReviewQuestionItem[];
        mysteryPictureReview?: MysteryPicturePuzzle;
        error?: string;
      };
      if (res.ok && data.success && data.attempt) {
        setAttemptResult(data.attempt);
        if (Array.isArray(data.hallOfFame)) setHallOfFame(data.hallOfFame);
        setReviewQuestions(data.reviewQuestions || []);
        if (data.mysteryPictureReview) setMysteryPictureReview(data.mysteryPictureReview);
        if (!silentBackground) {
          setPhase('finished');
          if (!elimQuestion || data.attempt.is_champion) {
            gameSoundEffects.victory(soundEnabled);
          }
        }
      } else {
        submittedOnceRef.current = false;
        if (!silentBackground) {
          setSubmitError(data.error || 'Chưa lưu được điểm lên máy chủ.');
          setPhase('finished');
        }
      }
    } catch {
      submittedOnceRef.current = false;
      if (!silentBackground) {
        setSubmitError('Lỗi kết nối khi lưu bài làm.');
        setPhase('finished');
      }
    }
  };

  const handleAnswerQuestion = async (answerVal: string) => {
    if (
      !game ||
      !currentQuestion ||
      feedbackMap[currentQuestion.id] ||
      checkingQuestion ||
      eliminatedAtQuestion !== null
    ) {
      return;
    }
    const cleanAns = answerVal.trim();
    if (!cleanAns) return;

    setCheckingQuestion(true);
    const nextAnswersMap = { ...answersMap, [currentQuestion.id]: cleanAns };
    setAnswersMap(nextAnswersMap);

    try {
      const res = await fetch('/api/games/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_question',
          code: game.share_code || game.id,
          questionId: currentQuestion.id,
          answer: cleanAns,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        is_correct?: boolean;
        correct_answer?: string;
        explanation?: string;
        points_earned?: number;
      };

      let fb: CheckFeedback;
      if (res.ok && data.success) {
        fb = {
          given: cleanAns,
          is_correct: Boolean(data.is_correct),
          correct_answer: data.correct_answer || '',
          explanation: data.explanation || '',
          points_earned: Number(data.points_earned) || 0,
        };
      } else {
        const rawFull = currentQuestion as StudentPlayGameQuestion & {
          correct_answer?: string;
          explanation?: string;
        };
        const isOk =
          rawFull.correct_answer !== undefined &&
          cleanAns.toUpperCase() === rawFull.correct_answer.toUpperCase();
        fb = {
          given: cleanAns,
          is_correct: isOk,
          correct_answer: rawFull.correct_answer || 'A',
          explanation: rawFull.explanation || '',
          points_earned: isOk ? currentQuestion.points : 0,
        };
      }

      setFeedbackMap((prev) => ({ ...prev, [currentQuestion.id]: fb }));
      if (fb.is_correct) {
        setStreak((s) => s + 1);
        setLiveScore((s) => s + fb.points_earned);
        gameSoundEffects.correct(soundEnabled);
      } else {
        setStreak(0);
        gameSoundEffects.wrong(soundEnabled);
        if (isGoldenBellElimination) {
          setEliminatedAtQuestion(currentQuestion.order);
          // Ghi nhận ngay lập tức lên Bảng Vinh Danh lớp theo câu bị loại
          void handleFinishAndSubmit(nextAnswersMap, currentQuestion.order, '', true);
        }
      }
    } finally {
      setCheckingQuestion(false);
    }
  };

  const handleAnswerPictureQuestion = async (choice: 'A' | 'B' | 'C' | 'D') => {
    if (!game || puzzleFeedback || checkingPuzzle) return;
    setCheckingPuzzle(true);
    setPuzzleAnswer(choice);
    try {
      const res = await fetch('/api/games/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_picture_question',
          code: game.share_code || game.id,
          answer: choice,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        is_correct?: boolean;
        correct_answer?: string;
        explanation?: string;
        points_earned?: number;
      };
      if (res.ok && data.success) {
        const pts = Number(data.points_earned) || 0;
        setPuzzleFeedback({
          is_correct: Boolean(data.is_correct),
          correct_answer: data.correct_answer || 'A',
          explanation: data.explanation || '',
          points_earned: pts,
        });
        if (data.is_correct) {
          setLiveScore((s) => s + pts);
          gameSoundEffects.victory(soundEnabled);
        } else {
          gameSoundEffects.wrong(soundEnabled);
        }
      }
    } finally {
      setCheckingPuzzle(false);
    }
  };

  const handleMoveAfterAnswer = () => {
    if (!game) return;
    setShortInput('');

    if (isGoldenBellElimination && eliminatedAtQuestion !== null) {
      if (attemptResult) {
        setPhase('finished');
      } else {
        void handleFinishAndSubmit(answersMap, eliminatedAtQuestion);
      }
      return;
    }

    if (game.mode === 'mystery_boxes') {
      const answeredCount = Object.keys(feedbackMap).length;
      if (answeredCount >= game.questions.length) {
        if (game.mystery_picture) {
          setMysteryView('puzzle');
        } else {
          void handleFinishAndSubmit(answersMap);
        }
      } else {
        setMysteryView('grid');
      }
      return;
    }

    if (currentIdx + 1 < game.questions.length) {
      const nextIdx = currentIdx + 1;
      setCurrentIdx(nextIdx);
      setTimeLeft(
        game.questions[nextIdx]?.time_limit_seconds || game.seconds_per_question || 20
      );
    } else {
      void handleFinishAndSubmit(answersMap, null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-amber-50 flex items-center justify-center p-6">
        <div className="rounded-2xl border border-slate-200 bg-white px-8 py-7 text-center shadow-sm space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Đang tải trò chơi tương tác...</p>
        </div>
      </div>
    );
  }

  if (loadError || !game) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-amber-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-7 text-center shadow-sm space-y-4">
          <XCircle className="h-10 w-10 text-red-500 mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">Không mở được trò chơi</h1>
          <p className="text-sm text-slate-600">{loadError || 'Liên kết không hợp lệ.'}</p>
          <Link
            href="/play"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            Nhập lại mã trò chơi khác
          </Link>
        </div>
      </div>
    );
  }

  const answeredCount = Object.keys(feedbackMap).length;
  const totalQ = game.questions.length;
  const progressPct = totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-amber-50 flex flex-col">
      {/* Clean Student Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-4xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${modeMeta.accentGradient} text-white shadow-sm`}
            >
              {game.mode === 'golden_bell' ? (
                <BellRing className="h-5 w-5" />
              ) : game.mode === 'road_to_peak' ? (
                <Mountain className="h-5 w-5" />
              ) : (
                <Gift className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {modeMeta.name} · {game.subject} {game.grade}
              </p>
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 line-clamp-1">
                {game.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {phase === 'playing' && (
              <div className="flex items-center gap-2 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-extrabold text-indigo-800">
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                <span>{liveScore} điểm</span>
                {streak >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-orange-600">
                    <Flame className="h-3.5 w-3.5" /> x{streak}
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => setSoundEnabled((p) => !p)}
              className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 hover:bg-slate-100"
              title="Bật / tắt âm thanh"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-6 sm:py-8">
        {/* 1. Entry Screen */}
        {phase === 'intro' && (
          <form
            onSubmit={handleStartGame}
            className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-md space-y-6"
          >
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-bold text-blue-700">
                Mã trò chơi: {game.share_code}
              </span>
              <h2 className="text-2xl font-black text-slate-900">{game.title}</h2>
              {game.description && (
                <p className="text-sm text-slate-600 leading-relaxed">{game.description}</p>
              )}
              <div className="flex flex-wrap justify-center gap-2 pt-2 text-xs font-semibold text-slate-700">
                <span className="rounded-lg bg-slate-100 px-3 py-1.5">
                  🎮 Mô típ: <b>{modeMeta.name}</b>
                </span>
                <span className="rounded-lg bg-slate-100 px-3 py-1.5">
                  ❓ Số câu: <b>{totalQ} câu</b>
                </span>
                <span className="rounded-lg bg-slate-100 px-3 py-1.5">
                  ⏱️ Thời gian/câu: <b>{game.seconds_per_question}s</b>
                </span>
              </div>
            </div>

            <div className="space-y-4 border-t border-slate-100 pt-5">
              {game.has_student_passes && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
                  <label className="block text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-amber-600" />
                    <span>
                      Mã vào thi cá nhân (Thầy/cô gửi qua Zalo lớp){' '}
                      {game.require_pass_code && <span className="text-red-500">*</span>}
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={passCode}
                      onChange={(e) => {
                        setPassCode(e.target.value.toUpperCase());
                        if (matchedPass && matchedPass.code !== e.target.value.toUpperCase()) {
                          setMatchedPass(null);
                        }
                      }}
                      placeholder="Nhập mã riêng của em (VD: 01AB3K)"
                      className="flex-1 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-sm font-mono font-bold uppercase focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={verifyingPass || !passCode.trim()}
                      onClick={() => handleVerifyPassCode()}
                      className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      {verifyingPass ? '...' : 'Xác nhận mã'}
                    </button>
                  </div>
                  {matchedPass && (
                    <p className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Đã xác nhận thí sinh: {matchedPass.student_name}
                        {matchedPass.class_name ? ` · Lớp ${matchedPass.class_name}` : ''}
                      </span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {game.mode === 'mystery_boxes'
                    ? 'Tên Nhóm hoặc Họ và tên học sinh'
                    : 'Họ và tên học sinh'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  readOnly={Boolean(matchedPass)}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder={
                    game.mode === 'mystery_boxes'
                      ? 'Ví dụ: Nhóm 1 (hoặc Nguyễn Minh Anh)'
                      : 'Ví dụ: Nguyễn Minh Anh'
                  }
                  className={`w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none ${
                    matchedPass ? 'bg-slate-100 text-slate-700' : ''
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Lớp (tùy chọn)
                </label>
                <input
                  type="text"
                  value={className}
                  readOnly={Boolean(matchedPass && matchedPass.class_name)}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Ví dụ: 11A1"
                  className={`w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none ${
                    matchedPass && matchedPass.class_name ? 'bg-slate-100 text-slate-700' : ''
                  }`}
                />
              </div>

              {isGoldenBellElimination && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                  🔔 <b>Luật thi Rung Chuông Vàng:</b> Làm đúng được đi tiếp; trả lời sai (hoặc hết giờ) ở câu nào sẽ <b>bị loại ngay ở câu đó</b>. Trụ đến câu cuối cùng sẽ được <b>Vinh Danh</b>!
                </div>
              )}

              {formError && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={verifyingPass}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${modeMeta.accentGradient} px-6 py-3.5 text-base font-black text-white shadow-md hover:opacity-95 transition-opacity disabled:opacity-60`}
              >
                <Play className="h-5 w-5" />
                <span>Bắt đầu thử thách</span>
              </button>
            </div>
          </form>
        )}

        {/* 2. Gameplay */}
        {phase === 'playing' && (
          <div className="space-y-5">
            {/* Progress / Climber Header */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
                <span>
                  {game.mode === 'road_to_peak'
                    ? `🏔️ Leo đỉnh kiến thức: Đã hoàn thành ${answeredCount}/${totalQ} chặng`
                    : game.mode === 'mystery_boxes'
                    ? `🎁 Đã mở ${answeredCount}/${totalQ} hộp quà`
                    : `🔔 Chặng ${currentIdx + 1}/${totalQ}`}
                </span>
                {(!currentFeedback && (game.mode !== 'mystery_boxes' || mysteryView === 'question')) && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono font-extrabold ${
                      timeLeft <= 5
                        ? 'bg-red-100 text-red-700 animate-pulse'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {timeLeft}s
                  </span>
                )}
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 bg-gradient-to-r ${modeMeta.accentGradient}`}
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>

            {/* Mystery Boxes Secret Picture Grid */}
            {game.mode === 'mystery_boxes' && mysteryView === 'grid' && (() => {
              const gridDims = computeMysteryGridDimensions(totalQ);
              const pic = game.mystery_picture;
              const revealedPieceCount = Object.values(feedbackMap).filter((f) => f.is_correct).length;
              const allBoxesAnswered = totalQ > 0 && answeredCount >= totalQ;

              return (
                <div className="rounded-3xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-md space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-extrabold text-slate-900">
                        Mở ô số lộ Hình ảnh Bí mật (Đúng +10đ &amp; lộ ảnh · Sai giữ che ảnh)
                      </p>
                      <p className="text-xs text-slate-600">
                        Đã trả lời <b>{answeredCount}/{totalQ}</b> ô · Lộ <b>{revealedPieceCount}</b> mảnh ảnh · Điểm nhóm hiện tại:{' '}
                        <b className="text-emerald-700">{liveScore}đ</b>
                      </p>
                    </div>
                    {allBoxesAnswered && pic && (
                      <button
                        type="button"
                        onClick={() => setMysteryView('puzzle')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2 text-xs font-black text-white shadow hover:opacity-95"
                      >
                        <ImageIcon className="h-4 w-4" />
                        <span>Trả lời câu hỏi Hình ảnh (+{pic.bonus_points}đ)!</span>
                      </button>
                    )}
                  </div>

                  {pic ? (
                    <div className="relative mx-auto w-full max-w-3xl aspect-[16/10] rounded-2xl overflow-hidden border-2 border-emerald-300 bg-slate-950 shadow-lg">
                      <img
                        src={pic.image_url}
                        alt={pic.title || 'Hình ảnh bí mật'}
                        className="w-full h-full object-cover select-none"
                      />
                      <div
                        className="absolute inset-0 grid gap-1 p-1"
                        style={{
                          gridTemplateColumns: `repeat(${gridDims.cols}, minmax(0, 1fr))`,
                          gridTemplateRows: `repeat(${gridDims.rows}, minmax(0, 1fr))`,
                        }}
                      >
                        {game.questions.map((q, idx) => {
                          const fb = feedbackMap[q.id];
                          if (fb?.is_correct) {
                            // Answered right -> Tile disappears to show underlying image part
                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-white/25 bg-transparent pointer-events-none"
                                title={`Ô ${q.order}: Đã trả lời đúng (+${fb.points_earned}đ)`}
                              />
                            );
                          }
                          if (fb && !fb.is_correct) {
                            // Answered wrong -> Tile stays opaque/locked so underlying image cannot be seen
                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-red-300/70 bg-slate-800 text-red-200 flex flex-col items-center justify-center p-1 text-center shadow-inner"
                              >
                                <Lock className="h-5 w-5 text-red-400 mb-0.5" />
                                <span className="text-xs font-black">Ô {q.order}</span>
                                <span className="text-[10px] text-red-300">Sai · Bị che</span>
                              </div>
                            );
                          }
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => {
                                gameSoundEffects.flip(soundEnabled);
                                setCurrentIdx(idx);
                                setTimeLeft(q.time_limit_seconds || game.seconds_per_question || 20);
                                setMysteryView('question');
                              }}
                              className="rounded-xl border-2 border-emerald-200/80 bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex flex-col items-center justify-center p-1 hover:brightness-110 transition-all shadow"
                            >
                              <span className="text-xl sm:text-2xl font-black">{q.order}</span>
                              <span className="text-[10px] font-bold text-emerald-100">+{q.points}đ</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                      {game.questions.map((q, idx) => {
                        const fb = feedbackMap[q.id];
                        return (
                          <button
                            key={q.id}
                            type="button"
                            disabled={Boolean(fb)}
                            onClick={() => {
                              gameSoundEffects.flip(soundEnabled);
                              setCurrentIdx(idx);
                              setTimeLeft(q.time_limit_seconds || game.seconds_per_question || 20);
                              setMysteryView('question');
                            }}
                            className={`rounded-2xl border-2 p-4 min-h-[110px] flex flex-col items-center justify-center text-center transition-all ${
                              fb
                                ? fb.is_correct
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-red-200 bg-red-50 text-red-900'
                                : 'border-teal-300 bg-gradient-to-br from-emerald-500 to-teal-600 text-white hover:-translate-y-0.5 shadow-sm'
                            }`}
                          >
                            <Gift className="h-7 w-7 mb-1.5" />
                            <span className="text-base font-black">Ô số {q.order}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Mystery Boxes Final Picture Question (+50 pts, 4 options A/B/C/D) */}
            {game.mode === 'mystery_boxes' && mysteryView === 'puzzle' && game.mystery_picture && (() => {
              const pic = game.mystery_picture;
              const gridDims = computeMysteryGridDimensions(totalQ);
              return (
                <div className="rounded-3xl border-2 border-amber-300 bg-white p-6 shadow-md space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-1.5 text-xs font-black text-white">
                      <ImageIcon className="h-4 w-4" />
                      Câu hỏi Hình ảnh Bí mật (+{pic.bonus_points} điểm nhóm)
                    </span>
                    <button
                      type="button"
                      onClick={() => setMysteryView('grid')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Grid className="h-3.5 w-3.5" />
                      Xem lại lưới ảnh
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                    <div className="md:col-span-5">
                      <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden border-2 border-amber-300 bg-slate-950 shadow">
                        <img
                          src={pic.image_url}
                          alt={pic.title || 'Hình ảnh bí mật'}
                          className="w-full h-full object-cover"
                        />
                        {!puzzleFeedback && (
                          <div
                            className="absolute inset-0 grid gap-0.5 p-0.5"
                            style={{
                              gridTemplateColumns: `repeat(${gridDims.cols}, minmax(0, 1fr))`,
                              gridTemplateRows: `repeat(${gridDims.rows}, minmax(0, 1fr))`,
                            }}
                          >
                            {game.questions.map((q) => {
                              const fb = feedbackMap[q.id];
                              if (fb?.is_correct) {
                                return <div key={q.id} className="bg-transparent" />;
                              }
                              return (
                                <div
                                  key={q.id}
                                  className="flex items-center justify-center rounded bg-slate-900/95 text-red-300 text-xs font-bold"
                                >
                                  ✖ {q.order}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-7 space-y-3">
                      <div className="text-base sm:text-lg font-extrabold text-slate-900">
                        <MathRenderer content={pic.prompt} />
                      </div>
                      <div className="grid grid-cols-1 gap-2.5">
                        {pic.options.map((opt) => {
                          const isPicked = puzzleAnswer === opt.label;
                          const isRightOpt =
                            puzzleFeedback &&
                            puzzleFeedback.correct_answer.toUpperCase() === opt.label;
                          let cls =
                            'border-slate-200 bg-slate-50/70 hover:border-amber-400 hover:bg-amber-50 text-slate-900';
                          if (puzzleFeedback) {
                            if (isRightOpt) {
                              cls =
                                'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200';
                            } else if (isPicked) {
                              cls = 'border-red-400 bg-red-50 text-red-900';
                            } else {
                              cls = 'border-slate-200 bg-slate-50/40 text-slate-400';
                            }
                          }
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              disabled={Boolean(puzzleFeedback) || checkingPuzzle}
                              onClick={() => handleAnswerPictureQuestion(opt.label)}
                              className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all ${cls}`}
                            >
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-black ${
                                  puzzleFeedback && isRightOpt
                                    ? 'bg-emerald-600 text-white'
                                    : puzzleFeedback && isPicked
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-500 text-white'
                                }`}
                              >
                                {opt.label}
                              </span>
                              <span className="text-sm sm:text-base font-semibold">
                                <MathRenderer content={opt.text} />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {puzzleFeedback && (
                        <div
                          className={`rounded-2xl border p-4 space-y-2 ${
                            puzzleFeedback.is_correct
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                              : 'border-red-200 bg-red-50 text-red-950'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-black">
                              {puzzleFeedback.is_correct
                                ? `🎉 Tuyệt vời! Trả lời đúng hình ảnh (+${puzzleFeedback.points_earned} điểm)!`
                                : `Chưa chính xác! Đáp án đúng là ${puzzleFeedback.correct_answer}.`}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleFinishAndSubmit(answersMap, null, puzzleAnswer)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                            >
                              <span>Hoàn thành &amp; Lưu điểm nhóm</span>
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                          {puzzleFeedback.explanation && (
                            <p className="text-xs text-slate-700 pt-1 border-t border-black/10">
                              {puzzleFeedback.explanation}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Question Card */}
            {(game.mode !== 'mystery_boxes' || mysteryView === 'question') && currentQuestion && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-md space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-xl bg-blue-600 px-3 py-1 text-xs font-black text-white">
                      Câu {currentQuestion.order}
                    </span>
                    <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                      {currentQuestion.points} điểm
                    </span>
                    {currentQuestion.stage_type === 'speed_up' && (
                      <span className="rounded-xl bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-800">
                        ⚡ Tăng tốc
                      </span>
                    )}
                  </div>
                  {game.mode === 'mystery_boxes' && (
                    <button
                      type="button"
                      onClick={() => setMysteryView('grid')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Grid className="h-3.5 w-3.5" />
                      Bảng hộp quà
                    </button>
                  )}
                </div>

                <div className="text-lg sm:text-xl font-semibold text-slate-900 leading-relaxed">
                  <MathRenderer content={currentQuestion.prompt} />
                </div>

                {currentQuestion.question_type === 'mc' && currentQuestion.options.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentQuestion.options.map((opt) => {
                      const fb = currentFeedback;
                      const isPicked = answersMap[currentQuestion.id] === opt.label;
                      const isRightOpt = fb && fb.correct_answer.toUpperCase() === opt.label;

                      let cls =
                        'border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50 text-slate-900';
                      if (fb) {
                        if (isRightOpt) {
                          cls = 'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200';
                        } else if (isPicked && !fb.is_correct) {
                          cls = 'border-red-400 bg-red-50 text-red-900';
                        } else {
                          cls = 'border-slate-200 bg-slate-50/40 text-slate-400';
                        }
                      }

                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={
                            Boolean(fb) || checkingQuestion || eliminatedAtQuestion !== null
                          }
                          onClick={() => handleAnswerQuestion(opt.label)}
                          className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all ${cls}`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-black ${
                              fb && isRightOpt
                                ? 'bg-emerald-600 text-white'
                                : fb && isPicked
                                ? 'bg-red-600 text-white'
                                : 'bg-blue-600 text-white'
                            }`}
                          >
                            {opt.label}
                          </span>
                          <div className="text-base font-medium pt-0.5">
                            <MathRenderer content={opt.text} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={shortInput}
                      disabled={Boolean(currentFeedback) || eliminatedAtQuestion !== null}
                      onChange={(e) => setShortInput(e.target.value)}
                      placeholder="Nhập đáp án của em..."
                      className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        Boolean(currentFeedback) ||
                        eliminatedAtQuestion !== null ||
                        checkingQuestion ||
                        !shortInput.trim()
                      }
                      onClick={() => handleAnswerQuestion(shortInput)}
                      className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Kiểm tra
                    </button>
                  </div>
                )}

                {(currentFeedback || eliminatedAtQuestion !== null) && (
                  <div
                    className={`rounded-2xl border p-4 space-y-2 ${
                      currentFeedback?.is_correct && eliminatedAtQuestion === null
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-red-300 bg-red-50 text-red-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-extrabold flex items-center gap-1.5">
                        {currentFeedback?.is_correct && eliminatedAtQuestion === null ? (
                          <>
                            <Sparkles className="h-4 w-4 text-emerald-600" />
                            <span>
                              Chính xác! +{currentFeedback.points_earned} điểm
                              {game.mode === 'mystery_boxes' ? ' · Đã mở lộ ô ảnh!' : ''}
                            </span>
                          </>
                        ) : isGoldenBellElimination ? (
                          <>
                            <XCircle className="h-5 w-5 text-red-600 shrink-0" />
                            <span>
                              🔔 EM ĐÃ BỊ LOẠI Ở CÂU {eliminatedAtQuestion || currentQuestion.order}!
                              {currentFeedback ? ` Đáp án đúng là: ${currentFeedback.correct_answer}` : ' (Hết giờ)'}
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 text-red-600" />
                            <span>
                              Chưa chính xác{game.mode === 'mystery_boxes' ? ' · Ô này vẫn che hình ảnh' : ''} · Đáp án đúng là:{' '}
                              {currentFeedback?.correct_answer}
                            </span>
                          </>
                        )}
                      </p>

                      <button
                        type="button"
                        onClick={handleMoveAfterAnswer}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <span>
                          {isGoldenBellElimination && eliminatedAtQuestion !== null
                            ? 'Xem kết quả & Bảng Vinh Danh lớp'
                            : game.mode === 'mystery_boxes'
                            ? answeredCount >= totalQ
                              ? 'Mở câu hỏi Hình ảnh (+50đ)'
                              : 'Về lưới ô số xem ảnh'
                            : currentIdx + 1 < totalQ
                            ? 'Câu tiếp theo'
                            : isGoldenBellElimination
                            ? '🏆 Về đích & Nhận Vinh Danh'
                            : 'Hoàn thành & Lưu điểm'}
                        </span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    {currentFeedback?.explanation && (
                      <div className="text-sm leading-relaxed pt-1 border-t border-black/10">
                        <MathRenderer content={currentFeedback.explanation} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. Submitting */}
        {phase === 'submitting' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Đang tổng hợp &amp; lưu kết quả trò chơi...</p>
          </div>
        )}

        {/* 4. Finished Summary */}
        {phase === 'finished' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-emerald-200 bg-white p-7 text-center shadow-md space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow">
                <Award className="h-9 w-9" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-slate-900">
                  {attemptResult?.is_champion
                    ? '🏆 VINH DANH RUNG CHUÔNG VÀNG!'
                    : attemptResult?.eliminated_at_question
                    ? `🔔 Em đã dừng bước tại Câu ${attemptResult.eliminated_at_question}`
                    : 'Hoàn thành bài tập trò chơi!'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {attemptResult?.is_champion
                    ? `Chúc mừng ${studentName} đã trả lời đúng xuất sắc đến câu cuối cùng (${totalQ}/${totalQ} câu)!`
                    : `Học sinh / Nhóm: ${studentName}${className ? ` · Lớp ${className}` : ''}`}
                </p>
              </div>

              {submitError && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800">
                  {submitError}
                </p>
              )}

              <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto pt-2">
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-blue-700">Tổng điểm</p>
                  <p className="text-2xl font-black text-blue-900">
                    {attemptResult?.score ?? liveScore}/{attemptResult?.max_score ?? totalQ * 10}
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-emerald-700">Số câu đúng</p>
                  <p className="text-2xl font-black text-emerald-900">
                    {attemptResult?.correct_count ??
                      Object.values(feedbackMap).filter((f) => f.is_correct).length}
                    /{totalQ}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-slate-600">Thời gian</p>
                  <p className="text-2xl font-black text-slate-900">
                    {attemptResult?.duration_seconds ?? 0}s
                  </p>
                </div>
              </div>

              {game.mode === 'mystery_boxes' && (mysteryPictureReview || game.mystery_picture) && (() => {
                const picRev = mysteryPictureReview || game.mystery_picture!;
                return (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-left space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-black text-emerald-950">
                        🖼️ Hình ảnh bí mật: {picRev.title || game.secret_picture_caption}
                      </span>
                      {attemptResult?.puzzle_is_correct !== undefined && (
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-extrabold ${
                            attemptResult.puzzle_is_correct
                              ? 'bg-emerald-600 text-white'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {attemptResult.puzzle_is_correct
                            ? `Đoán đúng hình (+${attemptResult.puzzle_points_earned || picRev.bonus_points}đ)`
                            : 'Chưa đoán đúng hình'}
                        </span>
                      )}
                    </div>
                    <img
                      src={picRev.image_url}
                      alt={picRev.title || 'Hình ảnh bí mật'}
                      className="w-full max-w-md mx-auto aspect-[16/10] object-cover rounded-xl border border-emerald-300 shadow-sm"
                    />
                    {mysteryPictureReview && (
                      <div className="text-xs text-slate-700 space-y-1">
                        <p className="font-bold text-emerald-800">
                          Đáp án hình ảnh: {mysteryPictureReview.correct_answer}.{' '}
                          {mysteryPictureReview.options.find(
                            (o) => o.label === mysteryPictureReview.correct_answer
                          )?.text || ''}
                        </p>
                        {mysteryPictureReview.explanation && (
                          <p>{mysteryPictureReview.explanation}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Golden Bell Public Hall of Fame */}
              {game.mode === 'golden_bell' && hallOfFame.length > 0 && (() => {
                const champions = hallOfFame.filter((e) => e.is_champion);
                return (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-left space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-amber-950 flex items-center gap-1.5">
                        <Trophy className="h-4 w-4 text-amber-600" />
                        <span>Bảng Vinh Danh Rung Chuông Vàng Lớp ({champions.length} Quán quân)</span>
                      </h3>
                      <span className="text-xs font-bold text-amber-800">
                        {hallOfFame.length} thí sinh đã thi
                      </span>
                    </div>
                    {champions.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {champions.map((ch, idx) => (
                          <span
                            key={ch.id}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-black text-amber-950 shadow-xs"
                          >
                            🏆 #{idx + 1} {ch.student_name}
                            {ch.class_name ? ` (${ch.class_name})` : ''} · {ch.duration_seconds}s
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs font-semibold text-amber-900">
                        Chưa có thí sinh nào trụ đến câu cuối cùng ({totalQ}/{totalQ} câu).
                      </p>
                    )}
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-amber-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 bg-slate-50 text-slate-600">
                            <th className="py-1.5 px-2.5">#</th>
                            <th className="py-1.5 px-2.5">Học sinh</th>
                            <th className="py-1.5 px-2.5">Kết quả</th>
                            <th className="py-1.5 px-2.5">Điểm</th>
                          </tr>
                        </thead>
                        <tbody>
                          {hallOfFame.slice(0, 20).map((item, i) => (
                            <tr key={item.id} className="border-b border-slate-50">
                              <td className="py-1.5 px-2.5 font-bold text-slate-400">{i + 1}</td>
                              <td className="py-1.5 px-2.5 font-bold text-slate-800">
                                {item.student_name}
                                {item.class_name ? ` (${item.class_name})` : ''}
                              </td>
                              <td className="py-1.5 px-2.5">
                                {item.is_champion ? (
                                  <span className="font-black text-amber-700">🏆 Về đích</span>
                                ) : item.eliminated_at_question ? (
                                  <span className="text-red-600 font-semibold">
                                    Loại Câu {item.eliminated_at_question}
                                  </span>
                                ) : (
                                  <span>{item.correct_count}/{item.total_questions}</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 font-black text-blue-700">{item.score}đ</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {game.allow_retry && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setPhase('intro')}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Chơi lại lượt mới
                  </button>
                </div>
              )}
            </div>

            {reviewQuestions.length > 0 && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h3 className="text-base font-extrabold text-slate-900">
                  Xem lại đáp án &amp; Lời giải chi tiết
                </h3>
                <div className="space-y-3">
                  {reviewQuestions.map((rq) => {
                    const ans = attemptResult?.answers?.[rq.id];
                    const fb = feedbackMap[rq.id];
                    const isOk = ans?.is_correct ?? fb?.is_correct ?? false;
                    const given = ans?.answer || fb?.given || '(Chưa chọn)';
                    return (
                      <div
                        key={rq.id}
                        className={`rounded-2xl border p-4 space-y-2 ${
                          isOk ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-800">
                            Câu {rq.order}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              isOk
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {isOk ? `Đúng (+${rq.points}đ)` : `Sai · Chọn ${given}`}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900">
                          <MathRenderer content={rq.prompt} />
                        </div>
                        <p className="text-xs font-bold text-emerald-700">
                          Đáp án đúng: {rq.correct_answer}
                        </p>
                        {rq.explanation && (
                          <div className="text-xs text-slate-700">
                            <MathRenderer content={rq.explanation} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
