'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  FilePlus2,
  FileType2,
  FolderKanban,
  KeyRound,
  Loader2,
  PauseCircle,
  PenTool,
  Play,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { ExamUploadDropzone } from '@/components/ExamUploadDropzone';
import { ExportWordButton } from '@/components/ExportWordButton';
import { useSupabase } from '@/components/SupabaseProvider';
import { saveExamWithQuestions } from '@/lib/db';
import {
  splitExamByLabel,
  splitExamEntriesByLabel,
  summarizeExamGroups,
} from '@/lib/examGroups';
import {
  getQueuedPdfRangeValidationError,
  runQueuedExamFilesParse,
  type ExamFileParseProgress,
  type ExamFileParseSummary,
  type ExamParseResumeCheckpoint,
  type QueuedExamFile,
} from '@/lib/examFileParseClient';
import { getSavedGeminiKey, getSavedGeminiKeys } from '@/lib/geminiClientKey';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import type { RenderedExamPage } from '@/lib/pdfClient';
import {
  EXAM_SUBJECTS_LIST,
  normalizeExamSubject,
  type ExamSubject,
} from '@/lib/subjects';
import type {
  DocumentSourceHint,
  ParsedExamData,
} from '@/lib/types';

const SOURCE_TYPE_OPTIONS: Array<{
  value: DocumentSourceHint;
  title: string;
  desc: string;
  icon: 'auto' | 'printed' | 'handwritten';
}> = [
  {
    value: 'printed',
    title: 'PDF / Ảnh in gốc (Khuyên dùng)',
    desc: 'Giữ nguyên 100% nội dung gốc và cắt chuẩn xác từng hình ảnh, đồ thị, BBT trực tiếp từ file PDF/ảnh.',
    icon: 'printed',
  },
  {
    value: 'auto',
    title: 'Tự động phân biệt in & viết tay',
    desc: 'Giữ nguyên chữ & ảnh với trang PDF/ảnh in; riêng hình phác tay tự dựng lại chuẩn SGK.',
    icon: 'auto',
  },
  {
    value: 'handwritten',
    title: 'Ảnh / File viết tay',
    desc: 'Đọc chữ + công thức viết tay chuẩn OMML/LaTeX và vẽ lại hình minh họa thành hình chuẩn SGK.',
    icon: 'handwritten',
  },
];

