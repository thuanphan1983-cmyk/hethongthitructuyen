'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Loader2,
  MessageSquareShare,
  PenTool,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { StudentUpload } from '@/components/StudentUpload';
import { useSupabase } from '@/components/SupabaseProvider';
import {
  deleteStudent,
  getClassCenterData,
  updateClass,
  updateStudent,
  uploadEssayImage,
  upsertStudents,
} from '@/lib/db';
import { compressHandwritingImage } from '@/lib/imageCompression';
import {
  buildAssignmentClassExcelRows,
  buildClassAnalyticsSummary,
  buildZaloMissingStudentsMessage,
  compareVietnamesePersonNames,
  type AssignmentClassStats,
} from '@/lib/classAnalytics';
import type { ClassCenterData, StudentRecord } from '@/lib/types';

interface ClassDetailPageProps {
  params: {
    classId: string;
  };
}

type SortMode = 'score_desc' | 'score_asc' | 'name_abc';

function generatePin(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function getAssignmentWindowStatus(startIso: string, endIso: string): {
  label: string;
  color: string;
} {
  const now = Date.now();
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (now < start) return { label: 'Chưa mở', color: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (now > end) return { label: 'Đã đóng', color: 'bg-slate-100 text-slate-600 border-slate-200' };
  return { label: 'Đang mở', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

export default function ClassDetailPage({ params }: ClassDetailPageProps) {
  const { db } = useSupabase();
  const classId = params.classId;

  const [centerData, setCenterData] = useState<ClassCenterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'exams' | 'students'>('exams');

  // Chỉnh sửa thông tin lớp (Tên lớp, Năm học)
  const [editingClass, setEditingClass] = useState(false);
  const [classNameDraft, setClassNameDraft] = useState('');
  const [schoolYearDraft, setSchoolYearDraft] = useState('');
  const [savingClass, setSavingClass] = useState(false);

  // Tab 1: Chọn đề thi & sắp xếp / lọc kết quả
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('score_desc');
  const [examSearch, setExamSearch] = useState('');
  const [copiedZalo, setCopiedZalo] = useState(false);

  // Tab 2: Quản lý học sinh & thêm / sửa lẻ
  const [studentSearch, setStudentSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualAccessCode, setManualAccessCode] = useState('');
  const [addingManual, setAddingManual] = useState(false);
  const [studentMsg, setStudentMsg] = useState<string | null>(null);

  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentCode, setEditStudentCode] = useState('');
  const [editStudentPin, setEditStudentPin] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  const [uploadingSampleStudentId, setUploadingSampleStudentId] = useState<string | null>(null);
  const [samplePreviewStudent, setSamplePreviewStudent] = useState<StudentRecord | null>(null);
  const [sampleNoteDraft, setSampleNoteDraft] = useState('');
  const [savingSampleNote, setSavingSampleNote] = useState(false);

  const loadClassCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getClassCenterData(db, classId);
      setCenterData(data);
      setClassNameDraft(data.classInfo.name);
      setSchoolYearDraft(data.classInfo.school_year || '');
      if (data.assignments.length > 0) {
        setSelectedAssignmentId((prev) =>
          prev && data.assignments.some((a) => a.id === prev)
            ? prev
            : data.assignments[0].id
        );
      } else {
        setSelectedAssignmentId('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu lớp học.');
    } finally {
      setLoading(false);
    }
  }, [db, classId]);

  useEffect(() => {
    loadClassCenter();
  }, [loadClassCenter]);

  const summary = useMemo(() => {
    if (!centerData) return null;
    return buildClassAnalyticsSummary(
      centerData.classInfo,
      centerData.students,
      centerData.assignments,
      centerData.submissions
    );
  }, [centerData]);

  const selectedStat: AssignmentClassStats | null = useMemo(() => {
    if (!summary || summary.assignmentsStats.length === 0) return null;
    return (
      summary.assignmentsStats.find((a) => a.assignmentId === selectedAssignmentId) ||
      summary.assignmentsStats[0]
    );
  }, [summary, selectedAssignmentId]);

  const displayedSubmitted = useMemo(() => {
    if (!selectedStat) return [];
    const q = examSearch.trim().toLowerCase();
    const filtered = q
      ? selectedStat.submittedStudents.filter(
          (r) =>
            r.fullName.toLowerCase().includes(q) ||
            r.studentCode.toLowerCase().includes(q)
        )
      : [...selectedStat.submittedStudents];

    filtered.sort((a, b) => {
      if (sortMode === 'score_desc') {
        if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
        return compareVietnamesePersonNames(a.fullName, b.fullName);
      }
      if (sortMode === 'score_asc') {
        if (a.finalScore !== b.finalScore) return a.finalScore - b.finalScore;
        return compareVietnamesePersonNames(a.fullName, b.fullName);
      }
      return compareVietnamesePersonNames(a.fullName, b.fullName);
    });
    return filtered;
  }, [selectedStat, examSearch, sortMode]);

  const displayedMissing = useMemo(() => {
    if (!selectedStat) return [];
    const q = examSearch.trim().toLowerCase();
    if (!q) return selectedStat.notSubmittedStudents;
    return selectedStat.notSubmittedStudents.filter(
      (r) =>
        r.student.full_name.toLowerCase().includes(q) ||
        r.student.student_code.toLowerCase().includes(q)
    );
  }, [selectedStat, examSearch]);

  const filteredStudents = useMemo(() => {
    if (!centerData) return [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return centerData.students;
    return centerData.students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        (s.access_code || '').toLowerCase().includes(q)
    );
  }, [centerData, studentSearch]);

  const handleSaveClassInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!centerData) return;
    const trimmedName = classNameDraft.trim();
    if (!trimmedName) return;
    setSavingClass(true);
    try {
      const updated = await updateClass(db, centerData.classInfo.id, {
        name: trimmedName,
        school_year: schoolYearDraft.trim() || null,
      });
      setCenterData((prev) =>
        prev ? { ...prev, classInfo: { ...prev.classInfo, ...updated } } : prev
      );
      setEditingClass(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật thông tin lớp.');
    } finally {
      setSavingClass(false);
    }
  };

  const handleCopyZaloMissing = async () => {
    if (!centerData || !selectedStat || selectedStat.notSubmittedStudents.length === 0) return;
    const msg = buildZaloMissingStudentsMessage(
      centerData.classInfo.name,
      selectedStat.examTitle,
      selectedStat.notSubmittedStudents
    );
    await navigator.clipboard.writeText(msg);
    setCopiedZalo(true);
    setTimeout(() => setCopiedZalo(false), 2600);
  };

  const handleExportAssignmentExcel = () => {
    if (!centerData || !selectedStat) return;
    const rows = buildAssignmentClassExcelRows(
      centerData.classInfo.name,
      centerData.students,
      selectedStat
    );
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      `Lop_${centerData.classInfo.name}`.slice(0, 31)
    );
    const safeExam = selectedStat.examTitle
      .replace(/[^a-zA-Z0-9À-ỹ\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 36);
    const safeCls = centerData.classInfo.name.replace(/[^a-zA-Z0-9À-ỹ_-]/g, '_');
    XLSX.writeFile(wb, `Ket_qua_Lop_${safeCls}_${safeExam || 'De_thi'}.xlsx`);
  };

  const handleExportMultiExamExcel = () => {
    if (!summary) return;
    const rows = summary.multiExamMatrix.map((row) => {
      const record: Record<string, string | number> = {
        STT: row.orderIndex,
        'Số báo danh': row.student.student_code,
        'Họ và tên': row.student.full_name,
      };
      summary.assignmentsStats.forEach((aStat, idx) => {
        const colTitle = `${idx + 1}. ${aStat.examTitle}`.slice(0, 40);
        const cell = row.scoresByAssignmentId[aStat.assignmentId];
        record[colTitle] = cell && cell.score !== null ? cell.score : 'Chưa thi';
      });
      record['Số đề đã thi'] = `${row.completedCount}/${summary.totalAssignments}`;
      record['Điểm TB'] = row.averageScore !== null ? row.averageScore : '—';
      return record;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Tong_hop_diem');
    const safeCls = summary.classInfo.name.replace(/[^a-zA-Z0-9À-ỹ_-]/g, '_');
    XLSX.writeFile(wb, `Bang_diem_tong_hop_Lop_${safeCls}.xlsx`);
  };

  const handleExportRosterExcel = () => {
    if (!centerData || centerData.students.length === 0) return;
    const rows = centerData.students.map((s, idx) => ({
      STT: s.order_index || idx + 1,
      'Họ và tên': s.full_name,
      'Số báo danh': s.student_code,
      'Mã truy cập': s.access_code || '',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, centerData.classInfo.name.slice(0, 31));
    XLSX.writeFile(wb, `Danh_sach_${centerData.classInfo.name}.xlsx`);
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!centerData) return;
    const fullName = manualName.trim();
    const studentCode = manualCode.trim().toUpperCase();
    if (!fullName || !studentCode) {
      setStudentMsg('Vui lòng nhập đầy đủ Họ tên và Số báo danh.');
      return;
    }

    setAddingManual(true);
    setStudentMsg(null);
    try {
      const nextOrder =
        centerData.students.length > 0
          ? Math.max(...centerData.students.map((s) => s.order_index || 0)) + 1
          : 1;
      await upsertStudents(db, [
        {
          class_id: centerData.classInfo.id,
          order_index: nextOrder,
          full_name: fullName,
          student_code: studentCode,
          access_code: manualAccessCode.trim() || generatePin(),
        },
      ]);
      setManualName('');
      setManualCode('');
      setManualAccessCode('');
      await loadClassCenter();
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Không thể thêm học sinh.');
    } finally {
      setAddingManual(false);
    }
  };

  const handleStartEditStudent = (st: StudentRecord) => {
    setEditingStudentId(st.id);
    setEditStudentName(st.full_name);
    setEditStudentCode(st.student_code);
    setEditStudentPin(st.access_code || '');
    setStudentMsg(null);
  };

  const handleSaveEditStudent = async (st: StudentRecord) => {
    const trimmedName = editStudentName.trim();
    const trimmedCode = editStudentCode.trim().toUpperCase();
    if (!trimmedName || !trimmedCode) {
      setStudentMsg('Họ tên và Số báo danh không được để trống.');
      return;
    }
    setSavingStudent(true);
    setStudentMsg(null);
    try {
      const updated = await updateStudent(db, st.id, {
        full_name: trimmedName,
        student_code: trimmedCode,
        access_code: editStudentPin.trim() || null,
      });
      setCenterData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setEditingStudentId(null);
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Không thể cập nhật học sinh.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (studentId: string, fullName: string) => {
    if (!window.confirm(`Xóa học sinh "${fullName}" khỏi lớp?`)) return;
    try {
      await deleteStudent(db, studentId);
      setCenterData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.filter((s) => s.id !== studentId),
            }
          : prev
      );
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Không xóa được học sinh.');
    }
  };

  const handleGenerateMissingPins = async () => {
    if (!centerData) return;
    const missing = centerData.students.filter((s) => !s.access_code);
    if (missing.length === 0) {
      setStudentMsg('Tất cả học sinh trong lớp đều đã có mã truy cập.');
      return;
    }
    try {
      const updates = missing.map((s) => ({
        id: s.id,
        class_id: s.class_id,
        order_index: s.order_index,
        full_name: s.full_name,
        student_code: s.student_code,
        access_code: generatePin(),
      }));
      await upsertStudents(db, updates);
      setStudentMsg(`Đã cấp mã truy cập cho ${updates.length} học sinh.`);
      await loadClassCenter();
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Lỗi cấp mã truy cập.');
    }
  };

  const handleUploadStudentSample = async (st: StudentRecord, file: File) => {
    if (!centerData) return;
    setUploadingSampleStudentId(st.id);
    setStudentMsg(null);
    try {
      const compressed = await compressHandwritingImage(file, 1400, 0.85);
      try {
        URL.revokeObjectURL(compressed.previewUrl);
      } catch {
        // Bỏ qua
      }
      const url = await uploadEssayImage(db, {
        examId: `handwriting-samples-${centerData.classInfo.id}`,
        studentId: st.id,
        questionId: 'sample',
        index: 0,
        file: compressed.file,
      });
      const updated = await updateStudent(db, st.id, {
        handwriting_sample_url: url,
        handwriting_sample_updated_at: new Date().toISOString(),
      });
      setCenterData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      if (samplePreviewStudent?.id === updated.id) {
        setSamplePreviewStudent(updated);
      }
      setStudentMsg(`Đã lưu mẫu chữ viết đăng ký cho em ${st.full_name} (${st.student_code}).`);
    } catch (err) {
      setStudentMsg(
        err instanceof Error ? err.message : 'Không thể tải ảnh mẫu chữ viết đăng ký.'
      );
    } finally {
      setUploadingSampleStudentId(null);
    }
  };

  const handleClearStudentSample = async (st: StudentRecord) => {
    if (
      !window.confirm(
        `Xóa mẫu chữ viết đăng ký của học sinh "${st.full_name} (${st.student_code})"?`
      )
    ) {
      return;
    }
    setSavingSampleNote(true);
    try {
      const updated = await updateStudent(db, st.id, {
        handwriting_sample_url: null,
        handwriting_sample_note: null,
        handwriting_sample_updated_at: null,
      });
      setCenterData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setSamplePreviewStudent(null);
      setStudentMsg(`Đã xóa mẫu chữ đăng ký của em ${st.full_name}.`);
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Không xóa được mẫu chữ đăng ký.');
    } finally {
      setSavingSampleNote(false);
    }
  };

  const handleSaveStudentSampleNote = async () => {
    if (!samplePreviewStudent) return;
    setSavingSampleNote(true);
    try {
      const updated = await updateStudent(db, samplePreviewStudent.id, {
        handwriting_sample_note: sampleNoteDraft.trim() || null,
      });
      setCenterData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setSamplePreviewStudent(updated);
      setStudentMsg(`Đã cập nhật ghi chú mẫu chữ cho em ${updated.full_name}.`);
    } catch (err) {
      setStudentMsg(err instanceof Error ? err.message : 'Không cập nhật được ghi chú mẫu chữ.');
    } finally {
      setSavingSampleNote(false);
    }
  };

  const overallParticipationPct = useMemo(() => {
    if (!summary || summary.assignmentsStats.length === 0 || summary.totalStudents === 0) {
      return 0;
    }
    const sumRates = summary.assignmentsStats.reduce(
      (acc, a) => acc + a.submittedCount / summary.totalStudents,
      0
    );
    return Math.round((sumRates / summary.assignmentsStats.length) * 1000) / 10;
  }, [summary]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/50">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/classes"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Danh sách Lớp học</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadClassCenter}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới dữ liệu</span>
            </button>
            <Link
              href={`/admin/exams/assign?classId=${classId}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Giao đề cho lớp này</span>
            </Link>
          </div>
        </div>

        {loading && !centerData ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
            Đang tải dữ liệu Trung tâm lớp học...
          </div>
        ) : error && !centerData ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            {error}
          </div>
        ) : summary && centerData ? (
          <>
            {/* Header tổng quan lớp học */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                {editingClass ? (
                  <form
                    onSubmit={handleSaveClassInfo}
                    className="flex flex-wrap items-center gap-2.5 flex-1"
                  >
                    <input
                      type="text"
                      value={classNameDraft}
                      onChange={(e) => setClassNameDraft(e.target.value)}
                      placeholder="Tên lớp (VD: 12A10)"
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-base font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={schoolYearDraft}
                      onChange={(e) => setSchoolYearDraft(e.target.value)}
                      placeholder="Năm học (VD: 2025-2026)"
                      className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingClass}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {savingClass ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      <span>Lưu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingClass(false);
                        setClassNameDraft(centerData.classInfo.name);
                        setSchoolYearDraft(centerData.classInfo.school_year || '');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Hủy</span>
                    </button>
                  </form>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                        <GraduationCap className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="text-2xl font-bold text-slate-900">
                            Lớp {summary.classInfo.name}
                          </h1>
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                            <Calendar className="h-3 w-3" />
                            <span>Năm học {summary.schoolYear}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingClass(true)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            title="Sửa tên lớp hoặc năm học"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Sửa</span>
                          </button>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                          Trung tâm theo dõi lịch sử đề đã giao, đối chiếu học sinh đã thi / chưa thi và bảng điểm tổng hợp.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 4 thẻ thông số tổng quan */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-blue-600" />
                    <span>Tổng sĩ số lớp</span>
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">
                    {summary.totalStudents}{' '}
                    <span className="text-sm font-medium text-slate-500">học sinh</span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Số đề đã giao</span>
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">
                    {summary.totalAssignments}{' '}
                    <span className="text-sm font-medium text-slate-500">đề thi</span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Tỷ lệ làm bài TB</span>
                  </p>
                  <p className="text-2xl font-bold text-emerald-700 mt-1">
                    {overallParticipationPct}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-amber-600" />
                    <span>Năm học</span>
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1.5">
                    {summary.schoolYear}
                  </p>
                </div>
              </div>

              {/* Thanh chuyển Tab */}
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('exams')}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                    activeTab === 'exams'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>
                    Danh sách Đề thi đã giao &amp; Thống kê ({summary.totalAssignments})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('students')}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                    activeTab === 'students'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>
                    Danh sách Học sinh &amp; Bảng điểm nhiều đề ({summary.totalStudents})
                  </span>
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            {/* TAB 1: DANH SÁCH ĐỀ THI ĐÃ GIAO & THỐNG KÊ TỪNG ĐỀ */}
            {activeTab === 'exams' ? (
              summary.assignmentsStats.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-700">
                    Lớp {summary.classInfo.name} chưa được giao đề thi nào.
                  </p>
                  <Link
                    href={`/admin/exams/assign?classId=${classId}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    <Send className="h-4 w-4" />
                    <span>Giao đề đầu tiên cho lớp {summary.classInfo.name}</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Danh sách các đề đã giao (mới nhất lên trên) */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      Chọn một đề thi đã giao cho lớp {summary.classInfo.name} để xem chi tiết
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {summary.assignmentsStats.map((aStat) => {
                        const isSelected = selectedStat?.assignmentId === aStat.assignmentId;
                        const progressPct =
                          aStat.totalStudents > 0
                            ? Math.min(
                                100,
                                Math.round((aStat.submittedCount / aStat.totalStudents) * 100)
                              )
                            : 0;
                        const winStatus = getAssignmentWindowStatus(
                          aStat.startTime,
                          aStat.endTime
                        );
                        return (
                          <button
                            key={aStat.assignmentId}
                            type="button"
                            onClick={() => {
                              setSelectedAssignmentId(aStat.assignmentId);
                              setCopiedZalo(false);
                            }}
                            className={`text-left rounded-xl border p-4 transition-all space-y-2.5 ${
                              isSelected
                                ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-sm'
                                : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50/70'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-bold text-slate-900 line-clamp-2">
                                {aStat.examTitle}
                              </h3>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${winStatus.color}`}
                              >
                                {winStatus.label}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-600 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Clock className="h-3 w-3 text-slate-400" />
                                <span>
                                  Giao: {new Date(aStat.createdAt).toLocaleString('vi-VN')}
                                </span>
                              </div>
                              <div>
                                Hạn nộp: {new Date(aStat.endTime).toLocaleString('vi-VN')}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-700">
                                  Đã thi:{' '}
                                  <span className="text-blue-700">
                                    {aStat.submittedCount} / {aStat.totalStudents} em
                                  </span>
                                </span>
                                <span className="font-bold text-emerald-700">
                                  ĐTB:{' '}
                                  {aStat.submittedCount > 0 ? aStat.avgScore : '—'}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-blue-600 transition-all"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Khung chi tiết của đề được chọn */}
                  {selectedStat && (
                    <div className="space-y-5">
                      {/* Header đề đang xem + Xuất Excel */}
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                              Thống kê chi tiết đề thi theo lớp {summary.classInfo.name}
                            </div>
                            <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                              {selectedStat.examTitle}
                            </h2>
                            <p className="text-xs text-slate-500 mt-1">
                              Thời lượng {selectedStat.durationMinutes} phút • Đã thi:{' '}
                              <strong>{selectedStat.submittedCount}</strong>/{selectedStat.totalStudents} em • Chưa thi:{' '}
                              <strong className="text-orange-600">
                                {selectedStat.notSubmittedCount}
                              </strong>{' '}
                              em
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/exam/${selectedStat.assignmentId}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Link phòng thi</span>
                            </Link>
                            <Link
                              href={`/admin/results/${selectedStat.examId}?classId=${summary.classInfo.id}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              <Award className="h-3.5 w-3.5" />
                              <span>Chấm bài &amp; Toàn bảng điểm</span>
                            </Link>
                            <button
                              type="button"
                              onClick={handleExportAssignmentExcel}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Xuất Excel (.xlsx) theo lớp</span>
                            </button>
                          </div>
                        </div>

                        {/* 1. Thống kê nhanh của đề đó */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <p className="text-[11px] text-slate-500">Đạt (&ge; 5.0)</p>
                            <p className="text-lg font-bold text-slate-900 mt-0.5">
                              {selectedStat.passCount}/{selectedStat.submittedCount}
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-700">
                              {selectedStat.passRate}% bài nộp
                            </p>
                          </div>
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                            <p className="text-[11px] text-emerald-800">Giỏi (&ge; 8.0)</p>
                            <p className="text-lg font-bold text-emerald-700 mt-0.5">
                              {selectedStat.excellentCount} em
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-700">
                              {selectedStat.excellentRate}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
                            <p className="text-[11px] text-blue-800">Khá (6.5 - 7.9)</p>
                            <p className="text-lg font-bold text-blue-700 mt-0.5">
                              {selectedStat.goodCount} em
                            </p>
                            <p className="text-[11px] font-semibold text-blue-700">
                              {selectedStat.goodRate}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                            <p className="text-[11px] text-amber-800">Trung bình (5.0 - 6.4)</p>
                            <p className="text-lg font-bold text-amber-700 mt-0.5">
                              {selectedStat.averageCount} em
                            </p>
                            <p className="text-[11px] font-semibold text-amber-700">
                              {selectedStat.averageRate}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                            <p className="text-[11px] text-rose-800">Yếu (&lt; 5.0)</p>
                            <p className="text-lg font-bold text-rose-700 mt-0.5">
                              {selectedStat.weakCount} em
                            </p>
                            <p className="text-[11px] font-semibold text-rose-700">
                              {selectedStat.weakRate}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="text-[11px] text-slate-500">Điểm trung bình</p>
                            <p className="text-lg font-bold text-blue-600 mt-0.5">
                              {selectedStat.submittedCount > 0 ? selectedStat.avgScore : '—'}
                            </p>
                            <p className="text-[11px] text-slate-500">Thang {selectedStat.totalPoints}đ</p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="text-[11px] text-slate-500">Cao / Thấp nhất</p>
                            <p className="text-lg font-bold text-slate-900 mt-0.5">
                              {selectedStat.maxScore !== null ? selectedStat.maxScore : '—'}
                              <span className="text-slate-400 font-normal mx-1">/</span>
                              <span className="text-amber-700">
                                {selectedStat.minScore !== null ? selectedStat.minScore : '—'}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500">Max / Min</p>
                          </div>
                        </div>

                        {selectedStat.submittedCount > 0 && (
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                              {selectedStat.excellentRate > 0 && (
                                <div
                                  className="bg-emerald-500 h-full"
                                  style={{ width: `${selectedStat.excellentRate}%` }}
                                  title={`Giỏi: ${selectedStat.excellentRate}%`}
                                />
                              )}
                              {selectedStat.goodRate > 0 && (
                                <div
                                  className="bg-blue-500 h-full"
                                  style={{ width: `${selectedStat.goodRate}%` }}
                                  title={`Khá: ${selectedStat.goodRate}%`}
                                />
                              )}
                              {selectedStat.averageRate > 0 && (
                                <div
                                  className="bg-amber-400 h-full"
                                  style={{ width: `${selectedStat.averageRate}%` }}
                                  title={`Trung bình: ${selectedStat.averageRate}%`}
                                />
                              )}
                              {selectedStat.weakRate > 0 && (
                                <div
                                  className="bg-rose-500 h-full"
                                  style={{ width: `${selectedStat.weakRate}%` }}
                                  title={`Yếu: ${selectedStat.weakRate}%`}
                                />
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Thanh tìm kiếm & sắp xếp cho Bảng 1 + Bảng 2 */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                        <div className="relative flex-1 min-w-[220px]">
                          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={examSearch}
                            onChange={(e) => setExamSearch(e.target.value)}
                            placeholder="Tìm nhanh tên học sinh hoặc SBD trong cả 2 bảng..."
                            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-semibold text-slate-600 mr-1">Sắp xếp đã thi:</span>
                          {(
                            [
                              { id: 'score_desc', label: 'Điểm cao → thấp' },
                              { id: 'score_asc', label: 'Điểm thấp → cao' },
                              { id: 'name_abc', label: 'Tên ABC' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSortMode(opt.id)}
                              className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                                sortMode === opt.id
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Bảng 2 (Cảnh báo nổi bật): Danh sách học sinh CHƯA tham gia thi */}
                      {selectedStat.notSubmittedCount === 0 ? (
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm font-semibold text-emerald-800">
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                          <span>
                            100% học sinh lớp {summary.classInfo.name} đã tham gia nộp bài đề &ldquo;{selectedStat.examTitle}&rdquo;!
                          </span>
                        </div>
                      ) : (
                        <div className="rounded-2xl border-2 border-orange-300 bg-orange-50/75 p-5 shadow-sm space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white">
                                <UserX className="h-5 w-5" />
                              </span>
                              <div>
                                <h3 className="text-base font-bold text-orange-950">
                                  Bảng 2: Danh sách học sinh CHƯA tham gia thi ({selectedStat.notSubmittedCount} em)
                                </h3>
                                <p className="text-xs text-orange-800">
                                  Đối chiếu tự động giữa danh sách lớp {summary.classInfo.name} ({selectedStat.totalStudents} em) và các bài đã nộp ({selectedStat.submittedCount} em).
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={handleCopyZaloMissing}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
                            >
                              {copiedZalo ? (
                                <>
                                  <Check className="h-4 w-4" />
                                  <span>Đã sao chép gửi Zalo!</span>
                                </>
                              ) : (
                                <>
                                  <MessageSquareShare className="h-4 w-4" />
                                  <span>Sao chép danh sách chưa thi (gửi Zalo)</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white">
                            <table className="min-w-full divide-y divide-orange-100 text-sm">
                              <thead className="bg-orange-100/70">
                                <tr>
                                  <th className="px-3 py-2 text-left text-xs font-semibold text-orange-950">
                                    STT
                                  </th>
                                  <th className="px-3 py-2 text-left text-xs font-semibold text-orange-950">
                                    Họ và tên học sinh
                                  </th>
                                  <th className="px-3 py-2 text-left text-xs font-semibold text-orange-950">
                                    Số báo danh
                                  </th>
                                  <th className="px-3 py-2 text-left text-xs font-semibold text-orange-950">
                                    Tình trạng
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-orange-100/70 bg-white">
                                {displayedMissing.map((item, idx) => (
                                  <tr key={item.student.id} className="hover:bg-orange-50/40">
                                    <td className="px-3 py-2 text-slate-600">{idx + 1}</td>
                                    <td className="px-3 py-2 font-semibold text-slate-900">
                                      {item.student.full_name}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-xs text-slate-700">
                                      {item.student.student_code}
                                    </td>
                                    <td className="px-3 py-2">
                                      {item.hasInProgress ? (
                                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                          Đang mở phòng thi / Chưa nộp
                                        </span>
                                      ) : (
                                        <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                                          Chưa tham gia
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Bảng 1: Danh sách học sinh ĐÃ tham gia thi */}
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <UserCheck className="h-5 w-5 text-emerald-600" />
                            <span>
                              Bảng 1: Danh sách học sinh ĐÃ tham gia thi ({selectedStat.submittedCount} em)
                            </span>
                          </h3>
                        </div>

                        {displayedSubmitted.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                            {selectedStat.submittedCount === 0
                              ? 'Chưa có học sinh nào nộp bài cho đề thi này.'
                              : 'Không có học sinh đã thi nào khớp từ khóa tìm kiếm.'}
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="min-w-full divide-y divide-slate-200 text-sm">
                              <thead className="bg-slate-50">
                                <tr>
                                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    STT
                                  </th>
                                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    Họ tên học sinh
                                  </th>
                                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    Trạng thái
                                  </th>
                                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                                    Điểm TN
                                  </th>
                                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                                    Điểm TL
                                  </th>
                                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                                    Tổng điểm
                                  </th>
                                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                                    Thời gian nộp bài
                                  </th>
                                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                                    Thao tác
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {displayedSubmitted.map((row, idx) => (
                                  <tr key={row.submission.id} className="hover:bg-slate-50/80">
                                    <td className="px-3 py-2.5 text-slate-600">{idx + 1}</td>
                                    <td className="px-3 py-2.5">
                                      <div className="font-semibold text-slate-900">
                                        {row.fullName}
                                      </div>
                                      <div className="text-[11px] font-mono text-slate-500">
                                        SBD: {row.studentCode}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span
                                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                          row.gradingStatus === 'graded'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : row.gradingStatus === 'pending_essay'
                                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                            : 'bg-red-50 text-red-700 border border-red-200'
                                        }`}
                                      >
                                        {row.gradingStatusLabel}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-medium text-slate-800">
                                      {row.mcScore}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-medium text-slate-800">
                                      {row.hasEssay ? row.essayScore : '—'}
                                    </td>
                                    <td className="px-3 py-2.5 text-right">
                                      <span
                                        className={`inline-flex rounded-lg px-2 py-0.5 font-bold ${
                                          row.finalScore >= 8
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : row.finalScore >= 5
                                            ? 'bg-blue-50 text-blue-700'
                                            : 'bg-rose-50 text-rose-700'
                                        }`}
                                      >
                                        {row.finalScore}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-xs text-slate-600">
                                      {row.submittedAt
                                        ? new Date(row.submittedAt).toLocaleString('vi-VN')
                                        : '—'}
                                    </td>
                                    <td className="px-3 py-2.5 text-right">
                                      <Link
                                        href={`/admin/results/${selectedStat.examId}?classId=${summary.classInfo.id}&submissionId=${row.submission.id}`}
                                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                                      >
                                        <span>Xem bài làm / Chấm tự luận</span>
                                      </Link>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : (
              /* TAB 2: DANH SÁCH HỌC SINH & BẢNG ĐIỂM TỔNG HỢP NHIỀU ĐỀ */
              <div className="space-y-6">
                {/* Nhập nhanh từ Excel / Dán danh sách */}
                <StudentUpload
                  classId={centerData.classInfo.id}
                  classNameLabel={centerData.classInfo.name}
                  onImported={loadClassCenter}
                />

                {/* Thêm học sinh lẻ */}
                <form
                  onSubmit={handleAddSingleStudent}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-blue-600" />
                    <span>Thêm nhanh từng học sinh vào lớp {centerData.classInfo.name}</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Họ và tên"
                      className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="Số báo danh / Mã HS"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={manualAccessCode}
                        onChange={(e) => setManualAccessCode(e.target.value)}
                        placeholder="Mã PIN (tùy chọn)"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={addingManual}
                        className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {addingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Thêm'}
                      </button>
                    </div>
                  </div>
                  {studentMsg && <p className="text-xs font-medium text-blue-700">{studentMsg}</p>}
                </form>

                {/* Bảng danh sách học sinh (hỗ trợ sửa trực tiếp & xóa) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-slate-900">
                      Danh sách lớp {centerData.classInfo.name} ({centerData.students.length} học sinh)
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateMissingPins}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Cấp mã truy cập còn thiếu</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportRosterExcel}
                        disabled={centerData.students.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Xuất DS lớp (.xlsx)</span>
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Tìm theo họ tên, số báo danh hoặc mã truy cập..."
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {filteredStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                      {centerData.students.length === 0
                        ? 'Lớp này chưa có học sinh. Hãy dán danh sách hoặc tải file Excel ở trên.'
                        : 'Không tìm thấy học sinh khớp từ khóa.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="min-w-full divide-y divide-slate-200 text-sm">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              STT
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              Họ và tên
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              Số báo danh / Mã HS
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              Mã truy cập
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              Mẫu chữ ĐK
                            </th>
                            <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                              Sửa / Xóa
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {filteredStudents.map((st, idx) => {
                            const isEditing = editingStudentId === st.id;
                            return (
                              <tr key={st.id} className="hover:bg-slate-50/70">
                                <td className="px-3 py-2 text-slate-600">
                                  {st.order_index || idx + 1}
                                </td>
                                <td className="px-3 py-2 font-medium text-slate-900">
                                  {isEditing ? (
                                    <input
                                      type="text"
                                      value={editStudentName}
                                      onChange={(e) => setEditStudentName(e.target.value)}
                                      className="w-full rounded border border-blue-400 px-2 py-1 text-sm focus:outline-none"
                                    />
                                  ) : (
                                    st.full_name
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-xs font-semibold text-blue-700">
                                  {isEditing ? (
                                    <input
                                      type="text"
                                      value={editStudentCode}
                                      onChange={(e) => setEditStudentCode(e.target.value)}
                                      className="w-32 rounded border border-blue-400 px-2 py-1 text-xs font-mono focus:outline-none"
                                    />
                                  ) : (
                                    st.student_code
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-xs text-slate-700">
                                  {isEditing ? (
                                    <input
                                      type="text"
                                      value={editStudentPin}
                                      onChange={(e) => setEditStudentPin(e.target.value)}
                                      placeholder="Để trống nếu không dùng"
                                      className="w-28 rounded border border-blue-400 px-2 py-1 text-xs font-mono focus:outline-none"
                                    />
                                  ) : st.access_code ? (
                                    <span className="rounded bg-slate-100 px-2 py-0.5">
                                      {st.access_code}
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  {uploadingSampleStudentId === st.id ? (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                      <span>Đang lưu...</span>
                                    </span>
                                  ) : st.handwriting_sample_url ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSamplePreviewStudent(st);
                                        setSampleNoteDraft(st.handwriting_sample_note || '');
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                      title="Xem / cập nhật mẫu chữ viết đăng ký"
                                    >
                                      <img
                                        src={st.handwriting_sample_url}
                                        alt={`Mẫu chữ ${st.full_name}`}
                                        className="h-5 w-7 rounded border border-emerald-200 object-cover"
                                      />
                                      <span>Đã lưu mẫu</span>
                                    </button>
                                  ) : (
                                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700">
                                      <Upload className="h-3 w-3" />
                                      <span>Tải mẫu chữ</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                          const picked = e.target.files?.[0];
                                          e.target.value = '';
                                          if (picked) {
                                            void handleUploadStudentSample(st, picked);
                                          }
                                        }}
                                      />
                                    </label>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  {isEditing ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={savingStudent}
                                        onClick={() => handleSaveEditStudent(st)}
                                        className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                                      >
                                        <Save className="h-3 w-3" />
                                        <span>Lưu</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingStudentId(null)}
                                        className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                                      >
                                        Hủy
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditStudent(st)}
                                        className="rounded p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                                        title="Sửa thông tin học sinh"
                                      >
                                        <Edit3 className="h-4 w-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteStudent(st.id, st.full_name)}
                                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                        title="Xóa học sinh"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Bảng điểm tổng hợp nhiều đề qua tất cả các đề đã giao */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                        <span>
                          Bảng điểm tổng hợp nhiều đề ({summary.assignmentsStats.length} đề đã giao)
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Tổng hợp kết quả của từng học sinh lớp {summary.classInfo.name} qua tất cả các bài kiểm tra đã giao.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportMultiExamExcel}
                      disabled={summary.totalStudents === 0 || summary.totalAssignments === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Xuất Bảng điểm tổng hợp (.xlsx)</span>
                    </button>
                  </div>

                  {summary.totalStudents === 0 || summary.totalAssignments === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                      Cần có danh sách học sinh và ít nhất 1 đề đã giao để hiển thị bảng tổng hợp nhiều đề.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              STT
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600 min-w-[170px]">
                              Họ và tên
                            </th>
                            <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">
                              SBD
                            </th>
                            {summary.assignmentsStats.map((aStat, idx) => (
                              <th
                                key={aStat.assignmentId}
                                className="px-3 py-2.5 text-center text-xs font-semibold text-slate-700 min-w-[115px]"
                                title={aStat.examTitle}
                              >
                                <div className="line-clamp-2">
                                  Đề {idx + 1}: {aStat.examTitle}
                                </div>
                              </th>
                            ))}
                            <th className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600">
                              Đã làm
                            </th>
                            <th className="px-3 py-2.5 text-right text-xs font-semibold text-blue-700">
                              Điểm TB
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {summary.multiExamMatrix.map((row) => (
                            <tr key={row.student.id} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2 text-slate-600">{row.orderIndex}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {row.student.full_name}
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-slate-600">
                                {row.student.student_code}
                              </td>
                              {summary.assignmentsStats.map((aStat) => {
                                const cell = row.scoresByAssignmentId[aStat.assignmentId];
                                return (
                                  <td
                                    key={aStat.assignmentId}
                                    className="px-3 py-2 text-center"
                                  >
                                    {cell && cell.score !== null ? (
                                      <Link
                                        href={`/admin/results/${aStat.examId}?classId=${summary.classInfo.id}&submissionId=${cell.submissionId}`}
                                        className={`inline-flex rounded px-2 py-0.5 text-xs font-bold hover:underline ${
                                          cell.score >= 8
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : cell.score >= 5
                                            ? 'bg-blue-50 text-blue-700'
                                            : 'bg-rose-50 text-rose-700'
                                        }`}
                                      >
                                        {cell.score}
                                      </Link>
                                    ) : (
                                      <span className="text-[11px] text-orange-600 font-medium">
                                        Chưa thi
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-center text-xs font-semibold text-slate-700">
                                {row.completedCount}/{summary.totalAssignments}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-blue-700">
                                {row.averageScore !== null ? row.averageScore : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </main>

      {samplePreviewStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PenTool className="h-4 w-4 text-blue-600" />
                  <span>
                    Mẫu chữ viết đăng ký: {samplePreviewStudent.full_name} (
                    <span className="font-mono text-blue-700">
                      {samplePreviewStudent.student_code}
                    </span>
                    )
                  </span>
                </h3>
                {samplePreviewStudent.handwriting_sample_updated_at && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Cập nhật:{' '}
                    {new Date(samplePreviewStudent.handwriting_sample_updated_at).toLocaleString(
                      'vi-VN'
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSamplePreviewStudent(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {samplePreviewStudent.handwriting_sample_url && (
                <div className="rounded-xl border border-slate-200 bg-slate-900 p-2 flex items-center justify-center max-h-[380px] overflow-auto">
                  <img
                    src={samplePreviewStudent.handwriting_sample_url}
                    alt={`Mẫu chữ ${samplePreviewStudent.full_name}`}
                    className="max-w-full max-h-[360px] object-contain rounded"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={sampleNoteDraft}
                  onChange={(e) => setSampleNoteDraft(e.target.value)}
                  placeholder="Ghi chú mẫu chữ (VD: Bản viết tay đầu kỳ / Kiểm tra trực tiếp)"
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveStudentSampleNote}
                  disabled={savingSampleNote}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingSampleNote ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Lưu ghi chú</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Chọn ảnh mẫu mới thay thế</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      e.target.value = '';
                      if (picked && samplePreviewStudent) {
                        void handleUploadStudentSample(samplePreviewStudent, picked);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => handleClearStudentSample(samplePreviewStudent)}
                  disabled={savingSampleNote}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa mẫu chữ ĐK</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
