'use client';

import React, { useCallback, useEffect, useState } from 'react';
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
  CheckCircle2,
  Copy,
  Check,
  Database,
  Cpu,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { Navbar } from '@/components/Navbar';
import { useSupabase } from '@/components/SupabaseProvider';
import { SUPABASE_SCHEMA_SQL } from '@/lib/schemaSql';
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

interface HealthStatus {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  environment: 'vercel' | 'local';
}

export default function HomePage() {
  const {
    supabase,
    isConfigured,
    configSource,
    saveQuickCredentials,
    clearQuickCredentials,
  } = useSupabase();

  const [stats, setStats] = useState<DashboardStats>({
    classesCount: 0,
    studentsCount: 0,
    examsCount: 0,
    submissionsCount: 0,
  });
  const [openExams, setOpenExams] = useState<GroupedOpenExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbSchemaMissing, setDbSchemaMissing] = useState(false);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Form kết nối nhanh trên trình duyệt
  const [quickUrl, setQuickUrl] = useState('');
  const [quickAnonKey, setQuickAnonKey] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [connFeedback, setConnFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setDbSchemaMissing(false);

    try {
      const healthRes = await fetch('/api/health');
      if (healthRes.ok) {
        const h = (await healthRes.json()) as HealthStatus;
        setHealth(h);
      }
    } catch {
      // Ignore health check error
    }

    if (!supabase) {
      setShowSetupWizard(true);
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

      if (classesRes.error) {
        const msg = classesRes.error.message.toLowerCase();
        if (msg.includes('relation') || msg.includes('does not exist') || msg.includes('schema cache')) {
          setDbSchemaMissing(true);
          setShowSetupWizard(true);
        }
      }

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
  }, [supabase]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleQuickConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = quickUrl.trim();
    const key = quickAnonKey.trim();

    if (!url.startsWith('https://') || !key) {
      setConnFeedback({
        type: 'error',
        text: 'Vui lòng nhập đúng định dạng Supabase Project URL (https://...) và Anon Key.',
      });
      return;
    }

    setTestingConn(true);
    setConnFeedback(null);

    try {
      const testClient = createClient(url, key, { auth: { persistSession: false } });
      const { error } = await testClient
        .from('classes')
        .select('id', { count: 'exact', head: true });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('relation') || lower.includes('schema cache') || lower.includes('does not exist')) {
          saveQuickCredentials(url, key);
          setDbSchemaMissing(true);
          setConnFeedback({
            type: 'error',
            text: 'Đã kết nối tới Supabase URL, nhưng chưa có bảng dữ liệu! Hãy copy schema.sql bên dưới và chạy trong Supabase SQL Editor.',
          });
          return;
        }
        throw new Error(error.message);
      }

      saveQuickCredentials(url, key);
      setConnFeedback({
        type: 'success',
        text: 'Kết nối Supabase thành công! Trình duyệt hiện đã sẵn sàng thao tác ngay.',
      });
    } catch (err) {
      setConnFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể kết nối tới Supabase.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const geminiReady = health?.geminiConfigured ?? false;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 space-y-8">
        {/* Status Bar & Setup Assistant */}
        {(!isConfigured || dbSchemaMissing || (health && !geminiReady) || configSource === 'browser') && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 text-amber-950 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
                <div className="space-y-1 text-sm">
                  <p className="font-bold">
                    {!isConfigured
                      ? 'Chưa kết nối Supabase'
                      : dbSchemaMissing
                      ? 'Đã kết nối Supabase nhưng chưa chạy bảng schema.sql'
                      : !geminiReady
                      ? 'Chưa cấu hình GEMINI_API_KEY cho tính năng AI'
                      : 'Đang dùng cấu hình kết nối nhanh trên trình duyệt'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                        isConfigured && !dbSchemaMissing
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200/80 text-amber-900'
                      }`}
                    >
                      <Database className="h-3.5 w-3.5" />
                      Supabase:{' '}
                      {!isConfigured
                        ? 'Chưa cấu hình'
                        : dbSchemaMissing
                        ? 'Thiếu bảng schema.sql'
                        : 'Đã kết nối'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                        geminiReady
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200/80 text-amber-900'
                      }`}
                    >
                      <Cpu className="h-3.5 w-3.5" />
                      Gemini AI: {geminiReady ? 'Sẵn sàng' : 'Thiếu GEMINI_API_KEY'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSetupWizard((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/70"
              >
                <span>{showSetupWizard ? 'Ẩn hướng dẫn cài đặt' : 'Mở cấu hình kết nối'}</span>
                {showSetupWizard ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>

            {showSetupWizard && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 border-t border-amber-200 pt-4">
                {/* Cột 1: Cấu hình Vercel + Copy SQL */}
                <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-3 text-xs text-slate-700">
                  <p className="text-sm font-bold text-slate-900">
                    1. Cài đặt chuẩn trên Vercel (cho cả Học sinh &amp; AI)
                  </p>
                  <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
                    <li>
                      Mở <strong>Supabase -&gt; SQL Editor</strong>, dán mã SQL bên dưới và bấm{' '}
                      <strong>Run</strong> để khởi tạo 6 bảng &amp; Storage bucket{' '}
                      <code className="bg-slate-100 px-1 rounded">essay-images</code>.
                    </li>
                    <li>
                      Trên <strong>Vercel Dashboard -&gt; Settings -&gt; Environment Variables</strong>{' '}
                      (hoặc file <code className="bg-slate-100 px-1 rounded">.env.local</code> nếu chạy local), thêm đủ 3 biến:
                      <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-blue-700">
                        <li>NEXT_PUBLIC_SUPABASE_URL</li>
                        <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
                        <li>GEMINI_API_KEY</li>
                      </ul>
                    </li>
                    <li>
                      Vào tab <strong>Deployments -&gt; Redeploy</strong> trên Vercel để áp dụng biến môi trường mới.
                    </li>
                  </ol>

                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      {copiedSql ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Đã sao chép schema.sql!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Sao chép toàn bộ schema.sql</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Cột 2: Kết nối nhanh trình duyệt */}
                <form
                  onSubmit={handleQuickConnect}
                  className="rounded-xl border border-amber-200 bg-white p-4 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-slate-900">
                      2. Kết nối nhanh Supabase trên trình duyệt này
                    </p>
                    {configSource === 'browser' && (
                      <button
                        type="button"
                        onClick={clearQuickCredentials}
                        className="text-red-600 font-semibold hover:underline"
                      >
                        Xóa cấu hình tạm
                      </button>
                    )}
                  </div>
                  <p className="text-slate-600">
                    Dùng để giáo viên kiểm tra kết nối và nhập lớp/đề ngay trước khi cấu hình xong Environment Variables trên Vercel.
                  </p>

                  <div className="space-y-2">
                    <input
                      type="url"
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                      placeholder="NEXT_PUBLIC_SUPABASE_URL (VD: https://xxxx.supabase.co)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      value={quickAnonKey}
                      onChange={(e) => setQuickAnonKey(e.target.value)}
                      placeholder="NEXT_PUBLIC_SUPABASE_ANON_KEY (eyJ...)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {connFeedback && (
                    <div
                      className={`rounded-lg px-3 py-2 font-medium ${
                        connFeedback.type === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-red-50 text-red-800 border border-red-200'
                      }`}
                    >
                      {connFeedback.text}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={testingConn}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {testingConn ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Kiểm tra &amp; Kết nối ngay</span>
                  </button>
                </form>
              </div>
            )}
          </section>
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
