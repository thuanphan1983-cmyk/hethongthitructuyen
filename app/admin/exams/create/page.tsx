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
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ExamEditor } from '@/components/ExamEditor';
import { useSupabase } from '@/components/SupabaseProvider';
import { compressHandwritingImage } from '@/lib/imageCompression';
import type { ExamQuestionRecord, ExamRecord, ParsedExamData } from '@/lib/types';

const EMPTY_EXAM: ParsedExamData = {
  title: 'Đề kiểm tra môn Toán',
  description: 'Cấu trúc 4 phần theo định hướng Bộ GD&ĐT',
  multiple_choice: [],
  true_false: [],
  short_answer: [],
  essay: [],
};

const SAMPLE_MATH_12_EXAM: ParsedExamData = {
  title: 'Đề kiểm tra Minh họa Toán 12 (4 phần chuẩn Bộ GD&ĐT)',
  description: 'Khảo sát hàm số, Nguyên hàm - Tích phân và Hình học không gian Oxyz',
  multiple_choice: [
    {
      question_number: 1,
      points: 0.25,
      prompt: 'Cho hàm số $y = x^3 - 3x^2 + 2$. Số điểm cực trị của hàm số đã cho là:',
      options: [
        { label: 'A', text: '$2$' },
        { label: 'B', text: '$1$' },
        { label: 'C', text: '$0$' },
        { label: 'D', text: '$3$' },
      ],
      correct_answer: 'A',
      explanation: "Ta có $y' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$, nên hàm số có 2 điểm cực trị.",
    },
    {
      question_number: 2,
      points: 0.25,
      prompt: 'Tập nghiệm của bất phương trình $\\log_2(x - 1) < 3$ là:',
      options: [
        { label: 'A', text: '$(1; 9)$' },
        { label: 'B', text: '$(-\\infty; 9)$' },
        { label: 'C', text: '$(1; 7)$' },
        { label: 'D', text: '$(9; +\\infty)$' },
      ],
      correct_answer: 'A',
      explanation: 'Điều kiện $x > 1$ và $x - 1 < 2^3 = 8 \\Leftrightarrow 1 < x < 9$.',
    },
  ],
  true_false: [
    {
      question_number: 1,
      points: 1.0,
      prompt: 'Cho hàm số $f(x) = \\frac{x^2 - 3x + 3}{x - 1}$. Xét tính đúng sai của các mệnh đề sau:',
      statements: [
        { label: 'a', text: 'Tập xác định của hàm số là $D = \\mathbb{R} \\setminus \\{1\\}$.', is_true: true },
        { label: 'b', text: 'Đạo hàm của hàm số là $f\'(x) = \\frac{x^2 - 2x}{(x - 1)^2}$.', is_true: true },
        { label: 'c', text: 'Hàm số đạt cực đại tại $x = 2$.', is_true: false },
        { label: 'd', text: 'Đồ thị hàm số có đường tiệm cận xiên là $y = x - 2$.', is_true: true },
      ],
      explanation: 'Biến đổi $f(x) = x - 2 + \\frac{1}{x - 1}$, suy ra tiệm cận xiên $y = x - 2$ và $x = 0$ là cực đại, $x = 2$ là cực tiểu.',
    },
  ],
  short_answer: [
    {
      question_number: 1,
      points: 0.5,
      prompt: 'Tính giá trị của tích phân $I = \\int_1^2 \\left(3x^2 + 2x\\right)\\,dx$.',
      correct_answer: '10',
      accepted_variants: ['10.0'],
      explanation: '$I = \\left.(x^3 + x^2)\\right|_1^2 = (8 + 4) - (1 + 1) = 10$.',
    },
  ],
  essay: [
    {
      question_number: 1,
      points: 2.0,
      prompt: 'Tìm giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = x^3 - 3x + 4$ trên đoạn $[0; 2]$.',
      solution:
        "Hàm số liên tục trên $[0; 2]$. Ta có $y' = 3x^2 - 3 = 0 \\Leftrightarrow x = 1 \\in [0; 2]$ (loại $x = -1$). Tính $y(0) = 4$, $y(1) = 2$, $y(2) = 6$. Vậy $\\max_{[0;2]} y = 6$ tại $x = 2$ và $\\min_{[0;2]} y = 2$ tại $x = 1$.",
      rubric: [
        { step: 'Bước 1', description: "Tính đúng đạo hàm $y' = 3x^2 - 3$ và tìm nghiệm $x = 1 \\in [0; 2]$.", points: 0.75 },
        { step: 'Bước 2', description: 'Tính đúng các giá trị $y(0) = 4$, $y(1) = 2$, $y(2) = 6$.', points: 0.75 },
        { step: 'Bước 3', description: 'Kết luận chính xác $\\max = 6$ và $\\min = 2$.', points: 0.5 },
      ],
    },
  ],
};

