'use client';

import React, { useState } from 'react';
import { ArrowLeftRight, Code2, Crop, ImagePlus, Loader2, Palette, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { QuestionFigure } from './QuestionFigure';

interface FigureEditorControlProps {
  figureUrl?: string;
  figureSvg?: string;
  figureHandwritten?: boolean;
  figureOriginalUrl?: string;
  redrawing?: boolean;
  onOpenManualCrop?: () => void;
  onRedrawSgk?: () => void;
  onGenerateAiFigure?: (instruction?: string) => void;
  onChange: (patch: {
    figure_url?: string;
    figure_svg?: string;
    figure_handwritten?: boolean;
    figure_original_url?: string;
  }) => void;
}

export function FigureEditorControl({
  figureUrl,
  figureSvg,
  figureHandwritten,
  figureOriginalUrl,
  redrawing = false,
  onOpenManualCrop,
  onRedrawSgk,
  onGenerateAiFigure,
  onChange,
}: FigureEditorControlProps) {
  const [svgOpen, setSvgOpen] = useState(false);
  const [aiDrawOpen, setAiDrawOpen] = useState(false);
  const [aiDrawInstruction, setAiDrawInstruction] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const hasRaster = Boolean((figureUrl || '').trim());
  const hasSvg = Boolean((figureSvg || '').trim());
  const hasOriginal = Boolean((figureOriginalUrl || '').trim());
  const hasFigure = hasRaster || hasSvg;

  const uploadImageFile = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload-question-figure', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Tải ảnh thất bại.');
      }
      onChange({ figure_url: data.url });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không thể tải ảnh.');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          await uploadImageFile(file);
        }
        return;
      }
    }
  };

  return (
    <div
      onPaste={handlePaste}
      className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
          <span>Hình vẽ minh họa:</span>
          {figureUrl ? (
            <span className="rounded bg-blue-50 px-2 py-0.5 text-blue-700">
              {figureHandwritten ? 'Ảnh vẽ tay gốc' : 'Ảnh đề gốc'}
            </span>
          ) : figureSvg ? (
            <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">
              {figureHandwritten ? 'Hình dựng chuẩn SGK (từ nét vẽ tay)' : 'SVG chuẩn'}
            </span>
          ) : (
            <span className="text-slate-400 font-normal">
              Chưa có (có thể tải ảnh hoặc nhấn Ctrl+V dán ảnh cắt)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onGenerateAiFigure && (
            <button
              type="button"
              disabled={redrawing}
              onClick={() => setAiDrawOpen((prev) => !prev)}
              title="Dùng AI vẽ hình minh họa chuẩn SGK có màu sắc đẹp mắt cho câu hỏi này"
              className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60"
            >
              {redrawing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-700" />
              ) : (
                <Palette className="h-3.5 w-3.5 text-violet-700" />
              )}
              <span>
                {redrawing
                  ? 'Đang vẽ hình...'
                  : hasSvg
                  ? 'Vẽ lại màu đẹp (AI)'
                  : 'Vẽ hình đẹp (AI)'}
              </span>
            </button>
          )}

          {onRedrawSgk && (hasRaster || hasOriginal) && (
            <button
              type="button"
              disabled={redrawing}
              onClick={onRedrawSgk}
              title="Dựng lại hình vẽ tay thành hình chuẩn Sách giáo khoa bằng AI"
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              {redrawing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
              ) : (
                <Wand2 className="h-3.5 w-3.5 text-emerald-700" />
              )}
              <span>{redrawing ? 'Đang dựng hình SGK...' : 'Dựng lại chuẩn SGK (AI)'}</span>
            </button>
          )}

          {hasSvg && !hasRaster && hasOriginal && (
            <button
              type="button"
              onClick={() => onChange({ figure_url: figureOriginalUrl })}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Dùng ảnh gốc</span>
            </button>
          )}

          {hasSvg && hasRaster && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  figure_url: undefined,
                  figure_original_url: figureOriginalUrl || figureUrl,
                  figure_handwritten: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Dùng hình SGK</span>
            </button>
          )}

          {onOpenManualCrop && (
            <button
              type="button"
              onClick={onOpenManualCrop}
              className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>Cắt lại / Sửa ảnh</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
            )}
            <span>{figureUrl ? 'Đổi ảnh' : 'Tải ảnh'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void uploadImageFile(file);
                }
                e.target.value = '';
              }}
            />
          </label>

          {Boolean((figureSvg || '').trim()) && (
            <button
              type="button"
              onClick={() => setSvgOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                svgOpen
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{svgOpen ? 'Ẩn mã SVG' : 'Sửa mã SVG'}</span>
            </button>
          )}

          {hasFigure && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  figure_url: undefined,
                  figure_svg: undefined,
                  figure_original_url: undefined,
                  figure_handwritten: false,
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3 w-3" />
              <span>Xóa hình</span>
            </button>
          )}
        </div>
      </div>

      {uploadError && <p className="text-[11px] text-red-600">{uploadError}</p>}

      {onGenerateAiFigure && aiDrawOpen && (
        <div className="rounded-lg border border-violet-200 bg-violet-50/70 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-violet-900">
            <span>Vẽ hình minh họa chuẩn SGK nhiều màu sắc (từ nội dung câu hỏi &amp; mô tả)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={aiDrawInstruction}
              onChange={(e) => setAiDrawInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onGenerateAiFigure(aiDrawInstruction.trim() || undefined);
                  setAiDrawOpen(false);
                }
              }}
              placeholder="Mô tả thêm (tùy chọn): VD hình chóp tô màu đáy, cầu vòm xanh, đồ thị..."
              className="flex-1 min-w-[200px] rounded-md border border-violet-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 focus:border-violet-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={redrawing}
              onClick={() => {
                onGenerateAiFigure(aiDrawInstruction.trim() || undefined);
                setAiDrawOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              <Sparkles className="h-3 w-3" />
              <span>{redrawing ? 'Đang vẽ...' : 'Vẽ ngay (AI)'}</span>
            </button>
          </div>
        </div>
      )}

      {hasFigure && !svgOpen && (
        <div className="rounded-md border border-slate-200 bg-slate-50/80 p-2 flex items-center justify-center">
          <QuestionFigure
            figureUrl={figureUrl}
            figureSvg={figureSvg}
            figureHandwritten={figureHandwritten}
            figureOriginalUrl={figureOriginalUrl}
            alt="Xem trước hình minh họa"
            className="max-h-[190px] w-full flex justify-center"
          />
        </div>
      )}

      {svgOpen && (
        <div className="space-y-2 pt-1">
          <textarea
            rows={4}
            value={figureSvg || ''}
            onChange={(e) =>
              onChange({
                figure_svg: e.target.value || undefined,
              })
            }
            placeholder="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 240'>...</svg>"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-mono focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          {figureUrl && figureSvg && (
            <p className="text-[11px] text-amber-700">
              Lưu ý: Đang ưu tiên hiển thị &ldquo;Ảnh đề gốc&rdquo;. Nếu muốn dùng mã SVG vừa sửa, hãy nhấn &ldquo;Xóa hình&rdquo; hoặc xóa URL ảnh bên dưới.
            </p>
          )}
          <QuestionFigure figureUrl={figureUrl} figureSvg={figureSvg} />
        </div>
      )}
    </div>
  );
}
