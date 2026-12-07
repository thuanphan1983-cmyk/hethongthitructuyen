'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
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
  MessageSquareShare,
  Link2,
  Users,
  ShieldAlert,
  ShieldOff,
  BookOpenCheck,
  Clock3,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import {
  deleteAssignment,
  listAssignmentsWithDetails,
  listClasses,
  listExams,
  updateAssignmentAntiCheat,
  updateAssignmentSolutionVisibility,
  upsertAssignments,
} from '@/lib/db';
import type {
  AssignmentSolutionVisibility,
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
  const { db } = useSupabase();
  const searchParams = useSearchParams();
  const preselectedExamId = searchParams.get('examId') || '';
  const preselectedExamIdsRaw = searchParams.get('examIds') || '';
  const preselectedClassId = searchParams.get('classId') || '';
  const appliedPreselectRef = useRef<string>('');
  const appliedPreselectPoolRef = useRef<string>('');
  const appliedPreselectClassRef = useRef<string>('');

  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [assignments, setAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const [assignMode, setAssignMode] = useState<'single' | 'pool'>('single');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedPoolExamIds, setSelectedPoolExamIds] = useState<string[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [openClassSelected, setOpenClassSelected] = useState(false);
  const [openClassAllowRetake, setOpenClassAllowRetake] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [startTime, setStartTime] = useState(() => toLocalDateTimeInput(new Date()));
  const [endTime, setEndTime] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  );
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [requireAccessCode, setRequireAccessCode] = useState(false);
  const [antiCheatEnabled, setAntiCheatEnabled] = useState(true);
  const [solutionVisibility, setSolutionVisibility] =
    useState<AssignmentSolutionVisibility>('on_submit');
  const [togglingAntiCheatId, setTogglingAntiCheatId] = useState<string | null>(null);
  const [togglingSolVisId, setTogglingSolVisId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [recentLinks, setRecentLinks] = useState<ExamAssignmentRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedZaloId, setCopiedZaloId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [examList, classList, assignList] = await Promise.all([
        listExams(db),
        listClasses(db),
        listAssignmentsWithDetails(db),
      ]);

      setExams(examList);
      setClasses(classList);
      setAssignments(assignList);

      if (
        preselectedExamIdsRaw &&
        appliedPreselectPoolRef.current !== preselectedExamIdsRaw
      ) {
        const parsedIds = Array.from(
          new Set(
            preselectedExamIdsRaw
              .split(',')
              .map((s) => s.trim())
              .filter((id) => examList.some((ex) => ex.id === id))
          )
        );
        if (parsedIds.length >= 2) {
          setAssignMode('pool');
          setSelectedPoolExamIds(parsedIds);
          setSelectedExamId(parsedIds[0]);
          appliedPreselectPoolRef.current = preselectedExamIdsRaw;
        } else if (parsedIds.length === 1) {
          setSelectedExamId(parsedIds[0]);
          setSelectedPoolExamIds([parsedIds[0]]);
          appliedPreselectPoolRef.current = preselectedExamIdsRaw;
        }
      } else if (
        preselectedExamId &&
        appliedPreselectRef.current !== preselectedExamId &&
        examList.some((ex) => ex.id === preselectedExamId)
      ) {
        setSelectedExamId(preselectedExamId);
        setSelectedPoolExamIds([preselectedExamId]);
        appliedPreselectRef.current = preselectedExamId;
      } else if (examList.length > 0 && !selectedExamId) {
        setSelectedExamId(examList[0].id);
        setSelectedPoolExamIds((prev) => (prev.length > 0 ? prev : [examList[0].id]));
      }

      if (
        preselectedClassId &&
        appliedPreselectClassRef.current !== preselectedClassId &&
        classList.some((cls) => cls.id === preselectedClassId)
      ) {
        setSelectedClassIds((prev) =>
          prev.includes(preselectedClassId) ? prev : [...prev, preselectedClassId]
        );
        appliedPreselectClassRef.current = preselectedClassId;
      }
    } catch (err) {
      console.error('Lỗi tải dữ liệu giao đề:', err);
    } finally {
      setLoading(false);
    }
  }, [db, selectedExamId, preselectedExamId, preselectedExamIdsRaw, preselectedClassId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleClass = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const togglePoolExam = (examId: string) => {
    setSelectedPoolExamIds((prev) => {
      const next = prev.includes(examId)
        ? prev.filter((id) => id !== examId)
        : [...prev, examId];
      if (next.length > 0 && !selectedExamId) {
        setSelectedExamId(next[0]);
      }
      return next;
    });
  };

  const handleSelectSimilarFamily = () => {
    const anchorId = selectedPoolExamIds[0] || selectedExamId || exams[0]?.id;
    const anchorExam = exams.find((e) => e.id === anchorId);
    if (!anchorExam) return;
    const normalizeBaseTitle = (title: string) =>
      title
        .replace(/\(\s*tương tự[^)]*\)/gi, '')
        .replace(/\[\s*tương tự[^\]]*\]/gi, '')
        .replace(/\(\s*mã[^)]*\)/gi, '')
        .replace(/-\s*mã\s*đề\s*[a-z0-9]+/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const base = normalizeBaseTitle(anchorExam.title);
    if (!base) return;
    const matchedIds = exams
      .filter((e) => {
        const curBase = normalizeBaseTitle(e.title);
        return curBase === base || curBase.startsWith(base) || base.startsWith(curBase);
      })
      .map((e) => e.id);
    if (matchedIds.length >= 2) {
      setSelectedPoolExamIds(matchedIds);
      setSelectedExamId(matchedIds[0]);
      setFeedback({
        type: 'success',
        text: `Đã chọn tự động ${matchedIds.length} đề cùng nhóm tương tự.`,
      });
    } else {
      setFeedback({
        type: 'error',
        text: 'Không tìm thấy thêm đề cùng tên gốc. Bạn hãy tích chọn thủ công các đề muốn trộn vào link.',
      });
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const effectivePoolIds =
      assignMode === 'pool'
        ? selectedPoolExamIds
        : selectedExamId
        ? [selectedExamId]
        : [];

    if (effectivePoolIds.length === 0) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn đề thi cần giao.' });
      return;
    }
    if (assignMode === 'pool' && effectivePoolIds.length < 2) {
      setFeedback({
        type: 'error',
        text: 'Chế độ giao nhiều đề vào 1 link cần chọn ít nhất 2 đề thi.',
      });
      return;
    }
    if (!openClassSelected && selectedClassIds.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Vui lòng chọn ít nhất một lớp học hoặc bật "Lớp tự do (Không cần danh sách sẵn)".',
      });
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
      const duration = Math.max(1, Number(durationMinutes) || 45);
      const primaryExamId = effectivePoolIds[0];
      const rows = [
        ...selectedClassIds.map((classId) => ({
          exam_id: primaryExamId,
          exam_pool_ids: effectivePoolIds,
          class_id: classId,
          is_open_class: false,
          max_attempts: 1,
          start_time: startIso,
          end_time: endIso,
          duration_minutes: duration,
          shuffle_questions: shuffleQuestions,
          shuffle_options: shuffleOptions,
          require_access_code: requireAccessCode,
          anti_cheat_enabled: antiCheatEnabled,
          solution_visibility: solutionVisibility,
        })),
        ...(openClassSelected
          ? [
              {
                exam_id: primaryExamId,
                exam_pool_ids: effectivePoolIds,
                class_id: null,
                is_open_class: true,
                max_attempts: openClassAllowRetake ? 2 : 1,
                start_time: startIso,
                end_time: endIso,
                duration_minutes: duration,
                shuffle_questions: shuffleQuestions,
                shuffle_options: shuffleOptions,
                require_access_code: false,
                anti_cheat_enabled: antiCheatEnabled,
                solution_visibility: solutionVisibility,
              },
            ]
          : []),
      ];

      const savedAssignments = await upsertAssignments(db, rows);

      setRecentLinks(savedAssignments);
      setFeedback({
        type: 'success',
        text:
          effectivePoolIds.length > 1
            ? `Đã giao nhóm ${effectivePoolIds.length} đề vào ${savedAssignments.length} link phòng thi chung (mỗi học sinh vào thi sẽ gặp ngẫu nhiên 1 trong ${effectivePoolIds.length} đề này).`
            : `Đã giao đề và mở ${savedAssignments.length} link phòng thi thành công.`,
      });
      setSelectedClassIds([]);
      setOpenClassSelected(false);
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

  const handleToggleAntiCheatRow = async (assign: ExamAssignmentRecord) => {
    const currentEnabled = assign.anti_cheat_enabled !== false;
    const nextEnabled = !currentEnabled;
    setTogglingAntiCheatId(assign.id);
    setFeedback(null);
    try {
      const updated = await updateAssignmentAntiCheat(db, assign.id, nextEnabled);
      setAssignments((prev) =>
        prev.map((item) => (item.id === assign.id ? { ...item, anti_cheat_enabled: updated.anti_cheat_enabled } : item))
      );
      setRecentLinks((prev) =>
        prev.map((item) => (item.id === assign.id ? { ...item, anti_cheat_enabled: updated.anti_cheat_enabled } : item))
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể cập nhật trạng thái chống gian lận.',
      });
    } finally {
      setTogglingAntiCheatId(null);
    }
  };

  const handleToggleSolutionVisibilityRow = async (assign: ExamAssignmentRecord) => {
    const currentVis: AssignmentSolutionVisibility =
      assign.solution_visibility === 'after_exam_end' ? 'after_exam_end' : 'on_submit';
    const nextVis: AssignmentSolutionVisibility =
      currentVis === 'on_submit' ? 'after_exam_end' : 'on_submit';
    setTogglingSolVisId(assign.id);
    setFeedback(null);
    try {
      const updated = await updateAssignmentSolutionVisibility(db, assign.id, nextVis);
      setAssignments((prev) =>
        prev.map((item) =>
          item.id === assign.id
            ? { ...item, solution_visibility: updated.solution_visibility }
            : item
        )
      );
      setRecentLinks((prev) =>
        prev.map((item) =>
          item.id === assign.id
            ? { ...item, solution_visibility: updated.solution_visibility }
            : item
        )
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể cập nhật chế độ xem lời giải chi tiết.',
      });
    } finally {
      setTogglingSolVisId(null);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (!window.confirm('Hủy cấu hình phòng thi cho lớp này?')) return;
    try {
      await deleteAssignment(db, id);
      setAssignments((prev) => prev.filter((item) => item.id !== id));
      setRecentLinks((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể xóa cấu hình phòng thi.',
      });
    }
  };

  const buildPublicExamUrl = (assignId: string) => {
    if (typeof window === 'undefined') return `/exam/${assignId}`;
    return `${window.location.origin}/exam/${assignId}`;
  };

  const handleCopyExamLink = async (assignId: string) => {
    const url = buildPublicExamUrl(assignId);
    await navigator.clipboard.writeText(url);
    setCopiedId(assignId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopyZaloInvite = async (assign: ExamAssignmentRecord) => {
    const poolCount =
      Array.isArray(assign.exam_pool_ids) && assign.exam_pool_ids.length > 1
        ? assign.exam_pool_ids.length
        : 1;
    const examTitle =
      assign.exams?.title ||
      exams.find((e) => e.id === assign.exam_id)?.title ||
      'Bài kiểm tra';
    const url = buildPublicExamUrl(assign.id);
    const inviteText =
      poolCount > 1
        ? `Mời các em vào làm bài kiểm tra ${examTitle} (phát ngẫu nhiên từ ${poolCount} đề tương đương) tại đường link: ${url}`
        : `Mời các em vào làm bài kiểm tra ${examTitle} tại đường link: ${url}`;
    await navigator.clipboard.writeText(inviteText);
    setCopiedZaloId(assign.id);
    setTimeout(() => setCopiedZaloId(null), 2500);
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
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                1. Chọn đề thi cần giao
              </label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAssignMode('single')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    assignMode === 'single'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Giao 1 đề
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAssignMode('pool');
                    if (selectedPoolExamIds.length === 0 && selectedExamId) {
                      setSelectedPoolExamIds([selectedExamId]);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    assignMode === 'pool'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Shuffle className="h-3 w-3" />
                  <span>Nhiều đề / 1 link</span>
                </button>
              </div>
            </div>

            {exams.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                Chưa có đề thi nào.{' '}
                <Link href="/admin/exams/create" className="text-blue-600 font-semibold underline">
                  Tạo đề thi mới ngay
                </Link>
              </div>
            ) : assignMode === 'single' ? (
              <select
                value={selectedExamId}
                onChange={(e) => {
                  setSelectedExamId(e.target.value);
                  setSelectedPoolExamIds([e.target.value]);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.total_points} đ)
                  </option>
                ))}
              </select>
            ) : (
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-indigo-950">
                    Đã chọn {selectedPoolExamIds.length} đề (phát ngẫu nhiên khi HS vào thi)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectSimilarFamily}
                      className="rounded-md bg-white border border-indigo-200 px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Chọn nhanh nhóm đề tương tự
                    </button>
                    {selectedPoolExamIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedPoolExamIds([])}
                        className="text-slate-500 hover:text-slate-800 hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {exams.map((ex) => {
                    const checked = selectedPoolExamIds.includes(ex.id);
                    return (
                      <label
                        key={ex.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-indigo-500 bg-white text-indigo-950 shadow-2xs'
                            : 'border-slate-200 bg-white/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePoolExam(ex.id)}
                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="font-medium truncate">{ex.title}</span>
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                          {ex.total_points} đ
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-indigo-800 leading-relaxed">
                  Mỗi học sinh mở chung 1 đường link sẽ được hệ thống phát ngẫu nhiên <strong>1 trong {Math.max(2, selectedPoolExamIds.length)} đề</strong> đã chọn. Giáo viên xem toàn bộ điểm chung trên cùng 1 bảng điểm.
                </p>
              </div>
            )}
          </div>

          {/* Chọn lớp */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                2. Chọn lớp áp dụng (
                {openClassSelected && selectedClassIds.length > 0
                  ? `Lớp tự do + ${selectedClassIds.length} lớp`
                  : openClassSelected
                  ? 'Lớp tự do'
                  : `${selectedClassIds.length} lớp đã chọn`}
                )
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
                  {selectedClassIds.length === classes.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả lớp cố định'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setOpenClassSelected((prev) => !prev)}
                className={`inline-flex items-center gap-2 rounded-lg border-2 px-3.5 py-2 text-xs font-bold transition-all ${
                  openClassSelected
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-800 shadow-sm'
                    : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50/70'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Lớp tự do (Không cần danh sách sẵn)</span>
              </button>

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

            {openClassSelected && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2">
                <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-indigo-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openClassAllowRetake}
                    onChange={(e) => setOpenClassAllowRetake(e.target.checked)}
                    className="h-4 w-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Cho phép thí sinh tự do làm lại tối đa 2 lần</span>
                </label>
                <p className="text-[11px] text-indigo-800 leading-relaxed">
                  Thí sinh chỉ cần mở link để tự nhập Họ tên và Lớp/Đơn vị. Nếu làm lại lượt thứ 2, hệ thống tự động đảo lại đề (nếu bật) và gắn nhãn <strong>Làm lần 2</strong> trên bảng điểm.
                </p>
              </div>
            )}

            {classes.length === 0 && !openClassSelected && (
              <p className="text-xs text-slate-500">
                Chưa có lớp cố định — bạn có thể chọn ngay <strong>Lớp tự do</strong> ở trên hoặc{' '}
                <Link href="/admin/classes" className="text-blue-600 font-semibold underline">
                  Tạo lớp học
                </Link>
                .
              </p>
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

        {/* Công tắc bật/tắt Chế độ chống gian lận */}
        <div
          className={`rounded-xl border p-4 transition-colors ${
            antiCheatEnabled
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-[260px]">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  antiCheatEnabled
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {antiCheatEnabled ? (
                  <ShieldAlert className="h-5 w-5" />
                ) : (
                  <ShieldOff className="h-5 w-5" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900">
                  Chế độ chống gian lận (Giám sát chuyển tab / thoát màn hình)
                </p>
                {antiCheatEnabled ? (
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    <strong>BẬT (Khuyên dùng cho bài kiểm tra):</strong> Tự động phát hiện rời tab/chuyển ứng dụng, cảnh báo trừ 20% điểm lần 1, khóa làm bài 10 phút nếu tái phạm lần 2 và ghi nhật ký vi phạm vào bảng điểm.
                  </p>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>TẮT (Dùng cho đề ôn tập / luyện tập ở nhà):</strong> Học sinh làm bài thoải mái, được phép chuyển tab hoặc thoát ra ngoài tra cứu/chụp ảnh bài làm mà không bị cảnh báo, không bị khóa và không ghi vi phạm.
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={antiCheatEnabled}
              onClick={() => setAntiCheatEnabled((prev) => !prev)}
              className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                antiCheatEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
              title={antiCheatEnabled ? 'Bấm để Tắt chống gian lận' : 'Bấm để Bật chống gian lận'}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  antiCheatEnabled ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Tùy chọn chế độ xem lời giải chi tiết của học sinh */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 text-indigo-600 shrink-0" />
            <div>
              <p className="text-sm font-bold text-slate-900">
                Chế độ xem lời giải chi tiết của học sinh
              </p>
              <p className="text-xs text-slate-600">
                Chọn thời điểm học sinh được phép xem đáp án đúng và lời giải chi tiết từng câu.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                solutionVisibility === 'on_submit'
                  ? 'border-indigo-500 bg-white ring-2 ring-indigo-500/20 shadow-xs'
                  : 'border-slate-200 bg-white/70 hover:border-indigo-300'
              }`}
            >
              <input
                type="radio"
                name="solution_visibility"
                value="on_submit"
                checked={solutionVisibility === 'on_submit'}
                onChange={() => setSolutionVisibility('on_submit')}
                className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpenCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>1. Cho xem lời giải chi tiết khi học sinh nộp bài</span>
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Ngay sau khi bấm Nộp bài, học sinh xem được điểm số, đáp án đúng và lời giải chi tiết từng câu (phù hợp đề ôn tập, luyện tập).
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                solutionVisibility === 'after_exam_end'
                  ? 'border-indigo-500 bg-white ring-2 ring-indigo-500/20 shadow-xs'
                  : 'border-slate-200 bg-white/70 hover:border-indigo-300'
              }`}
            >
              <input
                type="radio"
                name="solution_visibility"
                value="after_exam_end"
                checked={solutionVisibility === 'after_exam_end'}
                onChange={() => setSolutionVisibility('after_exam_end')}
                className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock3 className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>2. Chỉ xem được khi kết thúc kỳ thi</span>
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Học sinh nộp bài chỉ xem được điểm ngay; đáp án và lời giải chi tiết sẽ tự động mở khóa sau giờ đóng đề để tránh lộ đề sớm.
                </p>
              </div>
            </label>
          </div>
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
            disabled={
              submitting ||
              exams.length === 0 ||
              (!openClassSelected && selectedClassIds.length === 0)
            }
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

      {/* Link phòng thi công khai vừa tạo để gửi Zalo */}
      {recentLinks.length > 0 && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-emerald-950 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-700" />
                <span>Link phòng thi công khai vừa tạo (gửi trực tiếp cho học sinh qua Zalo)</span>
              </h2>
              <p className="text-xs text-emerald-800">
                Mỗi lớp có 1 link phòng thi riêng biệt, không hiển thị thanh quản trị và không yêu cầu đăng nhập tài khoản.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {recentLinks.map((assign) => {
              const clsName = assign.is_open_class
                ? 'Lớp tự do (Thí sinh tự nhập tên)'
                : `Lớp ${
                    assign.classes?.name ||
                    classes.find((c) => c.id === assign.class_id)?.name ||
                    'Lớp'
                  }`;
              const poolCount =
                Array.isArray(assign.exam_pool_ids) && assign.exam_pool_ids.length > 1
                  ? assign.exam_pool_ids.length
                  : 1;
              const examTitle =
                poolCount > 1
                  ? `Nhóm ${poolCount} đề (ngẫu nhiên): ${
                      assign.pool_exams?.map((e) => e.title).join(' • ') ||
                      assign.exams?.title ||
                      'Đề kiểm tra'
                    }`
                  : assign.exams?.title ||
                    exams.find((e) => e.id === assign.exam_id)?.title ||
                    'Đề kiểm tra';
              const url = buildPublicExamUrl(assign.id);

              return (
                <div
                  key={assign.id}
                  className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2.5 py-0.5 font-bold ${
                          assign.is_open_class
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {clsName}
                      </span>
                      <span className="font-semibold text-slate-800">{examTitle}</span>
                    </div>
                    <span className="text-slate-500">
                      Thời lượng: {assign.duration_minutes} phút
                      {assign.is_open_class
                        ? ` • Tối đa ${assign.max_attempts ?? 2} lượt`
                        : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={url}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 min-w-[240px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyZaloInvite(assign)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm"
                    >
                      {copiedZaloId === assign.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Đã sao chép lời mời Zalo!</span>
                        </>
                      ) : (
                        <>
                          <MessageSquareShare className="h-3.5 w-3.5" />
                          <span>Sao chép link gửi Zalo</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyExamLink(assign.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      title="Chỉ sao chép đường link URL"
                    >
                      {copiedId === assign.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Đã chép URL</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
                        {Array.isArray(item.exam_pool_ids) && item.exam_pool_ids.length > 1 && (
                          <div
                            className="mt-1 flex flex-wrap items-center gap-1"
                            title={item.pool_exams?.map((e) => e.title).join('\n') || ''}
                          >
                            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                              <Shuffle className="h-3 w-3" />
                              <span>Nhóm {item.exam_pool_ids.length} đề (Ngẫu nhiên)</span>
                            </span>
                            {item.pool_exams && item.pool_exams.length > 1 && (
                              <span className="text-[11px] text-slate-500">
                                {item.pool_exams.map((e) => e.title).join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                        <span
                          className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusColor}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {item.is_open_class ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-bold text-indigo-700">
                            <Users className="h-3 w-3" />
                            <span>Lớp tự do</span>
                          </span>
                        ) : item.class_id ? (
                          <Link
                            href={`/admin/classes/${item.class_id}`}
                            className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            title="Mở chi tiết & thống kê lớp học này"
                          >
                            <span>Lớp {item.classes?.name || '—'}</span>
                          </Link>
                        ) : (
                          <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                            {item.classes?.name || '—'}
                          </span>
                        )}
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
                        {item.is_open_class && (
                          <div className="inline-block mr-1 rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700">
                            Tối đa {item.max_attempts ?? 2} lượt
                          </div>
                        )}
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
                        {!item.is_open_class &&
                          !item.shuffle_questions &&
                          !item.shuffle_options &&
                          !item.require_access_code && <span>Mặc định</span>}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              item.anti_cheat_enabled !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {item.anti_cheat_enabled !== false
                              ? 'Chống gian lận: Bật'
                              : 'Chống gian lận: Tắt'}
                          </span>
                          <button
                            type="button"
                            disabled={togglingAntiCheatId === item.id}
                            onClick={() => handleToggleAntiCheatRow(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            title="Bật hoặc tắt nhanh chế độ chống gian lận cho phòng thi này"
                          >
                            {togglingAntiCheatId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : item.anti_cheat_enabled !== false ? (
                              'Tắt nhanh'
                            ) : (
                              'Bật nhanh'
                            )}
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              item.solution_visibility === 'after_exam_end'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {item.solution_visibility === 'after_exam_end'
                              ? 'Lời giải: Khi hết giờ thi'
                              : 'Lời giải: Khi nộp bài'}
                          </span>
                          <button
                            type="button"
                            disabled={togglingSolVisId === item.id}
                            onClick={() => handleToggleSolutionVisibilityRow(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            title="Chuyển nhanh chế độ xem lời giải chi tiết của phòng thi này"
                          >
                            {togglingSolVisId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              'Đổi'
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyZaloInvite(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            title="Sao chép lời mời và link phòng thi gửi Zalo"
                          >
                            {copiedZaloId === item.id ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Đã chép Zalo</span>
                              </>
                            ) : (
                              <>
                                <MessageSquareShare className="h-3.5 w-3.5" />
                                <span>Sao chép link gửi Zalo</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyExamLink(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Chỉ sao chép URL phòng thi"
                          >
                            {copiedId === item.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="text-emerald-700">Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>URL</span>
                              </>
                            )}
                          </button>

                          <Link
                            href={`/exam/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Phòng thi</span>
                          </Link>

                          <Link
                            href={`/admin/results/${item.exam_id}${
                              item.class_id ? `?classId=${item.class_id}` : ''
                            }`}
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
