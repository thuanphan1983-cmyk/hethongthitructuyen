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
  Image as ImageIcon,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Mountain,
  Pause,
  Play,
  Plus,
  RefreshCw,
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
  computeMysteryGridDimensions,
  normalizeMysteryPicturePuzzle,
  type InteractiveGamePackage,
  type InteractiveGameQuestion,
} from '@/lib/interactiveGames';
import type { PublicGameHallOfFameEntry } from '@/lib/neonDb';

interface TeamScoreState {
  id: string;
  name: string;
  score: number;
  streak: number;
  colorClass: string;
}

const DEFAULT_TEAM_TEMPLATES = [
  { id: 't1', name: 'Nhóm 1', colorClass: 'bg-amber-500 text-white' },
  { id: 't2', name: 'Nhóm 2', colorClass: 'bg-blue-600 text-white' },
  { id: 't3', name: 'Nhóm 3', colorClass: 'bg-emerald-600 text-white' },
  { id: 't4', name: 'Nhóm 4', colorClass: 'bg-purple-600 text-white' },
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

  // Rung chuông vàng state + Bảng Vinh Danh Live từ link Zalo
  const [totalParticipants, setTotalParticipants] = useState(
    Math.max(1, game.student_passes?.length || 35)
  );
  const [activeParticipants, setActiveParticipants] = useState(
    Math.max(1, game.student_passes?.length || 35)
  );
  const [rescuedCount, setRescuedCount] = useState(0);
  const [showHallOfFameModal, setShowHallOfFameModal] = useState(false);
  const [hallOfFameList, setHallOfFameList] = useState<PublicGameHallOfFameEntry[]>([]);
  const [loadingHallOfFame, setLoadingHallOfFame] = useState(false);

  // Đội / Nhóm chơi (1-4 đội cho Đường lên đỉnh và Lật mở ô số)
  const [teamCount, setTeamCount] = useState(game.mode === 'mystery_boxes' ? 4 : 2);
  const [teams, setTeams] = useState<TeamScoreState[]>(() =>
    DEFAULT_TEAM_TEMPLATES.map((t) => ({ ...t, score: 0, streak: 0 }))
  );
  const [activeTeamId, setActiveTeamId] = useState<string>('t1');
  const [starTeamId, setStarTeamId] = useState<string | null>(null);

  // Lật mở ô số che hình ảnh bí mật state
  const [mysteryView, setMysteryView] = useState<'grid' | 'question' | 'puzzle'>(
    game.mode === 'mystery_boxes' ? 'grid' : 'question'
  );
  const [boxStatusMap, setBoxStatusMap] = useState<Record<string, 'correct' | 'wrong'>>({});
  const [puzzleSelectedChoice, setPuzzleSelectedChoice] = useState<string | null>(null);
  const [puzzleRevealed, setPuzzleRevealed] = useState(false);

  const mysteryPicture = useMemo(
    () => normalizeMysteryPicturePuzzle(game.mystery_picture, game.subject),
    [game.mystery_picture, game.subject]
  );
  const mysteryGridDims = useMemo(
    () => computeMysteryGridDimensions(totalQ),
    [totalQ]
  );

  const fetchHallOfFame = useCallback(async () => {
    const code = game.share_code || game.id;
    if (!code) return;
    setLoadingHallOfFame(true);
    try {
      const res = await fetch(
        `/api/games/play?code=${encodeURIComponent(code)}&hallOfFame=1`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        hallOfFame?: PublicGameHallOfFameEntry[];
      };
      if (res.ok && Array.isArray(data.hallOfFame)) {
        setHallOfFameList(data.hallOfFame);
      }
    } catch {
      // ignore offline error
    } finally {
      setLoadingHallOfFame(false);
    }
  }, [game.share_code, game.id]);

  useEffect(() => {
    if (!showHallOfFameModal) return;
    fetchHallOfFame();
    const timer = window.setInterval(fetchHallOfFame, 6000);
    return () => window.clearInterval(timer);
  }, [showHallOfFameModal, fetchHallOfFame]);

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
      }
      return next;
    });
  }, [currentQuestion, soundEnabled]);

  const handleAwardTeam = useCallback(
    (teamId: string, basePoints: number) => {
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
    },
    [starTeamId, soundEnabled]
  );

  const handleMarkMysteryBoxOutcome = useCallback(
    (outcome: 'correct' | 'wrong', awardPoints = 10) => {
      if (!currentQuestion) return;
      const alreadyRecorded = Boolean(boxStatusMap[currentQuestion.id]);
      setBoxStatusMap((prev) => ({ ...prev, [currentQuestion.id]: outcome }));
      setRevealed(true);
      setTimerRunning(false);
      if (outcome === 'correct') {
        if (!alreadyRecorded) {
          handleAwardTeam(activeTeamId, awardPoints);
        } else {
          gameSoundEffects.correct(soundEnabled);
        }
      } else {
        gameSoundEffects.wrong(soundEnabled);
      }
    },
    [currentQuestion, boxStatusMap, activeTeamId, handleAwardTeam, soundEnabled]
  );

  const handleSelectOption = useCallback(
    (label: string) => {
      if (!currentQuestion) return;
      setSelectedChoice(label);
      setTimerRunning(false);
      setRevealed(true);
      const isRight = label.toUpperCase() === currentQuestion.correct_answer.toUpperCase();
      if (game.mode === 'mystery_boxes') {
        const boxPts = Math.max(10, Number(currentQuestion.points) || 10);
        const alreadyRecorded = Boolean(boxStatusMap[currentQuestion.id]);
        setBoxStatusMap((prev) => ({
          ...prev,
          [currentQuestion.id]: isRight ? 'correct' : 'wrong',
        }));
        if (isRight) {
          if (!alreadyRecorded) {
            handleAwardTeam(activeTeamId, boxPts);
          } else {
            gameSoundEffects.correct(soundEnabled);
          }
        } else {
          gameSoundEffects.wrong(soundEnabled);
        }
      } else if (isRight) {
        gameSoundEffects.correct(soundEnabled);
      } else {
        gameSoundEffects.wrong(soundEnabled);
      }
    },
    [currentQuestion, soundEnabled, game.mode, boxStatusMap, activeTeamId, handleAwardTeam]
  );

  const handleSelectPuzzleOption = (label: string) => {
    setPuzzleSelectedChoice(label);
    setPuzzleRevealed(true);
    const isRight = label.toUpperCase() === mysteryPicture.correct_answer.toUpperCase();
    if (isRight) {
      const bonusPts = Math.max(10, Number(mysteryPicture.bonus_points) || 50);
      handleAwardTeam(activeTeamId, bonusPts);
      gameSoundEffects.victory(soundEnabled);
    } else {
      gameSoundEffects.wrong(soundEnabled);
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
    setActiveTeamId('t1');
    setStarTeamId(null);
    setBoxStatusMap({});
    setPuzzleSelectedChoice(null);
    setPuzzleRevealed(false);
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

            {game.mode === 'golden_bell' && (
              <button
                type="button"
                onClick={() => setShowHallOfFameModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
              >
                <Trophy className="h-4 w-4 text-amber-600" />
                <span>Bảng Vinh Danh (Zalo)</span>
              </button>
            )}

            {game.mode === 'mystery_boxes' && (
              <button
                type="button"
                onClick={() => setMysteryView((v) => (v === 'grid' ? 'question' : 'grid'))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Grid className="h-4 w-4" />
                <span>{mysteryView === 'grid' ? 'Mở câu hiện tại' : 'Bảng Hình ảnh & Ô số (G)'}</span>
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

        {/* Group Scoreboard for Đường lên đỉnh AND Lật mở ô số */}
        {(game.mode === 'road_to_peak' || game.mode === 'mystery_boxes') && (
          <section
            className={`rounded-2xl border p-4 shadow-sm space-y-3 bg-white ${
              game.mode === 'mystery_boxes' ? 'border-emerald-200' : 'border-indigo-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {game.mode === 'mystery_boxes' ? (
                  <Users className="h-5 w-5 text-emerald-600" />
                ) : (
                  <Mountain className="h-5 w-5 text-indigo-600" />
                )}
                <span className="text-sm font-extrabold text-slate-900">
                  {game.mode === 'mystery_boxes'
                    ? 'Bảng điểm Các Nhóm (Chọn Nhóm đang trả lời để tự cộng +10đ/ô & +50đ hình ảnh)'
                    : 'Bảng leo núi & Chấm điểm đội chơi'}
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
                <span>Số nhóm:</span>
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setTeamCount(n);
                      if (!DEFAULT_TEAM_TEMPLATES.slice(0, n).some((t) => t.id === activeTeamId)) {
                        setActiveTeamId('t1');
                      }
                    }}
                    className={`rounded-lg px-2.5 py-1 font-bold ${
                      teamCount === n
                        ? game.mode === 'mystery_boxes'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {n === 1 ? 'Cá nhân' : `${n} nhóm`}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${teamCount >= 2 ? 'sm:grid-cols-2' : ''} ${teamCount >= 3 ? 'lg:grid-cols-4' : ''} gap-3`}>
              {activeTeams.map((team) => {
                const climbPct = Math.min(100, Math.round((team.score / maxTeamScore) * 100));
                const isStar = starTeamId === team.id;
                const isTurn = activeTeamId === team.id;
                return (
                  <div
                    key={team.id}
                    onClick={() => setActiveTeamId(team.id)}
                    className={`rounded-xl border p-3 transition-all cursor-pointer ${
                      isStar
                        ? 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-200'
                        : isTurn
                        ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-300 shadow-xs'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        {isTurn && (
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                        )}
                        <input
                          type="text"
                          value={team.name}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTeams((prev) =>
                              prev.map((t) => (t.id === team.id ? { ...t, name: val } : t))
                            );
                          }}
                          className="w-full bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none focus:underline"
                        />
                      </div>
                      <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-0.5 text-base font-black text-indigo-700 shrink-0">
                        {team.score}đ
                      </span>
                    </div>
                    {game.mode === 'road_to_peak' && (
                      <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden mb-2.5">
                        <div
                          className={`h-full transition-all duration-500 ${team.colorClass.split(' ')[0]}`}
                          style={{ width: `${Math.max(6, climbPct)}%` }}
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setActiveTeamId(team.id)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                          isTurn
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isTurn ? 'Đang chọn' : 'Chọn lượt'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAwardTeam(
                            team.id,
                            game.mode === 'mystery_boxes' ? 10 : currentQuestion?.points || 10
                          )
                        }
                        className="inline-flex items-center gap-0.5 rounded-lg bg-blue-600 px-2 py-1 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3 w-3" />+{game.mode === 'mystery_boxes' ? 10 : currentQuestion?.points || 10}đ
                      </button>
                      {game.mode === 'road_to_peak' && (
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
                      )}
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

        {/* Mystery Boxes Grid Mode covering Secret Image */}
        {game.mode === 'mystery_boxes' && mysteryView === 'grid' && (() => {
          const answeredCount = Object.keys(boxStatusMap).length;
          const correctCount = Object.values(boxStatusMap).filter((v) => v === 'correct').length;
          const allAnswered = totalQ > 0 && answeredCount >= totalQ;
          const activeTeamName = activeTeams.find((t) => t.id === activeTeamId)?.name || 'Nhóm 1';

          return (
            <section className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-md space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-black text-slate-900">
                    Lật mở ô số khám phá Hình ảnh Bí mật
                  </h3>
                  <p className="text-sm text-slate-600">
                    Đang lượt: <b className="text-emerald-700">{activeTeamName}</b> · Mở đúng ô số sẽ{' '}
                    <b>biến mất lộ phần ảnh &amp; +10đ</b>, trả lời sai ô vẫn che ảnh (Đã trả lời{' '}
                    <strong>{answeredCount}/{totalQ}</strong> ô · Đã lộ <strong>{correctCount}</strong> mảnh).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {allAnswered ? (
                    <button
                      type="button"
                      onClick={() => {
                        gameSoundEffects.flip(soundEnabled);
                        setMysteryView('puzzle');
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2.5 text-sm font-black text-white shadow-md hover:opacity-95 animate-bounce"
                    >
                      <ImageIcon className="h-4 w-4" />
                      <span>Trả lời câu hỏi Hình ảnh (+{mysteryPicture.bonus_points}đ)!</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMysteryView('puzzle')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
                    >
                      <ImageIcon className="h-4 w-4" />
                      <span>Đoán sớm Hình ảnh (+{mysteryPicture.bonus_points}đ)</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Secret Image Covered by Tile Grid */}
              <div className="relative mx-auto w-full max-w-4xl aspect-[16/10] rounded-3xl overflow-hidden border-4 border-emerald-300 bg-slate-950 shadow-xl">
                <img
                  src={mysteryPicture.image_url}
                  alt={mysteryPicture.title || 'Hình ảnh bí mật'}
                  className="w-full h-full object-cover select-none"
                />

                <div
                  className="absolute inset-0 grid gap-1 p-1"
                  style={{
                    gridTemplateColumns: `repeat(${mysteryGridDims.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${mysteryGridDims.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {questions.map((q, idx) => {
                    const status = boxStatusMap[q.id];
                    if (status === 'correct') {
                      // Correct -> Box disappears completely to reveal exact covered image region
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => handleOpenMysteryBox(idx)}
                          title={`Ô ${q.order}: Đã trả lời đúng (+10đ) — bấm để xem lại`}
                          className="rounded-xl border border-white/25 bg-transparent hover:bg-white/10 transition-opacity duration-500"
                        >
                          <span className="sr-only">Ô {q.order} đã mở</span>
                        </button>
                      );
                    }

                    if (status === 'wrong') {
                      // Wrong -> Remains covered, cannot see underlying image
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => handleOpenMysteryBox(idx)}
                          title={`Ô ${q.order}: Trả lời sai — Không nhìn thấy ảnh`}
                          className="flex flex-col items-center justify-center rounded-xl border-2 border-red-300/70 bg-slate-800 text-red-200 shadow-inner p-2"
                        >
                          <Lock className="h-7 w-7 text-red-400 mb-1" />
                          <span className="text-sm font-black">Ô số {q.order}</span>
                          <span className="text-[11px] font-semibold text-red-300">
                            Trả lời sai · Đã che
                          </span>
                        </button>
                      );
                    }

                    // Pending -> Solid tile concealing picture portion
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => handleOpenMysteryBox(idx)}
                        className="group flex flex-col items-center justify-center rounded-xl border-2 border-emerald-200/90 bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700 text-white shadow-md hover:brightness-110 transition-all p-2"
                      >
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl sm:text-3xl font-black mb-1 group-hover:scale-110 transition-transform">
                          {q.order}
                        </span>
                        <span className="text-xs font-bold text-emerald-50">
                          Mở ô (+10đ)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        })()}

        {/* Final Mystery Image Question Stage (+50 points, 4 choices A/B/C/D) */}
        {game.mode === 'mystery_boxes' && mysteryView === 'puzzle' && (() => {
          const activeTeamName = activeTeams.find((t) => t.id === activeTeamId)?.name || 'Nhóm 1';
          const isPuzzleCorrect =
            puzzleSelectedChoice?.toUpperCase() === mysteryPicture.correct_answer.toUpperCase();

          return (
            <section className="rounded-3xl border-2 border-amber-300 bg-white p-6 sm:p-7 shadow-lg space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-1.5 text-sm font-black text-white">
                    <ImageIcon className="h-4 w-4" />
                    Câu hỏi Hình ảnh Bí mật (+{mysteryPicture.bonus_points}đ)
                  </span>
                  <span className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800">
                    Đang trả lời: {activeTeamName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMysteryView('grid')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Grid className="h-4 w-4" />
                  <span>Quay lại bảng ô số</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Partial / Revealed Image */}
                <div className="lg:col-span-5">
                  <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden border-2 border-amber-300 bg-slate-950 shadow-md">
                    <img
                      src={mysteryPicture.image_url}
                      alt={mysteryPicture.title || 'Hình ảnh bí mật'}
                      className="w-full h-full object-cover"
                    />
                    {!puzzleRevealed && (
                      <div
                        className="absolute inset-0 grid gap-0.5 p-0.5"
                        style={{
                          gridTemplateColumns: `repeat(${mysteryGridDims.cols}, minmax(0, 1fr))`,
                          gridTemplateRows: `repeat(${mysteryGridDims.rows}, minmax(0, 1fr))`,
                        }}
                      >
                        {questions.map((q) => {
                          const st = boxStatusMap[q.id];
                          if (st === 'correct') {
                            return <div key={q.id} className="bg-transparent" />;
                          }
                          return (
                            <div
                              key={q.id}
                              className="flex items-center justify-center rounded border border-white/25 bg-slate-900/95 text-slate-300 text-xs font-bold"
                            >
                              {st === 'wrong' ? `✖ Ô ${q.order}` : `Ô ${q.order}`}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4 Options A, B, C, D for Mystery Picture */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="text-lg sm:text-xl font-bold text-slate-900 leading-relaxed">
                    <MathRenderer content={mysteryPicture.prompt} />
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {mysteryPicture.options.map((opt) => {
                      const isRightOpt =
                        opt.label.toUpperCase() === mysteryPicture.correct_answer.toUpperCase();
                      const isPicked = puzzleSelectedChoice === opt.label;
                      let cls =
                        'border-slate-200 bg-slate-50/70 hover:border-amber-400 hover:bg-amber-50/70 text-slate-900';
                      if (puzzleRevealed) {
                        if (isRightOpt) {
                          cls =
                            'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-300';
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
                          onClick={() => handleSelectPuzzleOption(opt.label)}
                          className={`flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition-all ${cls}`}
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-black ${
                              puzzleRevealed && isRightOpt
                                ? 'bg-emerald-600 text-white'
                                : puzzleRevealed && isPicked
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {opt.label}
                          </span>
                          <span className="text-base sm:text-lg font-semibold">
                            <MathRenderer content={opt.text} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {puzzleRevealed && (
                    <div
                      className={`rounded-2xl border p-4 space-y-2 ${
                        isPuzzleCorrect
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                          : 'border-red-200 bg-red-50 text-red-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-black">
                          {isPuzzleCorrect
                            ? `🎉 CHÍNH XÁC! ${activeTeamName} được cộng +${mysteryPicture.bonus_points} điểm!`
                            : `Chưa chính xác! Đáp án đúng là ${mysteryPicture.correct_answer}.`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            gameSoundEffects.victory(soundEnabled);
                            setShowVictoryModal(true);
                          }}
                          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                        >
                          Tổng kết Nhóm thắng cuộc
                        </button>
                      </div>
                      {mysteryPicture.explanation && (
                        <p className="text-sm text-slate-700">{mysteryPicture.explanation}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })()}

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

            {/* Revealed Short Explanation + Mystery Box Outcome Controls */}
            {revealed && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 space-y-3 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
                    <UserCheck className="h-5 w-5" />
                    <span>
                      Đáp án đúng: {currentQuestion.correct_answer}
                    </span>
                  </div>
                  {game.mode === 'mystery_boxes' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkMysteryBoxOutcome('correct', 10)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Đúng: Mở ô ảnh &amp; +10đ cho {activeTeams.find((t) => t.id === activeTeamId)?.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkMysteryBoxOutcome('wrong', 0)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        <Lock className="h-4 w-4" />
                        <span>Sai: Giữ che ô ảnh</span>
                      </button>
                    </div>
                  )}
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

            {(game.mode === 'road_to_peak' || game.mode === 'mystery_boxes') && (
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
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900 space-y-1">
                <p>
                  🖼️ Đã mở {Object.values(boxStatusMap).filter((v) => v === 'correct').length}/{totalQ} mảnh ảnh · {mysteryPicture.title}
                </p>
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

      {/* Golden Bell Live Hall of Fame Modal (Synced with Zalo Participants) */}
      {showHallOfFameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                  <Trophy className="h-6 w-6 text-amber-500" />
                  <span>Bảng Vinh Danh Rung Chuông Vàng (Link Zalo)</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tổng đã nộp: <b>{hallOfFameList.length}</b> thí sinh · Trụ đến câu cuối:{' '}
                  <b className="text-amber-700">
                    {hallOfFameList.filter((e) => e.is_champion).length} em
                  </b>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={fetchHallOfFame}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingHallOfFame ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHallOfFameModal(false)}
                  className="rounded-xl bg-slate-900 p-2 text-white hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              {hallOfFameList.filter((e) => e.is_champion).length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-yellow-50 p-4 space-y-2">
                  <p className="text-xs font-black uppercase text-amber-900">
                    🔔 Vinh danh Quán quân trụ đến câu cuối cùng ({totalQ}/{totalQ} câu)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {hallOfFameList
                      .filter((e) => e.is_champion)
                      .map((c, idx) => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-black text-amber-950 shadow-xs"
                        >
                          🏆 #{idx + 1} {c.student_name}
                          {c.class_name ? ` (${c.class_name})` : ''} · {c.duration_seconds}s
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {hallOfFameList.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Chưa có học sinh nào hoàn thành qua link Zalo ({game.share_code}).
                </p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <th className="py-2 px-3 font-bold">#</th>
                      <th className="py-2 px-3 font-bold">Học sinh</th>
                      <th className="py-2 px-3 font-bold">Lớp</th>
                      <th className="py-2 px-3 font-bold">Kết quả Rung chuông vàng</th>
                      <th className="py-2 px-3 font-bold">Điểm</th>
                      <th className="py-2 px-3 font-bold">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hallOfFameList.map((entry, i) => (
                      <tr key={entry.id} className="border-b border-slate-100">
                        <td className="py-2 px-3 font-bold text-slate-500">{i + 1}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">{entry.student_name}</td>
                        <td className="py-2 px-3 text-slate-600">{entry.class_name || '—'}</td>
                        <td className="py-2 px-3">
                          {entry.is_champion ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-black text-amber-900">
                              🏆 Vinh danh (Vượt hết {totalQ} câu)
                            </span>
                          ) : entry.eliminated_at_question ? (
                            <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-bold text-red-700">
                              Bị loại ở Câu {entry.eliminated_at_question}
                            </span>
                          ) : (
                            <span className="text-slate-600">{entry.correct_count}/{entry.total_questions} câu</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-black text-blue-700">{entry.score}đ</td>
                        <td className="py-2 px-3 text-slate-600">{entry.duration_seconds}s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
