'use client';

import React, { useMemo, useState } from 'react';
import {
  Eye,
  Edit3,
  Plus,
  Trash2,
  Save,
  Loader2,
  CheckCircle2,
  ListChecks,
  Crop,
  RefreshCw,
  BrainCircuit,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  Wand2,
  Palette,
  ArrowLeftRight,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { serializeQuestionForAi } from '@/lib/examMapper';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import { analyzeQuestionEditVisualIntent } from '@/lib/questionContent';
import {
  MathRenderer,
  getOptionsGridClass,
  hasQuestionTable,
  renderQuestionContent,
} from './MathRenderer';
import { QuestionFigure } from './QuestionFigure';
import { FigureEditorControl } from './FigureEditorControl';
import { ManualFigureCropModal } from './ManualFigureCropModal';
import {
  RegenerateQuestionModal,
  type RegenerateOptionMode,
} from './RegenerateQuestionModal';
import { ExportWordButton } from './ExportWordButton';
import {
  normalizeExamLabelKey,
  splitExamByLabel,
  summarizeExamGroups,
} from '@/lib/examGroups';
import { groupQuestionsBySharedPassage } from '@/lib/questionContent';
import {
  EXAM_SUBJECTS_LIST,
  normalizeExamSubject,
  subjectUsesPythonCodeExecution,
} from '@/lib/subjects';
import type { RenderedExamPage } from '@/lib/pdfClient';
import type {
  AnswerSource,
  CognitiveLevel,
  EssayQuestionInput,
  FunctionGraphData,
  MultipleChoiceQuestionInput,
  ParsedExamData,
  QuestionAuditMeta,
  ShortAnswerQuestionInput,
  TrueFalseQuestionInput,
  VariationTableData,
} from '@/lib/types';

type ExamPartKey = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

const COGNITIVE_BADGE_CONFIG: Record<
  CognitiveLevel,
  { title: string; className: string }
> = {
  NB: {
    title: 'Mức độ nhận thức: Nhận biết',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  TH: {
    title: 'Mức độ nhận thức: Thông hiểu',
    className: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  VD: {
    title: 'Mức độ nhận thức: Vận dụng',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  VDC: {
    title: 'Mức độ nhận thức: Vận dụng cao',
    className: 'border-rose-200 bg-rose-50 text-rose-700',
  },
};

function renderCognitiveBadge(level?: CognitiveLevel) {
  if (!level || !(level in COGNITIVE_BADGE_CONFIG)) return null;
  const cfg = COGNITIVE_BADGE_CONFIG[level];
  return (
    <span
      title={cfg.title}
      className={`rounded border px-1.5 py-0.5 text-[11px] font-bold tracking-tight ${cfg.className}`}
    >
      {level}
    </span>
  );
}

function renderAnswerSourceBadge(source?: AnswerSource) {
  if (source !== 'file') return null;
  return (
    <span
      title="Đáp án được ghép trực tiếp từ bảng đáp án hoặc đánh dấu trong file gốc"
      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
    >
      <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
      <span>Đáp án từ file gốc</span>
    </span>
  );
}

const COGNITIVE_LEVEL_LABEL_VI: Record<CognitiveLevel, string> = {
  NB: 'Nhận biết',
  TH: 'Thông hiểu',
  VD: 'Vận dụng',
  VDC: 'Vận dụng cao',
};

function renderAuditBadge(
  audit?: QuestionAuditMeta,
  cognitiveLevel?: CognitiveLevel,
  specCode?: string,
  specUnit?: string
) {
  if (!audit && !specCode && !specUnit) return null;

  const badgeTitle = [
    audit?.note || audit?.summary || '',
    specCode ? `Vị trí ma trận: ${specCode}` : '',
    specUnit ? `Đơn vị KT: ${specUnit}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!audit) {
    return (
      <span
        title={badgeTitle}
        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
      >
        <span>{specCode || 'Theo ma trận'}</span>
      </span>
    );
  }

  const levelLabel = COGNITIVE_LEVEL_LABEL_VI[
    audit.cognitive_level_expected || cognitiveLevel || 'TH'
  ];

  const badgeStyle =
    audit.status === 'adjusted'
      ? 'border-sky-200 bg-sky-50 text-sky-800'
      : audit.status === 'warning'
      ? 'border-amber-300 bg-amber-50 text-amber-900'
      : 'border-emerald-200 bg-emerald-50 text-emerald-800';

  const labelText =
    audit.summary ||
    (audit.status === 'adjusted'
      ? `✓ Đã tự sửa & kiểm chứng · Mức: ${levelLabel} · Khớp đặc tả`
      : audit.status === 'warning'
      ? `⚠ Cần rà soát · Mức: ${levelLabel}`
      : `✓ Đã kiểm chứng · Mức: ${levelLabel} · Khớp đặc tả`);

  return (
    <span
      title={badgeTitle || labelText}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyle}`}
    >
      {audit.status === 'warning' ? (
        <ShieldAlert className="h-3 w-3 shrink-0" />
      ) : (
        <ShieldCheck className="h-3 w-3 shrink-0" />
      )}
      <span>{labelText}</span>
    </span>
  );
}

function renderAuditNoteBanner(
  audit?: QuestionAuditMeta,
  specCode?: string,
  specUnit?: string
) {
  const showAuditNote = Boolean(
    audit?.note && (audit.status === 'adjusted' || audit.status === 'warning')
  );
  if (!showAuditNote && !specUnit) return null;
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-[11px] ${
        audit?.status === 'warning'
          ? 'border-amber-200 bg-amber-50/70 text-amber-900'
          : audit?.status === 'adjusted'
          ? 'border-sky-200 bg-sky-50/70 text-sky-900'
          : 'border-slate-200/80 bg-slate-50/70 text-slate-600'
      }`}
    >
      {specUnit && (
        <span className="font-semibold">
          {specCode ? `${specCode} · ` : ''}
          {specUnit}
        </span>
      )}
      {showAuditNote && audit?.note && (
        <span className="italic">
          {audit.status === 'adjusted' ? 'Tự kiểm duyệt & hiệu chỉnh: ' : 'Lưu ý kiểm duyệt: '}
          {audit.note}
        </span>
      )}
    </div>
  );
}

function renderDetailedExplanationPreview(explanation?: string) {
  const clean = (explanation || '').trim();
  if (!clean) return null;
  return (
    <div className="rounded-lg border border-blue-100 bg-blue-50/45 px-3.5 py-2.5 space-y-1">
      <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800">
        Lời giải chi tiết &amp; Đáp án chuẩn
      </p>
      <div className="text-xs sm:text-sm text-slate-800 leading-relaxed">
        <MathRenderer content={clean} />
      </div>
    </div>
  );
}

interface ExamEditorProps {
  exam: ParsedExamData;
  onChange: (updated: ParsedExamData) => void;
  onSave: () => Promise<void>;
  saving: boolean;
  saveLabel?: string;
  sourcePages?: RenderedExamPage[];
  matrixContext?: string;
  showWordExport?: boolean;
  isBatchGenerating?: boolean;
  onCreateSimilar?: () => void;
  preparingSimilar?: boolean;
}

export function ExamEditor({
  exam,
  onChange,
  onSave,
  saving,
  saveLabel = 'Lưu đề thi vào Supabase',
  sourcePages = [],
  matrixContext = '',
  showWordExport = true,
  isBatchGenerating = false,
  onCreateSimilar,
  preparingSimilar = false,
}: ExamEditorProps) {
  const { teacherSession, openGeminiKeyModal } = useSupabase();
  const [previewOnly, setPreviewOnly] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [deepSolvingKey, setDeepSolvingKey] = useState<string | null>(null);
  const [redrawingFigureKey, setRedrawingFigureKey] = useState<string | null>(null);
  const [regenerateTarget, setRegenerateTarget] = useState<{
    part: ExamPartKey;
    index: number;
  } | null>(null);
  const [regenerateNotice, setRegenerateNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [cropTarget, setCropTarget] = useState<{
    part: ExamPartKey;
    index: number;
  } | null>(null);
  const [activeExamGroupKey, setActiveExamGroupKey] = useState<string>('ALL');

  const examGroups = useMemo(() => summarizeExamGroups(exam), [exam]);
  const splitSubExams = useMemo(() => splitExamByLabel(exam), [exam]);
  const effectiveGroupKey = useMemo(() => {
    if (activeExamGroupKey === 'ALL') return 'ALL';
    return examGroups.some((g) => g.key === activeExamGroupKey)
      ? activeExamGroupKey
      : 'ALL';
  }, [activeExamGroupKey, examGroups]);

  const totalPoints = useMemo(() => {
    const mc = exam.multiple_choice.reduce((s, q) => s + (Number(q.points) || 0), 0);
    const tf = exam.true_false.reduce((s, q) => s + (Number(q.points) || 0), 0);
    const sa = exam.short_answer.reduce((s, q) => s + (Number(q.points) || 0), 0);
    const es = exam.essay.reduce((s, q) => s + (Number(q.points) || 0), 0);
    return Math.round((mc + tf + sa + es) * 100) / 100;
  }, [exam]);

  const updateMc = (index: number, patch: Partial<MultipleChoiceQuestionInput>) => {
    const next = [...exam.multiple_choice];
    next[index] = { ...next[index], ...patch };
    onChange({ ...exam, multiple_choice: next });
  };

  const updateTf = (index: number, patch: Partial<TrueFalseQuestionInput>) => {
    const next = [...exam.true_false];
    next[index] = { ...next[index], ...patch };
    onChange({ ...exam, true_false: next });
  };

  const updateSa = (index: number, patch: Partial<ShortAnswerQuestionInput>) => {
    const next = [...exam.short_answer];
    next[index] = { ...next[index], ...patch };
    onChange({ ...exam, short_answer: next });
  };

  const updateEssay = (index: number, patch: Partial<EssayQuestionInput>) => {
    const next = [...exam.essay];
    next[index] = { ...next[index], ...patch };
    onChange({ ...exam, essay: next });
  };

  const patchExamQuestion = (
    part: ExamPartKey,
    index: number,
    patch: Record<string, unknown>
  ) => {
    if (part === 'multiple_choice') {
      updateMc(index, patch as Partial<MultipleChoiceQuestionInput>);
    } else if (part === 'true_false') {
      updateTf(index, patch as Partial<TrueFalseQuestionInput>);
    } else if (part === 'short_answer') {
      updateSa(index, patch as Partial<ShortAnswerQuestionInput>);
    } else {
      updateEssay(index, patch as Partial<EssayQuestionInput>);
    }
  };

  const handleRedrawFigureSgk = async (
    part: ExamPartKey,
    index: number,
    options?: { fromPrompt?: boolean; instruction?: string }
  ) => {
    const key = `${part}-${index}`;
    const targetQ = exam[part][index];
    const sourceRaster = options?.fromPrompt
      ? ''
      : (targetQ?.figure_url || targetQ?.figure_original_url || '').trim();
    const currentSvg = (targetQ?.figure_svg || '').trim();
    if (!targetQ || (!sourceRaster && !options?.fromPrompt) || redrawingFigureKey || isBatchGenerating) {
      return;
    }

    setRedrawingFigureKey(key);
    setRegenerateNotice(null);

    try {
      const savedKey = getSavedGeminiKey(teacherSession?.teacherId).trim();
      const response = await fetch('/api/exams/redraw-figure', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          ...(sourceRaster ? { imageUrl: sourceRaster } : {}),
          ...(options?.fromPrompt && currentSvg ? { currentSvg } : {}),
          ...(options?.instruction ? { instruction: options.instruction } : {}),
          prompt: targetQ.prompt,
          subject:
            exam.subject ||
            normalizeExamSubject(undefined, `${exam.title} ${exam.description}`),
          ...(savedKey ? { geminiApiKey: savedKey } : {}),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        figure_svg?: string;
        variation_table?: VariationTableData;
        function_graph?: FunctionGraphData;
        modelUsed?: string;
        error?: string;
        code?: string;
      };
      if (!response.ok || !data.figure_svg) {
        if (response.status === 400 && data.code === 'MISSING_TEACHER_GEMINI_KEY') {
          openGeminiKeyModal(data.error);
        }
        throw new Error(data.error || 'Không thể dựng lại hình vẽ chuẩn SGK.');
      }

      patchExamQuestion(part, index, {
        figure_handwritten: Boolean(sourceRaster),
        figure_svg: data.figure_svg,
        ...(sourceRaster ? { figure_original_url: sourceRaster } : {}),
        figure_url: undefined,
        variation_table: data.variation_table ?? undefined,
        function_graph: data.function_graph ?? undefined,
      });
      setRegenerateNotice({
        type: 'success',
        text: options?.fromPrompt
          ? `Đã vẽ hình minh họa chuẩn SGK có màu sắc hài hòa (${data.modelUsed || 'gemini-2.5-flash'}) cho ${partLabelMap[part]} — Câu ${index + 1}.`
          : `Đã dựng lại hình vẽ chuẩn SGK (${data.modelUsed || 'gemini-2.5-flash'}) cho ${partLabelMap[part]} — Câu ${index + 1}. Bạn có thể đối chiếu ảnh gốc hoặc bấm Tải Word (.docx) ngay.`,
      });
    } catch (err) {
      setRegenerateNotice({
        type: 'error',
        text: sanitizeFriendlyErrorMessage(
          err,
          'Không thể dựng lại hình chuẩn SGK. Vui lòng thử lại.'
        ),
      });
    } finally {
      setRedrawingFigureKey(null);
    }
  };

  const renderQuestionFigureWithRecrop = (
    part: ExamPartKey,
    index: number,
    q: {
      prompt?: string;
      figure_url?: string;
      figure_svg?: string;
      figure_handwritten?: boolean;
      figure_original_url?: string;
      variation_table?: VariationTableData;
      function_graph?: FunctionGraphData;
    },
    alt: string
  ) => {
    if (
      hasQuestionTable(q.prompt) &&
      !(q.figure_svg || '').trim() &&
      !q.variation_table &&
      !q.function_graph
    ) {
      return null;
    }

    const key = `${part}-${index}`;
    const isRedrawing = redrawingFigureKey === key;
    const hasOriginalRaster = Boolean((q.figure_url || q.figure_original_url || '').trim());

    return (
      <>
        <QuestionFigure
          figureUrl={q.figure_url}
          figureSvg={q.figure_svg}
          figureHandwritten={q.figure_handwritten}
          figureOriginalUrl={q.figure_original_url}
          variationTable={q.variation_table}
          functionGraph={q.function_graph}
          questionPrompt={q.prompt}
          alt={alt}
        />
        {(q.figure_url || q.figure_svg || q.figure_original_url) && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => setCropTarget({ part, index })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/90 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>Cắt lại ảnh</span>
            </button>

            {hasOriginalRaster && (
              <button
                type="button"
                disabled={isRedrawing || isBatchGenerating}
                onClick={() => void handleRedrawFigureSgk(part, index)}
                title="Nhận diện nét vẽ tay và dựng lại thành hình chuẩn SGK"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 transition-colors"
              >
                {isRedrawing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {isRedrawing ? 'Đang dựng hình SGK...' : 'Dựng lại chuẩn SGK (AI)'}
                </span>
              </button>
            )}

            {q.figure_svg && !q.figure_url && (
              <button
                type="button"
                disabled={isRedrawing || isBatchGenerating}
                onClick={() => void handleRedrawFigureSgk(part, index, { fromPrompt: true })}
                title="Làm đẹp lại hình minh họa chuẩn SGK với màu sắc hài hòa bắt mắt"
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/90 px-3 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60 transition-colors"
              >
                {isRedrawing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Palette className="h-3.5 w-3.5" />
                )}
                <span>
                  {isRedrawing ? 'Đang làm đẹp hình...' : 'Làm đẹp màu (AI)'}
                </span>
              </button>
            )}

            {q.figure_svg && !q.figure_url && q.figure_original_url && (
              <button
                type="button"
                onClick={() =>
                  patchExamQuestion(part, index, {
                    figure_url: q.figure_original_url,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Chuyển về ảnh gốc</span>
              </button>
            )}

            {q.figure_svg && q.figure_url && (
              <button
                type="button"
                onClick={() =>
                  patchExamQuestion(part, index, {
                    figure_url: undefined,
                    figure_original_url: q.figure_original_url || q.figure_url,
                    figure_handwritten: true,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Dùng hình SGK đã dựng</span>
              </button>
            )}
          </div>
        )}
      </>
    );
  };

  const partLabelMap: Record<ExamPartKey, string> = {
    multiple_choice: 'Phần I',
    true_false: 'Phần II',
    short_answer: 'Phần III',
    essay: 'Phần IV',
  };

  const postAiQuestionAction = async (
    url: string,
    body: Record<string, unknown>,
    savedKey: string
  ): Promise<{
    question: ParsedExamData[ExamPartKey][number];
    figureOnlyUpdated?: boolean;
    modelUsed?: string;
    usedPythonTool?: boolean;
    verifiedBySecondPass?: boolean;
    discrepancyFixed?: string;
  }> => {
    const doFetch = () =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          ...body,
          geminiApiKey: savedKey || undefined,
        }),
      });

    let response = await doFetch();
    let payload = (await response.json().catch(() => ({}))) as {
      question?: ParsedExamData[ExamPartKey][number];
      figureOnlyUpdated?: boolean;
      modelUsed?: string;
      usedPythonTool?: boolean;
      verifiedBySecondPass?: boolean;
      discrepancyFixed?: string;
      error?: string;
    };

    if ((response.status === 503 || response.status === 429) && !payload.question) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      response = await doFetch();
      payload = (await response.json().catch(() => ({}))) as {
        question?: ParsedExamData[ExamPartKey][number];
        figureOnlyUpdated?: boolean;
        modelUsed?: string;
        usedPythonTool?: boolean;
        verifiedBySecondPass?: boolean;
        discrepancyFixed?: string;
        error?: string;
      };
    }

    if (!response.ok || !payload.question) {
      if (
        response.status === 400 &&
        ((payload as { code?: string }).code === 'MISSING_TEACHER_GEMINI_KEY' ||
          /chưa lưu google gemini api key|gemini api key cá nhân/i.test(payload.error || ''))
      ) {
        openGeminiKeyModal(payload.error);
      }
      throw new Error(payload.error || `Không thể xử lý yêu cầu AI (HTTP ${response.status}).`);
    }

    return {
      question: payload.question,
      figureOnlyUpdated: payload.figureOnlyUpdated,
      modelUsed: payload.modelUsed,
      usedPythonTool: payload.usedPythonTool,
      verifiedBySecondPass: payload.verifiedBySecondPass,
      discrepancyFixed: payload.discrepancyFixed,
    };
  };

  const handleRegenerateQuestion = async (
    part: ExamPartKey,
    index: number,
    options: {
      mode: RegenerateOptionMode;
      customInstruction?: string;
      apiKey?: string;
    }
  ) => {
    const key = `${part}-${index}`;
    const list = exam[part];
    const targetQ = list[index];
    if (!targetQ || regeneratingKey || deepSolvingKey || isBatchGenerating) return;

    setRegenerateTarget(null);
    setRegeneratingKey(key);
    setRegenerateNotice(null);

    try {
      const savedKey = (options.apiKey || getSavedGeminiKey(teacherSession?.teacherId)).trim();
      const avoidTopics = list
        .filter((_, idx) => idx !== index)
        .map((item) => item.prompt.replace(/\s+/g, ' ').trim().slice(0, 100))
        .filter(Boolean)
        .slice(0, 15);

      const { question: replacementRaw, figureOnlyUpdated } = await postAiQuestionAction(
        '/api/exams/regenerate-question',
        {
          part,
          subject: exam.subject || normalizeExamSubject(undefined, `${exam.title} ${exam.description}`),
          mode: options.mode,
          customInstruction: options.customInstruction,
          questionNumber: index + 1,
          totalInSection: list.length,
          points: targetQ.points,
          cognitiveLevel: targetQ.cognitive_level,
          specCode: targetQ.spec_code,
          specUnit: targetQ.spec_unit,
          specYccd: targetQ.spec_yccd,
          examTitle: exam.title,
          examDescription: exam.description,
          currentQuestion: serializeQuestionForAi(targetQ, index + 1),
          matrixContext: matrixContext || exam.description || exam.title,
          avoidTopics,
        },
        savedKey
      );

      const nextList = [...list];
      const replacementQ = replacementRaw as typeof targetQ;
      const isCustomRegen = options.mode === 'custom_description';
      const isPureDrawFallback =
        isCustomRegen &&
        Boolean(options.customInstruction) &&
        analyzeQuestionEditVisualIntent(options.customInstruction).keepContentAddOrBeautifyFigure;
      const isFigureOnlyUpdate = Boolean(figureOnlyUpdated || isPureDrawFallback);

      if (isFigureOnlyUpdate) {
        const hasNewVisual = Boolean(
          replacementQ.figure_svg ||
            replacementQ.variation_table ||
            replacementQ.function_graph
        );
        nextList[index] = {
          ...targetQ,
          ...(hasNewVisual
            ? {
                figure_url: undefined,
                figure_handwritten: false,
                figure_original_url:
                  targetQ.figure_original_url ||
                  replacementQ.figure_original_url ||
                  targetQ.figure_url,
                figure_svg: replacementQ.figure_svg,
                variation_table: replacementQ.variation_table ?? undefined,
                function_graph: replacementQ.function_graph ?? undefined,
              }
            : {}),
        };
      } else {
        const customWantsKeepFigure =
          isCustomRegen &&
          Boolean(options.customInstruction) &&
          /giữ(?:\s*(?:lại|nguyên))?\s*(?:cả\s*)?hình(?:\s*(?:vẽ|ảnh))?/i.test(
            options.customInstruction || ''
          );
        const customWantsRemoveFigure =
          isCustomRegen &&
          Boolean(options.customInstruction) &&
          /(?:bỏ\s*hình|xóa\s*hình|không\s*(?:cần|vẽ|kèm|có)\s*hình|chỉ\s*(?:có|lấy)\s*chữ|loại\s*bỏ\s*hình)/i.test(
            options.customInstruction || ''
          );
        const hasReplacementVisual = Boolean(
          replacementQ.figure_url ||
            replacementQ.figure_svg ||
            replacementQ.variation_table ||
            replacementQ.function_graph
        );
        nextList[index] = {
          ...replacementQ,
          ...(customWantsRemoveFigure
            ? {
                figure_url: undefined,
                figure_svg: undefined,
                variation_table: undefined,
                function_graph: undefined,
              }
            : customWantsKeepFigure && !hasReplacementVisual && targetQ.figure_url
            ? { figure_url: targetQ.figure_url }
            : {}),
          question_number: index + 1,
          points: targetQ.points,
          ...(targetQ.cognitive_level && !replacementQ.cognitive_level
            ? { cognitive_level: targetQ.cognitive_level }
            : {}),
          ...(!isCustomRegen && targetQ.spec_code && !replacementQ.spec_code
            ? { spec_code: targetQ.spec_code }
            : {}),
          ...(!isCustomRegen && targetQ.spec_unit && !replacementQ.spec_unit
            ? { spec_unit: targetQ.spec_unit }
            : {}),
          ...(!isCustomRegen && targetQ.spec_yccd && !replacementQ.spec_yccd
            ? { spec_yccd: targetQ.spec_yccd }
            : {}),
          answer_source: 'ai',
        };
      }
      onChange({
        ...exam,
        [part]: nextList,
      });
      setRegenerateNotice({
        type: 'success',
        text: isFigureOnlyUpdate
          ? `Đã vẽ hình minh họa mới cho ${partLabelMap[part]} — Câu ${index + 1} (${targetQ.points} đ) (giữ nguyên nguyên văn đề bài, đáp án & lời giải gốc).`
          : options.mode === 'custom_description'
          ? `Đã tạo, giải chi tiết & kiểm tra lại ${partLabelMap[part]} — Câu ${index + 1} theo mô tả của bạn (${targetQ.points} đ).`
          : `Đã tạo lại, giải chi tiết & kiểm tra ${partLabelMap[part]} — Câu ${index + 1} (${targetQ.points} đ).`,
      });
    } catch (err) {
      setRegenerateNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể tạo lại câu hỏi này. Vui lòng thử lại.',
      });
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handleQuickRegenerateQuestion = (part: ExamPartKey, index: number) => {
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId).trim();
    if (teacherSession?.role === 'teacher' && !savedKey) {
      setRegenerateNotice(null);
      setRegenerateTarget({ part, index });
      return;
    }
    void handleRegenerateQuestion(part, index, {
      mode: 'keep_type_new_numbers',
      apiKey: savedKey || undefined,
    });
  };

  const handleDeepSolveQuestion = async (part: ExamPartKey, index: number) => {
    const key = `${part}-${index}`;
    const list = exam[part];
    const targetQ = list[index];
    if (!targetQ || regeneratingKey || deepSolvingKey || isBatchGenerating) return;

    setRegenerateTarget(null);
    setDeepSolvingKey(key);
    setRegenerateNotice(null);

    try {
      const savedKey = getSavedGeminiKey(teacherSession?.teacherId).trim();
      const rawSerialized = serializeQuestionForAi(targetQ, index + 1);
      // Xóa đáp án & lời giải cũ khỏi payload gửi lên để buộc AI giải lại độc lập 100% từ đầu
      const independentQuestionPayload = {
        ...rawSerialized,
        correct_answer: undefined,
        accepted_variants: undefined,
        solution: undefined,
        rubric: undefined,
        ...(rawSerialized.statements
          ? {
              statements: rawSerialized.statements.map((st) => ({
                label: st.label,
                text: st.text,
                is_true: false,
              })),
            }
          : {}),
      };
      const {
        question: solvedRaw,
        modelUsed,
        usedPythonTool,
        verifiedBySecondPass,
        discrepancyFixed,
      } = await postAiQuestionAction(
        '/api/exams/solve-hsg-question',
        {
          part,
          subject: exam.subject || normalizeExamSubject(undefined, `${exam.title} ${exam.description}`),
          questionNumber: index + 1,
          points: targetQ.points,
          examTitle: exam.title,
          examDescription: exam.description,
          question: independentQuestionPayload,
          figureUrl: targetQ.figure_url,
          figureSvg: targetQ.figure_svg,
        },
        savedKey
      );

      const nextList = [...list];
      const solvedQ = solvedRaw as typeof targetQ;
      const lvl = targetQ.cognitive_level || 'TH';
      const verificationDesc = usedPythonTool && verifiedBySecondPass
        ? `✓ Đã giải bằng Python & đối chiếu 2 lượt · Mức: ${COGNITIVE_LEVEL_LABEL_VI[lvl]}`
        : verifiedBySecondPass
        ? `✓ Đã giải chuyên sâu & kiểm chứng 2 lượt · Mức: ${COGNITIVE_LEVEL_LABEL_VI[lvl]}`
        : `✓ Đã giải chuyên sâu & kiểm chứng · Mức: ${COGNITIVE_LEVEL_LABEL_VI[lvl]}`;
      nextList[index] = {
        ...targetQ,
        ...solvedQ,
        question_number: index + 1,
        points: targetQ.points,
        answer_source: 'ai',
        audit: {
          status: 'verified',
          cognitive_level_expected: lvl,
          cognitive_level_actual: lvl,
          matches_level: true,
          matches_spec: true,
          accuracy_ok: true,
          realism_ok: true,
          independent_match: Boolean(verifiedBySecondPass),
          summary: verificationDesc,
          note: discrepancyFixed
            ? `Đã đối chiếu độc lập 2 lượt và hiệu chỉnh sai lệch (${discrepancyFixed}) bằng ${modelUsed || 'gemini-2.5-flash'}.`
            : `Đã giải lại độc lập${verifiedBySecondPass ? ' & đối chiếu 2 lượt' : ''} bằng ${modelUsed || 'gemini-2.5-flash'}.`,
          checked_at: new Date().toISOString(),
        },
        ...(targetQ.variation_table ? { variation_table: targetQ.variation_table } : {}),
        ...(targetQ.function_graph ? { function_graph: targetQ.function_graph } : {}),
        ...(targetQ.figure_url ? { figure_url: targetQ.figure_url } : {}),
        ...(targetQ.figure_svg ? { figure_svg: targetQ.figure_svg } : {}),
        ...(targetQ.figure_handwritten ? { figure_handwritten: true } : {}),
        ...(targetQ.figure_original_url ? { figure_original_url: targetQ.figure_original_url } : {}),
        ...(targetQ.figure_page ? { figure_page: targetQ.figure_page } : {}),
        ...(targetQ.figure_bbox ? { figure_bbox: targetQ.figure_bbox } : {}),
      };
      onChange({
        ...exam,
        [part]: nextList,
      });

      const answerHint =
        part === 'multiple_choice'
          ? ` — Đáp án chốt: ${(solvedQ as MultipleChoiceQuestionInput).correct_answer}`
          : part === 'short_answer'
          ? ` — Đáp số chốt: ${(solvedQ as ShortAnswerQuestionInput).correct_answer}`
          : '';

      const examUsesPython =
        Boolean(usedPythonTool) ||
        subjectUsesPythonCodeExecution(exam.subject, `${exam.title} ${exam.description}`);
      setRegenerateNotice({
        type: 'success',
        text: examUsesPython
          ? `Đã giải lại chuyên sâu bằng Python${verifiedBySecondPass ? ' & đối chiếu độc lập 2 lượt' : ''} (${modelUsed || 'gemini-2.5-flash (Python)'}) cho ${partLabelMap[part]} — Câu ${index + 1}${answerHint}.${discrepancyFixed ? ' (Đã phát hiện & hiệu chỉnh sai lệch ở lượt đối chiếu)' : ''}`
          : `Đã giải lại chuyên sâu${verifiedBySecondPass ? ' & kiểm chứng 2 lượt' : ''} (${modelUsed || 'gemini-2.5-flash'}) cho ${partLabelMap[part]} — Câu ${index + 1}${answerHint}.`,
      });
    } catch (err) {
      setRegenerateNotice({
        type: 'error',
        text: sanitizeFriendlyErrorMessage(
          err,
          'Không thể giải lại chuyên sâu câu hỏi này. Vui lòng thử lại.'
        ),
      });
    } finally {
      setDeepSolvingKey(null);
    }
  };

  const renderRegenerateButton = (part: ExamPartKey, index: number) => {
    const key = `${part}-${index}`;
    const isRegenBusy = regeneratingKey === key;
    const isDeepBusy = deepSolvingKey === key;
    const anyBusy = Boolean(regeneratingKey || deepSolvingKey || isBatchGenerating);
    return (
      <>
        <button
          type="button"
          onClick={() => void handleDeepSolveQuestion(part, index)}
          disabled={anyBusy}
          title="Gọi model suy luận chuyên sâu từng bước và kiểm chứng lại đáp án chuẩn cho câu này"
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 transition-colors"
        >
          {isDeepBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <BrainCircuit className="h-3.5 w-3.5" />
          )}
          <span>{isDeepBusy ? 'Đang giải (Pro)...' : 'Giải lại (Pro)'}</span>
        </button>
        <button
          type="button"
          onClick={() => handleQuickRegenerateQuestion(part, index)}
          disabled={anyBusy}
          title="Tạo lại riêng câu hỏi mới khớp đặc tả & mức độ, kèm giải chi tiết và tự kiểm tra"
          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 transition-colors"
        >
          {isRegenBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>{isRegenBusy ? 'Đang tạo lại...' : 'Tạo lại câu'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setRegenerateNotice(null);
            setRegenerateTarget({ part, index });
          }}
          disabled={anyBusy}
          title="Đổi câu theo mô tả / yêu cầu tùy chỉnh của giáo viên"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>Tùy chọn</span>
        </button>
      </>
    );
  };

  const renderRegeneratingBanner = (part: ExamPartKey, index: number) => {
    const key = `${part}-${index}`;
    if (deepSolvingKey === key) {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/95 px-3 py-2 text-xs font-medium text-amber-900 animate-pulse">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700 shrink-0" />
          <span>
            Model suy luận chuyên sâu đang giải từng bước, thay số kiểm chứng ngược &amp; cập nhật đáp án...
          </span>
        </div>
      );
    }
    if (regeneratingKey === key) {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 text-xs font-medium text-indigo-800 animate-pulse">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 shrink-0" />
          <span>AI đang tạo lại câu hỏi → giải chi tiết → tự kiểm tra tính đúng &amp; mức độ...</span>
        </div>
      );
    }
    return null;
  };

  const activeRegenerateQuestion = regenerateTarget
    ? exam[regenerateTarget.part][regenerateTarget.index]
    : undefined;

  const activeCropQuestion = cropTarget
    ? exam[cropTarget.part][cropTarget.index]
    : undefined;

  const addMcQuestion = () => {
    const nextNum = exam.multiple_choice.length + 1;
    onChange({
      ...exam,
      multiple_choice: [
        ...exam.multiple_choice,
        {
          question_number: nextNum,
          points: 0.25,
          prompt: 'Tìm tập xác định của hàm số $y = \\frac{1}{x - 1}$.',
          options: [
            { label: 'A', text: '$\\mathbb{R} \\setminus \\{1\\}$' },
            { label: 'B', text: '$\\mathbb{R}$' },
            { label: 'C', text: '$(1; +\\infty)$' },
            { label: 'D', text: '$\\mathbb{R} \\setminus \\{-1\\}$' },
          ],
          correct_answer: 'A',
          explanation: 'Điều kiện xác định $x - 1 \\ne 0 \\Leftrightarrow x \\ne 1$.',
        },
      ],
    });
  };

  const addTfQuestion = () => {
    const nextNum = exam.true_false.length + 1;
    onChange({
      ...exam,
      true_false: [
        ...exam.true_false,
        {
          question_number: nextNum,
          points: 1.0,
          prompt: 'Cho hàm số $f(x) = x^2 - 4x + 3$. Xét tính đúng sai của các mệnh đề sau:',
          statements: [
            { label: 'a', text: 'Đồ thị hàm số có đỉnh $I(2; -1)$.', is_true: true },
            { label: 'b', text: 'Hàm số đồng biến trên khoảng $(-\\infty; 2)$.', is_true: false },
            { label: 'c', text: 'Phương trình $f(x) = 0$ có hai nghiệm phân biệt.', is_true: true },
            { label: 'd', text: 'Giá trị nhỏ nhất của hàm số là $0$.', is_true: false },
          ],
          explanation: 'Parabol có $a = 1 > 0$ và đỉnh $I(2; -1)$.',
        },
      ],
    });
  };

  const addSaQuestion = () => {
    const nextNum = exam.short_answer.length + 1;
    onChange({
      ...exam,
      short_answer: [
        ...exam.short_answer,
        {
          question_number: nextNum,
          points: 0.5,
          prompt: 'Tính giá trị của tích phân $I = \\int_0^2 3x^2\\,dx$.',
          correct_answer: '8',
          accepted_variants: ['8.0'],
          explanation: '$I = \\left. x^3 \\right|_0^2 = 8$.',
        },
      ],
    });
  };

  const addEssayQuestion = () => {
    const nextNum = exam.essay.length + 1;
    onChange({
      ...exam,
      essay: [
        ...exam.essay,
        {
          question_number: nextNum,
          points: 1.0,
          prompt: 'Giải phương trình $\\log_2(x - 1) = 3$.',
          solution: 'Điều kiện: $x > 1$. Ta có $x - 1 = 2^3 = 8 \\Leftrightarrow x = 9$ (thỏa mãn).',
          rubric: [
            { step: 'Bước 1', description: 'Đặt điều kiện xác định $x > 1$.', points: 0.25 },
            { step: 'Bước 2', description: 'Biến đổi tìm ra $x = 9$ và đối chiếu điều kiện kết luận.', points: 0.75 },
          ],
        },
      ],
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="sticky top-16 z-30 rounded-xl border border-slate-200 bg-white/95 backdrop-blur p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-700">
          <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-blue-700 font-semibold">
            Tổng điểm: {totalPoints} đ
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">
            Phần I (TN): {exam.multiple_choice.length} câu
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">
            Phần II (Đ/S): {exam.true_false.length} câu
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">
            Phần III (TLN): {exam.short_answer.length} câu
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">
            Phần IV (Tự luận): {exam.essay.length} câu
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showWordExport && (
            <ExportWordButton
              exam={exam}
              size="md"
              buttonLabel={
                examGroups.length >= 2
                  ? `Tải 1 file Word (${examGroups.length} đề) (.docx)`
                  : 'Tải Word (.docx)'
              }
              onError={(msg) => setRegenerateNotice({ type: 'error', text: msg })}
            />
          )}

          <button
            type="button"
            onClick={() => setPreviewOnly((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {previewOnly ? (
              <>
                <Edit3 className="h-4 w-4" />
                <span>Chế độ Chỉnh sửa</span>
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                <span>Xem trước như đề thi</span>
              </>
            )}
          </button>

          {onCreateSimilar && (
            <button
              type="button"
              onClick={onCreateSimilar}
              disabled={preparingSimilar || saving || isBatchGenerating}
              title="Tạo đề tương tự đề gốc nhưng thay đổi số liệu / biểu thức"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 shadow-2xs"
            >
              {preparingSimilar ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              <span>Tạo đề tương tự đề gốc</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{saveLabel}</span>
          </button>
        </div>
      </div>

      {/* Notice khi đổi lại câu hỏi */}
      {regenerateNotice && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            regenerateNotice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {regenerateNotice.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            )}
            <span>{regenerateNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setRegenerateNotice(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            ✕
          </button>
        </div>
      )}

      {/* Exam Metadata */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Tên đề thi
            </label>
            <input
              type="text"
              value={exam.title}
              onChange={(e) => onChange({ ...exam, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Môn học
            </label>
            <select
              value={normalizeExamSubject(exam.subject, `${exam.title} ${exam.description}`)}
              onChange={(e) => onChange({ ...exam, subject: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {EXAM_SUBJECTS_LIST.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Mô tả / Ghi chú đề thi
            </label>
            <input
              type="text"
              value={exam.description}
              onChange={(e) => onChange({ ...exam, description: e.target.value })}
              placeholder="VD: Kiểm tra giữa kỳ I - GDPT 2018..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {examGroups.length >= 2 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs sm:text-sm font-bold text-indigo-950">
                Đã tách {examGroups.length} đề thi độc lập trong tài liệu (đánh số lại từ Câu 1 cho từng phần ở mỗi đề)
              </p>
              <p className="text-[11px] text-indigo-800 mt-0.5">
                Khi tải file Word (`.docx`), hệ thống tự động giữ tiêu đề từng đề, ngắt trang giữa các đề và đánh lại thứ tự câu độc lập.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveExamGroupKey('ALL')}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                effectiveGroupKey === 'ALL'
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                  : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100'
              }`}
            >
              Tất cả {examGroups.length} đề (phân tách riêng)
            </button>
            {examGroups.map((g, gIdx) => {
              const gTotal =
                g.counts.multiple_choice +
                g.counts.true_false +
                g.counts.short_answer +
                g.counts.essay;
              const active = effectiveGroupKey === g.key;
              return (
                <button
                  key={`${g.key}-${gIdx}`}
                  type="button"
                  onClick={() => setActiveExamGroupKey(g.key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                      : 'border-indigo-200 bg-white text-slate-700 hover:bg-indigo-100'
                  }`}
                >
                  {g.label} ({gTotal} câu)
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(() => {
        type IndexedMcItem = { q: MultipleChoiceQuestionInput; idx: number; displayNum: number };
        type IndexedTfItem = { q: TrueFalseQuestionInput; idx: number; displayNum: number };
        type IndexedSaItem = { q: ShortAnswerQuestionInput; idx: number; displayNum: number };
        type IndexedEssayItem = { q: EssayQuestionInput; idx: number; displayNum: number };

        const renderMcPartSection = (items: IndexedMcItem[], showAddBtn: boolean) => {
          const groups = groupQuestionsBySharedPassage(items, (item) => item.q);
          const passageMap = new Map<
            number,
            { title?: string; text: string; firstNum: number; lastNum: number }
          >();
          groups.forEach((g) => {
            if (g.passageText && g.items.length > 0) {
              passageMap.set(g.items[0].idx, {
                title: g.passageTitle,
                text: g.passageText,
                firstNum: g.items[0].displayNum,
                lastNum: g.items[g.items.length - 1].displayNum,
              });
            }
          });

          return (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {exam.part_headings?.multiple_choice ||
                    'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn'}
                </h2>
                {showAddBtn && !previewOnly && (
                  <button
                    type="button"
                    onClick={addMcQuestion}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm câu TN</span>
                  </button>
                )}
              </div>

              {items.map(({ q, idx, displayNum }) => {
                const sharedBanner = passageMap.get(idx);
                return (
                  <React.Fragment key={`mc-${idx}`}>
                    {sharedBanner && (
                      <div className="rounded-xl border-l-4 border-blue-600 border border-slate-200 bg-slate-50/90 p-4 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
                          {sharedBanner.title ||
                            (sharedBanner.firstNum < sharedBanner.lastNum
                              ? `Ngữ liệu đọc hiểu (dùng cho Câu ${sharedBanner.firstNum} – Câu ${sharedBanner.lastNum})`
                              : `Ngữ liệu đọc hiểu (Câu ${sharedBanner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={sharedBanner.text}
                          className="text-sm leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`question-card-multiple_choice-${idx + 1}`}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          {renderQuestionContent(`**Câu ${displayNum}:** ${q.prompt}`, {
                            className: 'text-sm text-slate-900',
                            stripVariationTables: Boolean(
                              q.variation_table || q.figure_svg || q.figure_url
                            ),
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                          {renderAnswerSourceBadge(q.answer_source)}
                          {renderAuditBadge(q.audit, q.cognitive_level, q.spec_code, q.spec_unit)}
                          {renderRegenerateButton('multiple_choice', idx)}
                          {renderCognitiveBadge(q.cognitive_level)}
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                            {q.points} đ
                          </span>
                          {!previewOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = exam.multiple_choice.filter((_, i) => i !== idx);
                                onChange({
                                  ...exam,
                                  multiple_choice: next.map((item, n) => ({
                                    ...item,
                                    question_number: n + 1,
                                  })),
                                });
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Xóa câu này"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {renderAuditNoteBanner(q.audit, q.spec_code, q.spec_unit)}
                      {renderRegeneratingBanner('multiple_choice', idx)}
                      {renderQuestionFigureWithRecrop(
                        'multiple_choice',
                        idx,
                        q,
                        `Hình minh họa Câu ${displayNum} Phần I`
                      )}

                      <div className={getOptionsGridClass(q.options)}>
                        {q.options.map((opt) => {
                          const isCorrect = q.correct_answer === opt.label;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => updateMc(idx, { correct_answer: opt.label })}
                              title={`Bấm để chọn ${opt.label} làm đáp án đúng`}
                              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                                isCorrect
                                  ? 'border-emerald-400 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-300'
                                  : 'border-slate-200 bg-slate-50/50 text-slate-800 hover:border-blue-300 hover:bg-blue-50/40'
                              }`}
                            >
                              <span
                                className={`font-bold shrink-0 rounded px-1.5 py-0.5 text-xs ${
                                  isCorrect
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200/80 text-slate-700'
                                }`}
                              >
                                {opt.label}
                              </span>
                              <div className="flex-1 pt-0.5">
                                <MathRenderer content={opt.text} inline />
                              </div>
                              {isCorrect && (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {renderDetailedExplanationPreview(q.explanation)}

                      {!previewOnly && (
                        <div className="border-t border-slate-100 pt-4 space-y-3 bg-slate-50/60 -mx-5 -mb-5 p-5 rounded-b-xl">
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            <div className="md:col-span-10">
                              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                Nội dung câu hỏi (hỗ trợ LaTeX $...$ và $$...$$)
                              </label>
                              <textarea
                                rows={2}
                                value={q.prompt}
                                onChange={(e) => updateMc(idx, { prompt: e.target.value })}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                Điểm số
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0"
                                value={q.points}
                                onChange={(e) =>
                                  updateMc(idx, { points: parseFloat(e.target.value) || 0 })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {q.options.map((opt, oIdx) => (
                              <div key={opt.label} className="flex items-center gap-2">
                                <label className="flex items-center gap-1 cursor-pointer shrink-0">
                                  <input
                                    type="radio"
                                    name={`mc-correct-${idx}`}
                                    checked={q.correct_answer === opt.label}
                                    onChange={() => updateMc(idx, { correct_answer: opt.label })}
                                    className="text-emerald-600 focus:ring-emerald-500"
                                  />
                                  <span className="text-xs font-bold text-slate-700">{opt.label}</span>
                                </label>
                                <input
                                  type="text"
                                  value={opt.text}
                                  onChange={(e) => {
                                    const nextOpts = [...q.options];
                                    nextOpts[oIdx] = { ...opt, text: e.target.value };
                                    updateMc(idx, { options: nextOpts });
                                  }}
                                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono focus:border-blue-500 focus:outline-none"
                                />
                              </div>
                            ))}
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                              Lời giải chi tiết / Giải thích
                            </label>
                            <textarea
                              rows={2}
                              value={q.explanation}
                              onChange={(e) => updateMc(idx, { explanation: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </div>

                          <FigureEditorControl
                            figureUrl={q.figure_url}
                            figureSvg={q.figure_svg}
                            figureHandwritten={q.figure_handwritten}
                            figureOriginalUrl={q.figure_original_url}
                            redrawing={redrawingFigureKey === `multiple_choice-${idx}`}
                            onOpenManualCrop={() => setCropTarget({ part: 'multiple_choice', index: idx })}
                            onRedrawSgk={() => void handleRedrawFigureSgk('multiple_choice', idx)}
                            onGenerateAiFigure={(instr) =>
                              void handleRedrawFigureSgk('multiple_choice', idx, {
                                fromPrompt: true,
                                instruction: instr,
                              })
                            }
                            onChange={(patch) => updateMc(idx, patch)}
                          />
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </section>
          );
        };

        const renderTfPartSection = (items: IndexedTfItem[], showAddBtn: boolean) => (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {exam.part_headings?.true_false || 'PHẦN II. Câu trắc nghiệm đúng sai'}
              </h2>
              {showAddBtn && !previewOnly && (
                <button
                  type="button"
                  onClick={addTfQuestion}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm câu Đúng/Sai</span>
                </button>
              )}
            </div>

            {items.map(({ q, idx, displayNum }) => (
              <div
                key={`tf-${idx}`}
                id={`question-card-true_false-${idx + 1}`}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    {renderQuestionContent(`**Câu ${displayNum}:** ${q.prompt}`, {
                      className: 'text-sm text-slate-900',
                      stripVariationTables: Boolean(
                        q.variation_table || q.figure_svg || q.figure_url
                      ),
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {renderAnswerSourceBadge(q.answer_source)}
                    {renderAuditBadge(q.audit, q.cognitive_level, q.spec_code, q.spec_unit)}
                    {renderRegenerateButton('true_false', idx)}
                    {renderCognitiveBadge(q.cognitive_level)}
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {q.points} đ
                    </span>
                    {!previewOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = exam.true_false.filter((_, i) => i !== idx);
                          onChange({
                            ...exam,
                            true_false: next.map((item, n) => ({
                              ...item,
                              question_number: n + 1,
                            })),
                          });
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {renderAuditNoteBanner(q.audit, q.spec_code, q.spec_unit)}
                {renderRegeneratingBanner('true_false', idx)}
                {renderQuestionFigureWithRecrop(
                  'true_false',
                  idx,
                  q,
                  `Hình minh họa Câu ${displayNum} Phần II`
                )}

                <div className="space-y-2">
                  {q.statements.map((st, sIdx) => (
                    <div
                      key={st.label}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex items-start gap-2 flex-1">
                        <span className="font-bold text-slate-800">{st.label})</span>
                        <MathRenderer content={st.text} inline />
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const nextSt = [...q.statements];
                            nextSt[sIdx] = { ...st, is_true: true };
                            updateTf(idx, { statements: nextSt });
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            st.is_true
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-white border border-slate-300 text-slate-600 hover:bg-emerald-50'
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextSt = [...q.statements];
                            nextSt[sIdx] = { ...st, is_true: false };
                            updateTf(idx, { statements: nextSt });
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            !st.is_true
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'bg-white border border-slate-300 text-slate-600 hover:bg-rose-50'
                          }`}
                        >
                          Sai
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {renderDetailedExplanationPreview(q.explanation)}

                {!previewOnly && (
                  <div className="border-t border-slate-100 pt-4 space-y-3 bg-slate-50/60 -mx-5 -mb-5 p-5 rounded-b-xl">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-10">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Đề dẫn câu Đúng/Sai
                        </label>
                        <textarea
                          rows={2}
                          value={q.prompt}
                          onChange={(e) => updateTf(idx, { prompt: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Điểm tối đa
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={q.points}
                          onChange={(e) =>
                            updateTf(idx, { points: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {q.statements.map((st, sIdx) => (
                        <div key={st.label} className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-700 w-5">{st.label})</span>
                          <input
                            type="text"
                            value={st.text}
                            onChange={(e) => {
                              const nextSt = [...q.statements];
                              nextSt[sIdx] = { ...st, text: e.target.value };
                              updateTf(idx, { statements: nextSt });
                            }}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Lời giải chi tiết &amp; Lập luận từng ý a, b, c, d
                      </label>
                      <textarea
                        rows={2}
                        value={q.explanation}
                        onChange={(e) => updateTf(idx, { explanation: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <FigureEditorControl
                      figureUrl={q.figure_url}
                      figureSvg={q.figure_svg}
                      figureHandwritten={q.figure_handwritten}
                      figureOriginalUrl={q.figure_original_url}
                      redrawing={redrawingFigureKey === `true_false-${idx}`}
                      onOpenManualCrop={() => setCropTarget({ part: 'true_false', index: idx })}
                      onRedrawSgk={() => void handleRedrawFigureSgk('true_false', idx)}
                      onGenerateAiFigure={(instr) =>
                        void handleRedrawFigureSgk('true_false', idx, {
                          fromPrompt: true,
                          instruction: instr,
                        })
                      }
                      onChange={(patch) => updateTf(idx, patch)}
                    />
                  </div>
                )}
              </div>
            ))}
          </section>
        );

        const renderSaPartSection = (items: IndexedSaItem[], showAddBtn: boolean) => (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {exam.part_headings?.short_answer || 'PHẦN III. Câu trắc nghiệm trả lời ngắn'}
              </h2>
              {showAddBtn && !previewOnly && (
                <button
                  type="button"
                  onClick={addSaQuestion}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm câu Trả lời ngắn</span>
                </button>
              )}
            </div>

            {items.map(({ q, idx, displayNum }) => (
              <div
                key={`sa-${idx}`}
                id={`question-card-short_answer-${idx + 1}`}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    {renderQuestionContent(`**Câu ${displayNum}:** ${q.prompt}`, {
                      className: 'text-sm text-slate-900',
                      stripVariationTables: Boolean(
                        q.variation_table || q.figure_svg || q.figure_url
                      ),
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {renderAnswerSourceBadge(q.answer_source)}
                    {renderAuditBadge(q.audit, q.cognitive_level, q.spec_code, q.spec_unit)}
                    {renderRegenerateButton('short_answer', idx)}
                    {renderCognitiveBadge(q.cognitive_level)}
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {q.points} đ
                    </span>
                    {!previewOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = exam.short_answer.filter((_, i) => i !== idx);
                          onChange({
                            ...exam,
                            short_answer: next.map((item, n) => ({
                              ...item,
                              question_number: n + 1,
                            })),
                          });
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {renderAuditNoteBanner(q.audit, q.spec_code, q.spec_unit)}
                {renderRegeneratingBanner('short_answer', idx)}
                {renderQuestionFigureWithRecrop(
                  'short_answer',
                  idx,
                  q,
                  `Hình minh họa Câu ${displayNum} Phần III`
                )}

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900">
                  <label htmlFor={`sa-quick-${idx}`} className="shrink-0">
                    Đáp án chuẩn:
                  </label>
                  <input
                    id={`sa-quick-${idx}`}
                    type="text"
                    value={q.correct_answer}
                    onChange={(e) => updateSa(idx, { correct_answer: e.target.value })}
                    placeholder="Nhập số/giá trị..."
                    className="w-36 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-sm font-mono font-bold text-emerald-900 focus:border-emerald-600 focus:outline-none"
                  />
                  {q.accepted_variants.length > 0 && (
                    <span className="text-[11px] font-normal text-emerald-700">
                      (Biến thể: {q.accepted_variants.join('; ')})
                    </span>
                  )}
                </div>

                {renderDetailedExplanationPreview(q.explanation)}

                {!previewOnly && (
                  <div className="border-t border-slate-100 pt-4 space-y-3 bg-slate-50/60 -mx-5 -mb-5 p-5 rounded-b-xl">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-10">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Nội dung câu hỏi
                        </label>
                        <textarea
                          rows={2}
                          value={q.prompt}
                          onChange={(e) => updateSa(idx, { prompt: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Điểm số
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          value={q.points}
                          onChange={(e) =>
                            updateSa(idx, { points: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Đáp án đúng chính xác
                        </label>
                        <input
                          type="text"
                          value={q.correct_answer}
                          onChange={(e) => updateSa(idx, { correct_answer: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Các biến thể chấp nhận (ngăn cách bởi dấu ;)
                        </label>
                        <input
                          type="text"
                          value={q.accepted_variants.join('; ')}
                          onChange={(e) =>
                            updateSa(idx, {
                              accepted_variants: e.target.value
                                .split(';')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="VD: 1,5; 3/2"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Lời giải chi tiết các bước &amp; Đáp số chuẩn
                      </label>
                      <textarea
                        rows={2}
                        value={q.explanation}
                        onChange={(e) => updateSa(idx, { explanation: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <FigureEditorControl
                      figureUrl={q.figure_url}
                      figureSvg={q.figure_svg}
                      figureHandwritten={q.figure_handwritten}
                      figureOriginalUrl={q.figure_original_url}
                      redrawing={redrawingFigureKey === `short_answer-${idx}`}
                      onOpenManualCrop={() => setCropTarget({ part: 'short_answer', index: idx })}
                      onRedrawSgk={() => void handleRedrawFigureSgk('short_answer', idx)}
                      onGenerateAiFigure={(instr) =>
                        void handleRedrawFigureSgk('short_answer', idx, {
                          fromPrompt: true,
                          instruction: instr,
                        })
                      }
                      onChange={(patch) => updateSa(idx, patch)}
                    />
                  </div>
                )}
              </div>
            ))}
          </section>
        );

        const renderEssayPartSection = (items: IndexedEssayItem[], showAddBtn: boolean) => {
          const groups = groupQuestionsBySharedPassage(items, (item) => item.q);
          const passageMap = new Map<
            number,
            { title?: string; text: string; firstNum: number; lastNum: number }
          >();
          groups.forEach((g) => {
            if (g.passageText && g.items.length > 0) {
              passageMap.set(g.items[0].idx, {
                title: g.passageTitle,
                text: g.passageText,
                firstNum: g.items[0].displayNum,
                lastNum: g.items[g.items.length - 1].displayNum,
              });
            }
          });

          return (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {exam.part_headings?.essay || 'PHẦN IV. Tự luận & Thang điểm Rubric từng bước'}
                </h2>
                {showAddBtn && !previewOnly && (
                  <button
                    type="button"
                    onClick={addEssayQuestion}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm câu Tự luận</span>
                  </button>
                )}
              </div>

              {items.map(({ q, idx, displayNum }) => {
                const sharedBanner = passageMap.get(idx);
                return (
                  <React.Fragment key={`essay-${idx}`}>
                    {sharedBanner && (
                      <div className="rounded-xl border-l-4 border-rose-600 border border-slate-200 bg-rose-50/40 p-4 space-y-2 shadow-2xs">
                        <p className="text-xs font-bold uppercase tracking-wide text-rose-800">
                          {sharedBanner.title ||
                            (sharedBanner.firstNum < sharedBanner.lastNum
                              ? `Ngữ liệu chung (dùng cho Câu ${sharedBanner.firstNum} – Câu ${sharedBanner.lastNum})`
                              : `Ngữ liệu chung (Câu ${sharedBanner.firstNum})`)}
                        </p>
                        <MathRenderer
                          content={sharedBanner.text}
                          className="text-sm leading-relaxed text-slate-900"
                        />
                      </div>
                    )}
                    <div
                      id={`question-card-essay-${idx + 1}`}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          {renderQuestionContent(`**Câu ${displayNum}:** ${q.prompt}`, {
                            className: 'text-sm text-slate-900',
                            stripVariationTables: Boolean(
                              q.variation_table || q.figure_svg || q.figure_url
                            ),
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                          {renderAnswerSourceBadge(q.answer_source)}
                          {renderAuditBadge(q.audit, q.cognitive_level, q.spec_code, q.spec_unit)}
                          {renderRegenerateButton('essay', idx)}
                          {renderCognitiveBadge(q.cognitive_level)}
                          <span className="rounded bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                            {q.points} đ
                          </span>
                          {!previewOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = exam.essay.filter((_, i) => i !== idx);
                                onChange({
                                  ...exam,
                                  essay: next.map((item, n) => ({
                                    ...item,
                                    question_number: n + 1,
                                  })),
                                });
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {renderAuditNoteBanner(q.audit, q.spec_code, q.spec_unit)}
                      {renderRegeneratingBanner('essay', idx)}
                      {renderQuestionFigureWithRecrop(
                        'essay',
                        idx,
                        q,
                        `Hình minh họa Câu ${displayNum} Phần IV`
                      )}

                      <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-2">
                        <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                          <ListChecks className="h-4 w-4 text-indigo-600" />
                          <span>Thang điểm chấm tự luận (Rubric):</span>
                        </p>
                        <div className="space-y-1.5">
                          {q.rubric.map((step, rIdx) => (
                            <div
                              key={rIdx}
                              className="flex items-start justify-between gap-3 text-xs text-slate-800 bg-white rounded-md px-3 py-2 border border-indigo-100"
                            >
                              <div className="flex-1">
                                <span className="font-semibold text-indigo-700">{step.step}: </span>
                                <MathRenderer content={step.description} inline />
                              </div>
                              <span className="font-bold text-indigo-700 shrink-0">
                                {step.points} đ
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {q.solution && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                          <p className="font-semibold text-slate-900 mb-1">Lời giải chi tiết:</p>
                          <MathRenderer content={q.solution} />
                        </div>
                      )}

                      {!previewOnly && (
                        <div className="border-t border-slate-100 pt-4 space-y-3 bg-slate-50/60 -mx-5 -mb-5 p-5 rounded-b-xl">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                              Đề bài tự luận
                            </label>
                            <textarea
                              rows={2}
                              value={q.prompt}
                              onChange={(e) => updateEssay(idx, { prompt: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                            />
                          </div>

                          <FigureEditorControl
                            figureUrl={q.figure_url}
                            figureSvg={q.figure_svg}
                            figureHandwritten={q.figure_handwritten}
                            figureOriginalUrl={q.figure_original_url}
                            redrawing={redrawingFigureKey === `essay-${idx}`}
                            onOpenManualCrop={() => setCropTarget({ part: 'essay', index: idx })}
                            onRedrawSgk={() => void handleRedrawFigureSgk('essay', idx)}
                            onGenerateAiFigure={(instr) =>
                              void handleRedrawFigureSgk('essay', idx, {
                                fromPrompt: true,
                                instruction: instr,
                              })
                            }
                            onChange={(patch) => updateEssay(idx, patch)}
                          />

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                              Lời giải mẫu chi tiết
                            </label>
                            <textarea
                              rows={3}
                              value={q.solution}
                              onChange={(e) => updateEssay(idx, { solution: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-semibold text-slate-600">
                                Chỉnh sửa các bước Rubric (tự động cộng thành tổng điểm câu)
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRubric = [
                                    ...q.rubric,
                                    {
                                      step: `Bước ${q.rubric.length + 1}`,
                                      description: 'Nội dung chấm bước tiếp theo',
                                      points: 0.25,
                                    },
                                  ];
                                  const sumPts =
                                    Math.round(
                                      nextRubric.reduce((acc, r) => acc + r.points, 0) * 100
                                    ) / 100;
                                  updateEssay(idx, { rubric: nextRubric, points: sumPts });
                                }}
                                className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Thêm bước</span>
                              </button>
                            </div>

                            {q.rubric.map((step, rIdx) => (
                              <div key={rIdx} className="grid grid-cols-12 gap-2 items-center">
                                <input
                                  type="text"
                                  value={step.step}
                                  onChange={(e) => {
                                    const nextRubric = [...q.rubric];
                                    nextRubric[rIdx] = { ...step, step: e.target.value };
                                    updateEssay(idx, { rubric: nextRubric });
                                  }}
                                  className="col-span-3 sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
                                />
                                <input
                                  type="text"
                                  value={step.description}
                                  onChange={(e) => {
                                    const nextRubric = [...q.rubric];
                                    nextRubric[rIdx] = { ...step, description: e.target.value };
                                    updateEssay(idx, { rubric: nextRubric });
                                  }}
                                  className="col-span-6 sm:col-span-7 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                                />
                                <input
                                  type="number"
                                  step="0.05"
                                  min="0"
                                  value={step.points}
                                  onChange={(e) => {
                                    const nextRubric = [...q.rubric];
                                    nextRubric[rIdx] = {
                                      ...step,
                                      points: parseFloat(e.target.value) || 0,
                                    };
                                    const sumPts =
                                      Math.round(
                                        nextRubric.reduce((acc, r) => acc + r.points, 0) * 100
                                      ) / 100;
                                    updateEssay(idx, { rubric: nextRubric, points: sumPts });
                                  }}
                                  className="col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextRubric = q.rubric.filter((_, i) => i !== rIdx);
                                    const sumPts =
                                      Math.round(
                                        nextRubric.reduce((acc, r) => acc + r.points, 0) * 100
                                      ) / 100;
                                    updateEssay(idx, { rubric: nextRubric, points: sumPts });
                                  }}
                                  className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </section>
          );
        };

        if (examGroups.length >= 2) {
          const firstKey = examGroups[0].key;
          const byKey = new Map<
            string,
            {
              key: string;
              label: string;
              title: string;
              groupIndex: number;
              mc: IndexedMcItem[];
              tf: IndexedTfItem[];
              sa: IndexedSaItem[];
              es: IndexedEssayItem[];
            }
          >();
          examGroups.forEach((g, groupIndex) => {
            byKey.set(g.key, {
              key: g.key,
              label: g.label,
              title: g.title,
              groupIndex,
              mc: [],
              tf: [],
              sa: [],
              es: [],
            });
          });

          const resolveBucket = (rawLabel?: string) => {
            const k = normalizeExamLabelKey(rawLabel) || firstKey;
            return byKey.get(k) || byKey.get(firstKey)!;
          };

          exam.multiple_choice.forEach((q, idx) => {
            const b = resolveBucket(q.exam_label);
            b.mc.push({ q, idx, displayNum: b.mc.length + 1 });
          });
          exam.true_false.forEach((q, idx) => {
            const b = resolveBucket(q.exam_label);
            b.tf.push({ q, idx, displayNum: b.tf.length + 1 });
          });
          exam.short_answer.forEach((q, idx) => {
            const b = resolveBucket(q.exam_label);
            b.sa.push({ q, idx, displayNum: b.sa.length + 1 });
          });
          exam.essay.forEach((q, idx) => {
            const b = resolveBucket(q.exam_label);
            b.es.push({ q, idx, displayNum: b.es.length + 1 });
          });

          const allBuckets = Array.from(byKey.values());
          const visibleBuckets =
            effectiveGroupKey === 'ALL'
              ? allBuckets
              : allBuckets.filter((b) => b.key === effectiveGroupKey);

          return (
            <div className="space-y-8">
              {visibleBuckets.map((bucket, vIdx) => {
                const subExam = splitSubExams[bucket.groupIndex];
                const bCount =
                  bucket.mc.length + bucket.tf.length + bucket.sa.length + bucket.es.length;
                return (
                  <React.Fragment key={`group-${bucket.key}`}>
                    {vIdx > 0 && (
                      <div className="flex items-center gap-3 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-500">
                        <div className="h-px flex-1 border-t-2 border-dashed border-indigo-300" />
                        <span>Ngắt trang sang {bucket.label}</span>
                        <div className="h-px flex-1 border-t-2 border-dashed border-indigo-300" />
                      </div>
                    )}
                    <div className="rounded-2xl border-2 border-indigo-200/80 bg-slate-50/40 p-4 sm:p-5 space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-white px-4 py-3 shadow-2xs">
                        <div>
                          <span className="inline-block rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                            {bucket.label}
                          </span>
                          <h3 className="mt-1 text-base sm:text-lg font-extrabold text-slate-900">
                            {bucket.title}
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Tổng {bCount} câu (Phần I: {bucket.mc.length} · Phần II:{' '}
                            {bucket.tf.length} · Phần III: {bucket.sa.length} · Phần IV:{' '}
                            {bucket.es.length})
                          </p>
                        </div>
                        {showWordExport && subExam && (
                          <ExportWordButton
                            exam={subExam}
                            size="sm"
                            buttonLabel={`Tải Word ${bucket.label} (.docx)`}
                            onError={(msg) => setRegenerateNotice({ type: 'error', text: msg })}
                          />
                        )}
                      </div>

                      {bucket.mc.length > 0 && renderMcPartSection(bucket.mc, false)}
                      {bucket.tf.length > 0 && renderTfPartSection(bucket.tf, false)}
                      {bucket.sa.length > 0 && renderSaPartSection(bucket.sa, false)}
                      {bucket.es.length > 0 && renderEssayPartSection(bucket.es, false)}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          );
        }

        return (
          <>
            {renderMcPartSection(
              exam.multiple_choice.map((q, idx) => ({
                q,
                idx,
                displayNum: q.question_number || idx + 1,
              })),
              true
            )}
            {renderTfPartSection(
              exam.true_false.map((q, idx) => ({
                q,
                idx,
                displayNum: q.question_number || idx + 1,
              })),
              true
            )}
            {renderSaPartSection(
              exam.short_answer.map((q, idx) => ({
                q,
                idx,
                displayNum: q.question_number || idx + 1,
              })),
              true
            )}
            {renderEssayPartSection(
              exam.essay.map((q, idx) => ({
                q,
                idx,
                displayNum: q.question_number || idx + 1,
              })),
              true
            )}
          </>
        );
      })()}

      <RegenerateQuestionModal
        isOpen={Boolean(regenerateTarget)}
        part={regenerateTarget?.part || null}
        questionNumber={regenerateTarget ? regenerateTarget.index + 1 : 1}
        points={activeRegenerateQuestion ? Number(activeRegenerateQuestion.points) || 0.25 : 0.25}
        currentPrompt={activeRegenerateQuestion?.prompt || ''}
        teacherSession={teacherSession}
        onClose={() => setRegenerateTarget(null)}
        onSubmit={(options) => {
          if (!regenerateTarget) return;
          void handleRegenerateQuestion(regenerateTarget.part, regenerateTarget.index, options);
        }}
      />

      <ManualFigureCropModal
        isOpen={Boolean(cropTarget)}
        questionLabel={
          cropTarget
            ? `${partLabelMap[cropTarget.part]} - Câu ${cropTarget.index + 1}`
            : ''
        }
        sourcePages={sourcePages}
        initialPageNumber={activeCropQuestion?.figure_page}
        initialBbox={activeCropQuestion?.figure_bbox}
        currentFigureUrl={activeCropQuestion?.figure_url || activeCropQuestion?.figure_original_url}
        currentFigureSvg={activeCropQuestion?.figure_svg}
        onClose={() => setCropTarget(null)}
        onApply={(patch) => {
          if (!cropTarget) return;
          patchExamQuestion(cropTarget.part, cropTarget.index, {
            ...patch,
            ...(activeCropQuestion?.figure_handwritten
              ? { figure_original_url: patch.figure_url }
              : {}),
          });
        }}
      />
    </div>
  );
}
