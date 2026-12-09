'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Crop,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  cropFigureFromCanvas,
  renderCroppedFigureCanvas,
  uploadOrInlineCroppedFile,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import { refineFigureBboxOnCanvas } from '@/lib/figureCleanup';
import {
  normalizeSvgDimensionsAndViewport,
  normalizeSvgXmlEntities,
} from '@/lib/mathSvgRenderer';

interface ManualFigureCropModalProps {
  isOpen: boolean;
  questionLabel: string;
  sourcePages?: RenderedExamPage[];
  initialPageNumber?: number;
  initialBbox?: number[];
  currentFigureUrl?: string;
  currentFigureSvg?: string;
  onApply: (patch: {
    figure_url: string;
    figure_bbox?: number[];
    figure_page?: number;
    figure_svg?: undefined;
  }) => void;
  onClose: () => void;
}

type Bbox4 = [number, number, number, number];

function clampValidBbox(raw?: number[] | null): Bbox4 {
  if (!raw || raw.length !== 4 || raw.some((n) => !Number.isFinite(Number(n)))) {
    return [120, 120, 520, 620];
  }
  let [ymin, xmin, ymax, xmax] = raw.map((n) => Math.round(Number(n)));
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  ymin = Math.max(0, Math.min(990, ymin));
  xmin = Math.max(0, Math.min(990, xmin));
  ymax = Math.max(ymin + 10, Math.min(1000, ymax));
  xmax = Math.max(xmin + 10, Math.min(1000, xmax));
  return [ymin, xmin, ymax, xmax];
}

async function decodeImageSourceToCanvas(src: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w < 8 || h < 8) {
        reject(new Error('Kích thước ảnh quá nhỏ.'));
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Không khởi tạo được Canvas 2D.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      try {
        // Kiểm tra quyền đọc pixel tránh lỗi tainted canvas khi cắt
        ctx.getImageData(0, 0, 1, 1);
      } catch {
        reject(new Error('Ảnh ngoài tên miền bị trình duyệt chặn đọc pixel (CORS).'));
        return;
      }
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('Không thể tải ảnh hiện tại để cắt lại.'));
    img.src = src;
  });
}

