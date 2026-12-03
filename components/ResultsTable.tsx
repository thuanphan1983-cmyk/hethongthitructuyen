'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
  Download,
  Search,
  Eye,
  X,
  Sparkles,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Save,
  Loader2,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Unlock,
  Pause,
  Play,
  Clock,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { MathRenderer } from './MathRenderer';
import { QuestionFigure } from './QuestionFigure';
import {
  OPEN_CLASS_FILTER_ID,
  computeEssayTotal,
  computeFinalScore,
  getSubmissionDisplayStudent,
  getSubmissionViolationSummary,
  gradeObjectiveQuestions,
  preserveSubmissionAntiCheat,
} from '@/lib/scoring';
import { getBrowserSavedSupabaseCredentials } from '@/lib/supabase';
import {
  listExamResultsData,
  unlockSubmissionForRetake,
  updateSubmissionScore,
} from '@/lib/db';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
  isDailyQuotaExhaustedError,
  isRateLimitOrOverloadMessage,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import { compressHandwritingToBase64 } from '@/lib/imageCompression';
import type {
  ClassRecord,
  EssayQuestionGrade,
  ExamQuestionRecord,
  ExamRecord,
  SubmissionRecord,
} from '@/lib/types';

interface ResultsTableProps {
  examId: string;
}

interface BatchGradingState {
  queue: SubmissionRecord[];
  nextIndex: number;
  savedCount: number;
  total: number;
  currentStudentName: string;
  phase: 'grading' | 'pacing' | 'cooldown' | 'paused';
  cooldownSeconds: number;
  lastError?: string;
}

const AUTO_PACING_MS = 3000;
const COOLDOWN_SECONDS = 45;

class EssayGradeHttpError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isCooldownEligibleError(err: unknown): boolean {
  if (isDailyQuotaExhaustedError(err)) {
    return false;
  }
  if (err instanceof EssayGradeHttpError) {
    if (err.status === 401 || err.status === 403 || err.code === 'MISSING_TEACHER_GEMINI_KEY') {
      return false;
    }
    if (err.status === 429 || err.status === 503 || err.status === 504 || err.status >= 500) {
      return true;
    }
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (/api key|không hợp lệ|chưa lưu google gemini/i.test(msg)) return false;
  return (
    isRateLimitOrOverloadMessage(msg) ||
    msg.includes('504') ||
    msg.includes('quá tải') ||
    msg.includes('hạn mức') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('abort')
  );
}

async function postGradeEssayOnce<T>(body: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) {
    headers['x-gemini-api-key'] = body.geminiApiKey.trim();
  }
  const response = await fetch('/api/submissions/grade-essay', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    const cleanErr = sanitizeFriendlyErrorMessage(
      {
        message: payload.error || `Lỗi chấm bài tự luận bằng AI (HTTP ${response.status}).`,
        status: response.status,
        code: payload.code,
      },
      `Lỗi chấm bài tự luận bằng AI (HTTP ${response.status}).`
    );
    throw new EssayGradeHttpError(cleanErr, response.status, payload.code);
  }

  return payload;
}

