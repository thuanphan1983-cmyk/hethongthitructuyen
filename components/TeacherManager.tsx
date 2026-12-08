'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Trash2,
  Unlock,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import {
  isAdminRole,
  type InviteCodeRecord,
  type TeacherAdminStats,
  type TeacherRecord,
} from '@/lib/types';

function generateRandomInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GV${suffix}`;
}

function buildInviteZaloMessage(code: string, origin: string): string {
  const registerLink = `${origin}/register?code=${encodeURIComponent(code)}`;
  return [
    `Kính mời thầy/cô tham gia sử dụng hệ thống "Tạo đề - Kiểm tra - Chấm tự luận" (miễn phí, không giới hạn ngày sử dụng, kho đề & lớp học riêng biệt):`,
    `- Link đăng ký tài khoản: ${registerLink}`,
    `- Mã mời kích hoạt: ${code}`,
    ``,
    `Hướng dẫn 4 bước lấy Google Gemini API Key cá nhân miễn phí (1 phút):`,
    `- Mở Google AI Studio: https://aistudio.google.com/app/apikey`,
    `1. Đăng nhập bằng tài khoản Gmail cá nhân.`,
    `2. Bấm nút xanh "Create API key" ở góc trên bên phải.`,
    `3. Chọn dự án mặc định -> bấm Copy đoạn mã API Key (bắt đầu bằng AIzaSy... hoặc AQ....)`,
    `4. Quay lại link đăng ký ở trên, điền thông tin & dán mã API Key là sử dụng được ngay!`,
  ].join('\n');
}

