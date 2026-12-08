'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpenCheck,
  Calculator,
  Users,
  TableProperties,
  FilePlus2,
  FileType2,
  FolderKanban,
  Send,
  BarChart3,
  Home,
  KeyRound,
  LogOut,
  UserCog,
  Gamepad2,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';

import { isAdminRole } from '@/lib/types';

const BASE_NAV_ITEMS = [
  { href: '/', label: 'Trang chủ', icon: Home, exact: true },
  { href: '/admin/classes', label: 'Lớp & Học sinh', icon: Users, exact: false },
  { href: '/admin/lesson-plans', label: 'Soạn Giáo án & Năng lực số', icon: BookOpenCheck, exact: false },
  { href: '/admin/matrix', label: 'Tạo Ma trận & Đặc tả', icon: TableProperties, exact: false },
  { href: '/admin/games', label: 'Trò chơi & Hoạt động', icon: Gamepad2, exact: false },
  { href: '/admin/exams/create', label: 'Tạo đề AI', icon: FilePlus2, exact: false },
  { href: '/admin/convert-to-word', label: 'Chuyển PDF / Ảnh sang Word', icon: FileType2, exact: false },
  { href: '/admin/exams', label: 'Kho đề thi', icon: FolderKanban, exact: true },
  { href: '/admin/exams/assign', label: 'Giao đề & Phòng thi', icon: Send, exact: false },
  { href: '/admin/results', label: 'Kết quả & Chấm điểm', icon: BarChart3, exact: false },
];

export function Navbar() {
  const pathname = usePathname();
  const {
    teacherSession,
    hasTeacherGeminiKey,
    openGeminiKeyModal,
  } = useSupabase();
  const [loggingOut, setLoggingOut] = useState(false);

  const navItems = useMemo(() => {
    if (isAdminRole(teacherSession?.role)) {
      return [
        ...BASE_NAV_ITEMS,
        { href: '/admin/teachers', label: 'Quản lý Giáo viên', icon: UserCog, exact: false },
      ];
    }
    return BASE_NAV_ITEMS;
  }, [teacherSession?.role]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/admin/auth', { method: 'DELETE' });
    } finally {
      window.location.assign('/login');
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm group-hover:bg-blue-700 transition-colors">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
              Tạo đề - Kiểm tra - Chấm tự luận
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              Không gian làm việc Giáo viên
            </p>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {teacherSession && (
            <button
              type="button"
              onClick={() => openGeminiKeyModal()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ml-1 ${
                hasTeacherGeminiKey
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
              title="Cài đặt & kiểm tra Google Gemini API Key cá nhân"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>Cài đặt API Key</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  hasTeacherGeminiKey
                    ? 'bg-emerald-600 text-white'
                    : 'bg-orange-500 text-white'
                }`}
              >
                {hasTeacherGeminiKey ? 'Đã kết nối AI' : 'Chưa nhập API Key'}
              </span>
            </button>
          )}
          {teacherSession && (
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs ml-1"
              title={`Tài khoản đang đăng nhập: @${teacherSession.username}`}
            >
              <span className="font-bold text-slate-900 max-w-[160px] truncate">
                {teacherSession.fullName}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                  isAdminRole(teacherSession.role)
                    ? 'bg-indigo-100 text-indigo-700'
                    : 'bg-blue-100 text-blue-700'
                }`}
              >
                {isAdminRole(teacherSession.role) ? 'Admin' : 'Giáo viên'}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:border-red-200 hover:text-red-700 transition-colors ml-1"
            title="Đăng xuất khỏi tài khoản hiện tại"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Đăng xuất</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
