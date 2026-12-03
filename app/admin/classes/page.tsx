'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  GraduationCap,
  Loader2,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ClassForm } from '@/components/ClassForm';
import { useSupabase } from '@/components/SupabaseProvider';
import { deleteClass, listClasses } from '@/lib/db';
import { resolveClassSchoolYear } from '@/lib/classAnalytics';
import { seedSampleClassAndStudents } from '@/lib/sampleData';
import type { ClassRecord } from '@/lib/types';

export default function ClassesAdminPage() {
  const { db, isConfigured } = useSupabase();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadClassesData = useCallback(async () => {
    setLoadingClasses(true);
    setLoadError(null);
    try {
      const list = await listClasses(db);
      setClasses(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải danh sách lớp.';
      setLoadError(msg);
      console.error('Lỗi tải danh sách lớp:', err);
    } finally {
      setLoadingClasses(false);
    }
  }, [db]);

  useEffect(() => {
    loadClassesData();
  }, [loadClassesData]);

  const handleSeedDemoClass = async () => {
    setCreatingDemo(true);
    setLoadError(null);
    try {
      await seedSampleClassAndStudents(db);
      await loadClassesData();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không tạo được lớp mẫu.');
    } finally {
      setCreatingDemo(false);
    }
  };

  const handleDeleteClass = async (cls: ClassRecord) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa lớp "${cls.name}"? Toàn bộ học sinh và dữ liệu giao đề của lớp này cũng sẽ bị xóa.`
      )
    ) {
      return;
    }
    try {
      await deleteClass(db, cls.id);
      setClasses((prev) => prev.filter((item) => item.id !== cls.id));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không xóa được lớp.');
    }
  };

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        resolveClassSchoolYear(c).toLowerCase().includes(q)
    );
  }, [classes, searchQuery]);

  const totalStudentsAll = useMemo(
    () => classes.reduce((acc, c) => acc + (c.students_count ?? 0), 0),
    [classes]
  );

  const totalAssignmentsAll = useMemo(
    () => classes.reduce((acc, c) => acc + (c.assignments_count ?? 0), 0),
    [classes]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/50">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Trung tâm Quản lý Lớp học &amp; Kết quả thi
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Bấm vào từng lớp để xem lịch sử đề đã giao, đối chiếu ngay học sinh đã thi / chưa thi và quản lý danh sách lớp.
            </p>
          </div>
          {!isConfigured && (
            <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
              Chế độ lưu cục bộ (trình duyệt này)
            </span>
          )}
        </div>

        {loadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Lỗi truy vấn cơ sở dữ liệu: {loadError}
          </div>
        )}

        {/* Tổng quan + Form tạo lớp */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <ClassForm
              onCreated={(newCls) => {
                setClasses((prev) =>
                  [
                    ...prev,
                    {
                      ...newCls,
                      students_count: newCls.students_count ?? 0,
                      assignments_count: newCls.assignments_count ?? 0,
                    },
                  ].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
                );
              }}
            />
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-center">
              <p className="text-xs text-slate-500">Tổng số lớp</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{classes.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-center">
              <p className="text-xs text-slate-500">Tổng sĩ số</p>
              <p className="text-2xl font-bold text-blue-600 mt-1">{totalStudentsAll}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-center">
              <p className="text-xs text-slate-500">Đề đã giao</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">{totalAssignmentsAll}</p>
            </div>
          </div>
        </div>

        {/* Danh sách các lớp học dạng thẻ tương tác */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-blue-600" />
              <span>Danh sách Lớp học ({filteredClasses.length})</span>
            </h2>

            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên lớp hoặc năm học..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {loadingClasses ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-blue-600" />
              Đang tải danh sách lớp học...
            </div>
          ) : classes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500 space-y-3">
              <p>
                Chưa có lớp học nào. Hãy tạo lớp đầu tiên ở phía trên (VD: 11A2, 12A10).
              </p>
              <button
                type="button"
                onClick={handleSeedDemoClass}
                disabled={creatingDemo}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {creatingDemo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Tạo lớp mẫu 12A10 (5 HS)</span>
              </button>
            </div>
          ) : filteredClasses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              Không tìm thấy lớp nào khớp với từ khóa tìm kiếm.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClasses.map((cls) => {
                const schoolYear = resolveClassSchoolYear(cls);
                const studentCount = cls.students_count ?? 0;
                const assignCount = cls.assignments_count ?? 0;

                return (
                  <div
                    key={cls.id}
                    className="group rounded-2xl border border-slate-200 bg-white hover:border-blue-400 hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
                  >
                    <Link
                      href={`/admin/classes/${cls.id}`}
                      className="p-5 space-y-4 block flex-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                            <GraduationCap className="h-5 w-5" />
                          </span>
                          <div>
                            <h3 className="text-lg font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                              Lớp {cls.name}
                            </h3>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                              <Calendar className="h-3 w-3" />
                              <span>Năm học {schoolYear}</span>
                            </span>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                          <span>Chi tiết</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <div className="text-[11px] text-slate-500 flex items-center gap-1">
                            <Users className="h-3 w-3 text-blue-600" />
                            <span>Sĩ số</span>
                          </div>
                          <div className="text-base font-bold text-slate-900 mt-0.5">
                            {studentCount} em
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                          <div className="text-[11px] text-slate-500 flex items-center gap-1">
                            <BookOpen className="h-3 w-3 text-indigo-600" />
                            <span>Đề đã giao</span>
                          </div>
                          <div className="text-base font-bold text-slate-900 mt-0.5">
                            {assignCount} đề
                          </div>
                        </div>
                      </div>
                    </Link>

                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/admin/classes/${cls.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200"
                        >
                          <span>Mở lớp &amp; Thống kê</span>
                        </Link>
                        <Link
                          href={`/admin/exams/assign?classId=${cls.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200"
                        >
                          <Send className="h-3 w-3" />
                          <span>Giao đề</span>
                        </Link>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        title="Xóa lớp"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
