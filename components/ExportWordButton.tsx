'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileDown, Loader2 } from 'lucide-react';
import { listExamQuestions, type DatabaseHandle } from '@/lib/db';
import { examQuestionsToParsedData } from '@/lib/examMapper';
import {
  buildSafeDocxFilename,
  type DocxExportMode,
  type DocxMathFormat,
} from '@/lib/examDocxMeta';
import { sanitizeClientSvg } from '@/components/QuestionFigure';
import {
  normalizeSvgXmlEntities,
  renderFunctionGraphSvg,
  renderVariationTableSvg,
  shouldPreferStructuredSvg,
} from '@/lib/mathSvgRenderer';
import type { ExamRecord, ParsedExamData } from '@/lib/types';

const PNG_300DPI_SCALE = 3.125; // 300 DPI / 96 CSS DPI
const MAX_RASTER_DIM_PX = 2600;

function extractSvgViewportSize(svgMarkup: string): { width: number; height: number } {
  const vbMatch = svgMarkup.match(
    /\bviewBox\s*=\s*["']\s*[+-]?\d*\.?\d+[\s,]+[+-]?\d*\.?\d+[\s,]+(\d*\.?\d+)[\s,]+(\d*\.?\d+)\s*["']/i
  );
  if (vbMatch) {
    const w = parseFloat(vbMatch[1]);
    const h = parseFloat(vbMatch[2]);
    if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
      return { width: w, height: h };
    }
  }
  const wMatch = svgMarkup.match(/\bwidth\s*=\s*["']\s*(\d+(?:\.\d+)?)/i);
  const hMatch = svgMarkup.match(/\bheight\s*=\s*["']\s*(\d+(?:\.\d+)?)/i);
  const w = wMatch ? parseFloat(wMatch[1]) : 560;
  const h = hMatch ? parseFloat(hMatch[1]) : 260;
  return {
    width: Number.isFinite(w) && w > 0 ? w : 560,
    height: Number.isFinite(h) && h > 0 ? h : 260,
  };
}

async function rasterizeSvgTo300DpiPngDataUrl(rawSvg: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const safeSvg = sanitizeClientSvg(rawSvg);
  if (!safeSvg) return null;

  const { width, height } = extractSvgViewportSize(safeSvg);
  const normalizedSvg = normalizeSvgXmlEntities(safeSvg).replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs
      .replace(/\swidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\sheight\s*=\s*["'][^"']*["']/gi, '');
    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    return `<svg${nextAttrs} width="${width}" height="${height}">`;
  });

  const blob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });

    const cappedScale = Math.min(
      PNG_300DPI_SCALE,
      MAX_RASTER_DIM_PX / Math.max(1, width),
      MAX_RASTER_DIM_PX / Math.max(1, height)
    );
    const outW = Math.max(1, Math.round(width * cappedScale));
    const outH = Math.max(1, Math.round(height * cappedScale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function convertUnsupportedUrlToPngDataUrl(url: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const isWebp = /\.webp(?:[?#]|$)/i.test(url) || /^data:image\/webp/i.test(url);
  const isSvgUrl = /\.svg(?:[?#]|$)/i.test(url) || /^data:image\/svg\+xml/i.test(url);
  if (!isWebp && !isSvgUrl) return null;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (/^https?:\/\//i.test(url)) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = url;
    });

    const w = img.naturalWidth || img.width || 560;
    const h = img.naturalHeight || img.height || 320;
    const scale = isSvgUrl
      ? Math.min(PNG_300DPI_SCALE, MAX_RASTER_DIM_PX / Math.max(1, w), MAX_RASTER_DIM_PX / Math.max(1, h))
      : Math.min(2, MAX_RASTER_DIM_PX / Math.max(1, w), MAX_RASTER_DIM_PX / Math.max(1, h));
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function enrichExamWithRasterizedPngs(
  sourceExam: ParsedExamData
): Promise<ParsedExamData> {
  const convertQuestion = async <
    T extends {
      figure_url?: string;
      figure_svg?: string;
      variation_table?: ParsedExamData['multiple_choice'][number]['variation_table'];
      function_graph?: ParsedExamData['multiple_choice'][number]['function_graph'];
    }
  >(
    q: T
  ): Promise<T> => {
    const existingUrl = q.figure_url?.trim();
    const structuredSvg =
      (q.variation_table ? renderVariationTableSvg(q.variation_table) : '') ||
      (q.function_graph ? renderFunctionGraphSvg(q.function_graph) : '');
    const preferStructured = shouldPreferStructuredSvg(q.figure_svg);
    const resolvedSvg =
      preferStructured && structuredSvg
        ? structuredSvg
        : q.figure_svg?.trim() || structuredSvg;

    if (existingUrl) {
      const convertedPng = await convertUnsupportedUrlToPngDataUrl(existingUrl);
      if (convertedPng) {
        return {
          ...q,
          ...(resolvedSvg ? { figure_svg: resolvedSvg } : {}),
          figure_url: convertedPng,
        };
      }
      return resolvedSvg && resolvedSvg !== q.figure_svg ? { ...q, figure_svg: resolvedSvg } : q;
    }

    if (!resolvedSvg) {
      return q;
    }

    const pngDataUrl = await rasterizeSvgTo300DpiPngDataUrl(resolvedSvg);
    return {
      ...q,
      figure_svg: resolvedSvg,
      ...(pngDataUrl ? { figure_url: pngDataUrl } : {}),
    };
  };

  const [multiple_choice, true_false, short_answer, essay] = await Promise.all([
    Promise.all(sourceExam.multiple_choice.map(convertQuestion)),
    Promise.all(sourceExam.true_false.map(convertQuestion)),
    Promise.all(sourceExam.short_answer.map(convertQuestion)),
    Promise.all(sourceExam.essay.map(convertQuestion)),
  ]);

  return {
    ...sourceExam,
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}

function compactExamPayloadForDocx(
  sourceExam: ParsedExamData,
  mode: DocxExportMode
): ParsedExamData {
  const cleanQuestion = <
    T extends {
      figure_url?: string;
      figure_svg?: string;
      figure_original_url?: string;
      scratchpad_calculation?: string;
      explanation?: string;
      solution?: string;
      rubric?: unknown;
      accepted_variants?: unknown;
      [key: string]: unknown;
    }
  >(
    q: T
  ): T => {
    const rest = { ...q } as Record<string, unknown>;
    delete rest.figure_original_url;
    delete rest.scratchpad_calculation;
    delete rest.__isAnswerStub;
    if (mode === 'exam_only') {
      delete rest.explanation;
      delete rest.solution;
      delete rest.rubric;
      delete rest.accepted_variants;
    }
    // Khi đã có figure_url PNG/HTTPS và không dùng SVG làm thước đo kích thước, lược bỏ chuỗi SVG lớn
    if (
      typeof rest.figure_url === 'string' &&
      rest.figure_url.trim() &&
      !rest.variation_table &&
      !rest.function_graph &&
      typeof rest.figure_svg === 'string' &&
      rest.figure_svg.length > 16000
    ) {
      delete rest.figure_svg;
    }
    return rest as T;
  };

  return {
    ...sourceExam,
    multiple_choice: sourceExam.multiple_choice.map((q) => cleanQuestion(q as never)),
    true_false: sourceExam.true_false.map((q) => cleanQuestion(q as never)),
    short_answer: sourceExam.short_answer.map((q) => cleanQuestion(q as never)),
    essay: sourceExam.essay.map((q) => cleanQuestion(q as never)),
  };
}

async function uploadInlineDataUrlToBlob(dataUrl: string, idx: number): Promise<string> {
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
  if (!match) return dataUrl;
  try {
    const mime = match[1].toLowerCase();
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const file = new File([bytes], `docx-fig-${idx + 1}.${ext}`, { type: mime });
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/upload-question-figure', { method: 'POST', body: fd });
    if (res.ok) {
      const payload = (await res.json()) as { url?: string };
      if (payload.url && /^https?:\/\//i.test(payload.url)) {
        return payload.url;
      }
    }
  } catch {
    // Fallback giữ nguyên dataUrl
  }
  return dataUrl;
}

async function shrinkDocxPayloadWithinLimit(
  exam: ParsedExamData,
  mode: DocxExportMode
): Promise<ParsedExamData> {
  const approxLen = JSON.stringify({ exam, mode }).length;
  if (approxLen <= 3_300_000) return exam;

  let seq = 0;
  const uploadIfDataUrl = async <T extends { figure_url?: string }>(q: T): Promise<T> => {
    if (q.figure_url && q.figure_url.startsWith('data:image/')) {
      const uploaded = await uploadInlineDataUrlToBlob(q.figure_url, seq++);
      if (uploaded !== q.figure_url) {
        return { ...q, figure_url: uploaded };
      }
    }
    return q;
  };

  const parts: Array<'multiple_choice' | 'true_false' | 'short_answer' | 'essay'> = [
    'multiple_choice',
    'true_false',
    'short_answer',
    'essay',
  ];
  const next: ParsedExamData = { ...exam };
  for (const part of parts) {
    const list = (exam[part] || []) as Array<{ figure_url?: string }>;
    const updated = [...list];
    for (let i = 0; i < updated.length; i += 4) {
      const batch = updated.slice(i, i + 4);
      const uploadedBatch = await Promise.all(batch.map(uploadIfDataUrl));
      for (let j = 0; j < uploadedBatch.length; j += 1) {
        updated[i + j] = uploadedBatch[j];
      }
    }
    (next[part] as unknown) = updated;
  }
  return next;
}

interface ExportWordButtonProps {
  exam?: ParsedExamData;
  examRecord?: ExamRecord;
  db?: DatabaseHandle;
  size?: 'sm' | 'md';
  defaultMode?: DocxExportMode;
  buttonLabel?: string;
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

function extractFilenameFromHeader(
  headerValue: string | null,
  fallbackTitle: string,
  mode: DocxExportMode,
  mathFormat: DocxMathFormat = 'omml'
): string {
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
  return buildSafeDocxFilename(fallbackTitle, mode, mathFormat);
}

const MATH_FORMAT_STORAGE_KEY = 'thuanphan_docx_math_format';

export function ExportWordButton({
  exam,
  examRecord,
  db,
  size = 'sm',
  defaultMode = 'full',
  buttonLabel = 'Tải Word (.docx)',
  onError,
}: ExportWordButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mathFormat, setMathFormat] = useState<DocxMathFormat>('omml');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MATH_FORMAT_STORAGE_KEY);
      if (saved === 'mathtype' || saved === 'omml') {
        setMathFormat(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleSelectMathFormat = (nextFormat: DocxMathFormat) => {
    setMathFormat(nextFormat);
    try {
      window.localStorage.setItem(MATH_FORMAT_STORAGE_KEY, nextFormat);
    } catch {
      // Ignore storage write errors
    }
  };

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

  const handleDownloadDocx = async (
    mode: DocxExportMode,
    overrideMathFormat?: DocxMathFormat
  ) => {
    if (exporting) return;
    const effectiveFormat = overrideMathFormat ?? mathFormat;
    setMenuOpen(false);
    setExporting(true);

    try {
      let payloadExam = exam;
      const targetExamId = examRecord?.id;

      // Nạp đầy đủ câu hỏi (gồm figure_svg / variation_table / function_graph) để rasterize 300 DPI PNG
      if (!payloadExam && examRecord) {
        const rows = await listExamQuestions(db ?? null, examRecord.id);
        payloadExam = examQuestionsToParsedData(examRecord, rows);
      }

      if (payloadExam) {
        payloadExam = await enrichExamWithRasterizedPngs(payloadExam);
        payloadExam = compactExamPayloadForDocx(payloadExam, mode);
        payloadExam = await shrinkDocxPayloadWithinLimit(payloadExam, mode);
      }

      const response = await fetch('/api/exams/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(payloadExam ? { exam: payloadExam } : {}),
          ...(!payloadExam && targetExamId ? { examId: targetExamId } : {}),
          mode,
          mathFormat: effectiveFormat,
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
        mode,
        effectiveFormat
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
          onClick={() => handleDownloadDocx(defaultMode)}
          disabled={exporting}
          title={
            defaultMode === 'exam_only'
              ? 'Tải nhanh file Word (.docx) giữ nguyên nội dung/đề thi'
              : 'Tải nhanh file Word (.docx) gồm Đề thi + Bảng đáp án & Hướng dẫn giải chi tiết'
          }
          className={`inline-flex items-center gap-1.5 ${buttonHeightPadding} font-semibold hover:bg-sky-100 disabled:opacity-60 transition-colors`}
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" />
          ) : (
            <FileDown className="h-3.5 w-3.5 text-sky-700" />
          )}
          <span>
            {exporting
              ? 'Đang tạo Word...'
              : mathFormat === 'mathtype'
              ? `${buttonLabel} • MathType`
              : buttonLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          disabled={exporting}
          aria-label="Chọn chế độ tải Word"
          title="Tùy chọn nội dung và định dạng công thức (OMML / MathType)"
          className={`inline-flex items-center justify-center border-l border-sky-200 ${caretPadding} hover:bg-sky-100 disabled:opacity-60 transition-colors`}
        >
          <ChevronDown className="h-3.5 w-3.5 text-sky-700" />
        </button>
      </div>

      {menuOpen && (
        <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl space-y-1.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Định dạng công thức trong Word
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-0.5">
              <button
                type="button"
                onClick={() => handleSelectMathFormat('omml')}
                className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                  mathFormat === 'omml'
                    ? 'bg-white text-sky-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Word Equation
              </button>
              <button
                type="button"
                onClick={() => handleSelectMathFormat('mathtype')}
                className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                  mathFormat === 'mathtype'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chuẩn MathType
              </button>
            </div>
            <p className="text-[10px] leading-snug text-slate-500">
              {mathFormat === 'mathtype'
                ? 'Xuất trực tiếp đối tượng MathType (Equation.DSMT4) hiển thị sẵn công thức trong Word, kích đúp sửa ngay bằng MathType.'
                : 'Xuất công thức Word Equation (OMML) gốc của Microsoft Word.'}
            </p>
          </div>

          <div className="px-2 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Tùy chọn xuất Word (.docx)
          </div>
          {EXPORT_MODES.map((item) => (
            <button
              key={item.mode}
              type="button"
              onClick={() => handleDownloadDocx(item.mode)}
              className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-sky-50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">{item.label}</p>
                {mathFormat === 'mathtype' && (
                  <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 shrink-0">
                    MathType
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{item.hint}</p>
            </button>
          ))}

          {mathFormat !== 'mathtype' && (
            <div className="border-t border-slate-100 pt-1">
              <button
                type="button"
                onClick={() => {
                  handleSelectMathFormat('mathtype');
                  void handleDownloadDocx(defaultMode, 'mathtype');
                }}
                className="w-full rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-2 text-left hover:bg-indigo-100/80 transition-colors"
              >
                <p className="text-xs font-bold text-indigo-900">
                  Xuất ngay chuẩn MathType (.docx)
                </p>
                <p className="text-[10px] text-indigo-700 mt-0.5">
                  Xuất sẵn đối tượng MathType (Equation.DSMT4) hiển thị đẹp ngay trong Word
                </p>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
