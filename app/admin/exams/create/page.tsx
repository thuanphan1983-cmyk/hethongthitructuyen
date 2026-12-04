'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  FileUp,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FilePlus2,
  Trash2,
  Send,
  ExternalLink,
  BookOpen,
  Edit3,
  KeyRound,
  FolderKanban,
  Wand2,
  FileSpreadsheet,
  TableProperties,
  X,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { GenerationCheckpointPanel } from '@/components/GenerationCheckpointPanel';
import { HsgExamCreator } from '@/components/HsgExamCreator';
import { ExportWordButton } from '@/components/ExportWordButton';
import { useSupabase } from '@/components/SupabaseProvider';
import { examQuestionsToParsedData } from '@/lib/examMapper';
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
  MATRIX_CHECKPOINT_STORAGE_KEY,
  saveSessionCheckpoint,
  shouldActivateCheckpoint,
} from '@/lib/generationCheckpoint';
import {
  attachCroppedFiguresFromPages,
  renderImageFileToPage,
  renderPdfToPages,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import {
  deleteExam,
  listExamQuestions,
  listExams,
  saveExamWithQuestions,
} from '@/lib/db';
import { getSavedGeminiKey, saveGeminiKey } from '@/lib/geminiClientKey';
import { SAMPLE_MATH_12_EXAM } from '@/lib/sampleData';
import {
  EXAM_SUBJECTS_LIST,
  getSubjectMetadata,
  normalizeExamSubject,
  type ExamSubject,
} from '@/lib/subjects';
import {
  PREFILLED_MATRIX_7991_STORAGE_KEY,
  serializeMatrix7991ForExamCreation,
  type Matrix7991Document,
  type SerializedMatrix7991BridgePayload,
} from '@/lib/matrix7991';
import {
  PREFILLED_LESSON_PLAN_STORAGE_KEY,
  serializeLessonPlanForExamCreation,
  type LessonPlan5512Document,
  type SerializedLessonPlanExamBridgePayload,
} from '@/lib/lessonPlan5512';
import type { CognitiveLevel, ExamParseMode, ExamRecord, ParsedExamData, QuestionPart } from '@/lib/types';

type MatrixChunkItemSpec = {
  part: QuestionPart;
  count: number;
  startNumber: number;
  totalInSection: number;
  pointsPerQuestion: number;
  sectionInstruction: string;
  levelSlots?: CognitiveLevel[];
};

type MatrixChunkWave = {
  mode: 'section' | 'section_bundle';
  statusText: string;
  chipLabel: string;
  items: MatrixChunkItemSpec[];
};

interface MatrixCheckpointState {
  subject?: ExamSubject;
  examTitle: string;
  examDescription: string;
  matrixSummary: string;
  promptText: string;
  extractedMatrixText: string;
  waves: MatrixChunkWave[];
  nextWaveIndex: number;
  accumulatedExam: ParsedExamData;
  completedLabels: string[];
  generatedTopics: string[];
  totalCount: number;
  lastModelUsed: string;
  errorDetail?: string | null;
}

const MATRIX_PART_DISPLAY: Record<QuestionPart, string> = {
  multiple_choice: 'Trắc nghiệm nhiều lựa chọn',
  true_false: 'Trắc nghiệm Đúng/Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận & Rubric',
};

const EMPTY_EXAM: ParsedExamData = {
  title: 'Đề kiểm tra môn Toán',
  description: 'Cấu trúc 4 phần theo định hướng Bộ GD&ĐT',
  subject: 'Toán học',
  multiple_choice: [],
  true_false: [],
  short_answer: [],
  essay: [],
};

export default function CreateExamPage() {
  const {
    db,
    isConfigured,
    teacherSession,
    hasTeacherGeminiKey,
    hasEffectiveGeminiKey,
    openGeminiKeyModal,
  } = useSupabase();

  const [selectedSubject, setSelectedSubject] = useState<ExamSubject>('Toán học');
  const currentSubjectMeta = getSubjectMetadata(selectedSubject);

  const [examTrack, setExamTrack] = useState<'standard2018' | 'hsg'>('standard2018');
  const [createMode, setCreateMode] = useState<'upload' | 'matrix'>('upload');
  const [hsgSourceFilename, setHsgSourceFilename] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parseMode, setParseMode] = useState<ExamParseMode>('extract_with_answers');
  const [parseSummary, setParseSummary] = useState<{
    fileCount: number;
    totalCount: number;
    skippedDeepSolve: boolean;
    modelUsed: string;
    mode: ExamParseMode;
  } | null>(null);
  const [sourcePages, setSourcePages] = useState<RenderedExamPage[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

  // Matrix / Prompt AI Exam Generation state
  const [matrixTitle, setMatrixTitle] = useState('');
  const [matrixPrompt, setMatrixPrompt] = useState('');
  const [matrixFile, setMatrixFile] = useState<File | null>(null);
  const [prefilled7991Bridge, setPrefilled7991Bridge] =
    useState<SerializedMatrix7991BridgePayload | null>(null);
  const [lessonPlanBridge, setLessonPlanBridge] =
    useState<SerializedLessonPlanExamBridgePayload | null>(null);
  const [generatingMatrix, setGeneratingMatrix] = useState(false);
  const [matrixStatus, setMatrixStatus] = useState('');
  const [matrixProgress, setMatrixProgress] = useState<{
    currentStep: number;
    totalSteps: number;
    percent: number;
    completedLabels: string[];
  } | null>(null);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrixCheckpoint, setMatrixCheckpoint] = useState<MatrixCheckpointState | null>(null);
  const [generatedModelInfo, setGeneratedModelInfo] = useState<string | null>(null);

  const [serverGeminiReady, setServerGeminiReady] = useState<boolean | null>(null);
  const [clientGeminiKey, setClientGeminiKey] = useState('');
  const [geminiSavedToast, setGeminiSavedToast] = useState(false);

  const [examData, setExamData] = useState<ParsedExamData | null>(null);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedExamId, setSavedExamId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [existingExams, setExistingExams] = useState<ExamRecord[]>([]);

  const loadExistingExams = useCallback(async () => {
    try {
      const list = await listExams(db);
      setExistingExams(list);
    } catch (err) {
      console.error('Lỗi tải ngân hàng đề:', err);
    }
  }, [db]);

  useEffect(() => {
    loadExistingExams();
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { geminiConfigured?: boolean } | null) => {
        if (data) setServerGeminiReady(Boolean(data.geminiConfigured));
      })
      .catch(() => {});
  }, [loadExistingExams]);

  useEffect(() => {
    setClientGeminiKey(getSavedGeminiKey(teacherSession?.teacherId));
  }, [teacherSession?.teacherId]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get('mode');
      const from7991 = params.get('fromMatrix7991') === '1';
      const matrixIdParam = params.get('matrixId');
      const fromLesson = params.get('fromLessonPlan') === '1';
      const lessonIdParam = params.get('lessonPlanId');

      if (modeParam === 'matrix' || from7991 || matrixIdParam || fromLesson || lessonIdParam) {
        setCreateMode('matrix');
      }

      const applyLessonBridge = (bridge: SerializedLessonPlanExamBridgePayload) => {
        setLessonPlanBridge(bridge);
        setPrefilled7991Bridge(null);
        setSelectedSubject(normalizeExamSubject(bridge.mappedExamSubject));
        setMatrixTitle(bridge.examTitle || '');
        setMatrixPrompt(bridge.promptText || '');
        setMatrixFile(null);
        setMatrixError(null);
        setCreateMode('matrix');
      };

      if (fromLesson || lessonIdParam) {
        let hydrated = false;
        try {
          const raw = window.sessionStorage.getItem(PREFILLED_LESSON_PLAN_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SerializedLessonPlanExamBridgePayload;
            if (
              parsed &&
              parsed.promptText &&
              (!lessonIdParam || !parsed.lessonPlanId || parsed.lessonPlanId === lessonIdParam)
            ) {
              applyLessonBridge(parsed);
              hydrated = true;
            }
          }
        } catch {
          // ignore
        }

        if (!hydrated && lessonIdParam) {
          fetch(`/api/lesson-plans?id=${encodeURIComponent(lessonIdParam)}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((data: { lessonPlan?: LessonPlan5512Document } | null) => {
              if (data?.lessonPlan) {
                applyLessonBridge(serializeLessonPlanForExamCreation(data.lessonPlan));
              }
            })
            .catch(() => {});
        }
        return;
      }

      const applyBridgePayload = (bridge: SerializedMatrix7991BridgePayload) => {
        setPrefilled7991Bridge(bridge);
        setSelectedSubject(normalizeExamSubject(bridge.subject));
        setMatrixTitle(bridge.examTitle || '');
        setMatrixPrompt(bridge.promptText || '');
        setMatrixFile(null);
        setMatrixError(null);
        setCreateMode('matrix');
      };

      if (from7991 || matrixIdParam) {
        let hydrated = false;
        try {
          const raw = window.sessionStorage.getItem(PREFILLED_MATRIX_7991_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SerializedMatrix7991BridgePayload;
            if (
              parsed &&
              parsed.exactPlan &&
              Array.isArray(parsed.exactPlan.sections) &&
              (!matrixIdParam || !parsed.matrixId || parsed.matrixId === matrixIdParam)
            ) {
              applyBridgePayload(parsed);
              hydrated = true;
            }
          }
        } catch {
          // ignore malformed session payload
        }

        if (!hydrated && matrixIdParam) {
          fetch(`/api/matrix-7991?id=${encodeURIComponent(matrixIdParam)}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((data: { matrix?: Matrix7991Document } | null) => {
              if (data?.matrix) {
                applyBridgePayload(serializeMatrix7991ForExamCreation(data.matrix));
              }
            })
            .catch(() => {});
        }
        return;
      }
    }

    const saved = loadSessionCheckpoint<MatrixCheckpointState>(MATRIX_CHECKPOINT_STORAGE_KEY);
    if (
      saved &&
      saved.accumulatedExam &&
      Array.isArray(saved.waves) &&
      saved.nextWaveIndex < saved.waves.length &&
      countParsedExamQuestions(saved.accumulatedExam) > 0
    ) {
      setMatrixCheckpoint(saved);
      setExamData(saved.accumulatedExam);
      if (saved.subject) setSelectedSubject(normalizeExamSubject(saved.subject));
      if (saved.promptText) setMatrixPrompt(saved.promptText);
      if (saved.examTitle) setMatrixTitle(saved.examTitle);
      setCreateMode('matrix');
    }
  }, []);

  const handleSelectSubject = (nextSubject: ExamSubject) => {
    const prevMeta = getSubjectMetadata(selectedSubject);
    const nextMeta = getSubjectMetadata(nextSubject);
    setSelectedSubject(nextSubject);
    if (prefilled7991Bridge && nextSubject !== prefilled7991Bridge.subject) {
      setPrefilled7991Bridge(null);
    }

    const prevPresetPrompts = new Set(prevMeta.matrixPresets.map((p) => p.prompt));
    if (!matrixPrompt.trim() || prevPresetPrompts.has(matrixPrompt)) {
      const firstPreset = nextMeta.matrixPresets[0];
      if (firstPreset) {
        setMatrixPrompt(firstPreset.prompt);
      }
    }
    const prevPresetTitles = new Set([
      prevMeta.defaultTitle,
      ...prevMeta.matrixPresets.map((p) => p.titleSuggestion),
    ]);
    if (matrixTitle.trim() && prevPresetTitles.has(matrixTitle.trim())) {
      setMatrixTitle(nextMeta.matrixPresets[0]?.titleSuggestion || nextMeta.defaultTitle);
    }
    setMatrixError(null);
  };

  const handleSaveClientGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(clientGeminiKey, teacherSession?.teacherId);
    setGeminiSavedToast(true);
    setTimeout(() => setGeminiSavedToast(false), 2500);
  };

  const handleParseFile = async (rawFile: File) => {
    const inlineOrLocalKey =
      getSavedGeminiKey(teacherSession?.teacherId) || clientGeminiKey.trim();
    if (
      teacherSession?.role === 'teacher' &&
      !hasEffectiveGeminiKey &&
      !inlineOrLocalKey
    ) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (4 bước, miễn phí) trước khi sử dụng tính năng Bóc tách đề AI.'
      );
      return;
    }

    setSelectedFile(rawFile);
    setParsing(true);
    setParsingStatus('Đang chuẩn bị tài liệu đề thi...');
    setParseError(null);
    setParseSummary(null);
    setSavedExamId(null);
    setSaveMessage(null);
    setEditingExamId(null);

    try {
      const ext = (rawFile.name.split('.').pop() || '').toLowerCase();
      const isPdf = ext === 'pdf' || rawFile.type === 'application/pdf';
      const isImage =
        rawFile.type.startsWith('image/') ||
        ['jpg', 'jpeg', 'png', 'webp'].includes(ext);

      let renderedPages: RenderedExamPage[] = [];
      if (isPdf) {
        renderedPages = await renderPdfToPages(rawFile, (msg) => setParsingStatus(msg));
      } else if (isImage) {
        setParsingStatus('Đang nạp ảnh đề thi vào Canvas độ phân giải gốc...');
        renderedPages = await renderImageFileToPage(rawFile);
      } else if (rawFile.size > 4.4 * 1024 * 1024) {
        throw new Error(
          'Dung lượng tệp Word vượt quá 4.4 MB (giới hạn serverless Vercel). Vui lòng nén nhẹ ảnh trong file Word hoặc xuất sang PDF.'
        );
      }

      setParsingStatus(
        parseMode === 'extract_with_answers'
          ? renderedPages.length > 0
            ? `Gemini 3.5 Flash-Lite đang bóc tách nguyên văn ${renderedPages.length} trang & khớp đáp án có sẵn từ file (3–5 giây)...`
            : 'Gemini 3.5 Flash-Lite đang bóc tách nguyên văn Word, giữ ảnh gốc & ghép đáp án từ file (3–5 giây)...'
          : renderedPages.length > 0
            ? `Gemini AI đang đọc ${renderedPages.length} trang đề, giải toán & xác định tọa độ hình minh họa...`
            : 'Gemini AI đang bóc tách nội dung Word, giữ ảnh gốc & tự giải toàn bộ đáp án...'
      );

      const sendParseRequest = async () => {
        const formData = new FormData();
        formData.append('fileName', rawFile.name);
        formData.append('parseMode', parseMode);
        formData.append('subject', selectedSubject);
        if (renderedPages.length > 0) {
          renderedPages.forEach((p) => {
            formData.append('pages', p.uploadFile);
          });
        } else {
          formData.append('file', rawFile);
        }

        const savedKey =
          getSavedGeminiKey(teacherSession?.teacherId) || clientGeminiKey.trim();
        if (savedKey) {
          formData.append('geminiApiKey', savedKey);
        }

        const response = await fetch('/api/parse-exam', {
          method: 'POST',
          headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
          body: formData,
        });

        const rawResponseText = await response.text();
        let payload: {
          exam?: ParsedExamData;
          error?: string;
          modelUsed?: string;
          skippedDeepSolve?: boolean;
        } = {};
        try {
          payload = rawResponseText
            ? (JSON.parse(rawResponseText) as {
                exam?: ParsedExamData;
                error?: string;
                modelUsed?: string;
                skippedDeepSolve?: boolean;
              })
            : {};
        } catch {
          throw new Error(
            response.status === 504 || /timeout|an error occurred/i.test(rawResponseText)
              ? 'Máy chủ xử lý đề thi quá thời gian cho phép (timeout). Vui lòng thử lại hoặc tách nhỏ tệp đề.'
              : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}). Vui lòng thử lại.`
          );
        }

        return { response, payload };
      };

      let { response, payload } = await sendParseRequest();
      if ((response.status === 503 || response.status === 429) && !payload.exam) {
        setParsingStatus('Hệ thống AI đang chuyển sang model dự phòng...');
        await new Promise((resolve) => setTimeout(resolve, 1500));
        ({ response, payload } = await sendParseRequest());
      }

      if (!response.ok || !payload.exam) {
        if (
          response.status === 400 &&
          ((payload as { code?: string }).code === 'MISSING_TEACHER_GEMINI_KEY' ||
            /gemini api key/i.test(payload.error || ''))
        ) {
          openGeminiKeyModal(payload.error);
        }
        throw new Error(
          payload.error || `Không thể phân tích đề thi (HTTP ${response.status}).`
        );
      }

      let finalExam: ParsedExamData = {
        ...payload.exam,
        subject: payload.exam.subject || selectedSubject,
      };
      setSourcePages(renderedPages);
      if (renderedPages.length > 0) {
        finalExam = await attachCroppedFiguresFromPages(
          finalExam,
          renderedPages,
          (msg) => setParsingStatus(msg)
        );
      }

      const allQs = [
        ...finalExam.multiple_choice,
        ...finalExam.true_false,
        ...finalExam.short_answer,
        ...finalExam.essay,
      ];
      const fileCount = allQs.filter((q) => q.answer_source === 'file').length;
      setParseSummary({
        fileCount,
        totalCount: allQs.length,
        skippedDeepSolve: Boolean(payload.skippedDeepSolve ?? finalExam.skipped_deep_solve),
        modelUsed: payload.modelUsed || finalExam.model_used || 'gemini-2.5-flash-lite',
        mode: parseMode,
      });

      setExamData(finalExam);
      setGeneratedModelInfo(null);
    } catch (err) {
      setParseError(
        sanitizeFriendlyErrorMessage(err, 'Lỗi kết nối tới Gemini API.')
      );
    } finally {
      setParsing(false);
      setParsingStatus('');
    }
  };

  const parseMatrixJsonResponse = async <T,>(response: Response): Promise<T> => {
    const rawText = await response.text();
    try {
      return rawText ? (JSON.parse(rawText) as T) : ({} as T);
    } catch {
      throw new Error(
        response.status === 504 || /timeout|an error occurred/i.test(rawText)
          ? 'Yêu cầu tới AI vượt quá thời gian chờ. Vui lòng thử lại.'
          : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`
      );
    }
  };

  const callMatrixWithOverloadRetry = async <T extends { error?: string; code?: string }>(
    doFetch: () => Promise<Response>,
    retryNotice: string
  ): Promise<T> => {
    let response = await doFetch();
    let payload = await parseMatrixJsonResponse<T>(response);

    if (
      (response.status === 503 || response.status === 429) &&
      payload.error &&
      !isDailyQuotaExhaustedError({ message: payload.error, code: payload.code })
    ) {
      setMatrixStatus(retryNotice);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      response = await doFetch();
      payload = await parseMatrixJsonResponse<T>(response);
    }

    if (!response.ok) {
      const cleanErr = sanitizeFriendlyErrorMessage(
        { message: payload.error, status: response.status, code: payload.code },
        `Không thể sinh đề thi từ ma trận (HTTP ${response.status}).`
      );
      if (isDailyQuotaExhaustedError({ message: payload.error, code: payload.code })) {
        openGeminiKeyModal(cleanErr);
      }
      throw new Error(cleanErr);
    }
    return payload;
  };

  const runMatrixWaves = async (
    initialState: MatrixCheckpointState,
    savedKey: string
  ) => {
    const { waves } = initialState;
    const totalSteps = Math.max(1, waves.length);
    let currentExam = initialState.accumulatedExam;
    const completedLabels = [...initialState.completedLabels];
    let generatedTopics = collectExamTopicSnippets(currentExam, 28);
    let lastModelUsed = initialState.lastModelUsed || 'gemini-2.5-flash-lite';
    let currentWaveIdx = initialState.nextWaveIndex;

    setGeneratingMatrix(true);
    setMatrixCheckpoint(null);
    setMatrixError(null);
    setSourcePages([]);
    setExamData({ ...currentExam });

    try {
      for (let i = initialState.nextWaveIndex; i < waves.length; i += 1) {
        currentWaveIdx = i;
        const wave = waves[i];
        setMatrixStatus(
          `Đợt ${i + 1}/${totalSteps}: ${wave.statusText.replace(/^Đang biên soạn /, '')}`
        );
        setMatrixProgress({
          currentStep: i + 1,
          totalSteps,
          percent: Math.min(95, Math.round((i / totalSteps) * 85) + 12),
          completedLabels: [...completedLabels],
        });

        if (wave.mode === 'section_bundle') {
          const bundlePayload = await callMatrixWithOverloadRetry<{
            sections?: Partial<Record<QuestionPart, ParsedExamData[QuestionPart]>>;
            modelUsed?: string;
            error?: string;
            code?: string;
          }>(
            () =>
              fetch('/api/exams/generate-from-matrix', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
                },
                body: JSON.stringify({
                  mode: 'section_bundle',
                  subject: initialState.subject || currentExam.subject || selectedSubject,
                  examTitle: currentExam.title,
                  examDescription: currentExam.description,
                  matrixSummary: initialState.matrixSummary,
                  promptText: initialState.promptText,
                  extractedMatrixText: initialState.extractedMatrixText,
                  avoidTopics: generatedTopics.slice(-24),
                  geminiApiKey: savedKey || undefined,
                  bundle: wave.items.map((item) => ({
                    part: item.part,
                    count: item.count,
                    startQuestionNumber: item.startNumber,
                    totalInSection: item.totalInSection,
                    pointsPerQuestion: item.pointsPerQuestion,
                    sectionInstruction: item.sectionInstruction,
                    ...(item.levelSlots && item.levelSlots.length > 0
                      ? { levelSlots: item.levelSlots }
                      : {}),
                  })),
                }),
              }),
            `Đang thử lại ${wave.chipLabel} bằng model dự phòng (gemini-2.5-flash-lite)...`
          );

          let waveTotalQs = 0;
          wave.items.forEach((item) => {
            const rawQs = Array.isArray(bundlePayload.sections?.[item.part])
              ? (bundlePayload.sections?.[item.part] as unknown[])
              : [];
            waveTotalQs += rawQs.length;
            currentExam = appendPartQuestionsImmutable(currentExam, item.part, rawQs);
          });
          if (bundlePayload.modelUsed) {
            lastModelUsed = bundlePayload.modelUsed;
          }
          completedLabels.push(`Phần II & III (${waveTotalQs} câu)`);
        } else {
          const job = wave.items[0];
          const sectionPayload = await callMatrixWithOverloadRetry<{
            questions?: ParsedExamData[QuestionPart];
            modelUsed?: string;
            error?: string;
            code?: string;
          }>(
            () =>
              fetch('/api/exams/generate-from-matrix', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
                },
                body: JSON.stringify({
                  mode: 'section',
                  subject: initialState.subject || currentExam.subject || selectedSubject,
                  part: job.part,
                  count: job.count,
                  startQuestionNumber: job.startNumber,
                  totalInSection: job.totalInSection,
                  pointsPerQuestion: job.pointsPerQuestion,
                  examTitle: currentExam.title,
                  examDescription: currentExam.description,
                  matrixSummary: initialState.matrixSummary,
                  sectionInstruction: job.sectionInstruction,
                  ...(job.levelSlots && job.levelSlots.length > 0
                    ? { levelSlots: job.levelSlots }
                    : {}),
                  promptText: initialState.promptText,
                  extractedMatrixText: initialState.extractedMatrixText,
                  avoidTopics: generatedTopics.slice(-24),
                  geminiApiKey: savedKey || undefined,
                }),
              }),
            `Đang thử lại ${wave.chipLabel} bằng model dự phòng (gemini-2.5-flash-lite)...`
          );

          const rawQs = Array.isArray(sectionPayload.questions)
            ? sectionPayload.questions
            : [];
          currentExam = appendPartQuestionsImmutable(currentExam, job.part, rawQs);
          if (sectionPayload.modelUsed) {
            lastModelUsed = sectionPayload.modelUsed;
          }
          completedLabels.push(`${MATRIX_PART_DISPLAY[job.part]} (${rawQs.length} câu)`);
        }

        generatedTopics = collectExamTopicSnippets(currentExam, 28);
        setExamData({ ...currentExam });

        const nextCheckpoint: MatrixCheckpointState = {
          ...initialState,
          nextWaveIndex: i + 1,
          accumulatedExam: currentExam,
          completedLabels: [...completedLabels],
          generatedTopics,
          lastModelUsed,
          errorDetail: null,
        };
        saveSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY, nextCheckpoint);

        if (i < waves.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      clearSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY);
      setMatrixCheckpoint(null);
      setMatrixProgress({
        currentStep: totalSteps,
        totalSteps,
        percent: 100,
        completedLabels: [...completedLabels],
      });
      setGeneratedModelInfo(lastModelUsed);
    } catch (err) {
      const errMsg = sanitizeFriendlyErrorMessage(err, 'Lỗi kết nối tới Gemini API.');
      const completedCount = countParsedExamQuestions(currentExam);
      if (shouldActivateCheckpoint(completedCount, initialState.totalCount, currentWaveIdx)) {
        const pausedCheckpoint: MatrixCheckpointState = {
          ...initialState,
          nextWaveIndex: currentWaveIdx,
          accumulatedExam: currentExam,
          completedLabels: [...completedLabels],
          generatedTopics,
          lastModelUsed,
          errorDetail: errMsg,
        };
        saveSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY, pausedCheckpoint);
        setMatrixCheckpoint(pausedCheckpoint);
        setExamData({ ...currentExam });
        setMatrixError(null);
      } else {
        setMatrixError(errMsg);
      }
    } finally {
      setGeneratingMatrix(false);
      setMatrixStatus('');
    }
  };

  const handleGenerateFromMatrix = async () => {
    interface SectionPlan {
      part: QuestionPart;
      count: number;
      points_per_question: number;
      section_instruction: string;
      level_slots?: CognitiveLevel[];
    }
    interface MatrixPlan {
      title: string;
      description: string;
      matrix_summary: string;
      sections: SectionPlan[];
    }

    const trimmedPrompt = matrixPrompt.trim();
    if (!trimmedPrompt && !matrixFile) {
      setMatrixError(
        'Vui lòng nhập mô tả đề thi / dán bảng ma trận hoặc tải lên tệp Ma trận (.docx, .pdf).'
      );
      return;
    }

    const savedKey =
      getSavedGeminiKey(teacherSession?.teacherId) || clientGeminiKey.trim();
    if (
      teacherSession?.role === 'teacher' &&
      !hasEffectiveGeminiKey &&
      !savedKey
    ) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (4 bước, miễn phí) trước khi sử dụng tính năng Tạo đề theo ma trận AI.'
      );
      return;
    }

    clearSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY);
    setMatrixCheckpoint(null);
    setGeneratingMatrix(true);
    setMatrixStatus('Đang phân tích cấu trúc & ma trận đề thi...');
    setMatrixProgress({
      currentStep: 0,
      totalSteps: 4,
      percent: 8,
      completedLabels: [],
    });
    setMatrixError(null);
    setGeneratedModelInfo(null);
    setSavedExamId(null);
    setSaveMessage(null);
    setEditingExamId(null);
    setSelectedFile(null);

    try {
      let matrixPages: RenderedExamPage[] = [];
      if (matrixFile) {
        const ext = (matrixFile.name.split('.').pop() || '').toLowerCase();
        const isPdf = ext === 'pdf' || matrixFile.type === 'application/pdf';
        if (isPdf && matrixFile.size > 4.0 * 1024 * 1024) {
          matrixPages = await renderPdfToPages(matrixFile, (msg) => setMatrixStatus(msg));
        } else if (!isPdf && matrixFile.size > 4.4 * 1024 * 1024) {
          throw new Error(
            'Dung lượng tệp ma trận vượt quá 4.4 MB (giới hạn serverless Vercel). Vui lòng nén nhẹ tệp hoặc dán nội dung ma trận trực tiếp vào ô văn bản.'
          );
        }
      }

      let plan: MatrixPlan;
      let extractedMatrixText = '';
      let planModelUsed = 'CV-7991-Matrix';

      const usingBridge7991 = Boolean(
        prefilled7991Bridge &&
          !matrixFile &&
          prefilled7991Bridge.subject === selectedSubject &&
          prefilled7991Bridge.exactPlan &&
          Array.isArray(prefilled7991Bridge.exactPlan.sections) &&
          prefilled7991Bridge.exactPlan.sections.length > 0
      );

      if (usingBridge7991 && prefilled7991Bridge) {
        plan = prefilled7991Bridge.exactPlan;
        extractedMatrixText = prefilled7991Bridge.extractedMatrixText || '';
      } else {
        // Lượt 0: Lập kế hoạch nhanh các phần có trong cấu trúc đề (~1-2 giây)
        const planPayload = await callMatrixWithOverloadRetry<{
          plan?: MatrixPlan;
          extractedMatrixText?: string;
          modelUsed?: string;
          error?: string;
        }>(() => {
          const formData = new FormData();
          formData.append('mode', 'plan');
          formData.append('subject', selectedSubject);
          if (trimmedPrompt) formData.append('promptText', trimmedPrompt);
          if (matrixTitle.trim()) formData.append('title', matrixTitle.trim());
          if (matrixPages.length > 0) {
            matrixPages.forEach((p) => formData.append('matrixPages', p.uploadFile));
          } else if (matrixFile) {
            formData.append('matrixFile', matrixFile);
          }
          if (savedKey) formData.append('geminiApiKey', savedKey);

          return fetch('/api/exams/generate-from-matrix', {
            method: 'POST',
            headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
            body: formData,
          });
        }, 'Model chính đang bận, tự động chuyển sang model dự phòng để đọc ma trận...');

        if (!planPayload.plan || !Array.isArray(planPayload.plan.sections)) {
          throw new Error('Không phân tích được cấu trúc các phần từ yêu cầu/ma trận.');
        }

        plan = planPayload.plan;
        extractedMatrixText = planPayload.extractedMatrixText || '';
        planModelUsed = planPayload.modelUsed || 'gemini-2.5-flash-lite';
      }
      const waves: MatrixChunkWave[] = [];
      const secByPart = new Map<QuestionPart, SectionPlan>();
      plan.sections.forEach((sec) => {
        if (sec.count > 0) secByPart.set(sec.part, sec);
      });

      const pushSinglePartWaves = (
        sec: SectionPlan | undefined,
        maxPerBatch: number,
        waveTitle: string
      ) => {
        if (!sec || sec.count <= 0) return;
        let offset = 0;
        let subIdx = 1;
        const totalBatches = Math.ceil(sec.count / maxPerBatch);
        while (offset < sec.count) {
          const batchCount = Math.min(maxPerBatch, sec.count - offset);
          const sliceSlots = Array.isArray(sec.level_slots)
            ? sec.level_slots.slice(offset, offset + batchCount)
            : undefined;
          const suffix = totalBatches > 1 ? ` (nhóm ${subIdx}/${totalBatches})` : '';
          waves.push({
            mode: 'section',
            statusText: `Đang biên soạn ${waveTitle}${suffix}...`,
            chipLabel: `${MATRIX_PART_DISPLAY[sec.part]} (${batchCount} câu)`,
            items: [
              {
                part: sec.part,
                count: batchCount,
                startNumber: offset + 1,
                totalInSection: sec.count,
                pointsPerQuestion: sec.points_per_question,
                sectionInstruction: sec.section_instruction,
                levelSlots: sliceSlots,
              },
            ],
          });
          offset += batchCount;
          subIdx += 1;
        }
      };

      // Đợt 1: Phần I (Trắc nghiệm nhiều lựa chọn, tối đa 12 câu/đợt)
      pushSinglePartWaves(secByPart.get('multiple_choice'), 12, 'Phần I (TNKQ)');

      // Đợt 2: Phần II (Đúng/Sai) + Phần III (Trả lời ngắn)
      const tfSec = secByPart.get('true_false');
      const saSec = secByPart.get('short_answer');
      if (tfSec && saSec && tfSec.count + saSec.count <= 10) {
        waves.push({
          mode: 'section_bundle',
          statusText: 'Đang biên soạn Phần II & III (Đúng/Sai & Trả lời ngắn)...',
          chipLabel: `Phần II & III (${tfSec.count + saSec.count} câu)`,
          items: [
            {
              part: 'true_false',
              count: tfSec.count,
              startNumber: 1,
              totalInSection: tfSec.count,
              pointsPerQuestion: tfSec.points_per_question,
              sectionInstruction: tfSec.section_instruction,
              levelSlots: Array.isArray(tfSec.level_slots)
                ? tfSec.level_slots.slice(0, tfSec.count)
                : undefined,
            },
            {
              part: 'short_answer',
              count: saSec.count,
              startNumber: 1,
              totalInSection: saSec.count,
              pointsPerQuestion: saSec.points_per_question,
              sectionInstruction: saSec.section_instruction,
              levelSlots: Array.isArray(saSec.level_slots)
                ? saSec.level_slots.slice(0, saSec.count)
                : undefined,
            },
          ],
        });
      } else {
        pushSinglePartWaves(tfSec, 6, 'Phần II (Đúng/Sai)');
        pushSinglePartWaves(saSec, 8, 'Phần III (Trả lời ngắn)');
      }

      // Đợt 3: Phần IV (Tự luận)
      pushSinglePartWaves(secByPart.get('essay'), 6, 'Phần IV (Tự luận)');

      const totalCount = plan.sections.reduce(
        (acc, s) => acc + Math.max(0, Number(s.count) || 0),
        0
      );

      const initialExam: ParsedExamData = {
        title: matrixTitle.trim() || plan.title,
        description: plan.description,
        subject: selectedSubject,
        multiple_choice: [],
        true_false: [],
        short_answer: [],
        essay: [],
      };

      await runMatrixWaves(
        {
          subject: selectedSubject,
          examTitle: initialExam.title,
          examDescription: initialExam.description,
          matrixSummary: plan.matrix_summary,
          promptText: trimmedPrompt,
          extractedMatrixText,
          waves,
          nextWaveIndex: 0,
          accumulatedExam: initialExam,
          completedLabels: [],
          generatedTopics: [],
          totalCount: Math.max(1, totalCount),
          lastModelUsed: planModelUsed,
        },
        savedKey
      );
    } catch (err) {
      setMatrixError(
        sanitizeFriendlyErrorMessage(err, 'Lỗi kết nối tới Gemini API.')
      );
      setGeneratingMatrix(false);
      setMatrixStatus('');
    }
  };

  const handleResumeMatrixCheckpoint = async () => {
    if (!matrixCheckpoint) return;
    const savedKey =
      getSavedGeminiKey(teacherSession?.teacherId) || clientGeminiKey.trim();
    await runMatrixWaves(matrixCheckpoint, savedKey);
  };

  const handleStopAndUseMatrixCheckpoint = () => {
    if (!matrixCheckpoint) return;
    clearSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY);
    setExamData(matrixCheckpoint.accumulatedExam);
    setGeneratedModelInfo(matrixCheckpoint.lastModelUsed);
    setMatrixCheckpoint(null);
    setMatrixError(null);
  };

  const handleLoadExamToEdit = async (examRecord: ExamRecord) => {
    setSaveMessage(null);
    setSavedExamId(null);
    try {
      const rows = await listExamQuestions(db, examRecord.id);
      const loaded = examQuestionsToParsedData(examRecord, rows);

      setEditingExamId(examRecord.id);
      setSourcePages([]);
      setSelectedSubject(normalizeExamSubject(loaded.subject));
      setExamData(loaded);
      window.scrollTo({ top: 320, behavior: 'smooth' });
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không tải được đề thi.',
      });
    }
  };

  const handleSaveExam = async () => {
    if (!examData) return;

    const totalQuestions =
      examData.multiple_choice.length +
      examData.true_false.length +
      examData.short_answer.length +
      examData.essay.length;

    if (totalQuestions === 0) {
      setSaveMessage({
        type: 'error',
        text: 'Đề thi chưa có câu hỏi nào. Hãy tải đề lên hoặc thêm câu hỏi thủ công.',
      });
      return;
    }

    setSaving(true);
    setSaveMessage(null);

    try {
      const normalizedExamToSave: ParsedExamData = {
        ...examData,
        subject: normalizeExamSubject(examData.subject || selectedSubject, `${examData.title} ${examData.description}`),
      };
      const { examId, questionCount } = await saveExamWithQuestions(db, {
        editingExamId,
        examData: normalizedExamToSave,
        sourceFilename:
          selectedFile?.name ||
          matrixFile?.name ||
          hsgSourceFilename ||
          (generatedModelInfo ? 'AI-Matrix-Generated' : null),
      });

      setSavedExamId(examId);
      setEditingExamId(examId);
      setSaveMessage({
        type: 'success',
        text: `Đã lưu thành công đề thi "${examData.title}" (${questionCount} câu hỏi).`,
      });
      await loadExistingExams();
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi lưu đề thi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedExam = async (id: string) => {
    if (!window.confirm('Xóa đề thi này? Toàn bộ câu hỏi và bài nộp liên quan sẽ bị xóa.')) {
      return;
    }
    try {
      await deleteExam(db, id);
      setExistingExams((prev) => prev.filter((item) => item.id !== id));
      if (editingExamId === id) {
        setEditingExamId(null);
      }
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không xóa được đề thi.',
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Tạo Đề thi Tự động bằng Gemini AI
            </h1>
            <p className="text-sm text-slate-600">
              Tải lên đề thi có sẵn (.pdf, .docx, ảnh) để bóc tách, hoặc sinh đề mới hoàn toàn từ Mô tả / Ma trận chuẩn Bộ GD&amp;ĐT.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setExamData({ ...SAMPLE_MATH_12_EXAM });
                setSourcePages([]);
                setEditingExamId(null);
                setSavedExamId(null);
                setSaveMessage(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <BookOpen className="h-4 w-4" />
              <span>Nạp đề mẫu Toán 12 (4 phần)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setExamData({
                  ...EMPTY_EXAM,
                  title: currentSubjectMeta.defaultTitle,
                  description: currentSubjectMeta.defaultDescription,
                  subject: selectedSubject,
                });
                setSourcePages([]);
                setEditingExamId(null);
                setSavedExamId(null);
                setSaveMessage(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Soạn đề mới thủ công</span>
            </button>
          </div>
        </div>

        {/* Nhắc cấu hình Gemini API Key cá nhân nếu tài khoản chưa có key trong hồ sơ */}
        {(serverGeminiReady === false ||
          (teacherSession?.role === 'teacher' && !hasTeacherGeminiKey)) && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-indigo-950 flex-1 min-w-[240px]">
              <KeyRound className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                {teacherSession?.role === 'teacher' ? (
                  <>
                    <strong>Tài khoản @{teacherSession.username} chưa lưu API Key trong hồ sơ:</strong>{' '}
                    Bấm nút bên cạnh để xem hướng dẫn 4 bước lấy khóa miễn phí (1 phút) và lưu vào tài khoản.
                  </>
                ) : (
                  <>
                    Máy chủ chưa cấu hình{' '}
                    <code className="font-mono font-semibold">GEMINI_API_KEY</code>. Hãy nhập khóa Google AI Studio để bóc tách &amp; sinh đề AI ngay.
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => openGeminiKeyModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Cài đặt &amp; Kiểm tra API Key</span>
            </button>
          </div>
        )}

        {!isConfigured && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
            Đang ở chế độ <strong>Lưu cục bộ trên trình duyệt</strong>: đề thi sẽ lưu ngay trên máy này để bạn xem thử và thi thử. Để học sinh trên thiết bị khác vào thi online, hãy kết nối Supabase tại Trang chủ.
          </div>
        )}

        {/* Bộ chọn Môn học (GDPT 2018 - 10 môn phổ thông) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Chọn Môn học (Chương trình GDPT 2018)
              </label>
              <p className="text-xs text-slate-500 mt-0.5">
                Hệ thống tự động điều chỉnh cấu trúc phần thi, ký hiệu chuyên ngành, Xuất Word và Tiêu chí chấm tự luận theo đúng môn học.
              </p>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${currentSubjectMeta.badgeClassName}`}
            >
              Đang chọn: {currentSubjectMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {EXAM_SUBJECTS_LIST.map((subj) => {
              const active = subj === selectedSubject;
              return (
                <button
                  key={subj}
                  type="button"
                  disabled={parsing || generatingMatrix}
                  onClick={() => handleSelectSubject(subj)}
                  className={`rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all disabled:opacity-60 ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/60'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Gợi ý cấu trúc chuẩn BGD ({currentSubjectMeta.label}):</strong>{' '}
              {currentSubjectMeta.defaultStructureSummary}
            </span>
          </div>
        </section>

        {/* Thanh chuyển mục chính: Đề kiểm tra định kỳ chuẩn 2018 vs Đề Học sinh giỏi (HSG) */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
          <button
            type="button"
            onClick={() => setExamTrack('standard2018')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
              examTrack === 'standard2018'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Đề kiểm tra định kỳ chuẩn 2018</span>
          </button>
          <button
            type="button"
            onClick={() => setExamTrack('hsg')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
              examTrack === 'hsg'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-amber-50 hover:text-amber-800'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Đề Học sinh giỏi (HSG)</span>
          </button>
        </div>

        {/* MỤC RIÊNG: ĐỀ HỌC SINH GIỎI (HSG) */}
        {examTrack === 'hsg' && (
          <HsgExamCreator
            subject={selectedSubject}
            clientGeminiKey={clientGeminiKey}
            onExamStart={() => {
              setSavedExamId(null);
              setSaveMessage(null);
              setEditingExamId(null);
              setGeneratedModelInfo(null);
            }}
            onExamUpdate={(nextExam, nextPages, sourceName) => {
              setExamData(nextExam);
              if (nextPages) {
                setSourcePages(nextPages);
              }
              if (sourceName !== undefined) {
                setHsgSourceFilename(sourceName);
              }
            }}
          />
        )}

        {/* MỤC ĐỀ KIỂM TRA ĐỊNH KỲ CHUẨN 2018: 2 Tabs */}
        {examTrack === 'standard2018' && (
          <div className="inline-flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5">
            <button
              type="button"
              onClick={() => setCreateMode('upload')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                createMode === 'upload'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileUp className="h-4 w-4" />
              <span>Tải file đề có sẵn (.pdf, .docx, ảnh)</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateMode('matrix')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                createMode === 'matrix'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wand2 className="h-4 w-4" />
              <span>Sinh đề theo Mô tả / Ma trận chuẩn BGD</span>
            </button>
          </div>
        )}

        {/* Tab 1: Upload Zone */}
        {examTrack === 'standard2018' && createMode === 'upload' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
            {/* Tùy chọn 2 chế độ bóc tách file */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Chọn chế độ bóc tách đề từ file
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Khuyên dùng Chế độ 1 nếu file đã có sẵn đáp án
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => setParseMode('extract_with_answers')}
                  className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                    parseMode === 'extract_with_answers'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } disabled:opacity-60`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      parseMode === 'extract_with_answers'
                        ? 'border-emerald-600 bg-emerald-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {parseMode === 'extract_with_answers' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        Chế độ 1 (Ưu tiên): Bóc tách đề &amp; Lấy đáp án có sẵn trong file
                      </span>
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Nhanh 5x
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      AI không tự giải lại — giữ 100% nguyên văn câu hỏi, hình vẽ và ghép đúng đáp án/lời giải sẵn có ở cuối file (chỉ giải bổ sung nếu có câu bị khuyết đáp án).
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => setParseMode('extract_and_solve')}
                  className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                    parseMode === 'extract_and_solve'
                      ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } disabled:opacity-60`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      parseMode === 'extract_and_solve'
                        ? 'border-blue-600 bg-blue-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {parseMode === 'extract_and_solve' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div className="space-y-1">
                    <span className="block text-xs sm:text-sm font-bold text-slate-900">
                      Chế độ 2: Bóc tách đề &amp; Yêu cầu AI tự giải toàn bộ
                    </span>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Dùng khi file tải lên là đề trắng chưa có bảng đáp án hoặc giáo viên muốn AI tự giải chi tiết toàn bộ đề.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <label
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center cursor-pointer transition-colors ${
                parsing
                  ? 'border-blue-400 bg-blue-50/40'
                  : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/30'
              }`}
            >
              {parsing ? (
                <>
                  <Loader2 className="h-10 w-10 animate-spin text-blue-600 mb-3" />
                  <p className="text-sm font-bold text-blue-800">
                    {parsingStatus || 'Gemini AI đang đọc tài liệu & bóc tách đề Toán...'}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Hình minh họa sẽ được giữ nguyên bản từ file Word hoặc cắt sắc nét từ trang PDF gốc.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-blue-600 mb-3">
                    <FileUp className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    Nhấn để chọn hoặc kéo thả file đề thi (.pdf, .docx, .jpg, .png)
                  </p>
                  <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                    <span>
                      File Word (.docx) được trích xuất nguyên văn + ảnh gốc từ XML trước khi gửi AI ({parseMode === 'extract_with_answers' ? 'Ưu tiên lấy đáp án sẵn' : 'AI tự giải toàn bộ'})
                    </span>
                  </p>
                </>
              )}

              <input
                type="file"
                accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                disabled={parsing}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleParseFile(file);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>

            {selectedFile && !parsing && !parseError && parseSummary && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Đã bóc tách <strong className="font-bold">{selectedFile.name}</strong> ({parseSummary.totalCount} câu · <code className="font-mono font-semibold">{parseSummary.modelUsed}</code>):{' '}
                    {parseSummary.mode === 'extract_with_answers' ? (
                      parseSummary.skippedDeepSolve && parseSummary.fileCount === parseSummary.totalCount ? (
                        <>
                          <strong className="text-emerald-800">{parseSummary.fileCount}/{parseSummary.totalCount} câu</strong> đã lấy đúng <strong>&quot;Đáp án từ file gốc&quot;</strong> (bỏ qua bước tự giải lại để hiển thị tức thì).
                        </>
                      ) : (
                        <>
                          <strong>{parseSummary.fileCount}/{parseSummary.totalCount} câu</strong> lấy đáp án từ file gốc;{' '}
                          <strong>{Math.max(0, parseSummary.totalCount - parseSummary.fileCount)} câu</strong> bị khuyết đã được AI tự giải bổ sung.
                        </>
                      )
                    ) : (
                      <>đã bóc tách nguyên văn và tự giải toàn bộ bằng AI.</>
                    )}
                  </span>
                </div>
              </div>
            )}

            {parseError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Không thể phân tích file đề thi</p>
                  <p className="text-xs mt-0.5">{parseError}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Sinh đề theo Mô tả / Ma trận chuẩn BGD */}
        {examTrack === 'standard2018' && createMode === 'matrix' && (
          <div className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Wand2 className="h-5 w-5 text-indigo-600" />
                  <span>
                    Biên soạn đề thi {currentSubjectMeta.label} bằng AI theo Mô tả / Ma trận chuẩn BGD
                  </span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bám sát chương trình GDPT 2018 ({currentSubjectMeta.label}), hỗ trợ ngữ liệu chung Đọc hiểu, công thức chuyên ngành &amp; xuất chuẩn Word `.docx`.
                </p>
              </div>
            </div>

            {lessonPlanBridge && (
              <div className="rounded-xl border border-teal-300 bg-teal-50/90 p-3.5 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 text-xs text-teal-950">
                  <div className="flex flex-wrap items-center gap-2 font-bold text-teal-900">
                    <Sparkles className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>
                      Đã nạp nội dung bài dạy từ Giáo án CV 5512 ({lessonPlanBridge.lessonSummary})
                    </span>
                  </div>
                  <p className="text-[11px] text-teal-800 leading-relaxed">
                    Hệ thống đã tóm tắt Yêu cầu cần đạt &amp; Năng lực số vào khung mô tả bên dưới.
                    Bạn có thể bấm <strong>Sinh đề thi bằng Gemini AI</strong> ngay để tạo phiếu bài
                    tập / kiểm tra 15 phút củng cố cuối bài.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/admin/lesson-plans"
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <span>Quay lại Giáo án</span>
                  </Link>
                  <button
                    type="button"
                    disabled={generatingMatrix}
                    onClick={() => {
                      setLessonPlanBridge(null);
                      try {
                        window.sessionStorage.removeItem(PREFILLED_LESSON_PLAN_STORAGE_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Gỡ liên kết</span>
                  </button>
                </div>
              </div>
            )}

            {prefilled7991Bridge && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 p-3.5 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 text-xs text-emerald-950">
                  <div className="flex flex-wrap items-center gap-2 font-bold text-emerald-900">
                    <TableProperties className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>
                      Đã nạp Khung Ma trận &amp; Bản đặc tả CV 7991 ({prefilled7991Bridge.subject} – Lớp{' '}
                      {prefilled7991Bridge.grade})
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed">
                    {prefilled7991Bridge.matrixSummary}. Khi bấm{' '}
                    <strong>Sinh đề thi bằng Gemini AI</strong>, hệ thống sẽ bám sát 100% số câu,
                    điểm số từng phần, mức độ Biết/Hiểu/Vận dụng và Yêu cầu cần đạt từ bảng đặc tả này.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/admin/matrix"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <span>Quay lại sửa Ma trận</span>
                  </Link>
                  <button
                    type="button"
                    disabled={generatingMatrix}
                    onClick={() => {
                      setPrefilled7991Bridge(null);
                      try {
                        window.sessionStorage.removeItem(PREFILLED_MATRIX_7991_STORAGE_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                    title="Gỡ liên kết Ma trận CV 7991"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Gỡ liên kết</span>
                  </button>
                </div>
              </div>
            )}

            {/* Preset Prompts theo Môn học */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Mẫu cấu trúc chuẩn BGD môn {currentSubjectMeta.label} (bấm để nạp trong 1 giây):
              </p>
              <div className="flex flex-wrap gap-2">
                {currentSubjectMeta.matrixPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={generatingMatrix}
                    onClick={() => {
                      setMatrixPrompt(preset.prompt);
                      if (!matrixTitle.trim()) {
                        setMatrixTitle(preset.titleSuggestion);
                      }
                      setPrefilled7991Bridge(null);
                      setMatrixError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-left text-xs font-medium text-indigo-900 hover:bg-indigo-100 transition-colors disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Tên đề tùy chọn */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tiêu đề đề thi (tùy chọn — bỏ trống để AI tự đặt theo yêu cầu)
              </label>
              <input
                type="text"
                value={matrixTitle}
                onChange={(e) => setMatrixTitle(e.target.value)}
                disabled={generatingMatrix}
                placeholder={`VD: ${currentSubjectMeta.matrixPresets[0]?.titleSuggestion || currentSubjectMeta.defaultTitle}`}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            {/* Khung nhập mô tả tự do / dán bảng Ma trận */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mô tả chi tiết yêu cầu hoặc dán trực tiếp bảng Ma trận / Bản đặc tả
              </label>
              <textarea
                rows={7}
                value={matrixPrompt}
                onChange={(e) => setMatrixPrompt(e.target.value)}
                disabled={generatingMatrix}
                placeholder={currentSubjectMeta.placeholderPrompt}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm text-slate-900 leading-relaxed focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            {/* Tùy chọn đính kèm file Ma trận (.docx / .pdf) + Nút Sinh đề */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  <span>Tải file Ma trận (.docx / .pdf) để AI đọc</span>
                  <input
                    type="file"
                    accept=".docx,.pdf,.jpg,.jpeg,.png,.webp,.txt,.csv"
                    disabled={generatingMatrix}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setMatrixFile(f);
                        setPrefilled7991Bridge(null);
                        setMatrixError(null);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>

                {matrixFile && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800">
                    <span>
                      {matrixFile.name} ({Math.max(1, Math.round(matrixFile.size / 1024))} KB)
                    </span>
                    <button
                      type="button"
                      disabled={generatingMatrix}
                      onClick={() => setMatrixFile(null)}
                      className="rounded p-0.5 text-emerald-700 hover:bg-emerald-200/70"
                      title="Gỡ file ma trận"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleGenerateFromMatrix}
                disabled={generatingMatrix || (!matrixPrompt.trim() && !matrixFile)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {generatingMatrix ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                <span>{generatingMatrix ? 'AI đang biên soạn đề...' : 'Sinh đề thi bằng Gemini AI'}</span>
              </button>
            </div>

            {generatingMatrix && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 text-xs sm:text-sm text-indigo-950">
                  <div className="flex items-center gap-2.5 font-semibold">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
                    <span>
                      {matrixStatus || 'Gemini AI đang biên soạn từng phần theo cấu trúc BGD...'}
                    </span>
                  </div>
                  {matrixProgress && (
                    <span className="font-mono text-xs font-bold text-indigo-700 shrink-0">
                      {matrixProgress.percent}%
                    </span>
                  )}
                </div>

                {matrixProgress && (
                  <>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${matrixProgress.percent}%` }}
                      />
                    </div>
                    {matrixProgress.completedLabels.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {matrixProgress.completedLabels.map((lbl, idx) => (
                          <span
                            key={`${lbl}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            <span>{lbl}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {generatedModelInfo && !generatingMatrix && !matrixError && !matrixCheckpoint && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Đã biên soạn xong đề thi bằng model{' '}
                  <code className="font-mono font-semibold">{generatedModelInfo}</code>. Bạn có thể kiểm tra, chỉnh sửa trực tiếp bên dưới và bấm <strong>Lưu đề vào kho</strong>.
                </span>
              </div>
            )}

            {matrixCheckpoint && !generatingMatrix && (
              <GenerationCheckpointPanel
                completedCount={countParsedExamQuestions(matrixCheckpoint.accumulatedExam)}
                totalCount={matrixCheckpoint.totalCount}
                completedLabels={matrixCheckpoint.completedLabels}
                errorDetail={matrixCheckpoint.errorDetail}
                actionVerb="tạo"
                onResume={handleResumeMatrixCheckpoint}
                onStopAndUseCompleted={handleStopAndUseMatrixCheckpoint}
              />
            )}

            {matrixError && !matrixCheckpoint && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Không thể sinh đề thi theo ma trận</p>
                  <p className="text-xs mt-0.5">{matrixError}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {saveMessage && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
              saveMessage.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {saveMessage.type === 'success' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-600" />
              )}
              <span>{saveMessage.text}</span>
            </div>

            {savedExamId && (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/admin/exams"
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  <span>Mở Kho đề thi</span>
                </Link>
                <Link
                  href={`/admin/exams/assign?examId=${savedExamId}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Giao đề ngay</span>
                </Link>
                <Link
                  href={`/exam/${savedExamId}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Mở thử phòng thi</span>
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Exam Preview & Editor */}
        {examData && (
          <ExamEditor
            exam={examData}
            onChange={setExamData}
            onSave={handleSaveExam}
            saving={saving}
            saveLabel={editingExamId ? 'Cập nhật đề trong kho' : 'Lưu đề vào kho'}
            sourcePages={sourcePages}
            matrixContext={matrixPrompt.trim() || examData.description}
          />
        )}

        {/* Saved Exams Bank */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Ngân hàng đề thi đã lưu ({existingExams.length})
          </h2>

          {existingExams.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">Chưa có đề thi nào được lưu.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {existingExams.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{ex.title}</p>
                    <p className="text-xs text-slate-500">
                      Tổng điểm: {ex.total_points} đ • Tạo lúc:{' '}
                      {new Date(ex.created_at).toLocaleString('vi-VN')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadExamToEdit(ex)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Xem / Sửa đề</span>
                    </button>
                    <ExportWordButton examRecord={ex} db={db} size="sm" />
                    <Link
                      href={`/admin/results/${ex.id}`}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Bảng điểm
                    </Link>
                    <Link
                      href="/admin/exams/assign"
                      className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Giao đề
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedExam(ex.id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Xóa đề thi"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
