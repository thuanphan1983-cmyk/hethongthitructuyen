'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  Filter,
  FolderKanban,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  Send,
  TableProperties,
  Trash2,
  Wand2,
  AlertCircle,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { ExamEditor } from './ExamEditor';
import { ExportWordButton } from './ExportWordButton';
import { SimilarExamModal, type GeneratedSimilarExamSummary } from './SimilarExamModal';
import {
  deleteExam,
  listExamQuestions,
  listExams,
  saveExamWithQuestions,
} from '@/lib/db';
import {
  examQuestionsToParsedData,
  inferExamGradeLevel,
  inferExamSubject,
  type ExamGradeFilter,
} from '@/lib/examMapper';
import type { ExamRecord, ParsedExamData } from '@/lib/types';

const GRADE_LABEL: Record<ExamGradeFilter, string> = {
  '12': 'Khối 12',
  '11': 'Khối 11',
  '10': 'Khối 10',
  other: 'Chung / Khác',
};

export function ExamBank() {
  const { db, teacherSession } = useSupabase();

  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | ExamGradeFilter>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  // Action feedback & inline editing mode
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
    createdExamId?: string;
  } | null>(null);
  const [similarSourceExam, setSimilarSourceExam] = useState<ExamRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Editor state when clicking "Xem & Sửa đề"
  const [loadingEditorId, setLoadingEditorId] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<ExamRecord | null>(null);
  const [editingData, setEditingData] = useState<ParsedExamData | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await listExams(db);
      setExams(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Không thể tải danh sách đề thi từ cơ sở dữ liệu.'
      );
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>(['Toán học']);
    for (const ex of exams) {
      set.add(inferExamSubject(ex));
    }
    return Array.from(set);
  }, [exams]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((ex) => {
      if (gradeFilter !== 'ALL' && inferExamGradeLevel(ex) !== gradeFilter) {
        return false;
      }
      if (subjectFilter !== 'ALL' && inferExamSubject(ex) !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${ex.title} ${ex.description || ''} ${ex.source_filename || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [exams, searchQuery, gradeFilter, subjectFilter]);

  const handleOpenEdit = async (examRecord: ExamRecord) => {
    setLoadingEditorId(examRecord.id);
    setNotice(null);
    try {
      const rows = await listExamQuestions(db, examRecord.id);
      const parsed = examQuestionsToParsedData(examRecord, rows);
      setEditingRecord(examRecord);
      setEditingData(parsed);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không tải được nội dung chi tiết của đề thi.',
      });
    } finally {
      setLoadingEditorId(null);
    }
  };

  const handleSaveEditedExam = async () => {
    if (!editingRecord || !editingData) return;

    const totalQuestions =
      editingData.multiple_choice.length +
      editingData.true_false.length +
      editingData.short_answer.length +
      editingData.essay.length;

    if (totalQuestions === 0) {
      setNotice({
        type: 'error',
        text: 'Đề thi phải có ít nhất 1 câu hỏi trước khi lưu.',
      });
      return;
    }

    setSavingEdit(true);
    setNotice(null);
    try {
      const { questionCount } = await saveExamWithQuestions(db, {
        editingExamId: editingRecord.id,
        examData: editingData,
        sourceFilename: editingRecord.source_filename,
      });
      setNotice({
        type: 'success',
        text: `Đã cập nhật đề thi "${editingData.title}" (${questionCount} câu hỏi) lên cơ sở dữ liệu.`,
      });
      setEditingRecord((prev) =>
        prev
          ? {
              ...prev,
              title: editingData.title,
              description: editingData.description,
              question_count: questionCount,
            }
          : prev
      );
      await loadExams();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi cập nhật đề thi.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSimilarCompleted = async (createdExams: GeneratedSimilarExamSummary[]) => {
    setSimilarSourceExam(null);
    await loadExams();
    if (createdExams.length === 0) return;

    const latest = createdExams[createdExams.length - 1];
    const titleSummary = createdExams.map((e) => `"${e.title}"`).join(', ');
    setNotice({
      type: 'success',
      text: `Đã tạo và lưu thành công ${createdExams.length} đề tương tự bằng AI (${titleSummary}).`,
      createdExamId: latest.examId,
    });
  };

  const handleDeleteExam = async (examRecord: ExamRecord) => {
    const confirmed = window.confirm(
      `Bạn có chắc chắn muốn xóa đề thi "${examRecord.title}"?\n\nLưu ý: Toàn bộ câu hỏi, phòng thi đã giao và kết quả bài làm của học sinh thuộc đề thi này cũng sẽ bị xóa khỏi cơ sở dữ liệu.`
    );
    if (!confirmed) return;

    setDeletingId(examRecord.id);
    setNotice(null);
    try {
      await deleteExam(db, examRecord.id);
      setExams((prev) => prev.filter((item) => item.id !== examRecord.id));
      if (editingRecord?.id === examRecord.id) {
        setEditingRecord(null);
        setEditingData(null);
      }
      setNotice({
        type: 'success',
        text: `Đã xóa đề thi "${examRecord.title}" khỏi kho đề.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể xóa đề thi.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  // ==================== CHẾ ĐỘ XEM & SỬA CHI TIẾT ĐỀ THI ====================
  if (editingRecord && editingData) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setEditingData(null);
                setNotice(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại Kho đề thi</span>
            </button>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                Đang xem &amp; chỉnh sửa đề trong kho
              </p>
              <h2 className="text-base font-bold text-slate-900">{editingData.title}</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ExportWordButton
              exam={editingData}
              size="md"
              onError={(msg) => setNotice({ type: 'error', text: msg })}
            />
            <Link
              href={`/admin/exams/assign?examId=${editingRecord.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Giao đề này ngay</span>
            </Link>
            <Link
              href={`/exam/${editingRecord.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Xem thử phòng thi</span>
            </Link>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-4 text-sm font-medium ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <ExamEditor
          exam={editingData}
          onChange={setEditingData}
          onSave={handleSaveEditedExam}
          saving={savingEdit}
          saveLabel="Cập nhật đề thi lên Database"
          showWordExport={false}
        />
      </div>
    );
  }

  // ==================== CHẾ ĐỘ DANH SÁCH KHO ĐỀ THI ====================
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FolderKanban className="h-6 w-6 text-blue-600" />
            <span>Kho đề thi</span>
          </h1>
          <p className="text-sm text-slate-600">
            Quản lý toàn bộ đề thi đã lưu trên cơ sở dữ liệu đám mây: xem, sửa đáp án, tạo đề tương tự bằng AI hoặc giao đề ngay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadExams}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <Link
            href="/admin/matrix"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-100"
          >
            <TableProperties className="h-4 w-4" />
            <span>Tạo Ma trận &amp; Đặc tả</span>
          </Link>
          <Link
            href="/admin/exams/create"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Tạo đề AI mới</span>
          </Link>
        </div>
      </div>

      {/* Thanh tìm kiếm & bộ lọc */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên đề thi, mô tả hoặc tên file gốc..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-3 py-2 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as 'ALL' | ExamGradeFilter)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">Tất cả khối lớp</option>
              <option value="12">Khối 12</option>
              <option value="11">Khối 11</option>
              <option value="10">Khối 10</option>
              <option value="other">Khối khác / Chung</option>
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">Tất cả môn học</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  Môn {sub}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
          <span>
            Đang hiển thị <strong className="text-slate-900">{filteredExams.length}</strong> /{' '}
            <strong className="text-slate-900">{exams.length}</strong> đề thi trong kho
          </span>
          {(searchQuery || gradeFilter !== 'ALL' || subjectFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setGradeFilter('ALL');
                setSubjectFilter('ALL');
              }}
              className="font-semibold text-blue-600 hover:underline"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Thông báo thao tác */}
      {notice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {notice.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>

          {notice.createdExamId && (
            <button
              type="button"
              onClick={() => {
                const created = exams.find((ex) => ex.id === notice.createdExamId);
                if (created) void handleOpenEdit(created);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Xem &amp; Sửa đề mới</span>
            </button>
          )}
        </div>
      )}

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Danh sách đề thi */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <span>Đang tải danh sách đề thi từ cơ sở dữ liệu...</span>
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <FolderKanban className="h-10 w-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            {exams.length === 0
              ? 'Kho đề thi chưa có đề nào được lưu.'
              : 'Không tìm thấy đề thi nào khớp với từ khóa hoặc bộ lọc.'}
          </p>
          <p className="text-xs text-slate-500">
            Hãy vào mục &ldquo;Tạo đề AI&rdquo; để bóc tách đề từ file PDF/Word/Ảnh rồi bấm &ldquo;Lưu đề vào kho&rdquo;.
          </p>
          <div className="pt-1">
            <Link
              href="/admin/exams/create"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Đi tới Tạo đề AI</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredExams.map((exam) => {
            const grade = inferExamGradeLevel(exam);
            const subject = inferExamSubject(exam);
            const isDeleting = deletingId === exam.id;
            const isOpeningEdit = loadingEditorId === exam.id;

            return (
              <div
                key={exam.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {GRADE_LABEL[grade]}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {subject}
                    </span>
                    {exam.source_filename && (
                      <span
                        title={exam.source_filename}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600 max-w-[200px] truncate"
                      >
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="truncate">{exam.source_filename}</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="text-base font-bold text-slate-900 leading-snug">
                      {exam.title}
                    </h2>
                    {exam.description && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {exam.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                      <HelpCircle className="h-3.5 w-3.5 text-blue-600" />
                      <span>{exam.question_count ?? 0} câu hỏi</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Thang điểm: {exam.total_points} đ</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>{new Date(exam.created_at).toLocaleString('vi-VN')}</span>
                    </span>
                  </div>
                </div>

                {/* Các thao tác nhanh */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(exam)}
                    disabled={isOpeningEdit}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {isOpeningEdit ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    ) : (
                      <Edit3 className="h-3.5 w-3.5 text-blue-600" />
                    )}
                    <span>Xem &amp; Sửa đề</span>
                  </button>

                  <ExportWordButton
                    examRecord={exam}
                    db={db}
                    size="sm"
                    onError={(msg) => setNotice({ type: 'error', text: msg })}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setSimilarSourceExam(exam);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    title="Dùng Gemini AI tạo 1–5 đề tương tự từ đề này"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Tạo đề tương tự</span>
                  </button>

                  <Link
                    href={`/admin/exams/assign?examId=${exam.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 shadow-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Giao đề ngay</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => handleDeleteExam(exam)}
                    disabled={isDeleting}
                    className="ml-auto inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                    title="Xóa đề thi khỏi kho"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Xóa đề</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SimilarExamModal
        isOpen={Boolean(similarSourceExam)}
        db={db}
        sourceExam={similarSourceExam}
        existingTitles={exams.map((ex) => ex.title)}
        teacherSession={teacherSession}
        onClose={() => setSimilarSourceExam(null)}
        onPartialSaved={() => {
          void loadExams();
        }}
        onCompleted={handleSimilarCompleted}
      />
    </div>
  );
}
