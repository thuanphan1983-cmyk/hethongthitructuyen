'use client';

import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { ExportWordButton } from './ExportWordButton';
import { MathRenderer } from './MathRenderer';
import { QuestionFigure } from './QuestionFigure';
import { useSupabase } from './SupabaseProvider';
import { saveExamWithQuestions, upsertAssignments } from '@/lib/db';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import { OPEN_CLASS_FILTER_ID } from '@/lib/scoring';
import { normalizeExamSubject } from '@/lib/subjects';
import {
  QUESTION_PART_LABEL,
  buildClassMistakeReports,
  formatClassMistakeReportText,
  mergeRemedialBatchesIntoSingleExam,
  pickDefaultWeakQuestions,
  type ClassMistakeReport,
  type QuestionMistakeStat,
} from '@/lib/wrongQuestionAnalytics';
import type {
  ClassRecord,
  EssayQuestionInput,
  ExamQuestionRecord,
  ExamRecord,
  MultipleChoiceQuestionInput,
  ParsedExamData,
  QuestionPart,
  ShortAnswerQuestionInput,
  SubmissionRecord,
  TrueFalseQuestionInput,
} from '@/lib/types';

interface RemedialExamPanelProps {
  exam: ExamRecord;
  questions: ExamQuestionRecord[];
  submissions: SubmissionRecord[];
  classes: ClassRecord[];
  selectedClassFilter: string;
  onChangeClassFilter: (classId: string) => void;
}

