'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, RotateCcw, Sparkles, X, ZoomIn, ZoomOut } from 'lucide-react';
import { hasNonVariationQuestionTable } from '@/lib/questionContent';
import {
  classifySvgFigureKind,
  normalizeSvgXmlEntities,
  renderFunctionGraphSvg,
  renderVariationTableSvg,
  shouldPreferStructuredSvg,
  stripAccidentalSvgOuterBorderFrame,
} from '@/lib/mathSvgRenderer';
import type { FunctionGraphData, VariationTableData } from '@/lib/types';
import { FunctionGraphSVG, VariationTableSVG } from '@/components/MathVisualSvg';

interface QuestionFigureProps {
  figureUrl?: string | null;
  figureSvg?: string | null;
  figureHandwritten?: boolean;
  figureOriginalUrl?: string | null;
  variationTable?: VariationTableData | null;
  functionGraph?: FunctionGraphData | null;
  questionPrompt?: string | null;
  alt?: string;
  className?: string;
}

interface FigureLightboxModalProps {
  imageUrl?: string | null;
  svgHtml?: string | null;
  alt?: string;
  onClose: () => void;
}

/**
 * Làm sạch SVG cũ (nếu có từ đề đã lưu trước đó) trước khi render innerHTML nhằm chống XSS
 * và chuẩn hóa viewBox để co giãn vừa khung câu hỏi.
 */