async function decodeFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await decodeImageSourceToCanvas(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeSvgMarkupToCanvas(svgMarkup: string): Promise<HTMLCanvasElement> {
  const prepared = normalizeSvgDimensionsAndViewport(normalizeSvgXmlEntities(svgMarkup));
  const vbMatch = prepared.match(
    /\bviewBox\s*=\s*["']\s*[+-]?\d+(?:\.\d+)?[\s,]+[+-]?\d+(?:\.\d+)?[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*["']/i
  );
  const wAttr = prepared.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i);
  const hAttr = prepared.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i);
  const baseW = Math.max(120, Math.round(Number(vbMatch?.[1] || wAttr?.[1] || 380)));
  const baseH = Math.max(80, Math.round(Number(vbMatch?.[2] || hAttr?.[1] || 250)));
  const scale = Math.min(3, Math.max(1, 1080 / Math.max(baseW, baseH)));
  const targetW = Math.round(baseW * scale);
  const targetH = Math.round(baseH * scale);
  const sizedSvg = prepared.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const cleanAttrs = attrs
      .replace(/\s*\bwidth\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s*\bheight\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<svg${cleanAttrs} width="${targetW}" height="${targetH}">`;
  });
  const blob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await decodeImageSourceToCanvas(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ManualFigureCropModal({
  isOpen,
  questionLabel,
  sourcePages = [],
  initialPageNumber,
  initialBbox,
  currentFigureUrl,
  currentFigureSvg,
  onApply,
  onClose,
}: ManualFigureCropModalProps) {
  const [selectedPageNum, setSelectedPageNum] = useState<number>(1);
  const [customCanvas, setCustomCanvas] = useState<HTMLCanvasElement | null>(null);
  const [customLabel, setCustomLabel] = useState<string>('');
  const [lazySourceCanvas, setLazySourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [loadingPageCanvas, setLoadingPageCanvas] = useState<boolean>(false);
  const [fallbackCanvas, setFallbackCanvas] = useState<HTMLCanvasElement | null>(null);
  const [fallbackError, setFallbackError] = useState<string | null>(null);

  const [bbox, setBbox] = useState<Bbox4>([120, 120, 520, 620]);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [cleanEdges, setCleanEdges] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<
    | { mode: 'draw'; startPt: { x: number; y: number } }
    | { mode: 'move'; startPt: { x: number; y: number }; startBbox: Bbox4 }
    | null
  >(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewSize, setPreviewSize] = useState<{ w: number; h: number } | null>(null);

  // Khởi tạo lại trạng thái mỗi lần mở modal
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPasteNotice(null);
    setCustomCanvas(null);
    setCustomLabel('');
    setFallbackError(null);
    setZoomPercent(100);
    setCleanEdges(false);

    if (sourcePages.length > 0) {
      const targetPage =
        sourcePages.find((p) => p.pageNumber === initialPageNumber)?.pageNumber ||
        sourcePages[0].pageNumber;
      setSelectedPageNum(targetPage);
      setBbox(
        initialBbox && initialBbox.length === 4
          ? clampValidBbox(initialBbox)
          : [140, 120, 480, 620]
      );
      setFallbackCanvas(null);
      return;
    }

    setFallbackCanvas(null);
    if (currentFigureUrl) {
      decodeImageSourceToCanvas(currentFigureUrl)
        .then((canvas) => {
          setFallbackCanvas(canvas);
          setBbox([0, 0, 1000, 1000]);
        })
        .catch((err) => {
          setFallbackError(
            err instanceof Error
              ? err.message
              : 'Không thể nạp ảnh hiện tại. Hãy nhấn Ctrl+V để dán ảnh chụp màn hình.'
          );
        });
    } else if (currentFigureSvg && currentFigureSvg.trim()) {
      decodeSvgMarkupToCanvas(currentFigureSvg)
        .then((canvas) => {
          setFallbackCanvas(canvas);
          setBbox([0, 0, 1000, 1000]);
        })
        .catch(() => {
          setFallbackError(
            'Không thể nạp hình SVG hiện tại để cắt lại. Hãy nhấn Ctrl+V để dán ảnh chụp màn hình.'
          );
        });
    }
  }, [isOpen, sourcePages, initialPageNumber, initialBbox, currentFigureUrl, currentFigureSvg]);

  const selectedSourcePage = useMemo(
    () => sourcePages.find((p) => p.pageNumber === selectedPageNum) || sourcePages[0] || null,
    [sourcePages, selectedPageNum]
  );

  // Nạp lại Canvas của đúng 1 trang PDF theo yêu cầu nếu trang đó đã được giải phóng RAM sau khi cắt ban đầu
  useEffect(() => {
    setLazySourceCanvas(null);
    if (!isOpen || customCanvas || !selectedSourcePage) {
      setLoadingPageCanvas(false);
      return;
    }
    if (selectedSourcePage.hiResCanvas) {
      setLoadingPageCanvas(false);
      return;
    }
    if (!selectedSourcePage.loadHiResCanvas) {
      setLoadingPageCanvas(false);
      return;
    }
    let cancelled = false;
    setLoadingPageCanvas(true);
    selectedSourcePage
      .loadHiResCanvas()
      .then((canvas) => {
        if (!cancelled) setLazySourceCanvas(canvas);
      })
      .catch((err) => {
        if (!cancelled) {
          setFallbackError(
            err instanceof Error
              ? err.message
              : `Không thể nạp lại trang ${selectedSourcePage.pageNumber}.`
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPageCanvas(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, customCanvas, selectedSourcePage]);

  const activeCanvas: HTMLCanvasElement | null = useMemo(() => {
    if (customCanvas) return customCanvas;
    if (selectedSourcePage) return selectedSourcePage.hiResCanvas || lazySourceCanvas;
    return fallbackCanvas;
  }, [customCanvas, selectedSourcePage, lazySourceCanvas, fallbackCanvas]);

  // Vẽ lại canvas nguồn lên stage hiển thị
  useEffect(() => {
    const dest = stageCanvasRef.current;
    if (!isOpen || !dest || !activeCanvas) return;
    dest.width = activeCanvas.width;
    dest.height = activeCanvas.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.drawImage(activeCanvas, 0, 0);
  }, [isOpen, activeCanvas]);

  // Cập nhật bản xem trước ảnh thực tế sau cắt + tẩy viền theo thời gian thực
  useEffect(() => {
    const previewEl = previewCanvasRef.current;
    if (!isOpen || !previewEl || !activeCanvas) {
      setPreviewSize(null);
      return;
    }
    const valid = clampValidBbox(bbox);
    const cropped = renderCroppedFigureCanvas(activeCanvas, valid, { cleanEdges });
    if (!cropped) {
      setPreviewSize(null);
      return;
    }
    previewEl.width = cropped.width;
    previewEl.height = cropped.height;
    const ctx = previewEl.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, cropped.width, cropped.height);
      ctx.drawImage(cropped, 0, 0);
    }
    setPreviewSize({ w: cropped.width, h: cropped.height });
  }, [isOpen, activeCanvas, bbox, cleanEdges]);

  const handleLoadFileIntoStage = useCallback(async (file: File, fromPaste = false) => {
    setErrorMsg(null);
    try {
      const canvas = await decodeFileToCanvas(file);
      setCustomCanvas(canvas);
      setCustomLabel(
        fromPaste
          ? 'Ảnh vừa dán từ Clipboard (Ctrl+V)'
          : `Ảnh tải lên (${file.name})`
      );
      setBbox([0, 0, 1000, 1000]);
      setPasteNotice(
        fromPaste
          ? 'Đã nhận ảnh từ Clipboard (Ctrl+V)! Kéo chuột nếu muốn cắt gọn thêm hoặc bấm "Lưu đè ảnh ngay".'
          : 'Đã nạp ảnh mới! Kéo chọn vùng cần lấy hoặc bấm "Lưu đè ảnh ngay".'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể đọc tệp ảnh.');
    }
  }, []);

  // Lắng nghe Ctrl+V toàn cục khi modal đang mở
  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleLoadFileIntoStage(file, true);
          }
          return;
        }
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [isOpen, handleLoadFileIntoStage]);

  if (!isOpen) return null;

  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const el = stageCanvasRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1000, ((clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(0, Math.min(1000, ((clientY - rect.top) / rect.height) * 1000));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const nudgeEdge = (edge: 'top' | 'left' | 'bottom' | 'right' | 'all', delta: number) => {
    setBbox((prev) => {
      let [ymin, xmin, ymax, xmax] = prev;
      if (edge === 'all') {
        ymin -= delta;
        xmin -= delta;
        ymax += delta;
        xmax += delta;
      } else if (edge === 'top') {
        ymin -= delta;
      } else if (edge === 'bottom') {
        ymax += delta;
      } else if (edge === 'left') {
        xmin -= delta;
      } else if (edge === 'right') {
        xmax += delta;
      }
      return clampValidBbox([ymin, xmin, ymax, xmax]);
    });
  };

  const handleAutoBalanceBbox = () => {
    if (!activeCanvas) return;
    const refined = refineFigureBboxOnCanvas(
      activeCanvas,
      clampValidBbox(bbox),
      [],
      selectedSourcePage?.textLines || []
    );
    setBbox(clampValidBbox(refined));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeCanvas) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const insideExisting =
      !e.altKey &&
      pt.y >= bbox[0] + 4 &&
      pt.y <= bbox[2] - 4 &&
      pt.x >= bbox[1] + 4 &&
      pt.x <= bbox[3] - 4 &&
      bbox[2] - bbox[0] >= 24 &&
      bbox[3] - bbox[1] >= 24;

    if (insideExisting) {
      dragStateRef.current = { mode: 'move', startPt: pt, startBbox: [...bbox] as Bbox4 };
      setIsDragging(true);
      return;
    }

    dragStateRef.current = { mode: 'draw', startPt: pt };
    setIsDragging(true);
    setBbox([pt.y, pt.x, Math.min(1000, pt.y + 8), Math.min(1000, pt.x + 8)]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStateRef.current) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    const drag = dragStateRef.current;
    if (drag.mode === 'move') {
      const boxH = drag.startBbox[2] - drag.startBbox[0];
      const boxW = drag.startBbox[3] - drag.startBbox[1];
      const dy = pt.y - drag.startPt.y;
      const dx = pt.x - drag.startPt.x;
      const ny = Math.max(0, Math.min(1000 - boxH, drag.startBbox[0] + dy));
      const nx = Math.max(0, Math.min(1000 - boxW, drag.startBbox[1] + dx));
      setBbox([ny, nx, ny + boxH, nx + boxW]);
      return;
    }
    const start = drag.startPt;
    const ymin = Math.min(start.y, pt.y);
    const ymax = Math.max(start.y, pt.y);
    const xmin = Math.min(start.x, pt.x);
    const xmax = Math.max(start.x, pt.x);
    setBbox([
      ymin,
      xmin,
      Math.max(ymin + 6, ymax),
      Math.max(xmin + 6, xmax),
    ]);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    dragStateRef.current = null;
  };

  const cropPixelSize = activeCanvas
    ? {
        w: Math.max(1, Math.round(((bbox[3] - bbox[1]) / 1000) * activeCanvas.width)),
        h: Math.max(1, Math.round(((bbox[2] - bbox[0]) / 1000) * activeCanvas.height)),
      }
    : null;

  const baseDisplayWidth = activeCanvas
    ? Math.min(920, Math.max(420, activeCanvas.width))
    : 760;
  const stageDisplayWidth = Math.round((baseDisplayWidth * zoomPercent) / 100);

  const handleApply = async () => {
    if (!activeCanvas) {
      setErrorMsg('Chưa có trang đề hoặc ảnh để cắt. Hãy dán ảnh bằng Ctrl+V hoặc chọn tệp ảnh.');
      return;
    }
    const finalBbox = clampValidBbox(bbox);
    if (finalBbox[2] - finalBbox[0] < 12 || finalBbox[3] - finalBbox[1] < 12) {
      setErrorMsg('Vùng chọn quá nhỏ. Hãy kéo chuột khoanh rộng hơn quanh hình vẽ.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const croppedFile = await cropFigureFromCanvas(
        activeCanvas,
        finalBbox,
        'manual-figure-crop.png',
        { cleanEdges }
      );
      if (!croppedFile) {
        throw new Error('Không thể xuất ảnh từ vùng đã khoanh.');
      }
      const url = await uploadOrInlineCroppedFile(croppedFile);
      const isFromSourcePage = !customCanvas && Boolean(selectedSourcePage);
      onApply({
        figure_url: url,
        figure_svg: undefined,
        ...(isFromSourcePage && selectedSourcePage
          ? {
              figure_page: selectedSourcePage.pageNumber,
              figure_bbox: finalBbox,
            }
          : {}),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi lưu ảnh vừa cắt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4">
      <div className="flex max-h-[95vh] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <Crop className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Cắt lại / Sửa ảnh — {questionLabel}
              </h3>
              <p className="text-xs text-slate-600">
                Kéo bên ngoài để khoanh khung mới, kéo bên trong để di chuyển khung, hoặc nhấn{' '}
                <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">
                  Ctrl+V
                </kbd>{' '}
                để dán ảnh chụp màn hình.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            title="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto">
            {sourcePages.length > 0 && (
              <>
                <span className="font-semibold text-slate-600 mr-1">Trang gốc:</span>
                {sourcePages.map((p) => {
                  const active = !customCanvas && selectedSourcePage?.pageNumber === p.pageNumber;
                  return (
                    <button
                      key={p.pageNumber}
                      type="button"
                      onClick={() => {
                        setCustomCanvas(null);
                        setCustomLabel('');
                        setPasteNotice(null);
                        setSelectedPageNum(p.pageNumber);
                      }}
                      className={`rounded-lg px-2.5 py-1 font-semibold border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {p.sourcePageNumber && p.sourcePageNumber !== p.pageNumber
                        ? `Trang ${p.pageNumber} (PDF tr. ${p.sourcePageNumber})`
                        : `Trang ${p.pageNumber}`}
                    </button>
                  );
                })}
              </>
            )}

            {currentFigureSvg && currentFigureSvg.trim() && (sourcePages.length > 0 || currentFigureUrl) && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  void decodeSvgMarkupToCanvas(currentFigureSvg)
                    .then((canvas) => {
                      setCustomCanvas(canvas);
                      setCustomLabel('Hình SVG minh họa hiện tại');
                      setBbox([0, 0, 1000, 1000]);
                      setPasteNotice(null);
                    })
                    .catch(() => {
                      setErrorMsg('Không thể chuyển hình SVG hiện tại sang khung cắt.');
                    });
                }}
                className="rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1 font-semibold text-violet-700 hover:bg-violet-100"
              >
                Cắt trên hình SVG hiện tại
              </button>
            )}

            {customCanvas && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-800">
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>{customLabel}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCanvas && (
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.max(60, z - 20))}
                  className="rounded p-1 text-slate-600 hover:bg-white"
                  title="Thu nhỏ trang"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-mono font-semibold text-slate-700">
                  {zoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.min(250, z + 25))}
                  className="rounded p-1 text-slate-600 hover:bg-white"
                  title="Phóng to để khoanh chuẩn từng pixel"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {activeCanvas && (
              <>
                <button
                  type="button"
                  onClick={handleAutoBalanceBbox}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                  title="Tự cân vùng cắt vừa khít hình vẽ & chừa lề trắng cân đối"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Tự cân viền</span>
                </button>
                <button
                  type="button"
                  onClick={() => nudgeEdge('all', 10)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  title="Nới rộng đều 4 cạnh để không mất nét mũi tên/chữ rìa"
                >
                  Nới +10
                </button>
                <button
                  type="button"
                  onClick={() => nudgeEdge('all', -8)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  title="Thu gọn đều 4 cạnh"
                >
                  Thu -8
                </button>
                <button
                  type="button"
                  onClick={() => setBbox([0, 0, 1000, 1000])}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  title="Chọn toàn bộ khung ảnh"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Chọn cả ảnh</span>
                </button>
              </>
            )}

            <label className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Chọn file ảnh</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleLoadFileIntoStage(f, false);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Notices */}
        {(pasteNotice || errorMsg || fallbackError) && (
          <div className="px-4 pt-2.5 space-y-1.5">
            {pasteNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {pasteNotice}
              </div>
            )}
            {(errorMsg || fallbackError) && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMsg || fallbackError}
              </div>
            )}
          </div>
        )}

        {/* Interactive Crop Stage + Live Cropped Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <div className="lg:col-span-8 overflow-auto bg-slate-900 p-4 flex justify-center items-start min-h-[320px]">
            {activeCanvas ? (
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ width: zoomPercent === 100 ? '100%' : `${stageDisplayWidth}px`, maxWidth: zoomPercent === 100 ? `${stageDisplayWidth}px` : 'none' }}
                className="relative inline-block overflow-hidden rounded-lg bg-white shadow-xl select-none touch-none cursor-crosshair"
              >
                <canvas
                  ref={stageCanvasRef}
                  className="block w-full h-auto pointer-events-none"
                />

                {/* Khung cắt tương tác kèm làm tối vùng bên ngoài */}
                <div
                  style={{
                    top: `${bbox[0] / 10}%`,
                    left: `${bbox[1] / 10}%`,
                    width: `${(bbox[3] - bbox[1]) / 10}%`,
                    height: `${(bbox[2] - bbox[0]) / 10}%`,
                    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.56)',
                  }}
                  className="pointer-events-none absolute border-2 border-blue-500 ring-1 ring-white/90"
                >
                  {cropPixelSize && (
                    <span className="absolute -top-6 left-0 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white shadow whitespace-nowrap">
                      {cropPixelSize.w} × {cropPixelSize.h} px
                    </span>
                  )}
                </div>
              </div>
            ) : loadingPageCanvas ? (
              <div className="my-auto flex flex-col items-center gap-3 text-slate-200">
                <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
                <p className="text-sm font-semibold">
                  Đang nạp ảnh gốc trang {selectedSourcePage?.pageNumber || ''}...
                </p>
              </div>
            ) : (
              <div className="my-auto max-w-md rounded-2xl border-2 border-dashed border-slate-600 bg-slate-800/70 p-8 text-center text-slate-200 space-y-3">
                <ClipboardPaste className="h-10 w-10 text-blue-400 mx-auto" />
                <p className="text-sm font-bold">
                  Dán ảnh chụp màn hình bằng Ctrl+V hoặc chọn ảnh từ máy
                </p>
                <p className="text-xs text-slate-400">
                  Đề này được mở từ ngân hàng đề đã lưu hoặc file Word nên không có sẵn các trang PDF gốc. Bạn chỉ cần chụp màn hình hình vẽ và nhấn Ctrl+V ngay tại đây!
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50 p-4 overflow-y-auto flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Xem trước ảnh sau cắt</span>
              {previewSize && (
                <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-600">
                  {previewSize.w} × {previewSize.h} px
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[180px] rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-center shadow-inner">
              {activeCanvas ? (
                <canvas
                  ref={previewCanvasRef}
                  className="max-w-full max-h-[300px] w-auto h-auto object-contain rounded"
                />
              ) : (
                <span className="text-xs text-slate-400 text-center">
                  Chưa có dữ liệu ảnh để xem trước
                </span>
              )}
            </div>

            {activeCanvas && (
              <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
                <p className="text-[11px] font-semibold text-slate-700">
                  Tinh chỉnh từng mép vùng cắt (nếu thiếu mũi tên / chữ rìa):
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="font-medium text-slate-600">Trên</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => nudgeEdge('top', 6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Mở rộng lên trên">+</button>
                      <button type="button" onClick={() => nudgeEdge('top', -6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Thu gọn mép trên">-</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="font-medium text-slate-600">Dưới</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => nudgeEdge('bottom', 6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Mở rộng xuống dưới">+</button>
                      <button type="button" onClick={() => nudgeEdge('bottom', -6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Thu gọn mép dưới">-</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="font-medium text-slate-600">Trái</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => nudgeEdge('left', 6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Mở rộng sang trái">+</button>
                      <button type="button" onClick={() => nudgeEdge('left', -6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Thu gọn mép trái">-</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="font-medium text-slate-600">Phải</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => nudgeEdge('right', 6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Mở rộng sang phải">+</button>
                      <button type="button" onClick={() => nudgeEdge('right', -6)} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold hover:bg-slate-200" title="Thu gọn mép phải">-</button>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  Mẹo: Kéo bên trong khung để dời vị trí; giữ <kbd className="rounded border border-slate-300 px-1 font-mono">Alt</kbd> + kéo để vẽ lại từ đầu.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cleanEdges}
              onChange={(e) => setCleanEdges(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="inline-flex items-center gap-1 font-medium">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Tự động tẩy chữ thừa sát rìa ngoài sau khi cắt
            </span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={saving || !activeCanvas}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>{saving ? 'Đang lưu ảnh...' : 'Lưu đè ảnh ngay'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
