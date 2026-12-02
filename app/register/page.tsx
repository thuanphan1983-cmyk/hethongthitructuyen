'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  Phone,
  ShieldCheck,
  Ticket,
  User,
} from 'lucide-react';
import { GeminiKeyGuide } from '@/components/GeminiKeyGuide';
import { saveGeminiKey } from '@/lib/geminiClientKey';
import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from '@/lib/geminiKeyFormat';

function RegisterForm() {
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get('code') || '').trim().toUpperCase();

  const [inviteCode, setInviteCode] = useState(initialCode);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!inviteCode.trim()) {
      setError('Vui lòng nhập Mã mời từ Admin.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Vui lòng nhập Họ và tên giáo viên.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setError('Vui lòng nhập Số điện thoại / Zalo hợp lệ.');
      return;
    }
    if (!username.trim()) {
      setError('Vui lòng nhập Email hoặc Tên đăng nhập.');
      return;
    }
    if (password.length < 4) {
      setError('Mật khẩu phải có ít nhất 4 ký tự.');
      return;
    }
    if (!geminiApiKey.trim()) {
      setError('Vui lòng dán Google Gemini API Key cá nhân (bắt đầu bằng AIzaSy... hoặc AQ....).');
      return;
    }
    if (!isValidGeminiKeyFormat(geminiApiKey)) {
      setError(GEMINI_KEY_FORMAT_ERROR);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteCode: inviteCode.trim().toUpperCase(),
          fullName: fullName.trim(),
          phone: phone.trim(),
          username: username.trim().toLowerCase(),
          password,
          geminiApiKey: geminiApiKey.trim(),
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        session?: { teacherId?: string };
      };

      if (!res.ok || !payload.success) {
        setError(payload.error || 'Không thể hoàn tất đăng ký tài khoản.');
        setSubmitting(false);
        return;
      }

      if (payload.session?.teacherId) {
        saveGeminiKey(geminiApiKey.trim(), payload.session.teacherId);
      }

      setSuccessMsg('Đăng ký & xác thực Gemini API Key thành công! Đang chuyển vào hệ thống...');
      window.location.assign('/');
    } catch {
      setError('Không thể kết nối máy chủ để đăng ký tài khoản.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-blue-50/40 to-slate-100 py-8 px-4">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Top brand bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/login" className="inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                Tạo đề - Kiểm tra - Chấm tự luận
              </p>
              <p className="text-xs text-slate-500">
                Đăng ký tài khoản Giáo viên bằng Mã mời
              </p>
            </div>
          </Link>

          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Đăng nhập</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Registration Form */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-lg space-y-5">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Sử dụng miễn phí · Không giới hạn thời gian · Dữ liệu tách biệt</span>
              </span>
              <h1 className="text-xl font-extrabold text-slate-900 pt-1">
                Tạo tài khoản Giáo viên mới
              </h1>
              <p className="text-xs text-slate-600">
                Điền đầy đủ thông tin và dán Google Gemini API Key cá nhân (miễn phí) để kích hoạt ngay.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="reg-invite"
                    className="block text-xs font-bold text-slate-800 mb-1"
                  >
                    Mã mời từ Admin <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Ticket className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-invite"
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="VD: GIAOVIEN2026"
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm font-mono font-bold uppercase text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-xs font-bold text-slate-800 mb-1"
                  >
                    Họ và tên giáo viên <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="VD: Cô Nguyễn Thị Hoa"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-xs font-bold text-slate-800 mb-1"
                  >
                    Số điện thoại / Zalo <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="VD: 0912345678"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-xs font-bold text-slate-800 mb-1"
                  >
                    Email / Tên đăng nhập <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      placeholder="VD: hoa.toan@gmail.com"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-bold text-slate-800 mb-1"
                >
                  Mật khẩu <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Tối thiểu 4 ký tự..."
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-10 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-apikey"
                  className="block text-xs font-bold text-slate-800 mb-1"
                >
                  Google Gemini API Key cá nhân <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="reg-apikey"
                    type={showApiKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    autoComplete="off"
                    placeholder="Dán mã AIzaSy... hoặc AQ.... lấy từ Google AI Studio"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-10 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showApiKey ? 'Ẩn API Key' : 'Hiện API Key'}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Hệ thống sẽ xác thực trực tiếp Key cá nhân trước khi kích hoạt (mỗi giáo viên dùng hạn mức AI riêng, miễn phí từ Google).
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang xác thực API Key &amp; Tạo tài khoản...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Xác thực API Key &amp; Đăng ký tài khoản</span>
                  </>
                )}
              </button>
            </form>

            <p className="text-center text-xs text-slate-600">
              Đã có tài khoản?{' '}
              <Link href="/login" className="font-bold text-blue-600 hover:underline">
                Đăng nhập tại đây
              </Link>
            </p>
          </div>

          {/* Guide Column */}
          <div className="lg:col-span-5">
            <GeminiKeyGuide />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Đang tải trang đăng ký...
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
