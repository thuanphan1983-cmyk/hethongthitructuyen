'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BellRing,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  FolderOpen,
  Gamepad2,
  Gift,
  KeyRound,
  Loader2,
  Mountain,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { MathRenderer } from './MathRenderer';
import { GameClassroomPresenter } from './GameClassroomPresenter';
import { listExamQuestions, listExams } from '@/lib/db';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  DEFAULT_GIFT_REWARDS,
  GAME_COGNITIVE_PROFILES,
  INTERACTIVE_GAME_MODES,
  convertExamQuestionsToGameQuestions,
  generateGameShareCode,
  normalizeInteractiveGamePackage,
  parsePlainTextToGameQuestionsQuick,
  type InteractiveGameAttempt,
  type InteractiveGameMode,
  type InteractiveGamePackage,
  type InteractiveGameQuestion,
  type InteractiveGameSourceMode,
} from '@/lib/interactiveGames';
import { getKnttCurriculumChapters } from '@/lib/knttCurriculum';
import { extractOrderedPdfPageTextAndLines } from '@/lib/pdfClient';
import { EXAM_SUBJECTS_LIST, type ExamSubject } from '@/lib/subjects';
import type { ExamRecord } from '@/lib/types';

const LOCAL_GAMES_STORAGE_KEY = 'exam_system_local_games_v1';
const GRADES_LIST = [6, 7, 8, 9, 10, 11, 12] as const;

