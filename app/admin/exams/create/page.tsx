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
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { useSupabase } from '@/components/SupabaseProvider';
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
import type { ExamRecord, ParsedExamData } from '@/lib/types';

const EMPTY_EXAM: ParsedExamData = {
  title: 'Đề kiểm tra môn Toán',
  description: 'Cấu trúc 4 phần theo định hướng Bộ GD&ĐT',
  multiple_choice: [],
  true_false: [],
  short_answer: [],
  essay: [],
};

export default function CreateExamPage() {
  const { db, isConfigured } = useSupabase();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourcePages, setSourcePages] = useState<RenderedExamPage[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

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
    setClientGeminiKey(getSavedGeminiKey());
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { geminiConfigured?: boolean } | null) => {
        if (data) setServerGeminiReady(Boolean(data.geminiConfigured));
      })
      .catch(() => {});
  }, [loadExistingExams]);

  const handleSaveClientGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(clientGeminiKey);
    setGeminiSavedToast(true);
    setTimeout(() => setGeminiSavedToast(false), 2500);
  };

  const handleParseFile = async (rawFile: File) => {
    setSelectedFile(rawFile);
    setParsing(true);
    setParsingStatus('Đang chuẩn bị tài liệu đề thi...');
    setParseError(null);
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
        renderedPages.length > 0
          ? `Gemini AI đang đọc ${renderedPages.length} trang đề, giải toán & xác định tọa độ hình minh họa...`
          : 'Gemini AI đang bóc tách nội dung Word, giữ ảnh gốc & lập đáp án...'
      );

      const sendParseRequest = async () => {
        const formData = new FormData();
        formData.append('fileName', rawFile.name);
        if (renderedPages.length > 0) {
          renderedPages.forEach((p) => {
            formData.append('pages', p.uploadFile);
          });
        } else {
          formData.append('file', rawFile);
        }

        const savedKey = getSavedGeminiKey() || clientGeminiKey.trim();
        if (savedKey) {
          formData.append('geminiApiKey', savedKey);
        }

        const response = await fetch('/api/parse-exam', {
          method: 'POST',
          headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
          body: formData,
        });

        const rawResponseText = await response.text();
        let payload: { exam?: ParsedExamData; error?: string } = {};
        try {
          payload = rawResponseText
            ? (JSON.parse(rawResponseText) as { exam?: ParsedExamData; error?: string })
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
        throw new Error(
          payload.error || `Không thể phân tích đề thi (HTTP ${response.status}).`
        );
      }

      let finalExam = payload.exam;
      setSourcePages(renderedPages);
      if (renderedPages.length > 0) {
        finalExam = await attachCroppedFiguresFromPages(
          finalExam,
          renderedPages,
          (msg) => setParsingStatus(msg)
        );
      }

      setExamData(finalExam);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Lỗi kết nối tới Gemini API.'
      );
    } finally {
      setParsing(false);
      setParsingStatus('');
    }
  };

  const handleLoadExamToEdit = async (examRecord: ExamRecord) => {
    setSaveMessage(null);
    setSavedExamId(null);
    try {
      const rows = await listExamQuestions(db, examRecord.id);

      const loaded: ParsedExamData = {
        title: examRecord.title,
        description: examRecord.description || '',
        multiple_choice: rows
          .filter((q) => q.part === 'multiple_choice')
          .map((q, idx) => ({
            question_number: idx + 1,
            points: Number(q.points) || 0.25,
            prompt: q.content?.prompt || '',
            ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
            ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
            options: q.content?.options || [
              { label: 'A', text: '' },
              { label: 'B', text: '' },
              { label: 'C', text: '' },
              { label: 'D', text: '' },
            ],
            correct_answer: (q.answer?.correct || 'A') as 'A' | 'B' | 'C' | 'D',
            explanation: q.answer?.explanation || '',
          })),
        true_false: rows
          .filter((q) => q.part === 'true_false')
          .map((q, idx) => ({
            question_number: idx + 1,
            points: Number(q.points) || 1.0,
            prompt: q.content?.prompt || '',
            ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
            ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
            statements: (q.content?.statements || []).map((st) => ({
              label: st.label,
              text: st.text,
              is_true: Boolean(q.answer?.statements?.[st.label]),
            })),
            explanation: q.answer?.explanation || '',
          })),
        short_answer: rows
          .filter((q) => q.part === 'short_answer')
          .map((q, idx) => ({
            question_number: idx + 1,
            points: Number(q.points) || 0.5,
            prompt: q.content?.prompt || '',
            ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
            ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
            correct_answer: q.answer?.correct || '',
            accepted_variants: q.answer?.accepted_variants || [],
            explanation: q.answer?.explanation || '',
          })),
        essay: rows
          .filter((q) => q.part === 'essay')
          .map((q, idx) => ({
            question_number: idx + 1,
            points: Number(q.points) || 1.0,
            prompt: q.content?.prompt || '',
            ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
            ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
            solution: q.answer?.solution || '',
            rubric: q.answer?.rubric || [],
          })),
      };

      setEditingExamId(examRecord.id);
      setSourcePages([]);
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
      const { examId, questionCount } = await saveExamWithQuestions(db, {
        editingExamId,
        examData,
        sourceFilename: selectedFile?.name || null,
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
              Tải lên đề thi PDF, Ảnh (.jpg, .png) hoặc Word (.docx). AI tự bóc tách 4 phần, giải đáp án và chia thang điểm Rubric tự luận.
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
                setExamData({ ...EMPTY_EXAM });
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

        {/* Nếu server chưa có GEMINI_API_KEY, cho phép giáo viên nhập nhanh khóa Google AI Studio ngay tại đây */}
        {serverGeminiReady === false && (
          <form
            onSubmit={handleSaveClientGeminiKey}
            className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 text-xs text-indigo-950">
              <KeyRound className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                Máy chủ chưa cấu hình <code className="font-mono font-semibold">GEMINI_API_KEY</code>. Dán nhanh khóa Google AI Studio tại đây để bóc tách đề AI ngay:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 flex-1 max-w-md">
              <input
                type="password"
                value={clientGeminiKey}
                onChange={(e) => setClientGeminiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="flex-1 min-w-[180px] rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-mono focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {geminiSavedToast ? 'Đã lưu khóa!' : 'Lưu Gemini Key'}
              </button>
            </div>
          </form>
        )}

        {!isConfigured && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
            Đang ở chế độ <strong>Lưu cục bộ trên trình duyệt</strong>: đề thi sẽ lưu ngay trên máy này để bạn xem thử và thi thử. Để học sinh trên thiết bị khác vào thi online, hãy kết nối Supabase tại Trang chủ.
          </div>
        )}

        {/* Upload Zone */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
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
                    File Word (.docx) được trích xuất nội dung + ảnh công thức bằng Mammoth trước khi gửi AI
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

          {selectedFile && !parsing && !parseError && (
            <p className="text-xs text-slate-600">
              File vừa xử lý: <span className="font-semibold text-slate-900">{selectedFile.name}</span>
            </p>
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
              <div className="flex items-center gap-2">
                <Link
                  href="/admin/exams/assign"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Giao đề cho lớp ngay</span>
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
            saveLabel={editingExamId ? 'Cập nhật đề thi đã lưu' : 'Lưu đề thi'}
            sourcePages={sourcePages}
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
