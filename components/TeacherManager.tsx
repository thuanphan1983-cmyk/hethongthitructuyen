'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import type { TeacherRecord } from '@/lib/types';

export function TeacherManager() {
  const { teacherSession, authLoading } = useSupabase();

  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Created credential toast for quick copy to Zalo
  const [createdCreds, setCreatedCreds] = useState<{
    fullName: string;
    username: string;
    password: string;
  } | null>(null);
  const [knownPasswords, setKnownPasswords] = useState<Record<string, string>>({});
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);

  // Inline reset password
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/teachers', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        teachers?: TeacherRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không tải được danh sách giáo viên.');
      }
      setTeachers(data.teachers || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Lỗi tải danh sách tài khoản giáo viên.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && teacherSession?.role === 'super_admin') {
      void loadTeachers();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, teacherSession?.role, loadTeachers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ Họ tên, Tên đăng nhập và Mật khẩu.');
      return;
    }

    setCreating(true);
    setError(null);
    setNotice(null);
    setCreatedCreds(null);

    try {
      const res = await fetch('/api/admin/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim().toLowerCase(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        teacher?: TeacherRecord;
        error?: string;
      };
      if (!res.ok || !data.teacher) {
        throw new Error(data.error || 'Không thể tạo tài khoản đồng nghiệp.');
      }

      setCreatedCreds({
        fullName: data.teacher.full_name,
        username: data.teacher.username,
        password,
      });
      setKnownPasswords((prev) => ({ ...prev, [data.teacher!.id]: password }));
      setNotice(`Đã tạo tài khoản giáo viên "${data.teacher.full_name}" thành công.`);
      setFullName('');
      setUsername('');
      setPassword('');
      await loadTeachers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo tài khoản.');
    } finally {
      setCreating(false);
    }
  };

  const buildZaloInviteMessage = (info: {
    fullName: string;
    username: string;
    password?: string;
  }): string => {
    const loginUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/login`
        : 'https://hethongthitructuyen.vercel.app/login';
    const passwordLine = info.password
      ? `- Mật khẩu: ${info.password}`
      : `- Mật khẩu: (dùng mật khẩu đã cấp; báo lại nếu cần cấp mới)`;
    return [
      `Kính gửi thầy/cô ${info.fullName}, thông tin tài khoản Hệ thống Kiểm tra & Chấm tự luận AI:`,
      `- Link đăng nhập: ${loginUrl}`,
      `- Tên đăng nhập: ${info.username}`,
      passwordLine,
      ``,
      `Hướng dẫn lấy Google Gemini API Key miễn phí (1 phút):`,
      `- Link Google AI Studio: https://aistudio.google.com/app/apikey`,
      `1. Đăng nhập Gmail cá nhân -> bấm nút xanh "Create API key".`,
      `2. Chọn dự án mặc định -> bấm Copy đoạn mã bắt đầu bằng AIzaSy...`,
      `3. Đăng nhập web, bấm "Cài đặt API Key" -> dán mã và bấm "Kiểm tra & Lưu Key" là dùng được ngay!`,
    ].join('\n');
  };

  const handleCopyCreds = async () => {
    if (!createdCreds) return;
    const text = buildZaloInviteMessage(createdCreds);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyRowZaloInvite = async (teacher: TeacherRecord) => {
    const text = buildZaloInviteMessage({
      fullName: teacher.full_name,
      username: teacher.username,
      password: knownPasswords[teacher.id],
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRowId(teacher.id);
      setTimeout(() => setCopiedRowId((curr) => (curr === teacher.id ? null : curr)), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleToggleFallback = async (teacher: TeacherRecord) => {
    setBusyId(teacher.id);
    setError(null);
    setNotice(null);
    const nextFallback = !Boolean(teacher.allow_system_key_fallback);
    try {
      const res = await fetch('/api/admin/teachers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: teacher.id,
          allow_system_key_fallback: nextFallback,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể cập nhật quyền dùng Key dự phòng.');
      }
      setNotice(
        nextFallback
          ? `Đã cho phép "${teacher.full_name}" dùng tạm API Key dự phòng của hệ thống khi chưa nhập Key riêng.`
          : `Đã tắt chế độ dùng Key dự phòng hệ thống cho "${teacher.full_name}" (bắt buộc dùng API Key cá nhân).`
      );
      await loadTeachers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật cấu hình API Key.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (teacher: TeacherRecord) => {
    setBusyId(teacher.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/teachers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: teacher.id, is_active: !teacher.is_active }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể đổi trạng thái tài khoản.');
      }
      setNotice(
        !teacher.is_active
          ? `Đã mở khóa tài khoản "${teacher.full_name}".`
          : `Đã khóa tài khoản "${teacher.full_name}" (đồng nghiệp sẽ bị đăng xuất ngay lập tức).`
      );
      await loadTeachers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (teacher: TeacherRecord) => {
    if (resetPasswordInput.trim().length < 4) {
      setError('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }
    setBusyId(teacher.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/teachers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: teacher.id, password: resetPasswordInput.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể đổi mật khẩu.');
      }
      const newPwd = resetPasswordInput.trim();
      setKnownPasswords((prev) => ({ ...prev, [teacher.id]: newPwd }));
      setNotice(`Đã cập nhật mật khẩu mới cho "${teacher.full_name}".`);
      setResetId(null);
      setResetPasswordInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đổi mật khẩu.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTeacher = async (teacher: TeacherRecord) => {
    const ok = window.confirm(
      `Xóa vĩnh viễn tài khoản đăng nhập của đồng nghiệp "${teacher.full_name}" (@${teacher.username})?`
    );
    if (!ok) return;

    setBusyId(teacher.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/teachers?id=${encodeURIComponent(teacher.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa tài khoản.');
      }
      setNotice(`Đã xóa tài khoản "${teacher.full_name}".`);
      await loadTeachers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xóa tài khoản.');
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
        <span>Đang xác thực quyền Quản trị gốc...</span>
      </div>
    );
  }

  if (teacherSession?.role !== 'super_admin') {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        Chỉ tài khoản <strong>Quản trị gốc (Super Admin)</strong> mới có quyền truy cập trang Quản lý Giáo viên.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <UserCog className="h-6 w-6 text-indigo-600" />
            <span>Quản lý Giáo viên (Đồng nghiệp)</span>
          </h1>
          <p className="text-sm text-slate-600">
            Tạo tài khoản riêng cho đồng nghiệp sử dụng chung hệ thống. Dữ liệu lớp học, kho đề, phòng thi và điểm số của từng giáo viên được tách biệt 100%.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTeachers}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Form tạo tài khoản đồng nghiệp */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">
            Cấp tài khoản mới cho Giáo viên đồng nghiệp
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Họ và tên Giáo viên
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="VD: Cô Nguyễn Thị Hoa"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên đăng nhập (viết liền, không dấu)
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="VD: cohoa_toan"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mật khẩu đăng nhập
            </label>
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 4 ký tự..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Mật khẩu được mã hóa PBKDF2 an toàn trong cơ sở dữ liệu. Đồng nghiệp đăng nhập vào sẽ có kho đề &amp; lớp riêng trống hoàn toàn.
          </p>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Tạo tài khoản đồng nghiệp</span>
          </button>
        </div>
      </form>

      {createdCreds && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
          <div className="space-y-0.5">
            <p className="font-bold flex items-center gap-1.5 text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Thông tin đăng nhập vừa cấp cho {createdCreds.fullName}:</span>
            </p>
            <p className="font-mono">
              Tên đăng nhập: <strong>{createdCreds.username}</strong> • Mật khẩu:{' '}
              <strong>{createdCreds.password}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCreds}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            {copiedCreds ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Đã sao chép gửi Zalo!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy tin nhắn gửi Zalo</span>
              </>
            )}
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-900">
          <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Bảng danh sách tài khoản giáo viên */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Danh sách tài khoản Giáo viên ({teachers.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Đang tải...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Họ và tên
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Tên đăng nhập
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Phân quyền
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Trạng thái
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Gemini API Key
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {teachers.map((t) => {
                  const isRoot = t.role === 'super_admin' || t.id === 'admin_thuan';
                  const isBusy = busyId === t.id;
                  const isResetting = resetId === t.id;

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {t.full_name}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-blue-700">
                        @{t.username}
                      </td>
                      <td className="px-4 py-3">
                        {isRoot ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                            <ShieldCheck className="h-3 w-3" />
                            Quản trị gốc (Super Admin)
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            Giáo viên
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {t.is_active ? (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Đang hoạt động
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                            Đã khóa
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {t.has_gemini_key ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Đã kết nối AI
                            </span>
                            {t.gemini_api_key_masked && (
                              <p className="font-mono text-[10px] text-slate-500">
                                {t.gemini_api_key_masked}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Chưa nhập Key
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isRoot ? (
                          <span className="text-xs text-slate-400 italic">
                            Tài khoản hệ thống gốc
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyRowZaloInvite(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              title="Sao chép link đăng nhập, tên tài khoản & hướng dẫn 3 bước lấy Gemini API Key gửi Zalo"
                            >
                              {copiedRowId === t.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Đã copy!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy tin nhắn gửi Zalo</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleFallback(t)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                t.allow_system_key_fallback
                                  ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                              }`}
                              title="Cho phép hoặc tắt quyền dùng tạm API Key dự phòng của hệ thống nếu giáo viên chưa nhập Key riêng"
                            >
                              <span>
                                {t.allow_system_key_fallback
                                  ? 'Key hệ thống: Đang bật'
                                  : 'Key hệ thống: Tắt'}
                              </span>
                            </button>

                            {isResetting ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={resetPasswordInput}
                                  onChange={(e) => setResetPasswordInput(e.target.value)}
                                  placeholder="Mật khẩu mới..."
                                  className="w-36 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-mono"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleResetPassword(t)}
                                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetId(null);
                                    setResetPasswordInput('');
                                  }}
                                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-600"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setResetId(t.id);
                                  setResetPasswordInput('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                                <span>Đổi mật khẩu</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(t)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                                t.is_active
                                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              {t.is_active ? (
                                <>
                                  <Lock className="h-3.5 w-3.5" />
                                  <span>Khóa</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-3.5 w-3.5" />
                                  <span>Mở khóa</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteTeacher(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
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
    </div>
  );
}