export function InteractiveGameStudio() {
  const { db, teacherSession, hasTeacherGeminiKey, openGeminiKeyModal } = useSupabase();

  // Workspace view tabs
  const [activeTab, setActiveTab] = useState<'studio' | 'library'>('studio');

  // Step 1: Game Mode + Source Config (preserved even on AI errors)
  const [selectedMode, setSelectedMode] = useState<InteractiveGameMode>('golden_bell');
  const [sourceMode, setSourceMode] = useState<InteractiveGameSourceMode>('kntt');
  const [subject, setSubject] = useState<ExamSubject>('Toán học');
  const [grade, setGrade] = useState<number>(12);
  const [semesterFilter, setSemesterFilter] = useState<'all' | '1' | '2'>('all');
  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);
  const [selectedUnitIdx, setSelectedUnitIdx] = useState(0);

  const [topicPrompt, setTopicPrompt] = useState('');
  const [questionCount, setQuestionCount] = useState(10);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(20);
  const [cognitiveProfile, setCognitiveProfile] = useState<string>(GAME_COGNITIVE_PROFILES[1]);

  // Tab 3: Upload / Paste / Existing Exam Bank
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedText, setUploadedText] = useState('');
  const [extractingFile, setExtractingFile] = useState(false);
  const [bankExams, setBankExams] = useState<ExamRecord[]>([]);
  const [selectedBankExamId, setSelectedBankExamId] = useState('');
  const [loadingBankQuestions, setLoadingBankQuestions] = useState(false);

  // Generation & Save state
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [needsKeyHint, setNeedsKeyHint] = useState(false);
  const [lastModelUsed, setLastModelUsed] = useState<string | null>(null);

  // Active editable game package
  const [gameDoc, setGameDoc] = useState<InteractiveGamePackage | null>(null);
  const [presentingGame, setPresentingGame] = useState<InteractiveGamePackage | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Saved Games Library & Attempts Tracking
  const [savedGames, setSavedGames] = useState<InteractiveGamePackage[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [trackingGame, setTrackingGame] = useState<InteractiveGamePackage | null>(null);
  const [trackingAttempts, setTrackingAttempts] = useState<InteractiveGameAttempt[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);

  // KNTT 2018 chapters for chosen Subject & Grade
  const knttChapters = useMemo(() => {
    const examType =
      semesterFilter === '1' ? 'Cuối HK1' : semesterFilter === '2' ? 'Cuối HK2' : 'Ôn tập';
    return getKnttCurriculumChapters({ subject, grade, examType });
  }, [subject, grade, semesterFilter]);

  useEffect(() => {
    setSelectedChapterIdx(0);
    setSelectedUnitIdx(0);
  }, [subject, grade, semesterFilter]);

  const activeChapter = knttChapters[selectedChapterIdx] || knttChapters[0];
  const activeUnit = activeChapter?.units?.[selectedUnitIdx] || activeChapter?.units?.[0];

  const loadLocalGames = useCallback((): InteractiveGamePackage[] => {
    try {
      const raw = window.localStorage.getItem(LOCAL_GAMES_STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map((g) => normalizeInteractiveGamePackage(g)) : [];
    } catch {
      return [];
    }
  }, []);

  const persistLocalGames = useCallback((games: InteractiveGamePackage[]) => {
    try {
      window.localStorage.setItem(LOCAL_GAMES_STORAGE_KEY, JSON.stringify(games));
    } catch {
      // ignore quota error
    }
  }, []);

  const refreshSavedGames = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const res = await fetch('/api/games', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        games?: InteractiveGamePackage[];
        storage?: string;
      };
      if (res.ok && data.storage === 'neon' && Array.isArray(data.games)) {
        setSavedGames(data.games.map((g) => normalizeInteractiveGamePackage(g)));
      } else {
        setSavedGames(loadLocalGames());
      }
    } catch {
      setSavedGames(loadLocalGames());
    } finally {
      setLoadingLibrary(false);
    }
  }, [loadLocalGames]);

  useEffect(() => {
    refreshSavedGames();
  }, [refreshSavedGames]);

  // Load exam bank list when opening upload tab
  useEffect(() => {
    if (sourceMode !== 'upload' || bankExams.length > 0) return;
    listExams(db)
      .then((rows) => {
        setBankExams(rows);
        if (rows[0]) setSelectedBankExamId(rows[0].id);
      })
      .catch(() => {});
  }, [sourceMode, bankExams.length, db]);

  // Update active game mode cleanly without any AI call
  const handleSelectGameMode = (mode: InteractiveGameMode) => {
    setSelectedMode(mode);
    setGameDoc((prev) => (prev ? normalizeInteractiveGamePackage({ ...prev, mode }) : prev));
  };

  const handleFileUploadSelect = async (file: File | null) => {
    setUploadedFile(file);
    if (!file) return;
    const lower = file.name.toLowerCase();
    setExtractingFile(true);
    setStatusMessage(null);
    try {
      if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        const text = await file.text();
        setUploadedText(text);
        setStatusMessage({
          type: 'info',
          text: `Đã đọc file "${file.name}" (${text.length} ký tự). Bấm "Tách nhanh" hoặc "Chuẩn hóa bằng AI".`,
        });
      } else if (lower.endsWith('.pdf')) {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const buf = await file.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data: buf }).promise;
        const limit = Math.min(pdf.numPages || 0, 20);
        const pageTexts: string[] = [];
        for (let p = 1; p <= limit; p += 1) {
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale: 1.0 });
          const res = await extractOrderedPdfPageTextAndLines(page, vp, []);
          if (res.text) pageTexts.push(`--- Trang ${p} ---\n${res.text}`);
        }
        const combined = pageTexts.join('\n\n').trim();
        setUploadedText(combined);
        setStatusMessage({
          type: combined ? 'info' : 'error',
          text: combined
            ? `Đã bóc tách văn bản từ ${limit} trang PDF "${file.name}". Bấm "Chuẩn hóa & Tạo trò chơi bằng AI" để hoàn thiện.`
            : 'File PDF dạng ảnh scan chưa có lớp chữ; vui lòng dùng "Chuyển PDF/Ảnh sang Word" hoặc dán nội dung văn bản.',
        });
      } else if (lower.endsWith('.docx')) {
        setStatusMessage({
          type: 'info',
          text: `Đã chọn file Word "${file.name}". Hệ thống sẽ trích xuất nội dung & đáp án trực tiếp khi bấm Tạo trò chơi bằng AI.`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: 'Vui lòng chọn file định dạng .docx, .pdf hoặc .txt.',
        });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể đọc tệp đã chọn.',
      });
    } finally {
      setExtractingFile(false);
    }
  };

  const handleImportFromExamBank = async (useAiPolish: boolean) => {
    if (!selectedBankExamId) return;
    setLoadingBankQuestions(true);
    setStatusMessage(null);
    try {
      const qRows = await listExamQuestions(db, selectedBankExamId);
      const bankExam = bankExams.find((e) => e.id === selectedBankExamId);
      if (qRows.length === 0) {
        setStatusMessage({ type: 'error', text: 'Đề thi đã chọn chưa có câu hỏi.' });
        return;
      }

      if (!useAiPolish) {
        const gameQuestions = convertExamQuestionsToGameQuestions(qRows, {
          mode: selectedMode,
          secondsPerQuestion,
          maxQuestions: questionCount,
        });
        if (gameQuestions.length === 0) {
          setStatusMessage({
            type: 'error',
            text: 'Đề này không có câu Trắc nghiệm/Trả lời ngắn sẵn đáp án. Hãy thử bấm "Chuẩn hóa bằng AI".',
          });
          return;
        }
        const pkg = normalizeInteractiveGamePackage({
          title: `Trò chơi: ${bankExam?.title || 'Ôn tập đề thi'}`,
          description: bankExam?.description || 'Chuyển đổi trực tiếp từ Kho đề thi',
          subject,
          grade,
          curriculum_source: 'upload',
          mode: selectedMode,
          seconds_per_question: secondsPerQuestion,
          cognitive_profile: cognitiveProfile,
          questions: gameQuestions,
        });
        setGameDoc(pkg);
        setStatusMessage({
          type: 'success',
          text: `Đã nạp ${pkg.questions.length} câu hỏi trực tiếp từ đề "${bankExam?.title}" (0 giây chờ AI!).`,
        });
      } else {
        const formatted = qRows
          .slice(0, Math.max(questionCount, 15))
          .map((q) => {
            const opts = (q.content.options || [])
              .map((o) => `${o.label}. ${o.text}`)
              .join('\n');
            const ans = (q.answer as { correct?: string; correct_answer?: string })?.correct || (q.answer as { correct_answer?: string })?.correct_answer || '';
            return `Câu ${q.question_number}: ${q.content.prompt}\n${opts}${ans ? `\nĐáp án: ${ans}` : ''}`;
          })
          .join('\n\n');
        setUploadedText(formatted);
        setStatusMessage({
          type: 'info',
          text: `Đã nạp văn bản ${qRows.length} câu từ đề "${bankExam?.title}". Bấm "Chuẩn hóa & Tạo trò chơi bằng AI" để sinh lời giải ngắn & hộp quà.`,
        });
      }
    } finally {
      setLoadingBankQuestions(false);
    }
  };

  const handleQuickParsePastedText = () => {
    const parsed = parsePlainTextToGameQuestionsQuick(uploadedText, {
      mode: selectedMode,
      secondsPerQuestion,
    });
    if (parsed.length === 0) {
      setStatusMessage({
        type: 'error',
        text: 'Không tách nhanh được dạng chuẩn (Câu 1: ... A. ... B. ... C. ... D. ...). Hãy dùng nút "Tạo trò chơi bằng AI" để AI tự chuẩn hóa.',
      });
      return;
    }
    const pkg = normalizeInteractiveGamePackage({
      title: `Trò chơi Ôn tập ${subject} ${grade}`,
      subject,
      grade,
      curriculum_source: 'upload',
      mode: selectedMode,
      seconds_per_question: secondsPerQuestion,
      cognitive_profile: cognitiveProfile,
      questions: parsed.slice(0, questionCount),
    });
    setGameDoc(pkg);
    setStatusMessage({
      type: 'success',
      text: `Đã tách nhanh ${pkg.questions.length} câu hỏi chuẩn từ văn bản dán!`,
    });
  };

  const handleGenerateWithAi = async () => {
    setGenerating(true);
    setStatusMessage(null);
    setNeedsKeyHint(false);

    try {
      const savedKey = getSavedGeminiKey();
      let res: Response;

      if (sourceMode === 'upload' && uploadedFile && uploadedFile.name.toLowerCase().endsWith('.docx')) {
        const form = new FormData();
        form.append('sourceMode', 'upload');
        form.append('mode', selectedMode);
        form.append('subject', subject);
        form.append('grade', String(grade));
        form.append('questionCount', String(questionCount));
        form.append('secondsPerQuestion', String(secondsPerQuestion));
        form.append('cognitiveProfile', cognitiveProfile);
        if (uploadedText.trim()) form.append('uploadedRawText', uploadedText.trim());
        form.append('file', uploadedFile);
        if (savedKey) form.append('geminiApiKey', savedKey);

        res = await fetch('/api/games/generate', {
          method: 'POST',
          headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
          body: form,
        });
      } else {
        res = await fetch('/api/games/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
          },
          body: JSON.stringify({
            sourceMode,
            mode: selectedMode,
            subject,
            grade,
            chapterName: activeChapter?.chapterName || '',
            lessonName: activeUnit?.unitName || '',
            topicPrompt: topicPrompt.trim(),
            uploadedRawText: uploadedText.trim(),
            questionCount,
            secondsPerQuestion,
            cognitiveProfile,
            geminiApiKey: savedKey || undefined,
          }),
        });
      }

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        game?: InteractiveGamePackage;
        modelUsed?: string;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.success || !data.game) {
        if (data.code === 'MISSING_TEACHER_GEMINI_KEY' || res.status === 401 || res.status === 403) {
          setNeedsKeyHint(true);
        }
        setStatusMessage({
          type: 'error',
          text:
            data.error ||
            'Không thể tạo trò chơi bằng AI lúc này. Dữ liệu bạn đã nhập vẫn được giữ nguyên.',
        });
        return;
      }

      const normalized = normalizeInteractiveGamePackage(data.game);
      setGameDoc(normalized);
      setLastModelUsed(data.modelUsed || null);
      setStatusMessage({
        type: 'success',
        text: `Đã tạo bộ trò chơi "${normalized.title}" (${normalized.questions.length} câu${data.modelUsed ? ` · Model: ${data.modelUsed}` : ''}). Có thể chỉnh sửa bên dưới, Trình chiếu ngay hoặc Lưu & lấy Link về nhà!`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Lỗi kết nối mạng khi gọi AI. Dữ liệu nhập của bạn vẫn được bảo toàn.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveGame = async (): Promise<InteractiveGamePackage | null> => {
    if (!gameDoc || gameDoc.questions.length === 0) return null;
    setSaving(true);
    setStatusMessage(null);
    try {
      const normalized = normalizeInteractiveGamePackage({ ...gameDoc, mode: selectedMode });
      const res = await fetch('/api/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: normalized }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        storage?: string;
        game?: InteractiveGamePackage;
        error?: string;
      };

      if (res.ok && data.success && data.game) {
        const saved = normalizeInteractiveGamePackage(data.game);
        setGameDoc(saved);

        if (data.storage === 'local') {
          const existing = loadLocalGames();
          const next = [saved, ...existing.filter((x) => x.id !== saved.id)];
          persistLocalGames(next);
          setSavedGames(next);
        } else {
          await refreshSavedGames();
        }

        setStatusMessage({
          type: 'success',
          text: `Đã lưu trò chơi thành công! Mã bài tập về nhà: ${saved.share_code}`,
        });
        return saved;
      }

      setStatusMessage({
        type: 'error',
        text: data.error || 'Không thể lưu trò chơi.',
      });
      return null;
    } catch {
      setStatusMessage({ type: 'error', text: 'Lỗi kết nối khi lưu trò chơi.' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleCopyHomeworkLink = async (pkg: InteractiveGamePackage) => {
    let targetPkg = pkg;
    if (pkg.id.startsWith('local-game-')) {
      const saved = await handleSaveGame();
      if (saved) targetPkg = saved;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/play/${targetPkg.share_code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
      setStatusMessage({
        type: 'success',
        text: `Đã sao chép đường dẫn bài về nhà: ${link} (Mã chơi: ${targetPkg.share_code})`,
      });
    } catch {
      setStatusMessage({
        type: 'info',
        text: `Đường dẫn bài về nhà: ${link} · Mã chơi: ${targetPkg.share_code}`,
      });
    }
  };

  const handleOpenTracking = async (pkg: InteractiveGamePackage) => {
    setTrackingGame(pkg);
    setLoadingAttempts(true);
    try {
      const res = await fetch(`/api/games?id=${encodeURIComponent(pkg.id)}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        attempts?: InteractiveGameAttempt[];
      };
      setTrackingAttempts(Array.isArray(data.attempts) ? data.attempts : []);
    } catch {
      setTrackingAttempts([]);
    } finally {
      setLoadingAttempts(false);
    }
  };

  const handleDeleteSavedGame = async (pkg: InteractiveGamePackage) => {
    try {
      const res = await fetch(`/api/games?id=${encodeURIComponent(pkg.id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { storage?: string };
      if (data.storage === 'local') {
        const filtered = loadLocalGames().filter((x) => x.id !== pkg.id);
        persistLocalGames(filtered);
        setSavedGames(filtered);
      } else {
        await refreshSavedGames();
      }
      if (trackingGame?.id === pkg.id) {
        setTrackingGame(null);
        setTrackingAttempts([]);
      }
    } catch {
      // ignore
    }
  };

  const handleExportAttemptsCsv = () => {
    if (!trackingGame || trackingAttempts.length === 0) return;
    const headers = ['STT', 'Họ và tên', 'Lớp', 'Điểm', 'Điểm tối đa', 'Số câu đúng', 'Tổng câu', 'Thời gian (giây)', 'Thời điểm nộp'];
    const rows = trackingAttempts.map((a, idx) => [
      idx + 1,
      `"${(a.student_name || '').replace(/"/g, '""')}"`,
      `"${(a.class_name || '').replace(/"/g, '""')}"`,
      a.score,
      a.max_score,
      a.correct_count,
      a.total_questions,
      a.duration_seconds,
      `"${new Date(a.submitted_at).toLocaleString('vi-VN')}"`,
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ket-qua-tro-choi-${trackingGame.share_code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Question editor helpers
  const updateQuestionField = (
    idx: number,
    updater: (q: InteractiveGameQuestion) => InteractiveGameQuestion
  ) => {
    setGameDoc((prev) => {
      if (!prev) return prev;
      const nextQs = prev.questions.map((item, i) => (i === idx ? updater(item) : item));
      return normalizeInteractiveGamePackage({ ...prev, questions: nextQs });
    });
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    setGameDoc((prev) => {
      if (!prev) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.questions.length) return prev;
      const copy = [...prev.questions];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      return normalizeInteractiveGamePackage({ ...prev, questions: copy });
    });
  };

  const removeQuestion = (idx: number) => {
    setGameDoc((prev) => {
      if (!prev || prev.questions.length <= 1) return prev;
      const nextQs = prev.questions.filter((_, i) => i !== idx);
      return normalizeInteractiveGamePackage({ ...prev, questions: nextQs });
    });
  };

  const addBlankQuestion = () => {
    setGameDoc((prev) => {
      const base =
        prev ||
        normalizeInteractiveGamePackage({
          title: `Trò chơi ${subject} ${grade}`,
          subject,
          grade,
          mode: selectedMode,
          seconds_per_question: secondsPerQuestion,
          questions: [],
        });
      const nextIdx = base.questions.length;
      const added: InteractiveGameQuestion = {
        id: `gq_${Date.now()}_${nextIdx + 1}`,
        order: nextIdx + 1,
        question_type: 'mc',
        prompt: 'Nhập nội dung câu hỏi mới tại đây...',
        options: (['A', 'B', 'C', 'D'] as const).map((lbl) => ({
          label: lbl,
          text: `Phương án ${lbl}`,
        })),
        correct_answer: 'A',
        explanation: '',
        stage_type: 'normal',
        points: 10,
        time_limit_seconds: base.seconds_per_question,
        gift_reward: DEFAULT_GIFT_REWARDS[nextIdx % DEFAULT_GIFT_REWARDS.length],
      };
      return normalizeInteractiveGamePackage({
        ...base,
        questions: [...base.questions, added],
      });
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold backdrop-blur">
              <Gamepad2 className="h-4 w-4" />
              <span>Hoạt động dạy học tương tác · SGK Kết nối tri thức 2018</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">
              Tạo Trò chơi &amp; Hoạt động Tương tác
            </h1>
            <p className="text-sm text-blue-100 max-w-2xl">
              Soạn nhanh trò chơi Rung chuông vàng, Đường lên đỉnh, Lật mảnh ghép &amp; Hộp quà từ bài SGK hoặc tài liệu có sẵn. Trình chiếu trực tiếp trên lớp và giao link cho học sinh làm tại nhà.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-white/15 p-1.5 rounded-xl backdrop-blur">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeTab === 'studio'
                  ? 'bg-white text-blue-700 shadow'
                  : 'text-white hover:bg-white/15'
              }`}
            >
              Tạo &amp; Biên tập trò chơi
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('library');
                refreshSavedGames();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeTab === 'library'
                  ? 'bg-white text-blue-700 shadow'
                  : 'text-white hover:bg-white/15'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Kho trò chơi &amp; Điểm HS ({savedGames.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
            statusMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : statusMessage.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          <span>{statusMessage.text}</span>
          {needsKeyHint && teacherSession && (
            <button
              type="button"
              onClick={() => openGeminiKeyModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Cài đặt Gemini API Key</span>
            </button>
          )}
        </div>
      )}

      {activeTab === 'studio' ? (
        <div className="space-y-6">
          {/* Step 1: Select Game Motif */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
              Bước 1. Chọn mô típ trò chơi tương tác
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {INTERACTIVE_GAME_MODES.map((m) => {
                const active = selectedMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectGameMode(m.id)}
                    className={`text-left rounded-2xl border-2 p-4 transition-all space-y-2 ${
                      active
                        ? `${m.cardBorder} ring-2 ring-blue-300 shadow-sm`
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${m.accentGradient} text-white`}
                        >
                          {m.id === 'golden_bell' ? (
                            <BellRing className="h-4 w-4" />
                          ) : m.id === 'road_to_peak' ? (
                            <Mountain className="h-4 w-4" />
                          ) : (
                            <Gift className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-extrabold text-slate-900">{m.name}</p>
                          <p className="text-[11px] font-semibold text-slate-500">{m.tagline}</p>
                        </div>
                      </div>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{m.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: 3 Input Sources */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
                Bước 2. Chọn nguồn nội dung &amp; Cấu hình câu hỏi
              </h2>
              <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setSourceMode('kntt')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    sourceMode === 'kntt'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  1. Chọn bài SGK (KNTT 2018)
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('topic')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    sourceMode === 'topic'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  2. Chủ đề / Yêu cầu tự do
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('upload')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    sourceMode === 'upload'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  3. Tải bộ câu hỏi / Kho đề
                </button>
              </div>
            </div>

            {/* Common Subject / Grade / Count / Time Config */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Môn học</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as ExamSubject)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {EXAM_SUBJECTS_LIST.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Khối lớp</label>
                <select
                  value={grade}
                  onChange={(e) => setGrade(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {GRADES_LIST.map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Số câu hỏi</label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {[5, 6, 8, 10, 12, 15, 20].map((c) => (
                    <option key={c} value={c}>
                      {c} câu hỏi
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Thời gian / câu
                </label>
                <select
                  value={secondsPerQuestion}
                  onChange={(e) => setSecondsPerQuestion(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {[15, 20, 30, 45, 60].map((sec) => (
                    <option key={sec} value={sec}>
                      {sec} giây
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mức độ</label>
                <select
                  value={cognitiveProfile}
                  onChange={(e) => setCognitiveProfile(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {GAME_COGNITIVE_PROFILES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mode 1: KNTT Curriculum Selector */}
            {sourceMode === 'kntt' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-blue-900">
                    Mạch kiến thức &amp; Bài học SGK Kết nối tri thức ({subject} · Lớp {grade})
                  </p>
                  <div className="flex items-center gap-1.5 text-xs">
                    {(['all', '1', '2'] as const).map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => setSemesterFilter(sem)}
                        className={`rounded-lg px-2.5 py-1 font-bold ${
                          semesterFilter === sem
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {sem === 'all' ? 'Cả năm' : `Học kỳ ${sem}`}
                      </button>
                    ))}
                  </div>
                </div>

                {knttChapters.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Chương / Chủ đề SGK
                      </label>
                      <select
                        value={selectedChapterIdx}
                        onChange={(e) => {
                          setSelectedChapterIdx(Number(e.target.value));
                          setSelectedUnitIdx(0);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                      >
                        {knttChapters.map((ch, idx) => (
                          <option key={ch.chapterName} value={idx}>
                            {ch.chapterName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Bài học / Đơn vị kiến thức cụ thể
                      </label>
                      <select
                        value={selectedUnitIdx}
                        onChange={(e) => setSelectedUnitIdx(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                      >
                        {(activeChapter?.units || []).map((unit, idx) => (
                          <option key={unit.unitName} value={idx}>
                            {unit.unitName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Chưa có mục lục chi tiết cho tổ hợp này, bạn có thể nhập ghi chú tên bài ở ô dưới.
                  </p>
                )}

                {activeUnit && (
                  <p className="text-[11px] text-slate-600 bg-white rounded-lg border border-blue-100 p-2.5">
                    <b>Yêu cầu cần đạt trọng tâm:</b> {activeUnit.bietYccd} {activeUnit.hieuYccd}
                  </p>
                )}

                <input
                  type="text"
                  value={topicPrompt}
                  onChange={(e) => setTopicPrompt(e.target.value)}
                  placeholder="Yêu cầu bổ sung cho bài này (tùy chọn, VD: Tập trung dạng tính đạo hàm hợp, thêm câu thực tế...)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {/* Mode 2: Free Topic */}
            {sourceMode === 'topic' && (
              <div className="space-y-2.5">
                <textarea
                  rows={3}
                  value={topicPrompt}
                  onChange={(e) => setTopicPrompt(e.target.value)}
                  placeholder={`Ví dụ: Tạo 10 câu hỏi Rung chuông vàng ôn tập Hàm số bậc hai và Phương trình quy về bậc hai cho học sinh lớp 10 (mỗi câu 20s, có bài toán thực tế nhẹ)...`}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    `Khởi động 5 phút bài mới (${subject} ${grade})`,
                    `Ôn tập củng cố trọng tâm cuối tiết (${subject} ${grade})`,
                    `Thi đua giữa kỳ chuẩn SGK Kết nối tri thức (${subject} ${grade})`,
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setTopicPrompt(chip)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:border-blue-200"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mode 3: Upload File / Paste / Existing Exam Bank */}
            {sourceMode === 'upload' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Cách A: Tải tệp đề / câu hỏi (.docx, .pdf, .txt)
                    </label>
                    <input
                      type="file"
                      accept=".docx,.pdf,.txt,.md"
                      onChange={(e) => handleFileUploadSelect(e.target.files?.[0] || null)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-bold file:text-blue-700"
                    />
                    {extractingFile && (
                      <p className="text-xs text-blue-600 font-semibold flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang đọc tệp...
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Cách B: Lấy trực tiếp từ Kho đề trên hệ thống
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={selectedBankExamId}
                        onChange={(e) => setSelectedBankExamId(e.target.value)}
                        className="flex-1 min-w-[160px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                      >
                        {bankExams.length === 0 ? (
                          <option value="">-- Chưa có đề trong kho --</option>
                        ) : (
                          bankExams.map((ex) => (
                            <option key={ex.id} value={ex.id}>
                              {ex.title}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedBankExamId || loadingBankQuestions}
                        onClick={() => handleImportFromExamBank(false)}
                        className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Nạp ngay (0 AI)
                      </button>
                      <button
                        type="button"
                        disabled={!selectedBankExamId || loadingBankQuestions}
                        onClick={() => handleImportFromExamBank(true)}
                        className="rounded-xl border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        Chuyển vào ô văn bản
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">
                      Cách C: Hoặc dán trực tiếp văn bản câu hỏi tại đây
                    </label>
                    <button
                      type="button"
                      disabled={!uploadedText.trim()}
                      onClick={handleQuickParsePastedText}
                      className="text-xs font-bold text-emerald-700 hover:underline disabled:opacity-40"
                    >
                      Tách nhanh câu chuẩn (không cần AI)
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={uploadedText}
                    onChange={(e) => setUploadedText(e.target.value)}
                    placeholder="Dán danh sách câu hỏi dạng Câu 1: ... A. ... B. ... C. ... D. ... Đáp án: A ... hoặc đoạn văn bản tài liệu để AI chuẩn hóa thành trò chơi."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Primary AI Generate Button */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                Sử dụng <b>gemini-2.5-flash</b> (dự phòng <b>gemini-2.5-flash-lite</b>) &amp; tự xoay API Key ·{' '}
                {hasTeacherGeminiKey ? 'API Key đã sẵn sàng' : 'Có thể cài đặt API Key cá nhân ở góc trên'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addBlankQuestion}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tự soạn thủ công</span>
                </button>
                <button
                  type="button"
                  onClick={handleGenerateWithAi}
                  disabled={generating}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:opacity-95 disabled:opacity-60"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang tạo bộ câu hỏi trò chơi...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" />
                      <span>Tạo trò chơi bằng AI</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Step 3: Game Editor + Classroom Launcher + Homework Link */}
          {gameDoc && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-1 flex-1 min-w-[260px]">
                  <input
                    type="text"
                    value={gameDoc.title}
                    onChange={(e) =>
                      setGameDoc((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                    }
                    className="w-full text-lg font-black text-slate-900 border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none pb-0.5"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      Mã về nhà: <strong className="font-mono text-emerald-700">{gameDoc.share_code}</strong>
                    </span>
                    <span>•</span>
                    <span>{gameDoc.questions.length} câu hỏi</span>
                    {lastModelUsed && (
                      <>
                        <span>•</span>
                        <span>Model: {lastModelUsed}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveGame}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    <span>Lưu trò chơi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyHomeworkLink(gameDoc)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedCode ? 'Đã chép Link!' : 'Giao về nhà (Copy Link)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPresentingGame(normalizeInteractiveGamePackage({ ...gameDoc, mode: selectedMode }))
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2.5 text-sm font-black text-white shadow hover:opacity-95"
                  >
                    <Play className="h-4 w-4" />
                    <span>Trình chiếu lớp học</span>
                  </button>
                </div>
              </div>

              {/* Game Options Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Thông điệp mở khóa (Lật mảnh ghép)
                  </label>
                  <input
                    type="text"
                    value={gameDoc.secret_picture_caption || ''}
                    onChange={(e) =>
                      setGameDoc((prev) =>
                        prev ? { ...prev, secret_picture_caption: e.target.value } : prev
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã chơi về nhà
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={gameDoc.share_code}
                      onChange={(e) =>
                        setGameDoc((prev) =>
                          prev ? { ...prev, share_code: e.target.value.toUpperCase() } : prev
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono font-bold uppercase"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setGameDoc((prev) =>
                          prev ? { ...prev, share_code: generateGameShareCode(subject) } : prev
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-semibold hover:bg-slate-100"
                    >
                      Đổi
                    </button>
                  </div>
                </div>
                <label className="flex items-center gap-2 font-semibold text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gameDoc.homework_enabled}
                    onChange={(e) =>
                      setGameDoc((prev) =>
                        prev ? { ...prev, homework_enabled: e.target.checked } : prev
                      )
                    }
                    className="h-4 w-4 rounded text-blue-600"
                  />
                  <span>Mở giao bài tập về nhà</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gameDoc.sound_enabled_default}
                    onChange={(e) =>
                      setGameDoc((prev) =>
                        prev ? { ...prev, sound_enabled_default: e.target.checked } : prev
                      )
                    }
                    className="h-4 w-4 rounded text-blue-600"
                  />
                  <span>Bật âm thanh mặc định</span>
                </label>
              </div>

              {/* Editable Questions List */}
              <div className="space-y-4">
                {gameDoc.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-black text-white">
                          Câu {q.order}
                        </span>
                        <select
                          value={q.stage_type}
                          onChange={(e) =>
                            updateQuestionField(idx, (cur) => ({
                              ...cur,
                              stage_type: e.target.value as InteractiveGameQuestion['stage_type'],
                              points:
                                e.target.value === 'boss'
                                  ? 30
                                  : e.target.value === 'speed_up'
                                  ? 20
                                  : 10,
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        >
                          <option value="normal">Câu thường (10đ)</option>
                          <option value="speed_up">Tăng tốc (20đ)</option>
                          <option value="boss">Về đích (30đ)</option>
                        </select>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          value={q.points}
                          onChange={(e) =>
                            updateQuestionField(idx, (cur) => ({
                              ...cur,
                              points: Number(e.target.value) || 10,
                            }))
                          }
                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-center"
                          title="Điểm câu này"
                        />
                        <input
                          type="text"
                          value={q.gift_reward || ''}
                          onChange={(e) =>
                            updateQuestionField(idx, (cur) => ({
                              ...cur,
                              gift_reward: e.target.value,
                            }))
                          }
                          placeholder="Phần quà hộp..."
                          className="w-36 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                          title="Phần thưởng nếu dùng cho Hộp quà"
                        />
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, 1)}
                          disabled={idx === gameDoc.questions.length - 1}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeQuestion(idx)}
                          disabled={gameDoc.questions.length <= 1}
                          className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={q.prompt}
                          onChange={(e) =>
                            updateQuestionField(idx, (cur) => ({ ...cur, prompt: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                        />
                        {q.options.length > 0 && (
                          <div className="grid grid-cols-2 gap-2">
                            {q.options.map((opt) => (
                              <div key={opt.label} className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuestionField(idx, (cur) => ({
                                      ...cur,
                                      correct_answer: opt.label,
                                    }))
                                  }
                                  className={`h-7 w-7 shrink-0 rounded-lg text-xs font-black ${
                                    q.correct_answer.toUpperCase() === opt.label
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                  title="Bấm để đặt làm đáp án đúng"
                                >
                                  {opt.label}
                                </button>
                                <input
                                  type="text"
                                  value={opt.text}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateQuestionField(idx, (cur) => ({
                                      ...cur,
                                      options: cur.options.map((o) =>
                                        o.label === opt.label ? { ...o, text: val } : o
                                      ),
                                    }));
                                  }}
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                        <input
                          type="text"
                          value={q.explanation}
                          onChange={(e) =>
                            updateQuestionField(idx, (cur) => ({
                              ...cur,
                              explanation: e.target.value,
                            }))
                          }
                          placeholder="Giải thích ngắn gọn hiển thị sau khi công bố đáp án..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>

                      {/* Live KaTeX Preview Box */}
                      <div className="rounded-xl border border-blue-100 bg-white p-3.5 text-xs space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-blue-600">
                          Xem trước hiển thị Toán / Ký hiệu
                        </p>
                        <div className="text-sm font-semibold text-slate-900">
                          <MathRenderer content={q.prompt} />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          {q.options.map((opt) => (
                            <div
                              key={opt.label}
                              className={`rounded-lg px-2 py-1 border ${
                                q.correct_answer.toUpperCase() === opt.label
                                  ? 'border-emerald-300 bg-emerald-50 font-bold text-emerald-900'
                                  : 'border-slate-100 bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="font-bold mr-1">{opt.label}.</span>
                              <MathRenderer content={opt.text} />
                            </div>
                          ))}
                        </div>
                        {q.explanation && (
                          <div className="pt-1 border-t border-slate-100 text-slate-600">
                            <b>Giải thích:</b> <MathRenderer content={q.explanation} />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addBlankQuestion}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  Thêm câu hỏi mới
                </button>
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Tab 2: Saved Library + Student Homework Results Tracker */
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                Danh sách Trò chơi đã lưu &amp; Mã giao về nhà
              </h2>
              <button
                type="button"
                onClick={refreshSavedGames}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Làm mới
              </button>
            </div>

            {loadingLibrary ? (
              <p className="text-sm text-slate-500 py-6 text-center">Đang tải kho trò chơi...</p>
            ) : savedGames.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                Chưa có trò chơi nào được lưu. Hãy tạo ở tab bên cạnh và bấm &ldquo;Lưu trò chơi&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {savedGames.map((item) => {
                  const mMeta =
                    INTERACTIVE_GAME_MODES.find((m) => m.id === item.mode) ||
                    INTERACTIVE_GAME_MODES[0];
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                            {mMeta.name}
                          </span>
                          <span className="font-mono text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            Mã: {item.share_code}
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900">{item.title}</h3>
                        <p className="text-xs text-slate-600">
                          {item.subject} · Lớp {item.grade} · {item.questions.length} câu ·{' '}
                          <b>{item.attempt_count ?? 0}</b> lượt HS làm
                          {typeof item.avg_score === 'number' ? ` · TB ${item.avg_score}đ` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70">
                        <button
                          type="button"
                          onClick={() => setPresentingGame(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                        >
                          <Play className="h-3.5 w-3.5" /> Trình chiếu
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyHomeworkLink(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <Copy className="h-3.5 w-3.5" /> Copy Link
                        </button>
                        <a
                          href={`/play/${item.share_code}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Mở link
                        </a>
                        <button
                          type="button"
                          onClick={() => handleOpenTracking(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                        >
                          <BarChart3 className="h-3.5 w-3.5" /> Điểm HS
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGameDoc(item);
                            setSelectedMode(item.mode);
                            setActiveTab('studio');
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedGame(item)}
                          className="ml-auto rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Student Attempts Tracker Panel */}
          {trackingGame && (
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Bảng tổng hợp điểm Bài tập về nhà: {trackingGame.title}
                  </h3>
                  <p className="text-xs text-slate-600">
                    Mã chơi: <b className="font-mono">{trackingGame.share_code}</b> · Tổng số lượt nộp:{' '}
                    <b>{trackingAttempts.length}</b>
                  </p>
                </div>
                {trackingAttempts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportAttemptsCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Xuất Excel (.csv)
                  </button>
                )}
              </div>

              {loadingAttempts ? (
                <p className="text-sm text-slate-500 py-4 text-center">Đang tải danh sách điểm...</p>
              ) : trackingAttempts.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center rounded-xl border border-dashed border-slate-300">
                  Chưa có học sinh nào nộp bài qua mã {trackingGame.share_code}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                        <th className="py-2.5 px-3 font-bold">#</th>
                        <th className="py-2.5 px-3 font-bold">Học sinh</th>
                        <th className="py-2.5 px-3 font-bold">Lớp</th>
                        <th className="py-2.5 px-3 font-bold">Điểm số</th>
                        <th className="py-2.5 px-3 font-bold">Số câu đúng</th>
                        <th className="py-2.5 px-3 font-bold">Thời gian</th>
                        <th className="py-2.5 px-3 font-bold">Thời điểm nộp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trackingAttempts.map((att, idx) => (
                        <tr key={att.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">{att.student_name}</td>
                          <td className="py-2.5 px-3 text-slate-600">{att.class_name || '—'}</td>
                          <td className="py-2.5 px-3 font-black text-blue-700">
                            {att.score}/{att.max_score}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-emerald-700">
                            <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />
                            {att.correct_count}/{att.total_questions}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{att.duration_seconds}s</td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {new Date(att.submitted_at).toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Classroom Presenter Fullscreen Overlay */}
      {presentingGame && (
        <GameClassroomPresenter
          game={presentingGame}
          onClose={() => setPresentingGame(null)}
        />
      )}
    </div>
  );
}
