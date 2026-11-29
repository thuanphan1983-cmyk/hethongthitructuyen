'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  FilePlus2,
  Send,
  BarChart3,
  Clock,
  ArrowRight,
  GraduationCap,
  Sparkles,
  AlertTriangle,
  BookOpenCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useSupabase } from '@/components/SupabaseProvider';
import type { ExamAssignmentRecord } from '@/lib/types';

interface DashboardStats {
  classesCount: number;
  studentsCount: number;
  examsCount: number;
  submissionsCount: number;
}

interface GroupedOpenExam {
  examId: string;
  title: string;
  description: string | null;
  classNames: string[];
  durationMinutes: number;
  startTime: string;
  endTime: string;
}

export default function HomePage() {
  const { supabase, isConfigured, configError } = useSupabase();
  const [stats, setStats] = useState<DashboardStats>({
    classesCount: 0,
    studentsCount: 0,
    examsCount: 0,
    submissionsCount: 0,
  });
  const [openExams, setOpenExams] = useState<GroupedOpenExam[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboard = async () => {
      if (!supabase) {
        setLoading(false);
        return;
      }

      try {
        const [classesRes, studentsRes, examsRes, submissionsRes, assignmentsRes] =
          await Promise.all([
            supabase.from('classes').select('id', { count: 'exact', head: true }),
            supabase.from('students').select('id', { count: 'exact', head: true }),
            supabase.from('exams').select('id', { count: 'exact', head: true }),
            supabase.from('submissions').select('id', { count: 'exact', head: true }),
            supabase
              .from('exam_assignments')
              .select('*, exams(*), classes(*)')
              .gte('end_time', new Date().toISOString())
              .order('start_time', { ascending: true }),
          ]);

        setStats({
          classesCount: classesRes.count || 0,
          studentsCount: studentsRes.count || 0,
          examsCount: examsRes.count || 0,
          submissionsCount: submissionsRes.count || 0,
        });

        const groupedMap = new Map<string, GroupedOpenExam>();
        const rows = (assignmentsRes.data || []) as ExamAssignmentRecord[];

        for (const row of rows) {
          if (!row.exams) continue;
          const existing = groupedMap.get(row.exam_id);
          const className = row.classes?.name || 'Lớp học';
          if (existing) {
            if (!existing.classNames.includes(className)) {
              existing.classNames.push(className);
            }
          } else {
            groupedMap.set(row.exam_id, {
              examId: row.exam_id,
              title: row.exams.title,
              description: row.exams.description,
              classNames: [className],
              durationMinutes: row.duration_minutes,
              startTime: row.start_time,
              endTime: row.end_time,
            });
          }
        }

        setOpenExams(Array.from(groupedMap.values()));
      } catch (err) {
        console.error('Lỗi tải dữ liệu trang chủ:', err);
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, [supabase]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 space-y-8">
        {!isConfigured && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
            <div className="text-sm">
              <p className="font-semibold">Chưa kết nối Supabase</p>
              <p className="mt-0.5">
                {configError} Hãy tạo file <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.local</code> từ{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.local.example</code> và chạy file{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">schema.sql</code> trong Supabase SQL Editor.
              </p>
            </div>
          </div>
        )}

        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 sm:p-10 text-white shadow-lg">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Powered by Gemini 2.5 Pro &amp; KaTeX Math Engine</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Hệ thống Kiểm tra &amp; Chấm tự luận AI - Thầy Thuấn Phan
            </h1>
            <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
              Số hóa đề thi Toán từ PDF, Ảnh, Word chỉ trong vài giây; tổ chức phòng thi trực tuyến
              cho học sinh với 4 dạng câu hỏi chuẩn Bộ GD&amp;ĐT; tự động chấm trắc nghiệm, trả lời ngắn
              và chấm bài tự luận viết tay qua ảnh theo từng bước Rubric.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/admin/exams/create"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50 transition-colors"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>Tạo đề thi từ PDF / Ảnh / Word</span>
              </Link>
              <Link
                href="/admin/classes"
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
              >
                <Users className="h-4 w-4" />
                <span>Quản lý lớp học</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Stats Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Lớp học', value: stats.classesCount, icon: GraduationCap, color: 'text-blue-600 bg-blue-50' },
            { label: 'Học sinh', value: stats.studentsCount, icon: Users, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'Đề thi đã tạo', value: stats.examsCount, icon: BookOpenCheck, color: 'text-indigo-600 bg-indigo-50' },
            { label: 'Lượt nộp bài', value: stats.submissionsCount, icon: BarChart3, color: 'text-amber-600 bg-amber-50' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${item.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className="text-2xl font-bold text-slate-900">
                    {loading ? '—' : item.value}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Teacher Workflow Modules */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Chức năng dành cho Giáo viên</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              href="/admin/classes"
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600 mb-3">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-blue-700">
                1. Quản lý Lớp &amp; Học sinh
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Tạo lớp 11A2, 12A10..., dán nhanh danh sách từ Excel/Word hoặc tải file .xlsx/.csv.
              </p>
            </Link>

            <Link
              href="/admin/exams/create"
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 mb-3">
                <FilePlus2 className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-indigo-700">
                2. Tạo đề thi AI
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Tải PDF, Ảnh hoặc Word (.docx). AI tự bóc tách 4 phần, giải đáp án &amp; tạo Rubric tự luận.
              </p>
            </Link>

            <Link
              href="/admin/exams/assign"
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 mb-3">
                <Send className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-emerald-700">
                3. Giao đề &amp; Phòng thi
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Giao cho nhiều lớp, cài thời lượng thi, khung giờ mở/đóng đề, đảo câu và đảo đáp án.
              </p>
            </Link>

            <Link
              href="/admin/results"
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600 mb-3">
                <BarChart3 className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-amber-700">
                4. Bảng điểm &amp; Chấm AI
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Xem đối chiếu ảnh viết tay với nhận xét AI, sửa điểm tay và xuất file Excel (.xlsx).
              </p>
            </Link>
          </div>
        </section>

        {/* Active Exam Rooms for Students */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Phòng thi dành cho Học sinh</h2>
            <Link
              href="/admin/exams/assign"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Cấu hình giao đề &rarr;
            </Link>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải danh sách phòng thi...
            </div>
          ) : openExams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Hiện chưa có phòng thi nào đang mở hoặc sắp diễn ra.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Giáo viên vui lòng tạo đề thi và vào mục &ldquo;Giao đề &amp; Phòng thi&rdquo; để mở phòng cho lớp.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {openExams.map((exam) => {
                const now = Date.now();
                const started = new Date(exam.startTime).getTime() <= now;
                return (
                  <div
                    key={exam.examId}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            started
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {started ? 'Đang mở thi' : 'Sắp mở'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {exam.durationMinutes} phút
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900">{exam.title}</h3>
                      {exam.description && (
                        <p className="text-xs text-slate-600 line-clamp-2">{exam.description}</p>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {exam.classNames.map((cls) => (
                          <span
                            key={cls}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                          >
                            Lớp {cls}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">
                        Đóng: {new Date(exam.endTime).toLocaleString('vi-VN')}
                      </span>
                      <Link
                        href={`/exam/${exam.examId}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                      >
                        <span>Vào thi</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