export function ResultsTable({ examId }: ResultsTableProps) {
  const {
    db,
    dbProvider,
    teacherSession,
    hasEffectiveGeminiKey,
    openGeminiKeyModal,
  } = useSupabase();
  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<ExamRecord | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);

  const searchParams = useSearchParams();
  const queryClassId = searchParams.get('classId') || '';
  const querySubmissionId = searchParams.get('submissionId') || '';
  const appliedQueryClassRef = useRef<string>('');
  const appliedQuerySubRef = useRef<string>('');

  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal chi tiết từng học sinh
  const [activeSubmission, setActiveSubmission] = useState<SubmissionRecord | null>(null);
  const [modalTab, setModalTab] = useState<'essay' | 'objective'>('essay');
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [imageZoom, setImageZoom] = useState(1);
  const [imageRotation, setImageRotation] = useState(0);

  // Sửa điểm tay
  const [manualScores, setManualScores] = useState<Record<string, string>>({});
  const [manualNotes, setManualNotes] = useState<Record<string, string>>({});
  const [savingManual, setSavingManual] = useState(false);
  const [regradingId, setRegradingId] = useState<string | null>(null);
  const [modalNotice, setModalNotice] = useState<string | null>(null);
  const [batchState, setBatchState] = useState<BatchGradingState | null>(null);
  const batchPausedRef = useRef(false);
  const pacingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pacingResolveRef = useRef<(() => void) | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const clearBatchTimers = useCallback(() => {
    if (pacingTimerRef.current) {
      clearTimeout(pacingTimerRef.current);
      pacingTimerRef.current = null;
    }
    if (pacingResolveRef.current) {
      pacingResolveRef.current();
      pacingResolveRef.current = null;
    }
    if (cooldownTimerRef.current) {
      clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      batchPausedRef.current = true;
      clearBatchTimers();
    };
  }, [clearBatchTimers]);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listExamResultsData(db, examId);
      setExam(data.exam);
      setQuestions(data.questions);
      setClasses(data.classes);
      setSubmissions(data.submissions);
    } catch (err) {
      console.error('Lỗi tải bảng điểm:', err);
    } finally {
      setLoading(false);
    }
  }, [db, examId]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const essayQuestions = useMemo(
    () => questions.filter((q) => q.part === 'essay'),
    [questions]
  );

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((sub) => {
      const clsId =
        sub.students?.class_id ||
        sub.exam_assignments?.class_id ||
        (sub.exam_assignments?.is_open_class || !sub.student_id
          ? OPEN_CLASS_FILTER_ID
          : '');
      if (selectedClassFilter !== 'ALL' && clsId !== selectedClassFilter) {
        return false;
      }
      if (!q) return true;
      const disp = getSubmissionDisplayStudent(sub);
      return (
        disp.fullName.toLowerCase().includes(q) ||
        disp.studentCode.toLowerCase().includes(q) ||
        disp.className.toLowerCase().includes(q)
      );
    });
  }, [submissions, selectedClassFilter, searchQuery]);

  const pendingSubmissions = useMemo(() => {
    if (essayQuestions.length === 0) return [];
    return filteredSubmissions.filter(
      (sub) => sub.status === 'submitted' || sub.status === 'grading_essay'
    );
  }, [essayQuestions.length, filteredSubmissions]);

  const stats = useMemo(() => {
    if (filteredSubmissions.length === 0) {
      return { count: 0, avg: 0, max: 0, min: 0 };
    }
    const scores = filteredSubmissions.map((s) => Number(s.final_score) || 0);
    const sum = scores.reduce((a, b) => a + b, 0);
    return {
      count: scores.length,
      avg: Math.round((sum / scores.length) * 100) / 100,
      max: Math.max(...scores),
      min: Math.min(...scores),
    };
  }, [filteredSubmissions]);

  const openDetailModal = useCallback(
    (sub: SubmissionRecord) => {
      setActiveSubmission(sub);
      setModalTab(essayQuestions.length > 0 ? 'essay' : 'objective');
      setActiveQuestionIdx(0);
      setActiveImageIdx(0);
      setImageZoom(1);
      setImageRotation(0);
      setModalNotice(null);

      const nextScores: Record<string, string> = {};
      const nextNotes: Record<string, string> = {};
      for (const eq of essayQuestions) {
        const g = sub.auto_score?.essay_grading?.[eq.id];
        const val =
          typeof g?.teacher_adjusted_score === 'number'
            ? g.teacher_adjusted_score
            : g?.score ?? 0;
        nextScores[eq.id] = String(val);
        nextNotes[eq.id] = g?.teacher_note || '';
      }
      setManualScores(nextScores);
      setManualNotes(nextNotes);
    },
    [essayQuestions]
  );

  useEffect(() => {
    if (
      queryClassId &&
      appliedQueryClassRef.current !== queryClassId &&
      classes.some((c) => c.id === queryClassId)
    ) {
      setSelectedClassFilter(queryClassId);
      appliedQueryClassRef.current = queryClassId;
    }
  }, [queryClassId, classes]);

  useEffect(() => {
    if (
      querySubmissionId &&
      appliedQuerySubRef.current !== querySubmissionId &&
      submissions.length > 0
    ) {
      const targetSub = submissions.find((s) => s.id === querySubmissionId);
      if (targetSub) {
        appliedQuerySubRef.current = querySubmissionId;
        openDetailModal(targetSub);
      }
    }
  }, [querySubmissionId, submissions, openDetailModal]);

  const handleSaveManualOverride = async () => {
    if (!activeSubmission) return;
    setSavingManual(true);
    setModalNotice(null);

    try {
      const updatedEssayGrading: Record<string, EssayQuestionGrade> = {
        ...(activeSubmission.auto_score?.essay_grading || {}),
      };

      for (const eq of essayQuestions) {
        const rubricSum = Array.isArray(eq.answer?.rubric)
          ? eq.answer.rubric.reduce((acc, r) => acc + (Number(r.points) || 0), 0)
          : 0;
        const maxScore = rubricSum > 0 ? rubricSum : Number(eq.points) || 1;
        const existing = updatedEssayGrading[eq.id] || {
          question_id: eq.id,
          question_number: eq.question_number,
          score: 0,
          max_score: maxScore,
          overall_comment: '',
          steps: [],
        };

        const rawManual = parseFloat(manualScores[eq.id] ?? String(existing.score));
        const clampedManual = Number.isFinite(rawManual)
          ? Math.max(0, Math.min(maxScore, Math.round(rawManual * 100) / 100))
          : existing.score;

        updatedEssayGrading[eq.id] = {
          ...existing,
          teacher_adjusted_score: clampedManual,
          teacher_note: (manualNotes[eq.id] || '').trim(),
        };
      }

      const rawNextAutoScore = {
        ...activeSubmission.auto_score,
        essay_score: computeEssayTotal(updatedEssayGrading),
        essay_grading: updatedEssayGrading,
      };
      const nextAutoScore = preserveSubmissionAntiCheat(
        rawNextAutoScore,
        activeSubmission
      );

      const nextFinal = computeFinalScore(nextAutoScore);

      const updatedSub = await updateSubmissionScore(db, activeSubmission.id, {
        auto_score: nextAutoScore,
        final_score: nextFinal,
        status: 'graded',
        tab_switch_count: nextAutoScore.tab_switch_count ?? 0,
        penalty_percent: nextAutoScore.penalty_percent ?? 0,
        violation_note: nextAutoScore.violation_note || null,
      });

      setActiveSubmission(updatedSub);
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updatedSub.id ? updatedSub : item))
      );
      setModalNotice('Đã lưu điểm điều chỉnh và cập nhật tổng điểm thành công.');
    } catch (err) {
      setModalNotice(
        err instanceof Error ? err.message : 'Không thể lưu điều chỉnh điểm.'
      );
    } finally {
      setSavingManual(false);
    }
  };

  const gradeLocalSubmissionBundled = async (
    targetSub: SubmissionRecord,
    geminiApiKey: string | null,
    questionId?: string
  ): Promise<{ updatedSub: SubmissionRecord; fallbackBadge?: string }> => {
    const targetQuestions = questionId
      ? essayQuestions.filter((q) => q.id === questionId)
      : essayQuestions;

    const updatedEssayGrading: Record<string, EssayQuestionGrade> = {
      ...(targetSub.auto_score?.essay_grading || {}),
    };

    // Tầng 1 & Tầng 2: Nén ảnh inline (1280px, JPEG 0.82) và gom toàn bộ câu tự luận của 1 học sinh vào 1 lượt gọi API
    const bundledItems = await Promise.all(
      targetQuestions.map(async (eq) => {
        const rubric = Array.isArray(eq.answer?.rubric) ? eq.answer.rubric : [];
        const rubricSum = rubric.reduce((acc, r) => acc + (Number(r.points) || 0), 0);
        const maxScore = rubricSum > 0 ? rubricSum : Number(eq.points) || 1;
        const rawImgs = targetSub.essay_images?.[eq.id] || [];

        const preparedImgs = await Promise.all(
          rawImgs.map(async (imgSrc) => {
            if (imgSrc.startsWith('data:image/')) {
              try {
                return await compressHandwritingToBase64(imgSrc, 1280, 0.82);
              } catch {
                return imgSrc;
              }
            }
            return imgSrc;
          })
        );

        return {
          questionId: eq.id,
          questionNumber: eq.question_number,
          questionPrompt: eq.content?.prompt || '',
          solution: eq.answer?.solution || '',
          rubric,
          maxScore,
          imageUrls: preparedImgs,
        };
      })
    );

    const data = await postGradeEssayOnce<{
      gradings?: Record<string, EssayQuestionGrade>;
      fallbackBadge?: string;
      error?: string;
    }>({
      items: bundledItems,
      ...(geminiApiKey ? { geminiApiKey } : {}),
    });

    if (!data.gradings) {
      throw new Error(data.error || 'Lỗi chấm bài tự luận AI.');
    }

    Object.entries(data.gradings).forEach(([eqId, grading]) => {
      if (grading) updatedEssayGrading[eqId] = grading;
    });

    const rawRecomputed = gradeObjectiveQuestions(
      questions,
      targetSub.mc_answers || {},
      targetSub.tf_answers || {},
      targetSub.short_answers || {},
      updatedEssayGrading
    );
    const recomputedAuto = preserveSubmissionAntiCheat(rawRecomputed, targetSub);
    const recomputedFinal = computeFinalScore(recomputedAuto);

    const updatedSub = await updateSubmissionScore(null, targetSub.id, {
      auto_score: recomputedAuto,
      final_score: recomputedFinal,
      status: 'graded',
      tab_switch_count: recomputedAuto.tab_switch_count ?? 0,
      penalty_percent: recomputedAuto.penalty_percent ?? 0,
      violation_note: recomputedAuto.violation_note || null,
    });

    return { updatedSub, fallbackBadge: data.fallbackBadge };
  };

  const handleRegradeWithAI = async (submissionId: string, questionId?: string) => {
    const geminiApiKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (
      teacherSession?.role === 'teacher' &&
      !hasEffectiveGeminiKey &&
      !geminiApiKey
    ) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (4 bước, miễn phí) trước khi sử dụng tính năng Chấm tự luận AI.'
      );
      return;
    }

    setRegradingId(questionId || submissionId);
    setModalNotice(
      'Đang chấm tự luận bằng Gemini 2.5 Pro + Python (tự động retry ngầm 5s & dự phòng Flash nếu quá tải)...'
    );
    try {
      if (db) {
        const browserCreds =
          dbProvider === 'supabase' ? getBrowserSavedSupabaseCredentials() : null;
        const payload = await postGradeEssayOnce<{
          submission?: SubmissionRecord;
          fallbackBadge?: string;
          error?: string;
        }>({
          submissionId,
          questionId,
          ...(geminiApiKey ? { geminiApiKey } : {}),
          ...(browserCreds
            ? { supabaseUrl: browserCreds.url, supabaseAnonKey: browserCreds.anonKey }
            : {}),
        });

        if (!payload.submission) {
          throw new Error(payload.error || 'Lỗi chấm lại bằng AI.');
        }

        const refreshed = payload.submission;
        setSubmissions((prev) =>
          prev.map((item) =>
            item.id === submissionId
              ? {
                  ...item,
                  auto_score: refreshed.auto_score,
                  final_score: refreshed.final_score,
                  status: refreshed.status,
                  tab_switch_count: refreshed.tab_switch_count ?? item.tab_switch_count,
                  penalty_percent: refreshed.penalty_percent ?? item.penalty_percent,
                  violation_note: refreshed.violation_note ?? item.violation_note,
                }
              : item
          )
        );

        if (activeSubmission && activeSubmission.id === submissionId) {
          const merged: SubmissionRecord = {
            ...activeSubmission,
            auto_score: refreshed.auto_score,
            final_score: refreshed.final_score,
            status: refreshed.status,
            tab_switch_count:
              refreshed.tab_switch_count ?? activeSubmission.tab_switch_count,
            penalty_percent:
              refreshed.penalty_percent ?? activeSubmission.penalty_percent,
            violation_note:
              refreshed.violation_note ?? activeSubmission.violation_note,
          };
          setActiveSubmission(merged);

          const nextScores: Record<string, string> = {};
          for (const eq of essayQuestions) {
            const g = merged.auto_score?.essay_grading?.[eq.id];
            nextScores[eq.id] = String(g?.teacher_adjusted_score ?? g?.score ?? 0);
          }
          setManualScores(nextScores);
          setModalNotice(
            `Gemini AI đã chấm xong${
              payload.fallbackBadge ? ` (${payload.fallbackBadge})` : ''
            } và lưu vào Database.`
          );
        }
        return;
      }

      // Chế độ lưu cục bộ
      const targetSub =
        activeSubmission?.id === submissionId
          ? activeSubmission
          : submissions.find((s) => s.id === submissionId);
      if (!targetSub) throw new Error('Không tìm thấy bài nộp.');

      const { updatedSub, fallbackBadge } = await gradeLocalSubmissionBundled(
        targetSub,
        geminiApiKey,
        questionId
      );

      setSubmissions((prev) =>
        prev.map((item) => (item.id === updatedSub.id ? updatedSub : item))
      );
      if (activeSubmission && activeSubmission.id === submissionId) {
        setActiveSubmission(updatedSub);
        const nextScores: Record<string, string> = {};
        for (const eq of essayQuestions) {
          const g = updatedSub.auto_score?.essay_grading?.[eq.id];
          nextScores[eq.id] = String(g?.teacher_adjusted_score ?? g?.score ?? 0);
        }
        setManualScores(nextScores);
        setModalNotice(
          `Gemini AI đã chấm xong${
            fallbackBadge ? ` (${fallbackBadge})` : ''
          } và lưu vào Database.`
        );
      }
    } catch (err) {
      const msg = sanitizeFriendlyErrorMessage(err, 'Lỗi khi gọi AI chấm lại.');
      if (
        isDailyQuotaExhaustedError(err) ||
        /chưa lưu google gemini api key|gemini api key cá nhân/i.test(msg)
      ) {
        openGeminiKeyModal(msg);
      }
      setModalNotice(msg);
    } finally {
      setRegradingId(null);
    }
  };

  const runBatchQueue = async (
    queue: SubmissionRecord[],
    startIndex: number,
    initialSavedCount: number
  ) => {
    const geminiApiKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (
      teacherSession?.role === 'teacher' &&
      !hasEffectiveGeminiKey &&
      !geminiApiKey
    ) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (4 bước, miễn phí) trước khi Chấm tự luận AI hàng loạt.'
      );
      setBatchState(null);
      return;
    }

    const browserCreds =
      dbProvider === 'supabase' ? getBrowserSavedSupabaseCredentials() : null;

    clearBatchTimers();
    batchPausedRef.current = false;
    setTableNotice(null);

    let savedCount = initialSavedCount;

    for (let i = startIndex; i < queue.length; i += 1) {
      const sub = queue[i];
      const studentName = getSubmissionDisplayStudent(sub).fullName;

      if (batchPausedRef.current) {
        setBatchState({
          queue,
          nextIndex: i,
          savedCount,
          total: queue.length,
          currentStudentName: studentName,
          phase: 'paused',
          cooldownSeconds: 0,
        });
        return;
      }

      setBatchState({
        queue,
        nextIndex: i,
        savedCount,
        total: queue.length,
        currentStudentName: studentName,
        phase: 'grading',
        cooldownSeconds: 0,
      });

      try {
        if (db) {
          const payload = await postGradeEssayOnce<{
            submission?: SubmissionRecord;
            fallbackBadge?: string;
            error?: string;
          }>({
            submissionId: sub.id,
            ...(geminiApiKey ? { geminiApiKey } : {}),
            ...(browserCreds
              ? { supabaseUrl: browserCreds.url, supabaseAnonKey: browserCreds.anonKey }
              : {}),
          });
          if (!payload.submission) {
            throw new Error(payload.error || 'Lỗi chấm tự luận AI.');
          }
          const refreshed = payload.submission;
          setSubmissions((prev) =>
            prev.map((item) =>
              item.id === sub.id
                ? {
                    ...item,
                    auto_score: refreshed.auto_score,
                    final_score: refreshed.final_score,
                    status: refreshed.status,
                    tab_switch_count: refreshed.tab_switch_count ?? item.tab_switch_count,
                    penalty_percent: refreshed.penalty_percent ?? item.penalty_percent,
                    violation_note: refreshed.violation_note ?? item.violation_note,
                  }
                : item
            )
          );
        } else {
          const { updatedSub } = await gradeLocalSubmissionBundled(sub, geminiApiKey);
          setSubmissions((prev) =>
            prev.map((item) => (item.id === updatedSub.id ? updatedSub : item))
          );
        }

        savedCount += 1;

        if (batchPausedRef.current) {
          const nextIdx = Math.min(queue.length, i + 1);
          const nextName =
            nextIdx < queue.length
              ? getSubmissionDisplayStudent(queue[nextIdx]).fullName
              : studentName;
          setBatchState({
            queue,
            nextIndex: nextIdx,
            savedCount,
            total: queue.length,
            currentStudentName: nextName,
            phase: 'paused',
            cooldownSeconds: 0,
          });
          return;
        }

        // Tầng 2: Auto-Pacing 3000ms (3 giây) giữa các bài học sinh liên tiếp
        if (i < queue.length - 1) {
          setBatchState({
            queue,
            nextIndex: i + 1,
            savedCount,
            total: queue.length,
            currentStudentName: getSubmissionDisplayStudent(queue[i + 1]).fullName,
            phase: 'pacing',
            cooldownSeconds: Math.ceil(AUTO_PACING_MS / 1000),
          });
          await new Promise<void>((resolve) => {
            pacingResolveRef.current = resolve;
            pacingTimerRef.current = setTimeout(() => {
              pacingTimerRef.current = null;
              pacingResolveRef.current = null;
              resolve();
            }, AUTO_PACING_MS);
          });
        }
      } catch (err) {
        const errMsg = sanitizeFriendlyErrorMessage(err, 'Lỗi kết nối.');
        if (isDailyQuotaExhaustedError(err)) {
          clearBatchTimers();
          setBatchState({
            queue,
            nextIndex: i,
            savedCount,
            total: queue.length,
            currentStudentName: studentName,
            phase: 'paused',
            cooldownSeconds: 0,
            lastError: GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
          });
          setTableNotice(GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE);
          openGeminiKeyModal(GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE);
          return;
        }
        if (/chưa lưu google gemini api key|gemini api key cá nhân/i.test(errMsg)) {
          openGeminiKeyModal(errMsg);
          setBatchState(null);
          return;
        }

        // Tầng 4: Điểm dừng an toàn & Tự động đếm ngược 45 giây nếu cả 2 model đều bị giới hạn / nghẽn mạng
        if (isCooldownEligibleError(err)) {
          let remain = COOLDOWN_SECONDS;
          setBatchState({
            queue,
            nextIndex: i,
            savedCount,
            total: queue.length,
            currentStudentName: studentName,
            phase: 'cooldown',
            cooldownSeconds: remain,
            lastError: errMsg,
          });

          cooldownTimerRef.current = setInterval(() => {
            remain -= 1;
            if (remain <= 0) {
              clearBatchTimers();
              void runBatchQueue(queue, i, savedCount);
              return;
            }
            setBatchState((prev) =>
              prev && prev.phase === 'cooldown'
                ? { ...prev, cooldownSeconds: remain }
                : prev
            );
          }, 1000);
          return;
        }

        // Lỗi dữ liệu riêng lẻ của 1 bài -> giữ tiến trình tiếp tục sau 1s
        setTableNotice(`Bài em ${studentName} gặp lỗi (${errMsg}); đang tiếp tục các bài còn lại.`);
      }
    }

    clearBatchTimers();
    if (db) {
      await loadResults();
    }
    setBatchState(null);
    setTableNotice(
      `Đã chấm tự luận AI và lưu vào Database hoàn tất cho ${savedCount}/${queue.length} bài.`
    );
  };

  const handleBatchGradePending = () => {
    if (pendingSubmissions.length === 0) return;
    if (batchState && (batchState.phase === 'grading' || batchState.phase === 'pacing')) {
      return;
    }
    const queue = [...pendingSubmissions];
    void runBatchQueue(queue, 0, 0);
  };

  const handleResumeBatchNow = () => {
    if (!batchState) return;
    const { queue, nextIndex, savedCount } = batchState;
    clearBatchTimers();
    void runBatchQueue(queue, nextIndex, savedCount);
  };

  const handlePauseBatch = () => {
    batchPausedRef.current = true;
    clearBatchTimers();
    setBatchState((prev) =>
      prev
        ? {
            ...prev,
            phase: 'paused',
            cooldownSeconds: 0,
          }
        : null
    );
  };

  const handleCancelBatch = () => {
    batchPausedRef.current = true;
    clearBatchTimers();
    if (batchState && batchState.savedCount > 0) {
      setTableNotice(
        `Đã lưu an toàn ${batchState.savedCount}/${batchState.total} bài đã chấm vào Database.`
      );
    }
    setBatchState(null);
  };

  const handleUnlockSubmission = async (sub: SubmissionRecord) => {
    const studentName = getSubmissionDisplayStudent(sub).fullName;
    if (
      !window.confirm(
        `Mở khóa bài thi cho "${studentName}" làm lại từ đầu?\nBài làm cũ (đang bị khóa) sẽ được reset, giữ nguyên ghi nhận lịch sử vi phạm.`
      )
    ) {
      return;
    }

    setUnlockingId(sub.id);
    setTableNotice(null);
    try {
      const updated = await unlockSubmissionForRetake(db, sub.id);
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      if (activeSubmission?.id === updated.id) {
        setActiveSubmission(updated);
      }
      setTableNotice(`Đã mở khóa thủ công cho thí sinh "${studentName}" làm lại bài thi.`);
    } catch (err) {
      setTableNotice(
        err instanceof Error ? err.message : 'Không thể mở khóa bài thi.'
      );
    } finally {
      setUnlockingId(null);
    }
  };

  const handleExportExcel = () => {
    if (!exam || filteredSubmissions.length === 0) return;

    const summaryRows = filteredSubmissions.map((sub, idx) => {
      const s = sub.auto_score;
      const disp = getSubmissionDisplayStudent(sub);
      const violation = getSubmissionViolationSummary(sub);
      const statusCell = violation.statusLabel;

      const essayComments = Object.values(s?.essay_grading || {})
        .map(
          (g) =>
            `Câu ${g.question_number} (${g.teacher_adjusted_score ?? g.score}/${
              g.max_score
            }đ): ${g.teacher_note || g.overall_comment}`
        )
        .join(' | ');

      return {
        STT: idx + 1,
        'Số báo danh': disp.studentCode,
        'Họ và tên': disp.fullName,
        Lớp: disp.className,
        'Lượt làm': `Lần ${violation.attemptNumber}`,
        'Thời gian nộp': sub.submitted_at
          ? new Date(sub.submitted_at).toLocaleString('vi-VN')
          : '',
        'Phần I (Trắc nghiệm)': s?.mc_score ?? 0,
        'Phần II (Đúng/Sai)': s?.tf_score ?? 0,
        'Phần III (Trả lời ngắn)': s?.short_score ?? 0,
        'Phần IV (Tự luận)': s?.essay_score ?? 0,
        'Điểm gốc': violation.rawScore,
        'Tổng điểm': sub.final_score ?? violation.finalScore,
        'Ghi chú / Trạng thái': statusCell,
        'Số lần vi phạm quy chế': violation.violationHistoryCount,
        'Nhận xét tự luận': essayComments,
      };
    });

    const essayDetailRows: Array<Record<string, unknown>> = [];
    filteredSubmissions.forEach((sub) => {
      const disp = getSubmissionDisplayStudent(sub);
      const violation = getSubmissionViolationSummary(sub);
      Object.values(sub.auto_score?.essay_grading || {}).forEach((g) => {
        essayDetailRows.push({
          'Số báo danh': disp.studentCode,
          'Họ và tên': disp.fullName,
          Lớp: disp.className,
          'Ghi chú / Trạng thái': violation.statusLabel,
          'Câu tự luận': `Câu ${g.question_number}`,
          'Điểm AI': g.score,
          'Điểm GV chốt': g.teacher_adjusted_score ?? g.score,
          'Điểm tối đa': g.max_score,
          'Nhận xét AI': g.overall_comment,
          'Ghi chú GV': g.teacher_note || '',
        });
      });
    });

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Bang_diem_tong_hop');

    if (essayDetailRows.length > 0) {
      const wsEssay = XLSX.utils.json_to_sheet(essayDetailRows);
      XLSX.utils.book_append_sheet(wb, wsEssay, 'Chi_tiet_tu_luan');
    }

    const safeFileName = exam.title
      .replace(/[^a-zA-Z0-9À-ỹ\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_');

    XLSX.writeFile(wb, `Bang_diem_${safeFileName || 'Bai_thi'}.xlsx`);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Đang tải bảng điểm &amp; bài nộp...
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        Không tìm thấy dữ liệu đề thi.
      </div>
    );
  }

  const currentEssayQuestion = essayQuestions[activeQuestionIdx] || null;
  const currentEssayImages =
    activeSubmission && currentEssayQuestion
      ? activeSubmission.essay_images?.[currentEssayQuestion.id] || []
      : [];
  const currentEssayGrade =
    activeSubmission && currentEssayQuestion
      ? activeSubmission.auto_score?.essay_grading?.[currentEssayQuestion.id]
      : undefined;

  return (
    <div className="space-y-6">
      {/* Header + Export */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{exam.title}</h1>
          <p className="text-sm text-slate-600">
            Thống kê kết quả, đối chiếu bài tự luận viết tay với nhận xét Gemini AI và xuất bảng điểm Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingSubmissions.length > 0 && (
            <button
              type="button"
              onClick={handleBatchGradePending}
              disabled={Boolean(batchState && batchState.phase !== 'paused')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm"
            >
              {batchState && batchState.phase !== 'paused' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {batchState.phase === 'cooldown'
                      ? `Tạm nghỉ ${batchState.cooldownSeconds}s...`
                      : `Đang chấm AI (${batchState.nextIndex + 1}/${batchState.total})...`}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Chấm AI các bài chờ ({pendingSubmissions.length})</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={loadResults}
            disabled={Boolean(batchState && batchState.phase !== 'paused')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredSubmissions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
          >
            <Download className="h-4 w-4" />
            <span>Xuất Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Thanh tiến trình trực tiếp & Tầng 4 đồng hồ đếm ngược 45s */}
      {batchState && (
        <div
          className={`rounded-2xl border p-4 shadow-sm space-y-3 ${
            batchState.phase === 'cooldown' || batchState.phase === 'paused'
              ? 'border-amber-300 bg-amber-50/90'
              : 'border-blue-200 bg-blue-50/80'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {batchState.phase === 'cooldown' ? (
                <Clock className="h-5 w-5 text-amber-600 shrink-0 animate-pulse" />
              ) : batchState.phase === 'paused' ? (
                <Pause className="h-5 w-5 text-amber-700 shrink-0" />
              ) : (
                <Loader2 className="h-5 w-5 text-blue-600 shrink-0 animate-spin" />
              )}
              <div className="text-xs sm:text-sm font-semibold text-slate-900">
                {batchState.phase === 'cooldown' ? (
                  <span className="text-amber-950">
                    Tạm nghỉ <span className="font-mono font-bold text-red-700">{batchState.cooldownSeconds}s</span> để Google nhả hạn mức, hệ thống sẽ tự động chấm tiếp từ bài {batchState.nextIndex + 1} ({batchState.currentStudentName})...{' '}
                    <span className="font-normal text-amber-800">
                      (Đã lưu {batchState.savedCount}/{batchState.total} bài)
                    </span>
                  </span>
                ) : batchState.phase === 'paused' ? (
                  <span className="text-amber-950">
                    Đã tạm dừng ở bài {batchState.nextIndex + 1}/{batchState.total} ({batchState.currentStudentName}). Đã lưu {batchState.savedCount} bài vào Database.
                  </span>
                ) : batchState.phase === 'pacing' ? (
                  <span>
                    Đang điều tiết nhịp 3s sang bài em {batchState.currentStudentName} ({batchState.nextIndex + 1}/{batchState.total})... Đã lưu {batchState.savedCount} bài.
                  </span>
                ) : (
                  <span>
                    Đang chấm bài em {batchState.currentStudentName} ({batchState.nextIndex + 1}/{batchState.total})... Đã lưu {batchState.savedCount} bài.
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {(batchState.phase === 'cooldown' || batchState.phase === 'paused') && (
                <button
                  type="button"
                  onClick={handleResumeBatchNow}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>
                    {batchState.phase === 'paused'
                      ? `Chấm tiếp từ bài ${batchState.nextIndex + 1}`
                      : 'Tiếp tục ngay'}
                  </span>
                </button>
              )}
              {batchState.phase !== 'paused' && (
                <button
                  type="button"
                  onClick={handlePauseBatch}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Tạm dừng</span>
                </button>
              )}
              {batchState.phase === 'paused' && (
                <button
                  type="button"
                  onClick={handleCancelBatch}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Kết thúc</span>
                </button>
              )}
            </div>
          </div>

            <div className="space-y-1">
              <div className="h-2 w-full rounded-full bg-white/80 border border-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    batchState.phase === 'cooldown' || batchState.phase === 'paused'
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                  }`}
                  style={{
                    width: `${
                      batchState.total > 0
                        ? Math.min(100, Math.round((batchState.savedCount / batchState.total) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
              {batchState.lastError && batchState.phase === 'paused' && (
                <p className="text-xs text-rose-700 font-medium pt-1">
                  {batchState.lastError}
                </p>
              )}
            </div>
        </div>
      )}

      {tableNotice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-800">
          {tableNotice}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Tổng bài đã nộp</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.count}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Điểm trung bình</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{stats.avg}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Điểm cao nhất</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{stats.max}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Điểm thấp nhất</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{stats.min}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <select
          value={selectedClassFilter}
          onChange={(e) => setSelectedClassFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
        >
          <option value="ALL">Tất cả các lớp</option>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.id}>
              {cls.id === OPEN_CLASS_FILTER_ID ? cls.name : `Lớp ${cls.name}`}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo Họ tên hoặc Số báo danh..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Submissions Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {filteredSubmissions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Chưa có học sinh nào nộp bài cho đề thi này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                    STT
                  </th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                    SBD
                  </th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                    Họ và tên
                  </th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                    Lớp
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    P.I (TN)
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    P.II (Đ/S)
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    P.III (TLN)
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    P.IV (TL)
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    Tổng điểm
                  </th>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                    Ghi chú / Trạng thái
                  </th>
                  <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600">
                    Trạng thái bài
                  </th>
                  <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600">
                    Chi tiết
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredSubmissions.map((sub, idx) => {
                  const s = sub.auto_score;
                  const disp = getSubmissionDisplayStudent(sub);
                  const violation = getSubmissionViolationSummary(sub);
                  const isLockedState =
                    sub.status === 'disqualified_cooldown' ||
                    sub.status === 'permanently_disqualified';
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-blue-700">
                        {disp.studentCode}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-900">
                        <span>{disp.fullName}</span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        {disp.className}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs">
                        {s?.mc_score ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs">
                        {s?.tf_score ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs">
                        {s?.short_score ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-indigo-700">
                        {s?.essay_score ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-bold text-slate-900">
                        <div>{sub.final_score}</div>
                        {violation.violationStatus !== 'valid' && (
                          <div className="text-[10px] font-normal text-slate-500">
                            Gốc: {violation.rawScore}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-left">
                        {violation.displayCategory === 'valid' ? (
                          violation.isSecondOpenAttempt ? (
                            <span className="inline-flex items-center rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 text-[11px] font-bold text-purple-800">
                              {violation.statusLabel}
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              {violation.statusLabel}
                            </span>
                          )
                        ) : violation.displayCategory === 'retake_valid' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                            <ShieldAlert className="h-3 w-3 shrink-0" />
                            <span>{violation.statusLabel}</span>
                          </span>
                        ) : violation.displayCategory === 'warning_20' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              <ShieldAlert className="h-3 w-3 shrink-0" />
                              <span>{violation.statusLabel}</span>
                            </span>
                            <p className="text-[11px] text-amber-800 font-mono">
                              Gốc: {violation.rawScore}đ → Còn: {violation.finalScore}đ
                            </p>
                          </div>
                        ) : violation.displayCategory === 'cooldown_locked' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                              <ShieldAlert className="h-3 w-3 shrink-0" />
                              <span>{violation.statusLabel}</span>
                            </span>
                            <p className="text-[11px] text-red-700 font-mono">
                              {violation.cooldownRemainingSeconds > 0
                                ? `Còn ${String(Math.floor(violation.cooldownRemainingSeconds / 60)).padStart(2, '0')}:${String(violation.cooldownRemainingSeconds % 60).padStart(2, '0')} • Gốc: ${violation.rawScore}đ`
                                : `Đã hết 10p chờ • Gốc: ${violation.rawScore}đ`}
                            </p>
                          </div>
                        ) : violation.displayCategory === 'permanently_locked' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <ShieldAlert className="h-3 w-3 shrink-0" />
                              <span>{violation.statusLabel}</span>
                            </span>
                            <p className="text-[11px] text-red-700 font-mono">
                              Điểm gốc: {violation.rawScore}đ → Khóa 0đ
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                              <ShieldAlert className="h-3 w-3 shrink-0" />
                              <span>{violation.statusLabel}</span>
                            </span>
                            <p className="text-[11px] text-red-700 font-mono">
                              Điểm bài gốc: {violation.rawScore}đ
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            sub.status === 'graded'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sub.status === 'in_progress'
                              ? 'bg-blue-50 text-blue-700'
                              : isLockedState
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {sub.status === 'graded'
                            ? 'Đã chấm'
                            : sub.status === 'in_progress'
                            ? 'Đang làm bài'
                            : sub.status === 'disqualified_cooldown'
                            ? 'Đang khóa 10p'
                            : sub.status === 'permanently_disqualified'
                            ? 'Khóa vĩnh viễn'
                            : 'Chờ chấm AI'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {isLockedState && (
                            <button
                              type="button"
                              onClick={() => handleUnlockSubmission(sub)}
                              disabled={unlockingId === sub.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                              title="Cho phép học sinh vào làm lại ngay"
                            >
                              {unlockingId === sub.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                              <span>Mở khóa</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetailModal(sub)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Xem bài &amp; Sửa điểm</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL ĐỐI CHIẾU ẢNH VIẾT TAY & CHỈNH SỬA ĐIỂM */}
      {activeSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-6">
          <div className="flex h-[92vh] w-full max-w-7xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                {(() => {
                  const modalDisp = getSubmissionDisplayStudent(activeSubmission);
                  return (
                    <h2 className="text-base font-bold text-slate-900">
                      {modalDisp.fullName} —{' '}
                      <span className="font-mono text-blue-700">
                        {modalDisp.studentCode}
                      </span>{' '}
                      ({modalDisp.isOpenStudent ? modalDisp.className : `Lớp ${modalDisp.className}`})
                    </h2>
                  );
                })()}
                <p className="text-xs text-slate-600">
                  Tổng điểm hiện tại:{' '}
                  <span className="font-bold text-blue-700 text-sm">
                    {activeSubmission.final_score} điểm
                  </span>{' '}
                  (TN: {activeSubmission.auto_score?.mc_score ?? 0} | Đ/S:{' '}
                  {activeSubmission.auto_score?.tf_score ?? 0} | TLN:{' '}
                  {activeSubmission.auto_score?.short_score ?? 0} | Tự luận:{' '}
                  {activeSubmission.auto_score?.essay_score ?? 0})
                </p>
                {(() => {
                  const modalViolation = getSubmissionViolationSummary(activeSubmission);
                  if (modalViolation.displayCategory === 'valid' && !modalViolation.isSecondOpenAttempt) {
                    return null;
                  }
                  return (
                    <p
                      className={`mt-1 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        modalViolation.violationStatus === 'violated'
                          ? 'bg-red-100 text-red-700'
                          : modalViolation.displayCategory === 'valid' && modalViolation.isSecondOpenAttempt
                          ? 'bg-purple-100 text-purple-800 border border-purple-200'
                          : modalViolation.displayCategory === 'retake_valid'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {modalViolation.statusLabel}
                        {modalViolation.violationStatus !== 'valid' &&
                          ` • Điểm gốc: ${modalViolation.rawScore}đ → Sau xử lý: ${activeSubmission.final_score}đ`}
                      </span>
                    </p>
                  );
                })()}
              </div>

              <div className="flex items-center gap-2">
                {(activeSubmission.status === 'disqualified_cooldown' ||
                  activeSubmission.status === 'permanently_disqualified') && (
                  <button
                    type="button"
                    onClick={() => handleUnlockSubmission(activeSubmission)}
                    disabled={unlockingId === activeSubmission.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                  >
                    {unlockingId === activeSubmission.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" />
                    )}
                    <span>Mở khóa làm lại</span>
                  </button>
                )}

                {essayQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleRegradeWithAI(activeSubmission.id)}
                    disabled={regradingId !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {regradingId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Chấm lại toàn bộ tự luận bằng AI</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveSubmission(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {modalNotice && (
              <div className="bg-blue-50 border-b border-blue-200 px-5 py-2 text-xs font-medium text-blue-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
                <span>{modalNotice}</span>
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setModalTab('essay')}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    modalTab === 'essay'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Phần IV: Tự luận &amp; Ảnh viết tay ({essayQuestions.length} câu)
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('objective')}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    modalTab === 'objective'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Phần I, II, III: Chi tiết Trắc nghiệm &amp; Trả lời ngắn
                </button>
              </div>

              {modalTab === 'objective' ? (
                <div className="space-y-4">
                  {/* Phần I */}
                  {questions.filter((q) => q.part === 'multiple_choice').length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Phần I: Trắc nghiệm nhiều lựa chọn ({activeSubmission.auto_score?.mc_score ?? 0}/
                        {activeSubmission.auto_score?.mc_max ?? 0} đ)
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                        {questions
                          .filter((q) => q.part === 'multiple_choice')
                          .map((q, idx) => {
                            const detail = activeSubmission.auto_score?.mc_detail?.[q.id];
                            const ok = detail ? detail.earned > 0 : false;
                            return (
                              <div
                                key={q.id}
                                className={`rounded-lg border px-3 py-2 text-xs ${
                                  ok
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                    : 'border-rose-200 bg-rose-50 text-rose-900'
                                }`}
                              >
                                <p className="font-bold">Câu {idx + 1}</p>
                                <p>
                                  Chọn: <strong>{detail?.selected || '—'}</strong> | Đáp án:{' '}
                                  <strong>{detail?.correct || q.answer?.correct}</strong>
                                </p>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Phần II */}
                  {questions.filter((q) => q.part === 'true_false').length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Phần II: Trắc nghiệm Đúng/Sai ({activeSubmission.auto_score?.tf_score ?? 0}/
                        {activeSubmission.auto_score?.tf_max ?? 0} đ)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {questions
                          .filter((q) => q.part === 'true_false')
                          .map((q, idx) => {
                            const detail = activeSubmission.auto_score?.tf_detail?.[q.id];
                            return (
                              <div
                                key={q.id}
                                className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5"
                              >
                                <div className="flex items-center justify-between font-bold">
                                  <span>Câu {idx + 1}</span>
                                  <span className="text-blue-700">
                                    Đúng {detail?.correct_count ?? 0}/4 ý ({detail?.earned ?? 0}/
                                    {detail?.max ?? q.points} đ)
                                  </span>
                                </div>
                                <div className="grid grid-cols-4 gap-1.5">
                                  {(['a', 'b', 'c', 'd'] as const).map((lbl) => {
                                    const picked = detail?.selected?.[lbl];
                                    const truth = detail?.correct?.[lbl];
                                    const match = typeof picked === 'boolean' && picked === truth;
                                    return (
                                      <div
                                        key={lbl}
                                        className={`rounded px-2 py-1 text-center border ${
                                          match
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                            : 'border-rose-200 bg-rose-50 text-rose-800'
                                        }`}
                                      >
                                        <span className="font-bold">{lbl}: </span>
                                        {picked === true ? 'Đ' : picked === false ? 'S' : '—'}/
                                        {truth ? 'Đ' : 'S'}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Phần III */}
                  {questions.filter((q) => q.part === 'short_answer').length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Phần III: Trả lời ngắn ({activeSubmission.auto_score?.short_score ?? 0}/
                        {activeSubmission.auto_score?.short_max ?? 0} đ)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {questions
                          .filter((q) => q.part === 'short_answer')
                          .map((q, idx) => {
                            const detail = activeSubmission.auto_score?.short_detail?.[q.id];
                            return (
                              <div
                                key={q.id}
                                className={`rounded-lg border px-3 py-2 text-xs ${
                                  detail?.is_correct
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                    : 'border-rose-200 bg-rose-50 text-rose-900'
                                }`}
                              >
                                <p className="font-bold">
                                  Câu {idx + 1} ({detail?.earned ?? 0}/{detail?.max ?? q.points} đ)
                                </p>
                                <p>
                                  HS nhập: <strong className="font-mono">{detail?.answer || '—'}</strong> | Đáp án:{' '}
                                  <strong className="font-mono">{detail?.correct || q.answer?.correct}</strong>
                                </p>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              ) : essayQuestions.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                  Đề thi này không có câu Tự luận. Hãy chọn tab &ldquo;Phần I, II, III&rdquo; để xem chi tiết các câu trắc nghiệm.
                </div>
              ) : (
                <>
                  {/* Selector tabs for Essay Questions */}
                  <div className="flex flex-wrap gap-2">
                    {essayQuestions.map((eq, idx) => {
                      const g = activeSubmission.auto_score?.essay_grading?.[eq.id];
                      const active = idx === activeQuestionIdx;
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => {
                            setActiveQuestionIdx(idx);
                            setActiveImageIdx(0);
                            setImageZoom(1);
                            setImageRotation(0);
                          }}
                          className={`rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Câu tự luận {idx + 1} (
                          {g ? `${g.teacher_adjusted_score ?? g.score}/${g.max_score}đ` : 'Chưa chấm'})
                        </button>
                      );
                    })}
                  </div>

                  {currentEssayQuestion && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Cột trái: Ảnh bài làm viết tay */}
                      <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-slate-900 p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between text-white">
                          <span className="text-xs font-semibold">
                            Ảnh bài làm viết tay ({currentEssayImages.length} ảnh)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setImageZoom((z) => Math.max(0.5, z - 0.25))}
                              className="rounded bg-white/10 p-1.5 hover:bg-white/20"
                              title="Thu nhỏ"
                            >
                              <ZoomOut className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setImageZoom((z) => Math.min(3, z + 0.25))}
                              className="rounded bg-white/10 p-1.5 hover:bg-white/20"
                              title="Phóng to"
                            >
                              <ZoomIn className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setImageRotation((r) => (r + 90) % 360)}
                              className="rounded bg-white/10 p-1.5 hover:bg-white/20"
                              title="Xoay 90 độ"
                            >
                              <RotateCw className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {currentEssayImages.length === 0 ? (
                          <div className="flex-1 min-h-[360px] flex items-center justify-center rounded-lg border border-dashed border-slate-700 text-slate-400 text-sm">
                            Học sinh không nộp ảnh cho câu tự luận này.
                          </div>
                        ) : (
                          <>
                            <div className="flex-1 min-h-[380px] max-h-[520px] overflow-auto rounded-lg bg-black/40 flex items-center justify-center p-2">
                              <img
                                src={currentEssayImages[activeImageIdx]}
                                alt={`Bài làm trang ${activeImageIdx + 1}`}
                                style={{
                                  transform: `scale(${imageZoom}) rotate(${imageRotation}deg)`,
                                  transformOrigin: 'center center',
                                }}
                                className="max-w-full max-h-[480px] object-contain transition-transform duration-150"
                              />
                            </div>

                            {currentEssayImages.length > 1 && (
                              <div className="flex gap-2 overflow-x-auto pb-1">
                                {currentEssayImages.map((url, idx) => (
                                  <button
                                    key={url}
                                    type="button"
                                    onClick={() => setActiveImageIdx(idx)}
                                    className={`shrink-0 rounded-lg border-2 overflow-hidden ${
                                      idx === activeImageIdx
                                        ? 'border-blue-500'
                                        : 'border-transparent opacity-60 hover:opacity-100'
                                    }`}
                                  >
                                    <img
                                      src={url}
                                      alt={`Trang ${idx + 1}`}
                                      className="h-14 w-14 object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Cột phải: Đề bài, Rubric, Nhận xét AI & Sửa điểm tay */}
                      <div className="lg:col-span-6 space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                          <p className="text-xs font-bold uppercase text-slate-500">
                            Đề bài Câu {activeQuestionIdx + 1}
                          </p>
                          <MathRenderer
                            content={currentEssayQuestion.content?.prompt || ''}
                            className="text-sm text-slate-900"
                          />
                          <QuestionFigure
                            figureUrl={currentEssayQuestion.content?.figure_url}
                            figureSvg={currentEssayQuestion.content?.figure_svg}
                            questionPrompt={currentEssayQuestion.content?.prompt}
                            alt={`Hình minh họa câu tự luận ${activeQuestionIdx + 1}`}
                          />
                        </div>

                        {currentEssayGrade ? (
                          <div className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3 shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
                                <Sparkles className="h-4 w-4 text-indigo-600" />
                                <span>Kết quả chấm chi tiết của Gemini AI</span>
                              </h3>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {currentEssayGrade.fallback_badge && (
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                                      currentEssayGrade.fallback_badge.includes('Flash')
                                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    }`}
                                  >
                                    {currentEssayGrade.fallback_badge}
                                  </span>
                                )}
                                <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
                                  AI chấm: {currentEssayGrade.score} / {currentEssayGrade.max_score} đ
                                </span>
                              </div>
                            </div>

                            {currentEssayGrade.overall_comment && (
                              <div className="rounded-lg bg-indigo-50/70 p-3 text-xs text-slate-800 border border-indigo-100">
                                <MathRenderer content={currentEssayGrade.overall_comment} />
                              </div>
                            )}

                            <div className="space-y-2">
                              {currentEssayGrade.steps.map((st, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">
                                      {st.step}: <MathRenderer content={st.description} inline />
                                    </span>
                                    <span
                                      className={`shrink-0 rounded px-2 py-0.5 font-bold ${
                                        st.status === 'correct'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : st.status === 'partial'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-rose-100 text-rose-800'
                                      }`}
                                    >
                                      {st.earned_points} / {st.max_points} đ
                                    </span>
                                  </div>
                                  <p className="text-slate-600">
                                    <MathRenderer content={st.feedback} inline />
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center justify-between">
                            <span>Câu này chưa được chấm bởi AI.</span>
                            <button
                              type="button"
                              onClick={() =>
                                handleRegradeWithAI(
                                  activeSubmission.id,
                                  currentEssayQuestion.id
                                )
                              }
                              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white"
                            >
                              Chấm ngay bằng AI
                            </button>
                          </div>
                        )}

                        {/* Giáo viên chỉnh sửa lại điểm */}
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                          <h4 className="text-sm font-bold text-emerald-950">
                            Giáo viên duyệt &amp; Chỉnh sửa điểm tay
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Điểm chốt (tối đa {currentEssayQuestion.points}đ)
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0"
                                max={currentEssayQuestion.points}
                                value={manualScores[currentEssayQuestion.id] ?? '0'}
                                onChange={(e) =>
                                  setManualScores((prev) => ({
                                    ...prev,
                                    [currentEssayQuestion.id]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Ghi chú thêm của giáo viên
                              </label>
                              <input
                                type="text"
                                value={manualNotes[currentEssayQuestion.id] || ''}
                                onChange={(e) =>
                                  setManualNotes((prev) => ({
                                    ...prev,
                                    [currentEssayQuestion.id]: e.target.value,
                                  }))
                                }
                                placeholder="VD: Trừ 0.25đ vì thiếu điều kiện xác định..."
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleSaveManualOverride}
                              disabled={savingManual}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              {savingManual ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Save className="h-4 w-4" />
                              )}
                              <span>Lưu điểm điều chỉnh</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
