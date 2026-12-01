'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Camera,
  ImagePlus,
  Trash2,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Sparkles,
  FileWarning,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import {
  MathRenderer,
  getOptionsGridClass,
  renderQuestionContent,
} from './MathRenderer';
import { QuestionFigure } from './QuestionFigure';
import {
  compressHandwritingImage,
  formatFileSize,
} from '@/lib/imageCompression';
import {
  applyAntiCheatPenalty,
  computeFinalScore,
  getSubmissionViolationSummary,
  gradeObjectiveQuestions,
  preserveSubmissionAntiCheat,
} from '@/lib/scoring';
import { getBrowserSavedSupabaseCredentials } from '@/lib/supabase';
import {
  getStudentSubmission,
  listStudentsByClass,
  loadExamRoomBundle,
  updateSubmissionScore,
  uploadEssayImage,
  upsertSubmission,
} from '@/lib/db';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import type {
  ClassRecord,
  EssayQuestionGrade,
  ExamAssignmentRecord,
  ExamQuestionRecord,
  ExamRecord,
  MultipleChoiceOption,
  StudentRecord,
  SubmissionRecord,
} from '@/lib/types';

interface QueuedEssayImage {
  id: string;
  file: File;
  previewUrl: string;
  originalSize: number;
  compressedSize: number;
}

interface ShuffledOptionItem {
  displayLabel: 'A' | 'B' | 'C' | 'D';
  originalLabel: 'A' | 'B' | 'C' | 'D';
  text: string;
}

interface AntiCheatOverride {
  tabSwitchCount: number;
  penaltyPercent: number;
  violationStatus: 'valid' | 'warning_20_percent' | 'violated';
  violationNote?: string;
}

const TAB_AWAY_GRACE_MS = 5000;

function isEditableFormTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

function hashStringToSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: T[], seedInput: string): T[] {
  const arr = [...items];
  let seed = hashStringToSeed(seedInput);
  const nextRand = () => {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function formatWaitingCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const days = Math.floor(safe / 86400);
  const rem = safe % 86400;
  const hrs = Math.floor(rem / 3600);
  const mins = Math.floor((rem % 3600) / 60);
  const secs = rem % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return days > 0 ? `${days} ngày ${hms}` : hms;
}

interface ExamRoomProps {
  examId: string;
}

export function ExamRoom({ examId }: ExamRoomProps) {
  const { db, dbProvider } = useSupabase();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exam, setExam] = useState<ExamRecord | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionRecord[]>([]);
  const [assignments, setAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [lockedAssignmentId, setLockedAssignmentId] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [lobbyNowMs, setLobbyNowMs] = useState<number>(() => Date.now());

  // Lobby selection
  const [selectedClassId, setSelectedClassId] = useState('');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentFilter, setStudentFilter] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [accessPinInput, setAccessPinInput] = useState('');
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // Active exam state
  const [phase, setPhase] = useState<'lobby' | 'taking' | 'submitted'>('lobby');
  const [activeAssignment, setActiveAssignment] = useState<ExamAssignmentRecord | null>(null);
  const [activeStudent, setActiveStudent] = useState<StudentRecord | null>(null);
  const [startedAtIso, setStartedAtIso] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Student answers
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [tfAnswers, setTfAnswers] = useState<
    Record<string, Record<string, boolean | null>>
  >({});
  const [shortAnswers, setShortAnswers] = useState<Record<string, string>>({});
  const [essayImageQueue, setEssayImageQueue] = useState<
    Record<string, QueuedEssayImage[]>
  >({});
  const [compressingId, setCompressingId] = useState<string | null>(null);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitStatusText, setSubmitStatusText] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedSubmission, setCompletedSubmission] =
    useState<SubmissionRecord | null>(null);
  const [essayGradingStatus, setEssayGradingStatus] = useState<
    'idle' | 'grading' | 'retrying' | 'done' | 'error'
  >('idle');
  const [essayGradingNotice, setEssayGradingNotice] = useState<string | null>(null);

  // Anti-cheat tab-switch & blur detection state
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [penaltyPercent, setPenaltyPercent] = useState(0);
  const [showStrike1Warning, setShowStrike1Warning] = useState(false);
  const [examLockedByViolation, setExamLockedByViolation] = useState(false);

  const isMountedRef = useRef(true);
  const hasAutoSubmittedRef = useRef(false);
  const submitLatestRef = useRef<
    (isAuto?: boolean, antiCheatOverride?: AntiCheatOverride) => Promise<void>
  >(async () => {});
  const saveAntiCheatCheckpointRef = useRef<(nextCount: number) => Promise<void>>(
    async () => {}
  );
  const tabSwitchCountRef = useRef(0);
  const penaltyPercentRef = useRef(0);
  const awayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const awayStartedAtRef = useRef<number | null>(null);
  const filePickerActiveUntilRef = useRef<number>(0);

  const pauseAntiCheatForFilePicker = useCallback(() => {
    // Tạm dừng giám sát khi học sinh mở bộ chọn ảnh / camera của hệ điều hành
    filePickerActiveUntilRef.current = Date.now() + 90_000;
    if (awayTimerRef.current) {
      clearTimeout(awayTimerRef.current);
      awayTimerRef.current = null;
    }
    awayStartedAtRef.current = null;
  }, []);

  const resumeAntiCheatAfterFilePicker = useCallback((delayMs = 1500) => {
    filePickerActiveUntilRef.current = Math.min(
      filePickerActiveUntilRef.current || Date.now() + delayMs,
      Date.now() + delayMs
    );
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const syncServerClock = useCallback(async (): Promise<number> => {
    try {
      const res = await fetch('/api/time', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { serverMs?: number; serverNow?: string };
        const serverMs =
          typeof data.serverMs === 'number'
            ? data.serverMs
            : data.serverNow
            ? new Date(data.serverNow).getTime()
            : NaN;
        if (!Number.isNaN(serverMs)) {
          const offset = serverMs - Date.now();
          setServerOffsetMs(offset);
          setLobbyNowMs(serverMs);
          return serverMs;
        }
      }
    } catch {
      // Fallback to existing offset
    }
    return Date.now() + serverOffsetMs;
  }, [serverOffsetMs]);

  useEffect(() => {
    const loadExamAndAssignments = async () => {
      setLoading(true);
      setLoadError(null);

      try {
        const bundle = await loadExamRoomBundle(db, examId);
        setExam(bundle.exam);
        setQuestions(bundle.questions);
        setAssignments(bundle.assignments);
        setLockedAssignmentId(bundle.lockedAssignmentId || null);

        if (bundle.serverNow) {
          const srvMs = new Date(bundle.serverNow).getTime();
          if (!Number.isNaN(srvMs)) {
            setServerOffsetMs(srvMs - Date.now());
            setLobbyNowMs(srvMs);
          }
        }

        if (bundle.assignments.length > 0) {
          setSelectedClassId(bundle.assignments[0].class_id);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Lỗi tải thông tin phòng thi.'
        );
      } finally {
        setLoading(false);
      }
    };

    loadExamAndAssignments();
  }, [db, examId]);

  useEffect(() => {
    if (phase !== 'lobby') return;
    setLobbyNowMs(Date.now() + serverOffsetMs);
    const timer = setInterval(() => {
      setLobbyNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, serverOffsetMs]);

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.class_id === selectedClassId) || null,
    [assignments, selectedClassId]
  );

  useEffect(() => {
    const loadClassStudents = async () => {
      if (!selectedClassId) {
        setStudents([]);
        return;
      }
      setLoadingStudents(true);
      setSelectedStudentId('');
      try {
        const list = await listStudentsByClass(
          db,
          selectedClassId,
          selectedAssignment?.id
        );
        setStudents(list);
      } catch (err) {
        console.error('Lỗi tải danh sách học sinh:', err);
      } finally {
        setLoadingStudents(false);
      }
    };

    loadClassStudents();
  }, [db, selectedClassId, selectedAssignment?.id]);

  const filteredStudents = useMemo(() => {
    const q = studentFilter.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q)
    );
  }, [students, studentFilter]);

  const sessionStorageKey = useMemo(() => {
    if (!activeAssignment || !activeStudent) return '';
    return `thuanphan_exam_${activeAssignment.id}_${activeStudent.id}`;
  }, [activeAssignment, activeStudent]);

  // Persist draft answers & anti-cheat state locally
  useEffect(() => {
    if (phase !== 'taking' || !sessionStorageKey) return;
    try {
      localStorage.setItem(
        sessionStorageKey,
        JSON.stringify({
          startedAtIso,
          mcAnswers,
          tfAnswers,
          shortAnswers,
          tabSwitchCount,
          penaltyPercent,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    phase,
    sessionStorageKey,
    startedAtIso,
    mcAnswers,
    tfAnswers,
    shortAnswers,
    tabSwitchCount,
    penaltyPercent,
  ]);

  const orderedParts = useMemo(() => {
    const mc = questions.filter((q) => q.part === 'multiple_choice');
    const tf = questions.filter((q) => q.part === 'true_false');
    const sa = questions.filter((q) => q.part === 'short_answer');
    const es = questions.filter((q) => q.part === 'essay');

    const seedBase =
      activeAssignment && activeStudent
        ? `${activeAssignment.id}_${activeStudent.id}`
        : 'default';

    const maybeShuffle = (list: ExamQuestionRecord[], salt: string) =>
      activeAssignment?.shuffle_questions
        ? seededShuffle(list, `${seedBase}_${salt}`)
        : list;

    return {
      mc: maybeShuffle(mc, 'mc'),
      tf: maybeShuffle(tf, 'tf'),
      sa: maybeShuffle(sa, 'sa'),
      es: maybeShuffle(es, 'es'),
    };
  }, [questions, activeAssignment, activeStudent]);

  const getDisplayOptions = useCallback(
    (q: ExamQuestionRecord): ShuffledOptionItem[] => {
      const baseOptions: MultipleChoiceOption[] = q.content?.options || [];
      const labels: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
      const arranged =
        activeAssignment?.shuffle_options && activeStudent
          ? seededShuffle(
              baseOptions,
              `${activeAssignment.id}_${activeStudent.id}_${q.id}`
            )
          : baseOptions;

      return arranged.map((opt, idx) => ({
        displayLabel: labels[idx] || opt.label,
        originalLabel: opt.label,
        text: opt.text,
      }));
    },
    [activeAssignment, activeStudent]
  );

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment) return;
    setLobbyError(null);

    const chosenStudent =
      students.find((s) => s.id === selectedStudentId) ||
      (filteredStudents.length === 1 ? filteredStudents[0] : null);

    if (!chosenStudent) {
      setLobbyError('Vui lòng chọn đúng Họ tên / Số báo danh của bạn.');
      return;
    }

    if (selectedAssignment.require_access_code) {
      const expectedPin = (chosenStudent.access_code || '').trim().toUpperCase();
      const expectedCode = (chosenStudent.student_code || '').trim().toUpperCase();
      const entered = accessPinInput.trim().toUpperCase();
      if (!entered || (entered !== expectedPin && entered !== expectedCode)) {
        setLobbyError('Mã truy cập cá nhân / SBD chưa chính xác.');
        return;
      }
    }

    const nowMs = await syncServerClock();
    const startMs = new Date(selectedAssignment.start_time).getTime();
    const endMs = new Date(selectedAssignment.end_time).getTime();

    if (nowMs < startMs) {
      setLobbyError(
        `Phòng thi chưa mở theo giờ máy chủ. Thời gian mở đề: ${new Date(
          selectedAssignment.start_time
        ).toLocaleString('vi-VN')}.`
      );
      return;
    }

    // Kiểm tra học sinh đã nộp bài trước đó chưa
    const existingSub = await getStudentSubmission(
      db,
      selectedAssignment.id,
      chosenStudent.id
    );

    if (existingSub && existingSub.status !== 'in_progress') {
      setActiveAssignment(selectedAssignment);
      setActiveStudent(chosenStudent);
      setCompletedSubmission(existingSub);
      setPhase('submitted');
      return;
    }

    if (nowMs > endMs) {
      setLobbyError(
        `Phòng thi đã đóng theo giờ máy chủ (${new Date(
          selectedAssignment.end_time
        ).toLocaleString('vi-VN')}).`
      );
      return;
    }

    const storageKey = `thuanphan_exam_${selectedAssignment.id}_${chosenStudent.id}`;
    let restoredStartedAt = existingSub?.started_at || new Date(nowMs).toISOString();
    let restoredMcAnswers = existingSub?.mc_answers || {};
    let restoredTfAnswers = existingSub?.tf_answers || {};
    let restoredShortAnswers = existingSub?.short_answers || {};
    let restoredSwitches = Math.max(
      0,
      Number(
        existingSub?.tab_switch_count ??
          existingSub?.auto_score?.tab_switch_count ??
          0
      )
    );
    let restoredPenalty = Math.max(
      0,
      Number(
        existingSub?.penalty_percent ??
          existingSub?.auto_score?.penalty_percent ??
          0
      )
    );

    try {
      const savedRaw = localStorage.getItem(storageKey);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as {
          startedAtIso?: string;
          mcAnswers?: Record<string, string>;
          tfAnswers?: Record<string, Record<string, boolean | null>>;
          shortAnswers?: Record<string, string>;
          tabSwitchCount?: number;
          penaltyPercent?: number;
        };
        if (!existingSub?.started_at && saved.startedAtIso) {
          restoredStartedAt = saved.startedAtIso;
        }
        if (saved.mcAnswers && Object.keys(saved.mcAnswers).length > 0) {
          restoredMcAnswers = { ...restoredMcAnswers, ...saved.mcAnswers };
        }
        if (saved.tfAnswers && Object.keys(saved.tfAnswers).length > 0) {
          restoredTfAnswers = { ...restoredTfAnswers, ...saved.tfAnswers };
        }
        if (saved.shortAnswers && Object.keys(saved.shortAnswers).length > 0) {
          restoredShortAnswers = { ...restoredShortAnswers, ...saved.shortAnswers };
        }
        if (typeof saved.tabSwitchCount === 'number') {
          restoredSwitches = Math.max(restoredSwitches, saved.tabSwitchCount);
        }
        if (typeof saved.penaltyPercent === 'number') {
          restoredPenalty = Math.max(restoredPenalty, saved.penaltyPercent);
        }
      }
    } catch {
      // Ignore parse error
    }

    if (restoredSwitches >= 2) {
      restoredPenalty = 100;
    } else if (restoredSwitches === 1 && restoredPenalty < 20) {
      restoredPenalty = 20;
    }

    if (Object.keys(restoredMcAnswers).length > 0) setMcAnswers(restoredMcAnswers);
    if (Object.keys(restoredTfAnswers).length > 0) setTfAnswers(restoredTfAnswers);
    if (Object.keys(restoredShortAnswers).length > 0) {
      setShortAnswers(restoredShortAnswers);
    }

    tabSwitchCountRef.current = restoredSwitches;
    penaltyPercentRef.current = restoredPenalty;
    setTabSwitchCount(restoredSwitches);
    setPenaltyPercent(restoredPenalty);
    setShowStrike1Warning(restoredSwitches === 1);
    setExamLockedByViolation(restoredSwitches >= 2);

    const startTimestamp = new Date(restoredStartedAt).getTime();
    const durationDeadline = startTimestamp + selectedAssignment.duration_minutes * 60_000;
    const hardDeadline = Math.min(durationDeadline, endMs);
    const initialRemaining = Math.max(0, Math.floor((hardDeadline - nowMs) / 1000));

    hasAutoSubmittedRef.current = false;
    setActiveAssignment(selectedAssignment);
    setActiveStudent(chosenStudent);
    setStartedAtIso(restoredStartedAt);
    setSecondsLeft(initialRemaining);
    setPhase('taking');
  };

  const handleEssayFilesSelected = async (
    questionId: string,
    files: FileList | null
  ) => {
    if (!files || files.length === 0) return;
    setCompressingId(questionId);
    setSubmitError(null);

    try {
      const results: QueuedEssayImage[] = [];
      for (const file of Array.from(files)) {
        const compressed = await compressHandwritingImage(file);
        results.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: compressed.file,
          previewUrl: compressed.previewUrl,
          originalSize: compressed.originalSize,
          compressedSize: compressed.compressedSize,
        });
      }
      setEssayImageQueue((prev) => ({
        ...prev,
        [questionId]: [...(prev[questionId] || []), ...results],
      }));
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Lỗi nén ảnh bài làm tự luận.'
      );
    } finally {
      setCompressingId(null);
    }
  };

  const handleRemoveQueuedImage = (questionId: string, imageId: string) => {
    setEssayImageQueue((prev) => {
      const current = prev[questionId] || [];
      const removed = current.find((img) => img.id === imageId);
      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return {
        ...prev,
        [questionId]: current.filter((img) => img.id !== imageId),
      };
    });
  };

  const fetchGradeWithRetry = useCallback(
    async <T,>(payloadBody: Record<string, unknown>, maxRetries = 3): Promise<T> => {
      let attempt = 0;

      while (true) {
        try {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
          };
          if (typeof payloadBody.geminiApiKey === 'string' && payloadBody.geminiApiKey.trim()) {
            headers['x-gemini-api-key'] = payloadBody.geminiApiKey.trim();
          }
          const response = await fetch('/api/grade-essay', {
            method: 'POST',
            headers,
            body: JSON.stringify(payloadBody),
          });

          const rawText = await response.text();
          let json = {} as T & { error?: string };
          try {
            json = (rawText ? JSON.parse(rawText) : {}) as T & { error?: string };
          } catch {
            throw new Error(
              `Máy chủ chấm bài trả về phản hồi không hợp lệ (HTTP ${response.status}).`
            );
          }
          if (response.ok) {
            return json;
          }

          const isRetryable =
            response.status === 429 ||
            response.status === 503 ||
            response.status === 504 ||
            (json.error || '').toLowerCase().includes('429') ||
            (json.error || '').toLowerCase().includes('quá tải');

          if (!isRetryable || attempt >= maxRetries) {
            throw new Error(json.error || `Lỗi chấm bài AI (HTTP ${response.status}).`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err || '');
          const isNetworkOrRateLimit =
            msg.includes('429') ||
            msg.includes('503') ||
            msg.toLowerCase().includes('fetch') ||
            msg.toLowerCase().includes('network') ||
            msg.toLowerCase().includes('quá tải');

          if (!isNetworkOrRateLimit || attempt >= maxRetries) {
            throw err instanceof Error ? err : new Error(msg);
          }
        }

        attempt += 1;
        if (isMountedRef.current) {
          setEssayGradingStatus('retrying');
          setEssayGradingNotice(
            `Hệ thống AI đang bận (lỗi 429/quá tải), tự động thử lại sau 5 giây... (lần ${attempt}/${maxRetries})`
          );
        }

        await new Promise((resolve) => setTimeout(resolve, 5000));
        if (!isMountedRef.current) {
          throw new Error('Đã rời khỏi trang.');
        }
        setEssayGradingStatus('grading');
        setEssayGradingNotice(
          'Đang kết nối lại Gemini AI để chấm chi tiết bài tự luận...'
        );
      }
    },
    []
  );

  const runBackgroundEssayGrading = useCallback(
    async (savedSub: SubmissionRecord) => {
      if (orderedParts.es.length === 0) return;

      setEssayGradingStatus('grading');
      setEssayGradingNotice(
        'Bài làm và ảnh viết tay đã lưu an toàn! AI đang chấm bài tự luận ở chế độ nền (bạn có thể giữ trang để xem điểm hoặc đóng trang bất kỳ lúc nào)...'
      );

      try {
        const geminiApiKey = getSavedGeminiKey();

        if (db) {
          const browserCreds =
            dbProvider === 'supabase' ? getBrowserSavedSupabaseCredentials() : null;
          const payload = await fetchGradeWithRetry<{
            submission?: SubmissionRecord;
            error?: string;
          }>({
            submissionId: savedSub.id,
            ...(geminiApiKey ? { geminiApiKey } : {}),
            ...(browserCreds
              ? { supabaseUrl: browserCreds.url, supabaseAnonKey: browserCreds.anonKey }
              : {}),
          });

          if (!isMountedRef.current) return;
          if (payload.submission) {
            setCompletedSubmission(payload.submission);
            setEssayGradingStatus('done');
            setEssayGradingNotice(null);
          } else {
            throw new Error(payload.error || 'Không nhận được dữ liệu chấm bài.');
          }
        } else {
          // Chế độ lưu cục bộ
          const essayGradingMap: Record<string, EssayQuestionGrade> = {};
          const uploadedMap = savedSub.essay_images || {};

          for (const eq of orderedParts.es) {
            const rubric = Array.isArray(eq.answer?.rubric) ? eq.answer.rubric : [];
            const rubricSum = rubric.reduce((acc, r) => acc + (Number(r.points) || 0), 0);
            const maxScore = rubricSum > 0 ? rubricSum : Number(eq.points) || 1;
            const imgs = uploadedMap[eq.id] || [];

            if (imgs.length === 0) {
              essayGradingMap[eq.id] = {
                question_id: eq.id,
                question_number: eq.question_number,
                score: 0,
                max_score: maxScore,
                overall_comment: 'Học sinh chưa tải ảnh bài làm tự luận cho câu hỏi này.',
                steps: rubric.map((r, rIdx) => ({
                  step: r.step || `Bước ${rIdx + 1}`,
                  description: r.description,
                  max_points: r.points,
                  earned_points: 0,
                  status: 'missing',
                  feedback: 'Không có bài làm trong ảnh.',
                })),
                graded_at: new Date().toISOString(),
              };
              continue;
            }

            const gradeJson = await fetchGradeWithRetry<{
              grading?: EssayQuestionGrade;
              error?: string;
            }>({
              questionId: eq.id,
              questionNumber: eq.question_number,
              questionPrompt: eq.content?.prompt || '',
              solution: eq.answer?.solution || '',
              rubric,
              maxScore,
              imageUrls: imgs,
              ...(geminiApiKey ? { geminiApiKey } : {}),
            });

            if (gradeJson.grading) {
              essayGradingMap[eq.id] = gradeJson.grading;
            }
          }

          const rawRecomputed = gradeObjectiveQuestions(
            questions,
            savedSub.mc_answers || {},
            savedSub.tf_answers || {},
            savedSub.short_answers || {},
            essayGradingMap
          );
          const recomputedAuto = preserveSubmissionAntiCheat(rawRecomputed, savedSub);
          const recomputedFinal = computeFinalScore(recomputedAuto);

          const updatedSub = await updateSubmissionScore(null, savedSub.id, {
            auto_score: recomputedAuto,
            final_score: recomputedFinal,
            status: 'graded',
            tab_switch_count: recomputedAuto.tab_switch_count ?? 0,
            penalty_percent: recomputedAuto.penalty_percent ?? 0,
            violation_note: recomputedAuto.violation_note || null,
          });

          if (!isMountedRef.current) return;
          setCompletedSubmission(updatedSub);
          setEssayGradingStatus('done');
          setEssayGradingNotice(null);
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setEssayGradingStatus('error');
        setEssayGradingNotice(
          `Bài làm và ảnh viết tay đã được lưu an toàn lên hệ thống, nhưng AI chấm tự luận tạm bận: ${
            err instanceof Error ? err.message : 'Lỗi kết nối.'
          } Giáo viên hoặc bạn có thể bấm thử chấm lại.`
        );
      }
    },
    [db, dbProvider, orderedParts.es, questions, fetchGradeWithRetry]
  );

  const handleSubmitExam = useCallback(
    async (isAutoSubmit = false, antiCheatOverride?: AntiCheatOverride) => {
      if (!exam || !activeAssignment || !activeStudent || submitting) {
        return;
      }

      if (
        !isAutoSubmit &&
        !window.confirm('Bạn có chắc chắn muốn nộp bài thi ngay bây giờ?')
      ) {
        return;
      }

      const effectiveSwitches = Math.max(
        tabSwitchCountRef.current,
        antiCheatOverride?.tabSwitchCount ?? 0
      );
      const effectivePenalty =
        antiCheatOverride?.penaltyPercent !== undefined
          ? antiCheatOverride.penaltyPercent
          : effectiveSwitches >= 2
          ? 100
          : effectiveSwitches === 1
          ? Math.max(20, penaltyPercentRef.current)
          : penaltyPercentRef.current;
      const effectiveViolationStatus =
        antiCheatOverride?.violationStatus ||
        (effectiveSwitches >= 2 || effectivePenalty >= 100
          ? 'violated'
          : effectiveSwitches === 1 || effectivePenalty > 0
          ? 'warning_20_percent'
          : 'valid');
      const effectiveViolationNote =
        antiCheatOverride?.violationNote ||
        (effectiveViolationStatus === 'violated'
          ? 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)'
          : effectiveViolationStatus === 'warning_20_percent'
          ? 'Trừ 20% điểm (Chuyển tab lần 1)'
          : undefined);

      setSubmitting(true);
      setSubmitError(null);
      setSubmitStatusText(
        effectiveViolationStatus === 'violated'
          ? 'Đang khóa bài và ghi nhận VI PHẠM QUY CHẾ (Chuyển tab lần 2)...'
          : 'Đang tải ảnh bài làm và lưu bài lên hệ thống...'
      );

      try {
        const uploadedEssayUrls: Record<string, string[]> = {};

        for (const eq of orderedParts.es) {
          const queued = essayImageQueue[eq.id] || [];
          if (queued.length === 0) continue;

          const urls: string[] = [];
          for (let i = 0; i < queued.length; i += 1) {
            const url = await uploadEssayImage(db, {
              examId: exam.id,
              studentId: activeStudent.id,
              questionId: eq.id,
              index: i,
              file: queued[i].file,
            });
            urls.push(url);
          }

          uploadedEssayUrls[eq.id] = urls;
        }

        const rawBreakdown = gradeObjectiveQuestions(
          questions,
          mcAnswers,
          tfAnswers,
          shortAnswers
        );
        const objectiveBreakdown = applyAntiCheatPenalty(rawBreakdown, {
          tabSwitchCount: effectiveSwitches,
          penaltyPercent: effectivePenalty,
          violationStatus: effectiveViolationStatus,
          ...(effectiveViolationNote ? { violationNote: effectiveViolationNote } : {}),
        });
        const initialFinalScore = computeFinalScore(objectiveBreakdown);
        const hasEssayQuestions = orderedParts.es.length > 0;
        const hasAnyEssayImages = Object.values(uploadedEssayUrls).some(
          (arr) => arr.length > 0
        );

        // 1. Lưu NGAY bài làm + ảnh lên Cloud DB trước để học sinh nhận xác nhận tức thì
        const savedSubmission = await upsertSubmission(db, {
          assignment_id: activeAssignment.id,
          student_id: activeStudent.id,
          started_at: startedAtIso || new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          status: hasEssayQuestions && hasAnyEssayImages ? 'grading_essay' : 'graded',
          mc_answers: mcAnswers,
          tf_answers: tfAnswers,
          short_answers: shortAnswers,
          essay_images: uploadedEssayUrls,
          auto_score: objectiveBreakdown,
          final_score: initialFinalScore,
          tab_switch_count: objectiveBreakdown.tab_switch_count ?? effectiveSwitches,
          penalty_percent: objectiveBreakdown.penalty_percent ?? effectivePenalty,
          violation_note: objectiveBreakdown.violation_note || null,
        });

        if (sessionStorageKey) {
          localStorage.removeItem(sessionStorageKey);
        }

        // 2. Hiển thị "Đã nộp bài thành công!" tức thì cho học sinh
        setCompletedSubmission(savedSubmission);
        setPhase('submitted');
        setSubmitting(false);
        setSubmitStatusText('');

        // 3. Chạy chấm tự luận AI ở chế độ nền (tự thử lại sau 5s nếu gặp 429)
        if (hasEssayQuestions) {
          void runBackgroundEssayGrading(savedSubmission);
        }
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Có lỗi xảy ra khi nộp bài.'
        );
        setSubmitting(false);
        setSubmitStatusText('');
      }
    },
    [
      db,
      exam,
      activeAssignment,
      activeStudent,
      submitting,
      orderedParts.es,
      essayImageQueue,
      questions,
      mcAnswers,
      tfAnswers,
      shortAnswers,
      startedAtIso,
      sessionStorageKey,
      runBackgroundEssayGrading,
    ]
  );

  useEffect(() => {
    submitLatestRef.current = handleSubmitExam;
  }, [handleSubmitExam]);

  const saveAntiCheatCheckpoint = useCallback(
    async (nextSwitches: number) => {
      if (!activeAssignment || !activeStudent || nextSwitches <= 0) return;
      try {
        const rawObj = gradeObjectiveQuestions(
          questions,
          mcAnswers,
          tfAnswers,
          shortAnswers
        );
        const checkpointAuto = applyAntiCheatPenalty(rawObj, {
          tabSwitchCount: nextSwitches,
          penaltyPercent: nextSwitches >= 2 ? 100 : 20,
          violationStatus: nextSwitches >= 2 ? 'violated' : 'warning_20_percent',
          violationNote:
            nextSwitches >= 2
              ? 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)'
              : 'Trừ 20% điểm (Chuyển tab lần 1)',
        });
        await upsertSubmission(db, {
          assignment_id: activeAssignment.id,
          student_id: activeStudent.id,
          started_at: startedAtIso || new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          status: 'in_progress',
          mc_answers: mcAnswers,
          tf_answers: tfAnswers,
          short_answers: shortAnswers,
          essay_images: {},
          auto_score: checkpointAuto,
          final_score: computeFinalScore(checkpointAuto),
          tab_switch_count: checkpointAuto.tab_switch_count ?? nextSwitches,
          penalty_percent: checkpointAuto.penalty_percent ?? (nextSwitches >= 2 ? 100 : 20),
          violation_note: checkpointAuto.violation_note || null,
        });
      } catch {
        // Giữ trạng thái localStorage nếu mạng tạm gián đoạn; điểm phạt vẫn áp dụng khi nộp bài
      }
    },
    [db, activeAssignment, activeStudent, startedAtIso, questions, mcAnswers, tfAnswers, shortAnswers]
  );

  useEffect(() => {
    saveAntiCheatCheckpointRef.current = saveAntiCheatCheckpoint;
  }, [saveAntiCheatCheckpoint]);

  // Nếu học sinh F5 lại bài in_progress đã từng vi phạm lần 2 từ DB -> khóa và thu bài ngay
  useEffect(() => {
    if (
      phase === 'taking' &&
      examLockedByViolation &&
      !hasAutoSubmittedRef.current &&
      !submitting
    ) {
      hasAutoSubmittedRef.current = true;
      void submitLatestRef.current(true, {
        tabSwitchCount: Math.max(2, tabSwitchCountRef.current),
        penaltyPercent: 100,
        violationStatus: 'violated',
        violationNote: 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)',
      });
    }
  }, [phase, examLockedByViolation, submitting]);

  // Giám sát chuyển tab / rời màn hình với độ trễ an toàn 5 giây + chặn phím tắt copy
  useEffect(() => {
    if (phase !== 'taking') return;

    const persistStrikeLocally = (nextSwitches: number, nextPenalty: number) => {
      if (!sessionStorageKey) return;
      try {
        localStorage.setItem(
          sessionStorageKey,
          JSON.stringify({
            startedAtIso,
            mcAnswers,
            tfAnswers,
            shortAnswers,
            tabSwitchCount: nextSwitches,
            penaltyPercent: nextPenalty,
          })
        );
      } catch {
        // Ignore storage error
      }
    };

    const handleViolationTriggered = () => {
      if (examLockedByViolation || hasAutoSubmittedRef.current) return;

      const nextCount = tabSwitchCountRef.current + 1;
      if (nextCount === 1) {
        tabSwitchCountRef.current = 1;
        penaltyPercentRef.current = 20;
        setTabSwitchCount(1);
        setPenaltyPercent(20);
        setShowStrike1Warning(true);
        persistStrikeLocally(1, 20);
        void saveAntiCheatCheckpointRef.current(1);
        return;
      }

      // Lần 2: Khóa toàn bộ giao diện & tự động nộp bài ngay lập tức
      tabSwitchCountRef.current = nextCount;
      penaltyPercentRef.current = 100;
      setTabSwitchCount(nextCount);
      setPenaltyPercent(100);
      setShowStrike1Warning(false);
      setExamLockedByViolation(true);
      hasAutoSubmittedRef.current = true;
      persistStrikeLocally(nextCount, 100);
      void submitLatestRef.current(true, {
        tabSwitchCount: nextCount,
        penaltyPercent: 100,
        violationStatus: 'violated',
        violationNote: 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)',
      });
    };

    const startAwayGraceTimer = () => {
      if (examLockedByViolation || hasAutoSubmittedRef.current) return;
      if (Date.now() < filePickerActiveUntilRef.current) return;
      if (awayTimerRef.current !== null || awayStartedAtRef.current !== null) return;

      awayStartedAtRef.current = Date.now();
      awayTimerRef.current = setTimeout(() => {
        awayTimerRef.current = null;
        if (Date.now() < filePickerActiveUntilRef.current) {
          awayStartedAtRef.current = null;
          return;
        }
        // Chỉ tính vi phạm nếu sau 5 giây vẫn đang ẩn tab hoặc mất focus cửa sổ
        if (document.hidden || !document.hasFocus()) {
          awayStartedAtRef.current = null;
          handleViolationTriggered();
        } else {
          awayStartedAtRef.current = null;
        }
      }, TAB_AWAY_GRACE_MS);
    };

    const handleReturnFocus = () => {
      if (filePickerActiveUntilRef.current > Date.now()) {
        filePickerActiveUntilRef.current = Math.min(
          filePickerActiveUntilRef.current,
          Date.now() + 1500
        );
        if (awayTimerRef.current) {
          clearTimeout(awayTimerRef.current);
          awayTimerRef.current = null;
        }
        awayStartedAtRef.current = null;
        return;
      }

      const startedAt = awayStartedAtRef.current;
      if (awayTimerRef.current) {
        clearTimeout(awayTimerRef.current);
        awayTimerRef.current = null;
      }
      awayStartedAtRef.current = null;

      // Dự phòng cho trình duyệt di động đóng băng timer khi chạy nền: kiểm tra thời gian thực đã rời đi
      if (startedAt !== null && Date.now() - startedAt > TAB_AWAY_GRACE_MS) {
        handleViolationTriggered();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        startAwayGraceTimer();
      } else if (document.hasFocus()) {
        handleReturnFocus();
      }
    };

    const onWindowBlur = () => {
      startAwayGraceTimer();
    };

    const onWindowFocus = () => {
      if (!document.hidden) {
        handleReturnFocus();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableFormTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 'u', 's', 'p'].includes(key)) {
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('keydown', onKeyDown);
      if (awayTimerRef.current) {
        clearTimeout(awayTimerRef.current);
        awayTimerRef.current = null;
      }
      awayStartedAtRef.current = null;
    };
  }, [
    phase,
    examLockedByViolation,
    sessionStorageKey,
    startedAtIso,
    mcAnswers,
    tfAnswers,
    shortAnswers,
  ]);

  // Countdown tick
  useEffect(() => {
    if (phase !== 'taking' || !activeAssignment || !startedAtIso) return;

    const startMs = new Date(startedAtIso).getTime();
    const endMs = new Date(activeAssignment.end_time).getTime();
    const deadlineMs = Math.min(
      startMs + activeAssignment.duration_minutes * 60_000,
      endMs
    );

    const interval = setInterval(() => {
      const currentServerMs = Date.now() + serverOffsetMs;
      const remaining = Math.max(0, Math.floor((deadlineMs - currentServerMs) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && !hasAutoSubmittedRef.current) {
        hasAutoSubmittedRef.current = true;
        clearInterval(interval);
        submitLatestRef.current(true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [phase, activeAssignment, startedAtIso, serverOffsetMs]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl my-16 flex flex-col items-center gap-3 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        <p className="text-sm font-medium">Đang tải dữ liệu phòng thi...</p>
      </div>
    );
  }

  if (loadError || !exam) {
    return (
      <div className="mx-auto max-w-xl my-12 rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm space-y-3">
        <FileWarning className="h-10 w-10 text-red-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Không mở được phòng thi</h2>
        <p className="text-sm text-slate-600">
          {loadError || 'Phòng thi hoặc đề thi không tồn tại.'}
        </p>
        <p className="text-xs text-slate-500">
          Vui lòng kiểm tra lại đường link do giáo viên gửi qua Zalo hoặc thử tải lại trang.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Tải lại phòng thi</span>
        </button>
      </div>
    );
  }

  // ==================== PHASE 1: LOBBY ====================
  if (phase === 'lobby') {
    const startMs = selectedAssignment
      ? new Date(selectedAssignment.start_time).getTime()
      : 0;
    const endMs = selectedAssignment
      ? new Date(selectedAssignment.end_time).getTime()
      : 0;
    const isBeforeStart = Boolean(selectedAssignment && lobbyNowMs < startMs);
    const isAfterEnd = Boolean(selectedAssignment && lobbyNowMs > endMs);
    const secondsUntilOpen = selectedAssignment
      ? Math.max(0, Math.ceil((startMs - lobbyNowMs) / 1000))
      : 0;
    const isLockedSingleClass = Boolean(lockedAssignmentId || assignments.length === 1);
    const lockedClassName =
      (selectedAssignment?.classes as ClassRecord | undefined)?.name || 'Lớp';

    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-1.5 border-b border-slate-100 pb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Phòng thi Trực tuyến - Thầy Thuấn Phan
            </p>
            <h1 className="text-2xl font-bold text-slate-900">{exam.title}</h1>
            {exam.description && (
              <p className="text-sm text-slate-600">{exam.description}</p>
            )}
          </div>

          {assignments.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Đề thi này chưa được giáo viên giao cho lớp học nào.
            </div>
          ) : (
            <form onSubmit={handleStartExam} className="space-y-5">
              {isLockedSingleClass ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-medium text-blue-700">Lớp dự thi</span>
                    <p className="text-base font-extrabold text-blue-950">
                      Lớp {lockedClassName}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-medium text-blue-700">Thời gian làm bài</span>
                    <p className="text-base font-extrabold text-blue-950">
                      {selectedAssignment?.duration_minutes} phút
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    1. Chọn lớp của bạn
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    {assignments.map((assign) => (
                      <option key={assign.id} value={assign.class_id}>
                        Lớp {(assign.classes as ClassRecord | undefined)?.name || 'Lớp'} —{' '}
                        {assign.duration_minutes} phút
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedAssignment && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 border border-slate-200">
                  <div>
                    <span className="text-slate-500">Thời gian làm bài:</span>
                    <p className="font-bold text-slate-900">
                      {selectedAssignment.duration_minutes} phút
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Mở đề:</span>
                    <p className="font-semibold">
                      {new Date(selectedAssignment.start_time).toLocaleString('vi-VN')}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Đóng đề:</span>
                    <p className="font-semibold">
                      {new Date(selectedAssignment.end_time).toLocaleString('vi-VN')}
                    </p>
                  </div>
                </div>
              )}

              {isBeforeStart && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-center space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-800 flex items-center justify-center gap-1.5">
                    <Clock className="h-4 w-4" />
                    <span>Chưa đến giờ mở đề (theo giờ máy chủ)</span>
                  </p>
                  <p className="text-2xl font-mono font-extrabold text-amber-950">
                    {formatWaitingCountdown(secondsUntilOpen)}
                  </p>
                  <p className="text-xs text-amber-800">
                    Phòng thi sẽ tự động mở khóa khi đồng hồ đếm ngược về 00:00:00.
                  </p>
                </div>
              )}

              {isAfterEnd && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-center space-y-1">
                  <p className="text-sm font-bold text-red-800 flex items-center justify-center gap-1.5">
                    <Lock className="h-4 w-4" />
                    <span>Phòng thi đã tự động khóa do hết giờ</span>
                  </p>
                  <p className="text-xs text-red-700">
                    Thời gian đóng đề đã kết thúc lúc{' '}
                    {new Date(selectedAssignment!.end_time).toLocaleString('vi-VN')}.
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-sm font-semibold text-slate-800">
                  {isLockedSingleClass ? '1.' : '2.'} Chọn Họ tên / Số báo danh (SBD) của bạn
                </label>
                <input
                  type="text"
                  value={studentFilter}
                  onChange={(e) => setStudentFilter(e.target.value)}
                  placeholder="Gõ nhanh tên hoặc SBD của bạn..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
                />

                {loadingStudents ? (
                  <p className="text-xs text-slate-500 py-2">Đang tải danh sách lớp...</p>
                ) : (
                  <select
                    size={Math.min(6, Math.max(2, filteredStudents.length))}
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    {filteredStudents.length === 0 ? (
                      <option value="" disabled>
                        Không tìm thấy học sinh phù hợp trong lớp này
                      </option>
                    ) : (
                      filteredStudents.map((st) => (
                        <option key={st.id} value={st.id} className="py-1.5 px-2 rounded">
                          [{st.student_code}] {st.full_name}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>

              {selectedAssignment?.require_access_code && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    {isLockedSingleClass ? '2.' : '3.'} Nhập mã truy cập cá nhân / SBD
                  </label>
                  <input
                    type="text"
                    value={accessPinInput}
                    onChange={(e) => setAccessPinInput(e.target.value)}
                    placeholder="Nhập mã truy cập hoặc SBD do giáo viên cung cấp..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              {lobbyError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{lobbyError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  !selectedAssignment ||
                  students.length === 0 ||
                  isBeforeStart ||
                  isAfterEnd
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <UserCheck className="h-4 w-4" />
                <span>
                  {isAfterEnd
                    ? 'Phòng thi đã đóng'
                    : isBeforeStart
                    ? 'Chưa đến giờ mở đề'
                    : 'Bắt đầu làm bài'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ==================== PHASE 3: SUBMITTED SUMMARY ====================
  if (phase === 'submitted' && completedSubmission) {
    const scoreData = completedSubmission.auto_score;
    const essayGrades = Object.values(scoreData?.essay_grading || {});
    const violationSummary = getSubmissionViolationSummary(completedSubmission);

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div
          className={`rounded-2xl border bg-white p-6 sm:p-8 shadow-sm space-y-5 ${
            violationSummary.violationStatus === 'violated'
              ? 'border-red-300'
              : violationSummary.violationStatus === 'warning_20_percent'
              ? 'border-amber-300'
              : 'border-emerald-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  violationSummary.violationStatus === 'violated'
                    ? 'bg-red-100 text-red-700'
                    : violationSummary.violationStatus === 'warning_20_percent'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {violationSummary.violationStatus === 'valid' ? (
                  <CheckCircle2 className="h-7 w-7" />
                ) : (
                  <ShieldAlert className="h-7 w-7" />
                )}
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  {violationSummary.violationStatus === 'violated'
                    ? 'Bài thi đã bị thu (VI PHẠM QUY CHẾ)'
                    : 'Đã nộp bài thành công!'}
                </h1>
                <p className="text-sm text-slate-600">
                  Thí sinh: <span className="font-semibold">{activeStudent?.full_name}</span> (SBD:{' '}
                  <span className="font-mono font-semibold">{activeStudent?.student_code}</span>)
                </p>
              </div>
            </div>

            <div
              className={`rounded-2xl px-5 py-3 text-white text-center shadow-sm ${
                violationSummary.violationStatus === 'violated'
                  ? 'bg-red-600'
                  : violationSummary.violationStatus === 'warning_20_percent'
                  ? 'bg-amber-600'
                  : 'bg-blue-600'
              }`}
            >
              <p className="text-[11px] uppercase tracking-wider text-white/90 font-semibold">
                {violationSummary.violationStatus === 'violated'
                  ? 'Điểm chốt vi phạm'
                  : violationSummary.violationStatus === 'warning_20_percent'
                  ? 'Điểm sau trừ 20%'
                  : 'Tổng điểm đạt được'}
              </p>
              <p className="text-3xl font-extrabold">{completedSubmission.final_score}</p>
            </div>
          </div>

          {violationSummary.violationStatus === 'violated' && (
            <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900 space-y-1">
              <p className="font-extrabold flex items-center gap-2 text-red-700">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <span>VI PHẠM QUY CHẾ (Chuyển tab / rời màn hình lần 2)</span>
              </p>
              <p className="text-xs text-red-800">
                Hệ thống đã tự động khóa giao diện và thu bài khi phát hiện rời phòng thi lần 2 quá 5 giây. (Điểm bài làm gốc trước khi xử lý vi phạm:{' '}
                <span className="font-bold">{violationSummary.rawScore} điểm</span> → Điểm chốt:{' '}
                <span className="font-bold">{completedSubmission.final_score} điểm</span>).
              </p>
            </div>
          )}

          {violationSummary.violationStatus === 'warning_20_percent' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-2 text-amber-800">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <span>CẢNH BÁO VI PHẠM LẦN 1: Đã trừ 20% tổng số điểm</span>
              </p>
              <p className="text-xs text-amber-800">
                Điểm bài làm gốc:{' '}
                <span className="font-bold">{violationSummary.rawScore} điểm</span> → Điểm sau khi trừ 20%:{' '}
                <span className="font-bold">{completedSubmission.final_score} điểm</span>.
              </p>
            </div>
          )}

          {submitError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {submitError}
            </div>
          )}

          {/* Trạng thái chấm tự luận nền */}
          {(essayGradingStatus === 'grading' || essayGradingStatus === 'retrying') && (
            <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {essayGradingStatus === 'retrying'
                    ? 'Đang tự động thử lại chấm tự luận...'
                    : 'AI đang chấm bài tự luận viết tay ở chế độ nền'}
                </p>
                <p className="text-xs text-indigo-700">{essayGradingNotice}</p>
              </div>
            </div>
          )}

          {essayGradingStatus === 'error' && essayGradingNotice && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <span className="text-xs flex-1">{essayGradingNotice}</span>
              <button
                type="button"
                onClick={() => runBackgroundEssayGrading(completedSubmission)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Thử chấm lại ngay</span>
              </button>
            </div>
          )}

          {/* Breakdown 4 phần */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Phần I (Trắc nghiệm)</p>
              <p className="text-lg font-bold text-slate-900">
                {scoreData?.mc_score ?? 0} / {scoreData?.mc_max ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Phần II (Đúng/Sai)</p>
              <p className="text-lg font-bold text-slate-900">
                {scoreData?.tf_score ?? 0} / {scoreData?.tf_max ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Phần III (Trả lời ngắn)</p>
              <p className="text-lg font-bold text-slate-900">
                {scoreData?.short_score ?? 0} / {scoreData?.short_max ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
              <p className="text-xs text-indigo-700 font-medium">Phần IV (Tự luận AI)</p>
              <p className="text-lg font-bold text-indigo-900">
                {scoreData?.essay_score ?? 0} / {scoreData?.essay_max ?? 0}
              </p>
            </div>
          </div>

          {/* Chi tiết chấm AI cho phần tự luận */}
          {essayGrades.length > 0 && (
            <div className="space-y-4 pt-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span>Nhận xét chi tiết bài tự luận từ Gemini AI</span>
              </h2>

              {essayGrades.map((grade) => (
                <div
                  key={grade.question_id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900">
                      Câu Tự luận {grade.question_number}
                    </span>
                    <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
                      {grade.teacher_adjusted_score ?? grade.score} / {grade.max_score} điểm
                    </span>
                  </div>

                  {grade.overall_comment && (
                    <div className="rounded-lg bg-white p-3 border border-slate-200 text-sm text-slate-700">
                      <MathRenderer content={grade.overall_comment} />
                    </div>
                  )}

                  <div className="space-y-2">
                    {grade.steps.map((step, sIdx) => (
                      <div
                        key={sIdx}
                        className="flex items-start justify-between gap-3 rounded-lg bg-white px-3 py-2 border border-slate-200 text-xs"
                      >
                        <div className="space-y-0.5">
                          <p className="font-semibold text-slate-800">
                            {step.step}: <MathRenderer content={step.description} inline />
                          </p>
                          <p className="text-slate-600">
                            <MathRenderer content={step.feedback} inline />
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 font-bold ${
                            step.status === 'correct'
                              ? 'bg-emerald-100 text-emerald-800'
                              : step.status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {step.earned_points}/{step.max_points} đ
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-center text-xs font-medium text-emerald-800">
            Bài làm của riêng bạn đã được lưu an toàn lên hệ thống. Bạn có thể đóng trình duyệt hoặc giữ trang để xem nhận xét chấm điểm.
          </div>
        </div>
      </div>
    );
  }

  // ==================== PHASE 2: TAKING EXAM ====================
  const isTimeCritical = secondsLeft <= 300;
  const activeClassName =
    (activeAssignment?.classes as ClassRecord | undefined)?.name || '';

  const blockNonInputCopy = (e: React.ClipboardEvent | React.MouseEvent) => {
    if (isEditableFormTarget(e.target)) return;
    e.preventDefault();
  };

  return (
    <div
      onCopy={blockNonInputCopy}
      onCut={blockNonInputCopy}
      onContextMenu={blockNonInputCopy}
      className="min-h-screen bg-slate-50 pb-16 exam-no-copy"
    >
      {/* Sticky Exam Timer Header */}
      <div className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 line-clamp-1">
              {exam.title}
            </h1>
            <p className="text-xs text-slate-600">
              {activeClassName && (
                <>
                  <span className="font-semibold text-blue-700">Lớp {activeClassName}</span> •{' '}
                </>
              )}
              Thí sinh: <span className="font-semibold">{activeStudent?.full_name}</span> • SBD:{' '}
              <span className="font-mono font-semibold text-blue-700">
                {activeStudent?.student_code}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {tabSwitchCount >= 1 ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>Vi phạm lần 1 (-20% điểm)</span>
              </div>
            ) : (
              <div className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
                <ShieldAlert className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Đang giám sát chuyển tab</span>
              </div>
            )}

            <div
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-mono text-sm font-bold border ${
                isTimeCritical
                  ? 'border-red-300 bg-red-50 text-red-700 animate-pulse'
                  : 'border-blue-200 bg-blue-50 text-blue-800'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatCountdown(secondsLeft)}</span>
            </div>

            <button
              type="button"
              onClick={() => handleSubmitExam(false)}
              disabled={submitting || examLockedByViolation}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-sm"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Nộp bài</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hộp thoại cảnh báo vi phạm chuyển tab LẦN 1 */}
      {showStrike1Warning && !examLockedByViolation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
          <div className="max-w-lg w-full rounded-2xl border-2 border-red-500 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-extrabold text-red-700">
                  CẢNH BÁO VI PHẠM LẦN 1
                </h3>
                <p className="text-sm text-slate-800 leading-relaxed font-medium">
                  Bạn vừa rời khỏi màn hình phòng thi quá 5 giây! Bài làm của bạn bị{' '}
                  <span className="font-extrabold text-red-600">trừ 20% tổng số điểm</span>. Nếu tái phạm lần 2, hệ thống sẽ{' '}
                  <span className="font-extrabold text-red-700">
                    tự động thu bài ngay lập tức và tính vi phạm quy chế
                  </span>
                  !
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowStrike1Warning(false)}
                className="w-full sm:w-auto rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700 transition-colors"
              >
                Tôi đã hiểu, tiếp tục làm bài
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Khóa giao diện khi vi phạm chuyển tab LẦN 2 */}
      {examLockedByViolation && !submitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-950/80 backdrop-blur-sm p-4">
          <div className="max-w-md w-full rounded-2xl border-2 border-red-400 bg-white p-6 text-center shadow-2xl space-y-3">
            <ShieldAlert className="h-12 w-12 text-red-600 mx-auto" />
            <h3 className="text-lg font-extrabold text-red-700">
              VI PHẠM QUY CHẾ (Chuyển tab lần 2)
            </h3>
            <p className="text-sm text-slate-700">
              Hệ thống đã khóa toàn bộ giao diện làm bài và đang tự động thu bài ngay lập tức.
            </p>
            <Loader2 className="h-6 w-6 animate-spin text-red-600 mx-auto" />
          </div>
        </div>
      )}

      {submitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 text-center shadow-xl space-y-3">
            <Loader2 className="h-10 w-10 animate-spin text-blue-600 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">Đang thu bài &amp; chấm điểm</h3>
            <p className="text-sm text-slate-600">
              {submitStatusText || 'Vui lòng giữ nguyên trang trong giây lát...'}
            </p>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-5xl px-4 py-6 space-y-8">
        {submitError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {submitError}
          </div>
        )}

        {/* Bảng điều hướng câu hỏi nhanh */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-bold text-slate-800">Bảng theo dõi câu hỏi</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Đã trả lời
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-200 border border-slate-300" />
                Chưa trả lời
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {orderedParts.mc.map((q, idx) => {
              const done = Boolean(mcAnswers[q.id]);
              return (
                <a
                  key={q.id}
                  href={`#q-${q.id}`}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    done
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  I.{idx + 1}
                </a>
              );
            })}
            {orderedParts.tf.map((q, idx) => {
              const map = tfAnswers[q.id] || {};
              const count = Object.values(map).filter((v) => typeof v === 'boolean').length;
              const done = count === 4;
              const partial = count > 0 && count < 4;
              return (
                <a
                  key={q.id}
                  href={`#q-${q.id}`}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    done
                      ? 'bg-indigo-600 text-white'
                      : partial
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  II.{idx + 1}
                </a>
              );
            })}
            {orderedParts.sa.map((q, idx) => {
              const done = Boolean((shortAnswers[q.id] || '').trim());
              return (
                <a
                  key={q.id}
                  href={`#q-${q.id}`}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    done
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  III.{idx + 1}
                </a>
              );
            })}
            {orderedParts.es.map((q, idx) => {
              const done = (essayImageQueue[q.id] || []).length > 0;
              return (
                <a
                  key={q.id}
                  href={`#q-${q.id}`}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    done
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  IV.{idx + 1}
                </a>
              );
            })}
          </div>
        </div>

        {/* PHẦN I: TRẮC NGHIỆM NHIỀU LỰA CHỌN */}
        {orderedParts.mc.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-blue-600 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn ({orderedParts.mc.length} câu)
            </div>

            {orderedParts.mc.map((q, idx) => {
              const displayOptions = getDisplayOptions(q);
              const selectedOriginal = mcAnswers[q.id];

              return (
                <div
                  key={q.id}
                  id={`q-${q.id}`}
                  className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                    className: 'text-sm sm:text-base text-slate-900',
                  })}

                  <QuestionFigure
                    figureUrl={q.content?.figure_url}
                    figureSvg={q.content?.figure_svg}
                    questionPrompt={q.content?.prompt}
                    alt={`Hình minh họa Câu ${idx + 1} Phần I`}
                  />

                  <div className={getOptionsGridClass(displayOptions)}>
                    {displayOptions.map((opt) => {
                      const isChosen = selectedOriginal === opt.originalLabel;
                      return (
                        <button
                          key={opt.displayLabel}
                          type="button"
                          onClick={() =>
                            setMcAnswers((prev) => ({
                              ...prev,
                              [q.id]: opt.originalLabel,
                            }))
                          }
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-sm transition-all ${
                            isChosen
                              ? 'border-blue-600 bg-blue-50 text-blue-950 ring-2 ring-blue-500/20'
                              : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isChosen
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {opt.displayLabel}
                          </span>
                          <div className="flex-1 pt-0.5">
                            <MathRenderer content={opt.text} inline />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI */}
        {orderedParts.tf.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-indigo-600 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN II. Câu trắc nghiệm đúng sai ({orderedParts.tf.length} câu)
            </div>

            {orderedParts.tf.map((q, idx) => {
              const currentMap = tfAnswers[q.id] || {};
              const statements = q.content?.statements || [];

              return (
                <div
                  key={q.id}
                  id={`q-${q.id}`}
                  className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                    className: 'text-sm sm:text-base text-slate-900',
                  })}

                  <QuestionFigure
                    figureUrl={q.content?.figure_url}
                    figureSvg={q.content?.figure_svg}
                    questionPrompt={q.content?.prompt}
                    alt={`Hình minh họa Câu ${idx + 1} Phần II`}
                  />

                  <div className="space-y-2.5">
                    {statements.map((st) => {
                      const val = currentMap[st.label];
                      return (
                        <div
                          key={st.label}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm"
                        >
                          <div className="flex items-start gap-2 flex-1 min-w-[220px]">
                            <span className="font-bold text-slate-800">{st.label})</span>
                            <MathRenderer content={st.text} inline />
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setTfAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: { ...(prev[q.id] || {}), [st.label]: true },
                                }))
                              }
                              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                val === true
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Đúng
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setTfAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: { ...(prev[q.id] || {}), [st.label]: false },
                                }))
                              }
                              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                val === false
                                  ? 'bg-rose-600 text-white shadow-sm'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Sai
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* PHẦN III: TRẢ LỜI NGẮN */}
        {orderedParts.sa.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-teal-600 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN III. Câu trắc nghiệm trả lời ngắn ({orderedParts.sa.length} câu)
            </div>

            {orderedParts.sa.map((q, idx) => (
              <div
                key={q.id}
                id={`q-${q.id}`}
                className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
              >
                {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                  className: 'text-sm sm:text-base text-slate-900',
                })}

                <QuestionFigure
                  figureUrl={q.content?.figure_url}
                  figureSvg={q.content?.figure_svg}
                  questionPrompt={q.content?.prompt}
                  alt={`Hình minh họa Câu ${idx + 1} Phần III`}
                />

                <div className="max-w-xs">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nhập đáp án của bạn (chỉ điền số/giá trị):
                  </label>
                  <input
                    type="text"
                    value={shortAnswers[q.id] || ''}
                    onChange={(e) =>
                      setShortAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="VD: 12.5 hoặc -4"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono font-semibold focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>
              </div>
            ))}
          </section>
        )}

        {/* PHẦN IV: TỰ LUẬN (NỘP ẢNH VIẾT TAY) */}
        {orderedParts.es.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN IV. Tự luận - Chụp &amp; Tải ảnh bài làm viết tay ({orderedParts.es.length} câu)
            </div>

            {orderedParts.es.map((q, idx) => {
              const queuedImages = essayImageQueue[q.id] || [];

              return (
                <div
                  key={q.id}
                  id={`q-${q.id}`}
                  className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                      className: 'text-sm sm:text-base text-slate-900',
                    })}
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {q.points} đ
                    </span>
                  </div>

                  <QuestionFigure
                    figureUrl={q.content?.figure_url}
                    figureSvg={q.content?.figure_svg}
                    questionPrompt={q.content?.prompt}
                    alt={`Hình minh họa Câu ${idx + 1} Phần IV`}
                  />

                  <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <label
                        onPointerDown={pauseAntiCheatForFilePicker}
                        onClick={pauseAntiCheatForFilePicker}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer hover:bg-blue-700 transition-colors"
                      >
                        <ImagePlus className="h-4 w-4" />
                        <span>Tải ảnh bài làm viết tay</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(e) => {
                            resumeAntiCheatAfterFilePicker(1500);
                            handleEssayFilesSelected(q.id, e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>

                      <label
                        onPointerDown={pauseAntiCheatForFilePicker}
                        onClick={pauseAntiCheatForFilePicker}
                        className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-xs font-semibold text-blue-700 cursor-pointer hover:bg-blue-50 transition-colors"
                      >
                        <Camera className="h-4 w-4" />
                        <span>Chụp ảnh bằng Camera</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={(e) => {
                            resumeAntiCheatAfterFilePicker(1500);
                            handleEssayFilesSelected(q.id, e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>

                      {compressingId === q.id && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Đang nén ảnh cho rõ nét và nhẹ...
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500">
                      Hỗ trợ chọn nhiều trang giấy. Ảnh được tự động nén gọn phía trình duyệt trước khi gửi lên hệ thống chấm AI.
                    </p>

                    {queuedImages.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                        {queuedImages.map((img, imgIdx) => (
                          <div
                            key={img.id}
                            className="relative group rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm"
                          >
                            <img
                              src={img.previewUrl}
                              alt={`Trang ${imgIdx + 1}`}
                              className="h-36 w-full object-cover"
                            />
                            <div className="p-2 text-[10px] text-slate-600 flex items-center justify-between bg-slate-50">
                              <span>
                                Trang {imgIdx + 1} ({formatFileSize(img.compressedSize)})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveQueuedImage(q.id, img.id)}
                                className="text-red-500 hover:text-red-700"
                                title="Xóa ảnh này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <div className="flex justify-center pt-4">
          <button
            type="button"
            onClick={() => handleSubmitExam(false)}
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-8 py-3.5 text-base font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-60 transition-colors"
          >
            <Send className="h-5 w-5" />
            <span>Hoàn tất &amp; Nộp bài thi</span>
          </button>
        </div>
      </div>
    </div>
  );
}
