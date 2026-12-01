'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileDown, Loader2 } from 'lucide-react';
import { listExamQuestions, type DatabaseHandle } from '@/lib/db';
import { examQuestionsToParsedData } from '@/lib/examMapper';
import { buildSafeDocxFilename, type DocxExportMode } from '@/lib/examDocxExporter';
import type { ExamRecord, ParsedExamData } from '@/lib/types';

interface ExportWordButtonProps {
  exam?: ParsedExamData;
  examRecord?: ExamRecord;
  db?: DatabaseHandle;
  size?: 'sm' | 'md';
  onError?: (message: string) => void;
}

const EXPORT_MODES: Array<{
  mode: DocxExportMode;
  label: string;
  hint: string;
}> = [
  {
    mode: 'full',
    label: 'Đề thi + Đáp án & Giải chi tiết',
    hint: 'Mặc định • 1 file gồm 2 phần hoàn chỉnh',
  },
  {
    mode: 'exam_only',
    label: 'Chỉ tải Đề thi',
    hint: 'Không kèm đáp án (dùng in phát học sinh)',
  },
  {
    mode: 'answers_only',
    label: 'Chỉ Bảng đáp án & Giải chi tiết',
    hint: 'Đáp án nhanh và lời giải từng câu',
  },
];

function extractFilenameFromHeader(headerValue: string | null, fallbackTitle: string, mode: DocxExportMode): string {
  if (headerValue) {
    const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf8Match?.[1]) {
      try {
        return decodeURIComponent(utf8Match[1].trim());
      } catch {
        // Fallback sang regex thông thường bên dưới
      }
    }
    const plainMatch = headerValue.match(/filename="([^"]+)"/i);
    if (plainMatch?.[1]) {
      return plainMatch[1];
    }
  }
  return buildSafeDocxFilename(fallbackTitle, mode);
}

export function ExportWordButton({
  exam,
  examRecord,
  db,
  size = 'sm',
  onError,
}: ExportWordButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const handleDownloadDocx = async (mode: DocxExportMode) => {
    if (exporting) return;
    setMenuOpen(false);
    setExporting(true);

    try {
      let payloadExam = exam;
      const targetExamId = examRecord?.id;

      // Nếu không ở Neon (hoặc chưa truyền sẵn ParsedExamData) thì nạp câu hỏi từ DB client
      if (!payloadExam && examRecord && db !== 'neon') {
        const rows = await listExamQuestions(db ?? null, examRecord.id);
        payloadExam = examQuestionsToParsedData(examRecord, rows);
      }

      const response = await fetch('/api/exams/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(payloadExam ? { exam: payloadExam } : {}),
          ...(!payloadExam && targetExamId ? { examId: targetExamId } : {}),
          mode,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errPayload.error || `Không thể tạo file Word (.docx) (HTTP ${response.status}).`
        );
      }

      const blob = await response.blob();
      const titleForName = payloadExam?.title || examRecord?.title || 'de-thi';
      const filename = extractFilenameFromHeader(
        response.headers.get('content-disposition'),
        titleForName,
        mode
      );

      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Lỗi không xác định khi xuất file Word (.docx).';
      if (onError) {
        onError(msg);
      } else {
        window.alert(msg);
      }
    } finally {
      setExporting(false);
    }
  };

  const buttonHeightPadding =
    size === 'md' ? 'px-3.5 py-2 text-xs' : 'px-2.5 py-1.5 text-xs';
  const caretPadding = size === 'md' ? 'px-2 py-2' : 'px-1.5 py-1.5';
  const radiusClass = size === 'md' ? 'rounded-lg' : 'rounded-xl';

  return (
    <div ref={containerRef} className="relative inline-flex">
      <div
        className={`inline-flex items-stretch ${radiusClass} border border-sky-200 bg-sky-50 text-sky-800 shadow-sm overflow-hidden`}
      >
        <button
          type="button"
          onClick={() => handleDownloadDocx('full')}
          disabled={exporting}
          title="Tải nhanh file Word (.docx) gồm Đề thi + Bảng đáp án & Hướng dẫn giải chi tiết"
          className={`inline-flex items-center gap-1.5 ${buttonHeightPadding} font-semibold hover:bg-sky-100 disabled:opacity-60 transition-colors`}
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" />
          ) : (
            <FileDown className="h-3.5 w-3.5 text-sky-700" />
          )}
          <span>{exporting ? 'Đang tạo Word...' : 'Tải Word (.docx)'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          disabled={exporting}
          aria-label="Chọn chế độ tải Word"
          title="Tùy chọn nội dung file Word"
          className={`inline-flex items-center justify-center border-l border-sky-200 ${caretPadding} hover:bg-sky-100 disabled:opacity-60 transition-colors`}
        >
          <ChevronDown className="h-3.5 w-3.5 text-sky-700" />
        </button>
      </div>

      {menuOpen && (
        <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Tùy chọn xuất Word (.docx)
          </div>
          {EXPORT_MODES.map((item) => (
            <button
              key={item.mode}
              type="button"
              onClick={() => handleDownloadDocx(item.mode)}
              className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-sky-50 transition-colors"
            >
              <p className="text-xs font-semibold text-slate-800">{item.label}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{item.hint}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