export default function ConvertToWordPage() {
  const { db, teacherSession, hasEffectiveGeminiKey, openGeminiKeyModal } = useSupabase();

  const [selectedSubject, setSelectedSubject] = useState<ExamSubject>('Toán học');
  const [sourceHint, setSourceHint] = useState<DocumentSourceHint>('printed');
  const [queuedFiles, setQueuedFiles] = useState<QueuedExamFile[]>([]);

  const [converting, setConverting] = useState(false);
  const pauseRequestedRef = useRef(false);
  const [pauseRequestedUi, setPauseRequestedUi] = useState(false);
  const [resumeCheckpoint, setResumeCheckpoint] =
    useState<ExamParseResumeCheckpoint | null>(null);
  const [pauseElapsedSec, setPauseElapsedSec] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [progressInfo, setProgressInfo] = useState<ExamFileParseProgress | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExamFileParseSummary | null>(null);

  useEffect(() => {
    if (!resumeCheckpoint || converting) {
      setPauseElapsedSec(0);
      return;
    }
    const updateElapsed = () => {
      setPauseElapsedSec(
        Math.max(0, Math.floor((Date.now() - resumeCheckpoint.pausedAtTimestamp) / 1000))
      );
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [resumeCheckpoint, converting]);

  const handleRequestPause = () => {
    pauseRequestedRef.current = true;
    setPauseRequestedUi(true);
    setStatusText('Đang hoàn tất trang hiện tại rồi tạm dừng (giữ nguyên phần đã chạy)...');
  };

  const [convertedExam, setConvertedExam] = useState<ParsedExamData | null>(null);
  const [sourcePages, setSourcePages] = useState<RenderedExamPage[]>([]);

  const [saving, setSaving] = useState(false);
  const [savedExamId, setSavedExamId] = useState<string | null>(null);
  const [savedExamIds, setSavedExamIds] = useState<string[]>([]);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const examGroups = useMemo(
    () => (convertedExam ? summarizeExamGroups(convertedExam) : []),
    [convertedExam]
  );

  const handleConvert = async (resumeMode = false) => {
    if (queuedFiles.length === 0) {
      setErrorText('Vui lòng chọn hoặc kéo thả ít nhất 1 file PDF, ảnh hoặc bài viết tay.');
      return;
    }
    const pdfRangeError = getQueuedPdfRangeValidationError(queuedFiles);
    if (pdfRangeError) {
      setErrorText(pdfRangeError);
      return;
    }

    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (
      teacherSession?.role === 'teacher' &&
      !hasEffectiveGeminiKey &&
      !savedKey
    ) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (miễn phí) trước khi chuyển PDF / Ảnh sang Word.'
      );
      return;
    }

    const activeCheckpoint = resumeMode ? resumeCheckpoint : null;
    pauseRequestedRef.current = false;
    setPauseRequestedUi(false);
    setConverting(true);
    setErrorText(null);
    setSaveMessage(null);

    if (activeCheckpoint) {
      setStatusText(
        `Đang chạy tiếp tục phần còn lại từ Trang ${activeCheckpoint.pausedAtPage}/${activeCheckpoint.totalVisualPages}...`
      );
    } else {
      setResumeCheckpoint(null);
      setStatusText('Đang khởi tạo tiến trình chuyển đổi (ưu tiên gemini-2.5-flash)...');
      setProgressInfo(null);
      setSummary(null);
      setConvertedExam(null);
      setSourcePages([]);
      setSavedExamId(null);
      setSavedExamIds([]);
    }

    try {
      const savedKeys = getSavedGeminiKeys(teacherSession?.teacherId);
      const availableKeyCount = Math.max(
        savedKeys.length,
        teacherSession?.geminiKeysCount || 0,
        savedKey ? 1 : 0,
        1
      );
      const result = await runQueuedExamFilesParse({
        queuedFiles,
        subject: selectedSubject,
        parseMode: 'extract_with_answers',
        documentSourceHint: sourceHint,
        skipMissingSolve: true,
        pureConvert: true,
        savedKey,
        availableKeyCount,
        resumeCheckpoint: activeCheckpoint,
        existingSourcePages: activeCheckpoint ? sourcePages : [],
        shouldPause: () => pauseRequestedRef.current,
        onStatus: setStatusText,
        onProgress: setProgressInfo,
        onPartialExam: ({ exam: partialExam, summary: partialSummary }) => {
          setConvertedExam(partialExam);
          setSummary(partialSummary);
        },
        onNeedGeminiKey: (msg) => openGeminiKeyModal(msg),
      });

      setSourcePages(result.sourcePages);
      setConvertedExam(result.exam);
      setSummary(result.summary);
      if (result.paused && result.checkpoint) {
        setResumeCheckpoint(result.checkpoint);
      } else {
        setResumeCheckpoint(null);
      }
    } catch (err) {
      setErrorText(
        sanitizeFriendlyErrorMessage(
          err,
          'Không thể chuyển đổi tài liệu sang Word. Vui lòng thử lại.'
        )
      );
    } finally {
      pauseRequestedRef.current = false;
      setPauseRequestedUi(false);
      setConverting(false);
      setStatusText('');
      setProgressInfo(null);
    }
  };

  const handleSaveToBank = async () => {
    if (!convertedExam) return;
    const total =
      convertedExam.multiple_choice.length +
      convertedExam.true_false.length +
      convertedExam.short_answer.length +
      convertedExam.essay.length;
    if (total === 0) {
      setSaveMessage({
        type: 'error',
        text: 'Tài liệu chưa có câu hỏi/nội dung nào để lưu vào Kho đề.',
      });
      return;
    }

    setSaving(true);
    setSaveMessage(null);
    try {
      const normalizedExam: ParsedExamData = {
        ...convertedExam,
        subject: normalizeExamSubject(
          convertedExam.subject || selectedSubject,
          `${convertedExam.title} ${convertedExam.description}`
        ),
      };
      const splitExams = splitExamByLabel(normalizedExam);
      const sourceFilename =
        summary?.processedFiles?.[0] || queuedFiles[0]?.name || 'pdf-image-to-word';

      if (splitExams.length <= 1) {
        const singleExam = splitExams[0] || normalizedExam;
        const { examId, questionCount } = await saveExamWithQuestions(db, {
          editingExamId: savedExamId,
          examData: singleExam,
          sourceFilename,
        });
        setSavedExamId(examId);
        setSavedExamIds([examId]);
        setSaveMessage({
          type: 'success',
          text: `Đã lưu "${singleExam.title}" (${questionCount} câu) vào Kho đề thi.`,
        });
      } else {
        const nextIds: string[] = [];
        let totalQuestionsSaved = 0;
        for (let idx = 0; idx < splitExams.length; idx += 1) {
          const subExam = splitExams[idx];
          const { examId, questionCount } = await saveExamWithQuestions(db, {
            editingExamId: savedExamIds[idx] || null,
            examData: subExam,
            sourceFilename: `${sourceFilename} [${subExam.title}]`,
          });
          nextIds.push(examId);
          totalQuestionsSaved += questionCount;
        }
        setSavedExamId(nextIds[0] || null);
        setSavedExamIds(nextIds);
        setSaveMessage({
          type: 'success',
          text: `Đã tách và lưu ${splitExams.length} đề độc lập (tổng ${totalQuestionsSaved} câu) vào Kho đề thi.`,
        });
      }
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi lưu vào Kho đề thi.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 space-y-6">
        {/* Header Banner */}
        <section className="rounded-2xl border border-sky-200 bg-gradient-to-br from-white via-sky-50/60 to-blue-50/70 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-semibold text-sky-700">
                <FileType2 className="h-3.5 w-3.5" />
                <span>Chuyển đổi tài liệu sang Word (.docx) chuẩn Công thức OMML</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Chuyển PDF / Ảnh / Bài viết tay sang Word
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">
                Tải lên một hoặc nhiều tệp <code className="font-mono">.pdf</code>, ảnh đề in (<code className="font-mono">.jpg, .png, .webp</code>) hoặc ảnh chụp bài viết tay để chuyển nhanh sang file Word chuẩn công thức Toán – Lý – Hóa – Sinh.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/admin/exams/create"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-indigo-600" />
                <span>Tạo đề theo Ma trận</span>
              </Link>
              <Link
                href="/admin/exams"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <FolderKanban className="h-3.5 w-3.5 text-blue-600" />
                <span>Kho đề thi</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white/90 p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">File PDF &amp; Ảnh in soạn sẵn</p>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  Giữ nguyên 100% nguyên văn câu chữ, cấu trúc câu hỏi, phương án và cắt giữ nguyên vẹn hình ảnh gốc có trong file khi xuất sang Word.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-white/90 p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <PenTool className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Ảnh / Bài viết tay</p>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  Nhận diện chữ viết tay + công thức toán viết tay chuẩn OMML và tự động{' '}
                  <strong>vẽ lại hình vẽ tay thành hình chuẩn SGK</strong> (không giữ nét run vẽ tay).
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Step 1: Configuration & Upload Zone */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          {/* Source Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
              1. Chọn loại tài liệu tải lên
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SOURCE_TYPE_OPTIONS.map((opt) => {
                const selected = sourceHint === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={converting}
                    onClick={() => setSourceHint(opt.value)}
                    className={`rounded-xl border p-3 text-left transition-all disabled:opacity-60 ${
                      selected
                        ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-100'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {opt.icon === 'auto' ? (
                        <Sparkles className={`h-4 w-4 ${selected ? 'text-blue-600' : 'text-slate-500'}`} />
                      ) : opt.icon === 'printed' ? (
                        <Printer className={`h-4 w-4 ${selected ? 'text-blue-600' : 'text-slate-500'}`} />
                      ) : (
                        <PenTool className={`h-4 w-4 ${selected ? 'text-blue-600' : 'text-slate-500'}`} />
                      )}
                      <span className={`text-xs font-bold ${selected ? 'text-blue-900' : 'text-slate-800'}`}>
                        {opt.title}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subject & Extraction Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="convert-subject"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                2. Môn học của tài liệu
              </label>
              <select
                id="convert-subject"
                value={selectedSubject}
                disabled={converting}
                onChange={(e) => setSelectedSubject(e.target.value as ExamSubject)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none disabled:bg-slate-50"
              >
                {EXAM_SUBJECTS_LIST.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                3. Chế độ chuyển đổi nguyên bản sang Word
              </label>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900">
                <strong className="font-bold">Không giải câu hỏi · Tập trung 100% giống bản gốc:</strong>{' '}
                Bảo toàn nguyên văn đề bài, công thức OMML/LaTeX, bảng biểu và tự động cắt chuẩn xác toàn bộ hình ảnh từ file PDF/ảnh gốc.
              </div>
            </div>
          </div>

          {/* Dropzone */}
          <ExamUploadDropzone
            files={queuedFiles}
            onChangeFiles={setQueuedFiles}
            disabled={converting}
            headlineText="Nhấn để chọn hoặc kéo thả file PDF (không giới hạn số trang), ảnh tài liệu hoặc ảnh viết tay"
            subNoteText="PDF có lớp văn bản/ảnh nhúng được ưu tiên bóc tách trực tiếp trước (giảm tối đa gọi AI); trang công thức phức tạp/scan/viết tay dùng ảnh nén gọn ~155 DPI (chỉ render 250–300 DPI khi cắt hình) và hỗ trợ Tạm dừng / Chạy tiếp."
            itemTypeImageLabel={
              sourceHint === 'handwritten' ? 'Ảnh bài viết tay' : 'Ảnh trang tài liệu'
            }
            onFilesMutated={() => {
              setErrorText(null);
              setResumeCheckpoint(null);
            }}
          />

          {/* Convert Trigger + Pause / Resume + Progress */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              Ưu tiên model <code className="font-mono font-semibold text-slate-700">gemini-2.5-flash</code>{' '}
              (tự động xoay API Key, dự phòng <code className="font-mono">gemini-2.5-flash-lite</code>, hỗ trợ Tạm dừng &amp; Chạy tiếp phần còn lại).
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {converting && (
                <button
                  type="button"
                  disabled={pauseRequestedUi}
                  onClick={handleRequestPause}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition-colors"
                >
                  <PauseCircle className="h-4 w-4 text-amber-700" />
                  <span>{pauseRequestedUi ? 'Đang tạm dừng...' : 'Tạm dừng'}</span>
                </button>
              )}

              {resumeCheckpoint && !converting ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleConvert(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 transition-colors"
                  >
                    <Play className="h-4 w-4" />
                    <span>
                      Tiếp tục phần còn lại (Từ trang {resumeCheckpoint.pausedAtPage}/
                      {resumeCheckpoint.totalVisualPages})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConvert(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Chạy lại từ đầu</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={converting || queuedFiles.length === 0}
                  onClick={() => void handleConvert(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 transition-colors"
                >
                  {converting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang chuyển đổi...</span>
                    </>
                  ) : (
                    <>
                      <FileCheck2 className="h-4 w-4" />
                      <span>Chuyển đổi sang Word (.docx)</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {converting && (statusText || progressInfo) && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
                  <span className="truncate">{progressInfo?.message || statusText}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {progressInfo && progressInfo.totalPages > 0 && (
                    <span className="font-mono font-bold text-blue-700">
                      {progressInfo.currentPage > 0
                        ? `Trang ${progressInfo.currentPage}/${progressInfo.totalPages} · `
                        : ''}
                      {progressInfo.percent}%
                    </span>
                  )}
                </div>
              </div>
              {progressInfo && progressInfo.totalPages > 0 && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${Math.max(4, progressInfo.percent)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {resumeCheckpoint && !converting && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3.5 text-xs text-amber-950 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-bold text-sm flex items-center gap-1.5 text-amber-950">
                    <PauseCircle className="h-4 w-4 text-amber-700 shrink-0" />
                    <span>
                      {resumeCheckpoint.pauseReason === 'quota_exhausted'
                        ? `Tạm dừng do Key API tạm quá hạn mức ở Trang ${resumeCheckpoint.pausedAtPage}/${resumeCheckpoint.totalVisualPages}`
                        : `Đã tạm dừng ở Trang ${resumeCheckpoint.pausedAtPage}/${resumeCheckpoint.totalVisualPages}`}
                    </span>
                  </p>
                  <p className="text-amber-900 leading-relaxed">
                    {resumeCheckpoint.pauseMessage} Toàn bộ dữ liệu các trang trước đó đã được giữ nguyên — bạn có thể chờ thêm ít phút (để hồi hạn mức RPM) hoặc đổi API Key khác, sau đó bấm{' '}
                    <strong>Tiếp tục phần còn lại</strong> để chạy nối tiếp ngay từ trang{' '}
                    <strong>{resumeCheckpoint.pausedAtPage}</strong>.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-mono font-bold text-amber-800 shrink-0">
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    Đã nghỉ {String(Math.floor(pauseElapsedSec / 60)).padStart(2, '0')}:
                    {String(pauseElapsedSec % 60).padStart(2, '0')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void handleConvert(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>
                    Tiếp tục từ Trang {resumeCheckpoint.pausedAtPage}/
                    {resumeCheckpoint.totalVisualPages}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openGeminiKeyModal(
                      'Bạn có thể thêm hoặc chuyển sang Google Gemini API Key khác rồi bấm "Tiếp tục" để chạy tiếp phần còn lại.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Đổi / Thêm API Key</span>
                </button>
              </div>
            </div>
          )}

          {errorText && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}
        </section>

        {/* Step 2: Conversion Summary + Immediate Word Download + Live Editor */}
        {convertedExam && (
          <section className="space-y-4">
            <div
              className={`rounded-2xl border p-4 sm:p-5 shadow-xs space-y-3 ${
                converting
                  ? 'border-blue-200 bg-blue-50/70'
                  : 'border-emerald-200 bg-emerald-50/80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {converting ? (
                    <Loader2 className="h-5 w-5 animate-spin text-blue-600 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <h2
                      className={`text-sm sm:text-base font-bold ${
                        converting ? 'text-blue-950' : 'text-emerald-950'
                      }`}
                    >
                      {converting
                        ? `Đang ghép nối trực tiếp từng trang: ${convertedExam.title}`
                        : resumeCheckpoint
                        ? `Đang tạm dừng ở Trang ${resumeCheckpoint.pausedAtPage}/${resumeCheckpoint.totalVisualPages}: ${convertedExam.title}`
                        : `Chuyển đổi hoàn tất: ${convertedExam.title}`}
                    </h2>
                    {summary && (
                      <p
                        className={`text-xs leading-relaxed ${
                          converting ? 'text-blue-900' : 'text-emerald-900'
                        }`}
                      >
                        Đã trích xuất{' '}
                        {examGroups.length >= 2 && (
                          <>
                            <strong>{examGroups.length} đề độc lập</strong> ·{' '}
                          </>
                        )}
                        <strong>{summary.totalCount} câu / mục</strong> từ{' '}
                        <strong>{summary.processedFiles.join(', ')}</strong> (model{' '}
                        <code className="font-mono font-semibold">{summary.modelUsed}</code>)
                        {(summary.directPagesCount || 0) > 0 && (
                          <>
                            {' '}
                            · Bóc tách trực tiếp{' '}
                            <strong>{summary.directPagesCount} trang PDF</strong> (0 gọi AI)
                          </>
                        )}
                        {(summary.textOnlyPagesCount || 0) > 0 && (
                          <>
                            {' '}
                            · Chuyển gọn text thuần{' '}
                            <strong>{summary.textOnlyPagesCount} trang</strong>
                          </>
                        )}
                        {summary.printedOriginalFigureCount > 0 && (
                          <>
                            {' '}
                            · Giữ nguyên <strong>{summary.printedOriginalFigureCount} hình gốc</strong> từ file in
                          </>
                        )}
                        {summary.handwrittenRebuiltCount > 0 && (
                          <>
                            {' '}
                            · Dựng lại{' '}
                            <strong>{summary.handwrittenRebuiltCount} hình vẽ tay thành hình chuẩn SGK</strong>
                          </>
                        )}
                        .
                      </p>
                    )}
                    {examGroups.length >= 2 && (() => {
                      const hasAnswersInConverted = [
                        ...convertedExam.multiple_choice,
                        ...convertedExam.true_false,
                        ...convertedExam.short_answer,
                        ...convertedExam.essay,
                      ].some(
                        (q) =>
                          q.answer_source === 'file' ||
                          Boolean((('explanation' in q ? q.explanation : q.solution) || '').trim())
                      );
                      const examEntries = !converting ? splitExamEntriesByLabel(convertedExam) : [];
                      return (
                        <div className="space-y-2 pt-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-bold text-indigo-800 mr-0.5">
                              Đã tách {examGroups.length} mã đề theo đúng thứ tự gốc:
                            </span>
                            {examGroups.map((grp) => {
                              const grpTotal =
                                grp.counts.multiple_choice +
                                grp.counts.true_false +
                                grp.counts.short_answer +
                                grp.counts.essay;
                              return (
                                <span
                                  key={grp.key}
                                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-800"
                                  title={grp.title}
                                >
                                  <span>{grp.label}</span>
                                  <span className="text-indigo-500">({grpTotal} câu)</span>
                                </span>
                              );
                            })}
                          </div>

                          {!converting && examEntries.length >= 2 && (
                            <div className="rounded-lg border border-indigo-200/80 bg-white/80 p-2.5 space-y-1.5">
                              <div className="text-[11px] font-bold text-indigo-900">
                                Tải riêng từng file Word theo đúng mã đề gốc ({examEntries.length} file · giữ nguyên thứ tự &amp; hình ảnh):
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {examEntries.map((entry) => {
                                  const grpTotal =
                                    entry.exam.multiple_choice.length +
                                    entry.exam.true_false.length +
                                    entry.exam.short_answer.length +
                                    entry.exam.essay.length;
                                  const entryExam: ParsedExamData = {
                                    ...entry.exam,
                                    ...(convertedExam.part_headings && !entry.exam.part_headings
                                      ? { part_headings: convertedExam.part_headings }
                                      : {}),
                                  };
                                  return (
                                    <ExportWordButton
                                      key={entry.key}
                                      exam={entryExam}
                                      db={db}
                                      size="sm"
                                      defaultMode={hasAnswersInConverted ? 'full' : 'exam_only'}
                                      buttonLabel={`${entry.label} (${grpTotal}c)`}
                                      onError={(msg) => setErrorText(msg)}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {!converting ? (
                  (() => {
                    const hasFileAnswersOrSolutions = [
                      ...convertedExam.multiple_choice,
                      ...convertedExam.true_false,
                      ...convertedExam.short_answer,
                      ...convertedExam.essay,
                    ].some(
                      (q) =>
                        q.answer_source === 'file' ||
                        Boolean((('explanation' in q ? q.explanation : q.solution) || '').trim())
                    );
                    return (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <ExportWordButton
                          exam={convertedExam}
                          db={db}
                          size="md"
                          defaultMode={hasFileAnswersOrSolutions ? 'full' : 'exam_only'}
                          buttonLabel={
                            hasFileAnswersOrSolutions
                              ? examGroups.length >= 2
                                ? `Tải Word ${examGroups.length} đề (Đề + Giải chi tiết) (.docx)`
                                : 'Tải file Word (Đề + Giải chi tiết) (.docx)'
                              : examGroups.length >= 2
                              ? `Tải 1 file Word gồm ${examGroups.length} đề (nguyên bản) (.docx)`
                              : 'Tải file Word (.docx)'
                          }
                          onError={(msg) => setErrorText(msg)}
                        />
                        {hasFileAnswersOrSolutions && (
                          <ExportWordButton
                            exam={convertedExam}
                            db={db}
                            size="md"
                            defaultMode="exam_only"
                            buttonLabel={
                              examGroups.length >= 2
                                ? `Chỉ tải ${examGroups.length} đề (không đáp án) (.docx)`
                                : 'Chỉ tải Phần Đề (.docx)'
                            }
                            onError={(msg) => setErrorText(msg)}
                          />
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 shrink-0">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang tiếp tục xử lý các trang còn lại...</span>
                  </span>
                )}
              </div>

              {summary && summary.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                  <span className="font-bold">Lưu ý tệp bỏ qua: </span>
                  {summary.warnings.join(' · ')}
                </div>
              )}

              {saveMessage && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    saveMessage.type === 'success'
                      ? 'border-emerald-300 bg-white text-emerald-900'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  <span>{saveMessage.text}</span>
                  {savedExamId && (
                    <div className="flex items-center gap-2">
                      <Link
                        href="/admin/exams"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <FolderKanban className="h-3.5 w-3.5" />
                        <span>Mở Kho đề thi</span>
                      </Link>
                      <Link
                        href={`/admin/exams/assign?examId=${savedExamId}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Giao đề ngay</span>
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>

            <ExamEditor
              exam={convertedExam}
              onChange={setConvertedExam}
              onSave={handleSaveToBank}
              saving={saving}
              saveLabel={savedExamId ? 'Cập nhật trong Kho đề' : 'Lưu vào Kho đề thi'}
              sourcePages={sourcePages}
              matrixContext={convertedExam.description}
            />
          </section>
        )}
      </main>
    </div>
  );
}
