'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Users,
  Trash2,
  UserPlus,
  Search,
  KeyRound,
  Download,
  Loader2,
  GraduationCap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ClassForm } from '@/components/ClassForm';
import { StudentUpload } from '@/components/StudentUpload';
import { useSupabase } from '@/components/SupabaseProvider';
import type { ClassRecord, StudentRecord } from '@/lib/types';

function generatePin(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export default function ClassesAdminPage() {
  const { supabase, isConfigured } = useSupabase();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Form thêm 1 học sinh lẻ
  const [manualName, setManualName] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualAccessCode, setManualAccessCode] = useState('');
  const [addingManual, setAddingManual] = useState(false);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    if (!supabase) {
      setLoadingClasses(false);
      return;
    }
    setLoadingClasses(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('name', { ascending: true });
      if (error) throw error;
      const list = (data || []) as ClassRecord[];
      setClasses(list);
      if (list.length > 0 && !list.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(list[0].id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải danh sách lớp.';
      setLoadError(msg);
      console.error('Lỗi tải danh sách lớp:', err);
    } finally {
      setLoadingClasses(false);
    }
  }, [supabase, selectedClassId]);

  const handleSeedDemoClass = async () => {
    if (!supabase) return;
    setCreatingDemo(true);
    setLoadError(null);
    try {
      const { data: cls, error: clsErr } = await supabase
        .from('classes')
        .upsert({ name: '12A10' }, { onConflict: 'name' })
        .select('*')
        .single();
      if (clsErr || !cls) throw new Error(clsErr?.message || 'Không tạo được lớp mẫu.');

      const demoStudents = [
        { order_index: 1, full_name: 'Nguyễn Minh Anh', student_code: '12A10_01', access_code: 'AN1001' },
        { order_index: 2, full_name: 'Trần Hoàng Bảo', student_code: '12A10_02', access_code: 'BA1002' },
        { order_index: 3, full_name: 'Lê Thảo Chi', student_code: '12A10_03', access_code: 'CH1003' },
        { order_index: 4, full_name: 'Phạm Quốc Dũng', student_code: '12A10_04', access_code: 'DU1004' },
        { order_index: 5, full_name: 'Võ Khánh Linh', student_code: '12A10_05', access_code: 'LI1005' },
      ].map((s) => ({ ...s, class_id: cls.id }));

      const { error: stErr } = await supabase
        .from('students')
        .upsert(demoStudents, { onConflict: 'class_id,student_code' });
      if (stErr) throw new Error(stErr.message);

      await loadClasses();
      setSelectedClassId(cls.id);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không tạo được lớp mẫu.');
    } finally {
      setCreatingDemo(false);
    }
  };

  const loadStudents = useCallback(async () => {
    if (!supabase || !selectedClassId) {
      setStudents([]);
      return;
    }
    setLoadingStudents(true);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .eq('class_id', selectedClassId)
        .order('order_index', { ascending: true })
        .order('full_name', { ascending: true });
      if (error) throw error;
      setStudents((data || []) as StudentRecord[]);
    } catch (err) {
      console.error('Lỗi tải học sinh:', err);
    } finally {
      setLoadingStudents(false);
    }
  }, [supabase, selectedClassId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        (s.access_code || '').toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const handleDeleteClass = async (cls: ClassRecord) => {
    if (!supabase) return;
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa lớp "${cls.name}"? Toàn bộ học sinh và dữ liệu giao đề của lớp này cũng sẽ bị xóa.`
      )
    ) {
      return;
    }
    const { error } = await supabase.from('classes').delete().eq('id', cls.id);
    if (!error) {
      setClasses((prev) => prev.filter((item) => item.id !== cls.id));
      if (selectedClassId === cls.id) {
        setSelectedClassId('');
      }
    }
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !selectedClassId) return;
    const fullName = manualName.trim();
    const studentCode = manualCode.trim().toUpperCase();
    if (!fullName || !studentCode) {
      setActionMsg('Vui lòng nhập đầy đủ Họ tên và Số báo danh.');
      return;
    }

    setAddingManual(true);
    setActionMsg(null);
    try {
      const nextOrder =
        students.length > 0
          ? Math.max(...students.map((s) => s.order_index || 0)) + 1
          : 1;

      const { error } = await supabase.from('students').upsert(
        {
          class_id: selectedClassId,
          order_index: nextOrder,
          full_name: fullName,
          student_code: studentCode,
          access_code: manualAccessCode.trim() || generatePin(),
        },
        { onConflict: 'class_id,student_code' }
      );
      if (error) throw new Error(error.message);

      setManualName('');
      setManualCode('');
      setManualAccessCode('');
      await loadStudents();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Không thể thêm học sinh.');
    } finally {
      setAddingManual(false);
    }
  };

  const handleGenerateMissingPins = async () => {
    if (!supabase || !selectedClassId) return;
    const missing = students.filter((s) => !s.access_code);
    if (missing.length === 0) {
      setActionMsg('Tất cả học sinh trong lớp đều đã có mã truy cập.');
      return;
    }

    const updates = missing.map((s) => ({
      id: s.id,
      class_id: s.class_id,
      order_index: s.order_index,
      full_name: s.full_name,
      student_code: s.student_code,
      access_code: generatePin(),
    }));

    const { error } = await supabase.from('students').upsert(updates);
    if (error) {
      setActionMsg(`Lỗi tạo mã: ${error.message}`);
      return;
    }
    setActionMsg(`Đã tạo mã truy cập cho ${updates.length} học sinh.`);
    await loadStudents();
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!supabase) return;
    const { error } = await supabase.from('students').delete().eq('id', studentId);
    if (!error) {
      setStudents((prev) => prev.filter((s) => s.id !== studentId));
    }
  };

  const handleExportClassExcel = () => {
    if (!selectedClass || students.length === 0) return;
    const rows = students.map((s, idx) => ({
      STT: s.order_index || idx + 1,
      'Họ và tên': s.full_name,
      'Số báo danh': s.student_code,
      'Mã truy cập': s.access_code || '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, selectedClass.name);
    XLSX.writeFile(workbook, `Danh_sach_${selectedClass.name}.xlsx`);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Quản lý Lớp học &amp; Học sinh
            </h1>
            <p className="text-sm text-slate-600">
              Tạo lớp học, nhập nhanh danh sách từ Excel/Word và cấp mã truy cập phòng thi cho học sinh.
            </p>
          </div>
        </div>

        {!isConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Vui lòng kết nối Supabase tại{' '}
            <a href="/" className="font-semibold underline">
              Trang chủ
            </a>{' '}
            hoặc cấu hình biến môi trường trên Vercel để sử dụng tính năng quản lý lớp học.
          </div>
        )}

        {loadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Lỗi truy vấn Supabase: {loadError}. Hãy kiểm tra bạn đã chạy file{' '}
            <code className="font-mono">schema.sql</code> trong Supabase SQL Editor chưa.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cột trái: Danh sách lớp học */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <ClassForm
                onCreated={(newCls) => {
                  setClasses((prev) =>
                    [...prev, newCls].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
                  );
                  setSelectedClassId(newCls.id);
                }}
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-blue-600" />
                  <span>Danh sách lớp ({classes.length})</span>
                </h2>
              </div>

              {loadingClasses ? (
                <div className="py-6 text-center text-sm text-slate-500">Đang tải lớp...</div>
              ) : classes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 space-y-3">
                  <p>
                    Chưa có lớp học nào. Hãy tạo lớp đầu tiên ở phía trên (VD: 11A2, 12A10).
                  </p>
                  {isConfigured && (
                    <button
                      type="button"
                      onClick={handleSeedDemoClass}
                      disabled={creatingDemo}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {creatingDemo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Tạo lớp mẫu 12A10 (5 HS)</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {classes.map((cls) => {
                    const active = cls.id === selectedClassId;
                    return (
                      <div
                        key={cls.id}
                        className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-colors ${
                          active
                            ? 'bg-blue-50 text-blue-800 border border-blue-200 font-semibold'
                            : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedClassId(cls.id)}
                          className="flex-1 text-left flex items-center gap-2"
                        >
                          <Users className="h-4 w-4 shrink-0" />
                          <span>Lớp {cls.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(cls)}
                          title="Xóa lớp"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Cột phải: Học sinh của lớp đang chọn */}
          <div className="lg:col-span-8 space-y-5">
            {!selectedClass ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
                Chọn một lớp bên trái để xem và nhập danh sách học sinh.
              </div>
            ) : (
              <>
                <StudentUpload
                  classId={selectedClass.id}
                  classNameLabel={selectedClass.name}
                  onImported={loadStudents}
                />

                {/* Thêm học sinh lẻ */}
                <form
                  onSubmit={handleAddSingleStudent}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-blue-600" />
                    <span>Thêm nhanh từng học sinh vào lớp {selectedClass.name}</span>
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
                  {actionMsg && <p className="text-xs font-medium text-blue-700">{actionMsg}</p>}
                </form>

                {/* Bảng danh sách học sinh */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-slate-900">
                      Danh sách lớp {selectedClass.name} ({students.length} học sinh)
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
                        onClick={handleExportClassExcel}
                        disabled={students.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Xuất Excel</span>
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm theo họ tên, số báo danh hoặc mã truy cập..."
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {loadingStudents ? (
                    <div className="py-8 text-center text-sm text-slate-500">
                      Đang tải danh sách học sinh...
                    </div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                      {students.length === 0
                        ? 'Lớp này chưa có học sinh. Hãy dán danh sách hoặc tải file Excel ở trên.'
                        : 'Không tìm thấy học sinh khớp với từ khóa tìm kiếm.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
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
                            <th className="px-3 py-2.5 text-right text-xs font-semibold text-slate-600">
                              Xóa
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {filteredStudents.map((st, idx) => (
                            <tr key={st.id} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2 text-slate-600">
                                {st.order_index || idx + 1}
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {st.full_name}
                              </td>
                              <td className="px-3 py-2 font-mono text-xs font-semibold text-blue-700">
                                {st.student_code}
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-slate-700">
                                {st.access_code ? (
                                  <span className="rounded bg-slate-100 px-2 py-0.5">
                                    {st.access_code}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStudent(st.id)}
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  title="Xóa học sinh"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
