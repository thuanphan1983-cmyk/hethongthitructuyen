'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GeminiKeyGuide } from './GeminiKeyGuide';
import {
  clearSavedGeminiKey,
  getSavedGeminiKeys,
  saveGeminiKeys,
} from '@/lib/geminiClientKey';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from '@/lib/geminiKeyFormat';
import { isAdminRole, type TeacherGeminiKeySummary, type TeacherSession } from '@/lib/types';

const MAX_KEYS = 5;

interface KeyProbeResult {
  index: number;
  id: string;
  maskedKey: string;
  ok: boolean;
  modelTested: string;
  httpStatus: number;
  googleStatus: string;
  rawMessage: string;
  summary: string;
  latencyMs: number;
}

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
  const [savedKeys, setSavedKeys] = useState<TeacherGeminiKeySummary[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [probingKeys, setProbingKeys] = useState(false);
  const [probeResults, setProbeResults] = useState<Record<string, KeyProbeResult>>({});
  const [keyInputs, setKeyInputs] = useState<string[]>(['']);
  const [visibleRows, setVisibleRows] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchSavedKeysStatus = useCallback(async () => {
    if (!isOpen || !teacherSession) return;
    setLoadingKeys(true);
    try {
      const res = await fetch('/api/teacher/gemini-key', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        keys?: TeacherGeminiKeySummary[];
      };
      if (res.ok && Array.isArray(data.keys)) {
        setSavedKeys(data.keys);
      }
    } catch {
      // Giữ trạng thái từ session nếu mất mạng tạm thời
    } finally {
      setLoadingKeys(false);
    }
  }, [isOpen, teacherSession]);

  useEffect(() => {
    if (!isOpen) return;
    setKeyInputs(['']);
    setVisibleRows({});
    setProbeResults({});
    setError(null);
    setSuccessMsg(null);
    void fetchSavedKeysStatus();
  }, [isOpen, fetchSavedKeysStatus]);

  if (!isOpen || !teacherSession) {
    return null;
  }

  const hasSavedKey = savedKeys.length > 0 || Boolean(teacherSession.hasGeminiKey);
  const canUseSystemFallback =
    isAdminRole(teacherSession.role) ||
    Boolean(teacherSession.allowSystemKeyFallback && teacherSession.serverGeminiConfigured);

  const remainingSlots = Math.max(0, MAX_KEYS - savedKeys.length);

  const handleAddInputRow = () => {
    setError(null);
    setSuccessMsg(null);
    if (keyInputs.length >= Math.max(1, remainingSlots)) {
      setError(`Bạn chỉ có thể thêm tối đa ${MAX_KEYS} Google Gemini API Key cho mỗi tài khoản.`);
      return;
    }
    setKeyInputs((prev) => [...prev, '']);
  };

  const handleRemoveInputRow = (idx: number) => {
    setKeyInputs((prev) => (prev.length <= 1 ? [''] : prev.filter((_, i) => i !== idx)));
  };

  const handleChangeInputRow = (idx: number, val: string) => {
    setKeyInputs((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleSaveAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedList = Array.from(
      new Set(keyInputs.map((k) => k.trim()).filter(Boolean))
    );

    if (cleanedList.length === 0) {
      setError(
        'Vui lòng dán ít nhất 1 mã Google Gemini API Key (bắt đầu bằng AIzaSy... hoặc AQ....).'
      );
      return;
    }

    if (savedKeys.length + cleanedList.length > MAX_KEYS) {
      setError(
        `Hiện bạn đã có ${savedKeys.length}/${MAX_KEYS} key. Chỉ có thể thêm tối đa ${remainingSlots} key nữa.`
      );
      return;
    }

    for (let i = 0; i < cleanedList.length; i += 1) {
      if (!isValidGeminiKeyFormat(cleanedList[i])) {
        const prefix = cleanedList.length > 1 ? `Key #${i + 1}: ` : '';
        setError(`${prefix}${GEMINI_KEY_FORMAT_ERROR}`);
        return;
      }
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/teacher/gemini-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKeys: cleanedList, mode: 'append' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        keysCount?: number;
        keys?: TeacherGeminiKeySummary[];
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'API Key chưa hợp lệ hoặc không kết nối được Gemini.');
      }

      const prevLocal = getSavedGeminiKeys(teacherSession.teacherId);
      saveGeminiKeys([...prevLocal, ...cleanedList], teacherSession.teacherId);
      if (Array.isArray(data.keys)) {
        setSavedKeys(data.keys);
      }
      await onUpdated();
      setKeyInputs(['']);
      setVisibleRows({});
      setSuccessMsg(
        `Đã kiểm tra thành công ${cleanedList.length} key mới với gemini-2.5-flash và lưu vào hồ sơ (Tổng: ${
          data.keysCount ?? cleanedList.length
        }/${MAX_KEYS} key luân phiên).`
      );
    } catch (err) {
      setError(
        sanitizeFriendlyErrorMessage(err, 'Lỗi kiểm tra & lưu Google Gemini API Key.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestAllSavedKeys = async () => {
    if (savedKeys.length === 0) return;
    setProbingKeys(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const localFallbackKeys = getSavedGeminiKeys(teacherSession.teacherId);
      const res = await fetch('/api/teacher/gemini-key', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fallbackKeys: localFallbackKeys }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        totalCount?: number;
        okCount?: number;
        results?: KeyProbeResult[];
        keys?: TeacherGeminiKeySummary[];
        error?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Không thể kiểm tra API Key (HTTP ${res.status}).`);
      }

      const nextMap: Record<string, KeyProbeResult> = {};
      (data.results || []).forEach((item) => {
        nextMap[item.id] = item;
      });
      setProbeResults(nextMap);
      if (Array.isArray(data.keys)) {
        setSavedKeys(data.keys);
      }
      await onUpdated();

      const total = data.totalCount ?? savedKeys.length;
      const okCount = data.okCount ?? 0;
      if (okCount === total) {
        setSuccessMsg(
          `Kiểm tra thực tế ${total} Key (maxOutputTokens: 16): Toàn bộ ${okCount}/${total} Key hoạt động OK.`
        );
      } else if (okCount > 0) {
        setSuccessMsg(
          `Kiểm tra ${total} Key: ${okCount}/${total} Key hoạt động OK — xem chi tiết mã lỗi từng Key ngay bên dưới.`
        );
      } else {
        setError(
          `Cả ${total} Key đều trả về lỗi khi test trực tiếp với Google (xem nguyên văn HTTP status & thông báo gốc ngay dưới mỗi Key).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi kiểm tra từng API Key.');
    } finally {
      setProbingKeys(false);
    }
  };

  const handleDeleteSingleKey = async (entry: TeacherGeminiKeySummary) => {
    setRemovingId(entry.id);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(
        `/api/teacher/gemini-key?keyId=${encodeURIComponent(entry.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        keys?: TeacherGeminiKeySummary[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa API Key.');
      }
      if (Array.isArray(data.keys)) {
        setSavedKeys(data.keys);
        if (data.keys.length === 0) {
          clearSavedGeminiKey(teacherSession.teacherId);
        }
      }
      await onUpdated();
      setSuccessMsg(`Đã xóa key ${entry.maskedKey} khỏi danh sách dự phòng.`);
    } catch (err) {
      setError(sanitizeFriendlyErrorMessage(err, 'Lỗi xóa API Key.'));
    } finally {
      setRemovingId(null);
    }
  };

  const handleClearAllKeys = async () => {
    setRemovingId('ALL');
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/teacher/gemini-key', { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa danh sách API Key.');
      }
      clearSavedGeminiKey(teacherSession.teacherId);
      setSavedKeys([]);
      await onUpdated();
      setSuccessMsg('Đã xóa toàn bộ API Key khỏi hồ sơ giáo viên.');
    } catch (err) {
      setError(sanitizeFriendlyErrorMessage(err, 'Lỗi xóa API Key.'));
    } finally {
      setRemovingId(null);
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
              <span>Quản lý &amp; Luân phiên Google Gemini API Key (2–5 Key)</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Kết nối AI riêng cho {teacherSession.fullName}
            </h2>
            <p className="text-xs text-slate-600">
              Tài khoản: <strong className="font-mono text-slate-800">@{teacherSession.username}</strong> • Thêm nhiều Key để hệ thống tự động xoay vòng chia tải &amp; chuyển key tức thì khi hết hạn mức.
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
                <p className="font-bold">Thông báo trạng thái API Key</p>
                <p className="mt-0.5 whitespace-pre-line break-words">{reason}</p>
              </div>
            </div>
          )}

          {/* Danh sách Key đã lưu kèm trạng thái thời gian thực */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Danh sách API Key của bạn ({savedKeys.length}/{MAX_KEYS})
                </span>
                {loadingKeys && <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />}
              </div>
              <div className="flex items-center gap-2">
                {savedKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleTestAllSavedKeys()}
                    disabled={probingKeys || loadingKeys || saving || Boolean(removingId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                    title="Gửi 1 lời gọi nhẹ (maxOutputTokens: 16) kiểm tra trực tiếp từng API Key với Google Gemini"
                  >
                    {probingKeys ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" />
                    )}
                    <span>
                      {probingKeys
                        ? `Đang test ${savedKeys.length} Key...`
                        : `Kiểm tra ${savedKeys.length} Key`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void fetchSavedKeysStatus()}
                  disabled={loadingKeys || probingKeys}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingKeys ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
                {savedKeys.length > 1 && (
                  <button
                    type="button"
                    disabled={Boolean(removingId) || saving || probingKeys}
                    onClick={handleClearAllKeys}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Xóa tất cả</span>
                  </button>
                )}
              </div>
            </div>

            {savedKeys.length > 0 ? (
              <div className="space-y-2">
                {savedKeys.map((entry, idx) => {
                  const isActive = entry.status === 'active';
                  const isDayCooldown = entry.status === 'cooldown_day' || entry.status === 'auth';
                  const probe = probeResults[entry.id];
                  const detailNote = probe ? '' : entry.lastErrorDetail || '';
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 font-bold text-[11px] text-slate-700">
                            {idx + 1}
                          </span>
                          <span className="rounded bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-900 border border-slate-200">
                            {entry.maskedKey}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                              probe
                                ? probe.ok
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                                : isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isDayCooldown
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {probe ? (
                              probe.ok ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <AlertCircle className="h-3 w-3" />
                              )
                            ) : isActive ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            <span>
                              {probe
                                ? probe.ok
                                  ? `OK · ${probe.modelTested} (${probe.httpStatus} · ${probe.latencyMs}ms)`
                                  : `Lỗi HTTP ${probe.httpStatus}${probe.googleStatus ? ` (${probe.googleStatus})` : ''}`
                                : entry.statusLabel}
                            </span>
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={Boolean(removingId) || saving || probingKeys}
                          onClick={() => handleDeleteSingleKey(entry)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          {removingId === entry.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span>Xóa</span>
                        </button>
                      </div>

                      {probe && !probe.ok && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 font-mono text-[11px] text-rose-900 break-words leading-relaxed">
                          {probe.rawMessage}
                        </div>
                      )}
                      {probe && probe.ok && probe.googleStatus === 'OK_BACKUP' && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 font-mono text-[11px] text-amber-900 break-words leading-relaxed">
                          {probe.summary}
                        </div>
                      )}
                      {!probe && detailNote && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 break-words leading-relaxed">
                          Lỗi gần nhất: {detailNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-orange-200 bg-orange-50/90 px-3.5 py-3 text-xs text-orange-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 text-orange-600 shrink-0" />
                  <span>Chưa lưu Gemini API Key cá nhân nào trong hồ sơ</span>
                </p>
                {canUseSystemFallback ? (
                  <p className="text-[11px] text-orange-800">
                    {isAdminRole(teacherSession.role)
                      ? 'Hệ thống đang có sẵn GEMINI_API_KEY mặc định của máy chủ, nhưng bạn nên thêm 2–5 Key riêng tại đây để tự động luân phiên.'
                      : 'Quản trị viên đã cho phép dùng tạm Key dự phòng hệ thống. Bạn nên thêm 2–5 Key miễn phí riêng bên dưới để tránh chạm trần hạn mức.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-orange-800">
                    Hãy tạo miễn phí 2–5 key từ các Project khác nhau trên Google AI Studio (theo hướng dẫn 4 bước bên dưới) để hệ thống tự động xoay vòng không lo lỗi 429.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Form thêm nhiều Key & Lưu kiểm tra */}
          {remainingSlots > 0 ? (
            <form onSubmit={handleSaveAndVerify} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
                  Thêm Gemini API Key mới (còn tối đa {remainingSlots} chỗ)
                </label>
                {keyInputs.length < remainingSlots && (
                  <button
                    type="button"
                    onClick={handleAddInputRow}
                    disabled={saving || Boolean(removingId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ Thêm API Key dự phòng</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {keyInputs.map((val, idx) => {
                  const isVisible = Boolean(visibleRows[idx]);
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-slate-500 w-10 shrink-0">
                        Key #{savedKeys.length + idx + 1}
                      </span>
                      <div className="relative flex-1">
                        <input
                          type={isVisible ? 'text' : 'password'}
                          value={val}
                          onChange={(e) => handleChangeInputRow(idx, e.target.value)}
                          placeholder="Dán mã AIzaSy... hoặc AQ.... tại đây"
                          autoComplete="off"
                          className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleRows((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title={isVisible ? 'Ẩn mã API Key' : 'Hiện mã API Key'}
                        >
                          {isVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {keyInputs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveInputRow(idx)}
                          className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                          title="Bỏ ô nhập này"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving || Boolean(removingId)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang kiểm tra với Gemini...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Lưu &amp; Kiểm tra</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
              Bạn đã lưu đủ tối đa <strong>{MAX_KEYS}/{MAX_KEYS}</strong> API Key dự phòng. Hệ thống tự động xoay vòng chia đều tải giữa các key đang hoạt động. Nếu cần thay key mới, hãy bấm <strong>Xóa</strong> bớt 1 key cũ ở trên.
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span className="whitespace-pre-line break-words">{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Hướng dẫn lấy thêm key từ các Project khác nhau */}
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
