'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GeminiKeyGuide } from './GeminiKeyGuide';
import { clearSavedGeminiKey, saveGeminiKey } from '@/lib/geminiClientKey';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from '@/lib/geminiKeyFormat';
import type { TeacherSession } from '@/lib/types';

interface GeminiKeyModalProps {
  isOpen: boolean;
  reason?: string | null;
  teacherSession: TeacherSession | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}

export function GeminiKeyModal({
  isOpen,
  reason,
  teacherSession,
  onClose,
  onUpdated,
}: GeminiKeyModalProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setApiKeyInput('');
    setShowKey(false);
    setError(null);
    setSuccessMsg(null);
  }, [isOpen]);

  if (!isOpen || !teacherSession) {
    return null;
  }

  const hasSavedKey = Boolean(teacherSession.hasGeminiKey);
  const canUseSystemFallback =
    teacherSession.role === 'super_admin' ||
    Boolean(teacherSession.allowSystemKeyFallback && teacherSession.serverGeminiConfigured);

  const handleSaveAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = apiKeyInput.trim();
    if (!cleaned) {
      setError(
        'Vui lòng dán mã Google Gemini API Key (bắt đầu bằng AIzaSy... hoặc AQ....) vào ô nhập.'
      );
      return;
    }
    if (!isValidGeminiKeyFormat(cleaned)) {
      setError(GEMINI_KEY_FORMAT_ERROR);
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/teacher/gemini-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        maskedKey?: string | null;
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'API Key chưa hợp lệ hoặc không kết nối được Gemini.');
      }

      saveGeminiKey(cleaned, teacherSession.teacherId);
      await onUpdated();
      setApiKeyInput('');
      setSuccessMsg(
        `Đã kiểm tra thành công với gemini-2.5-flash-lite và lưu riêng vào hồ sơ (${data.maskedKey || '••••••'}).`
      );
    } catch (err) {
      setError(
        sanitizeFriendlyErrorMessage(err, 'Lỗi kiểm tra & lưu Google Gemini API Key.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setRemoving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/teacher/gemini-key', { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Không thể xóa API Key.');
      }
      clearSavedGeminiKey(teacherSession.teacherId);
      await onUpdated();
      setSuccessMsg('Đã xóa API Key khỏi hồ sơ giáo viên.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xóa API Key.');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-xs">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              <KeyRound className="h-3.5 w-3.5" />
              <span>Cấu hình Google Gemini API Key cá nhân</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Kết nối AI riêng cho {teacherSession.fullName}
            </h2>
            <p className="text-xs text-slate-600">
              Tài khoản: <strong className="font-mono text-slate-800">@{teacherSession.username}</strong> • Mã API Key được lưu bảo mật riêng trong cơ sở dữ liệu hồ sơ giáo viên.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {reason && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 leading-relaxed">
              <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Cần kích hoạt AI trước khi sử dụng</p>
                <p className="mt-0.5">{reason}</p>
              </div>
            </div>
          )}

          {/* Trạng thái hiện tại */}
          {hasSavedKey ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold">Đã kết nối AI riêng</span>
                  {teacherSession.geminiKeyMasked && (
                    <span className="ml-2 rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 border border-emerald-200">
                      {teacherSession.geminiKeyMasked}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={removing || saving}
                onClick={handleClearKey}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                {removing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                <span>Xóa Key</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-orange-200 bg-orange-50/90 px-4 py-3 text-xs text-orange-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-orange-600 shrink-0" />
                <span>Chưa lưu Gemini API Key cá nhân trong hồ sơ</span>
              </p>
              {canUseSystemFallback ? (
                <p className="text-[11px] text-orange-800">
                  {teacherSession.role === 'super_admin'
                    ? 'Hệ thống đang có sẵn GEMINI_API_KEY mặc định của máy chủ, nhưng bạn vẫn có thể dán Key riêng tại đây nếu muốn ưu tiên dùng riêng.'
                    : 'Quản trị viên đã cho phép tài khoản của bạn dùng tạm Key dự phòng hệ thống. Bạn vẫn nên dán Key riêng miễn phí bên dưới để dùng ổn định không chung hạn mức.'}
                </p>
              ) : (
                <p className="text-[11px] text-orange-800">
                  Hãy làm theo 4 bước đơn giản bên dưới để lấy mã miễn phí trong 1 phút và lưu vào tài khoản.
                </p>
              )}
            </div>
          )}

          {/* Form nhập & kiểm tra API Key */}
          <form onSubmit={handleSaveAndVerify} className="space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
              Nhập / Cập nhật Gemini API Key
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Dán mã AIzaSy... hoặc AQ.... tại đây"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  title={showKey ? 'Ẩn mã API Key' : 'Hiện mã API Key'}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={saving || removing}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition-colors shrink-0"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang kiểm tra Key...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Kiểm tra &amp; Lưu Key</span>
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}
          </form>

          {/* Khung hướng dẫn 4 bước siêu dễ hiểu */}
          <GeminiKeyGuide
            footerAction={
              canUseSystemFallback && !hasSavedKey ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Dùng tạm Key dự phòng hệ thống
                </button>
              ) : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}