export default function CreateExamPage() {
  const { supabase, isConfigured } = useSupabase();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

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

  const handleParseFile = async (rawFile: File) => {
    setSelectedFile(rawFile);
    setParsing(true);
    setParseError(null);
    setSavedExamId(null);
    setSaveMessage(null);
    setEditingExamId(null);

    try {
      let fileToSend = rawFile;

      // Nén ảnh lớn để tránh vượt giới hạn 4.5MB payload của Vercel Function
      if (rawFile.type.startsWith('image/') && rawFile.size > 3.5 * 1024 * 1024) {
        const compressed = await compressHandwritingImage(rawFile, 2000);
        fileToSend = compressed.file;
      } else if (rawFile.size > 4.4 * 1024 * 1024) {
        throw new Error(
          'Dung lượng tệp PDF/Word vượt quá 4.4 MB (giới hạn serverless Vercel). Vui lòng nén nhẹ file hoặc chuyển thành ảnh/Word gọn hơn.'
        );
      }

      const formData = new FormData();
      formData.append('file', fileToSend);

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

  const handleLoadExamToEdit = async (examRecord: ExamRecord) => {
    if (!supabase) return;
    setSaveMessage(null);
    setSavedExamId(null);
    try {
      const { data: qData, error } = await supabase
        .from('exam_questions')
        .select('*')
        .eq('exam_id', examRecord.id)
        .order('question_number', { ascending: true });
      if (error) throw error;

      const rows = (qData || []) as ExamQuestionRecord[];
      const loaded: ParsedExamData = {
        title: examRecord.title,
        description: examRecord.description || '',
        multiple_choice: rows
          .filter((q) => q.part === 'multiple_choice')
          .map((q, idx) => ({
            question_number: idx + 1,
            points: Number(q.points) || 0.25,
            prompt: q.content?.prompt || '',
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
            solution: q.answer?.solution || '',
            rubric: q.answer?.rubric || [],
          })),
      };

      setEditingExamId(examRecord.id);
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
    if (!supabase || !examData) {
      setSaveMessage({
        type: 'error',
        text: 'Chưa kết nối được Supabase. Hãy cấu hình Supabase tại Trang chủ hoặc Vercel Environment Variables.',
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

      let targetExamId = editingExamId;

      if (targetExamId) {
        const { error: updateErr } = await supabase
          .from('exams')
          .update({
            title: examData.title.trim() || 'Đề kiểm tra môn Toán',
            description: examData.description.trim() || null,
            total_points: totalPoints,
          })
          .eq('id', targetExamId);
        if (updateErr) throw new Error(updateErr.message);

        await supabase.from('exam_questions').delete().eq('exam_id', targetExamId);
      } else {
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
        targetExamId = insertedExam.id as string;
      }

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
          exam_id: targetExamId!,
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
          exam_id: targetExamId!,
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
          exam_id: targetExamId!,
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
          exam_id: targetExamId!,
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

      setSavedExamId(targetExamId);
      setEditingExamId(targetExamId);
      setSaveMessage({
        type: 'success',
        text: `Đã lưu thành công đề thi "${examData.title}" (${questionRows.length} câu hỏi).`,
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
      if (editingExamId === id) {
        setEditingExamId(null);
      }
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

        {!isConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Lưu ý: Cần kết nối Supabase tại{' '}
            <Link href="/" className="font-semibold underline">
              Trang chủ
            </Link>{' '}
            và cấu hình <code className="font-mono">GEMINI_API_KEY</code> trên Vercel để phân tích và lưu đề thi.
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
            saveLabel={editingExamId ? 'Cập nhật đề thi đã lưu' : 'Lưu đề thi vào Supabase'}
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
