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
  Shuffle,
  BookOpenCheck,
  XCircle,
  ChevronDown,
  ChevronUp,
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
  VIOLATION_COOLDOWN_SECONDS,
  applyAntiCheatPenalty,
  computeFinalScore,
  formatVietnamesePersonName,
  getCooldownRemainingSeconds,
  getSubmissionViolationSummary,
  gradeObjectiveQuestions,
  normalizeOpenClassName,
  preserveSubmissionAntiCheat,
} from '@/lib/scoring';
import { getBrowserSavedSupabaseCredentials } from '@/lib/supabase';
import {
  getOpenClassSubmissions,
  getStudentSubmission,
  listStudentsByClass,
  loadExamRoomBundle,
  startOpenClassAttempt,
  startRetakeSubmission,
  updateSubmissionScore,
  uploadEssayImage,
  upsertSubmission,
} from '@/lib/db';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import { groupQuestionsBySharedPassage } from '@/lib/questionContent';
import { MAX_ESSAY_IMAGES_PER_QUESTION, normalizeExamSubject } from '@/lib/subjects';
import type {
  AssignmentSolutionVisibility,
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
  const [poolExams, setPoolExams] = useState<
    Array<{ exam: ExamRecord; questions: ExamQuestionRecord[] }>
  >([]);
  const [activeAssignedExamId, setActiveAssignedExamId] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [lockedAssignmentId, setLockedAssignmentId] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [lobbyNowMs, setLobbyNowMs] = useState<number>(() => Date.now());

  // Lobby selection
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentFilter, setStudentFilter] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [accessPinInput, setAccessPinInput] = useState('');
  const [openStudentNameInput, setOpenStudentNameInput] = useState('');
  const [openClassNameInput, setOpenClassNameInput] = useState('');
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [startingExam, setStartingExam] = useState(false);
  const [openRetakeConfirm, setOpenRetakeConfirm] = useState<{
    assignment: ExamAssignmentRecord;
    studentName: string;
    className: string;
    attempt1Submission: SubmissionRecord;
  } | null>(null);

  // Active exam state
  const [phase, setPhase] = useState<
    'lobby' | 'taking' | 'cooldown_locked' | 'permanently_locked' | 'submitted'
  >('lobby');
  const [activeAssignment, setActiveAssignment] = useState<ExamAssignmentRecord | null>(null);
  const [activeStudent, setActiveStudent] = useState<StudentRecord | null>(null);
  const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);
  const [activeOpenClassName, setActiveOpenClassName] = useState<string>('');
  const [startedAtIso, setStartedAtIso] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Violation history, cooldown lock & retake shuffle state
  const [hasPreviousViolation, setHasPreviousViolation] = useState(false);
  const [violationHistoryCount, setViolationHistoryCount] = useState(0);
  const [attemptNumber, setAttemptNumber] = useState(1);
  const [attemptSeedNonce, setAttemptSeedNonce] = useState('');
  const [disqualifiedSubmission, setDisqualifiedSubmission] =
    useState<SubmissionRecord | null>(null);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState<number>(0);
  const [retakeLoading, setRetakeLoading] = useState(false);
  const [retakeError, setRetakeError] = useState<string | null>(null);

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
  const [submittedAttemptsHistory, setSubmittedAttemptsHistory] = useState<
    SubmissionRecord[]
  >([]);
  const [maxAttemptsReachedNotice, setMaxAttemptsReachedNotice] = useState<string | null>(
    null
  );
  const [essayGradingStatus, setEssayGradingStatus] = useState<
    'idle' | 'grading' | 'done' | 'error'
  >('idle');
  const [essayGradingNotice, setEssayGradingNotice] = useState<string | null>(null);
  const [submittedNowMs, setSubmittedNowMs] = useState<number>(() => Date.now());
  const [showDetailedSolutions, setShowDetailedSolutions] = useState<boolean>(true);
  const [checkingSolutionUnlock, setCheckingSolutionUnlock] = useState<boolean>(false);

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

  const activeSessionStorageKey = useMemo(
    () => `thuanphan_exam_active_session_${examId}`,
    [examId]
  );

  const persistActiveSession = useCallback(
    (
      classId: string | null,
      assignmentId: string,
      studentId: string,
      extra?: {
        submissionId?: string | null;
        isOpenClass?: boolean;
        customStudentName?: string;
        customClassName?: string;
      }
    ) => {
      if (typeof window === 'undefined') return;
      try {
        localStorage.setItem(
          activeSessionStorageKey,
          JSON.stringify({
            classId: classId || '',
            assignmentId,
            studentId,
            ...(extra?.submissionId ? { submissionId: extra.submissionId } : {}),
            ...(extra?.isOpenClass ? { isOpenClass: true } : {}),
            ...(extra?.customStudentName
              ? { customStudentName: extra.customStudentName }
              : {}),
            ...(extra?.customClassName
              ? { customClassName: extra.customClassName }
              : {}),
          })
        );
      } catch {
        // Ignore storage error
      }
    },
    [activeSessionStorageKey]
  );

  const buildVirtualOpenStudent = useCallback(
    (name: string, attemptNum: number, subId?: string | null): StudentRecord => ({
      id: subId ? `open_${subId}` : 'open_student',
      class_id: '',
      order_index: 0,
      full_name: name,
      student_code: attemptNum >= 2 ? `TD-L${attemptNum}` : 'TỰ DO',
      access_code: null,
      created_at: new Date().toISOString(),
    }),
    []
  );

  const clearActiveSession = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(activeSessionStorageKey);
    } catch {
      // Ignore storage error
    }
  }, [activeSessionStorageKey]);

  useEffect(() => {
    const loadExamAndAssignments = async () => {
      setLoading(true);
      setLoadError(null);

      try {
        const bundle = await loadExamRoomBundle(db, examId);
        const loadedPool =
          bundle.poolExams && bundle.poolExams.length > 0
            ? bundle.poolExams
            : [{ exam: bundle.exam, questions: bundle.questions }];
        setPoolExams(loadedPool);
        setExam(bundle.exam);
        setQuestions(bundle.questions);
        setActiveAssignedExamId(bundle.exam.id);
        setAssignments(bundle.assignments);
        setLockedAssignmentId(bundle.lockedAssignmentId || null);

        let effectiveServerMs = Date.now();
        if (bundle.serverNow) {
          const srvMs = new Date(bundle.serverNow).getTime();
          if (!Number.isNaN(srvMs)) {
            effectiveServerMs = srvMs;
            setServerOffsetMs(srvMs - Date.now());
            setLobbyNowMs(srvMs);
          }
        }

        if (bundle.assignments.length > 0) {
          setSelectedAssignmentId(bundle.assignments[0].id);
        }

        // Khôi phục ngay màn hình khóa đếm ngược 10p hoặc khóa vĩnh viễn nếu thí sinh F5 tải lại trang
        if (typeof window !== 'undefined') {
          try {
            const rawSavedSession = localStorage.getItem(activeSessionStorageKey);
            if (rawSavedSession) {
              const parsed = JSON.parse(rawSavedSession) as {
                classId?: string;
                assignmentId?: string;
                studentId?: string;
                submissionId?: string;
                isOpenClass?: boolean;
                customStudentName?: string;
                customClassName?: string;
              };
              const matchedAssign = bundle.assignments.find(
                (a) => a.id === parsed.assignmentId
              );
              if (matchedAssign) {
                let existingSub: SubmissionRecord | null = null;
                let matchedStudent: StudentRecord | null = null;

                if (matchedAssign.is_open_class && parsed.customStudentName) {
                  const openList = await getOpenClassSubmissions(
                    db,
                    matchedAssign.id,
                    parsed.customStudentName
                  );
                  existingSub =
                    (parsed.submissionId
                      ? openList.find((s) => s.id === parsed.submissionId)
                      : undefined) ||
                    openList.find(
                      (s) =>
                        s.status === 'disqualified_cooldown' ||
                        s.status === 'permanently_disqualified'
                    ) ||
                    null;
                  if (existingSub) {
                    matchedStudent = buildVirtualOpenStudent(
                      existingSub.custom_student_name || parsed.customStudentName,
                      existingSub.attempt_number || 1,
                      existingSub.id
                    );
                    setActiveOpenClassName(
                      existingSub.custom_class_name ||
                        parsed.customClassName ||
                        'Thí sinh tự do'
                    );
                  }
                } else if (parsed.studentId && matchedAssign.class_id) {
                  const [sub, classStudents] = await Promise.all([
                    getStudentSubmission(db, matchedAssign.id, parsed.studentId),
                    listStudentsByClass(db, matchedAssign.class_id, matchedAssign.id),
                  ]);
                  existingSub = sub;
                  matchedStudent =
                    classStudents.find((st) => st.id === parsed.studentId) || null;
                }

                if (existingSub && matchedStudent) {
                  if (existingSub.assigned_exam_id) {
                    const matchedVariant = loadedPool.find(
                      (p) => p.exam.id === existingSub.assigned_exam_id
                    );
                    if (matchedVariant) {
                      setExam(matchedVariant.exam);
                      setQuestions(matchedVariant.questions);
                      setActiveAssignedExamId(matchedVariant.exam.id);
                    }
                  }
                  if (existingSub.server_now) {
                    const subSrvMs = new Date(existingSub.server_now).getTime();
                    if (!Number.isNaN(subSrvMs)) {
                      effectiveServerMs = subSrvMs;
                      setServerOffsetMs(subSrvMs - Date.now());
                    }
                  }

                  if (existingSub.status === 'disqualified_cooldown') {
                    setActiveAssignment(matchedAssign);
                    setActiveStudent(matchedStudent);
                    setActiveSubmissionId(existingSub.id);
                    setDisqualifiedSubmission(existingSub);
                    setHasPreviousViolation(Boolean(existingSub.has_previous_violation));
                    setViolationHistoryCount(existingSub.violation_history_count || 1);
                    setAttemptNumber(existingSub.attempt_number || 1);
                    setAttemptSeedNonce(existingSub.shuffle_nonce || '');
                    setCooldownRemainingSec(
                      getCooldownRemainingSeconds(
                        existingSub.disqualified_at,
                        effectiveServerMs
                      )
                    );
                    setPhase('cooldown_locked');
                    return;
                  }

                  if (existingSub.status === 'permanently_disqualified') {
                    setActiveAssignment(matchedAssign);
                    setActiveStudent(matchedStudent);
                    setActiveSubmissionId(existingSub.id);
                    setDisqualifiedSubmission(existingSub);
                    setHasPreviousViolation(true);
                    setViolationHistoryCount(existingSub.violation_history_count || 2);
                    setAttemptNumber(existingSub.attempt_number || 2);
                    setAttemptSeedNonce(existingSub.shuffle_nonce || '');
                    setPhase('permanently_locked');
                    return;
                  }
                }
              }
            }
          } catch {
            // Ignore malformed local active session
          }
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
  }, [db, examId, activeSessionStorageKey, buildVirtualOpenStudent]);

  // Cooldown 10 phút đếm ngược chính xác từng giây theo đồng hồ máy chủ (chống chỉnh giờ thiết bị)
  useEffect(() => {
    if (phase !== 'cooldown_locked' || !disqualifiedSubmission?.disqualified_at) {
      return;
    }

    const disqAtIso = disqualifiedSubmission.disqualified_at;
    const recompute = () => {
      const serverNow = Date.now() + serverOffsetMs;
      setCooldownRemainingSec(getCooldownRemainingSeconds(disqAtIso, serverNow));
    };

    recompute();
    const tickTimer = setInterval(recompute, 1000);
    const syncTimer = setInterval(() => {
      void syncServerClock();
    }, 15_000);

    return () => {
      clearInterval(tickTimer);
      clearInterval(syncTimer);
    };
  }, [phase, disqualifiedSubmission?.disqualified_at, serverOffsetMs, syncServerClock]);

  useEffect(() => {
    if (phase !== 'lobby') return;
    setLobbyNowMs(Date.now() + serverOffsetMs);
    const timer = setInterval(() => {
      setLobbyNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, serverOffsetMs]);

  // Đồng hồ đếm ngược / mở khóa lời giải chi tiết theo giờ máy chủ sau khi nộp bài
  useEffect(() => {
    if (phase !== 'submitted') return;
    const syncTick = () => {
      setSubmittedNowMs(Date.now() + serverOffsetMs);
    };
    syncTick();

    const visibility =
      activeAssignment?.solution_visibility ??
      completedSubmission?.exam_assignments?.solution_visibility ??
      'on_submit';
    const endIso =
      activeAssignment?.end_time || completedSubmission?.exam_assignments?.end_time || '';
    const endMs = endIso ? new Date(endIso).getTime() : NaN;

    if (visibility !== 'after_exam_end' || Number.isNaN(endMs)) {
      return;
    }

    const interval = setInterval(syncTick, 1000);
    const serverResync = setInterval(() => {
      if (Date.now() + serverOffsetMs <= endMs + 5000) {
        void syncServerClock();
      }
    }, 20_000);

    return () => {
      clearInterval(interval);
      clearInterval(serverResync);
    };
  }, [
    phase,
    activeAssignment?.solution_visibility,
    activeAssignment?.end_time,
    completedSubmission?.exam_assignments?.solution_visibility,
    completedSubmission?.exam_assignments?.end_time,
    serverOffsetMs,
    syncServerClock,
  ]);

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.id === selectedAssignmentId) || null,
    [assignments, selectedAssignmentId]
  );

  useEffect(() => {
    const loadClassStudents = async () => {
      if (!selectedAssignment || selectedAssignment.is_open_class || !selectedAssignment.class_id) {
        setStudents([]);
        setSelectedStudentId('');
        return;
      }
      setLoadingStudents(true);
      setSelectedStudentId('');
      try {
        const list = await listStudentsByClass(
          db,
          selectedAssignment.class_id,
          selectedAssignment.id
        );
        setStudents(list);
      } catch (err) {
        console.error('Lỗi tải danh sách học sinh:', err);
      } finally {
        setLoadingStudents(false);
      }
    };

    loadClassStudents();
  }, [db, selectedAssignment]);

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
    return `thuanphan_exam_${activeAssignment.id}_${activeStudent.id}_att${attemptNumber}`;
  }, [activeAssignment, activeStudent, attemptNumber]);

  // Persist draft answers & anti-cheat state locally
  useEffect(() => {
    if (phase !== 'taking' || !sessionStorageKey) return;
    try {
      localStorage.setItem(
        sessionStorageKey,
        JSON.stringify({
          startedAtIso,
          assignedExamId: activeAssignedExamId || exam?.id || null,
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
    activeAssignedExamId,
    exam?.id,
    mcAnswers,
    tfAnswers,
    shortAnswers,
    tabSwitchCount,
    penaltyPercent,
  ]);

  const resolveVariantForAssignment = useCallback(
    (
      assignment: ExamAssignmentRecord,
      preferredExamId?: string | null
    ): { exam: ExamRecord; questions: ExamQuestionRecord[] } | null => {
      if (poolExams.length === 0) {
        return exam ? { exam, questions } : null;
      }
      const assignPoolIds =
        Array.isArray(assignment.exam_pool_ids) && assignment.exam_pool_ids.length > 0
          ? assignment.exam_pool_ids
          : [assignment.exam_id];
      const eligible = poolExams.filter((item) => assignPoolIds.includes(item.exam.id));
      const candidates = eligible.length > 0 ? eligible : poolExams;
      if (preferredExamId) {
        const matched = candidates.find((item) => item.exam.id === preferredExamId);
        if (matched) return matched;
      }
      if (candidates.length === 1) return candidates[0];
      const randomIdx = Math.floor(Math.random() * candidates.length);
      return candidates[randomIdx] || candidates[0];
    },
    [exam, poolExams, questions]
  );

  const orderedParts = useMemo(() => {
    const mc = questions.filter((q) => q.part === 'multiple_choice');
    const tf = questions.filter((q) => q.part === 'true_false');
    const sa = questions.filter((q) => q.part === 'short_answer');
    const es = questions.filter((q) => q.part === 'essay');

    const attemptSuffix = attemptSeedNonce
      ? `_${attemptSeedNonce}`
      : attemptNumber > 1
      ? `_att${attemptNumber}`
      : '';
    const seedBase =
      activeAssignment && activeStudent
        ? `${activeAssignment.id}_${activeStudent.id}${attemptSuffix}`
        : 'default';

    const maybeShuffle = (list: ExamQuestionRecord[], salt: string) => {
      if (!activeAssignment?.shuffle_questions) return list;
      const groups = groupQuestionsBySharedPassage(list, (q) => q.content || {});
      return seededShuffle(groups, `${seedBase}_${salt}`).flatMap((g) => g.items);
    };

    return {
      mc: maybeShuffle(mc, 'mc'),
      tf: maybeShuffle(tf, 'tf'),
      sa: maybeShuffle(sa, 'sa'),
      es: maybeShuffle(es, 'es'),
    };
  }, [questions, activeAssignment, activeStudent, attemptSeedNonce, attemptNumber]);

  const getDisplayOptions = useCallback(
    (q: ExamQuestionRecord): ShuffledOptionItem[] => {
      const baseOptions: MultipleChoiceOption[] = q.content?.options || [];
      const labels: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
      const attemptSuffix = attemptSeedNonce
        ? `_${attemptSeedNonce}`
        : attemptNumber > 1
        ? `_att${attemptNumber}`
        : '';
      const arranged =
        activeAssignment?.shuffle_options && activeStudent
          ? seededShuffle(
              baseOptions,
              `${activeAssignment.id}_${activeStudent.id}_${q.id}${attemptSuffix}`
            )
          : baseOptions;

      return arranged.map((opt, idx) => ({
        displayLabel: labels[idx] || opt.label,
        originalLabel: opt.label,
        text: opt.text,
      }));
    },
    [activeAssignment, activeStudent, attemptSeedNonce, attemptNumber]
  );

  const enterExamWithSubmission = useCallback(
    async (
      assignment: ExamAssignmentRecord,
      student: StudentRecord,
      existingSub: SubmissionRecord | null,
      authoritativeNowMs: number,
      openClassDisplay?: string
    ) => {
      const endMs = new Date(assignment.end_time).getTime();
      if (authoritativeNowMs > endMs) {
        setLobbyError(
          `Phòng thi đã đóng theo giờ máy chủ (${new Date(
            assignment.end_time
          ).toLocaleString('vi-VN')}).`
        );
        return;
      }

      const antiCheatActive = assignment.anti_cheat_enabled !== false;
      const effectiveAttemptNum = Math.max(1, Number(existingSub?.attempt_number ?? 1));
      const effectiveShuffleNonce = existingSub?.shuffle_nonce || '';
      const effectiveHasPrevViolation = antiCheatActive
        ? Boolean(
            existingSub?.has_previous_violation || (existingSub?.violation_history_count ?? 0) >= 1
          )
        : false;
      const effectiveHistoryCount = antiCheatActive
        ? Number(existingSub?.violation_history_count ?? 0)
        : 0;

      const storageKey = `thuanphan_exam_${assignment.id}_${student.id}_att${effectiveAttemptNum}`;
      const isFreshTeacherUnlock = Boolean(existingSub && !existingSub.started_at);
      let restoredStartedAt =
        existingSub?.started_at || new Date(authoritativeNowMs).toISOString();
      let restoredAssignedExamId: string | null = existingSub?.assigned_exam_id || null;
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

      if (!isFreshTeacherUnlock) {
        try {
          const savedRaw = localStorage.getItem(storageKey);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as {
              startedAtIso?: string;
              assignedExamId?: string | null;
              mcAnswers?: Record<string, string>;
              tfAnswers?: Record<string, Record<string, boolean | null>>;
              shortAnswers?: Record<string, string>;
              tabSwitchCount?: number;
              penaltyPercent?: number;
            };
            if (!existingSub?.started_at && saved.startedAtIso) {
              restoredStartedAt = saved.startedAtIso;
            }
            if (!restoredAssignedExamId && saved.assignedExamId) {
              restoredAssignedExamId = saved.assignedExamId;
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
      }

      const drawnVariant = resolveVariantForAssignment(assignment, restoredAssignedExamId);
      const effectiveExam = drawnVariant?.exam || exam;
      const effectiveQuestions = drawnVariant?.questions || questions;
      const resolvedAssignedExamId = effectiveExam?.id || assignment.exam_id;
      if (drawnVariant) {
        setExam(drawnVariant.exam);
        setQuestions(drawnVariant.questions);
      }
      setActiveAssignedExamId(resolvedAssignedExamId);

      if (!antiCheatActive) {
        restoredSwitches = 0;
        restoredPenalty = 0;
      } else if (restoredSwitches >= 2) {
        restoredPenalty = 100;
      } else if (restoredSwitches === 1 && restoredPenalty < 20) {
        restoredPenalty = 20;
      }

      setMcAnswers(restoredMcAnswers);
      setTfAnswers(restoredTfAnswers);
      setShortAnswers(restoredShortAnswers);
      setEssayImageQueue({});

      const isMultiExamPool =
        (Array.isArray(assignment.exam_pool_ids) && assignment.exam_pool_ids.length > 1) ||
        poolExams.length > 1;

      // Nếu giáo viên vừa mở khóa thủ công (started_at = null) hoặc mới vào thi phòng trộn nhiều đề -> neo ngay assigned_exam_id & started_at lên DB
      if (isFreshTeacherUnlock || (!existingSub && isMultiExamPool)) {
        void upsertSubmission(db, {
          submission_id: existingSub?.id ?? null,
          assignment_id: assignment.id,
          assigned_exam_id: resolvedAssignedExamId,
          student_id: assignment.is_open_class ? null : student.id,
          custom_student_name: assignment.is_open_class ? student.full_name : null,
          custom_class_name: assignment.is_open_class
            ? openClassDisplay || 'Thí sinh tự do'
            : null,
          attempt_number: effectiveAttemptNum,
          shuffle_nonce: effectiveShuffleNonce || null,
          started_at: restoredStartedAt,
          submitted_at: restoredStartedAt,
          status: 'in_progress',
          mc_answers: {},
          tf_answers: {},
          short_answers: {},
          essay_images: {},
          auto_score: {
            ...gradeObjectiveQuestions(effectiveQuestions, {}, {}, {}),
            has_previous_violation: effectiveHasPrevViolation,
            violation_history_count: effectiveHistoryCount,
          },
          final_score: 0,
          tab_switch_count: 0,
          penalty_percent: 0,
          has_previous_violation: effectiveHasPrevViolation,
          violation_history_count: effectiveHistoryCount,
          violation_note: isFreshTeacherUnlock
            ? existingSub?.violation_note || 'Đang làm lại sau khi được giáo viên mở khóa'
            : null,
        })
          .then((saved) => {
            if (isMountedRef.current && saved?.id) {
              setActiveSubmissionId(saved.id);
            }
          })
          .catch(() => {});
      }

      persistActiveSession(assignment.class_id, assignment.id, student.id, {
        submissionId: existingSub?.id ?? null,
        isOpenClass: Boolean(assignment.is_open_class),
        customStudentName: assignment.is_open_class ? student.full_name : undefined,
        customClassName: assignment.is_open_class ? openClassDisplay : undefined,
      });

      tabSwitchCountRef.current = restoredSwitches;
      penaltyPercentRef.current = restoredPenalty;
      setTabSwitchCount(restoredSwitches);
      setPenaltyPercent(restoredPenalty);
      setHasPreviousViolation(effectiveHasPrevViolation);
      setViolationHistoryCount(effectiveHistoryCount);
      setAttemptNumber(effectiveAttemptNum);
      setAttemptSeedNonce(effectiveShuffleNonce);
      setShowStrike1Warning(restoredSwitches === 1);
      setExamLockedByViolation(restoredSwitches >= 2);

      const startTimestamp = new Date(restoredStartedAt).getTime();
      const durationDeadline = startTimestamp + assignment.duration_minutes * 60_000;
      const hardDeadline = Math.min(durationDeadline, endMs);
      const initialRemaining = Math.max(
        0,
        Math.floor((hardDeadline - authoritativeNowMs) / 1000)
      );

      hasAutoSubmittedRef.current = false;
      setSubmittedAttemptsHistory([]);
      setMaxAttemptsReachedNotice(null);
      setActiveAssignment(assignment);
      setActiveStudent(student);
      setActiveSubmissionId(existingSub?.id ?? null);
      setActiveOpenClassName(openClassDisplay || '');
      setStartedAtIso(restoredStartedAt);
      setSecondsLeft(initialRemaining);
      setPhase('taking');
    },
    [db, exam, poolExams.length, questions, persistActiveSession, resolveVariantForAssignment]
  );

  const handleConfirmOpenSecondAttempt = async () => {
    if (!openRetakeConfirm || startingExam) return;
    setStartingExam(true);
    setLobbyError(null);
    try {
      const { assignment, studentName, className } = openRetakeConfirm;
      const attempt2Sub = await startOpenClassAttempt(db, {
        assignmentId: assignment.id,
        customStudentName: studentName,
        customClassName: className,
        attemptNumber: 2,
      });
      const srvMs = attempt2Sub.server_now
        ? new Date(attempt2Sub.server_now).getTime()
        : await syncServerClock();
      if (!Number.isNaN(srvMs)) {
        setServerOffsetMs(srvMs - Date.now());
      }
      const virtualStudent = buildVirtualOpenStudent(
        attempt2Sub.custom_student_name || studentName,
        attempt2Sub.attempt_number || 2,
        attempt2Sub.id
      );
      setOpenRetakeConfirm(null);
      await enterExamWithSubmission(
        assignment,
        virtualStudent,
        attempt2Sub,
        Number.isNaN(srvMs) ? Date.now() : srvMs,
        attempt2Sub.custom_class_name || className
      );
    } catch (err) {
      setLobbyError(
        err instanceof Error ? err.message : 'Không thể bắt đầu lượt làm lại lần 2.'
      );
      setOpenRetakeConfirm(null);
    } finally {
      setStartingExam(false);
    }
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment || startingExam) return;
    setLobbyError(null);
    setOpenRetakeConfirm(null);

    if (selectedAssignment.is_open_class) {
      const formattedName = formatVietnamesePersonName(openStudentNameInput);
      const formattedClass = normalizeOpenClassName(openClassNameInput);
      if (!formattedName) {
        setLobbyError('Vui lòng nhập Họ và tên thí sinh trước khi bắt đầu làm bài.');
        return;
      }
      setOpenStudentNameInput(formattedName);
      if (openClassNameInput.trim()) {
        setOpenClassNameInput(openClassNameInput.trim().replace(/\s+/g, ' '));
      }

      setStartingExam(true);
      try {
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

        const existingAttempts = await getOpenClassSubmissions(
          db,
          selectedAssignment.id,
          formattedName
        );
        const srvNowSample = existingAttempts.find((s) => s.server_now)?.server_now;
        const authoritativeNowMs =
          srvNowSample && !Number.isNaN(new Date(srvNowSample).getTime())
            ? new Date(srvNowSample).getTime()
            : nowMs;
        if (srvNowSample && !Number.isNaN(authoritativeNowMs)) {
          setServerOffsetMs(authoritativeNowMs - Date.now());
        }

        const lockedSub = existingAttempts.find(
          (s) =>
            s.status === 'disqualified_cooldown' || s.status === 'permanently_disqualified'
        );
        if (lockedSub) {
          const virtualStudent = buildVirtualOpenStudent(
            lockedSub.custom_student_name || formattedName,
            lockedSub.attempt_number || 1,
            lockedSub.id
          );
          persistActiveSession(null, selectedAssignment.id, virtualStudent.id, {
            submissionId: lockedSub.id,
            isOpenClass: true,
            customStudentName: lockedSub.custom_student_name || formattedName,
            customClassName: lockedSub.custom_class_name || formattedClass,
          });
          setActiveAssignment(selectedAssignment);
          setActiveStudent(virtualStudent);
          setActiveSubmissionId(lockedSub.id);
          setActiveOpenClassName(lockedSub.custom_class_name || formattedClass);
          setDisqualifiedSubmission(lockedSub);
          setHasPreviousViolation(Boolean(lockedSub.has_previous_violation));
          setViolationHistoryCount(lockedSub.violation_history_count || 1);
          setAttemptNumber(lockedSub.attempt_number || 1);
          setAttemptSeedNonce(lockedSub.shuffle_nonce || '');
          if (lockedSub.status === 'disqualified_cooldown') {
            setCooldownRemainingSec(
              getCooldownRemainingSeconds(lockedSub.disqualified_at, authoritativeNowMs)
            );
            setRetakeError(null);
            setPhase('cooldown_locked');
          } else {
            setPhase('permanently_locked');
          }
          return;
        }

        const inProgressSub = existingAttempts.find((s) => s.status === 'in_progress');
        if (inProgressSub) {
          const virtualStudent = buildVirtualOpenStudent(
            inProgressSub.custom_student_name || formattedName,
            inProgressSub.attempt_number || 1,
            inProgressSub.id
          );
          await enterExamWithSubmission(
            selectedAssignment,
            virtualStudent,
            inProgressSub,
            authoritativeNowMs,
            inProgressSub.custom_class_name || formattedClass
          );
          return;
        }

        const maxAttempts = Math.max(1, Number(selectedAssignment.max_attempts ?? 2));
        if (existingAttempts.length === 0) {
          if (authoritativeNowMs > endMs) {
            setLobbyError(
              `Phòng thi đã đóng theo giờ máy chủ (${new Date(
                selectedAssignment.end_time
              ).toLocaleString('vi-VN')}).`
            );
            return;
          }
          const attempt1Sub = await startOpenClassAttempt(db, {
            assignmentId: selectedAssignment.id,
            customStudentName: formattedName,
            customClassName: formattedClass,
            attemptNumber: 1,
          });
          const virtualStudent = buildVirtualOpenStudent(
            attempt1Sub.custom_student_name || formattedName,
            attempt1Sub.attempt_number || 1,
            attempt1Sub.id
          );
          await enterExamWithSubmission(
            selectedAssignment,
            virtualStudent,
            attempt1Sub,
            authoritativeNowMs,
            attempt1Sub.custom_class_name || formattedClass
          );
          return;
        }

        // Đã nộp >= maxAttempts (ví dụ đủ 2 lần hoặc phòng chỉ cho 1 lần)
        const latestAttemptNum = Math.max(
          ...existingAttempts.map((s) => Number(s.attempt_number || 1)),
          existingAttempts.length
        );
        if (existingAttempts.length >= maxAttempts || latestAttemptNum >= maxAttempts) {
          clearActiveSession();
          const lastSub = existingAttempts[existingAttempts.length - 1];
          const matchedVariant = resolveVariantForAssignment(
            selectedAssignment,
            lastSub.assigned_exam_id
          );
          if (matchedVariant) {
            setExam(matchedVariant.exam);
            setQuestions(matchedVariant.questions);
            setActiveAssignedExamId(matchedVariant.exam.id);
          }
          setActiveAssignment(selectedAssignment);
          setActiveStudent(
            buildVirtualOpenStudent(
              lastSub.custom_student_name || formattedName,
              lastSub.attempt_number || latestAttemptNum,
              lastSub.id
            )
          );
          setActiveOpenClassName(lastSub.custom_class_name || formattedClass);
          setSubmittedAttemptsHistory(existingAttempts);
          setMaxAttemptsReachedNotice(
            `Bạn đã hoàn thành tối đa ${maxAttempts} lượt làm bài cho đề thi này.`
          );
          setCompletedSubmission(lastSub);
          setPhase('submitted');
          return;
        }

        // Đã nộp 1 lần (attempt_number = 1) và maxAttempts >= 2
        if (authoritativeNowMs > endMs) {
          clearActiveSession();
          const onlySub = existingAttempts[0];
          const matchedVariant = resolveVariantForAssignment(
            selectedAssignment,
            onlySub.assigned_exam_id
          );
          if (matchedVariant) {
            setExam(matchedVariant.exam);
            setQuestions(matchedVariant.questions);
            setActiveAssignedExamId(matchedVariant.exam.id);
          }
          setActiveAssignment(selectedAssignment);
          setActiveStudent(
            buildVirtualOpenStudent(
              onlySub.custom_student_name || formattedName,
              onlySub.attempt_number || 1,
              onlySub.id
            )
          );
          setActiveOpenClassName(onlySub.custom_class_name || formattedClass);
          setSubmittedAttemptsHistory(existingAttempts);
          setCompletedSubmission(onlySub);
          setPhase('submitted');
          return;
        }

        setOpenRetakeConfirm({
          assignment: selectedAssignment,
          studentName: formattedName,
          className: formattedClass,
          attempt1Submission: existingAttempts[0],
        });
      } catch (err) {
        setLobbyError(
          err instanceof Error ? err.message : 'Không thể kiểm tra hồ sơ thí sinh.'
        );
      } finally {
        setStartingExam(false);
      }
      return;
    }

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

    setStartingExam(true);
    try {
      const nowMs = await syncServerClock();
      const startMs = new Date(selectedAssignment.start_time).getTime();

      if (nowMs < startMs) {
        setLobbyError(
          `Phòng thi chưa mở theo giờ máy chủ. Thời gian mở đề: ${new Date(
            selectedAssignment.start_time
          ).toLocaleString('vi-VN')}.`
        );
        return;
      }

      // Kiểm tra hồ sơ bài làm / trạng thái khóa trước đó trên máy chủ
      const existingSub = await getStudentSubmission(
        db,
        selectedAssignment.id,
        chosenStudent.id
      );

      const authoritativeNowMs =
        existingSub?.server_now && !Number.isNaN(new Date(existingSub.server_now).getTime())
          ? new Date(existingSub.server_now).getTime()
          : nowMs;
      if (existingSub?.server_now) {
        setServerOffsetMs(authoritativeNowMs - Date.now());
      }

      if (existingSub?.status === 'disqualified_cooldown') {
        persistActiveSession(
          selectedAssignment.class_id,
          selectedAssignment.id,
          chosenStudent.id,
          { submissionId: existingSub.id }
        );
        setActiveAssignment(selectedAssignment);
        setActiveStudent(chosenStudent);
        setActiveSubmissionId(existingSub.id);
        setDisqualifiedSubmission(existingSub);
        setHasPreviousViolation(Boolean(existingSub.has_previous_violation));
        setViolationHistoryCount(existingSub.violation_history_count || 1);
        setAttemptNumber(existingSub.attempt_number || 1);
        setAttemptSeedNonce(existingSub.shuffle_nonce || '');
        setCooldownRemainingSec(
          getCooldownRemainingSeconds(existingSub.disqualified_at, authoritativeNowMs)
        );
        setRetakeError(null);
        setPhase('cooldown_locked');
        return;
      }

      if (existingSub?.status === 'permanently_disqualified') {
        persistActiveSession(
          selectedAssignment.class_id,
          selectedAssignment.id,
          chosenStudent.id,
          { submissionId: existingSub.id }
        );
        setActiveAssignment(selectedAssignment);
        setActiveStudent(chosenStudent);
        setActiveSubmissionId(existingSub.id);
        setDisqualifiedSubmission(existingSub);
        setHasPreviousViolation(true);
        setViolationHistoryCount(existingSub.violation_history_count || 2);
        setAttemptNumber(existingSub.attempt_number || 2);
        setAttemptSeedNonce(existingSub.shuffle_nonce || '');
        setPhase('permanently_locked');
        return;
      }

      if (existingSub && existingSub.status !== 'in_progress') {
        clearActiveSession();
        const matchedVariant = resolveVariantForAssignment(
          selectedAssignment,
          existingSub.assigned_exam_id
        );
        if (matchedVariant) {
          setExam(matchedVariant.exam);
          setQuestions(matchedVariant.questions);
          setActiveAssignedExamId(matchedVariant.exam.id);
        }
        setActiveAssignment(selectedAssignment);
        setActiveStudent(chosenStudent);
        setActiveSubmissionId(existingSub.id);
        setSubmittedAttemptsHistory([]);
        setMaxAttemptsReachedNotice(null);
        setCompletedSubmission(existingSub);
        setPhase('submitted');
        return;
      }

      await enterExamWithSubmission(
        selectedAssignment,
        chosenStudent,
        existingSub,
        authoritativeNowMs
      );
    } catch (err) {
      setLobbyError(
        err instanceof Error ? err.message : 'Không thể bắt đầu làm bài thi.'
      );
    } finally {
      setStartingExam(false);
    }
  };

  const handleEssayFilesSelected = async (
    questionId: string,
    files: FileList | null
  ) => {
    if (!files || files.length === 0) return;
    const existingCount = (essayImageQueue[questionId] || []).length;
    const remainSlots = Math.max(0, MAX_ESSAY_IMAGES_PER_QUESTION - existingCount);
    if (remainSlots <= 0) {
      setSubmitError(
        `Mỗi câu tự luận chỉ được tải lên tối đa ${MAX_ESSAY_IMAGES_PER_QUESTION} ảnh bài làm.`
      );
      return;
    }

    const pickedFiles = Array.from(files).slice(0, remainSlots);
    const ignoredCount = files.length - pickedFiles.length;

    setCompressingId(questionId);
    setSubmitError(null);

    try {
      const results: QueuedEssayImage[] = [];
      for (const file of pickedFiles) {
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
        [questionId]: [...(prev[questionId] || []), ...results].slice(
          0,
          MAX_ESSAY_IMAGES_PER_QUESTION
        ),
      }));
      if (ignoredCount > 0) {
        setSubmitError(
          `Đã nhận ${pickedFiles.length} ảnh. Mỗi câu tự luận chỉ giữ tối đa ${MAX_ESSAY_IMAGES_PER_QUESTION} ảnh.`
        );
      }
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

  const postGradeEssayRequest = useCallback(
    async <T,>(payloadBody: Record<string, unknown>): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (typeof payloadBody.geminiApiKey === 'string' && payloadBody.geminiApiKey.trim()) {
        headers['x-gemini-api-key'] = payloadBody.geminiApiKey.trim();
      }
      const response = await fetch('/api/submissions/grade-essay', {
        method: 'POST',
        headers,
        body: JSON.stringify(payloadBody),
      });

      const rawText = await response.text();
      let json = {} as T & { error?: string; code?: string };
      try {
        json = (rawText ? JSON.parse(rawText) : {}) as T & { error?: string; code?: string };
      } catch {
        throw new Error(
          `Máy chủ chấm bài trả về phản hồi không hợp lệ (HTTP ${response.status}).`
        );
      }
      if (!response.ok) {
        const friendly = sanitizeFriendlyErrorMessage(
          {
            message: json.error || `Không thể chấm tự luận AI (HTTP ${response.status}).`,
            status: response.status,
            code: json.code,
          },
          `Không thể chấm tự luận AI (HTTP ${response.status}).`
        );
        throw new Error(friendly);
      }
      return json;
    },
    []
  );

  const runBackgroundEssayGrading = useCallback(
    async (savedSub: SubmissionRecord) => {
      if (orderedParts.es.length === 0) return;

      setEssayGradingStatus('grading');
      setEssayGradingNotice(
        'Bài làm và ảnh viết tay đã lưu an toàn! Hệ thống đang gửi Gemini AI chấm gợi ý tự luận...'
      );

      try {
        const geminiApiKey = getSavedGeminiKey();

        if (db) {
          const browserCreds =
            dbProvider === 'supabase' ? getBrowserSavedSupabaseCredentials() : null;
          const payload = await postGradeEssayRequest<{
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
                overall_comment: 'Học sinh chưa nộp ảnh bài làm cho câu hỏi này.',
                steps: [],
                graded_at: new Date().toISOString(),
              };
              continue;
            }

            const resolvedSubject = normalizeExamSubject(
              exam?.subject,
              `${exam?.title || ''} ${exam?.description || ''}`
            );
            const res = await postGradeEssayRequest<{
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
              subject: resolvedSubject,
              examTitle: exam?.title || '',
              examDescription: exam?.description || '',
              ...(geminiApiKey ? { geminiApiKey } : {}),
            });
            if (res.grading) {
              essayGradingMap[eq.id] = res.grading;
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
        const cleanMsg = sanitizeFriendlyErrorMessage(err, 'AI tạm bận hoặc quá tải.');
        setEssayGradingStatus('error');
        setEssayGradingNotice(
          `Bài làm và ảnh viết tay đã được lưu an toàn lên hệ thống. ${cleanMsg} Giáo viên sẽ xem bài và chấm điểm trực tiếp.`
        );
      }
    },
    [db, dbProvider, exam, orderedParts.es, questions, postGradeEssayRequest]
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

      const antiCheatActive = activeAssignment.anti_cheat_enabled !== false;
      const effectiveSwitches = antiCheatActive
        ? Math.max(tabSwitchCountRef.current, antiCheatOverride?.tabSwitchCount ?? 0)
        : 0;
      const isViolationAutoLock =
        antiCheatActive &&
        (antiCheatOverride?.violationStatus === 'violated' || effectiveSwitches >= 2);
      const effectivePenalty = !antiCheatActive
        ? 0
        : antiCheatOverride?.penaltyPercent !== undefined
        ? antiCheatOverride.penaltyPercent
        : isViolationAutoLock
        ? 100
        : effectiveSwitches === 1
        ? Math.max(20, penaltyPercentRef.current)
        : penaltyPercentRef.current;
      const effectiveViolationStatus = !antiCheatActive
        ? 'valid'
        : antiCheatOverride?.violationStatus ||
          (isViolationAutoLock || effectivePenalty >= 100
            ? 'violated'
            : effectiveSwitches === 1 || effectivePenalty > 0
            ? 'warning_20_percent'
            : 'valid');
      const effectiveViolationNote = !antiCheatActive
        ? undefined
        : antiCheatOverride?.violationNote ||
          (effectiveViolationStatus === 'violated'
            ? hasPreviousViolation
              ? 'Khóa vĩnh viễn (Vi phạm lần 2)'
              : 'Đang bị khóa 10p (Vi phạm quy chế)'
            : effectiveViolationStatus === 'warning_20_percent'
            ? hasPreviousViolation
              ? 'Trừ 20% điểm (Chuyển tab 1 lần - Từng vi phạm quy chế lần 1)'
              : 'Trừ 20% điểm (Chuyển tab lần 1)'
            : undefined);

      const targetSubmissionStatus: SubmissionRecord['status'] =
        effectiveViolationStatus === 'violated'
          ? hasPreviousViolation
            ? 'permanently_disqualified'
            : 'disqualified_cooldown'
          : orderedParts.es.length > 0 &&
            Object.values(essayImageQueue).some((arr) => arr.length > 0)
          ? 'grading_essay'
          : 'graded';

      setSubmitting(true);
      setSubmitError(null);
      setSubmitStatusText(
        effectiveViolationStatus === 'violated'
          ? hasPreviousViolation
            ? 'Đang khóa vĩnh viễn bài thi do tái phạm quy chế lần 2...'
            : 'Đang thu bài và kích hoạt khóa phòng thi 10 phút do vi phạm quy chế...'
          : 'Đang tải ảnh bài làm và lưu bài lên hệ thống...'
      );

      try {
        const uploadedEssayUrls: Record<string, string[]> = {};

        if (!isViolationAutoLock) {
          const uploadedEntries = await Promise.all(
            orderedParts.es.map(async (eq): Promise<[string, string[]]> => {
              const queued = essayImageQueue[eq.id] || [];
              if (queued.length === 0) return [eq.id, []];
              const urls = await Promise.all(
                queued.map((item, i) =>
                  uploadEssayImage(db, {
                    examId: exam.id,
                    studentId: activeStudent.id,
                    questionId: eq.id,
                    index: i,
                    file: item.file,
                  })
                )
              );
              return [eq.id, urls];
            })
          );
          for (const [eqId, urls] of uploadedEntries) {
            if (urls.length > 0) {
              uploadedEssayUrls[eqId] = urls;
            }
          }
        }

        const rawBreakdown = gradeObjectiveQuestions(
          questions,
          mcAnswers,
          tfAnswers,
          shortAnswers
        );
        const nextHistoryCount =
          effectiveViolationStatus === 'violated'
            ? violationHistoryCount + 1
            : violationHistoryCount;
        const objectiveBreakdown = applyAntiCheatPenalty(rawBreakdown, {
          tabSwitchCount: effectiveSwitches,
          penaltyPercent: effectivePenalty,
          violationStatus: effectiveViolationStatus,
          hasPreviousViolation,
          violationHistoryCount: nextHistoryCount,
          ...(effectiveViolationNote ? { violationNote: effectiveViolationNote } : {}),
        });
        const initialFinalScore =
          effectiveViolationStatus === 'violated'
            ? 0
            : computeFinalScore(objectiveBreakdown);
        const hasEssayQuestions = !isViolationAutoLock && orderedParts.es.length > 0;

        // 1. Lưu NGAY bài làm / trạng thái khóa lên Cloud DB
        const savedSubmission = await upsertSubmission(db, {
          submission_id: activeSubmissionId,
          assignment_id: activeAssignment.id,
          assigned_exam_id: activeAssignedExamId || exam.id,
          student_id: activeAssignment.is_open_class ? null : activeStudent.id,
          custom_student_name: activeAssignment.is_open_class
            ? activeStudent.full_name
            : null,
          custom_class_name: activeAssignment.is_open_class
            ? activeOpenClassName || 'Thí sinh tự do'
            : null,
          attempt_number: attemptNumber,
          shuffle_nonce: attemptSeedNonce || null,
          started_at: startedAtIso || new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          status: targetSubmissionStatus,
          mc_answers: mcAnswers,
          tf_answers: tfAnswers,
          short_answers: shortAnswers,
          essay_images: uploadedEssayUrls,
          auto_score: objectiveBreakdown,
          final_score: initialFinalScore,
          tab_switch_count: objectiveBreakdown.tab_switch_count ?? effectiveSwitches,
          penalty_percent: objectiveBreakdown.penalty_percent ?? effectivePenalty,
          has_previous_violation: hasPreviousViolation,
          violation_history_count: nextHistoryCount,
          violation_note: objectiveBreakdown.violation_note || null,
        });

        setActiveSubmissionId(savedSubmission.id);

        if (sessionStorageKey) {
          localStorage.removeItem(sessionStorageKey);
        }

        if (savedSubmission.server_now) {
          const srvMs = new Date(savedSubmission.server_now).getTime();
          if (!Number.isNaN(srvMs)) {
            setServerOffsetMs(srvMs - Date.now());
          }
        }

        if (savedSubmission.status === 'disqualified_cooldown') {
          persistActiveSession(
            activeAssignment.class_id,
            activeAssignment.id,
            activeStudent.id,
            {
              submissionId: savedSubmission.id,
              isOpenClass: Boolean(activeAssignment.is_open_class),
              customStudentName: activeAssignment.is_open_class
                ? activeStudent.full_name
                : undefined,
              customClassName: activeAssignment.is_open_class
                ? activeOpenClassName
                : undefined,
            }
          );
          setDisqualifiedSubmission(savedSubmission);
          setViolationHistoryCount(savedSubmission.violation_history_count || 1);
          setHasPreviousViolation(Boolean(savedSubmission.has_previous_violation));
          setCooldownRemainingSec(
            getCooldownRemainingSeconds(
              savedSubmission.disqualified_at,
              savedSubmission.server_now
                ? new Date(savedSubmission.server_now).getTime()
                : Date.now() + serverOffsetMs
            )
          );
          setRetakeError(null);
          setExamLockedByViolation(false);
          setPhase('cooldown_locked');
          setSubmitting(false);
          setSubmitStatusText('');
          return;
        }

        if (savedSubmission.status === 'permanently_disqualified') {
          persistActiveSession(
            activeAssignment.class_id,
            activeAssignment.id,
            activeStudent.id,
            {
              submissionId: savedSubmission.id,
              isOpenClass: Boolean(activeAssignment.is_open_class),
              customStudentName: activeAssignment.is_open_class
                ? activeStudent.full_name
                : undefined,
              customClassName: activeAssignment.is_open_class
                ? activeOpenClassName
                : undefined,
            }
          );
          setDisqualifiedSubmission(savedSubmission);
          setViolationHistoryCount(savedSubmission.violation_history_count || 2);
          setHasPreviousViolation(true);
          setExamLockedByViolation(false);
          setPhase('permanently_locked');
          setSubmitting(false);
          setSubmitStatusText('');
          return;
        }

        clearActiveSession();

        // 2. Hiển thị "Đã nộp bài thành công!" tức thì cho học sinh
        setCompletedSubmission(savedSubmission);
        setSubmittedAttemptsHistory([]);
        setMaxAttemptsReachedNotice(null);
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
      activeAssignedExamId,
      activeStudent,
      activeSubmissionId,
      activeOpenClassName,
      attemptNumber,
      attemptSeedNonce,
      submitting,
      orderedParts.es,
      essayImageQueue,
      questions,
      mcAnswers,
      tfAnswers,
      shortAnswers,
      startedAtIso,
      sessionStorageKey,
      hasPreviousViolation,
      violationHistoryCount,
      serverOffsetMs,
      persistActiveSession,
      clearActiveSession,
      runBackgroundEssayGrading,
    ]
  );

  useEffect(() => {
    submitLatestRef.current = handleSubmitExam;
  }, [handleSubmitExam]);

  const handleStartRetake = useCallback(async () => {
    if (!activeAssignment || !activeStudent || retakeLoading) return;
    setRetakeLoading(true);
    setRetakeError(null);

    try {
      const retakeSub = await startRetakeSubmission(
        db,
        activeAssignment.id,
        activeAssignment.is_open_class ? null : activeStudent.id,
        activeSubmissionId || undefined
      );

      let srvMs = Date.now() + serverOffsetMs;
      if (retakeSub.server_now) {
        const parsedSrvMs = new Date(retakeSub.server_now).getTime();
        if (!Number.isNaN(parsedSrvMs)) {
          srvMs = parsedSrvMs;
          setServerOffsetMs(parsedSrvMs - Date.now());
        }
      } else {
        srvMs = await syncServerClock();
      }

      const freshStartedIso = retakeSub.started_at || new Date(srvMs).toISOString();
      const endMs = new Date(activeAssignment.end_time).getTime();
      const durationDeadline =
        new Date(freshStartedIso).getTime() + activeAssignment.duration_minutes * 60_000;
      const hardDeadline = Math.min(durationDeadline, endMs);
      const initialRemaining = Math.max(0, Math.floor((hardDeadline - srvMs) / 1000));

      // Reset toàn bộ câu trả lời & bộ đếm chuyển tab của lượt mới, đảo lại đề qua shuffle_nonce mới
      if (sessionStorageKey) {
        localStorage.removeItem(sessionStorageKey);
      }
      setMcAnswers({});
      setTfAnswers({});
      setShortAnswers({});
      setEssayImageQueue({});
      tabSwitchCountRef.current = 0;
      penaltyPercentRef.current = 0;
      setTabSwitchCount(0);
      setPenaltyPercent(0);
      setShowStrike1Warning(false);
      setExamLockedByViolation(false);
      hasAutoSubmittedRef.current = false;

      setHasPreviousViolation(true);
      setViolationHistoryCount(retakeSub.violation_history_count || 1);
      setAttemptNumber(retakeSub.attempt_number || 2);
      setAttemptSeedNonce(retakeSub.shuffle_nonce || `retake_${retakeSub.attempt_number || 2}`);
      setActiveSubmissionId(retakeSub.id);
      setDisqualifiedSubmission(null);
      setStartedAtIso(freshStartedIso);
      setSecondsLeft(initialRemaining);
      persistActiveSession(
        activeAssignment.class_id,
        activeAssignment.id,
        activeStudent.id,
        {
          submissionId: retakeSub.id,
          isOpenClass: Boolean(activeAssignment.is_open_class),
          customStudentName: activeAssignment.is_open_class
            ? activeStudent.full_name
            : undefined,
          customClassName: activeAssignment.is_open_class
            ? activeOpenClassName
            : undefined,
        }
      );
      setPhase('taking');
    } catch (err) {
      setRetakeError(
        err instanceof Error
          ? err.message
          : 'Không thể mở lại lượt làm bài. Vui lòng thử lại sau.'
      );
      await syncServerClock();
    } finally {
      setRetakeLoading(false);
    }
  }, [
    db,
    activeAssignment,
    activeStudent,
    activeSubmissionId,
    activeOpenClassName,
    retakeLoading,
    serverOffsetMs,
    sessionStorageKey,
    persistActiveSession,
    syncServerClock,
  ]);

  const saveAntiCheatCheckpoint = useCallback(
    async (nextSwitches: number) => {
      if (
        !activeAssignment ||
        activeAssignment.anti_cheat_enabled === false ||
        !activeStudent ||
        nextSwitches <= 0
      ) {
        return;
      }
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
          hasPreviousViolation,
          violationHistoryCount,
          violationNote:
            nextSwitches >= 2
              ? 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)'
              : hasPreviousViolation
              ? 'Trừ 20% điểm (Chuyển tab 1 lần - Từng vi phạm quy chế lần 1)'
              : 'Trừ 20% điểm (Chuyển tab lần 1)',
        });
        const saved = await upsertSubmission(db, {
          submission_id: activeSubmissionId,
          assignment_id: activeAssignment.id,
          assigned_exam_id: activeAssignedExamId || exam?.id || null,
          student_id: activeAssignment.is_open_class ? null : activeStudent.id,
          custom_student_name: activeAssignment.is_open_class
            ? activeStudent.full_name
            : null,
          custom_class_name: activeAssignment.is_open_class
            ? activeOpenClassName || 'Thí sinh tự do'
            : null,
          attempt_number: attemptNumber,
          shuffle_nonce: attemptSeedNonce || null,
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
          has_previous_violation: hasPreviousViolation,
          violation_history_count: violationHistoryCount,
          violation_note: checkpointAuto.violation_note || null,
        });
        setActiveSubmissionId(saved.id);
      } catch {
        // Giữ trạng thái localStorage nếu mạng tạm gián đoạn; điểm phạt vẫn áp dụng khi nộp bài
      }
    },
    [
      db,
      activeAssignment,
      activeAssignedExamId,
      activeStudent,
      activeSubmissionId,
      activeOpenClassName,
      attemptNumber,
      attemptSeedNonce,
      startedAtIso,
      questions,
      mcAnswers,
      tfAnswers,
      shortAnswers,
      hasPreviousViolation,
      violationHistoryCount,
    ]
  );

  useEffect(() => {
    saveAntiCheatCheckpointRef.current = saveAntiCheatCheckpoint;
  }, [saveAntiCheatCheckpoint]);

  // Nếu học sinh F5 lại bài in_progress đã từng vi phạm lần 2 từ DB -> khóa và thu bài ngay (khi chống gian lận bật)
  useEffect(() => {
    if (
      phase === 'taking' &&
      activeAssignment?.anti_cheat_enabled !== false &&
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
  }, [phase, activeAssignment?.anti_cheat_enabled, examLockedByViolation, submitting]);

  // Giám sát chuyển tab / rời màn hình với độ trễ an toàn 5 giây + chặn phím tắt copy (chỉ bật khi anti_cheat_enabled !== false)
  useEffect(() => {
    if (phase !== 'taking' || activeAssignment?.anti_cheat_enabled === false) return;

    const persistStrikeLocally = (nextSwitches: number, nextPenalty: number) => {
      if (!sessionStorageKey) return;
      try {
        localStorage.setItem(
          sessionStorageKey,
          JSON.stringify({
            startedAtIso,
            assignedExamId: activeAssignedExamId || exam?.id || null,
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
    activeAssignment?.anti_cheat_enabled,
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
    const isOpenClassRoom = Boolean(selectedAssignment?.is_open_class);
    const lockedClassName = isOpenClassRoom
      ? 'Lớp tự do (Thí sinh tự nhập tên)'
      : `Lớp ${(selectedAssignment?.classes as ClassRecord | undefined)?.name || 'Lớp'}`;

    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-1.5 border-b border-slate-100 pb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Tạo đề - Kiểm tra - Chấm tự luận
            </p>
            <h1 className="text-2xl font-bold text-slate-900">
              {poolExams.length > 1
                ? `${exam.title} (Nhóm ${poolExams.length} đề ngẫu nhiên)`
                : exam.title}
            </h1>
            {poolExams.length > 1 && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
                <Shuffle className="h-3.5 w-3.5" />
                <span>
                  Phòng thi trộn nhiều đề tương đương — hệ thống sẽ phát ngẫu nhiên 1 đề khi bạn vào làm bài.
                </span>
              </div>
            )}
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
                <div
                  className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
                    isOpenClassRoom
                      ? 'border-indigo-200 bg-indigo-50/70'
                      : 'border-blue-200 bg-blue-50/70'
                  }`}
                >
                  <div>
                    <span
                      className={`text-xs font-medium ${
                        isOpenClassRoom ? 'text-indigo-700' : 'text-blue-700'
                      }`}
                    >
                      Hình thức phòng thi
                    </span>
                    <p
                      className={`text-base font-extrabold ${
                        isOpenClassRoom ? 'text-indigo-950' : 'text-blue-950'
                      }`}
                    >
                      {lockedClassName}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-xs font-medium ${
                        isOpenClassRoom ? 'text-indigo-700' : 'text-blue-700'
                      }`}
                    >
                      Thời gian làm bài
                    </span>
                    <p
                      className={`text-base font-extrabold ${
                        isOpenClassRoom ? 'text-indigo-950' : 'text-blue-950'
                      }`}
                    >
                      {selectedAssignment?.duration_minutes} phút
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    1. Chọn lớp / phòng thi của bạn
                  </label>
                  <select
                    value={selectedAssignmentId}
                    onChange={(e) => setSelectedAssignmentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    {assignments.map((assign) => (
                      <option key={assign.id} value={assign.id}>
                        {assign.is_open_class
                          ? 'Lớp tự do (Tự nhập tên)'
                          : `Lớp ${(assign.classes as ClassRecord | undefined)?.name || 'Lớp'}`}{' '}
                        — {assign.duration_minutes} phút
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

              {isOpenClassRoom ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-slate-800">
                      {isLockedSingleClass ? '1.' : '2.'} Họ và tên thí sinh{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={openStudentNameInput}
                      onChange={(e) => setOpenStudentNameInput(e.target.value)}
                      onBlur={() => {
                        if (openStudentNameInput.trim()) {
                          setOpenStudentNameInput((prev) => formatVietnamesePersonName(prev));
                        }
                      }}
                      placeholder="Nhập đầy đủ Họ và tên (VD: Nguyễn Văn An)"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-slate-800">
                      {isLockedSingleClass ? '2.' : '3.'} Lớp / Đơn vị{' '}
                      <span className="text-xs font-normal text-slate-500">(tùy chọn)</span>
                    </label>
                    <input
                      type="text"
                      value={openClassNameInput}
                      onChange={(e) => setOpenClassNameInput(e.target.value)}
                      placeholder="Ví dụ: 12A1 (để trống mặc định là Thí sinh tự do)"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {(selectedAssignment?.max_attempts ?? 2) >= 2 && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
                      Phòng thi tự do cho phép tối đa <strong>2 lượt làm bài</strong>. Nếu làm lại lần 2, hệ thống tự động đảo lại đề (nếu bật) và lưu kèm ghi chú <strong>Làm lần 2</strong>.
                    </div>
                  )}
                </div>
              ) : (
                <>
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
                </>
              )}

              {lobbyError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{lobbyError}</span>
                </div>
              )}

              {isAfterEnd && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  Phòng thi đã kết thúc theo giờ máy chủ ({new Date(endMs).toLocaleString('vi-VN')}). Nếu bạn đã nộp bài trước đó, hãy nhập đúng thông tin rồi bấm nút bên dưới để xem lại điểm và lời giải chi tiết.
                </div>
              )}

              <button
                type="submit"
                disabled={
                  startingExam ||
                  !selectedAssignment ||
                  (!isOpenClassRoom && students.length === 0) ||
                  (isOpenClassRoom && !openStudentNameInput.trim()) ||
                  isBeforeStart
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {startingExam ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
                <span>
                  {startingExam
                    ? 'Đang kiểm tra phòng thi...'
                    : isAfterEnd
                    ? 'Xem kết quả & lời giải (Phòng thi đã đóng)'
                    : isBeforeStart
                    ? 'Chưa đến giờ mở đề'
                    : 'Bắt đầu làm bài'}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Hộp thoại xác nhận làm lại lần 2 cho thí sinh Lớp tự do */}
        {openRetakeConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl border border-indigo-200 bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <RefreshCw className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Xác nhận làm lại lần 2
                  </h2>
                  <p className="text-xs text-slate-600">
                    Thí sinh: <strong className="text-slate-900">{openRetakeConfirm.studentName}</strong> ({openRetakeConfirm.className})
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-sm text-slate-800 leading-relaxed space-y-1.5">
                <p>
                  Hệ thống ghi nhận bạn đã hoàn thành bài thi này 1 lần. Bạn có muốn tiếp tục làm lại lần 2 không?{' '}
                  <strong>(Kết quả lần 2 sẽ được lưu kèm ghi chú &apos;Làm lần 2&apos;)</strong>
                </p>
                <p className="text-xs text-indigo-800 font-medium">
                  Điểm lần 1 đã lưu: <strong>{openRetakeConfirm.attempt1Submission.final_score} điểm</strong>
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmOpenSecondAttempt}
                  disabled={startingExam}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {startingExam ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>Đồng ý, vào làm lại lần 2</span>
                </button>
                <button
                  type="button"
                  disabled={startingExam}
                  onClick={() => {
                    const sub1 = openRetakeConfirm.attempt1Submission;
                    const matchedVariant = resolveVariantForAssignment(
                      openRetakeConfirm.assignment,
                      sub1.assigned_exam_id
                    );
                    if (matchedVariant) {
                      setExam(matchedVariant.exam);
                      setQuestions(matchedVariant.questions);
                      setActiveAssignedExamId(matchedVariant.exam.id);
                    }
                    const vs = buildVirtualOpenStudent(
                      openRetakeConfirm.studentName,
                      1,
                      sub1.id
                    );
                    setActiveAssignment(openRetakeConfirm.assignment);
                    setActiveStudent(vs);
                    setActiveOpenClassName(openRetakeConfirm.className);
                    setSubmittedAttemptsHistory([sub1]);
                    setMaxAttemptsReachedNotice(null);
                    setCompletedSubmission(sub1);
                    setOpenRetakeConfirm(null);
                    setPhase('submitted');
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Xem lại kết quả lần 1
                </button>
                <button
                  type="button"
                  disabled={startingExam}
                  onClick={() => setOpenRetakeConfirm(null)}
                  className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-800"
                >
                  Quay lại
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== PHASE 2B: COOLDOWN 10 PHÚT KHÓA PHÒNG THI ====================
  if (phase === 'cooldown_locked' && activeAssignment && activeStudent) {
    const serverNowMs = Date.now() + serverOffsetMs;
    const endMs = new Date(activeAssignment.end_time).getTime();
    const isWindowClosed = serverNowMs > endMs;
    const canRetakeNow = cooldownRemainingSec <= 0 && !isWindowClosed;

    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border-2 border-red-400 bg-white p-6 sm:p-8 shadow-lg space-y-6">
          <div className="flex items-start gap-4 border-b border-red-100 pb-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600">
              <ShieldAlert className="h-8 w-8" />
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                <Lock className="h-3 w-3" />
                TẠM KHÓA PHÒNG THI 10 PHÚT
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold text-red-700">
                BẠN ĐÃ VI PHẠM QUY CHẾ (Chuyển tab lần 2) VÀ BỊ THU BÀI!
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Thí sinh: <span className="font-semibold text-slate-900">{activeStudent.full_name}</span> • SBD:{' '}
                <span className="font-mono font-semibold text-blue-700">
                  {activeStudent.student_code}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900 leading-relaxed font-medium">
            BẠN ĐÃ VI PHẠM QUY CHẾ (Chuyển tab lần 2) VÀ BỊ THU BÀI! Hệ thống tạm khóa quyền làm bài của bạn trong{' '}
            <span className="font-extrabold">10 phút</span>. Sau khi hết thời gian chờ, bạn sẽ được làm lại từ đầu nhưng hệ thống vẫn lưu ghi nhận đã từng vi phạm quy chế.
          </div>

          {/* Đồng hồ đếm ngược 10:00 -> 00:00 đồng bộ theo giờ máy chủ */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Thời gian mở khóa còn lại (theo giờ máy chủ)
            </p>
            <div
              className={`font-mono text-4xl sm:text-5xl font-extrabold tracking-tight ${
                cooldownRemainingSec > 0 ? 'text-red-600' : 'text-emerald-600'
              }`}
            >
              {formatCountdown(cooldownRemainingSec)}
            </div>
            {disqualifiedSubmission?.disqualified_at && (
              <p className="text-xs text-slate-500">
                Mốc khóa bài:{' '}
                {new Date(disqualifiedSubmission.disqualified_at).toLocaleString('vi-VN')}
              </p>
            )}
          </div>

          {retakeError && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-800 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
              <span>{retakeError}</span>
            </div>
          )}

          {isWindowClosed && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
              Phòng thi đã hết thời gian mở đề lúc{' '}
              <span className="font-semibold">
                {new Date(activeAssignment.end_time).toLocaleString('vi-VN')}
              </span>
              . Vui lòng liên hệ giáo viên nếu cần gia hạn hoặc mở khóa.
            </div>
          )}

          <div className="space-y-3 pt-1">
            {cooldownRemainingSec > 0 ? (
              <button
                type="button"
                disabled
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-300 px-5 py-3.5 text-sm font-bold text-slate-600 cursor-not-allowed"
              >
                <Lock className="h-4 w-4" />
                <span>Làm lại bài thi (Chờ {formatCountdown(cooldownRemainingSec)})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRetake}
                disabled={!canRetakeNow || retakeLoading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors"
              >
                {retakeLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>Vào làm lại bài thi (Đã ghi nhận 1 lần vi phạm quy chế)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                clearActiveSession();
                setDisqualifiedSubmission(null);
                setPhase('lobby');
              }}
              className="w-full text-center text-xs text-slate-500 hover:text-slate-800 py-1.5"
            >
              Đổi thí sinh khác trên thiết bị này
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== PHASE 2C: KHÓA VĨNH VIỄN (VI PHẠM LẦN 2 KHI LÀM LẠI) ====================
  if (phase === 'permanently_locked' && activeStudent) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border-2 border-red-500 bg-white p-6 sm:p-8 shadow-lg space-y-5">
          <div className="flex items-start gap-4 border-b border-red-100 pb-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-red-600 text-white">
              <Lock className="h-8 w-8" />
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                KHÓA VĨNH VIỄN • 0 ĐIỂM
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold text-red-700">
                BÀI LÀM ĐÃ BỊ KHÓA VĨNH VIỄN (Vi phạm lần 2)
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Thí sinh: <span className="font-semibold text-slate-900">{activeStudent.full_name}</span> • SBD:{' '}
                <span className="font-mono font-semibold text-blue-700">
                  {activeStudent.student_code}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900 leading-relaxed space-y-2">
            <p className="font-bold">
              Bạn đã tiếp tục vi phạm quy chế trong lượt làm lại sau khi đã từng vi phạm 1 lần trước đó.
            </p>
            <p className="text-xs sm:text-sm text-red-800">
              Hệ thống đã khóa vĩnh viễn bài làm của bạn với mức điểm <strong>0 điểm</strong> và không cho phép tự làm lại nữa (trừ khi giáo viên bấm mở khóa thủ công trên trang Kết quả).
            </p>
          </div>

          {disqualifiedSubmission?.disqualified_at && (
            <p className="text-xs text-slate-500 text-center">
              Thời điểm khóa vĩnh viễn:{' '}
              {new Date(disqualifiedSubmission.disqualified_at).toLocaleString('vi-VN')}
            </p>
          )}

          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => {
                clearActiveSession();
                setDisqualifiedSubmission(null);
                setPhase('lobby');
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Đổi thí sinh khác trên thiết bị này
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== PHASE 3: SUBMITTED SUMMARY ====================
  if (phase === 'submitted' && completedSubmission) {
    const scoreData = completedSubmission.auto_score;
    const essayGrades = Object.values(scoreData?.essay_grading || {});
    const violationSummary = getSubmissionViolationSummary({
      ...completedSubmission,
      exam_assignments: activeAssignment || completedSubmission.exam_assignments,
    });
    const isOpenResult = Boolean(activeAssignment?.is_open_class || completedSubmission.custom_student_name);
    const effectiveSolutionVisibility: AssignmentSolutionVisibility =
      (activeAssignment?.solution_visibility ??
        completedSubmission.exam_assignments?.solution_visibility) === 'after_exam_end'
        ? 'after_exam_end'
        : 'on_submit';
    const solutionUnlockEndIso =
      activeAssignment?.end_time || completedSubmission.exam_assignments?.end_time || '';
    const solutionUnlockEndMs = solutionUnlockEndIso
      ? new Date(solutionUnlockEndIso).getTime()
      : NaN;
    // Dùng tick từ submittedNowMs để re-render mỗi giây, nhưng lấy giờ gốc theo serverOffsetMs tránh lệch frame đầu
    void submittedNowMs;
    const effectiveSummaryNowMs = Date.now() + serverOffsetMs;
    const canViewDetailedSolutions =
      effectiveSolutionVisibility === 'on_submit' ||
      Number.isNaN(solutionUnlockEndMs) ||
      effectiveSummaryNowMs >= solutionUnlockEndMs;
    const solutionUnlockRemainingSec = Number.isNaN(solutionUnlockEndMs)
      ? 0
      : Math.max(0, Math.ceil((solutionUnlockEndMs - effectiveSummaryNowMs) / 1000));

    const reviewVariant =
      (completedSubmission.assigned_exam_id &&
        poolExams.find((item) => item.exam.id === completedSubmission.assigned_exam_id)) ||
      (exam && questions.length > 0 ? { exam, questions } : poolExams[0] || null);
    const reviewQuestions = reviewVariant?.questions || questions;
    const reviewOrderedParts = {
      mc: reviewQuestions.filter((q) => q.part === 'multiple_choice'),
      tf: reviewQuestions.filter((q) => q.part === 'true_false'),
      sa: reviewQuestions.filter((q) => q.part === 'short_answer'),
      es: reviewQuestions.filter((q) => q.part === 'essay'),
    };

    const renderSolutionExplanationBox = (q: ExamQuestionRecord) => {
      const detailText = (q.answer?.solution || q.answer?.explanation || '').trim();
      if (!detailText) return null;
      return (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-sm text-slate-800 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
            Lời giải chi tiết
          </p>
          <MathRenderer content={detailText} className="leading-relaxed" />
        </div>
      );
    };

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        {maxAttemptsReachedNotice && (
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 sm:p-5 flex items-start gap-3 shadow-sm">
            <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-amber-950">
                {maxAttemptsReachedNotice}
              </p>
              <p className="text-xs text-amber-800">
                Dưới đây là kết quả các lượt bạn đã nộp. Bạn có thể chuyển qua lại giữa các lượt để xem chi tiết từng lần làm bài.
              </p>
            </div>
          </div>
        )}

        {submittedAttemptsHistory.length > 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {submittedAttemptsHistory.map((item, idx) => {
              const attNum = item.attempt_number || idx + 1;
              const isSelected = item.id === completedSubmission.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCompletedSubmission(item)}
                  className={`rounded-xl border p-3.5 text-left transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500'
                      : 'border-slate-200 bg-white hover:border-indigo-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        Lần {attNum}
                      </span>
                      {attNum >= 2 && (
                        <span className="rounded-full bg-purple-100 border border-purple-200 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                          Làm lần 2
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Nộp lúc:{' '}
                      {item.submitted_at
                        ? new Date(item.submitted_at).toLocaleString('vi-VN')
                        : '—'}
                    </p>
                  </div>
                  <span className="rounded-lg bg-blue-600 px-3 py-1 text-sm font-extrabold text-white">
                    {item.final_score} đ
                  </span>
                </button>
              );
            })}
          </div>
        )}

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
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900">
                    {violationSummary.violationStatus === 'violated'
                      ? 'Bài thi đã bị thu (VI PHẠM QUY CHẾ)'
                      : 'Đã nộp bài thành công!'}
                  </h1>
                  {violationSummary.isSecondOpenAttempt && (
                    <span className="inline-flex rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 text-xs font-bold text-purple-800">
                      Làm lần 2
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600">
                  Thí sinh:{' '}
                  <span className="font-semibold">
                    {completedSubmission.custom_student_name || activeStudent?.full_name}
                  </span>{' '}
                  {isOpenResult ? (
                    <>
                      • Lớp/Đơn vị:{' '}
                      <span className="font-semibold text-indigo-700">
                        {completedSubmission.custom_class_name ||
                          activeOpenClassName ||
                          'Thí sinh tự do'}
                      </span>
                    </>
                  ) : (
                    <>
                      (SBD:{' '}
                      <span className="font-mono font-semibold">
                        {activeStudent?.student_code}
                      </span>
                      )
                    </>
                  )}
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
                <span>{violationSummary.statusLabel}</span>
              </p>
              <p className="text-xs text-amber-800">
                Điểm bài làm gốc:{' '}
                <span className="font-bold">{violationSummary.rawScore} điểm</span> → Điểm sau khi trừ 20%:{' '}
                <span className="font-bold">{completedSubmission.final_score} điểm</span>.
              </p>
            </div>
          )}

          {violationSummary.violationStatus === 'valid' &&
            violationSummary.hasPreviousViolation && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 space-y-1">
                <p className="font-bold flex items-center gap-2 text-blue-800">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{violationSummary.statusLabel}</span>
                </p>
              </div>
            )}

          {submitError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {submitError}
            </div>
          )}

          {/* Trạng thái chấm tự luận nền */}
          {essayGradingStatus === 'grading' && (
            <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  AI đang chấm gợi ý bài tự luận viết tay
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

          {/* Đáp án & Lời giải chi tiết theo cấu hình giao đề của giáo viên */}
          {!canViewDetailedSolutions ? (
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-5 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-extrabold text-amber-950">
                      Lời giải chi tiết đang được khóa đến khi kết thúc kỳ thi
                    </h2>
                    <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                      Giáo viên đã bật chế độ{' '}
                      <strong>&ldquo;Chỉ xem được khi kết thúc kỳ thi&rdquo;</strong>. Bạn có thể xem lại đáp án và lời giải chi tiết từng câu ngay sau{' '}
                      <strong>
                        {solutionUnlockEndIso
                          ? new Date(solutionUnlockEndIso).toLocaleString('vi-VN')
                          : 'khi kỳ thi đóng'}
                      </strong>
                      .
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 font-mono">
                  <Clock className="h-3.5 w-3.5 text-amber-700" />
                  Mở sau: {formatWaitingCountdown(solutionUnlockRemainingSec)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/80">
                <span className="text-[11px] text-amber-800">
                  Trang sẽ tự động mở khóa lời giải khi hết giờ làm bài theo đồng hồ máy chủ (hoặc bạn có thể mở lại link đề thi sau khi kết thúc kỳ thi).
                </span>
                <button
                  type="button"
                  disabled={checkingSolutionUnlock}
                  onClick={async () => {
                    setCheckingSolutionUnlock(true);
                    const nowSrv = await syncServerClock();
                    setSubmittedNowMs(nowSrv);
                    setCheckingSolutionUnlock(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                >
                  {checkingSolutionUnlock ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Kiểm tra mở lời giải</span>
                </button>
              </div>
            </div>
          ) : (
            reviewQuestions.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDetailedSolutions((prev) => !prev)}
                  className="w-full flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-5 py-4 text-left border-b border-slate-200 hover:bg-slate-100/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                      <BookOpenCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Đáp án &amp; Lời giải chi tiết từng câu
                      </h2>
                      <p className="text-xs text-slate-600">
                        {reviewVariant?.exam?.title
                          ? `Đề: ${reviewVariant.exam.title} • `
                          : ''}
                        Tổng cộng {reviewQuestions.length} câu hỏi
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
                    {showDetailedSolutions ? (
                      <>
                        <ChevronUp className="h-4 w-4" />
                        Thu gọn
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-4 w-4" />
                        Xem chi tiết
                      </>
                    )}
                  </span>
                </button>

                {showDetailedSolutions && (
                  <div className="p-4 sm:p-5 space-y-6 bg-slate-50/40">
                    {/* Phần I: Trắc nghiệm nhiều lựa chọn */}
                    {reviewOrderedParts.mc.length > 0 && (
                      <section className="space-y-3">
                        <div className="rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-bold text-white">
                          PHẦN I. Trắc nghiệm nhiều phương án lựa chọn ({reviewOrderedParts.mc.length} câu)
                        </div>
                        {(() => {
                          const indexedMc = reviewOrderedParts.mc.map((q, idx) => ({ q, idx }));
                          const mcGroups = groupQuestionsBySharedPassage(indexedMc, (it) => it.q.content || {});
                          const mcBannerMap = new Map<
                            number,
                            { title?: string; text: string; firstNum: number; lastNum: number }
                          >();
                          mcGroups.forEach((g) => {
                            if (g.passageText && g.items.length > 0) {
                              mcBannerMap.set(g.items[0].idx, {
                                title: g.passageTitle,
                                text: g.passageText,
                                firstNum: g.items[0].idx + 1,
                                lastNum: g.items[g.items.length - 1].idx + 1,
                              });
                            }
                          });

                          return reviewOrderedParts.mc.map((q, idx) => {
                            const detail = scoreData?.mc_detail?.[q.id];
                            const correctLabel = String(
                              detail?.correct || q.answer?.correct || ''
                            )
                              .trim()
                              .toUpperCase();
                            const studentLabel = String(
                              completedSubmission.mc_answers?.[q.id] ?? detail?.selected ?? ''
                            )
                              .trim()
                              .toUpperCase();
                            const isCorrect = Boolean(studentLabel && studentLabel === correctLabel);
                            const maxPts = Number(detail?.max ?? q.points ?? 0);
                            const earnedPts =
                              typeof detail?.earned === 'number'
                                ? detail.earned
                                : isCorrect
                                ? maxPts
                                : 0;
                            const banner = mcBannerMap.get(idx);

                            return (
                              <React.Fragment key={q.id}>
                                {banner && (
                                  <div className="rounded-xl border-l-4 border-blue-600 border border-slate-200 bg-white p-4 space-y-1.5">
                                    <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
                                      {banner.title ||
                                        (banner.firstNum < banner.lastNum
                                          ? `Ngữ liệu đọc hiểu (dùng cho Câu ${banner.firstNum} – Câu ${banner.lastNum})`
                                          : `Ngữ liệu đọc hiểu (Câu ${banner.firstNum})`)}
                                    </p>
                                    <MathRenderer
                                      content={banner.text}
                                      className="text-sm leading-relaxed text-slate-900"
                                    />
                                  </div>
                                )}
                                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                        isCorrect
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : studentLabel
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      {isCorrect ? (
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                      ) : (
                                        <XCircle className="h-3.5 w-3.5" />
                                      )}
                                      {isCorrect
                                        ? `Đúng (${earnedPts}/${maxPts} đ)`
                                        : studentLabel
                                        ? `Sai (${earnedPts}/${maxPts} đ)`
                                        : `Chưa trả lời (0/${maxPts} đ)`}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-600">
                                      Đáp án đúng:{' '}
                                      <strong className="text-emerald-700">
                                        {correctLabel || '—'}
                                      </strong>
                                      {' • '}Bạn chọn:{' '}
                                      <strong
                                        className={
                                          isCorrect
                                            ? 'text-emerald-700'
                                            : studentLabel
                                            ? 'text-rose-700'
                                            : 'text-slate-500'
                                        }
                                      >
                                        {studentLabel || 'Chưa chọn'}
                                      </strong>
                                    </span>
                                  </div>

                                  {renderQuestionContent(
                                    `**Câu ${idx + 1}:** ${q.content?.prompt || ''}`,
                                    {
                                      className: 'text-sm sm:text-base text-slate-900',
                                      stripVariationTables: Boolean(
                                        q.content?.variation_table ||
                                          q.content?.figure_svg ||
                                          q.content?.figure_url
                                      ),
                                    }
                                  )}

                                  <QuestionFigure
                                    figureUrl={q.content?.figure_url}
                                    figureSvg={q.content?.figure_svg}
                                    variationTable={q.content?.variation_table}
                                    functionGraph={q.content?.function_graph}
                                    questionPrompt={q.content?.prompt}
                                    alt={`Hình minh họa lời giải Câu ${idx + 1} Phần I`}
                                  />

                                  {Array.isArray(q.content?.options) &&
                                    q.content.options.length > 0 && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {q.content.options.map((opt) => {
                                          const optLabel = String(opt.label || '')
                                            .trim()
                                            .toUpperCase();
                                          const isOptCorrect = optLabel === correctLabel;
                                          const isOptChosen = optLabel === studentLabel;
                                          return (
                                            <div
                                              key={optLabel}
                                              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs sm:text-sm ${
                                                isOptCorrect
                                                  ? 'border-emerald-400 bg-emerald-50 text-emerald-950 font-medium'
                                                  : isOptChosen
                                                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                                                  : 'border-slate-200 bg-slate-50/50 text-slate-700'
                                              }`}
                                            >
                                              <span
                                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                                  isOptCorrect
                                                    ? 'bg-emerald-600 text-white'
                                                    : isOptChosen
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-slate-200 text-slate-700'
                                                }`}
                                              >
                                                {optLabel}
                                              </span>
                                              <div className="flex-1 min-w-0">
                                                <MathRenderer content={opt.text} inline />
                                                {(isOptCorrect || isOptChosen) && (
                                                  <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                                                    {isOptCorrect && (
                                                      <span className="rounded bg-emerald-200/80 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                                                        Đáp án đúng
                                                      </span>
                                                    )}
                                                    {isOptChosen && (
                                                      <span
                                                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                                          isOptCorrect
                                                            ? 'bg-blue-100 text-blue-800'
                                                            : 'bg-rose-200/80 text-rose-900'
                                                        }`}
                                                      >
                                                        Bạn chọn
                                                      </span>
                                                    )}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                  {renderSolutionExplanationBox(q)}
                                </div>
                              </React.Fragment>
                            );
                          });
                        })()}
                      </section>
                    )}

                    {/* Phần II: Trắc nghiệm Đúng/Sai */}
                    {reviewOrderedParts.tf.length > 0 && (
                      <section className="space-y-3">
                        <div className="rounded-xl bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-bold text-white">
                          PHẦN II. Trắc nghiệm Đúng / Sai ({reviewOrderedParts.tf.length} câu)
                        </div>
                        {reviewOrderedParts.tf.map((q, idx) => {
                          const detail = scoreData?.tf_detail?.[q.id];
                          const maxPts = Number(detail?.max ?? q.points ?? 0);
                          const earnedPts = Number(detail?.earned ?? 0);
                          const labels: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];

                          return (
                            <div
                              key={q.id}
                              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                    earnedPts >= maxPts && maxPts > 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : earnedPts > 0
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  Điểm đạt: {earnedPts} / {maxPts} đ
                                </span>
                              </div>

                              {renderQuestionContent(
                                `**Câu ${idx + 1}:** ${q.content?.prompt || ''}`,
                                {
                                  className: 'text-sm sm:text-base text-slate-900',
                                  stripVariationTables: Boolean(
                                    q.content?.variation_table ||
                                      q.content?.figure_svg ||
                                      q.content?.figure_url
                                  ),
                                }
                              )}

                              <QuestionFigure
                                figureUrl={q.content?.figure_url}
                                figureSvg={q.content?.figure_svg}
                                variationTable={q.content?.variation_table}
                                functionGraph={q.content?.function_graph}
                                questionPrompt={q.content?.prompt}
                                alt={`Hình minh họa lời giải Câu ${idx + 1} Phần II`}
                              />

                              <div className="space-y-2">
                                {labels.map((label) => {
                                  const stmt = q.content?.statements?.find(
                                    (s) => s.label === label
                                  );
                                  if (!stmt) return null;
                                  const correctBool =
                                    typeof detail?.correct?.[label] === 'boolean'
                                      ? detail.correct[label]
                                      : Boolean(q.answer?.statements?.[label]);
                                  const studentRaw =
                                    completedSubmission.tf_answers?.[q.id]?.[label] ??
                                    detail?.selected?.[label] ??
                                    null;
                                  const studentBool =
                                    typeof studentRaw === 'boolean' ? studentRaw : null;
                                  const isMatch =
                                    studentBool !== null && studentBool === correctBool;

                                  return (
                                    <div
                                      key={label}
                                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs sm:text-sm ${
                                        isMatch
                                          ? 'border-emerald-200 bg-emerald-50/60'
                                          : 'border-rose-200 bg-rose-50/50'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 text-slate-800">
                                        <span className="font-bold text-indigo-700 shrink-0">
                                          {label})
                                        </span>
                                        <MathRenderer content={stmt.text} inline />
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-[11px] font-bold">
                                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">
                                          Đáp án: {correctBool ? 'Đúng' : 'Sai'}
                                        </span>
                                        <span
                                          className={`rounded px-2 py-0.5 ${
                                            isMatch
                                              ? 'bg-blue-100 text-blue-800'
                                              : studentBool === null
                                              ? 'bg-slate-200 text-slate-700'
                                              : 'bg-rose-100 text-rose-800'
                                          }`}
                                        >
                                          Bạn chọn:{' '}
                                          {studentBool === null
                                            ? 'Chưa chọn'
                                            : studentBool
                                            ? 'Đúng'
                                            : 'Sai'}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {renderSolutionExplanationBox(q)}
                            </div>
                          );
                        })}
                      </section>
                    )}

                    {/* Phần III: Trả lời ngắn */}
                    {reviewOrderedParts.sa.length > 0 && (
                      <section className="space-y-3">
                        <div className="rounded-xl bg-teal-600 px-4 py-2 text-xs sm:text-sm font-bold text-white">
                          PHẦN III. Trắc nghiệm trả lời ngắn ({reviewOrderedParts.sa.length} câu)
                        </div>
                        {reviewOrderedParts.sa.map((q, idx) => {
                          const detail = scoreData?.short_detail?.[q.id];
                          const maxPts = Number(detail?.max ?? q.points ?? 0);
                          const earnedPts = Number(detail?.earned ?? 0);
                          const isCorrect = Boolean(detail?.is_correct);
                          const studentAns = String(
                            completedSubmission.short_answers?.[q.id] ??
                              detail?.answer ??
                              ''
                          ).trim();
                          const correctAns = String(
                            detail?.correct || q.answer?.correct || ''
                          ).trim();

                          return (
                            <div
                              key={q.id}
                              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                    isCorrect
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : studentAns
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {isCorrect ? (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5" />
                                  )}
                                  {isCorrect
                                    ? `Đúng (${earnedPts}/${maxPts} đ)`
                                    : studentAns
                                    ? `Chưa đúng (${earnedPts}/${maxPts} đ)`
                                    : `Chưa trả lời (0/${maxPts} đ)`}
                                </span>
                              </div>

                              {renderQuestionContent(
                                `**Câu ${idx + 1}:** ${q.content?.prompt || ''}`,
                                {
                                  className: 'text-sm sm:text-base text-slate-900',
                                  stripVariationTables: Boolean(
                                    q.content?.variation_table ||
                                      q.content?.figure_svg ||
                                      q.content?.figure_url
                                  ),
                                }
                              )}

                              <QuestionFigure
                                figureUrl={q.content?.figure_url}
                                figureSvg={q.content?.figure_svg}
                                variationTable={q.content?.variation_table}
                                functionGraph={q.content?.function_graph}
                                questionPrompt={q.content?.prompt}
                                alt={`Hình minh họa lời giải Câu ${idx + 1} Phần III`}
                              />

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                                  <span className="text-slate-500">Bạn trả lời: </span>
                                  <strong
                                    className={
                                      isCorrect
                                        ? 'text-emerald-700'
                                        : studentAns
                                        ? 'text-rose-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {studentAns || 'Chưa trả lời'}
                                  </strong>
                                </div>
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                                  <span className="text-emerald-800">Đáp án chuẩn: </span>
                                  <strong className="text-emerald-950">
                                    {correctAns || '—'}
                                  </strong>
                                </div>
                              </div>

                              {renderSolutionExplanationBox(q)}
                            </div>
                          );
                        })}
                      </section>
                    )}

                    {/* Phần IV: Tự luận */}
                    {reviewOrderedParts.es.length > 0 && (
                      <section className="space-y-3">
                        <div className="rounded-xl bg-slate-800 px-4 py-2 text-xs sm:text-sm font-bold text-white">
                          PHẦN IV. Tự luận ({reviewOrderedParts.es.length} câu)
                        </div>
                        {reviewOrderedParts.es.map((q, idx) => {
                          const essayGrade = scoreData?.essay_grading?.[q.id];
                          const maxPts = Number(essayGrade?.max_score ?? q.points ?? 0);
                          const earnedPts =
                            typeof essayGrade?.teacher_adjusted_score === 'number'
                              ? essayGrade.teacher_adjusted_score
                              : typeof essayGrade?.score === 'number'
                              ? essayGrade.score
                              : 0;

                          return (
                            <div
                              key={q.id}
                              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                                  Điểm: {earnedPts} / {maxPts} đ
                                </span>
                              </div>

                              {renderQuestionContent(
                                `**Câu ${idx + 1}:** ${q.content?.prompt || ''}`,
                                {
                                  className: 'text-sm sm:text-base text-slate-900',
                                  stripVariationTables: Boolean(
                                    q.content?.variation_table ||
                                      q.content?.figure_svg ||
                                      q.content?.figure_url
                                  ),
                                }
                              )}

                              <QuestionFigure
                                figureUrl={q.content?.figure_url}
                                figureSvg={q.content?.figure_svg}
                                variationTable={q.content?.variation_table}
                                functionGraph={q.content?.function_graph}
                                questionPrompt={q.content?.prompt}
                                alt={`Hình minh họa lời giải Câu ${idx + 1} Phần IV`}
                              />

                              {Array.isArray(q.answer?.rubric) && q.answer.rubric.length > 0 && (
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                                  <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                                    Thang điểm tham khảo
                                  </p>
                                  <div className="space-y-1">
                                    {q.answer.rubric.map((step, rIdx) => (
                                      <div
                                        key={rIdx}
                                        className="flex items-start justify-between gap-3 text-xs text-slate-700"
                                      >
                                        <span>
                                          <strong>{step.step}:</strong>{' '}
                                          <MathRenderer content={step.description} inline />
                                        </span>
                                        <span className="shrink-0 font-bold text-indigo-700">
                                          {step.points} đ
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {renderSolutionExplanationBox(q)}
                            </div>
                          );
                        })}
                      </section>
                    )}
                  </div>
                )}
              </div>
            )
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
  const activeClassName = activeAssignment?.is_open_class
    ? activeOpenClassName || 'Thí sinh tự do'
    : (activeAssignment?.classes as ClassRecord | undefined)?.name || '';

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
            <p className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
              {activeClassName && (
                <>
                  <span className="font-semibold text-blue-700">
                    {activeAssignment?.is_open_class ? activeClassName : `Lớp ${activeClassName}`}
                  </span>{' '}
                  •{' '}
                </>
              )}
              <span>
                Thí sinh: <span className="font-semibold">{activeStudent?.full_name}</span>
              </span>
              {!activeAssignment?.is_open_class && (
                <>
                  {' '}
                  • SBD:{' '}
                  <span className="font-mono font-semibold text-blue-700">
                    {activeStudent?.student_code}
                  </span>
                </>
              )}
              {activeAssignment?.is_open_class && attemptNumber >= 2 && (
                <span className="inline-flex rounded-full bg-purple-100 border border-purple-300 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                  Làm lần {attemptNumber}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {activeAssignment?.anti_cheat_enabled !== false && hasPreviousViolation && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>Làm lại (Đã ghi nhận vi phạm lần 1)</span>
              </div>
            )}
            {activeAssignment?.anti_cheat_enabled !== false &&
              (tabSwitchCount >= 1 ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>Chuyển tab lần 1 (-20% điểm)</span>
                </div>
              ) : !hasPreviousViolation ? (
                <div className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
                  <ShieldAlert className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>Đang giám sát chuyển tab</span>
                </div>
              ) : null)}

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
      {activeAssignment?.anti_cheat_enabled !== false &&
        showStrike1Warning &&
        !examLockedByViolation && (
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
                    {hasPreviousViolation
                      ? 'tự động thu bài và KHÓA VĨNH VIỄN bài làm của bạn (trừ khi giáo viên mở khóa thủ công)'
                      : 'tự động thu bài ngay lập tức, tính vi phạm quy chế và tạm khóa phòng thi 10 phút'}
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
      {activeAssignment?.anti_cheat_enabled !== false &&
        examLockedByViolation &&
        !submitting && (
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
        {activeAssignment?.anti_cheat_enabled !== false && hasPreviousViolation && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs sm:text-sm text-amber-900">
            <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Lượt làm lại bài thi (Đã ghi nhận vi phạm quy chế lần 1):</span>{' '}
              Nếu bạn tiếp tục vi phạm quy chế thêm một lần nữa trong lượt này, bài thi sẽ bị{' '}
              <span className="font-bold text-red-700">khóa vĩnh viễn</span> và không thể tự làm lại.
            </div>
          </div>
        )}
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

            {(() => {
              const indexedMc = orderedParts.mc.map((q, idx) => ({ q, idx }));
              const mcGroups = groupQuestionsBySharedPassage(indexedMc, (it) => it.q.content || {});
              const mcBannerMap = new Map<
                number,
                { title?: string; text: string; firstNum: number; lastNum: number }
              >();
              mcGroups.forEach((g) => {
                if (g.passageText && g.items.length > 0) {
                  mcBannerMap.set(g.items[0].idx, {
                    title: g.passageTitle,
                    text: g.passageText,
                    firstNum: g.items[0].idx + 1,
                    lastNum: g.items[g.items.length - 1].idx + 1,
                  });
                }
              });

              return orderedParts.mc.map((q, idx) => {
                const displayOptions = getDisplayOptions(q);
                const selectedOriginal = mcAnswers[q.id];
                const banner = mcBannerMap.get(idx);

                return (
                  <React.Fragment key={q.id}>
                    {banner && (
                      <div className="rounded-xl border-l-4 border-blue-600 border border-slate-200 bg-slate-50/90 p-4 sm:p-5 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
                          {banner.title ||
                            (banner.firstNum < banner.lastNum
                              ? `Ngữ liệu đọc hiểu (dùng cho Câu ${banner.firstNum} – Câu ${banner.lastNum})`
                              : `Ngữ liệu đọc hiểu (Câu ${banner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={banner.text}
                          className="text-sm sm:text-base leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`q-${q.id}`}
                      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                        className: 'text-sm sm:text-base text-slate-900',
                        stripVariationTables: Boolean(
                          q.content?.variation_table || q.content?.figure_svg || q.content?.figure_url
                        ),
                      })}

                      <QuestionFigure
                        figureUrl={q.content?.figure_url}
                        figureSvg={q.content?.figure_svg}
                        variationTable={q.content?.variation_table}
                        functionGraph={q.content?.function_graph}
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
                  </React.Fragment>
                );
              });
            })()}
          </section>
        )}

        {/* PHẦN II: TRẮC NGHIỆM ĐÚNG / SAI */}
        {orderedParts.tf.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-indigo-600 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN II. Câu trắc nghiệm đúng sai ({orderedParts.tf.length} câu)
            </div>

            {(() => {
              const indexedTf = orderedParts.tf.map((q, idx) => ({ q, idx }));
              const tfGroups = groupQuestionsBySharedPassage(indexedTf, (it) => it.q.content || {});
              const tfBannerMap = new Map<
                number,
                { title?: string; text: string; firstNum: number; lastNum: number }
              >();
              tfGroups.forEach((g) => {
                if (g.passageText && g.items.length > 0) {
                  tfBannerMap.set(g.items[0].idx, {
                    title: g.passageTitle,
                    text: g.passageText,
                    firstNum: g.items[0].idx + 1,
                    lastNum: g.items[g.items.length - 1].idx + 1,
                  });
                }
              });

              return orderedParts.tf.map((q, idx) => {
                const currentMap = tfAnswers[q.id] || {};
                const statements = q.content?.statements || [];
                const banner = tfBannerMap.get(idx);

                return (
                  <React.Fragment key={q.id}>
                    {banner && (
                      <div className="rounded-xl border-l-4 border-amber-600 border border-slate-200 bg-amber-50/50 p-4 sm:p-5 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                          {banner.title ||
                            (banner.firstNum < banner.lastNum
                              ? `Tư liệu / Ngữ cảnh chung (dùng cho Câu ${banner.firstNum} – Câu ${banner.lastNum})`
                              : `Tư liệu / Ngữ cảnh chung (Câu ${banner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={banner.text}
                          className="text-sm sm:text-base leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`q-${q.id}`}
                      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                        className: 'text-sm sm:text-base text-slate-900',
                        stripVariationTables: Boolean(
                          q.content?.variation_table || q.content?.figure_svg || q.content?.figure_url
                        ),
                      })}

                      <QuestionFigure
                        figureUrl={q.content?.figure_url}
                        figureSvg={q.content?.figure_svg}
                        variationTable={q.content?.variation_table}
                        functionGraph={q.content?.function_graph}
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
                  </React.Fragment>
                );
              });
            })()}
          </section>
        )}

        {/* PHẦN III: TRẢ LỜI NGẮN */}
        {orderedParts.sa.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-teal-600 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN III. Câu trắc nghiệm trả lời ngắn ({orderedParts.sa.length} câu)
            </div>

            {(() => {
              const indexedSa = orderedParts.sa.map((q, idx) => ({ q, idx }));
              const saGroups = groupQuestionsBySharedPassage(indexedSa, (it) => it.q.content || {});
              const saBannerMap = new Map<
                number,
                { title?: string; text: string; firstNum: number; lastNum: number }
              >();
              saGroups.forEach((g) => {
                if (g.passageText && g.items.length > 0) {
                  saBannerMap.set(g.items[0].idx, {
                    title: g.passageTitle,
                    text: g.passageText,
                    firstNum: g.items[0].idx + 1,
                    lastNum: g.items[g.items.length - 1].idx + 1,
                  });
                }
              });

              return orderedParts.sa.map((q, idx) => {
                const banner = saBannerMap.get(idx);
                return (
                  <React.Fragment key={q.id}>
                    {banner && (
                      <div className="rounded-xl border-l-4 border-teal-600 border border-slate-200 bg-teal-50/50 p-4 sm:p-5 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-teal-800">
                          {banner.title ||
                            (banner.firstNum < banner.lastNum
                              ? `Ngữ liệu / Số liệu chung (dùng cho Câu ${banner.firstNum} – Câu ${banner.lastNum})`
                              : `Ngữ liệu / Số liệu chung (Câu ${banner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={banner.text}
                          className="text-sm sm:text-base leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`q-${q.id}`}
                      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                    >
                      {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                        className: 'text-sm sm:text-base text-slate-900',
                        stripVariationTables: Boolean(
                          q.content?.variation_table || q.content?.figure_svg || q.content?.figure_url
                        ),
                      })}

                      <QuestionFigure
                        figureUrl={q.content?.figure_url}
                        figureSvg={q.content?.figure_svg}
                        variationTable={q.content?.variation_table}
                        functionGraph={q.content?.function_graph}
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
                  </React.Fragment>
                );
              });
            })()}
          </section>
        )}

        {/* PHẦN IV: TỰ LUẬN (NỘP ẢNH VIẾT TAY) */}
        {orderedParts.es.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-white font-bold text-sm">
              PHẦN IV. Tự luận - Chụp &amp; Tải ảnh bài làm viết tay ({orderedParts.es.length} câu)
            </div>

            {(() => {
              const indexedEs = orderedParts.es.map((q, idx) => ({ q, idx }));
              const esGroups = groupQuestionsBySharedPassage(indexedEs, (it) => it.q.content || {});
              const esBannerMap = new Map<
                number,
                { title?: string; text: string; firstNum: number; lastNum: number }
              >();
              esGroups.forEach((g) => {
                if (g.passageText && g.items.length > 0) {
                  esBannerMap.set(g.items[0].idx, {
                    title: g.passageTitle,
                    text: g.passageText,
                    firstNum: g.items[0].idx + 1,
                    lastNum: g.items[g.items.length - 1].idx + 1,
                  });
                }
              });

              return orderedParts.es.map((q, idx) => {
                const queuedImages = essayImageQueue[q.id] || [];
                const canAddMore = queuedImages.length < MAX_ESSAY_IMAGES_PER_QUESTION;
                const banner = esBannerMap.get(idx);

                return (
                  <React.Fragment key={q.id}>
                    {banner && (
                      <div className="rounded-xl border-l-4 border-rose-600 border border-slate-200 bg-rose-50/50 p-4 sm:p-5 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-rose-800">
                          {banner.title ||
                            (banner.firstNum < banner.lastNum
                              ? `Ngữ liệu đọc hiểu (dùng cho Câu ${banner.firstNum} – Câu ${banner.lastNum})`
                              : `Ngữ liệu đọc hiểu (Câu ${banner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={banner.text}
                          className="text-sm sm:text-base leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`q-${q.id}`}
                      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        {renderQuestionContent(`**Câu ${idx + 1}:** ${q.content?.prompt || ''}`, {
                          className: 'text-sm sm:text-base text-slate-900',
                          stripVariationTables: Boolean(
                            q.content?.variation_table || q.content?.figure_svg || q.content?.figure_url
                          ),
                        })}
                        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          {q.points} đ
                        </span>
                      </div>

                      <QuestionFigure
                        figureUrl={q.content?.figure_url}
                        figureSvg={q.content?.figure_svg}
                        variationTable={q.content?.variation_table}
                        functionGraph={q.content?.function_graph}
                        questionPrompt={q.content?.prompt}
                        alt={`Hình minh họa Câu ${idx + 1} Phần IV`}
                      />

                      <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <label
                            onPointerDown={pauseAntiCheatForFilePicker}
                            onClick={pauseAntiCheatForFilePicker}
                            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-colors ${
                              canAddMore
                                ? 'bg-blue-600 cursor-pointer hover:bg-blue-700'
                                : 'bg-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <ImagePlus className="h-4 w-4" />
                            <span>
                              Tải ảnh bài làm viết tay ({queuedImages.length}/{MAX_ESSAY_IMAGES_PER_QUESTION})
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={!canAddMore}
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
                            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
                              canAddMore
                                ? 'border-blue-200 bg-white text-blue-700 cursor-pointer hover:bg-blue-50'
                                : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <Camera className="h-4 w-4" />
                            <span>Chụp ảnh bằng Camera</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              disabled={!canAddMore}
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
                          Hỗ trợ tải tối đa {MAX_ESSAY_IMAGES_PER_QUESTION} ảnh/câu (phù hợp bài làm nhiều trang như Ngữ văn, Tiếng Anh, Toán...). Ảnh được tự động nén gọn phía trình duyệt.
                        </p>

                        {queuedImages.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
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
                  </React.Fragment>
                );
              });
            })()}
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
