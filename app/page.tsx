'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  FilePlus2,
  FileType2,
  Send,
  BarChart3,
  Clock,
  ArrowRight,
  GraduationCap,
  BookOpenCheck,
  CheckCircle2,
  Copy,
  Check,
  Database,
  Cpu,
  ChevronDown,
  ChevronUp,
  Loader2,
  Wand2,
  KeyRound,
  TableProperties,
  Gamepad2,
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { Navbar } from '@/components/Navbar';
import { isAdminRole } from '@/lib/types';
import { useSupabase } from '@/components/SupabaseProvider';
import { fetchDashboardData } from '@/lib/db';
import { SUPABASE_SCHEMA_SQL } from '@/lib/schemaSql';
import { getSavedGeminiKey, saveGeminiKey } from '@/lib/geminiClientKey';
import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from '@/lib/geminiKeyFormat';
import { seedFullDemoWorkspace } from '@/lib/sampleData';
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
  databaseConfigured?: boolean;
  databaseConnected?: boolean;
  databaseProvider?: 'neon' | 'supabase' | 'local';
  tablesReady?: boolean;
  blobConfigured?: boolean;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  environment: 'vercel' | 'local';
}

export default function HomePage() {
  const {
    db,
    dbProvider,
    blobConfigured,
    isConfigured,
    configSource,
    teacherSession,
    hasTeacherGeminiKey,
    openGeminiKeyModal,
    saveQuickCredentials,
    clearQuickCredentials,
  } = useSupabase();
  const isSuperAdmin = isAdminRole(teacherSession?.role);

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
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [demoFeedback, setDemoFeedback] = useState<string | null>(null);

  // Quick Connect Supabase
  const [quickUrl, setQuickUrl] = useState('');
  const [quickAnonKey, setQuickAnonKey] = useState('');
  const [testingConn, setTestingConn] = useState(false);
  const [connFeedback, setConnFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Quick Gemini Key
  const [quickGeminiKey, setQuickGeminiKey] = useState('');
  const [geminiSaved, setGeminiSaved] = useState(false);
  const [quickGeminiError, setQuickGeminiError] = useState<string | null>(null);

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
      // Ignore health check failure
    }

    try {
      const data = await fetchDashboardData(db);
      setDbSchemaMissing(data.schemaError);
      if (data.schemaError) {
        setShowSetupWizard(true);
      }

      setStats({
        classesCount: data.classesCount,
        studentsCount: data.studentsCount,
        examsCount: data.examsCount,
        submissionsCount: data.submissionsCount,
      });

      const groupedMap = new Map<string, GroupedOpenExam>();
      for (const row of data.openAssignments as ExamAssignmentRecord[]) {
        if (!row.exams) continue;
        const existing = groupedMap.get(row.exam_id);
        const className = row.is_open_class
          ? 'Lớp tự do'
          : row.classes?.name || 'Lớp học';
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
  }, [db]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setDemoFeedback(null);
    try {
      await seedFullDemoWorkspace(db);
      await loadDashboard();
      setDemoFeedback(
        'Đã khởi tạo xong Lớp 12A10 (5 HS), Đề minh họa Toán 12 (4 phần) và mở Phòng thi 45 phút!'
      );
    } catch (err) {
      setDemoFeedback(
        err instanceof Error ? err.message : 'Không thể khởi tạo dữ liệu mẫu.'
      );
    } finally {
      setSeedingDemo(false);
    }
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
        if (
          lower.includes('relation') ||
          lower.includes('schema cache') ||
          lower.includes('does not exist')
        ) {
          saveQuickCredentials(url, key);
          setDbSchemaMissing(true);
          setConnFeedback({
            type: 'error',
            text: 'Đã kết nối tới Supabase URL, nhưng chưa có bảng dữ liệu! Hãy sao chép schema.sql bên trái và chạy trong Supabase SQL Editor.',
          });
          return;
        }
        throw new Error(error.message);
      }

      saveQuickCredentials(url, key);
      setConnFeedback({
        type: 'success',
        text: 'Kết nối Supabase Cloud thành công!',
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

  useEffect(() => {
    setQuickGeminiKey(getSavedGeminiKey(teacherSession?.teacherId));
  }, [teacherSession?.teacherId]);

  const handleSaveQuickGemini = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickGeminiKey.trim();
    if (cleaned && !isValidGeminiKeyFormat(cleaned)) {
      setQuickGeminiError(GEMINI_KEY_FORMAT_ERROR);
      return;
    }
    setQuickGeminiError(null);
    saveGeminiKey(cleaned, teacherSession?.teacherId);
    setGeminiSaved(true);
    setTimeout(() => setGeminiSaved(false), 2500);
  };

  const serverGeminiReady = health?.geminiConfigured ?? false;
  const anyGeminiReady = isSuperAdmin
    ? serverGeminiReady || Boolean(quickGeminiKey.trim())
    : Boolean(quickGeminiKey.trim());

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 space-y-8">
        {/* Status & Setup Strip */}
        <section
          className={`rounded-2xl border p-4 sm:p-5 shadow-sm space-y-4 ${
            isConfigured && !dbSchemaMissing && anyGeminiReady
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                    isConfigured && !dbSchemaMissing
                      ? 'bg-emerald-100 text-emerald-800'
                      : dbSchemaMissing
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  {isConfigured && !dbSchemaMissing
                    ? dbProvider === 'neon'
                      ? `Neon Postgres Cloud${blobConfigured ? ' + Vercel Blob' : ''} (Đã kết nối)`
                      : configSource === 'browser'
                      ? 'Supabase Cloud (Kết nối trình duyệt)'
                      : 'Supabase Cloud (Đã kết nối)'
                    : dbSchemaMissing
                    ? 'Cơ sở dữ liệu: Thiếu bảng schema.sql'
                    : 'Chế độ Lưu cục bộ (Dùng ngay trên trình duyệt)'}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                    anyGeminiReady
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  Gemini AI:{' '}
                  {isSuperAdmin
                    ? serverGeminiReady
                      ? 'Sẵn sàng (Server)'
                      : quickGeminiKey.trim()
                      ? 'Sẵn sàng (Key cá nhân)'
                      : 'Chưa nhập Key'
                    : quickGeminiKey.trim()
                    ? 'Sẵn sàng (Key cá nhân)'
                    : 'Chưa nhập Key cá nhân'}
                </span>
              </div>

              {!isConfigured && (
                <p className="text-xs text-slate-600 pt-1">
                  Bạn có thể tạo lớp, soạn đề, giao đề, thi thử và xuất Excel ngay bây giờ trên trình duyệt này. Khi muốn đồng bộ cho học sinh thi từ điện thoại/máy khác, hãy kết nối Supabase trong phần Cấu hình.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.examsCount === 0 && !dbSchemaMissing && (
                <button
                  type="button"
                  onClick={handleSeedDemo}
                  disabled={seedingDemo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {seedingDemo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>Tạo dữ liệu mẫu dùng thử</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSetupWizard((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>
                  {showSetupWizard
                    ? 'Ẩn cấu hình'
                    : isSuperAdmin
                    ? 'Cấu hình Cloud & Gemini Key'
                    : 'Cấu hình Gemini API Key cá nhân'}
                </span>
                {showSetupWizard ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {demoFeedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {demoFeedback}
            </div>
          )}

          {(showSetupWizard || (!isSuperAdmin && teacherSession && !hasTeacherGeminiKey && !quickGeminiKey.trim())) && (
            <div className={`grid grid-cols-1 ${isSuperAdmin ? 'lg:grid-cols-3' : ''} gap-4 border-t border-slate-200 pt-4`}>
              {isSuperAdmin && (
                <>
              {/* Cột 1: Vercel + Copy SQL */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs text-slate-700">
                <p className="text-sm font-bold text-slate-900">
                  1. Đồng bộ đa thiết bị (Supabase + Vercel)
                </p>
                <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                  <li>
                    Mở <strong>Supabase -&gt; SQL Editor</strong>, dán và chạy{' '}
                    <code className="bg-white px-1 rounded border">schema.sql</code>.
                  </li>
                  <li>
                    Trên <strong>Vercel -&gt; Settings -&gt; Environment Variables</strong>, thêm 3 biến:{' '}
                    <code className="font-mono text-blue-700">
                      NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, GEMINI_API_KEY
                    </code>
                    .
                  </li>
                  <li>
                    Vào <strong>Deployments -&gt; Redeploy</strong> để hoàn tất.
                  </li>
                </ol>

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
                      <span>Sao chép schema.sql</span>
                    </>
                  )}
                </button>
              </div>

              {/* Cột 2: Quick Connect Supabase */}
              <form
                onSubmit={handleQuickConnect}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-slate-900">
                    2. Kết nối nhanh Supabase
                  </p>
                  {configSource === 'browser' && (
                    <button
                      type="button"
                      onClick={clearQuickCredentials}
                      className="text-red-600 font-semibold hover:underline"
                    >
                      Ngắt kết nối
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={quickUrl}
                  onChange={(e) => setQuickUrl(e.target.value)}
                  placeholder="Project URL (https://xxxx.supabase.co)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                />
                <input
                  type="password"
                  value={quickAnonKey}
                  onChange={(e) => setQuickAnonKey(e.target.value)}
                  placeholder="Anon public key (eyJ...)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                />
                {connFeedback && (
                  <p
                    className={`font-medium ${
                      connFeedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {connFeedback.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={testingConn}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {testingConn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Kiểm tra &amp; Kết nối</span>
                </button>
              </form>
                </>
              )}

              {/* Cột 3: Quick Gemini API Key */}
              <form
                onSubmit={handleSaveQuickGemini}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs"
              >
                <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-indigo-600" />
                  <span>Khóa Gemini AI cá nhân (Bóc tách &amp; Chấm bài)</span>
                </p>
                <p className="text-slate-600">
                  {isSuperAdmin && serverGeminiReady
                    ? 'Máy chủ đã cấu hình sẵn GEMINI_API_KEY (có thể nhập khóa riêng nếu muốn ghi đè).'
                    : 'Dán khóa Google AI Studio cá nhân tại đây (lưu riêng cho tài khoản của bạn trên trình duyệt, không dùng chung hạn mức key khác).'}
                </p>
                <input
                  type="password"
                  value={quickGeminiKey}
                  onChange={(e) => {
                    setQuickGeminiKey(e.target.value);
                    if (quickGeminiError) setQuickGeminiError(null);
                  }}
                  placeholder="AIzaSy... hoặc AQ...."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                />
                {quickGeminiError && (
                  <p className="text-[11px] font-medium text-red-700">{quickGeminiError}</p>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <span>{geminiSaved ? 'Đã lưu khóa Gemini!' : 'Lưu khóa Gemini cá nhân'}</span>
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 sm:p-8 text-white shadow-lg">
          <div className="max-w-3xl space-y-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Tạo đề - Kiểm tra - Chấm tự luận
            </h1>
            <p className="text-blue-100 text-sm sm:text-base">
              Không gian làm việc độc lập cho từng giáo viên: soạn đề, giao bài theo lớp, thi trực tuyến và chấm điểm tự động.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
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
              href="/admin/lesson-plans"
              className="group rounded-xl border border-emerald-200 bg-white p-5 shadow-sm hover:border-emerald-400 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-600 mb-3">
                <BookOpenCheck className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-teal-700">
                2. Soạn Giáo án &amp; Năng lực số
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Soạn KHBD chuẩn CV 5512 tích hợp Thông tư 02/2025 (THCS 6–9 &amp; THPT 10–12), tải Word A4 dọc.
              </p>
            </Link>

            <Link
              href="/admin/matrix"
              className="group rounded-xl border border-indigo-200 bg-white p-5 shadow-sm hover:border-indigo-400 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-50 text-purple-600 mb-3">
                <TableProperties className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-purple-700">
                3. Ma trận &amp; Đặc tả 7991
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Tạo khung ma trận &amp; bản đặc tả chuẩn CV 7991/BGDĐT, xuất Word ngang/dọc &amp; sinh đề 1 chạm.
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
                4. Tạo đề thi AI
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Tải PDF, Ảnh hoặc Word (.docx). AI tự bóc tách 4 phần, giải đáp án &amp; tạo Rubric tự luận.
              </p>
            </Link>

            <Link
              href="/admin/convert-to-word"
              className="group rounded-xl border border-sky-200 bg-white p-5 shadow-sm hover:border-sky-400 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-600 mb-3">
                <FileType2 className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-sky-700">
                5. Chuyển PDF / Ảnh sang Word
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Giữ nguyên nội dung &amp; hình gốc cho file PDF/ảnh in; riêng bài viết tay tự vẽ lại hình chuẩn SGK và xuất .docx.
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
                6. Giao đề &amp; Phòng thi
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
                7. Bảng điểm &amp; Chấm AI
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Xem đối chiếu ảnh viết tay với nhận xét AI, sửa điểm tay và xuất file Excel (.xlsx).
              </p>
            </Link>

            <Link
              href="/admin/games"
              className="group rounded-xl border border-orange-200 bg-white p-5 shadow-sm hover:border-orange-400 hover:shadow-md transition-all"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-50 text-orange-600 mb-3">
                <Gamepad2 className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-slate-900 group-hover:text-orange-700">
                8. Trò chơi &amp; Hoạt động
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Rung chuông vàng, Đường lên đỉnh, Lật hộp quà từ SGK KNTT 2018; trình chiếu &amp; giao về nhà.
              </p>
            </Link>
          </div>
        </section>

        {/* Active Exam Rooms for Students */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">Phòng thi dành cho Học sinh</h2>
            <div className="flex items-center gap-4">
              <Link
                href="/play"
                className="text-xs font-semibold text-orange-600 hover:underline"
              >
                Cổng trò chơi về nhà (/play) &rarr;
              </Link>
              <Link
                href="/admin/exams/assign"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Cấu hình giao đề &rarr;
              </Link>
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải danh sách phòng thi...
            </div>
          ) : openExams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Hiện chưa có phòng thi nào đang mở hoặc sắp diễn ra.
              </p>
              <p className="text-xs text-slate-500">
                Bạn có thể bấm &ldquo;Tạo dữ liệu mẫu dùng thử&rdquo; ở phía trên hoặc vào Tạo đề AI &amp; Giao đề để mở phòng thi mới.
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