export function TeacherManager() {
  const { teacherSession, authLoading } = useSupabase();

  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [stats, setStats] = useState<TeacherAdminStats>({
    totalTeachers: 0,
    totalExams: 0,
    totalAssignments: 0,
    totalSubmissions: 0,
  });
  const [inviteCodes, setInviteCodes] = useState<InviteCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Invite code creation form
  const [inviteInput, setInviteInput] = useState('');
  const [unlimitedUses, setUnlimitedUses] = useState(true);
  const [maxUsesInput, setMaxUsesInput] = useState('20');
  const [inviteNoteInput, setInviteNoteInput] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  // Collapsible manual create teacher form
  const [showManualCreate, setShowManualCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [creatingTeacher, setCreatingTeacher] = useState(false);

  // Inline reset password & active toggle
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tRes, invRes] = await Promise.all([
        fetch('/api/admin/teachers', { cache: 'no-store' }),
        fetch('/api/admin/invite-codes', { cache: 'no-store' }),
      ]);
      const tData = (await tRes.json().catch(() => ({}))) as {
        teachers?: TeacherRecord[];
        stats?: TeacherAdminStats;
        error?: string;
      };
      if (!tRes.ok) {
        throw new Error(tData.error || 'Không tải được danh sách giáo viên.');
      }
      setTeachers(tData.teachers || []);
      if (tData.stats) {
        setStats(tData.stats);
      } else {
        setStats({
          totalTeachers: (tData.teachers || []).length,
          totalExams: 0,
          totalAssignments: 0,
          totalSubmissions: 0,
        });
      }

      const invData = (await invRes.json().catch(() => ({}))) as {
        inviteCodes?: InviteCodeRecord[];
        error?: string;
      };
      if (invRes.ok) {
        setInviteCodes(invData.inviteCodes || []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Lỗi tải dữ liệu quản trị giáo viên.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isAdminRole(teacherSession?.role)) {
      void loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, teacherSession?.role, loadAll]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    setError(null);
    setNotice(null);

    try {
      const parsedMax = unlimitedUses
        ? null
        : Math.max(1, parseInt(maxUsesInput, 10) || 1);
      const res = await fetch('/api/admin/invite-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: inviteInput.trim().toUpperCase(),
          max_uses: parsedMax,
          note: inviteNoteInput.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        inviteCode?: InviteCodeRecord;
        error?: string;
      };
      if (!res.ok || !data.inviteCode) {
        throw new Error(data.error || 'Không thể tạo mã mời.');
      }
      setNotice(`Đã tạo Mã mời "${data.inviteCode.code}" thành công.`);
      setInviteInput('');
      setInviteNoteInput('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo mã mời.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleToggleInviteActive = async (item: InviteCodeRecord) => {
    setBusyInviteId(item.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/invite-codes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, is_active: !item.is_active }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể cập nhật trạng thái mã mời.');
      }
      setNotice(
        !item.is_active
          ? `Đã bật lại Mã mời "${item.code}".`
          : `Đã tạm tắt Mã mời "${item.code}".`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật mã mời.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleDeleteInvite = async (item: InviteCodeRecord) => {
    if (!window.confirm(`Xóa mã mời "${item.code}"?`)) return;
    setBusyInviteId(item.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/invite-codes?id=${encodeURIComponent(item.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa mã mời.');
      }
      setNotice(`Đã xóa Mã mời "${item.code}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xóa mã mời.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleCopyInviteMessage = async (item: InviteCodeRecord) => {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://hethongthitructuyen.vercel.app';
    const text = buildInviteZaloMessage(item.code, origin);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInviteId(item.id);
      setTimeout(
        () => setCopiedInviteId((curr) => (curr === item.id ? null : curr)),
        2500
      );
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ Họ tên, Email/Tài khoản và Mật khẩu.');
      return;
    }

    setCreatingTeacher(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/admin/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || undefined,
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

      setNotice(`Đã tạo tài khoản giáo viên "${data.teacher.full_name}" thành công.`);
      setFullName('');
      setPhone('');
      setUsername('');
      setPassword('');
      setShowManualCreate(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo tài khoản.');
    } finally {
      setCreatingTeacher(false);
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
          : `Đã khóa tài khoản "${teacher.full_name}".`
      );
      await loadAll();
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
        throw new Error(data.error || 'Không thể đặt lại mật khẩu.');
      }
      setNotice(`Đã đặt lại mật khẩu mới cho "${teacher.full_name}".`);
      setResetId(null);
      setResetPasswordInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu.');
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
        <span>Đang xác thực quyền Quản trị...</span>
      </div>
    );
  }

  if (!isAdminRole(teacherSession?.role)) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        Chỉ tài khoản <strong>Quản trị (Admin / Super Admin)</strong> mới có quyền truy cập trang Quản lý Giáo viên.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <UserCog className="h-6 w-6 text-indigo-600" />
            <span>Quản lý Giáo viên &amp; Mã mời</span>
          </h1>
          <p className="text-sm text-slate-600">
            Cấp mã mời cho đồng nghiệp tự đăng ký miễn phí không giới hạn thời gian; dữ liệu của mỗi giáo viên tách biệt hoàn toàn.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Thống kê tổng quan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Tổng số giáo viên</p>
            <p className="text-2xl font-bold text-slate-900">
              {loading ? '—' : stats.totalTeachers}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Tổng số đề đã tạo</p>
            <p className="text-2xl font-bold text-slate-900">
              {loading ? '—' : stats.totalExams}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Tổng lượt học sinh đã thi</p>
            <p className="text-2xl font-bold text-slate-900">
              {loading ? '—' : stats.totalSubmissions}
            </p>
          </div>
        </div>
      </div>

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

      {/* Khu vực Tạo & Quản lý Mã mời */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tạo Mã mời cho Đồng nghiệp
              </h2>
              <p className="text-xs text-slate-500">
                Không giới hạn ngày hết hạn — bật/tắt linh hoạt và sao chép nhanh tin nhắn mời gửi Zalo.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleCreateInvite} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mã mời (hoặc để trống tự sinh)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="VD: GIAOVIEN2026"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold uppercase focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setInviteInput(generateRandomInviteCode())}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                title="Sinh mã ngẫu nhiên"
              >
                <Dices className="h-4 w-4 text-emerald-600" />
                <span>Ngẫu nhiên</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Giới hạn số lượt dùng
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUnlimitedUses((prev) => !prev)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold shrink-0 transition-colors ${
                  unlimitedUses
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {unlimitedUses ? '✓ Không giới hạn' : 'Giới hạn lượt'}
              </button>
              {!unlimitedUses && (
                <input
                  type="number"
                  min={1}
                  value={maxUsesInput}
                  onChange={(e) => setMaxUsesInput(e.target.value)}
                  placeholder="Số lượt..."
                  className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú (tùy chọn)
            </label>
            <input
              type="text"
              value={inviteNoteInput}
              onChange={(e) => setInviteNoteInput(e.target.value)}
              placeholder="VD: Tổ Toán"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={creatingInvite}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              {creatingInvite ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Tạo Mã mời</span>
            </button>
          </div>
        </form>

        {/* Danh sách mã mời hiện có */}
        {inviteCodes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs text-slate-500">
            Chưa có mã mời nào. Hãy tạo mã mời (VD: <code className="font-mono font-bold">GIAOVIEN2026</code>) để gửi đồng nghiệp tự đăng ký tài khoản.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Mã mời
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Số lượt sử dụng
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-600">
                    Trạng thái
                  </th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600">
                    Thao tác nhanh
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {inviteCodes.map((inv) => {
                  const isBusy = busyInviteId === inv.id;
                  const isCopied = copiedInviteId === inv.id;
                  const isExhausted = inv.max_uses !== null && inv.used_count >= inv.max_uses;

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <span className="inline-block rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-mono text-xs font-bold text-indigo-800">
                          {inv.code}
                        </span>
                        {inv.note && (
                          <span className="ml-2 text-xs text-slate-500">{inv.note}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        <span className="font-bold text-slate-900">{inv.used_count}</span>
                        {' / '}
                        <span>{inv.max_uses === null ? 'Không giới hạn' : `${inv.max_uses} lượt`}</span>
                        {isExhausted && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            Đã hết lượt
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleInviteActive(inv)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            inv.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {inv.is_active ? 'Đang bật' : 'Tạm tắt'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyInviteMessage(inv)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Đã sao chép tin nhắn Zalo!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Sao chép tin nhắn mời &amp; hướng dẫn</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleInviteActive(inv)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {inv.is_active ? 'Tắt mã' : 'Bật mã'}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteInvite(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                            title="Xóa mã mời"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

      {/* Bảng quản lý danh sách giáo viên gọn gàng */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Danh sách tài khoản Giáo viên ({teachers.length})
          </h3>
          <button
            type="button"
            onClick={() => setShowManualCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Thêm tài khoản thủ công</span>
            {showManualCreate ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {showManualCreate && (
          <form
            onSubmit={handleManualCreate}
            className="border-b border-slate-200 bg-blue-50/40 p-5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Họ và tên giáo viên *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Số điện thoại / Zalo"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Email hoặc tên đăng nhập *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-mono focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mật khẩu (tối thiểu 4 ký tự) *"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-mono focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingTeacher}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creatingTeacher ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Tạo tài khoản</span>
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Đang tải...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Họ tên
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Số điện thoại / Zalo
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Email / Tài khoản
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Trạng thái API Key
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Số đề &amp; Phòng thi đã tạo
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                    Mã mời đã dùng
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {teachers.map((t) => {
                  const isRoot = isAdminRole(t.role) || t.id === 'admin_thuan';
                  const isBusy = busyId === t.id;
                  const isResetting = resetId === t.id;

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{t.full_name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {isRoot ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.2 text-[10px] font-bold text-indigo-700">
                              <ShieldCheck className="h-3 w-3" />
                              Super Admin
                            </span>
                          ) : t.is_active ? (
                            <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.2 text-[10px] font-semibold text-emerald-700">
                              Đang hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-red-50 px-2 py-0.2 text-[10px] font-semibold text-red-700">
                              Đã khóa
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-700 font-medium">
                        {t.phone || '—'}
                      </td>

                      <td className="px-4 py-3 font-mono text-xs text-blue-700">
                        {t.username}
                      </td>

                      <td className="px-4 py-3">
                        {t.has_gemini_key ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Đã nhập {(t.gemini_keys_count ?? 1) > 1 ? `(${t.gemini_keys_count} key)` : ''}
                            </span>
                            {t.gemini_api_key_masked && (
                              <p className="font-mono text-[10px] text-slate-500">
                                {t.gemini_api_key_masked}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Chưa nhập
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-700">
                        <span className="font-bold text-slate-900">{t.exams_count ?? 0}</span> đề ·{' '}
                        <span className="font-bold text-slate-900">{t.assignments_count ?? 0}</span>{' '}
                        phòng thi
                      </td>

                      <td className="px-4 py-3 text-xs">
                        {t.invite_code_used ? (
                          <span className="rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                            {t.invite_code_used}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {isRoot ? 'Hệ thống' : 'Cấp trực tiếp'}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {isRoot ? (
                          <span className="text-xs text-slate-400 italic">Quản trị gốc</span>
                        ) : (
                          <div className="flex flex-wrap items-center justify-end gap-2">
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
                                  <span>Khóa tài khoản</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-3.5 w-3.5" />
                                  <span>Mở khóa</span>
                                </>
                              )}
                            </button>

                            {isResetting ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={resetPasswordInput}
                                  onChange={(e) => setResetPasswordInput(e.target.value)}
                                  placeholder="Mật khẩu mới..."
                                  className="w-32 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-mono"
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
                                <span>Đặt lại mật khẩu</span>
                              </button>
                            )}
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
