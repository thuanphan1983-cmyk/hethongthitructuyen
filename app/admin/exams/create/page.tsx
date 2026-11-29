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
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { useSupabase } from '@/components/SupabaseProvider';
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
  const { supabase, isConfigured } = useSupabase();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [examData, setExamData] = useState<ParsedExamData | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedExamId, setSavedExamId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [existingExams, setExistingExams] = useState<ExamRecord[]>([]);

  const loadExistingExams = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('exams')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) {
      setExistingExams(data as ExamRecord[]);
    }
  }, [supabase]);

  useEffect(() => {
    loadExistingExams();
  }, [loadExistingExams]);

  const handleParseFile = async (fileToParse: File) => {
    setSelectedFile(fileToParse);
    setParsing(true);
    setParseError(null);
    setSavedExamId(null);
    setSaveMessage(null);

    try {
      const formData = new FormData();
      formData.append('file', fileToParse);

      const response = await fetch('/api/parse-exam', {
        method: 'POST',
        body: formData,
      });

      const payload = (await response.json()) as {
        exam?: ParsedExamData;
        error?: string;
      };

      if (!response.ok || !payload.exam) {
        throw new Error(payload.error || 'Không thể phân tích đề thi.');
      }

      setExamData(payload.exam);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Lỗi kết nối tới Gemini API.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleSaveExam = async () => {
    if (!supabase || !examData) {
      setSaveMessage({
        type: 'error',
        text: 'Chưa kết nối được Supabase. Hãy kiểm tra file .env.local.',
      });
      return;
    }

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
      const totalPoints =
        Math.round(
          (examData.multiple_choice.reduce((s, q) => s + (Number(q.points) || 0), 0) +
            examData.true_false.reduce((s, q) => s + (Number(q.points) || 0), 0) +
            examData.short_answer.reduce((s, q) => s + (Number(q.points) || 0), 0) +
            examData.essay.reduce((s, q) => s + (Number(q.points) || 0), 0)) *
            100
        ) / 100;

      const { data: insertedExam, error: examErr } = await supabase
        .from('exams')
        .insert({
          title: examData.title.trim() || 'Đề kiểm tra môn Toán',
          description: examData.description.trim() || null,
          total_points: totalPoints,
          source_filename: selectedFile?.name || null,
        })
        .select('*')
        .single();

      if (examErr || !insertedExam) {
        throw new Error(examErr?.message || 'Không thể lưu thông tin đề thi.');
      }

      const examId = insertedExam.id as string;
      const questionRows: Array<{
        exam_id: string;
        part: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
        question_number: number;
        points: number;
        content: Record<string, unknown>;
        answer: Record<string, unknown>;
      }> = [];

      examData.multiple_choice.forEach((q, idx) => {
        questionRows.push({
          exam_id: examId,
          part: 'multiple_choice',
          question_number: idx + 1,
          points: Number(q.points) || 0.25,
          content: {
            prompt: q.prompt,
            options: q.options,
          },
          answer: {
            correct: q.correct_answer,
            explanation: q.explanation,
          },
        });
      });

      examData.true_false.forEach((q, idx) => {
        const statementAnswers: Record<string, boolean> = {};
        q.statements.forEach((st) => {
          statementAnswers[st.label] = Boolean(st.is_true);
        });
        questionRows.push({
          exam_id: examId,
          part: 'true_false',
          question_number: idx + 1,
          points: Number(q.points) || 1.0,
          content: {
            prompt: q.prompt,
            statements: q.statements.map((st) => ({
              label: st.label,
              text: st.text,
            })),
          },
          answer: {
            statements: statementAnswers,
            explanation: q.explanation,
          },
        });
      });

      examData.short_answer.forEach((q, idx) => {
        questionRows.push({
          exam_id: examId,
          part: 'short_answer',
          question_number: idx + 1,
          points: Number(q.points) || 0.5,
          content: {
            prompt: q.prompt,
          },
          answer: {
            correct: q.correct_answer,
            accepted_variants: q.accepted_variants,
            explanation: q.explanation,
          },
        });
      });

      examData.essay.forEach((q, idx) => {
        questionRows.push({
          exam_id: examId,
          part: 'essay',
          question_number: idx + 1,
          points: Number(q.points) || 1.0,
          content: {
            prompt: q.prompt,
          },
          answer: {
            solution: q.solution,
            rubric: q.rubric,
          },
        });
      });

      const { error: qErr } = await supabase
        .from('exam_questions')
        .insert(questionRows);

      if (qErr) {
        throw new Error(qErr.message);
      }

      setSavedExamId(examId);
      setSaveMessage({
        type: 'success',
        text: `Đã lưu thành công đề thi "${insertedExam.title}" (${questionRows.length} câu hỏi).`,
      });
      await loadExistingExams();
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi lưu đề thi vào Supabase.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedExam = async (id: string) => {
    if (!supabase) return;
    if (!window.confirm('Xóa đề thi này? Toàn bộ câu hỏi và bài nộp liên quan sẽ bị xóa.')) {
      return;
    }
    const { error } = await supabase.from('exams').delete().eq('id', id);
    if (!error) {
      setExistingExams((prev) => prev.filter((item) => item.id !== id));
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
          <button
            type="button"
            onClick={() => {
              setExamData({ ...EMPTY_EXAM });
              setSavedExamId(null);
              setSaveMessage(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Soạn đề mới thủ công</span>
          </button>
        </div>

        {!isConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Lưu ý: Cần cấu hình Supabase và <code className="font-mono">GEMINI_API_KEY</code> trong <code className="font-mono">.env.local</code> để phân tích và lưu đề thi.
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
                  Gemini 2.5 Pro đang đọc tài liệu &amp; giải đề Toán...
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  Quá trình bóc tách công thức LaTeX, tạo đáp án và Rubric thường mất 15 - 45 giây.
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
                  <div className="flex items-center gap-2">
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
