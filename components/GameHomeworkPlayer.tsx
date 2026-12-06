'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
  Loader2,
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
  type InteractiveGameAttempt,
  type InteractiveGamePackage,
  type StudentPlayGamePackage,
  type StudentPlayGameQuestion,
} from '@/lib/interactiveGames';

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

export function GameHomeworkPlayer({ code }: { code: string }) {
  const [game, setGame] = useState<StudentPlayGamePackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Player info
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'intro' | 'playing' | 'submitting' | 'finished'>('intro');

  // Playing state (100% local smooth animation + 1-shot answer check)
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mysteryView, setMysteryView] = useState<'grid' | 'question'>('grid');
  const [shortInput, setShortInput] = useState('');
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, CheckFeedback>>({});
  const [checkingQuestion, setCheckingQuestion] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timeLeft, setTimeLeft] = useState(20);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [streak, setStreak] = useState(0);
  const [liveScore, setLiveScore] = useState(0);

  // Result state
  const [attemptResult, setAttemptResult] = useState<InteractiveGameAttempt | null>(null);
  const [reviewQuestions, setReviewQuestions] = useState<ReviewQuestionItem[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadGame = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/games/play?code=${encodeURIComponent(code)}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          game?: StudentPlayGamePackage;
          error?: string;
        };
        if (!active) return;

        if (res.ok && data.game) {
          setGame(data.game);
          setSoundEnabled(data.game.sound_enabled_default !== false);
          setMysteryView(data.game.mode === 'mystery_boxes' ? 'grid' : 'question');
        } else {
          // LocalStorage fallback nếu giáo viên dùng chế độ offline không có Neon DB
          let localMatched: StudentPlayGamePackage | null = null;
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
                  questions: found.questions,
                };
              }
            }
          } catch {
            // ignore
          }
          if (localMatched) {
            setGame(localMatched);
            setSoundEnabled(localMatched.sound_enabled_default !== false);
            setMysteryView(localMatched.mode === 'mystery_boxes' ? 'grid' : 'question');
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
  }, [code]);

  const currentQuestion: StudentPlayGameQuestion | undefined = game?.questions[currentIdx];
  const currentFeedback = currentQuestion ? feedbackMap[currentQuestion.id] : undefined;

  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;
    if (currentFeedback) return;
    if (game?.mode === 'mystery_boxes' && mysteryView === 'grid') return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) return 0;
        if (prev <= 6) gameSoundEffects.tick(soundEnabled);
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, currentQuestion, currentFeedback, game?.mode, mysteryView, soundEnabled]);

  const modeMeta = useMemo(
    () =>
      INTERACTIVE_GAME_MODES.find((m) => m.id === (game?.mode || 'golden_bell')) ||
      INTERACTIVE_GAME_MODES[0],
    [game?.mode]
  );

  const handleStartGame = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      setFormError('Vui lòng nhập họ và tên của em trước khi bắt đầu.');
      return;
    }
    setFormError(null);
    setCurrentIdx(0);
    setAnswersMap({});
    setFeedbackMap({});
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

  const handleAnswerQuestion = async (answerVal: string) => {
    if (!game || !currentQuestion || feedbackMap[currentQuestion.id] || checkingQuestion) return;
    const cleanAns = answerVal.trim();
    if (!cleanAns) return;

    setCheckingQuestion(true);
    setAnswersMap((prev) => ({ ...prev, [currentQuestion.id]: cleanAns }));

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
        // Fallback offline check if question came from localStorage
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
      }
    } finally {
      setCheckingQuestion(false);
    }
  };

  const handleFinishAndSubmit = async (finalAnswers: Record<string, string>) => {
    if (!game) return;
    setPhase('submitting');
    setSubmitError(null);
    const durationSec = startedAtMs > 0 ? Math.max(1, Math.round((Date.now() - startedAtMs) / 1000)) : 0;

    try {
      const res = await fetch('/api/games/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          code: game.share_code || game.id,
          studentName: studentName.trim(),
          className: className.trim(),
          modePlayed: game.mode,
          answers: finalAnswers,
          durationSeconds: durationSec,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        attempt?: InteractiveGameAttempt;
        reviewQuestions?: ReviewQuestionItem[];
        error?: string;
      };
      if (res.ok && data.success && data.attempt) {
        setAttemptResult(data.attempt);
        setReviewQuestions(data.reviewQuestions || []);
        setPhase('finished');
        gameSoundEffects.victory(soundEnabled);
      } else {
        setSubmitError(data.error || 'Chưa lưu được điểm lên máy chủ.');
        setPhase('finished');
      }
    } catch {
      setSubmitError('Lỗi kết nối khi lưu bài làm.');
      setPhase('finished');
    }
  };

  const handleMoveAfterAnswer = () => {
    if (!game) return;
    setShortInput('');

    if (game.mode === 'mystery_boxes') {
      const answeredCount = Object.keys(feedbackMap).length;
      if (answeredCount >= game.questions.length) {
        handleFinishAndSubmit(answersMap);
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
      handleFinishAndSubmit(answersMap);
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
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Họ và tên học sinh <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Minh Anh"
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Lớp (tùy chọn)
                </label>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Ví dụ: 11A1"
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none"
                />
              </div>

              {formError && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${modeMeta.accentGradient} px-6 py-3.5 text-base font-black text-white shadow-md hover:opacity-95 transition-opacity`}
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

            {/* Mystery Boxes Selection Grid */}
            {game.mode === 'mystery_boxes' && mysteryView === 'grid' && (
              <div className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-md space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-800">
                    Chọn một hộp quà bất kỳ để trả lời và mở khóa phần thưởng:
                  </p>
                  {answeredCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleFinishAndSubmit(answersMap)}
                      className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Nộp bài ({answeredCount}/{totalQ})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {game.questions.map((q, idx) => {
                    const fb = feedbackMap[q.id];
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
                        className={`rounded-2xl border-2 p-4 min-h-[110px] flex flex-col items-center justify-center text-center transition-all ${
                          fb
                            ? fb.is_correct
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-red-200 bg-red-50 text-red-900'
                            : 'border-teal-300 bg-gradient-to-br from-emerald-500 to-teal-600 text-white hover:-translate-y-0.5 shadow-sm'
                        }`}
                      >
                        {fb ? (
                          <>
                            {fb.is_correct ? (
                              <CheckCircle2 className="h-6 w-6 text-emerald-600 mb-1" />
                            ) : (
                              <XCircle className="h-6 w-6 text-red-500 mb-1" />
                            )}
                            <span className="text-xs font-extrabold">Ô số {q.order}</span>
                            <span className="text-[11px] font-semibold mt-0.5">
                              {fb.is_correct ? `🎁 ${q.gift_reward || `+${q.points}đ`}` : 'Đã trả lời'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Gift className="h-7 w-7 mb-1.5" />
                            <span className="text-base font-black">Hộp quà {q.order}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
                          disabled={Boolean(fb) || checkingQuestion}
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
                      disabled={Boolean(currentFeedback)}
                      onChange={(e) => setShortInput(e.target.value)}
                      placeholder="Nhập đáp án của em..."
                      className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={Boolean(currentFeedback) || checkingQuestion || !shortInput.trim()}
                      onClick={() => handleAnswerQuestion(shortInput)}
                      className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Kiểm tra
                    </button>
                  </div>
                )}

                {currentFeedback && (
                  <div
                    className={`rounded-2xl border p-4 space-y-2 ${
                      currentFeedback.is_correct
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-red-200 bg-red-50 text-red-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-extrabold flex items-center gap-1.5">
                        {currentFeedback.is_correct ? (
                          <>
                            <Sparkles className="h-4 w-4 text-emerald-600" />
                            <span>
                              Chính xác! +{currentFeedback.points_earned} điểm
                              {game.mode === 'mystery_boxes' && currentQuestion.gift_reward
                                ? ` · 🎁 ${currentQuestion.gift_reward}`
                                : ''}
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 text-red-600" />
                            <span>Chưa chính xác · Đáp án đúng là: {currentFeedback.correct_answer}</span>
                          </>
                        )}
                      </p>

                      <button
                        type="button"
                        onClick={handleMoveAfterAnswer}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <span>
                          {game.mode === 'mystery_boxes'
                            ? answeredCount >= totalQ
                              ? 'Hoàn thành & Xem điểm'
                              : 'Chọn hộp quà khác'
                            : currentIdx + 1 < totalQ
                            ? 'Câu tiếp theo'
                            : 'Hoàn thành & Lưu điểm'}
                        </span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    {currentFeedback.explanation && (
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
                  Hoàn thành bài tập trò chơi!
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Học sinh: <b>{studentName}</b>
                  {className ? ` · Lớp ${className}` : ''}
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

              {game.mode === 'mystery_boxes' && game.secret_picture_caption && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900">
                  🏆 Thông điệp mở khóa: {game.secret_picture_caption}
                </div>
              )}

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