export function RemedialExamPanel({
  exam,
  questions,
  submissions,
  classes,
  selectedClassFilter,
  onChangeClassFilter,
}: RemedialExamPanelProps) {
  const { db, teacherSession, openGeminiKeyModal } = useSupabase();
  const [expanded, setExpanded] = useState(true);

  const { overallReport, classReports } = useMemo(
    () => buildClassMistakeReports({ questions, submissions, classes }),
    [questions, submissions, classes]
  );

  const activeReport: ClassMistakeReport = useMemo(() => {
    if (selectedClassFilter !== 'ALL') {
      const found = classReports.find((r) => r.classId === selectedClassFilter);
      if (found) return found;
    }
    return overallReport;
  }, [selectedClassFilter, classReports, overallReport]);

  const missedStats = useMemo(
    () => activeReport.stats.filter((s) => s.wrongCount > 0),
    [activeReport]
  );

  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [countPerWeakType, setCountPerWeakType] = useState<number>(4);
  const [showStudentsId, setShowStudentsId] = useState<string | null>(null);

  // Sync default selected top missed questions whenever class filter or stats update
  useEffect(() => {
    const defaults = pickDefaultWeakQuestions(activeReport.stats, 4).map((s) => s.question.id);
    setSelectedQuestionIds(defaults);
  }, [activeReport]);

  // Generation, Save & Assign states
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [needsKeyHint, setNeedsKeyHint] = useState(false);

  const [remedialExam, setRemedialExam] = useState<ParsedExamData | null>(null);
  const [showExamPreview, setShowExamPreview] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [assignedLink, setAssignedLink] = useState<string | null>(null);
  const [assignTargetClassId, setAssignTargetClassId] = useState<string>('AUTO');
  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setAssignTargetClassId('AUTO');
  }, [selectedClassFilter]);

  if (overallReport.submittedCount === 0) {
    return null;
  }

  const toggleQuestion = (qId: string) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
    );
  };

  const handleCopyClassMessage = async () => {
    const text = formatClassMistakeReportText({
      examTitle: exam.title,
      report: activeReport,
      topLimit: 8,
      remedialTitle: remedialExam?.title,
      remedialExamLink: assignedLink || undefined,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2200);
      setStatusNotice({
        type: 'success',
        text: `Đã sao chép tin nhắn tổng hợp câu hay sai cho ${activeReport.className}${assignedLink ? ' (kèm link đề ôn tập)' : ''}!`,
      });
    } catch {
      setStatusNotice({
        type: 'info',
        text: text,
      });
    }
  };

  const handleExportWrongStatsExcel = () => {
    const wb = XLSX.utils.book_new();
    const toRows = (rep: ClassMistakeReport) =>
      rep.stats
        .filter((s) => s.wrongCount > 0)
        .map((s, i) => ({
          STT: i + 1,
          Lop: rep.className,
          Cau: `Câu ${s.questionNumber}`,
          Phan: QUESTION_PART_LABEL[s.part],
          SoHS_Nop: s.attemptedCount,
          SoHS_Sai: s.wrongCount,
          TiLeSai_Percent: s.wrongRate,
          LoiHayMac: s.mostCommonWrongChoice || '',
          DanhSach_HSSai: s.wrongStudents.join(', '),
          NoiDungCauHoi: String(s.question.content?.prompt || '').replace(/\s+/g, ' ').slice(0, 180),
        }));

    const activeRows = toRows(activeReport);
    const wsActive = XLSX.utils.json_to_sheet(
      activeRows.length > 0
        ? activeRows
        : [{ ThongBao: `Không có câu sai trong ${activeReport.className}` }]
    );
    XLSX.utils.book_append_sheet(wb, wsActive, 'Cau_hay_sai_hien_tai');

    if (classReports.length > 0) {
      const perClassAll = classReports.flatMap((rep) => toRows(rep));
      const wsClasses = XLSX.utils.json_to_sheet(
        perClassAll.length > 0 ? perClassAll : [{ ThongBao: 'Chưa có dữ liệu lỗi theo lớp' }]
      );
      XLSX.utils.book_append_sheet(wb, wsClasses, 'Tong_hop_theo_tung_lop');
    }

    const safeTitle = exam.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 32);
    XLSX.writeFile(wb, `cau-hay-sai-${safeTitle || 'de-thi'}.xlsx`);
  };

  const handleGenerateRemedialExam = async () => {
    const pickedStats: QuestionMistakeStat[] = activeReport.stats.filter((s) =>
      selectedQuestionIds.includes(s.question.id)
    );
    if (pickedStats.length === 0) {
      setStatusNotice({
        type: 'error',
        text: 'Vui lòng chọn ít nhất 1 câu hay sai để sinh bộ câu ôn tập.',
      });
      return;
    }

    setGenerating(true);
    setStatusNotice(null);
    setNeedsKeyHint(false);
    setAssignedLink(null);
    setGenProgress(`Đang chuẩn bị sinh ${pickedStats.length} × ${countPerWeakType} câu...`);

    const savedKey = getSavedGeminiKey();
    const inferredSubject = normalizeExamSubject(undefined, `${exam.title} ${exam.description || ''}`);

    const batches: Array<{
      part: QuestionPart;
      questions:
        | MultipleChoiceQuestionInput[]
        | TrueFalseQuestionInput[]
        | ShortAnswerQuestionInput[]
        | EssayQuestionInput[];
    }> = new Array(pickedStats.length);

    let lastModel = '';
    try {
      // Xử lý theo từng nhóm nhỏ 2 câu/lượt để tránh nghẽn hoặc vượt timeout 60s
      const concurrency = 2;
      let completedCount = 0;

      for (let i = 0; i < pickedStats.length; i += concurrency) {
        const chunk = pickedStats.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async (stat, localOffset) => {
            const globalIdx = i + localOffset;
            const q = stat.question;
            const ans = q.answer;
            const res = await fetch('/api/exams/generate-remedial', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
              },
              body: JSON.stringify({
                countPerType: countPerWeakType,
                className: activeReport.className,
                examTitle: exam.title,
                subject: inferredSubject,
                keyOffset: globalIdx,
                geminiApiKey: savedKey || undefined,
                sourceQuestion: {
                  part: stat.part,
                  questionNumber: stat.questionNumber,
                  points: q.points,
                  prompt: q.content?.prompt || '',
                  cognitiveLevel: q.content?.cognitive_level,
                  options: q.content?.options,
                  statements: q.content?.statements?.map((st) => ({
                    label: st.label,
                    text: st.text,
                    is_true: Boolean(ans?.statements?.[st.label]),
                  })),
                  correctAnswer: ans?.correct,
                  acceptedVariants: ans?.accepted_variants,
                  figureUrl: q.content?.figure_url,
                  figureSvg: q.content?.figure_svg,
                  variationTable: q.content?.variation_table,
                  functionGraph: q.content?.function_graph,
                  wrongCount: stat.wrongCount,
                  wrongRate: stat.wrongRate,
                  mostCommonWrongChoice: stat.mostCommonWrongChoice,
                },
              }),
            });

            const payload = (await res.json().catch(() => ({}))) as {
              success?: boolean;
              part?: QuestionPart;
              questions?:
                | MultipleChoiceQuestionInput[]
                | TrueFalseQuestionInput[]
                | ShortAnswerQuestionInput[]
                | EssayQuestionInput[];
              modelUsed?: string;
              error?: string;
              code?: string;
            };

            if (!res.ok || !payload.success || !payload.questions) {
              if (payload.code === 'MISSING_TEACHER_GEMINI_KEY' || res.status === 401 || res.status === 403) {
                setNeedsKeyHint(true);
              }
              throw new Error(
                payload.error ||
                  `Lỗi khi sinh ${countPerWeakType} câu ôn cho Câu ${stat.questionNumber}.`
              );
            }

            if (payload.modelUsed) lastModel = payload.modelUsed;
            batches[globalIdx] = {
              part: payload.part || stat.part,
              questions: payload.questions,
            };
            completedCount += 1;
            setGenProgress(
              `Đã hoàn thành ${completedCount}/${pickedStats.length} dạng hay sai (vừa xong Câu ${stat.questionNumber})...`
            );
          })
        );
      }

      const mergedExam = mergeRemedialBatchesIntoSingleExam({
        sourceExamTitle: exam.title,
        className: activeReport.className,
        subject: inferredSubject,
        variantsPerWeakType: countPerWeakType,
        sourceSummaries: pickedStats.map((s) => ({
          questionNumber: s.questionNumber,
          part: s.part,
          wrongCount: s.wrongCount,
          wrongRate: s.wrongRate,
        })),
        batches: batches.filter(Boolean),
      });

      setRemedialExam(mergedExam);
      setShowExamPreview(true);
      const totalNew =
        mergedExam.multiple_choice.length +
        mergedExam.true_false.length +
        mergedExam.short_answer.length +
        mergedExam.essay.length;
      setStatusNotice({
        type: 'success',
        text: `Đã tổng hợp thành công 1 Đề ôn tập củng cố gồm ${totalNew} câu (${pickedStats.length} loại × ${countPerWeakType} câu${lastModel ? ` · Model: ${lastModel}` : ''})! Bạn có thể Tải Word (.docx) hoặc Lưu & Giao ngay cho lớp.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể tạo đề ôn tập củng cố. Vui lòng thử lại.',
      });
    } finally {
      setGenerating(false);
      setGenProgress(null);
    }
  };

  const handleSaveAndAssignToClass = async () => {
    if (!remedialExam) return;
    setAssigning(true);
    setStatusNotice(null);

    try {
      const saved = await saveExamWithQuestions(db, {
        editingExamId: null,
        examData: remedialExam,
        sourceFilename: 'de-on-tap-cung-co',
      });

      // Xác định lớp nhận đề ôn tập
      let resolvedClassId: string | null = null;
      let isOpenClass = false;
      let targetClassLabel = 'Lớp tự do';

      const explicitId =
        assignTargetClassId !== 'AUTO' ? assignTargetClassId : activeReport.classId;
      if (explicitId === 'ALL' || explicitId === OPEN_CLASS_FILTER_ID || explicitId === 'unknown') {
        isOpenClass = true;
        targetClassLabel =
          explicitId === 'ALL' ? 'Tất cả học sinh (Lớp tự do)' : activeReport.className;
      } else if (classes.some((c) => c.id === explicitId)) {
        resolvedClassId = explicitId;
        const clsObj = classes.find((c) => c.id === explicitId);
        targetClassLabel = clsObj ? `Lớp ${clsObj.name}` : activeReport.className;
      } else {
        isOpenClass = true;
      }

      const now = new Date();
      const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const assigned = await upsertAssignments(db, [
        {
          exam_id: saved.examId,
          class_id: isOpenClass ? null : resolvedClassId,
          is_open_class: isOpenClass,
          max_attempts: 3,
          start_time: now.toISOString(),
          end_time: weekLater.toISOString(),
          duration_minutes: 60,
          shuffle_questions: true,
          shuffle_options: true,
          require_access_code: false,
          anti_cheat_enabled: false,
        },
      ]);

      const targetId = assigned[0]?.id || saved.examId;
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const url = `${origin}/exam/${targetId}`;
      setAssignedLink(url);

      setStatusNotice({
        type: 'success',
        text: `Đã lưu Đề ôn tập củng cố (${saved.questionCount} câu) & mở phòng ôn tập cho ${targetClassLabel} trong 7 ngày!`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu và giao đề ôn tập.',
      });
    } finally {
      setAssigning(false);
    }
  };

  const totalRemedialCount = remedialExam
    ? remedialExam.multiple_choice.length +
      remedialExam.true_false.length +
      remedialExam.short_answer.length +
      remedialExam.essay.length
    : 0;

  return (
    <section className="rounded-2xl border border-amber-200 bg-white shadow-sm overflow-hidden">
      {/* Collapsible Header */}
      <div className="bg-gradient-to-r from-amber-50 via-orange-50/70 to-white px-5 py-4 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                Tổng hợp Câu hay sai theo lớp &amp; Xuất Đề ôn tập củng cố
              </h2>
              <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {activeReport.className} · {missedStats.length} câu có HS sai
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Xếp hạng câu sai nhiều nhất theo từng lớp, sao chép báo cáo gửi lớp và sinh mỗi loại {countPerWeakType} câu thành 1 đề ôn tập củng cố.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50"
        >
          <span>{expanded ? 'Thu gọn' : 'Mở thống kê câu sai'}</span>
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="p-5 space-y-5">
          {/* Quick Class Filter Pills + Class Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600 inline-flex items-center gap-1 mr-1">
                <Users className="h-3.5 w-3.5" /> Theo lớp:
              </span>
              <button
                type="button"
                onClick={() => onChangeClassFilter('ALL')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  selectedClassFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tất cả ({overallReport.submittedCount} bài)
              </button>
              {classReports.map((rep) => (
                <button
                  key={rep.classId}
                  type="button"
                  onClick={() => onChangeClassFilter(rep.classId)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    selectedClassFilter === rep.classId
                      ? 'bg-blue-600 text-white'
                      : 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  {rep.className.startsWith('Lớp') ? rep.className : `Lớp ${rep.className}`} (
                  {rep.submittedCount})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyClassMessage}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
              >
                {copiedReport ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedReport ? 'Đã chép báo cáo lớp!' : 'Sao chép báo cáo gửi lớp'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportWrongStatsExcel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Xuất Excel câu sai (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Ranked Missed Questions List */}
          {missedStats.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center text-sm font-semibold text-emerald-800">
              🎉 Tuyệt vời! Trong phạm vi &ldquo;{activeReport.className}&rdquo;, không có câu hỏi nào bị sai.
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Chọn các câu/dạng hay sai bên dưới để đưa vào 1 đề ôn tập củng cố (đã chọn{' '}
                  <b className="text-slate-900">{selectedQuestionIds.length}</b> câu ×{' '}
                  <b className="text-blue-700">{countPerWeakType}</b> ={' '}
                  <b className="text-blue-700">{selectedQuestionIds.length * countPerWeakType} câu</b>):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedQuestionIds(
                        pickDefaultWeakQuestions(activeReport.stats, 4).map((s) => s.question.id)
                      )
                    }
                    className="font-bold text-blue-600 hover:underline"
                  >
                    Chọn Top 4 câu sai nhất
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => setSelectedQuestionIds([])}
                    className="font-semibold text-slate-500 hover:underline"
                  >
                    Bỏ chọn hết
                  </button>
                </div>
              </div>

              <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
                {missedStats.map((stat) => {
                  const isChecked = selectedQuestionIds.includes(stat.question.id);
                  const isHigh = stat.wrongRate >= 50;
                  const showList = showStudentsId === stat.question.id;

                  return (
                    <div
                      key={stat.question.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isChecked
                          ? 'border-blue-300 bg-blue-50/40'
                          : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <label className="flex items-start gap-3 flex-1 min-w-[240px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleQuestion(stat.question.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                          <div className="space-y-1 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-white">
                                Câu {stat.questionNumber}
                              </span>
                              <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                                {QUESTION_PART_LABEL[stat.part]}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-xs font-black ${
                                  isHigh
                                    ? 'bg-red-100 text-red-700 border border-red-200'
                                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {stat.wrongCount}/{stat.attemptedCount} HS sai ({stat.wrongRate}%)
                              </span>
                              {stat.mostCommonWrongChoice && (
                                <span className="text-[11px] font-bold text-red-700">
                                  • {stat.mostCommonWrongChoice}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-800 line-clamp-2">
                              <MathRenderer content={stat.question.content?.prompt || ''} />
                            </div>
                          </div>
                        </label>

                        {stat.wrongStudents.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowStudentsId(showList ? null : stat.question.id)}
                            className="text-[11px] font-bold text-blue-700 hover:underline shrink-0"
                          >
                            {showList
                              ? 'Ẩn DS học sinh sai'
                              : `Xem ${stat.wrongStudents.length} HS sai`}
                          </button>
                        )}
                      </div>

                      {showList && stat.wrongStudents.length > 0 && (
                        <div className="mt-2 ml-7 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-700">
                          <b>Học sinh làm chưa đúng:</b> {stat.wrongStudents.join(', ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Generate Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-800">
                    <span>Số câu ôn tập mỗi loại hay sai:</span>
                    <select
                      value={countPerWeakType}
                      onChange={(e) => setCountPerWeakType(Number(e.target.value) || 4)}
                      className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 font-extrabold text-indigo-800"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n} câu / mỗi loại
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="text-slate-600">
                    ({selectedQuestionIds.length} dạng đã chọn → Tổng{' '}
                    <b>{selectedQuestionIds.length * countPerWeakType} câu</b> ghép thành 1 đề)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGenerateRemedialExam}
                  disabled={generating || selectedQuestionIds.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{genProgress || 'Đang sinh đề ôn tập...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>
                        Tạo 1 Đề ôn tập củng cố ({selectedQuestionIds.length * countPerWeakType} câu)
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Status Feedback */}
          {statusNotice && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
                statusNotice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : statusNotice.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
              }`}
            >
              <span className="whitespace-pre-line">{statusNotice.text}</span>
              {needsKeyHint && teacherSession && (
                <button
                  type="button"
                  onClick={() => openGeminiKeyModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Cài đặt API Key</span>
                </button>
              )}
            </div>
          )}

          {/* Generated Consolidated Remedial Exam Preview & Assign Panel */}
          {remedialExam && (
            <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/20 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3.5">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800 mb-1">
                    <BookOpenCheck className="h-3.5 w-3.5" />
                    <span>1 Đề ôn tập củng cố tổng hợp ({totalRemedialCount} câu)</span>
                  </div>
                  <h3 className="text-base font-black text-slate-900">{remedialExam.title}</h3>
                  <p className="text-xs text-slate-600">{remedialExam.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ExportWordButton
                    exam={remedialExam}
                    db={db}
                    size="sm"
                    buttonLabel="Tải Word Đề ôn tập (.docx)"
                  />

                  <div className="inline-flex items-center gap-1.5">
                    {classes.length > 0 && (
                      <select
                        value={assignTargetClassId}
                        onChange={(e) => setAssignTargetClassId(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700"
                        title="Chọn lớp nhận đề ôn tập"
                      >
                        <option value="AUTO">
                          Giao theo lọc ({activeReport.className})
                        </option>
                        <option value="ALL">Mở Lớp tự do</option>
                        {classes
                          .filter((c) => c.id !== OPEN_CLASS_FILTER_ID)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              Lớp {c.name}
                            </option>
                          ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveAndAssignToClass}
                      disabled={assigning}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {assigning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>Lưu &amp; Mở link gửi HS làm</span>
                    </button>
                  </div>
                </div>
              </div>

              {assignedLink && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>Link bài ôn tập đã sẵn sàng gửi học sinh:</span>
                    <a
                      href={assignedLink}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-mono text-blue-700 break-all"
                    >
                      {assignedLink}
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(assignedLink);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-emerald-300 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'Đã chép link!' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyClassMessage}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Báo cáo lớp + Link</span>
                    </button>
                    <a
                      href={assignedLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Mở thử</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Preview Toggle & Consolidated Questions */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowExamPreview((p) => !p)}
                  className="text-xs font-bold text-indigo-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>
                    {showExamPreview
                      ? `Ẩn chi tiết ${totalRemedialCount} câu ôn tập`
                      : `Xem trước ${totalRemedialCount} câu ôn tập`}
                  </span>
                  {showExamPreview ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {showExamPreview && (
                <div className="max-h-[460px] overflow-y-auto space-y-4 pr-1">
                  {remedialExam.multiple_choice.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                        Phần I. Trắc nghiệm nhiều lựa chọn ({remedialExam.multiple_choice.length} câu)
                      </h4>
                      {remedialExam.multiple_choice.map((q) => (
                        <div
                          key={`rmc-${q.question_number}`}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2"
                        >
                          <div className="font-semibold text-slate-900">
                            <span className="font-black mr-1">Câu {q.question_number}:</span>
                            <MathRenderer content={q.prompt} />
                          </div>
                          {(q.variation_table || q.function_graph || q.figure_svg) && (
                            <QuestionFigure
                              figureSvg={q.figure_svg}
                              variationTable={q.variation_table}
                              functionGraph={q.function_graph}
                              questionPrompt={q.prompt}
                            />
                          )}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {q.options.map((opt) => (
                              <div
                                key={opt.label}
                                className={`rounded-lg border px-2.5 py-1.5 ${
                                  opt.label === q.correct_answer
                                    ? 'border-emerald-300 bg-emerald-50 font-bold text-emerald-900'
                                    : 'border-slate-100 bg-slate-50 text-slate-700'
                                }`}
                              >
                                <b className="mr-1">{opt.label}.</b>
                                <MathRenderer content={opt.text} />
                              </div>
                            ))}
                          </div>
                          {q.explanation && (
                            <div className="text-[11px] text-slate-600 border-t border-slate-100 pt-1.5">
                              <b>HD:</b> <MathRenderer content={q.explanation} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {remedialExam.true_false.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                        Phần II. Câu trắc nghiệm Đúng / Sai ({remedialExam.true_false.length} câu)
                      </h4>
                      {remedialExam.true_false.map((q) => (
                        <div
                          key={`rtf-${q.question_number}`}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2"
                        >
                          <div className="font-semibold text-slate-900">
                            <span className="font-black mr-1">Câu {q.question_number}:</span>
                            <MathRenderer content={q.prompt} />
                          </div>
                          <div className="space-y-1">
                            {q.statements.map((st) => (
                              <div
                                key={st.label}
                                className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1"
                              >
                                <div>
                                  <b className="mr-1">{st.label})</b>
                                  <MathRenderer content={st.text} />
                                </div>
                                <span
                                  className={`font-bold shrink-0 ${
                                    st.is_true ? 'text-emerald-700' : 'text-red-600'
                                  }`}
                                >
                                  {st.is_true ? 'Đúng' : 'Sai'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {remedialExam.short_answer.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                        Phần III. Trả lời ngắn ({remedialExam.short_answer.length} câu)
                      </h4>
                      {remedialExam.short_answer.map((q) => (
                        <div
                          key={`rsa-${q.question_number}`}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1.5"
                        >
                          <div className="font-semibold text-slate-900">
                            <span className="font-black mr-1">Câu {q.question_number}:</span>
                            <MathRenderer content={q.prompt} />
                          </div>
                          <p className="font-bold text-emerald-700">
                            Đáp án: {q.correct_answer}
                          </p>
                          {q.explanation && (
                            <div className="text-[11px] text-slate-600">
                              <MathRenderer content={q.explanation} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {remedialExam.essay.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                        Phần IV. Tự luận ({remedialExam.essay.length} câu)
                      </h4>
                      {remedialExam.essay.map((q) => (
                        <div
                          key={`res-${q.question_number}`}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1.5"
                        >
                          <div className="font-semibold text-slate-900">
                            <span className="font-black mr-1">Câu {q.question_number}:</span>
                            <MathRenderer content={q.prompt} />
                          </div>
                          {q.solution && (
                            <div className="text-[11px] text-slate-700 border-t border-slate-100 pt-1.5">
                              <b>Lời giải:</b> <MathRenderer content={q.solution} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
