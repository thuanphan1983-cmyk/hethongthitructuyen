'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Gift,
  Grid,
  HeartHandshake,
  Keyboard,
  Maximize2,
  Minimize2,
  Mountain,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trophy,
  UserCheck,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { gameSoundEffects } from '@/lib/gameSoundEffects';
import {
  INTERACTIVE_GAME_MODES,
  type InteractiveGamePackage,
  type InteractiveGameQuestion,
} from '@/lib/interactiveGames';

interface TeamScoreState {
  id: string;
  name: string;
  score: number;
  streak: number;
  colorClass: string;
}

const DEFAULT_TEAM_TEMPLATES = [
  { id: 't1', name: 'Đội Sao Vàng', colorClass: 'bg-amber-500 text-white' },
  { id: 't2', name: 'Đội Đại Dương', colorClass: 'bg-blue-600 text-white' },
  { id: 't3', name: 'Đội Rừng Xanh', colorClass: 'bg-emerald-600 text-white' },
  { id: 't4', name: 'Đội Ngân Hà', colorClass: 'bg-purple-600 text-white' },
];

interface GameClassroomPresenterProps {
  game: InteractiveGamePackage;
  onClose: () => void;
}

export function GameClassroomPresenter({ game, onClose }: GameClassroomPresenterProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const questions = game.questions;
  const totalQ = questions.length;

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(game.sound_enabled_default);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showVictoryModal, setShowVictoryModal] = useState(false);

  // Timer state
  const currentQuestion: InteractiveGameQuestion | undefined = questions[currentIdx];
  const initialSec = currentQuestion?.time_limit_seconds || game.seconds_per_question || 20;
  const [timeLeft, setTimeLeft] = useState(initialSec);
  const [timerRunning, setTimerRunning] = useState(false);

  // Rung chuông vàng state
  const [totalParticipants, setTotalParticipants] = useState(35);
  const [activeParticipants, setActiveParticipants] = useState(35);
  const [rescuedCount, setRescuedCount] = useState(0);

  // Đường lên đỉnh state (1-4 teams)
  const [teamCount, setTeamCount] = useState(game.mode === 'road_to_peak' ? 2 : 2);
  const [teams, setTeams] = useState<TeamScoreState[]>(() =>
    DEFAULT_TEAM_TEMPLATES.map((t) => ({ ...t, score: 0, streak: 0 }))
  );
  const [starTeamId, setStarTeamId] = useState<string | null>(null);

  // Lật mảnh ghép / Hộp quà state
  const [mysteryView, setMysteryView] = useState<'grid' | 'question'>(
    game.mode === 'mystery_boxes' ? 'grid' : 'question'
  );
  const [openedBoxIds, setOpenedBoxIds] = useState<Set<string>>(() => new Set());

  const modeMeta = useMemo(
    () => INTERACTIVE_GAME_MODES.find((m) => m.id === game.mode) || INTERACTIVE_GAME_MODES[0],
    [game.mode]
  );

  // Sync timer when changing question
  useEffect(() => {
    const sec = questions[currentIdx]?.time_limit_seconds || game.seconds_per_question || 20;
    setTimeLeft(sec);
    setTimerRunning(false);
    setSelectedChoice(null);
    setRevealed(false);
  }, [currentIdx, questions, game.seconds_per_question]);

  // Countdown tick (100% local, zero API calls)
  useEffect(() => {
    if (!timerRunning || timeLeft <= 0) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = prev - 1;
        if (next > 0 && next <= 5) {
          gameSoundEffects.tick(soundEnabled);
        }
        if (next <= 0) {
          setTimerRunning(false);
          gameSoundEffects.wrong(soundEnabled);
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [timerRunning, timeLeft, soundEnabled]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Bỏ qua nếu trình duyệt hạn chế API fullscreen
    }
  }, []);

  const handleRevealAnswer = useCallback(() => {
    if (!currentQuestion) return;
    setRevealed((prev) => {
      const next = !prev;
      if (next) {
        setTimerRunning(false);
        gameSoundEffects.reveal(soundEnabled);
        if (game.mode === 'mystery_boxes') {
          setOpenedBoxIds((old) => {
            const copy = new Set(old);
            copy.add(currentQuestion.id);
            return copy;
          });
        }
      }
      return next;
    });
  }, [currentQuestion, soundEnabled, game.mode]);

  const handleSelectOption = useCallback(
    (label: string) => {
      if (!currentQuestion) return;
      setSelectedChoice(label);
      setTimerRunning(false);
      setRevealed(true);
      const isRight = label.toUpperCase() === currentQuestion.correct_answer.toUpperCase();
      if (isRight) {
        gameSoundEffects.correct(soundEnabled);
      } else {
        gameSoundEffects.wrong(soundEnabled);
      }
      if (game.mode === 'mystery_boxes') {
        setOpenedBoxIds((old) => {
          const copy = new Set(old);
          copy.add(currentQuestion.id);
          return copy;
        });
      }
    },
    [currentQuestion, soundEnabled, game.mode]
  );

  const handleAwardTeam = (teamId: string, basePoints: number) => {
    const multiplier = starTeamId === teamId ? 2 : 1;
    const gained = basePoints * multiplier;
    setTeams((prev) =>
      prev.map((t) =>
        t.id === teamId
          ? {
              ...t,
              score: Math.max(0, t.score + gained),
              streak: gained > 0 ? t.streak + 1 : 0,
            }
          : t
      )
    );
    if (gained > 0) {
      gameSoundEffects.correct(soundEnabled);
    }
    if (starTeamId === teamId) {
      setStarTeamId(null);
    }
  };

  const handleOpenMysteryBox = (idx: number) => {
    gameSoundEffects.flip(soundEnabled);
    setCurrentIdx(idx);
    setMysteryView('question');
  };

  const goToNextQuestion = useCallback(() => {
    if (currentIdx + 1 < totalQ) {
      setCurrentIdx((p) => p + 1);
      if (game.mode === 'mystery_boxes') {
        setMysteryView('question');
      }
    } else {
      gameSoundEffects.victory(soundEnabled);
      setShowVictoryModal(true);
    }
  }, [currentIdx, totalQ, game.mode, soundEnabled]);

  const goToPrevQuestion = useCallback(() => {
    if (currentIdx > 0) {
      setCurrentIdx((p) => p - 1);
      if (game.mode === 'mystery_boxes') {
        setMysteryView('question');
      }
    }
  }, [currentIdx, game.mode]);

  const resetEntireGame = () => {
    setCurrentIdx(0);
    setSelectedChoice(null);
    setRevealed(false);
    setTimerRunning(false);
    setTimeLeft(questions[0]?.time_limit_seconds || game.seconds_per_question || 20);
    setActiveParticipants(totalParticipants);
    setRescuedCount(0);
    setTeams(DEFAULT_TEAM_TEMPLATES.map((t) => ({ ...t, score: 0, streak: 0 })));
    setStarTeamId(null);
    setOpenedBoxIds(new Set());
    setMysteryView(game.mode === 'mystery_boxes' ? 'grid' : 'question');
    setShowVictoryModal(false);
  };

  // Keyboard controls for smooth classroom presenter operation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        if (!document.fullscreenElement) {
          onClose();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToNextQuestion();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPrevQuestion();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (timeLeft > 0) setTimerRunning((p) => !p);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleRevealAnswer();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setSoundEnabled((p) => !p);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if ((e.key === 'g' || e.key === 'G') && game.mode === 'mystery_boxes') {
        e.preventDefault();
        setMysteryView((v) => (v === 'grid' ? 'question' : 'grid'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onClose,
    goToNextQuestion,
    goToPrevQuestion,
    handleRevealAnswer,
    toggleFullscreen,
    game.mode,
    timeLeft,
  ]);

  const activeTeams = teams.slice(0, teamCount);
  const maxTeamScore = Math.max(100, ...activeTeams.map((t) => t.score + 20));
  const timerPct = initialSec > 0 ? Math.max(0, Math.min(100, Math.round((timeLeft / initialSec) * 100))) : 0;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-gradient-to-br from-sky-50 via-white to-amber-50 text-slate-900 overflow-y-auto"
    >
      {/* Top Classroom Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur px-4 sm:px-6 py-3 shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${modeMeta.accentGradient} text-white shadow`}
            >
              {game.mode === 'golden_bell' ? (
                <BellRing className="h-6 w-6" />
              ) : game.mode === 'road_to_peak' ? (
                <Mountain className="h-6 w-6" />
              ) : (
                <Gift className="h-6 w-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
                  {modeMeta.name}
                </span>
                <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {game.subject} · Lớp {game.grade}
                </span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  Mã về nhà: {game.share_code}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate max-w-xl mt-0.5">
                {game.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Timer Widget */}
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-base font-extrabold transition-colors ${
                timeLeft === 0
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : timeLeft <= 5 && timerRunning
                  ? 'border-orange-300 bg-orange-50 text-orange-700 animate-pulse'
                  : 'border-blue-200 bg-blue-50 text-blue-800'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span className="w-9 text-center">{timeLeft}s</span>
              <button
                type="button"
                onClick={() => {
                  if (timeLeft === 0) {
                    setTimeLeft(initialSec);
                    setTimerRunning(true);
                  } else {
                    setTimerRunning((p) => !p);
                  }
                }}
                className="rounded-lg bg-white p-1.5 text-slate-700 shadow-sm hover:bg-slate-100"
                title="Bật / Tạm dừng đếm ngược (Phím Space)"
              >
                {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimeLeft(initialSec);
                }}
                className="rounded-lg bg-white p-1.5 text-slate-600 shadow-sm hover:bg-slate-100"
                title="Đặt lại đồng hồ"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {game.mode === 'mystery_boxes' && (
              <button
                type="button"
                onClick={() => setMysteryView((v) => (v === 'grid' ? 'question' : 'grid'))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Grid className="h-4 w-4" />
                <span>{mysteryView === 'grid' ? 'Mở câu hiện tại' : 'Bảng mảnh ghép (G)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundEnabled((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                soundEnabled
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-slate-100 text-slate-500'
              }`}
              title="Bật/Tắt hiệu ứng âm thanh (Phím M)"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              title="Toàn màn hình máy chiếu (Phím F)"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              <span className="hidden md:inline">{isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}</span>
            </button>

            <button
              type="button"
              onClick={resetEntireGame}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="hidden md:inline">Chơi lại</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
              <span>Thoát</span>
            </button>
          </div>
        </div>

        {/* Countdown progress strip */}
        <div className="mx-auto max-w-7xl mt-2.5 h-2 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              timeLeft <= 5 ? 'bg-red-500' : 'bg-gradient-to-r from-blue-500 to-indigo-600'
            }`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      </header>

      {/* Main Presenter Body */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 flex flex-col gap-5">
        {/* Mode-Specific Interactive Header Panel */}
        {game.mode === 'golden_bell' && (
          <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2">
                <Users className="h-5 w-5 text-amber-600" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                    Thí sinh trên sàn thi đấu
                  </p>
                  <p className="text-xl font-black text-amber-900">
                    {activeParticipants} / {totalParticipants} học sinh
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveParticipants((n) => Math.max(0, n - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                  -1 HS
                </button>
                <button
                  type="button"
                  onClick={() => setActiveParticipants((n) => Math.max(0, n - 5))}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  -5 HS
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveParticipants(totalParticipants);
                    setRescuedCount((c) => c + 1);
                    gameSoundEffects.victory(soundEnabled);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:opacity-95"
                >
                  <HeartHandshake className="h-3.5 w-3.5" />
                  Cứu trợ cả lớp {rescuedCount > 0 ? `(${rescuedCount})` : ''}
                </button>
                <label className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <span>Sĩ số:</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={totalParticipants}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(200, Number(e.target.value) || 35));
                      setTotalParticipants(val);
                      setActiveParticipants(val);
                    }}
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-center"
                  />
                </label>
              </div>
            </div>

            {/* Golden Bell Question Milestones */}
            <div className="flex flex-wrap items-center gap-1.5">
              {questions.map((q, idx) => {
                const isMilestone = (idx + 1) % 5 === 0 || idx === totalQ - 1;
                const done = idx < currentIdx;
                const active = idx === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-8 min-w-[32px] px-2 rounded-lg text-xs font-extrabold transition-all ${
                      active
                        ? 'bg-amber-500 text-white ring-2 ring-amber-300 scale-105'
                        : done
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : isMilestone
                        ? 'bg-orange-50 text-orange-700 border border-orange-300'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {idx === totalQ - 1 ? '🔔' : q.order}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {game.mode === 'road_to_peak' && (
          <section className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mountain className="h-5 w-5 text-indigo-600" />
                <span className="text-sm font-extrabold text-slate-900">
                  Bảng leo núi &amp; Chấm điểm đội chơi
                </span>
                {currentQuestion?.stage_type === 'speed_up' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 border border-orange-300 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                    <Zap className="h-3.5 w-3.5" /> Câu Tăng tốc (+{currentQuestion.points}đ)
                  </span>
                )}
                {currentQuestion?.stage_type === 'boss' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 text-xs font-bold text-purple-800">
                    <Trophy className="h-3.5 w-3.5" /> Chặng Về đích (+{currentQuestion.points}đ)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <span>Số đội:</span>
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTeamCount(n)}
                    className={`rounded-lg px-2.5 py-1 font-bold ${
                      teamCount === n
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {n === 1 ? 'Cá nhân' : `${n} đội`}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${teamCount >= 2 ? 'sm:grid-cols-2' : ''} ${teamCount >= 3 ? 'lg:grid-cols-4' : ''} gap-3`}>
              {activeTeams.map((team) => {
                const climbPct = Math.min(100, Math.round((team.score / maxTeamScore) * 100));
                const isStar = starTeamId === team.id;
                return (
                  <div
                    key={team.id}
                    className={`rounded-xl border p-3 transition-all ${
                      isStar ? 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-200' : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <input
                        type="text"
                        value={team.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTeams((prev) =>
                            prev.map((t) => (t.id === team.id ? { ...t, name: val } : t))
                          );
                        }}
                        className="w-full bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none focus:underline"
                      />
                      <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-0.5 text-base font-black text-indigo-700 shrink-0">
                        {team.score}đ
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden mb-2.5">
                      <div
                        className={`h-full transition-all duration-500 ${team.colorClass.split(' ')[0]}`}
                        style={{ width: `${Math.max(6, climbPct)}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAwardTeam(team.id, currentQuestion?.points || 10)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <Plus className="h-3 w-3" />+{currentQuestion?.points || 10}đ
                      </button>
                      <button
                        type="button"
                        onClick={() => setStarTeamId(isStar ? null : team.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold border ${
                          isStar
                            ? 'border-amber-400 bg-amber-400 text-slate-900'
                            : 'border-amber-300 bg-white text-amber-700 hover:bg-amber-50'
                        }`}
                        title="Đặt Ngôi sao hy vọng (nhân đôi điểm câu này)"
                      >
                        <Sparkles className="h-3 w-3" /> x2
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAwardTeam(team.id, -5)}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        -5đ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Mystery Boxes Grid Mode */}
        {game.mode === 'mystery_boxes' && mysteryView === 'grid' && (
          <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-md space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-slate-900">
                  Bảng Mảnh ghép &amp; Hộp quà Kiến thức
                </h3>
                <p className="text-sm text-slate-600">
                  Mời học sinh chọn một ô số để trả lời câu hỏi và nhận phần thưởng bí mật (Đã mở{' '}
                  <strong>
                    {openedBoxIds.size}/{totalQ}
                  </strong>{' '}
                  ô).
                </p>
              </div>
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-900">
                <span className="text-xs uppercase tracking-wide text-emerald-700 block">
                  Thông điệp mở khóa ({Math.round((openedBoxIds.size / Math.max(1, totalQ)) * 100)}%)
                </span>
                {openedBoxIds.size >= Math.max(1, Math.ceil(totalQ * 0.6)) ? (
                  <span>🏆 {game.secret_picture_caption}</span>
                ) : (
                  <span className="text-emerald-700/80">
                    Mở thêm mảnh ghép để giải mã thông điệp bài học...
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {questions.map((q, idx) => {
                const isOpened = openedBoxIds.has(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => handleOpenMysteryBox(idx)}
                    className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 p-5 min-h-[135px] transition-all text-center shadow-sm ${
                      isOpened
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-teal-300 bg-gradient-to-br from-emerald-500 to-teal-600 text-white hover:-translate-y-1 hover:shadow-lg'
                    }`}
                  >
                    {isOpened ? (
                      <>
                        <CheckCircle2 className="h-7 w-7 text-emerald-600 mb-1.5" />
                        <span className="text-xs font-bold uppercase text-emerald-700">
                          Ô số {q.order} · Đã mở
                        </span>
                        <span className="mt-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          🎁 {q.gift_reward || '+10đ'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Gift className="h-10 w-10 mb-2 group-hover:scale-110 transition-transform" />
                        <span className="text-xl font-black">Ô số {q.order}</span>
                        <span className="mt-1 text-xs font-semibold text-emerald-100">
                          Bấm để mở hộp quà
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Active Question Stage */}
        {(game.mode !== 'mystery_boxes' || mysteryView === 'question') && currentQuestion && (
          <section className="rounded-3xl border-2 border-slate-200 bg-white p-6 sm:p-8 shadow-lg space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-sm font-black text-white">
                  Câu {currentQuestion.order} / {totalQ}
                </span>
                <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                  +{currentQuestion.points} điểm
                </span>
                {currentQuestion.stage_type === 'speed_up' && (
                  <span className="inline-flex items-center gap-1 rounded-xl bg-orange-100 px-3 py-1.5 text-xs font-bold text-orange-800">
                    <Flame className="h-3.5 w-3.5" /> Tăng tốc
                  </span>
                )}
                {game.mode === 'mystery_boxes' && currentQuestion.gift_reward && (
                  <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                    <Gift className="h-3.5 w-3.5" /> Phần thưởng: {currentQuestion.gift_reward}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {game.mode === 'mystery_boxes' && (
                  <button
                    type="button"
                    onClick={() => setMysteryView('grid')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Grid className="h-4 w-4" />
                    Về lưới hộp quà
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRevealAnswer}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold shadow-sm transition-colors ${
                    revealed
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-amber-500 text-white hover:bg-amber-600'
                  }`}
                >
                  <Eye className="h-4 w-4" />
                  <span>{revealed ? 'Đang hiện đáp án (Enter)' : 'Hiện đáp án & Giải thích'}</span>
                </button>
              </div>
            </div>

            {/* Prompt */}
            <div className="text-xl sm:text-2xl leading-relaxed font-semibold text-slate-900">
              <MathRenderer content={currentQuestion.prompt} />
            </div>

            {/* Options Grid (Large high-contrast classroom cards) */}
            {currentQuestion.question_type === 'mc' && currentQuestion.options.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {currentQuestion.options.map((opt) => {
                  const isCorrectOpt =
                    opt.label.toUpperCase() === currentQuestion.correct_answer.toUpperCase();
                  const isPicked = selectedChoice === opt.label;
                  let cardCls =
                    'border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/70 text-slate-900';

                  if (revealed) {
                    if (isCorrectOpt) {
                      cardCls =
                        'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-300';
                    } else if (isPicked) {
                      cardCls = 'border-red-400 bg-red-50 text-red-900';
                    } else {
                      cardCls = 'border-slate-200 bg-slate-50/40 text-slate-400';
                    }
                  } else if (isPicked) {
                    cardCls = 'border-blue-500 bg-blue-50 ring-2 ring-blue-300';
                  }

                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleSelectOption(opt.label)}
                      className={`flex items-start gap-4 rounded-2xl border-2 p-5 text-left transition-all ${cardCls}`}
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-black ${
                          revealed && isCorrectOpt
                            ? 'bg-emerald-600 text-white'
                            : revealed && isPicked
                            ? 'bg-red-600 text-white'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <div className="text-lg sm:text-xl font-medium pt-1">
                        <MathRenderer content={opt.text} />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                {revealed ? (
                  <p className="text-2xl font-black text-emerald-700">
                    Đáp án chuẩn: {currentQuestion.correct_answer}
                  </p>
                ) : (
                  <p className="text-lg font-semibold text-slate-600">
                    Câu hỏi trả lời nhanh — bấm &ldquo;Hiện đáp án &amp; Giải thích&rdquo; hoặc phím Enter để công bố kết quả.
                  </p>
                )}
              </div>
            )}

            {/* Revealed Short Explanation */}
            {revealed && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 space-y-2 animate-fadeIn">
                <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
                  <UserCheck className="h-5 w-5" />
                  <span>
                    Đáp án đúng: {currentQuestion.correct_answer}
                  </span>
                </div>
                {currentQuestion.explanation && (
                  <div className="text-base sm:text-lg text-slate-800 leading-relaxed">
                    <MathRenderer content={currentQuestion.explanation} />
                  </div>
                )}
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={goToPrevQuestion}
                disabled={currentIdx === 0}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Câu trước</span>
              </button>

              <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
                <Keyboard className="h-4 w-4" />
                <span>
                  Phím tắt: <b>Space</b> Đồng hồ · <b>Enter</b> Hiện đáp án · <b>←/→</b> Chuyển câu ·{' '}
                  <b>M</b> Âm thanh · <b>F</b> Toàn màn hình
                </span>
              </div>

              <button
                type="button"
                onClick={goToNextQuestion}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-blue-700"
              >
                <span>{currentIdx + 1 < totalQ ? 'Câu tiếp theo' : 'Tổng kết vinh danh'}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Celebratory Finish Modal */}
      {showVictoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-7 text-center shadow-2xl space-y-5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg">
              <Award className="h-9 w-9" />
            </div>
            <div>
              <h3 className="text-2xl font-black text-slate-900">
                Hoàn thành Trò chơi!
              </h3>
              <p className="mt-1 text-sm text-slate-600">{game.title}</p>
            </div>

            {game.mode === 'golden_bell' && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
                🔔 Chúc mừng {activeParticipants}/{totalParticipants} thí sinh đã hoàn thành chặng Rung chuông vàng!
              </div>
            )}

            {game.mode === 'road_to_peak' && (
              <div className="space-y-2 text-left">
                {[...activeTeams]
                  .sort((a, b) => b.score - a.score)
                  .map((t, i) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5"
                    >
                      <span className="font-extrabold text-slate-900">
                        {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {t.name}
                      </span>
                      <span className="font-black text-indigo-700">{t.score} điểm</span>
                    </div>
                  ))}
              </div>
            )}

            {game.mode === 'mystery_boxes' && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
                🎁 Đã mở {openedBoxIds.size}/{totalQ} mảnh ghép · Thông điệp: {game.secret_picture_caption}
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={resetEntireGame}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                Chơi lại lượt mới
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
              >
                Đóng trình chiếu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
