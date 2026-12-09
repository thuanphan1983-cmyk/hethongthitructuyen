'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Square,
  ShieldCheck,
  ShieldAlert,
  Play,
  ArrowUp,
  ArrowDown,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { GenerationCheckpointPanel } from '@/components/GenerationCheckpointPanel';
import { HsgExamCreator } from '@/components/HsgExamCreator';
import { ExportWordButton } from '@/components/ExportWordButton';
import { PdfPageRangeControl } from '@/components/PdfPageRangeControl';
import {
  SimilarExamModal,
  type GeneratedSimilarExamSummary,
} from '@/components/SimilarExamModal';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  buildSimilarExamTitles,
  examQuestionsToParsedData,
  parseSimilarTitleTemplate,
} from '@/lib/examMapper';
import { generateSimilarExamVariantClient } from '@/lib/similarExamClient';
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
  classifyExamUploadFile,
  formatUploadFileSize,
  getQueuedPdfRangeValidationError,
  inspectQueuedPdfFilesMetadata,
  runQueuedExamFilesParse,
  type QueuedExamFile,
} from '@/lib/examFileParseClient';
import {
  inspectPdfPageCount,
  renderPdfToPages,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import { parsePdfPageRangeInput } from '@/lib/pdfPageRange';
import {
  deleteExam,
  listExamQuestions,
  listExams,
  saveExamWithQuestions,
} from '@/lib/db';
import { getSavedGeminiKey, getSavedGeminiKeys, saveGeminiKey } from '@/lib/geminiClientKey';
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
  type MatrixQuestionSpecSlot,
  type SerializedMatrix7991BridgePayload,
} from '@/lib/matrix7991';
import {
  PREFILLED_LESSON_PLAN_STORAGE_KEY,
  serializeLessonPlanForExamCreation,
  type LessonPlan5512Document,
  type SerializedLessonPlanExamBridgePayload,
} from '@/lib/lessonPlan5512';
import type {
  CognitiveLevel,
  DocumentSourceHint,
  ExamParseMode,
  ExamRecord,
  ExamSolveScope,
  ParsedExamData,
  QuestionPart,
} from '@/lib/types';

type MatrixSlotAuditState = 'verified' | 'adjusted' | 'warning';

interface MatrixQuestionJob {
  id: string;
  code: string;
  part: QuestionPart;
  questionNumber: number;
  totalInSection: number;
  points: number;
  cognitiveLevel: CognitiveLevel;
  chapterName: string;
  unitName: string;
  yccd: string;
  tfLevelBreakdown?: string;
  sectionInstruction: string;
  sharedPassageGroup?: string;
  sharedPassageRole?: 'create' | 'reuse';
}

interface MatrixSlotBatch {
  id: string;
  part: QuestionPart;
  slots: MatrixQuestionJob[];
  totalInSection: number;
  sectionInstruction: string;
  rangeLabel: string;
}

interface MatrixCheckpointState {
  subject?: ExamSubject;
  examTitle: string;
  examDescription: string;
  matrixSummary: string;
  promptText: string;
  extractedMatrixText: string;
  jobs: MatrixQuestionJob[];
  batches?: MatrixSlotBatch[];
  nextJobIndex: number;
  nextBatchIndex?: number;
  accumulatedExam: ParsedExamData;
  slotStates: Record<string, MatrixSlotAuditState>;
  completedLabels: string[];
  generatedTopics: string[];
  activePassages?: Record<string, { id: string; title?: string; text: string }>;
  totalCount: number;
  lastModelUsed: string;
  stoppedByUser?: boolean;
  errorDetail?: string | null;
}

const COGNITIVE_LEVEL_VI: Record<CognitiveLevel, string> = {
  NB: 'Nhận biết',
  TH: 'Thông hiểu',
  VD: 'Vận dụng',
  VDC: 'Vận dụng cao',
};

const MATRIX_PART_CODE_PREFIX: Record<QuestionPart, string> = {
  multiple_choice: 'TN',
  true_false: 'ĐS',
  short_answer: 'TLN',
  essay: 'TL',
};

function parseEssayPointHints(instruction: string): Record<number, number> {
  const out: Record<number, number> = {};
  if (!instruction) return out;
  const re = /Câu\s*(\d+)\s*[:\-–]\s*(\d+(?:[.,]\d+)?)\s*(?:đ|điểm)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(instruction)) !== null) {
    const qNum = Number.parseInt(match[1], 10);
    const pts = Number.parseFloat(match[2].replace(',', '.'));
    if (qNum > 0 && Number.isFinite(pts) && pts > 0) {
      out[qNum] = Math.round(pts * 100) / 100;
    }
  }
  return out;
}

function buildSequentialMatrixJobs(
  sections: Array<{
    part: QuestionPart;
    count: number;
    points_per_question: number;
    section_instruction: string;
    level_slots?: CognitiveLevel[];
    question_slots?: MatrixQuestionSpecSlot[];
  }>,
  subject: ExamSubject
): MatrixQuestionJob[] {
  const order: QuestionPart[] = ['multiple_choice', 'true_false', 'short_answer', 'essay'];
  const jobs: MatrixQuestionJob[] = [];

  for (const partKey of order) {
    const sec = sections.find((s) => s.part === partKey && s.count > 0);
    if (!sec) continue;
    const prefix = MATRIX_PART_CODE_PREFIX[partKey];
    const pointHints = partKey === 'essay' ? parseEssayPointHints(sec.section_instruction) : {};
    const explicitSlots = Array.isArray(sec.question_slots) ? sec.question_slots : [];
    const total = Math.max(0, Math.round(sec.count));

    const partJobs: MatrixQuestionJob[] = [];
    for (let idx = 0; idx < total; idx += 1) {
      const qNum = idx + 1;
      const specSlot = explicitSlots[idx];
      const cog: CognitiveLevel =
        specSlot?.cognitiveLevel ||
        (Array.isArray(sec.level_slots) ? sec.level_slots[idx] : undefined) ||
        'TH';
      const pts =
        Number(specSlot?.points) > 0
          ? Number(specSlot.points)
          : pointHints[qNum] ||
            (Number(sec.points_per_question) > 0 ? Number(sec.points_per_question) : 0.25);
      const code = specSlot?.code || `${prefix}${qNum}`;

      // Xác định nhóm Đọc hiểu dùng chung ngữ liệu cho Ngữ văn / Tiếng Anh
      let sharedGroup: string | undefined;
      if (subject === 'Ngữ văn' && partKey === 'essay') {
        const unitLower = `${specSlot?.chapterName || ''} ${specSlot?.unitName || ''} ${specSlot?.yccd || ''}`.toLowerCase();
        const isReadingByText = /đọc\s*hiểu|ngữ\s*liệu/.test(unitLower);
        const isWritingByText = /viết|nghị\s*luận|nlxh|nlvh/.test(unitLower);
        if (isReadingByText && !isWritingByText) {
          sharedGroup = 'van-doc-hieu';
        } else if (!unitLower.trim() && qNum <= 4 && total >= 5) {
          sharedGroup = 'van-doc-hieu';
        }
      } else if (subject === 'Tiếng Anh' && partKey === 'multiple_choice') {
        const unitText = `${specSlot?.unitName || ''} ${specSlot?.yccd || ''}`;
        if (/đọc\s*hiểu|reading|cloze|điền\s*từ|điền\s*khuyết|đoạn\s*văn/i.test(unitText)) {
          sharedGroup = `en-passage-${(specSlot?.unitName || 'reading').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`;
        }
      }

      partJobs.push({
        id: `${partKey}-${qNum}`,
        code,
        part: partKey,
        questionNumber: qNum,
        totalInSection: total,
        points: pts,
        cognitiveLevel: cog,
        chapterName: specSlot?.chapterName || '',
        unitName: specSlot?.unitName || '',
        yccd: specSlot?.yccd || '',
        ...(specSlot?.tfLevelBreakdown ? { tfLevelBreakdown: specSlot.tfLevelBreakdown } : {}),
        sectionInstruction: sec.section_instruction || '',
        ...(sharedGroup ? { sharedPassageGroup: sharedGroup } : {}),
      });
    }

    // Gán vai trò create / reuse cho các câu chung ngữ liệu (tối đa 6 câu/nhóm cho Tiếng Anh)
    const seenGroupCounts = new Map<string, number>();
    for (const j of partJobs) {
      if (!j.sharedPassageGroup) continue;
      const curCount = seenGroupCounts.get(j.sharedPassageGroup) || 0;
      const subIdx = Math.floor(curCount / 6);
      const effectiveGroup = subIdx > 0 ? `${j.sharedPassageGroup}-${subIdx + 1}` : j.sharedPassageGroup;
      j.sharedPassageGroup = effectiveGroup;
      j.sharedPassageRole = curCount % 6 === 0 ? 'create' : 'reuse';
      seenGroupCounts.set(j.sharedPassageGroup, curCount + 1);
      // Update raw base count too
      if (subIdx > 0) {
        const baseGroup = effectiveGroup.replace(/-\d+$/, '');
        seenGroupCounts.set(baseGroup, curCount + 1);
      }
    }

    jobs.push(...partJobs);
  }

  return jobs;
}

