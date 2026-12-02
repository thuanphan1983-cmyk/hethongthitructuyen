'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, PauseCircle, Play } from 'lucide-react';

export interface GenerationCheckpointPanelProps {
  completedCount: number;
  totalCount: number;
  completedLabels?: string[];
  errorDetail?: string | null;
  waitSeconds?: number;
  actionVerb?: 'tạo' | 'giải';
  disabled?: boolean;
  onResume: () => Promise<void> | void;
  onStopAndUseCompleted: () => Promise<void> | void;
}

export function GenerationCheckpointPanel({
  completedCount,
  totalCount,
  completedLabels = [],
  errorDetail,
  waitSeconds = 45,
  actionVerb = 'tạo',
  disabled = false,
  onResume,
  onStopAndUseCompleted,
}: GenerationCheckpointPanelProps) {
  const [countdown, setCountdown] = useState<number | null>(null);
  const [triggeringResume, setTriggeringResume] = useState(false);
  const onResumeRef = useRef(onResume);
  onResumeRef.current = onResume;

  const remainingCount = Math.max(1, totalCount - completedCount);

  // Đặt lại bộ đếm khi có checkpoint mới (lỗi mới ở bước tiếp theo)
  useEffect(() => {
    setCountdown(null);
    setTriggeringResume(false);
  }, [completedCount, totalCount, errorDetail]);

  useEffect(() => {
    if (countdown === null) return;

    if (countdown <= 0) {
      setCountdown(null);
      setTriggeringResume(true);
      void Promise.resolve(onResumeRef.current()).finally(() => {
        setTriggeringResume(false);
      });
      return;
    }

    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [countdown]);

  const handleStartCountdown = () => {
    if (disabled || triggeringResume || countdown !== null) return;
    setCountdown(waitSeconds);
  };

  const handleStopAndKeep = () => {
    if (disabled || triggeringResume) return;
    setCountdown(null);
    void onStopAndUseCompleted();
  };

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/95 p-4 sm:p-5 shadow-sm space-y-3.5">
      <div className="flex items-start gap-3">
        <PauseCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 flex-1 min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-amber-950">
            Tiến trình tạm dừng (Đã hoàn thành {completedCount}/{totalCount} câu)
          </h3>
          <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
            API Key tạm thời chạm giới hạn tốc độ của Google hoặc kết nối gián đoạn. Hệ thống đã giữ nguyên{' '}
            <strong>{completedCount} câu</strong> hoàn thành bên dưới.
          </p>
          {errorDetail && (
            <p className="text-[11px] text-amber-800/90 bg-white/70 border border-amber-200/80 rounded-lg px-2.5 py-1.5 break-words">
              Chi tiết kỹ thuật: {errorDetail}
            </p>
          )}
        </div>
      </div>

      {completedLabels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {completedLabels.map((lbl, idx) => (
            <span
              key={`${lbl}-${idx}`}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
            >
              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
              <span>{lbl}</span>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={disabled || triggeringResume || countdown !== null}
          onClick={handleStartCountdown}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-90 transition-colors"
        >
          {triggeringResume ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang kết nối lại để tiếp tục...</span>
            </>
          ) : countdown !== null ? (
            <>
              <Clock className="h-4 w-4 animate-pulse" />
              <span>Đang chờ nhả hạn mức: {countdown}s...</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              <span>
                Đợi {waitSeconds} giây &amp; Tiếp tục {actionVerb} nốt {remainingCount} câu còn lại
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={disabled || triggeringResume}
          onClick={handleStopAndKeep}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition-colors"
        >
          <span>Dừng lại &amp; Sử dụng {completedCount} câu đã có</span>
        </button>
      </div>
    </div>
  );
}
