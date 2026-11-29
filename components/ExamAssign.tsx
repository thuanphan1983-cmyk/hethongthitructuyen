'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Send,
  Clock,
  Shuffle,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  BarChart3,
  Loader2,
  KeyRound,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import type {
  ClassRecord,
  ExamAssignmentRecord,
  ExamRecord,
} from '@/lib/types';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ExamAssign() {
  const { supabase } = useSupabase();
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [assignments, setAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [startTime, setStartTime] = useState(() => toLocalDateTimeInput(new Date()));
  const [endTime, setEndTime] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  );
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [requireAccessCode, setRequireAccessCode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [examsRes, classesRes, assignRes] = await Promise.all([
        supabase.from('exams').select('*').order('created_at', { ascending: false }),
        supabase.from('classes').select('*').order('name', { ascending: true }),
        supabase
          .from('exam_assignments')
          .select('*, exams(*), classes(*)')
          .order('created_at', { ascending: false }),
      ]);

      const examList = (examsRes.data || []) as ExamRecord[];
      const classList = (classesRes.data || []) as ClassRecord[];
      const assignList = (assignRes.data || []) as ExamAssignmentRecord[];

      setExams(examList);
      setClasses(classList);
      setAssignments(assignList);

      if (examList.length > 0 && !selectedExamId) {
        setSelectedExamId(examList[0].id);
      }
    } catch (err) {
      console.error('Lỗi tải dữ liệu giao đề:', err);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedExamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleClass = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    if (!selectedExamId) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn đề thi cần giao.' });
      return;
    }
    if (selectedClassIds.length === 0) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn ít nhất một lớp học.' });
      return;
    }

    const startIso = new Date(startTime).toISOString();
    const endIso = new Date(endTime).toISOString();
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setFeedback({
        type: 'error',
        text: 'Thời gian đóng đề phải lớn hơn thời gian mở đề.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const rows = selectedClassIds.map((classId) => ({
        exam_id: selectedExamId,
        class_id: classId,
        start_time: startIso,
        end_time: endIso,
        duration_minutes: Math.max(1, Number(durationMinutes) || 45),
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        require_access_code: requireAccessCode,
      }));

      const { error } = await supabase
        .from('exam_assignments')
        .upsert(rows, { onConflict: 'exam_id,class_id' });

      if (error) {
        throw new Error(error.message);
      }

      setFeedback({
        type: 'success',
        text: `Đã giao đề và cấu hình phòng thi cho ${rows.length} lớp thành công.`,
      });
      setSelectedClassIds([]);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi giao đề.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (!supabase) return;
    if (!window.confirm('Hủy cấu hình phòng thi cho lớp này?')) return;
    const { error } = await supabase.from('exam_assignments').delete().eq('id', id);
    if (!error) {
      setAssignments((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleCopyExamLink = async (examId: string, assignId: string) => {
    const url = `${window.location.origin}/exam/${examId}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(assignId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Đang tải danh sách đề thi và lớp học...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Form giao đề */}
      <form
        onSubmit={handleAssignSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chọn đề thi */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              1. Chọn đề thi cần giao
            </label>
            {exams.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                Chưa có đề thi nào.{' '}
                <Link href="/admin/exams/create" className="text-blue-600 font-semibold underline">
                  Tạo đề thi mới ngay
                </Link>
              </div>
            ) : (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.total_points} đ)
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Chọn lớp */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                2. Chọn lớp áp dụng ({selectedClassIds.length} lớp đã chọn)
              </label>
              {classes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedClassIds(
                      selectedClassIds.length === classes.length
                        ? []
                        : classes.map((c) => c.id)
                    )
                  }
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {selectedClassIds.length === classes.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
              )}
            </div>

            {classes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                Chưa có lớp học nào.{' '}
                <Link href="/admin/classes" className="text-blue-600 font-semibold underline">
                  Tạo lớp học
                </Link>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {classes.map((cls) => {
                  const checked = selectedClassIds.includes(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-500 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleClass(cls.id)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Lớp {cls.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cài đặt thời gian */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-100 pt-5">
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              3. Thời gian làm bài (phút)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10) || 45)}
                className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-blue-500 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {[15, 45, 60, 90].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDurationMinutes(preset)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                      durationMinutes === preset
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {preset}p
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Thời gian mở đề
            </label>
            <input
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Thời gian đóng đề
            </label>
            <input
              type="datetime-local"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Tùy chọn trộn đề & bảo mật */}
        <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 pt-5">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <Shuffle className="h-4 w-4 text-slate-500" />
            <span>Đảo thứ tự câu hỏi trong mỗi phần</span>
          </label>

          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={shuffleOptions}
              onChange={(e) => setShuffleOptions(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <Shuffle className="h-4 w-4 text-slate-500" />
            <span>Đảo phương án A, B, C, D</span>
          </label>

          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={requireAccessCode}
              onChange={(e) => setRequireAccessCode(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <KeyRound className="h-4 w-4 text-slate-500" />
            <span>Bắt buộc nhập Mã truy cập cá nhân</span>
          </label>
        </div>

        {feedback && (
          <div
            className={`rounded-lg px-4 py-3 text-sm font-medium ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || exams.length === 0 || classes.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>Xác nhận Giao đề &amp; Mở phòng thi</span>
          </button>
        </div>
      </form>

      {/* Danh sách phòng thi đã giao */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          Danh sách Phòng thi đã cấu hình ({assignments.length})
        </h2>

        {assignments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            Chưa có phòng thi nào được giao.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Đề thi
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Lớp
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Thời lượng
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Mở / Đóng đề
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Cấu hình
                  </th>
                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {assignments.map((item) => {
                  const now = Date.now();
                  const startMs = new Date(item.start_time).getTime();
                  const endMs = new Date(item.end_time).getTime();
                  const statusLabel =
                    now < startMs ? 'Chưa mở' : now > endMs ? 'Đã đóng' : 'Đang mở';
                  const statusColor =
                    now < startMs
                      ? 'bg-amber-50 text-amber-700'
                      : now > endMs
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-emerald-50 text-emerald-700';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-medium text-slate-900">
                        <div>{item.exams?.title || 'Đề thi'}</div>
                        <span
                          className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusColor}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                          {item.classes?.name || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {item.duration_minutes} phút
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        <div>Mở: {new Date(item.start_time).toLocaleString('vi-VN')}</div>
                        <div>Đóng: {new Date(item.end_time).toLocaleString('vi-VN')}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 space-y-1">
                        {item.shuffle_questions && (
                          <div className="inline-block mr-1 rounded bg-slate-100 px-1.5 py-0.5">
                            Đảo câu
                          </div>
                        )}
                        {item.shuffle_options && (
                          <div className="inline-block mr-1 rounded bg-slate-100 px-1.5 py-0.5">
                            Đảo A/B/C/D
                          </div>
                        )}
                        {item.require_access_code && (
                          <div className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">
                            Cần mã PIN
                          </div>
                        )}
                        {!item.shuffle_questions &&
                          !item.shuffle_options &&
                          !item.require_access_code && <span>Mặc định</span>}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyExamLink(item.exam_id, item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Sao chép link phòng thi gửi học sinh"
                          >
                            {copiedId === item.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="text-emerald-700">Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy link</span>
                              </>
                            )}
                          </button>

                          <Link
                            href={`/exam/${item.exam_id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Phòng thi</span>
                          </Link>

                          <Link
                            href={`/admin/results/${item.exam_id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                            <span>Điểm</span>
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleDeleteAssignment(item.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Xóa phòng thi"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