function getMatrixBatchSize(part: QuestionPart, _subject: ExamSubject): number {
  if (part === 'multiple_choice') return 5;
  if (part === 'true_false') return 4;
  // Phần Trả lời ngắn (TLN1, TLN2...) và Tự luận (TL1, TL2...) BẮT BUỘC sinh từng câu riêng lẻ (1 câu/lượt)
  if (part === 'short_answer' || part === 'essay') return 1;
  return 1;
}

function buildMatrixBatches(
  jobs: MatrixQuestionJob[],
  subject: ExamSubject
): MatrixSlotBatch[] {
  const batches: MatrixSlotBatch[] = [];
  let currentSlots: MatrixQuestionJob[] = [];

  const flushBatch = () => {
    if (currentSlots.length === 0) return;
    const first = currentSlots[0];
    const last = currentSlots[currentSlots.length - 1];
    batches.push({
      id: `${first.part}-${first.questionNumber}-${last.questionNumber}`,
      part: first.part,
      slots: currentSlots,
      totalInSection: first.totalInSection,
      sectionInstruction: first.sectionInstruction,
      rangeLabel: currentSlots.length === 1 ? first.code : `${first.code}–${last.code}`,
    });
    currentSlots = [];
  };

  for (const job of jobs) {
    if (currentSlots.length === 0) {
      currentSlots.push(job);
      continue;
    }

    const head = currentSlots[0];
    const samePart = head.part === job.part;
    const headGroup = head.sharedPassageGroup || '';
    const jobGroup = job.sharedPassageGroup || '';
    const sameGroup = headGroup === jobGroup;
    const isSingleItemPart = job.part === 'short_answer' || job.part === 'essay';
    const maxLen = isSingleItemPart ? 1 : jobGroup ? 6 : getMatrixBatchSize(job.part, subject);

    if (samePart && sameGroup && currentSlots.length < maxLen) {
      currentSlots.push(job);
    } else {
      flushBatch();
      currentSlots.push(job);
    }
  }

  flushBatch();
  return batches;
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

  const [queuedFiles, setQueuedFiles] = useState<QueuedExamFile[]>([]);
  const queuedFilesRef = useRef<QueuedExamFile[]>([]);
  queuedFilesRef.current = queuedFiles;
  const [isDragOverUpload, setIsDragOverUpload] = useState(false);
  const [uploadActionMode, setUploadActionMode] = useState<
    'extract_with_answers' | 'extract_and_solve' | 'generate_similar'
  >('extract_with_answers');
  const [parseMode, setParseMode] = useState<ExamParseMode>('extract_with_answers');
  const [solveScope, setSolveScope] = useState<ExamSolveScope>('essay_and_vdc');
  const [fileSourceHint, setFileSourceHint] = useState<DocumentSourceHint>('printed');
  const [similarFileVariantCount, setSimilarFileVariantCount] = useState<number>(1);
  const [fileCustomDescription, setFileCustomDescription] = useState<string>('');
  const [parseSummary, setParseSummary] = useState<{
    fileCount: number;
    totalCount: number;
    handwrittenRebuiltCount: number;
    skippedDeepSolve: boolean;
    modelUsed: string;
    mode: ExamParseMode;
    processedFiles: string[];
    warnings: string[];
    generatedSimilarCount?: number;
  } | null>(null);
  const [sourcePages, setSourcePages] = useState<RenderedExamPage[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      queuedFilesRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  // Matrix / Prompt AI Exam Generation state
  const [matrixTitle, setMatrixTitle] = useState('');
  const [matrixPrompt, setMatrixPrompt] = useState('');
  const [matrixFile, setMatrixFile] = useState<File | null>(null);
  const matrixFileRef = useRef<File | null>(null);
  matrixFileRef.current = matrixFile;
  const [matrixPdfTotalPages, setMatrixPdfTotalPages] = useState<number | undefined>(undefined);
  const [matrixPdfInspecting, setMatrixPdfInspecting] = useState(false);
  const [matrixPdfInspectError, setMatrixPdfInspectError] = useState<string | undefined>(undefined);
  const [matrixPdfPageRange, setMatrixPdfPageRange] = useState<string>('');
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
    currentCode?: string;
    activeCodes?: string[];
    slots?: Array<{
      id: string;
      code: string;
      part: QuestionPart;
      questionNumber: number;
      level: CognitiveLevel;
    }>;
    slotStates?: Record<string, MatrixSlotAuditState>;
  } | null>(null);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrixCheckpoint, setMatrixCheckpoint] = useState<MatrixCheckpointState | null>(null);
  const [generatedModelInfo, setGeneratedModelInfo] = useState<string | null>(null);
  const matrixAbortRef = useRef<AbortController | null>(null);
  const matrixStopRequestedRef = useRef<boolean>(false);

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
  const [similarSourceExam, setSimilarSourceExam] = useState<ExamRecord | null>(null);
  const [preparingSimilar, setPreparingSimilar] = useState(false);
  const [lastSimilarCreated, setLastSimilarCreated] = useState<{
    sourceId: string;
    created: GeneratedSimilarExamSummary[];
  } | null>(null);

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
      Array.isArray(saved.jobs) &&
      saved.nextJobIndex < saved.jobs.length &&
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

  const handlePatchQueuedFile = (fileId: string, patch: Partial<QueuedExamFile>) => {
    setQueuedFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, ...patch } : f))
    );
  };

  const handleAddFilesToQueue = (filesInput: FileList | File[]) => {
    const list = Array.from(filesInput || []);
    if (list.length === 0) return;
    const mapped = list.map(classifyExamUploadFile);
    setQueuedFiles((prev) => [...prev, ...mapped]);
    inspectQueuedPdfFilesMetadata(mapped, handlePatchQueuedFile);
    setParseError(null);
    setParseSummary(null);
  };

  const handleMoveQueuedFile = (index: number, delta: -1 | 1) => {
    setQueuedFiles((prev) => {
      const target = index + delta;
      if (index < 0 || index >= prev.length || target < 0 || target >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveQueuedFile = (id: string) => {
    setQueuedFiles((prev) => {
      const removed = prev.find((f) => f.id === id);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleClearQueuedFiles = () => {
    setQueuedFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
    setParseError(null);
    setParseSummary(null);
  };

  const handleParseQueuedFiles = async () => {
    if (queuedFiles.length === 0) {
      setParseError('Vui lòng chọn hoặc kéo thả ít nhất 1 file/ảnh đề thi.');
      return;
    }

    const pdfRangeError = getQueuedPdfRangeValidationError(queuedFiles);
    if (pdfRangeError) {
      setParseError(pdfRangeError);
      return;
    }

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

    setParsing(true);
    setParsingStatus(`Đang chuẩn bị ${queuedFiles.length} tệp đính kèm...`);
    setParseError(null);
    setParseSummary(null);
    setSavedExamId(null);
    setSaveMessage(null);
    setEditingExamId(null);
    setLastSimilarCreated(null);

    try {
      const savedKeys = getSavedGeminiKeys(teacherSession?.teacherId);
      const availableKeyCount = Math.max(
        savedKeys.length,
        teacherSession?.geminiKeysCount || 0,
        inlineOrLocalKey ? 1 : 0,
        1
      );

      if (uploadActionMode === 'generate_similar') {
        const result = await runQueuedExamFilesParse({
          queuedFiles,
          subject: selectedSubject,
          parseMode: 'extract_with_answers',
          solveScope,
          documentSourceHint: fileSourceHint,
          skipMissingSolve: true,
          customInstruction: fileCustomDescription.trim() || undefined,
          savedKey: inlineOrLocalKey,
          availableKeyCount,
          onStatus: (msg) => setParsingStatus(`Bước 1/2 (Đọc đề gốc): ${msg}`),
          onProgress: (p) => {
            if (p.totalPages > 0 && p.message) {
              setParsingStatus(`Bước 1/2 (Đọc đề gốc): ${p.message} (${p.percent}%)`);
            }
          },
          onNeedGeminiKey: (msg) => openGeminiKeyModal(msg),
        });

        const sourceExam = result.exam;
        const count = Math.max(1, Math.min(5, similarFileVariantCount));
        const existingTitles = existingExams.map((ex) => ex.title);
        const tpl = parseSimilarTitleTemplate(sourceExam.title, existingTitles);
        const targetTitles =
          count === 1
            ? [
                existingTitles.some(
                  (t) => t.toLowerCase() === `${sourceExam.title} (tương tự)`.toLowerCase()
                )
                  ? buildSimilarExamTitles({
                      prefix: tpl.prefix,
                      startNumber: tpl.startNumber,
                      padLength: tpl.padLength,
                      count: 1,
                      existingTitles,
                    })[0]
                  : `${sourceExam.title} (Tương tự)`,
              ]
            : buildSimilarExamTitles({
                prefix: tpl.prefix,
                startNumber: tpl.startNumber,
                padLength: tpl.padLength,
                count,
                existingTitles,
              });

        const generatedVariants: Array<{ exam: ParsedExamData; modelUsed: string }> = [];
        const avoidTopics: string[] = [];

        for (let vIdx = 0; vIdx < count; vIdx += 1) {
          const variant = await generateSimilarExamVariantClient({
            sourceExam,
            targetTitle: targetTitles[vIdx] || `${sourceExam.title} (Tương tự ${vIdx + 1})`,
            variantIndex: vIdx + 1,
            totalVariants: count,
            variationMode: 'numbers_and_expressions',
            solveScope,
            customInstruction: fileCustomDescription,
            geminiApiKey: inlineOrLocalKey,
            avoidTopics,
            onProgress: (p) => {
              setParsingStatus(
                `Bước 2/2 (Sinh đề tương tự - đổi số liệu): ${p.message} (${p.percent}%)`
              );
            },
          });
          generatedVariants.push(variant);
        }

        setSourcePages(result.sourcePages);
        setGeneratedModelInfo(null);

        const primaryVariant = generatedVariants[0];
        if (count === 1) {
          setExamData(primaryVariant.exam);
          setParseSummary({
            ...result.summary,
            modelUsed: primaryVariant.modelUsed,
            generatedSimilarCount: 1,
          });
          setSaveMessage({
            type: 'success',
            text: `Đã đọc file gốc (${result.summary.totalCount} câu) và sinh 1 đề tương tự mới (thay số liệu, giữ cấu trúc & mức độ).`,
          });
        } else {
          const sourceFilename = result.summary.processedFiles.join(', ') || null;
          const savedSource = await saveExamWithQuestions(db, {
            editingExamId: null,
            examData: {
              ...sourceExam,
              subject: normalizeExamSubject(
                sourceExam.subject || selectedSubject,
                `${sourceExam.title} ${sourceExam.description}`
              ),
            },
            sourceFilename,
          });
          const savedSummaries: GeneratedSimilarExamSummary[] = [];
          for (const item of generatedVariants) {
            const savedVar = await saveExamWithQuestions(db, {
              editingExamId: null,
              examData: {
                ...item.exam,
                subject: normalizeExamSubject(
                  item.exam.subject || selectedSubject,
                  `${item.exam.title} ${item.exam.description}`
                ),
              },
              sourceFilename: sourceFilename
                ? `Tương tự file gốc (${sourceFilename})`
                : 'Tương tự file gốc',
            });
            savedSummaries.push({
              examId: savedVar.examId,
              title: item.exam.title,
              questionCount: savedVar.questionCount,
              modelUsed: item.modelUsed,
            });
          }

          await loadExistingExams();
          setExamData(primaryVariant.exam);
          if (savedSummaries[0]) {
            setSavedExamId(savedSummaries[0].examId);
            setEditingExamId(savedSummaries[0].examId);
          }
          setLastSimilarCreated({
            sourceId: savedSource.examId,
            created: savedSummaries,
          });
          setParseSummary({
            ...result.summary,
            modelUsed: generatedVariants[generatedVariants.length - 1].modelUsed,
            generatedSimilarCount: count,
          });
          setSaveMessage({
            type: 'success',
            text: `Đã lưu đề gốc và sinh thành công ${count} đề tương tự (khác số liệu). Bạn có thể bấm nút bên dưới để giao tất cả vào 1 link ngay.`,
          });
        }
        return;
      }

      const result = await runQueuedExamFilesParse({
        queuedFiles,
        subject: selectedSubject,
        parseMode,
        solveScope,
        documentSourceHint: fileSourceHint,
        skipMissingSolve: false,
        customInstruction: fileCustomDescription.trim() || undefined,
        savedKey: inlineOrLocalKey,
        availableKeyCount,
        onStatus: setParsingStatus,
        onProgress: (p) => {
          if (p.totalPages > 0 && p.message) {
            setParsingStatus(`${p.message} (${p.percent}%)`);
          }
        },
        onPartialExam: ({ exam: partialExam, summary: partialSummary }) => {
          setExamData(partialExam);
          setParseSummary(partialSummary);
          setGeneratedModelInfo(null);
        },
        onNeedGeminiKey: (msg) => openGeminiKeyModal(msg),
      });

      setSourcePages(result.sourcePages);
      setParseSummary(result.summary);
      setExamData(result.exam);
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
    doFetch: (attempt: number) => Promise<Response>,
    retryNotice: string,
    signal?: AbortSignal
  ): Promise<T> => {
    const waitWithAbort = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const timer = window.setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });

    // Tự động thử lại nhẹ tối đa 1 lần khi 429/503/504 tạm thời (tránh bắn dồn request gây nghẽn thêm)
    const retryDelays = [1500];
    let lastPayload: T = {} as T;
    let lastStatus = 0;

    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      try {
        const response = await doFetch(attempt);
        lastStatus = response.status;
        const payload = await parseMatrixJsonResponse<T>(response);
        lastPayload = payload;

        if (response.ok) {
          return payload;
        }

        const isTransientHttp =
          response.status === 429 ||
          response.status === 503 ||
          response.status === 502 ||
          response.status === 504;
        const dailyExhausted = isDailyQuotaExhaustedError({
          message: payload.error,
          code: payload.code,
        });

        if (isTransientHttp && !dailyExhausted && attempt < retryDelays.length) {
          setMatrixStatus(
            `${retryNotice} (thử lại lần ${attempt + 1}/${retryDelays.length} sau ${Math.round(retryDelays[attempt] / 1000)}s)...`
          );
          await waitWithAbort(retryDelays[attempt]);
          continue;
        }

        const cleanErr = sanitizeFriendlyErrorMessage(
          { message: payload.error, status: response.status, code: payload.code },
          `Không thể sinh đề thi từ ma trận (HTTP ${response.status}).`
        );
        if (dailyExhausted) {
          openGeminiKeyModal(cleanErr);
        }
        throw new Error(cleanErr);
      } catch (err) {
        const isAbort =
          signal?.aborted ||
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError');
        if (isAbort) {
          throw err;
        }
        const isTransientNetwork =
          err instanceof TypeError ||
          (err instanceof Error &&
            /timeout|failed to fetch|network|econn|unavailable|high demand|overloaded|deadline|tạm hết hạn mức|quá tải|429|503|504/i.test(
              err.message
            ) &&
            !isDailyQuotaExhaustedError({ message: err.message }));
        if (isTransientNetwork && attempt < retryDelays.length) {
          setMatrixStatus(
            `${retryNotice} (đang đổi key / thử lại lần ${attempt + 1}/${retryDelays.length} sau ${Math.round(retryDelays[attempt] / 1000)}s)...`
          );
          await waitWithAbort(retryDelays[attempt]);
          continue;
        }
        throw err;
      }
    }

    const fallbackErr = sanitizeFriendlyErrorMessage(
      { message: lastPayload.error, status: lastStatus || 503, code: lastPayload.code },
      `Không thể sinh đề thi từ ma trận (HTTP ${lastStatus || 503}).`
    );
    throw new Error(fallbackErr);
  };

  const handleStopMatrixGeneration = () => {
    matrixStopRequestedRef.current = true;
    matrixAbortRef.current?.abort();
  };

  const runBatchMatrixPipeline = async (
    initialState: MatrixCheckpointState,
    savedKey: string,
    forceResumeNow = false
  ) => {
    const { jobs } = initialState;
    const effectiveSubject = initialState.subject || selectedSubject;
    const hasPrebuiltBatches =
      Array.isArray(initialState.batches) && initialState.batches.length > 0;
    const batches = hasPrebuiltBatches
      ? initialState.batches!
      : buildMatrixBatches(jobs, effectiveSubject);
    const resolvedStartBatchIndex = hasPrebuiltBatches
      ? Math.max(0, Math.min(batches.length, initialState.nextBatchIndex ?? 0))
      : (() => {
          const idx = batches.findIndex((b) =>
            b.slots.some((s) => !initialState.slotStates[s.id])
          );
          return idx === -1 ? batches.length : idx;
        })();

    const totalCount = Math.max(1, jobs.length);
    let currentExam = initialState.accumulatedExam;
    const completedLabels = [...initialState.completedLabels];
    const slotStates: Record<string, MatrixSlotAuditState> = { ...initialState.slotStates };
    const activePassages: Record<string, { id: string; title?: string; text: string }> = {
      ...(initialState.activePassages || {}),
    };
    let generatedTopics = collectExamTopicSnippets(currentExam, 28);
    let lastModelUsed = initialState.lastModelUsed || 'gemini-2.5-flash-lite';
    let currentBatchIdx = resolvedStartBatchIndex;
    let currentJobIdx = batches
      .slice(0, resolvedStartBatchIndex)
      .reduce((sum, batch) => sum + batch.slots.length, 0);

    const slotsMeta = jobs.map((j) => ({
      id: j.id,
      code: j.code,
      part: j.part,
      questionNumber: j.questionNumber,
      level: j.cognitiveLevel,
    }));

    const controller = new AbortController();
    matrixAbortRef.current = controller;
    matrixStopRequestedRef.current = false;

    setGeneratingMatrix(true);
    setMatrixCheckpoint(null);
    setMatrixError(null);
    setSourcePages([]);
    setExamData({ ...currentExam });

    try {
      for (let b = resolvedStartBatchIndex; b < batches.length; b += 1) {
        if (matrixStopRequestedRef.current || controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        currentBatchIdx = b;
        const batch = batches[b];
        const slotsBefore = batches
          .slice(0, b)
          .reduce((sum, item) => sum + item.slots.length, 0);
        currentJobIdx = slotsBefore;

        const batchStartPos = slotsBefore + 1;
        const batchEndPos = Math.min(totalCount, slotsBefore + batch.slots.length);
        const unitPreview = Array.from(
          new Set(batch.slots.map((s) => s.unitName).filter(Boolean))
        )
          .slice(0, 2)
          .join(' / ');
        const levelTags = Array.from(
          new Set(batch.slots.map((s) => s.cognitiveLevel))
        ).join('-');

        const isSingleBatch = batch.slots.length === 1;
        const singleSlot = batch.slots[0];
        setMatrixStatus(
          isSingleBatch && singleSlot
            ? `Đang tạo từng câu ${singleSlot.code} (${batchEndPos}/${totalCount})${unitPreview ? ` — ${unitPreview}` : ''} · [${levelTags}] (giải từng bước & kiểm chứng đáp án độc lập)...`
            : `Đang tạo cụm ${batch.rangeLabel} (${batchStartPos}–${batchEndPos}/${totalCount})${unitPreview ? ` — ${unitPreview}` : ''} · [${levelTags}] (kiểm chứng ma trận & đáp án độc lập)...`
        );
        setMatrixProgress({
          currentStep: Math.min(totalCount, slotsBefore),
          totalSteps: totalCount,
          percent: Math.min(97, Math.max(6, Math.round((slotsBefore / totalCount) * 90) + 6)),
          completedLabels: [...completedLabels],
          currentCode: batch.slots[0]?.code,
          activeCodes: batch.slots.map((s) => s.code),
          slots: slotsMeta,
          slotStates: { ...slotStates },
        });

        const reuseSlot = batch.slots.find(
          (s) =>
            s.sharedPassageRole === 'reuse' &&
            s.sharedPassageGroup &&
            !batch.slots.some(
              (other) =>
                other.sharedPassageGroup === s.sharedPassageGroup &&
                other.sharedPassageRole === 'create'
            )
        );
        const existingSharedPassage =
          reuseSlot?.sharedPassageGroup ? activePassages[reuseSlot.sharedPassageGroup] : undefined;

        const batchPayload = await callMatrixWithOverloadRetry<{
          part?: QuestionPart;
          questions?: Array<
            ParsedExamData[QuestionPart][number] & {
              shared_passage_id?: string;
              shared_passage_title?: string;
              shared_passage?: string;
            }
          >;
          audits?: Array<{ status?: MatrixSlotAuditState }>;
          modelUsed?: string;
          auditModelUsed?: string;
          error?: string;
          code?: string;
        }>(
          (attempt) =>
            fetch('/api/exams/generate-from-matrix', {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'Content-Type': 'application/json',
                ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
              },
              body: JSON.stringify({
                mode: 'batch_pipeline',
                subject: effectiveSubject || currentExam.subject || selectedSubject,
                part: batch.part,
                slots: batch.slots.map((s) => ({
                  slotCode: s.code,
                  questionNumber: s.questionNumber,
                  points: s.points,
                  cognitiveLevel: s.cognitiveLevel,
                  chapterName: s.chapterName,
                  unitName: s.unitName,
                  yccd: s.yccd,
                  tfLevelBreakdown: s.tfLevelBreakdown,
                  sharedPassageGroup: s.sharedPassageGroup,
                  sharedPassageRole: s.sharedPassageRole,
                })),
                totalInSection: batch.totalInSection,
                examTitle: currentExam.title,
                examDescription: currentExam.description,
                matrixSummary: initialState.matrixSummary,
                sectionInstruction: batch.sectionInstruction,
                promptText: initialState.promptText,
                extractedMatrixText: initialState.extractedMatrixText,
                avoidTopics: generatedTopics.slice(-26),
                ...(existingSharedPassage ? { existingSharedPassage } : {}),
                auditMode: 'blind_ai',
                resumeNow: Boolean((forceResumeNow && b === resolvedStartBatchIndex) || attempt > 0),
                geminiApiKey: savedKey || undefined,
              }),
            }),
          isSingleBatch && singleSlot
            ? `Đang xoay vòng Key & thử lại câu ${singleSlot.code}`
            : `Đang xoay vòng Key & thử lại cụm ${batch.rangeLabel}`,
          controller.signal
        );

        const returnedQuestions = Array.isArray(batchPayload.questions)
          ? batchPayload.questions
          : [];
        if (returnedQuestions.length === 0) {
          throw new Error(`AI chưa trả về dữ liệu cho cụm ${batch.rangeLabel}.`);
        }

        const savedBatchQuestions: Array<
          ParsedExamData[QuestionPart][number] & {
            shared_passage_id?: string;
            shared_passage_title?: string;
            shared_passage?: string;
          }
        > = [];

        batch.slots.forEach((slot, idx) => {
          const savedQuestion = returnedQuestions[idx];
          if (!savedQuestion) return;

          if (
            slot.sharedPassageRole === 'create' &&
            slot.sharedPassageGroup &&
            savedQuestion.shared_passage &&
            savedQuestion.shared_passage.trim()
          ) {
            activePassages[slot.sharedPassageGroup] = {
              id: savedQuestion.shared_passage_id || slot.sharedPassageGroup,
              ...(savedQuestion.shared_passage_title
                ? { title: savedQuestion.shared_passage_title }
                : {}),
              text: savedQuestion.shared_passage.trim(),
            };
          }

          savedBatchQuestions.push(savedQuestion);
          const auditStatus: MatrixSlotAuditState =
            batchPayload.audits?.[idx]?.status || savedQuestion.audit?.status || 'verified';
          slotStates[slot.id] = auditStatus;

          const slotTag =
            auditStatus === 'adjusted'
              ? `${slot.code} (✓ tự sửa)`
              : auditStatus === 'warning'
              ? `${slot.code} (⚠ rà soát)`
              : `${slot.code} ✓`;
          completedLabels.push(slotTag);
        });

        currentExam = appendPartQuestionsImmutable(currentExam, batch.part, savedBatchQuestions);
        if (batchPayload.auditModelUsed || batchPayload.modelUsed) {
          lastModelUsed = [batchPayload.modelUsed, batchPayload.auditModelUsed]
            .filter(Boolean)
            .join(' + Kiểm duyệt ');
        }

        generatedTopics = collectExamTopicSnippets(currentExam, 28);
        setExamData({ ...currentExam });

        const completedAfterBatch = Math.min(totalCount, slotsBefore + savedBatchQuestions.length);
        const nextCheckpoint: MatrixCheckpointState = {
          ...initialState,
          batches,
          nextBatchIndex: b + 1,
          nextJobIndex: completedAfterBatch,
          accumulatedExam: currentExam,
          slotStates: { ...slotStates },
          completedLabels: [...completedLabels],
          generatedTopics,
          activePassages: { ...activePassages },
          lastModelUsed,
          stoppedByUser: false,
          errorDetail: null,
        };
        saveSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY, nextCheckpoint);

        setMatrixProgress({
          currentStep: completedAfterBatch,
          totalSteps: totalCount,
          percent: Math.min(99, Math.round((completedAfterBatch / totalCount) * 100)),
          completedLabels: [...completedLabels],
          currentCode: batch.slots[batch.slots.length - 1]?.code,
          slots: slotsMeta,
          slotStates: { ...slotStates },
        });

        if (b < batches.length - 1) {
          const nextBatch = batches[b + 1];
          const isSingleTurn = batch.slots.length === 1 || nextBatch.slots.length === 1;
          // Giãn nhịp hợp lý giữa các lượt gọi liên tiếp (đặc biệt khi sinh từng câu TLN/TL) để tránh chạm ngưỡng RPM
          await new Promise((resolve) => setTimeout(resolve, isSingleTurn ? 550 : 250));
        }
      }

      clearSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY);
      setMatrixCheckpoint(null);
      setMatrixProgress({
        currentStep: totalCount,
        totalSteps: totalCount,
        percent: 100,
        completedLabels: [...completedLabels],
        slots: slotsMeta,
        slotStates: { ...slotStates },
      });
      setGeneratedModelInfo(lastModelUsed);
    } catch (err) {
      const isAbort =
        matrixStopRequestedRef.current ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      const completedCount = countParsedExamQuestions(currentExam);

      if (isAbort) {
        if (completedCount > 0 && currentBatchIdx < batches.length) {
          const stoppedCheckpoint: MatrixCheckpointState = {
            ...initialState,
            batches,
            nextBatchIndex: currentBatchIdx,
            nextJobIndex: currentJobIdx,
            accumulatedExam: currentExam,
            slotStates: { ...slotStates },
            completedLabels: [...completedLabels],
            generatedTopics,
            activePassages: { ...activePassages },
            lastModelUsed,
            stoppedByUser: true,
            errorDetail: null,
          };
          saveSessionCheckpoint(MATRIX_CHECKPOINT_STORAGE_KEY, stoppedCheckpoint);
          setMatrixCheckpoint(stoppedCheckpoint);
          setExamData({ ...currentExam });
        }
        setMatrixError(null);
        return;
      }

      const errMsg = sanitizeFriendlyErrorMessage(err, 'Lỗi kết nối tới Gemini API.');
      if (shouldActivateCheckpoint(completedCount, initialState.totalCount, currentJobIdx)) {
        const pausedCheckpoint: MatrixCheckpointState = {
          ...initialState,
          batches,
          nextBatchIndex: currentBatchIdx,
          nextJobIndex: currentJobIdx,
          accumulatedExam: currentExam,
          slotStates: { ...slotStates },
          completedLabels: [...completedLabels],
          generatedTopics,
          activePassages: { ...activePassages },
          lastModelUsed,
          stoppedByUser: false,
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
      matrixAbortRef.current = null;
      matrixStopRequestedRef.current = false;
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
      question_slots?: MatrixQuestionSpecSlot[];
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

    if (matrixFile) {
      const mExt = (matrixFile.name.split('.').pop() || '').toLowerCase();
      const mIsPdf = mExt === 'pdf' || matrixFile.type === 'application/pdf';
      if (mIsPdf && matrixPdfPageRange.trim()) {
        const rangeRes = parsePdfPageRangeInput(
          matrixPdfPageRange,
          matrixPdfTotalPages ?? null
        );
        if (!rangeRes.isValid) {
          setMatrixError(`Tệp ma trận "${matrixFile.name}": ${rangeRes.error}`);
          return;
        }
      }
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
    setMatrixStatus('Đang phân tích cấu trúc & danh sách câu hỏi theo Ma trận / Đặc tả...');
    setMatrixProgress({
      currentStep: 0,
      totalSteps: 1,
      percent: 4,
      completedLabels: [],
    });
    setMatrixError(null);
    setGeneratedModelInfo(null);
    setSavedExamId(null);
    setSaveMessage(null);
    setEditingExamId(null);
    setParseSummary(null);

    try {
      let matrixPages: RenderedExamPage[] = [];
      if (matrixFile) {
        const ext = (matrixFile.name.split('.').pop() || '').toLowerCase();
        const isPdf = ext === 'pdf' || matrixFile.type === 'application/pdf';
        const trimmedRange = matrixPdfPageRange.trim();
        if (isPdf && (matrixFile.size > 4.0 * 1024 * 1024 || Boolean(trimmedRange))) {
          matrixPages = await renderPdfToPages(
            matrixFile,
            (msg) => setMatrixStatus(msg),
            1,
            trimmedRange ? { pageRangeInput: trimmedRange } : undefined
          );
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
            matrixPages.forEach((p) => {
              if (p.uploadFile) formData.append('matrixPages', p.uploadFile);
            });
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

      const jobs = buildSequentialMatrixJobs(plan.sections, selectedSubject);
      if (jobs.length === 0) {
        throw new Error('Ma trận chưa có câu hỏi nào (số câu = 0).');
      }
      const batches = buildMatrixBatches(jobs, selectedSubject);

      const initialExam: ParsedExamData = {
        title: matrixTitle.trim() || plan.title,
        description: plan.description,
        subject: selectedSubject,
        multiple_choice: [],
        true_false: [],
        short_answer: [],
        essay: [],
      };

      await runBatchMatrixPipeline(
        {
          subject: selectedSubject,
          examTitle: initialExam.title,
          examDescription: initialExam.description,
          matrixSummary: plan.matrix_summary,
          promptText: trimmedPrompt,
          extractedMatrixText,
          jobs,
          batches,
          nextJobIndex: 0,
          nextBatchIndex: 0,
          accumulatedExam: initialExam,
          slotStates: {},
          completedLabels: [],
          generatedTopics: [],
          activePassages: {},
          totalCount: jobs.length,
          lastModelUsed: planModelUsed,
        },
        savedKey,
        false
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
    await runBatchMatrixPipeline(matrixCheckpoint, savedKey, true);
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
          (parseSummary?.processedFiles && parseSummary.processedFiles.length > 0
            ? parseSummary.processedFiles.join(', ')
            : undefined) ||
          queuedFiles.find((f) => !f.error)?.name ||
          matrixFile?.name ||
          hsgSourceFilename ||
          (generatedModelInfo ? 'AI-Matrix-Generated' : null),
      });

      setSavedExamId(examId);
      setEditingExamId(examId);
      setLastSimilarCreated(null);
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

  const handleOpenSimilarFromCurrentExam = async () => {
    if (!examData || preparingSimilar || saving) return;

    const totalQuestions =
      examData.multiple_choice.length +
      examData.true_false.length +
      examData.short_answer.length +
      examData.essay.length;

    if (totalQuestions === 0) {
      setSaveMessage({
        type: 'error',
        text: 'Đề thi hiện tại chưa có câu hỏi nào để tạo đề tương tự.',
      });
      return;
    }

    setPreparingSimilar(true);
    setSaveMessage(null);
    setLastSimilarCreated(null);

    try {
      const normalizedExamToSave: ParsedExamData = {
        ...examData,
        subject: normalizeExamSubject(
          examData.subject || selectedSubject,
          `${examData.title} ${examData.description}`
        ),
      };
      const { examId } = await saveExamWithQuestions(db, {
        editingExamId,
        examData: normalizedExamToSave,
        sourceFilename:
          (parseSummary?.processedFiles && parseSummary.processedFiles.length > 0
            ? parseSummary.processedFiles.join(', ')
            : undefined) ||
          queuedFiles.find((f) => !f.error)?.name ||
          matrixFile?.name ||
          hsgSourceFilename ||
          (generatedModelInfo ? 'AI-Matrix-Generated' : null),
      });

      setSavedExamId(examId);
      setEditingExamId(examId);
      const refreshedList = await listExams(db);
      setExistingExams(refreshedList);

      const matchedRecord: ExamRecord =
        refreshedList.find((item) => item.id === examId) || {
          id: examId,
          title: normalizedExamToSave.title,
          description: normalizedExamToSave.description || '',
          subject: normalizedExamToSave.subject,
          total_points: 10,
          source_filename: null,
          created_at: new Date().toISOString(),
        };
      setSimilarSourceExam(matchedRecord);
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể lưu đề gốc để tạo đề tương tự.',
      });
    } finally {
      setPreparingSimilar(false);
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
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
            {/* Tùy chọn gọn 3 chế độ xử lý file */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Chọn chế độ xử lý file
                </p>
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
                  Khuyên dùng Chế độ 1 nếu file đã có đáp án
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => {
                    setUploadActionMode('extract_with_answers');
                    setParseMode('extract_with_answers');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    uploadActionMode === 'extract_with_answers'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } disabled:opacity-60`}
                >
                  <span
                    className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                      uploadActionMode === 'extract_with_answers'
                        ? 'border-emerald-600 bg-emerald-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {uploadActionMode === 'extract_with_answers' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        1. Giữ đề &amp; Đáp án file
                      </span>
                      <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Nhanh 5x
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                      Giữ nguyên câu hỏi, hình vẽ &amp; ghép đáp án sẵn có (chỉ giải bù câu thiếu).
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => {
                    setUploadActionMode('extract_and_solve');
                    setParseMode('extract_and_solve');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    uploadActionMode === 'extract_and_solve'
                      ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } disabled:opacity-60`}
                >
                  <span
                    className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                      uploadActionMode === 'extract_and_solve'
                        ? 'border-blue-600 bg-blue-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {uploadActionMode === 'extract_and_solve' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        2. Giữ đề &amp; AI tự giải
                      </span>
                      <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Đề trắng
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                      Bóc tách nguyên văn đề chưa có đáp án và AI tự giải theo phạm vi chọn.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => setUploadActionMode('generate_similar')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    uploadActionMode === 'generate_similar'
                      ? 'border-indigo-500 bg-indigo-50/75 ring-2 ring-indigo-500/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } disabled:opacity-60`}
                >
                  <span
                    className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                      uploadActionMode === 'generate_similar'
                        ? 'border-indigo-600 bg-indigo-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {uploadActionMode === 'generate_similar' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        3. Ra đề tương tự file gốc
                      </span>
                      <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Đổi số liệu
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                      Giữ đúng cấu trúc, dạng toán &amp; độ khó file gốc nhưng thay mới toàn bộ số liệu.
                    </p>
                  </div>
                </button>
              </div>

              {/* Thanh cấu hình gọn 1 dòng: Phạm vi lời giải, Nguồn file & Số đề tương tự */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/75 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-700">Lời giải khi file thiếu:</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => setSolveScope('essay_and_vdc')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          solveScope === 'essay_and_vdc'
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        TN &amp; Đ/S đáp án · TLN &amp; Tự luận chi tiết
                      </button>
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => setSolveScope('all')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          solveScope === 'all'
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Mọi câu (Chi tiết)
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-700">Nguồn hình:</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => setFileSourceHint('printed')}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          fileSourceHint === 'printed'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Đề in / PDF (Giữ nguyên &amp; màu gốc)
                      </button>
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => setFileSourceHint('handwritten')}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          fileSourceHint === 'handwritten'
                            ? 'bg-amber-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Viết tay
                      </button>
                    </div>
                  </div>
                </div>

                {uploadActionMode === 'generate_similar' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-indigo-900">Số đề tạo ra:</span>
                    <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5">
                      {[1, 2, 3, 4, 5].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          disabled={parsing}
                          onClick={() => setSimilarFileVariantCount(qty)}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                            similarFileVariantCount === qty
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-indigo-700'
                          }`}
                        >
                          {qty} đề
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-blue-700">
                    Giữ nguyên hình/bảng màu gốc &amp; tự giải bù khi file thiếu
                  </span>
                )}
              </div>
            </div>

            <label
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!parsing) setIsDragOverUpload(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!parsing && !isDragOverUpload) setIsDragOverUpload(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOverUpload(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOverUpload(false);
                if (!parsing && e.dataTransfer?.files?.length) {
                  handleAddFilesToQueue(e.dataTransfer.files);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-6 text-center cursor-pointer transition-colors ${
                parsing
                  ? 'border-blue-400 bg-blue-50/40'
                  : isDragOverUpload
                  ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20'
                  : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/30'
              }`}
            >
              {parsing ? (
                <>
                  <Loader2 className="h-9 w-9 animate-spin text-blue-600 mb-2.5" />
                  <p className="text-sm font-bold text-blue-800">
                    {parsingStatus || 'Gemini AI đang xử lý tài liệu...'}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    {uploadActionMode === 'generate_similar'
                      ? 'Đọc chuẩn cấu trúc & hình vẽ từ file gốc, sau đó sinh đề mới thay toàn bộ số liệu.'
                      : 'Hình minh họa được giữ nguyên từ Word hoặc cắt sắc nét từ trang PDF/ảnh gốc.'}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600 mb-2">
                    <FileUp className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    Nhấn để chọn hoặc kéo thả file / ảnh đề thi (.pdf, .docx, .jpg, .png...)
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Hỗ trợ tách hình PDF, giữ công thức Word Equation (OMML) &amp; xử lý ghép nhiều trang ảnh.
                  </p>
                  {queuedFiles.length > 0 && (
                    <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-blue-100/90 px-3 py-0.5 text-[11px] font-semibold text-blue-800">
                      + Đã chọn {queuedFiles.length} tệp/ảnh — có thể chọn thêm để ghép chung
                    </span>
                  )}
                </>
              )}

              <input
                type="file"
                multiple
                accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                disabled={parsing}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleAddFilesToQueue(e.target.files);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>

            {queuedFiles.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-slate-800">
                      Danh sách tệp/ảnh ({queuedFiles.filter((f) => !f.error).length}/{queuedFiles.length} hợp lệ · Tổng{' '}
                      {formatUploadFileSize(queuedFiles.reduce((s, f) => s + f.size, 0))})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={handleClearQueuedFiles}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 disabled:opacity-50 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa tất cả</span>
                    </button>
                    <button
                      type="button"
                      disabled={parsing || queuedFiles.filter((f) => !f.error).length === 0}
                      onClick={handleParseQueuedFiles}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold text-white shadow-sm disabled:opacity-60 transition-colors ${
                        uploadActionMode === 'generate_similar'
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {parsing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : uploadActionMode === 'generate_similar' ? (
                        <Wand2 className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      <span>
                        {parsing
                          ? 'Đang xử lý...'
                          : uploadActionMode === 'generate_similar'
                          ? `Ra ${similarFileVariantCount} đề tương tự từ ${queuedFiles.filter((f) => !f.error).length} tệp/ảnh`
                          : `Tạo đề từ ${queuedFiles.filter((f) => !f.error).length} tệp/ảnh`}
                      </span>
                    </button>
                  </div>
                </div>

                <ul className="space-y-2 max-h-[34rem] overflow-y-auto pr-1">
                  {queuedFiles.map((item, idx) => (
                    <li
                      key={item.id}
                      className={`rounded-xl border px-3 py-2.5 space-y-2 transition-colors ${
                        item.error
                          ? 'border-red-200 bg-red-50/70'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              item.error
                                ? 'bg-red-100 text-red-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {idx + 1}
                          </span>

                          {item.kind === 'image' && item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover bg-white"
                            />
                          ) : (
                            <div
                              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold uppercase ${
                                item.error
                                  ? 'border-red-200 bg-red-100 text-red-700'
                                  : item.kind === 'pdf'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : item.kind === 'docx'
                                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {item.error ? (
                                <AlertCircle className="h-5 w-5" />
                              ) : item.kind === 'image' ? (
                                <ImageIcon className="h-5 w-5" />
                              ) : item.kind === 'pdf' ? (
                                'PDF'
                              ) : item.kind === 'docx' ? (
                                'DOCX'
                              ) : (
                                <FileText className="h-5 w-5" />
                              )}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs sm:text-sm font-semibold text-slate-800">
                              {item.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                              <span>{formatUploadFileSize(item.size)}</span>
                              <span>·</span>
                              <span>
                                {item.kind === 'image'
                                  ? 'Ảnh trang đề'
                                  : item.kind === 'pdf'
                                  ? item.pdfTotalPages
                                    ? `Tài liệu PDF (${item.pdfTotalPages} trang)`
                                    : 'Tài liệu PDF'
                                  : item.kind === 'docx'
                                  ? 'Word (.docx XML)'
                                  : 'Không hợp lệ'}
                              </span>
                            </div>
                            {item.error && (
                              <p className="text-[11px] font-semibold text-red-700 mt-0.5">
                                {item.error}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={parsing || idx === 0}
                            onClick={() => handleMoveQueuedFile(idx, -1)}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            title="Di chuyển lên"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={parsing || idx === queuedFiles.length - 1}
                            onClick={() => handleMoveQueuedFile(idx, 1)}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            title="Di chuyển xuống"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={parsing}
                            onClick={() => handleRemoveQueuedFile(item.id)}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-rose-600 hover:bg-rose-50 hover:border-rose-200 disabled:opacity-35"
                            title="Xóa tệp này"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {item.kind === 'pdf' && !item.error && (
                        <PdfPageRangeControl
                          totalPages={item.pdfTotalPages}
                          inspecting={item.pdfInspecting}
                          inspectError={item.pdfInspectError}
                          value={item.pdfPageRangeInput ?? ''}
                          disabled={parsing}
                          onChange={(nextRange) => {
                            handlePatchQueuedFile(item.id, { pdfPageRangeInput: nextRange });
                            setParseError(null);
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>

                {/* Mô tả / Yêu cầu xử lý riêng (gọn) */}
                <div className="rounded-xl border border-indigo-200 bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="file-custom-description"
                      className="text-xs font-bold text-slate-900"
                    >
                      Mô tả / Yêu cầu thêm cho AI (tùy chọn)
                    </label>
                    {fileCustomDescription.trim().length > 0 && (
                      <button
                        type="button"
                        disabled={parsing}
                        onClick={() => setFileCustomDescription('')}
                        className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 disabled:opacity-50"
                      >
                        Xóa mô tả
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      {
                        label: 'Chỉ giải TN & TLN (VDC)',
                        text: 'Không cần giải chi tiết các câu trắc nghiệm, đúng sai, trả lời ngắn mức nhận biết, thông hiểu, vận dụng; chỉ cần giải chi tiết phần trắc nghiệm và trả lời ngắn mức vận dụng cao (VDC).',
                      },
                      {
                        label: 'Chỉ giải Tự luận & VDC',
                        text: 'Chỉ giải chi tiết phần Tự luận (kèm Rubric) và các câu mức Vận dụng cao (VDC); các câu Nhận biết, Thông hiểu, Vận dụng còn lại chỉ cần chốt đáp án đúng.',
                      },
                      {
                        label: 'Chỉ giải Tự luận',
                        text: 'Các câu trắc nghiệm nhiều lựa chọn, đúng/sai và trả lời ngắn chỉ cần chốt đáp án đúng (không viết lời giải chi tiết); chỉ giải chi tiết phần Tự luận.',
                      },
                      {
                        label: 'Không viết lời giải',
                        text: 'Chỉ trích xuất nguyên văn toàn bộ câu hỏi, hình ảnh và đáp án có sẵn từ file (nếu có), không cần tự giải chi tiết.',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={parsing}
                        onClick={() => setFileCustomDescription(preset.text)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          fileCustomDescription.trim() === preset.text
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                        }`}
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    id="file-custom-description"
                    rows={2}
                    disabled={parsing}
                    value={fileCustomDescription}
                    onChange={(e) => setFileCustomDescription(e.target.value)}
                    placeholder="VD: Chỉ giải chi tiết câu VDC và Tự luận; các câu còn lại chỉ chốt đáp án..."
                    className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={parsing || queuedFiles.filter((f) => !f.error).length === 0}
                      onClick={handleParseQueuedFiles}
                      className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-60 transition-colors shrink-0 ${
                        uploadActionMode === 'generate_similar'
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {parsing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : uploadActionMode === 'generate_similar' ? (
                        <Wand2 className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      <span>
                        {parsing
                          ? 'Đang xử lý...'
                          : uploadActionMode === 'generate_similar'
                          ? `Ra ${similarFileVariantCount} đề tương tự từ ${queuedFiles.filter((f) => !f.error).length} tệp/ảnh`
                          : `Tạo đề từ ${queuedFiles.filter((f) => !f.error).length} tệp/ảnh`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!parsing && !parseError && parseSummary && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      Đã xử lý{' '}
                      <strong className="font-bold">
                        {parseSummary.processedFiles.length > 1
                          ? `${parseSummary.processedFiles.length} tệp (${parseSummary.processedFiles.join(', ')})`
                          : parseSummary.processedFiles[0] || 'đề thi'}
                      </strong>{' '}
                      ({parseSummary.totalCount} câu · <code className="font-mono font-semibold">{parseSummary.modelUsed}</code>):{' '}
                      {parseSummary.generatedSimilarCount && parseSummary.generatedSimilarCount > 0 ? (
                        <>
                          đã tạo <strong className="text-indigo-800">{parseSummary.generatedSimilarCount} đề tương tự</strong> mới (thay đổi toàn bộ số liệu, giữ nguyên cấu trúc &amp; độ khó đề gốc).
                        </>
                      ) : parseSummary.mode === 'extract_with_answers' ? (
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
                      {parseSummary.handwrittenRebuiltCount > 0 && (
                        <>
                          {' '}
                          Đã dựng lại{' '}
                          <strong className="text-emerald-800">
                            {parseSummary.handwrittenRebuiltCount} hình vẽ tay thành hình chuẩn SGK
                          </strong>{' '}
                          (kèm ảnh gốc để đối chiếu trên web trước khi xuất <code>.docx</code>).
                        </>
                      )}
                    </span>
                  </div>
                </div>
                {parseSummary.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                    <p className="font-bold">Một số tệp bị bỏ qua nhưng không ảnh hưởng các tệp hợp lệ khác:</p>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {parseSummary.warnings.map((w, wIdx) => (
                        <li key={wIdx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {parseError && (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Không thể phân tích file đề thi</p>
                    <p className="text-xs mt-0.5 break-words">{parseError}</p>
                    {queuedFiles.length > 0 && (
                      <p className="text-[11px] text-red-700/90 mt-1">
                        Danh sách {queuedFiles.filter((f) => !f.error).length} tệp/ảnh vẫn được giữ nguyên để bạn thử lại ngay không cần tải lại từ đầu.
                      </p>
                    )}
                  </div>
                </div>
                {queuedFiles.some((f) => !f.error) && !parsing && (
                  <button
                    type="button"
                    onClick={handleParseQueuedFiles}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 shadow-sm hover:bg-red-100 transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Thử lại ngay</span>
                  </button>
                )}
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
                    <strong>Sinh đề thi bằng Gemini AI</strong>, hệ thống sẽ chạy quy trình{' '}
                    <strong>Tạo từng câu → Giải chi tiết → Tự kiểm tra</strong>, bám sát 100% số câu,
                    điểm số từng phần, mức độ Biết/Hiểu/Vận dụng/Vận dụng cao và Yêu cầu cần đạt từ bảng đặc tả này.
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
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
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
                          setMatrixPdfPageRange('');
                          setMatrixPdfTotalPages(undefined);
                          setMatrixPdfInspectError(undefined);
                          const fExt = (f.name.split('.').pop() || '').toLowerCase();
                          if (fExt === 'pdf' || f.type === 'application/pdf') {
                            setMatrixPdfInspecting(true);
                            void inspectPdfPageCount(f)
                              .then((count) => {
                                if (matrixFileRef.current === f) {
                                  setMatrixPdfTotalPages(count);
                                  setMatrixPdfInspecting(false);
                                }
                              })
                              .catch(() => {
                                if (matrixFileRef.current === f) {
                                  setMatrixPdfInspecting(false);
                                  setMatrixPdfInspectError(
                                    'Chưa đọc được trước tổng số trang PDF.'
                                  );
                                }
                              });
                          } else {
                            setMatrixPdfInspecting(false);
                          }
                        }
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  {matrixFile && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800">
                      <span>
                        {matrixFile.name} ({Math.max(1, Math.round(matrixFile.size / 1024))} KB
                        {matrixPdfTotalPages ? ` · ${matrixPdfTotalPages} trang` : ''})
                      </span>
                      <button
                        type="button"
                        disabled={generatingMatrix}
                        onClick={() => {
                          setMatrixFile(null);
                          setMatrixPdfTotalPages(undefined);
                          setMatrixPdfInspecting(false);
                          setMatrixPdfInspectError(undefined);
                          setMatrixPdfPageRange('');
                        }}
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

              {matrixFile &&
                ((matrixFile.name.split('.').pop() || '').toLowerCase() === 'pdf' ||
                  matrixFile.type === 'application/pdf') && (
                  <PdfPageRangeControl
                    compact
                    totalPages={matrixPdfTotalPages}
                    inspecting={matrixPdfInspecting}
                    inspectError={matrixPdfInspectError}
                    value={matrixPdfPageRange}
                    disabled={generatingMatrix}
                    onChange={(next) => {
                      setMatrixPdfPageRange(next);
                      setMatrixError(null);
                    }}
                  />
                )}
            </div>

            {generatingMatrix && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/85 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-indigo-950">
                  <div className="flex items-center gap-2.5 font-semibold min-w-0 flex-1">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
                    <span className="truncate sm:whitespace-normal">
                      {matrixStatus || 'Gemini AI đang tạo cụm câu hỏi, giải chi tiết & kiểm chứng nhanh...'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {matrixProgress && (
                      <span className="font-mono text-xs font-bold text-indigo-700">
                        {matrixProgress.percent}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleStopMatrixGeneration}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
                      title="Dừng tạo tiếp và giữ lại toàn bộ các câu đã hoàn thành"
                    >
                      <Square className="h-3 w-3 fill-rose-600 text-rose-600" />
                      <span>Dừng lại</span>
                    </button>
                  </div>
                </div>

                {/* Thanh quy trình 3 bước */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-indigo-800">
                  <span className="rounded-md bg-white border border-indigo-200 px-2 py-0.5">
                    1. Sinh cụm TN/ĐS &amp; từng câu TLN/TL đúng Ma trận
                  </span>
                  <span>→</span>
                  <span className="rounded-md bg-white border border-indigo-200 px-2 py-0.5">
                    2. Đáp án chuẩn &amp; Lời giải gọn rõ
                  </span>
                  <span>→</span>
                  <span className="rounded-md bg-white border border-indigo-200 px-2 py-0.5">
                    3. Kiểm tra nhanh cấu trúc &amp; công thức
                  </span>
                </div>

                {matrixProgress && (
                  <>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${matrixProgress.percent}%` }}
                      />
                    </div>
                    {matrixProgress.slots && matrixProgress.slots.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5 max-h-32 overflow-y-auto">
                        {matrixProgress.slots.map((slot) => {
                          const state = matrixProgress.slotStates?.[slot.id];
                          const isActive =
                            !state &&
                            (matrixProgress.activeCodes && matrixProgress.activeCodes.length > 0
                              ? matrixProgress.activeCodes.includes(slot.code)
                              : matrixProgress.currentCode === slot.code);
                          const chipStyle =
                            state === 'verified'
                              ? 'bg-emerald-100 border-emerald-300 text-emerald-800 hover:bg-emerald-200 cursor-pointer'
                              : state === 'adjusted'
                              ? 'bg-sky-100 border-sky-300 text-sky-900 hover:bg-sky-200 cursor-pointer'
                              : state === 'warning'
                              ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200 cursor-pointer'
                              : isActive
                              ? 'bg-indigo-600 border-indigo-600 text-white animate-pulse'
                              : 'bg-white/80 border-slate-200 text-slate-400';

                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={!state}
                              onClick={() => {
                                const el = document.getElementById(
                                  `question-card-${slot.part}-${slot.questionNumber}`
                                );
                                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }}
                              title={`${slot.code} · Mức ${COGNITIVE_LEVEL_VI[slot.level]}`}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${chipStyle}`}
                            >
                              {state === 'warning' ? (
                                <ShieldAlert className="h-3 w-3 shrink-0" />
                              ) : state ? (
                                <ShieldCheck className="h-3 w-3 shrink-0" />
                              ) : isActive ? (
                                <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                              ) : null}
                              <span>{slot.code}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {generatedModelInfo && !generatingMatrix && !matrixError && !matrixCheckpoint && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      Đã hoàn tất quy trình <strong>Tạo cụm TN/ĐS &amp; từng câu TLN/TL → Đáp án &amp; Lời giải rõ ràng → Kiểm tra nhanh hợp lệ</strong> (
                      <code className="font-mono font-semibold">{generatedModelInfo}</code>). Bạn có thể sửa tay trực tiếp, bấm <strong>Tạo lại câu</strong> hoặc xuất Word (.docx) bên dưới.
                    </span>
                  </div>
                  {matrixProgress?.slotStates && (
                    <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      {Object.values(matrixProgress.slotStates).filter((s) => s !== 'warning').length}/
                      {Object.keys(matrixProgress.slotStates).length} câu đạt kiểm tra hợp lệ
                    </span>
                  )}
                </div>
              </div>
            )}

            {matrixCheckpoint && !generatingMatrix && (
              matrixCheckpoint.stoppedByUser ? (
                <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/90 p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-indigo-950">
                        Đã dừng theo yêu cầu (Hoàn thành {countParsedExamQuestions(matrixCheckpoint.accumulatedExam)}/{matrixCheckpoint.totalCount} câu)
                      </h3>
                      <p className="text-xs text-indigo-900 leading-relaxed">
                        Các câu đã tạo đều đã được giải chi tiết và kiểm duyệt ở bên dưới. Bạn có thể sửa tay, bấm <strong>Tạo lại câu</strong> hoặc tiếp tục ngay từ{' '}
                        <strong>
                          {matrixCheckpoint.batches?.[matrixCheckpoint.nextBatchIndex ?? 0]?.rangeLabel ||
                            matrixCheckpoint.jobs[matrixCheckpoint.nextJobIndex]?.code ||
                            `Câu ${matrixCheckpoint.nextJobIndex + 1}`}
                        </strong>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResumeMatrixCheckpoint}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>
                          Tiếp tục ngay (
                          {matrixCheckpoint.batches?.[matrixCheckpoint.nextBatchIndex ?? 0]?.rangeLabel ||
                            matrixCheckpoint.jobs[matrixCheckpoint.nextJobIndex]?.code ||
                            `Câu ${matrixCheckpoint.nextJobIndex + 1}`}
                          )
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStopAndUseMatrixCheckpoint}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Dùng ngay {countParsedExamQuestions(matrixCheckpoint.accumulatedExam)} câu hiện có</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <GenerationCheckpointPanel
                  completedCount={countParsedExamQuestions(matrixCheckpoint.accumulatedExam)}
                  totalCount={matrixCheckpoint.totalCount}
                  completedLabels={matrixCheckpoint.completedLabels}
                  errorDetail={matrixCheckpoint.errorDetail}
                  actionVerb="tạo"
                  onResume={handleResumeMatrixCheckpoint}
                  onStopAndUseCompleted={handleStopAndUseMatrixCheckpoint}
                />
              )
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

            {(savedExamId || lastSimilarCreated) && (
              <div className="flex flex-wrap items-center gap-2">
                {lastSimilarCreated && lastSimilarCreated.created.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        const first = lastSimilarCreated.created[0];
                        if (!first) return;
                        const list = await listExams(db);
                        setExistingExams(list);
                        const target = list.find((item) => item.id === first.examId);
                        if (target) {
                          await handleLoadExamToEdit(target);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Mở đề tương tự vừa tạo vào trình sửa</span>
                    </button>
                    <Link
                      href={`/admin/exams/assign?examIds=${[
                        lastSimilarCreated.sourceId,
                        ...lastSimilarCreated.created.map((item) => item.examId),
                      ].join(',')}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        Giao đề gốc + {lastSimilarCreated.created.length} đề tương tự vào 1 link
                      </span>
                    </Link>
                  </>
                )}
                {savedExamId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const found = existingExams.find((item) => item.id === savedExamId);
                        if (found) {
                          setLastSimilarCreated(null);
                          setSimilarSourceExam(found);
                        } else {
                          void handleOpenSimilarFromCurrentExam();
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Tạo đề tương tự đề gốc</span>
                    </button>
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
                  </>
                )}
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
            isBatchGenerating={generatingMatrix}
            onCreateSimilar={handleOpenSimilarFromCurrentExam}
            preparingSimilar={preparingSimilar}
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
                    <button
                      type="button"
                      onClick={() => {
                        setLastSimilarCreated(null);
                        setSimilarSourceExam(ex);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Tạo đề tương tự</span>
                    </button>
                    <ExportWordButton examRecord={ex} db={db} size="sm" />
                    <Link
                      href={`/admin/results/${ex.id}`}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Bảng điểm
                    </Link>
                    <Link
                      href={`/admin/exams/assign?examId=${ex.id}`}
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

        <SimilarExamModal
          isOpen={Boolean(similarSourceExam)}
          db={db}
          sourceExam={similarSourceExam}
          existingTitles={existingExams.map((ex) => ex.title)}
          teacherSession={teacherSession}
          defaultVariantCount={1}
          onClose={() => setSimilarSourceExam(null)}
          onPartialSaved={() => {
            void loadExistingExams();
          }}
          onLoadVariant={async (variantExamId) => {
            const list = await listExams(db);
            setExistingExams(list);
            const target = list.find((item) => item.id === variantExamId);
            if (target) {
              setSimilarSourceExam(null);
              await handleLoadExamToEdit(target);
            }
          }}
          onCompleted={async (createdList) => {
            await loadExistingExams();
            if (similarSourceExam && createdList.length > 0) {
              setLastSimilarCreated({
                sourceId: similarSourceExam.id,
                created: createdList,
              });
              setSaveMessage({
                type: 'success',
                text: `Đã tạo thành công ${createdList.length} đề tương tự đề gốc "${similarSourceExam.title}" (khác số liệu & biểu thức).`,
              });
            }
          }}
        />
      </main>
    </div>
  );
}
