'use client';

import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2, FileText, Loader2 } from 'lucide-react';
import {
  getFirstPagesQuickRangeValue,
  parsePdfPageRangeInput,
} from '@/lib/pdfPageRange';

interface PdfPageRangeControlProps {
  totalPages?: number;
  inspecting?: boolean;
  inspectError?: string;
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function PdfPageRangeControl({
  totalPages,
  inspecting = false,
  inspectError,
  value,
  onChange,
  disabled = false,
  compact = false,
}: PdfPageRangeControlProps) {
  const first4Value = useMemo(
    () => getFirstPagesQuickRangeValue(totalPages, 4),
    [totalPages]
  );

  const parsed = useMemo(
    () => parsePdfPageRangeInput(value, totalPages ?? null),
    [value, totalPages]
  );

  const trimmed = value.trim();
  const isAllActive =
    !trimmed || /^(?:tất\s*cả|tat\s*ca|all)$/i.test(trimmed);
  const isFirst4Active = !isAllActive && trimmed === first4Value;

  return (
    <div
      className={`rounded-xl border transition-colors ${
        !parsed.isValid
          ? 'border-red-300 bg-red-50/70'
          : !parsed.isAllPages && trimmed
          ? 'border-blue-200 bg-blue-50/50'
          : 'border-slate-200 bg-slate-50/80'
      } ${compact ? 'p-2.5 space-y-2' : 'p-2.5 sm:p-3 space-y-2'}`}
    >
      {/* Dòng 1: Tổng số trang + Nút chọn nhanh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {inspecting ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-semibold text-slate-600">
              <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
              <span>Đang đọc tổng số trang...</span>
            </span>
          ) : typeof totalPages === 'number' && totalPages > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-0.5 font-bold text-rose-700">
              <FileText className="h-3 w-3" />
              <span>Tổng: {totalPages} trang</span>
            </span>
          ) : inspectError ? (
            <span className="text-[11px] font-medium text-amber-700">
              {inspectError}
            </span>
          ) : null}

          {!parsed.isAllPages && parsed.isValid && trimmed && (
            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 font-semibold text-blue-700">
              <CheckCircle2 className="h-3 w-3 text-blue-600" />
              <span>{parsed.summaryLabel}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(first4Value)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
              isFirst4Active
                ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50'
            }`}
            title={`Chỉ lấy ${first4Value === '1' ? 'trang 1' : `các trang ${first4Value}`} của file PDF`}
          >
            4 trang đầu
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange('')}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
              isAllActive
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50'
            }`}
            title="Lấy toàn bộ tất cả các trang của file PDF"
          >
            Tất cả trang
          </button>
        </div>
      </div>

      {/* Dòng 2: Ô nhập phạm vi / danh sách trang */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
        <label className="text-[11px] font-bold text-slate-700 shrink-0">
          Chọn trang:
        </label>
        <input
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            typeof totalPages === 'number' && totalPages > 0
              ? `Tất cả (1-${totalPages}) · Hoặc nhập VD: 1-4 · 1, 2, 3, 4 · 1-4, 8, 12-15`
              : 'Mặc định tất cả trang · Hoặc nhập VD: 1-4 hoặc 1, 2, 3, 4'
          }
          aria-label="Chọn phạm vi trang PDF"
          className={`flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-100 ${
            !parsed.isValid
              ? 'border-red-400 bg-white focus:border-red-500'
              : 'border-slate-300 bg-white focus:border-blue-500'
          }`}
        />
      </div>

      {/* Dòng 3: Phản hồi lỗi định dạng / bỏ qua trang ngoài phạm vi / gợi ý file dài */}
      {!parsed.isValid && parsed.error ? (
        <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-white/90 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-600" />
          <span>{parsed.error}</span>
        </div>
      ) : parsed.warning ? (
        <p className="text-[11px] font-medium text-amber-800 bg-amber-50/90 border border-amber-200 rounded-lg px-2.5 py-1">
          {parsed.warning}
        </p>
      ) : isAllActive && typeof totalPages === 'number' && totalPages > 12 ? (
        <p className="text-[11px] text-slate-600">
          File dài ({totalPages} trang): có thể bấm <strong>4 trang đầu</strong> hoặc nhập khoảng trang (VD: <code className="font-mono font-semibold">1-4</code>, <code className="font-mono font-semibold">1-4, 8</code>) để xử lý nhanh và tiết kiệm quota AI.
        </p>
      ) : null}
    </div>
  );
}