export function sanitizeClientSvg(rawSvg?: string | null): string | null {
  if (!rawSvg || typeof rawSvg !== 'string') return null;
  const trimmed = rawSvg
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = trimmed.match(/<svg\b[\s\S]*<\/svg>/i);
  if (!match) return null;

  let cleaned = match[0]
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '');

  cleaned = normalizeSvgXmlEntities(stripAccidentalSvgOuterBorderFrame(cleaned));

  const openTagMatch = cleaned.match(/^<svg\b[^>]*>/i);
  if (openTagMatch && !/\bviewBox\s*=/i.test(openTagMatch[0])) {
    const widthMatch = openTagMatch[0].match(/\bwidth\s*=\s*['"]?(\d+(?:\.\d+)?)/i);
    const heightMatch = openTagMatch[0].match(/\bheight\s*=\s*['"]?(\d+(?:\.\d+)?)/i);
    const w = widthMatch ? widthMatch[1] : '320';
    const h = heightMatch ? heightMatch[1] : '240';
    cleaned = cleaned.replace(/^<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
  }

  return cleaned;
}

export function FigureLightboxModal({
  imageUrl,
  svgHtml,
  alt = 'Hình vẽ minh họa câu hỏi',
  onClose,
}: FigureLightboxModalProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950/80 p-3 sm:p-6 backdrop-blur-xs"
    >
      {/* Thanh công cụ Zoom */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-3 flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-lg"
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
          className="rounded-full p-1 hover:bg-slate-100"
          title="Thu nhỏ"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-[44px] text-center font-mono">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
          className="rounded-full p-1 hover:bg-slate-100"
          title="Phóng to"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        {zoom !== 1 && (
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-full p-1 hover:bg-slate-100"
            title="Kích thước mặc định"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
        <div className="h-4 w-px bg-slate-200 mx-0.5" />
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-white hover:bg-slate-700"
          title="Đóng (Esc)"
        >
          <X className="h-3.5 w-3.5" />
          <span>Đóng</span>
        </button>
      </div>

      {/* Khung chứa ảnh phóng to (cuộn mượt nếu zoom > 100%) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82vh] max-w-[94vw] overflow-auto rounded-xl border border-slate-200 bg-white p-3 sm:p-5 shadow-2xl"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={alt}
            style={{
              width: zoom === 1 ? 'auto' : `${Math.round(zoom * 100)}%`,
              maxWidth: zoom === 1 ? '88vw' : 'none',
              maxHeight: zoom === 1 ? '76vh' : 'none',
              height: 'auto',
              objectFit: 'contain',
            }}
            className="mx-auto block rounded bg-white"
          />
        ) : svgHtml ? (
          <div
            style={{
              transform: zoom === 1 ? undefined : `scale(${zoom})`,
              transformOrigin: 'top center',
            }}
            className="[&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-h-[75vh] [&>svg]:max-w-[88vw]"
            dangerouslySetInnerHTML={{ __html: svgHtml }}
          />
        ) : null}
      </div>
    </div>,
    document.body
  );
}

export function QuestionFigure({
  figureUrl,
  figureSvg,
  figureHandwritten = false,
  figureOriginalUrl,
  variationTable,
  functionGraph,
  questionPrompt,
  alt = 'Hình vẽ minh họa câu hỏi',
  className = '',
}: QuestionFigureProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [originalLightboxOpen, setOriginalLightboxOpen] = useState(false);
  const [showCompareOriginal, setShowCompareOriginal] = useState(false);

  const preferStructured = useMemo(() => shouldPreferStructuredSvg(figureSvg), [figureSvg]);
  const safeSvg = useMemo(() => sanitizeClientSvg(figureSvg), [figureSvg]);
  const structuredSvg = useMemo(() => {
    if (!preferStructured && safeSvg) return null;
    if (variationTable) return sanitizeClientSvg(renderVariationTableSvg(variationTable));
    if (functionGraph) return sanitizeClientSvg(renderFunctionGraphSvg(functionGraph));
    return null;
  }, [preferStructured, safeSvg, variationTable, functionGraph]);
  const activeSvg = structuredSvg || safeSvg;
  const svgKind = useMemo(
    () =>
      classifySvgFigureKind({
        figureSvg: activeSvg,
        variationTable,
        functionGraph,
      }),
    [activeSvg, variationTable, functionGraph]
  );
  const promptAlreadyHasTable = useMemo(
    () => hasNonVariationQuestionTable(questionPrompt),
    [questionPrompt]
  );
  const normalizedUrl = (figureUrl || '').trim();
  const normalizedOriginalUrl = (figureOriginalUrl || '').trim();
  const showImage = Boolean(normalizedUrl) && !imgFailed && !promptAlreadyHasTable;
  const hasRebuiltHandwrittenSgk = Boolean(
    figureHandwritten && !showImage && (activeSvg || variationTable || functionGraph)
  );

  if (!showImage && !activeSvg && !variationTable && !functionGraph) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {hasRebuiltHandwrittenSgk && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
            <Sparkles className="h-3 w-3" />
            <span>Đã dựng hình chuẩn SGK (từ hình vẽ tay)</span>
          </span>
          {normalizedOriginalUrl && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowCompareOriginal((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeftRight className="h-3 w-3 text-blue-600" />
              <span>{showCompareOriginal ? 'Ẩn ảnh vẽ tay gốc' : 'Đối chiếu ảnh vẽ tay gốc'}</span>
            </button>
          )}
        </div>
      )}

      <div
        className={
          hasRebuiltHandwrittenSgk && showCompareOriginal && normalizedOriginalUrl
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 items-start'
            : ''
        }
      >
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setLightboxOpen(true);
            }
          }}
          title="Bấm vào hình để phóng to"
          className={`${
            showImage
              ? 'question-figure-frame transition-shadow hover:border-blue-300 hover:shadow-md'
              : 'question-figure-frame--clean'
          } group relative cursor-zoom-in ${className}`}
        >
          {showImage ? (
            <img
              src={normalizedUrl}
              alt={alt}
              onError={() => setImgFailed(true)}
              className="question-figure-img rounded"
            />
          ) : variationTable && (!safeSvg || preferStructured) ? (
            <VariationTableSVG data={variationTable} />
          ) : functionGraph && (!safeSvg || preferStructured) ? (
            <FunctionGraphSVG data={functionGraph} />
          ) : safeSvg ? (
            <div
              className={`question-figure-svg question-figure-svg--${svgKind} w-full overflow-x-auto`}
              dangerouslySetInnerHTML={{ __html: safeSvg }}
            />
          ) : null}
          <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
            <ZoomIn className="h-3 w-3" />
            <span>Phóng to</span>
          </span>
        </div>

        {hasRebuiltHandwrittenSgk && showCompareOriginal && normalizedOriginalUrl && (
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              setOriginalLightboxOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setOriginalLightboxOpen(true);
              }
            }}
            title="Ảnh vẽ tay gốc cắt từ file (bấm để phóng to đối chiếu)"
            className="question-figure-frame group relative cursor-zoom-in border-dashed border-amber-300 bg-amber-50/30"
          >
            <div className="mb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-amber-800">
              Ảnh vẽ tay gốc (không đưa vào Word)
            </div>
            <img
              src={normalizedOriginalUrl}
              alt={`${alt} (ảnh vẽ tay gốc)`}
              className="question-figure-img rounded"
            />
            <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
              <ZoomIn className="h-3 w-3" />
              <span>Phóng to</span>
            </span>
          </div>
        )}
      </div>

      {lightboxOpen && (
        <FigureLightboxModal
          imageUrl={showImage ? normalizedUrl : undefined}
          svgHtml={!showImage ? activeSvg : undefined}
          alt={alt}
          onClose={() => setLightboxOpen(false)}
        />
      )}

      {originalLightboxOpen && normalizedOriginalUrl && (
        <FigureLightboxModal
          imageUrl={normalizedOriginalUrl}
          alt={`${alt} — Ảnh vẽ tay gốc`}
          onClose={() => setOriginalLightboxOpen(false)}
        />
      )}
    </div>
  );
}
