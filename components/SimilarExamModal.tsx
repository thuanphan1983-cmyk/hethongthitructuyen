'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  KeyRound,
  Layers,
  Loader2,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { listExamQuestions, saveExamWithQuestions, type DatabaseHandle } from '@/lib/db';
import {
  buildSimilarExamTitles,
  examQuestionsToParsedData,
  parseSimilarTitleTemplate,
  serializeQuestionForAi,
} from '@/lib/examMapper';
import { getSavedGeminiKey, saveGeminiKey } from '@/lib/geminiClientKey';
import {
  isDailyQuotaExhaustedError,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import {
  appendPartQuestionsImmutable,
  clearSessionCheckpoint,
  collectExamTopicSnippets,
  countParsedExamQuestions,
  loadSessionCheckpoint,
  saveSessionCheckpoint,
  shouldActivateCheckpoint,
  similarCheckpointStorageKey,
} from '@/lib/generationCheckpoint';
import { GenerationCheckpointPanel } from './GenerationCheckpointPanel';
import { useSupabase } from './SupabaseProvider';
import type { ExamRecord, ParsedExamData, QuestionPart, TeacherSession } from '@/lib/types';

export type SimilarVariationMode = 'numbers_and_expressions' | 'equivalent_matrix';

export interface GeneratedSimilarExamSummary {
  examId: string;
  title: string;
  questionCount: number;
  modelUsed: string;
}

interface SimilarSectionBatchJob {
  part: QuestionPart;
  partLabel: string;
  startQuestionNumber: number;
  totalInSection: number;
  batchOrdinalInPart: number;
  totalBatchesInPart: number;
  questions: Array<Record<string, unknown>>;
}

interface SimilarCheckpointState {
  sourceExamId: string;
  sourceTitle: string;
  variantCount: number;
  variationMode: SimilarVariationMode;
  targetTitles: string[];
  batchJobs: SimilarSectionBatchJob[];
  vIdx: number;
  nextBatchIdx: number;
  currentAccumulatedExam: ParsedExamData;
  savedVariants: GeneratedSimilarExamSummary[];
  crossVariantAvoidTopics: string[];
  lastModelUsed: string;
  totalCount: number;
  completedBatches: number;
  errorDetail?: string | null;
}

function getCheckpointCompletedQuestionCount(cp: SimilarCheckpointState): number {
  const savedQs = cp.savedVariants.reduce((sum, item) => sum + (item.questionCount || 0), 0);
  return savedQs + countParsedExamQuestions(cp.currentAccumulatedExam);
}

interface SimilarExamModalProps {
  isOpen: boolean;
  db: DatabaseHandle;
  sourceExam: ExamRecord | null;
  existingTitles: string[];
  teacherSession: TeacherSession | null;
  defaultVariantCount?: number;
  onClose: () => void;
  onPartialSaved?: () => void;
  onLoadVariant?: (examId: string) => Promise<void> | void;
  onCompleted: (createdExams: GeneratedSimilarExamSummary[]) => Promise<void> | void;
}

const PART_CONFIG: Array<{
  part: QuestionPart;
  label: string;
  maxBatchSize: number;
}> = [
  { part: 'multiple_choice', label: 'Phần Trắc nghiệm', maxBatchSize: 8 },
  { part: 'true_false', label: 'Phần Đúng/Sai', maxBatchSize: 2 },
  // Trả lời ngắn (TLN) & Tự luận (TL): sinh từng câu một để tránh nghẽn và cập nhật tiến độ mượt
  { part: 'short_answer', label: 'Phần Trả lời ngắn', maxBatchSize: 1 },
  { part: 'essay', label: 'Phần Tự luận', maxBatchSize: 1 },
];

export function SimilarExamModal({
  isOpen,
  db,
  sourceExam,
  existingTitles,
  teacherSession,
  defaultVariantCount = 2,
  onClose,
  onPartialSaved,
  onLoadVariant,
  onCompleted,
}: SimilarExamModalProps) {
  const { hasEffectiveGeminiKey, hasTeacherGeminiKey, openGeminiKeyModal } = useSupabase();
  const [loadingSource, setLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceParsed, setSourceParsed] = useState<ParsedExamData | null>(null);
  const [sourceFigureCount, setSourceFigureCount] = useState(0);

  const [variantCount, setVariantCount] = useState<number>(defaultVariantCount);
  const [variationMode, setVariationMode] = useState<SimilarVariationMode>(
    'numbers_and_expressions'
  );
  const [titlePrefix, setTitlePrefix] = useState('');
  const [startNumber, setStartNumber] = useState(1);
  const [padLength, setPadLength] = useState(2);

  const [clientGeminiKey, setClientGeminiKey] = useState('');
  const [needsGeminiKeyInput, setNeedsGeminiKeyInput] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [activeTargetTitles, setActiveTargetTitles] = useState<string[]>([]);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [savedVariants, setSavedVariants] = useState<GeneratedSimilarExamSummary[]>([]);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [similarCheckpoint, setSimilarCheckpoint] = useState<SimilarCheckpointState | null>(null);
  const [finalizingPartial, setFinalizingPartial] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const existingTitlesRef = useRef<string[]>(existingTitles);
  existingTitlesRef.current = existingTitles;

  useEffect(() => {
    if (!isOpen || !sourceExam) return;

    const template = parseSimilarTitleTemplate(sourceExam.title, existingTitlesRef.current);
    setTitlePrefix(template.prefix);
    setStartNumber(template.startNumber);
    setPadLength(template.padLength);
    setVariantCount(Math.max(1, Math.min(5, defaultVariantCount || 2)));
    setVariationMode('numbers_and_expressions');
    setGenerating(false);
    setActiveTargetTitles([]);
    setProgressPercent(0);
    setProgressText('');
    setSavedVariants([]);
    setGenerateError(null);
    setSimilarCheckpoint(null);
    setFinalizingPartial(false);
    setSourceError(null);
    setSourceParsed(null);
    setSourceFigureCount(0);

    const restoredCp = loadSessionCheckpoint<SimilarCheckpointState>(
      similarCheckpointStorageKey(sourceExam.id)
    );
    if (
      restoredCp &&
      restoredCp.sourceExamId === sourceExam.id &&
      getCheckpointCompletedQuestionCount(restoredCp) > 0 &&
      getCheckpointCompletedQuestionCount(restoredCp) < restoredCp.totalCount
    ) {
      setSimilarCheckpoint(restoredCp);
      setSavedVariants(restoredCp.savedVariants || []);
      setActiveTargetTitles(restoredCp.targetTitles || []);
      setVariantCount(restoredCp.variantCount || 2);
      setVariationMode(restoredCp.variationMode || 'numbers_and_expressions');
    }

    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    setClientGeminiKey(savedKey);
    setNeedsGeminiKeyInput(
      teacherSession?.role === 'teacher' &&
        !hasEffectiveGeminiKey &&
        !savedKey
    );

    let cancelled = false;
    setLoadingSource(true);
    listExamQuestions(db, sourceExam.id)
      .then((rows) => {
        if (cancelled) return;
        const parsed = examQuestionsToParsedData(sourceExam, rows);
        const totalQs =
          parsed.multiple_choice.length +
          parsed.true_false.length +
          parsed.short_answer.length +
          parsed.essay.length;

        if (totalQs === 0) {
          setSourceError('Đề gốc chưa có câu hỏi nào nên không thể tạo đề tương tự.');
          return;
        }

        const figs = rows.filter(
          (r) =>
            Boolean(
              r.content?.figure_url ||
                r.content?.figure_svg ||
                r.content?.variation_table ||
                r.content?.function_graph
            )
        ).length;
        setSourceFigureCount(figs);
        setSourceParsed(parsed);
      })
      .catch((err) => {
        if (cancelled) return;
        setSourceError(
          err instanceof Error
            ? err.message
            : 'Không tải được danh sách câu hỏi của đề gốc.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingSource(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, sourceExam, db, defaultVariantCount, teacherSession?.teacherId, teacherSession?.role]);

  const previewTitles = useMemo(() => {
    if ((generating || savedVariants.length > 0 || Boolean(similarCheckpoint)) && activeTargetTitles.length > 0) {
      return activeTargetTitles;
    }
    return buildSimilarExamTitles({
      prefix: titlePrefix,
      startNumber,
      padLength,
      count: variantCount,
      existingTitles,
    });
  }, [
    generating,
    savedVariants.length,
    similarCheckpoint,
    activeTargetTitles,
    titlePrefix,
    startNumber,
    padLength,
    variantCount,
    existingTitles,
  ]);

  if (!isOpen || !sourceExam) {
    return null;
  }

  const totalSourceQuestions = sourceParsed
    ? sourceParsed.multiple_choice.length +
      sourceParsed.true_false.length +
      sourceParsed.short_answer.length +
      sourceParsed.essay.length
    : sourceExam.question_count ?? 0;

  const handleCloseModal = () => {
    if (generating) {
      abortRef.current?.abort();
      setGenerating(false);
      setProgressText('Đã dừng quá trình tạo đề.');
    }
    onClose();
  };

  const runSimilarFromCheckpoint = async (
    initialCp: SimilarCheckpointState,
    trimmedKey: string
  ) => {
    if (!sourceExam) return;

    const controller = new AbortController();
    abortRef.current = controller;

    const totalBatchesAllVariants = initialCp.variantCount * (initialCp.batchJobs.length + 1);
    const createdList: GeneratedSimilarExamSummary[] = [...initialCp.savedVariants];
    const crossVariantAvoidTopics = [...initialCp.crossVariantAvoidTopics];
    let completedSteps =
      initialCp.vIdx * (initialCp.batchJobs.length + 1) + initialCp.nextBatchIdx;
    let completedBatchCount = initialCp.completedBatches;
    let activeVIdx = initialCp.vIdx;
    let activeBIdx = initialCp.nextBatchIdx;
    let currentExam: ParsedExamData = initialCp.currentAccumulatedExam;
    let lastModelUsed = initialCp.lastModelUsed || 'gemini-2.5-flash-lite';

    setActiveTargetTitles(initialCp.targetTitles);
    setGenerating(true);
    setSimilarCheckpoint(null);
    setGenerateError(null);
    setSavedVariants([...createdList]);
    setProgressPercent(
      Math.max(5, Math.min(95, Math.round((completedSteps / Math.max(1, totalBatchesAllVariants)) * 92) + 4))
    );
    setProgressText(
      `Chuẩn bị tạo ${initialCp.variantCount} đề tương tự (từ Đề ${initialCp.vIdx + 1})...`
    );

    const parseJsonResponse = async <T,>(response: Response): Promise<T> => {
      const rawText = await response.text();
      try {
        return rawText ? (JSON.parse(rawText) as T) : ({} as T);
      } catch {
        throw new Error(
          response.status === 504 || /timeout|an error occurred/i.test(rawText)
            ? 'Yêu cầu tới AI bị quá thời gian chờ. Vui lòng thử lại.'
            : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`
        );
      }
    };

    try {
      for (let vIdx = initialCp.vIdx; vIdx < initialCp.variantCount; vIdx += 1) {
        activeVIdx = vIdx;
        const targetTitle = initialCp.targetTitles[vIdx];
        const startBatch = vIdx === initialCp.vIdx ? initialCp.nextBatchIdx : 0;
        let accumulatedExam: ParsedExamData =
          vIdx === initialCp.vIdx && countParsedExamQuestions(currentExam) > 0
            ? currentExam
            : {
                title: targetTitle,
                description: sourceParsed?.description || '',
                ...(sourceExam.subject || sourceParsed?.subject
                  ? { subject: sourceExam.subject || sourceParsed?.subject }
                  : {}),
                multiple_choice: [],
                true_false: [],
                short_answer: [],
                essay: [],
              };
        currentExam = accumulatedExam;

        for (let bIdx = startBatch; bIdx < initialCp.batchJobs.length; bIdx += 1) {
          activeBIdx = bIdx;
          if (controller.signal.aborted) {
            throw new Error('Đã hủy tạo đề.');
          }

          const job = initialCp.batchJobs[bIdx];
          const batchSuffix =
            job.totalBatchesInPart > 1
              ? job.questions.length === 1
                ? ` (Câu ${job.batchOrdinalInPart}/${job.totalBatchesInPart})`
                : ` (${job.batchOrdinalInPart}/${job.totalBatchesInPart})`
              : '';
          setProgressText(
            `Đang tạo Đề ${vIdx + 1}/${initialCp.variantCount} - ${job.partLabel}${batchSuffix}...`
          );
          setProgressPercent(
            Math.max(
              6,
              Math.min(96, Math.round((completedSteps / Math.max(1, totalBatchesAllVariants)) * 92) + 4)
            )
          );

          const callApi = () =>
            fetch('/api/exams/generate-similar', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(trimmedKey ? { 'x-gemini-api-key': trimmedKey } : {}),
              },
              signal: controller.signal,
              body: JSON.stringify({
                part: job.part,
                ...(sourceExam.subject || sourceParsed?.subject
                  ? { subject: sourceExam.subject || sourceParsed?.subject }
                  : {}),
                variationMode: initialCp.variationMode,
                variantIndex: vIdx + 1,
                totalVariants: initialCp.variantCount,
                examTitle: targetTitle,
                sourceTitle: sourceExam.title,
                examDescription: sourceParsed?.description || '',
                startQuestionNumber: job.startQuestionNumber,
                totalInSection: job.totalInSection,
                sourceQuestions: job.questions,
                avoidTopics: crossVariantAvoidTopics.slice(-28),
                ...(trimmedKey ? { geminiApiKey: trimmedKey } : {}),
              }),
            });

          let response = await callApi();
          let payload = await parseJsonResponse<{
            questions?: ParsedExamData[QuestionPart];
            modelUsed?: string;
            error?: string;
            code?: string;
          }>(response);

          if (
            (response.status === 503 || response.status === 504 || response.status === 429) &&
            !controller.signal.aborted &&
            !isDailyQuotaExhaustedError({ message: payload.error, code: payload.code })
          ) {
            setProgressText(
              `Model chính đang bận, tự động chuyển Key / model dự phòng cho Đề ${vIdx + 1}/${initialCp.variantCount} - ${job.partLabel}...`
            );
            await new Promise((resolve) => setTimeout(resolve, 800));
            response = await callApi();
            payload = await parseJsonResponse(response);
          }

          if (!response.ok) {
            const errMsg = sanitizeFriendlyErrorMessage(
              { message: payload.error, status: response.status, code: payload.code },
              `Không thể tạo ${job.partLabel} cho Đề ${vIdx + 1} (HTTP ${response.status}).`
            );
            if (
              (response.status === 400 && /api key/i.test(errMsg)) ||
              isDailyQuotaExhaustedError({ message: payload.error, code: payload.code })
            ) {
              setNeedsGeminiKeyInput(true);
            }
            throw new Error(errMsg);
          }

          const rawQs = Array.isArray(payload.questions) ? payload.questions : [];
          accumulatedExam = appendPartQuestionsImmutable(accumulatedExam, job.part, rawQs);
          currentExam = accumulatedExam;

          collectExamTopicSnippets(accumulatedExam, 28).forEach((sn) => {
            if (!crossVariantAvoidTopics.includes(sn)) {
              crossVariantAvoidTopics.push(sn);
            }
          });

          if (payload.modelUsed) {
            lastModelUsed = payload.modelUsed;
          }

          completedSteps += 1;
          completedBatchCount += 1;

          saveSessionCheckpoint<SimilarCheckpointState>(
            similarCheckpointStorageKey(sourceExam.id),
            {
              ...initialCp,
              vIdx,
              nextBatchIdx: bIdx + 1,
              currentAccumulatedExam: currentExam,
              savedVariants: [...createdList],
              crossVariantAvoidTopics: crossVariantAvoidTopics.slice(-40),
              lastModelUsed,
              completedBatches: completedBatchCount,
              errorDetail: null,
            }
          );

          if (bIdx < initialCp.batchJobs.length - 1 && !controller.signal.aborted) {
            await new Promise((resolve) =>
              setTimeout(resolve, job.questions.length === 1 ? 450 : 200)
            );
          }
        }

        // Tự động lưu ngay đề vừa hoàn thành vào database (exams)
        activeBIdx = initialCp.batchJobs.length;
        setProgressText(
          `Đang lưu Đề ${vIdx + 1}/${initialCp.variantCount} ("${targetTitle}") vào Kho đề...`
        );
        const modeTag =
          initialCp.variationMode === 'numbers_and_expressions'
            ? 'AI tương tự · Đổi số liệu'
            : 'AI tương tự · Đề tương đương';

        const { examId, questionCount } = await saveExamWithQuestions(db, {
          editingExamId: null,
          examData: accumulatedExam,
          sourceFilename: modeTag,
        });

        const summary: GeneratedSimilarExamSummary = {
          examId,
          title: targetTitle,
          questionCount,
          modelUsed: lastModelUsed,
        };
        createdList.push(summary);
        setSavedVariants([...createdList]);
        onPartialSaved?.();

        completedSteps += 1;
        setProgressPercent(
          Math.min(99, Math.round((completedSteps / Math.max(1, totalBatchesAllVariants)) * 100))
        );

        currentExam = {
          title: initialCp.targetTitles[vIdx + 1] || targetTitle,
          description: sourceParsed?.description || '',
          ...(sourceExam.subject || sourceParsed?.subject
            ? { subject: sourceExam.subject || sourceParsed?.subject }
            : {}),
          multiple_choice: [],
          true_false: [],
          short_answer: [],
          essay: [],
        };

        saveSessionCheckpoint<SimilarCheckpointState>(
          similarCheckpointStorageKey(sourceExam.id),
          {
            ...initialCp,
            vIdx: vIdx + 1,
            nextBatchIdx: 0,
            currentAccumulatedExam: currentExam,
            savedVariants: [...createdList],
            crossVariantAvoidTopics: crossVariantAvoidTopics.slice(-40),
            lastModelUsed,
            completedBatches: completedBatchCount,
            errorDetail: null,
          }
        );
      }

      clearSessionCheckpoint(similarCheckpointStorageKey(sourceExam.id));
      setSimilarCheckpoint(null);
      setProgressPercent(100);
      setProgressText(
        `Đã tạo và lưu xong ${createdList.length}/${initialCp.variantCount} đề tương tự.`
      );
      setGenerating(false);
      await onCompleted(createdList);
    } catch (err) {
      if (controller.signal.aborted) return;
      setGenerating(false);
      const errMsg = sanitizeFriendlyErrorMessage(
        err,
        'Lỗi không xác định khi tạo đề tương tự bằng AI.'
      );
      const pausedCp: SimilarCheckpointState = {
        ...initialCp,
        vIdx: activeVIdx,
        nextBatchIdx: activeBIdx,
        currentAccumulatedExam: currentExam,
        savedVariants: [...createdList],
        crossVariantAvoidTopics: crossVariantAvoidTopics.slice(-40),
        lastModelUsed,
        completedBatches: completedBatchCount,
        errorDetail: errMsg,
      };
      const doneQs = getCheckpointCompletedQuestionCount(pausedCp);
      if (shouldActivateCheckpoint(doneQs, initialCp.totalCount, completedBatchCount)) {
        saveSessionCheckpoint(similarCheckpointStorageKey(sourceExam.id), pausedCp);
        setSimilarCheckpoint(pausedCp);
        setGenerateError(null);
      } else {
        setGenerateError(errMsg);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleStartGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceParsed || generating) return;

    const trimmedKey = clientGeminiKey.trim();
    if (trimmedKey) {
      saveGeminiKey(trimmedKey, teacherSession?.teacherId);
    }

    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !trimmedKey) {
      setNeedsGeminiKeyInput(true);
      openGeminiKeyModal(
        'Tài khoản giáo viên chưa có Google Gemini API Key. Hãy làm theo 4 bước (miễn phí) để sử dụng Tạo đề tương tự AI.'
      );
      return;
    }

    const batchJobs: SimilarSectionBatchJob[] = [];
    for (const cfg of PART_CONFIG) {
      const list = sourceParsed[cfg.part];
      if (!list || list.length === 0) continue;
      const totalBatchesInPart = Math.ceil(list.length / cfg.maxBatchSize);
      for (let offset = 0, bIdx = 0; offset < list.length; offset += cfg.maxBatchSize, bIdx += 1) {
        const slice = list
          .slice(offset, offset + cfg.maxBatchSize)
          .map((q, qIdx) =>
            serializeQuestionForAi(q, offset + qIdx + 1) as unknown as Record<string, unknown>
          );

        batchJobs.push({
          part: cfg.part,
          partLabel: cfg.label,
          startQuestionNumber: offset + 1,
          totalInSection: list.length,
          batchOrdinalInPart: bIdx + 1,
          totalBatchesInPart,
          questions: slice,
        });
      }
    }

    if (batchJobs.length === 0) {
      setGenerateError('Đề gốc không có câu hỏi hợp lệ.');
      return;
    }

    const targetTitles = buildSimilarExamTitles({
      prefix: titlePrefix,
      startNumber,
      padLength,
      count: variantCount,
      existingTitles,
    });

    clearSessionCheckpoint(similarCheckpointStorageKey(sourceExam.id));

    await runSimilarFromCheckpoint(
      {
        sourceExamId: sourceExam.id,
        sourceTitle: sourceExam.title,
        variantCount,
        variationMode,
        targetTitles,
        batchJobs,
        vIdx: 0,
        nextBatchIdx: 0,
        currentAccumulatedExam: {
          title: targetTitles[0],
          description: sourceParsed.description,
          multiple_choice: [],
          true_false: [],
          short_answer: [],
          essay: [],
        },
        savedVariants: [],
        crossVariantAvoidTopics: [],
        lastModelUsed: 'gemini-2.5-flash-lite',
        totalCount: Math.max(1, variantCount * totalSourceQuestions),
        completedBatches: 0,
      },
      trimmedKey
    );
  };

  const handleResumeSimilarCheckpoint = async () => {
    if (!similarCheckpoint) return;
    const trimmedKey = (clientGeminiKey || getSavedGeminiKey(teacherSession?.teacherId) || '').trim();
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !trimmedKey) {
      openGeminiKeyModal(
        'Vui lòng dán Google Gemini API Key cá nhân trước khi tiếp tục tạo nốt đề tương tự.'
      );
      return;
    }
    await runSimilarFromCheckpoint(similarCheckpoint, trimmedKey);
  };

  const handleStopAndUseSimilarCheckpoint = async () => {
    if (!similarCheckpoint || finalizingPartial) return;
    setFinalizingPartial(true);
    try {
      const createdList = [...similarCheckpoint.savedVariants];
      const partialQs = countParsedExamQuestions(similarCheckpoint.currentAccumulatedExam);
      if (partialQs > 0) {
        const modeTag =
          similarCheckpoint.variationMode === 'numbers_and_expressions'
            ? 'AI tương tự · Đổi số liệu (Tạm dừng)'
            : 'AI tương tự · Đề tương đương (Tạm dừng)';
        const { examId, questionCount } = await saveExamWithQuestions(db, {
          editingExamId: null,
          examData: similarCheckpoint.currentAccumulatedExam,
          sourceFilename: modeTag,
        });
        createdList.push({
          examId,
          title: similarCheckpoint.currentAccumulatedExam.title,
          questionCount,
          modelUsed: similarCheckpoint.lastModelUsed,
        });
        setSavedVariants(createdList);
        onPartialSaved?.();
      }
      clearSessionCheckpoint(similarCheckpointStorageKey(similarCheckpoint.sourceExamId));
      setSimilarCheckpoint(null);
      if (createdList.length > 0) {
        await onCompleted(createdList);
      }
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Không thể lưu phần đề đã tạo vào kho.'
      );
    } finally {
      setFinalizingPartial(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-xs">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <Wand2 className="h-3.5 w-3.5" />
              <span>AI Sinh Đề Tương Tự · Chống Timeout</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">Tạo đề tương tự từ đề gốc</h2>
            <p className="text-xs text-slate-600 line-clamp-1" title={sourceExam.title}>
              Đề gốc: <strong className="text-slate-800">{sourceExam.title}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title={generating ? 'Hủy và đóng' : 'Đóng'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleStartGenerate} className="p-6 space-y-5">
          {/* Thông tin cấu trúc đề gốc */}
          {loadingSource ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
              <span>Đang đọc cấu trúc các phần và câu hỏi của đề gốc...</span>
            </div>
          ) : sourceError ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{sourceError}</span>
            </div>
          ) : (
            sourceParsed && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                  <Layers className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="font-semibold text-slate-900">
                    Cấu trúc giữ nguyên ({totalSourceQuestions} câu · {sourceExam.total_points} đ):
                  </span>
                  {sourceParsed.multiple_choice.length > 0 && (
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium">
                      {sourceParsed.multiple_choice.length} Trắc nghiệm
                    </span>
                  )}
                  {sourceParsed.true_false.length > 0 && (
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium">
                      {sourceParsed.true_false.length} Đúng/Sai
                    </span>
                  )}
                  {sourceParsed.short_answer.length > 0 && (
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium">
                      {sourceParsed.short_answer.length} Trả lời ngắn
                    </span>
                  )}
                  {sourceParsed.essay.length > 0 && (
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium">
                      {sourceParsed.essay.length} Tự luận
                    </span>
                  )}
                </div>
                {sourceFigureCount > 0 && (
                  <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Đề gốc có <strong>{sourceFigureCount} câu</strong> chứa hình ảnh minh họa. Hệ thống sẽ tự động vẽ lại Đồ thị hàm số, Bảng biến thiên và Hình học minh họa (SVG) tương ứng với số liệu mới của từng đề.
                  </p>
                )}
              </div>
            )
          )}

          {/* 1. Chọn số lượng đề */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
              1. Số lượng đề muốn tạo
            </label>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((qty) => {
                const active = variantCount === qty;
                return (
                  <button
                    key={qty}
                    type="button"
                    disabled={generating}
                    onClick={() => setVariantCount(qty)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all disabled:opacity-60 ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                    }`}
                  >
                    {qty} đề
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Chọn mức độ biến đổi */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
              2. Mức độ biến đổi nội dung
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={generating}
                onClick={() => setVariationMode('numbers_and_expressions')}
                className={`text-left rounded-xl border p-3.5 transition-all disabled:opacity-60 ${
                  variationMode === 'numbers_and_expressions'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">
                  Thay đổi số liệu &amp; biểu thức
                </p>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Giữ nguyên dạng toán, cấu trúc và cách hỏi từng câu; thay mới hoàn toàn số liệu, hệ số, hàm số và đáp án.
                </p>
              </button>

              <button
                type="button"
                disabled={generating}
                onClick={() => setVariationMode('equivalent_matrix')}
                className={`text-left rounded-xl border p-3.5 transition-all disabled:opacity-60 ${
                  variationMode === 'equivalent_matrix'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">Đề tương đương (Cùng ma trận)</p>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Giữ cùng ma trận kiến thức &amp; mức độ NB/TH/VD, nhưng đổi cách hỏi, bối cảnh bài toán thực tế và toàn bộ số liệu.
                </p>
              </button>
            </div>
          </div>

          {/* 3. Quy tắc đặt tên tự động */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
              3. Quy tắc đặt tên nối tiếp tự động
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-9">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Tiền tố tên đề (có thể chỉnh sửa)
                </label>
                <input
                  type="text"
                  disabled={generating}
                  value={titlePrefix}
                  onChange={(e) => setTitlePrefix(e.target.value)}
                  placeholder="VD: Đề ôn tập giới hạn dãy số - đề số"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Số bắt đầu
                </label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  disabled={generating}
                  value={startNumber}
                  onChange={(e) => setStartNumber(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 space-y-1">
              <p className="text-[11px] font-semibold text-slate-500">
                Tên {previewTitles.length} đề mới sẽ được lưu vào Kho đề thi:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {previewTitles.map((title, idx) => (
                  <span
                    key={`${title}-${idx}`}
                    className="inline-flex items-center rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800"
                  >
                    {idx + 1}. {title}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Ô nhập Gemini Key cá nhân nếu tài khoản đồng nghiệp chưa cấu hình */}
          {(needsGeminiKeyInput || (teacherSession?.role === 'teacher' && !clientGeminiKey)) && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-950">
                <KeyRound className="h-4 w-4 text-indigo-600 shrink-0" />
                <span>
                  Gemini API Key cá nhân {teacherSession?.username ? `(@${teacherSession.username})` : ''}
                </span>
              </div>
              <input
                type="password"
                disabled={generating}
                value={clientGeminiKey}
                onChange={(e) => setClientGeminiKey(e.target.value)}
                placeholder="Dán khóa AIzaSy... hoặc AQ.... từ Google AI Studio"
                className="w-full rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          {/* Thanh tiến trình trực tiếp khi đang tạo */}
          {(generating || savedVariants.length > 0) && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-950">
                <span className="flex items-center gap-2">
                  {generating ? (
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{progressText}</span>
                </span>
                <span className="font-mono text-indigo-700">{progressPercent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-200/70">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {savedVariants.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {savedVariants.map((item, idx) => (
                    <div
                      key={item.examId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/90 border border-emerald-200 px-3 py-1.5 text-[11px] text-emerald-900"
                    >
                      <span className="flex items-center gap-1.5 font-semibold truncate min-w-0">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">
                          Đề {idx + 1}: {item.title}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-emerald-700 font-medium">
                          {item.questionCount} câu · Đã lưu
                        </span>
                        {onLoadVariant && !generating && (
                          <button
                            type="button"
                            onClick={() => void onLoadVariant(item.examId)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Mở sửa đề</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {!generating && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <Link
                        href={`/admin/exams/assign?examIds=${[
                          sourceExam.id,
                          ...savedVariants.map((s) => s.examId),
                        ].join(',')}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 shadow-xs"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          Giao đề gốc + {savedVariants.length} đề tương tự vào 1 link (phát ngẫu nhiên)
                        </span>
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {similarCheckpoint && !generating && (
            <div className="space-y-3">
              <GenerationCheckpointPanel
                completedCount={getCheckpointCompletedQuestionCount(similarCheckpoint)}
                totalCount={similarCheckpoint.totalCount}
                completedLabels={[
                  ...similarCheckpoint.savedVariants.map(
                    (v, idx) => `Đề ${idx + 1} (${v.questionCount} câu · Đã lưu)`
                  ),
                  ...(countParsedExamQuestions(similarCheckpoint.currentAccumulatedExam) > 0
                    ? [
                        `Đề ${similarCheckpoint.vIdx + 1} đang tạo (${countParsedExamQuestions(
                          similarCheckpoint.currentAccumulatedExam
                        )} câu)`,
                      ]
                    : []),
                ]}
                errorDetail={similarCheckpoint.errorDetail}
                actionVerb="tạo"
                disabled={finalizingPartial}
                onResume={handleResumeSimilarCheckpoint}
                onStopAndUseCompleted={handleStopAndUseSimilarCheckpoint}
              />

              {countParsedExamQuestions(similarCheckpoint.currentAccumulatedExam) > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <p className="text-[11px] font-bold text-slate-700">
                    Danh sách câu đã hoàn thành trong {similarCheckpoint.currentAccumulatedExam.title}:
                  </p>
                  {[
                    ...similarCheckpoint.currentAccumulatedExam.multiple_choice.map(
                      (q, i) => `TN Câu ${i + 1}: ${q.prompt}`
                    ),
                    ...similarCheckpoint.currentAccumulatedExam.true_false.map(
                      (q, i) => `Đ/S Câu ${i + 1}: ${q.prompt}`
                    ),
                    ...similarCheckpoint.currentAccumulatedExam.short_answer.map(
                      (q, i) => `TLN Câu ${i + 1}: ${q.prompt}`
                    ),
                    ...similarCheckpoint.currentAccumulatedExam.essay.map(
                      (q, i) => `Tự luận Câu ${i + 1}: ${q.prompt}`
                    ),
                  ].map((line, idx) => (
                    <p
                      key={idx}
                      className="text-[11px] text-slate-600 truncate border-b border-slate-200/70 pb-1 last:border-b-0"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {generateError && !similarCheckpoint && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{generateError}</span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleCloseModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {generating ? 'Hủy quá trình' : 'Đóng'}
            </button>
            <button
              type="submit"
              disabled={generating || finalizingPartial || loadingSource || !sourceParsed}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang sinh đề cuốn chiếu...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Tạo ngay {variantCount} đề tương tự</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
