import type { ParsedExamData } from './types';
import { cleanEdgeArtifactsOnCanvas, refineFigureBboxOnCanvas } from './figureCleanup';
import {
  hasQuestionTable,
  mentionsStandaloneVisualFigure,
} from './questionContent';

export interface RenderedExamPage {
  pageNumber: number; // 1-indexed
  hiResCanvas: HTMLCanvasElement;
  uploadFile: File;
  extractedText?: string;
  hasTextLayer?: boolean;
  sourceName?: string;
}

/**
 * Chuẩn hóa và kẹp tọa độ khung bao [ymin, xmin, ymax, xmax] trong thang 0..1000,
 * mặc định chừa lề an toàn 10 đơn vị (~1%) để không cắt mất mũi tên, nhãn trục hoặc chữ ở viền BBT.
 */
export function normalizeFigureBbox(
  rawBbox?: number[] | null,
  safetyPad = 10
): [number, number, number, number] | null {
  if (!Array.isArray(rawBbox) || rawBbox.length !== 4) return null;
  const nums = rawBbox.map((v) => Number(v));
  if (nums.some((v) => !Number.isFinite(v))) return null;

  let [ymin, xmin, ymax, xmax] = nums;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];

  const rawHeight = ymax - ymin;
  const rawWidth = xmax - xmin;
  if (rawHeight < 12 || rawWidth < 12) return null;

  const clampedYmin = Math.max(0, Math.min(1000, ymin - safetyPad));
  const clampedXmin = Math.max(0, Math.min(1000, xmin - safetyPad));
  const clampedYmax = Math.max(0, Math.min(1000, ymax + safetyPad));
  const clampedXmax = Math.max(0, Math.min(1000, xmax + safetyPad));

  if (clampedYmax - clampedYmin < 12 || clampedXmax - clampedXmin < 12) {
    return null;
  }

  return [
    Math.round(clampedYmin),
    Math.round(clampedXmin),
    Math.round(clampedYmax),
    Math.round(clampedXmax),
  ];
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Không thể xuất ảnh từ Canvas.'));
        }
      },
      mimeType,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc Data URL từ ảnh cắt.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc FileReader.'));
    reader.readAsDataURL(blob);
  });
}

async function encodeCanvasForUpload(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
  maxWidth: number,
  quality: number
): Promise<File> {
  let targetCanvas = sourceCanvas;
  if (sourceCanvas.width > maxWidth) {
    const ratio = maxWidth / sourceCanvas.width;
    const resized = document.createElement('canvas');
    resized.width = Math.round(sourceCanvas.width * ratio);
    resized.height = Math.round(sourceCanvas.height * ratio);
    const ctx = resized.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, resized.width, resized.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceCanvas, 0, 0, resized.width, resized.height);
      targetCanvas = resized;
    }
  }
  const blob = await canvasToBlob(targetCanvas, 'image/jpeg', quality);
  return new File([blob], filename, { type: 'image/jpeg' });
}

async function extractOrderedPdfPageText(page: {
  getTextContent: () => Promise<{ items: unknown[] }>;
}): Promise<string> {
  try {
    const tc = await page.getTextContent();
    const lines: string[] = [];
    let currentLine: string[] = [];
    let lastY: number | null = null;

    for (const rawItem of tc.items || []) {
      const item = rawItem as {
        str?: string;
        transform?: number[];
        hasEOL?: boolean;
      };
      if (typeof item?.str !== 'string') continue;
      const y =
        Array.isArray(item.transform) && item.transform.length >= 6
          ? Number(item.transform[5])
          : null;

      if (
        lastY !== null &&
        y !== null &&
        Math.abs(y - lastY) > 4 &&
        currentLine.length > 0
      ) {
        lines.push(currentLine.join(' ').replace(/\s{2,}/g, ' ').trim());
        currentLine = [];
      }

      if (item.str.trim()) {
        currentLine.push(item.str.trim());
      }
      if (item.hasEOL && currentLine.length > 0) {
        lines.push(currentLine.join(' ').replace(/\s{2,}/g, ' ').trim());
        currentLine = [];
      }
      if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.join(' ').replace(/\s{2,}/g, ' ').trim());
    }

    return lines.filter(Boolean).join('\n').trim();
  } catch {
    return '';
  }
}

export function extractTrailingAnswerKeyHint(pages: RenderedExamPage[]): string {
  const texts = pages
    .map((p) => (p.extractedText ? `[Trang ${p.pageNumber}]\n${p.extractedText}` : ''))
    .filter(Boolean);
  if (texts.length === 0) return '';

  const combined = texts.join('\n\n');
  const keyMatch = combined.match(
    /(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:VÀ|&)?\s*HƯỚNG\s*DẪN|HƯỚNG\s*DẪN\s*CHẤM)[\s\S]*/i
  );
  if (keyMatch && keyMatch[0].trim().length >= 20) {
    return keyMatch[0].trim().slice(0, 3200);
  }

  // Fallback nhẹ: trích đoạn cuối cùng nếu trang cuối có nhiều chữ
  const lastText = pages[pages.length - 1]?.extractedText?.trim() || '';
  if (lastText && /(?:\b[1-9]\d?\s*[.:-]?\s*[A-D]\b|đúng|sai|đáp\s*số)/i.test(lastText)) {
    return lastText.slice(-2200);
  }
  return '';
}

/**
 * Đọc lớp văn bản PDF (nếu có) và render các trang PDF sang Canvas độ phân giải cao
 * (giữ hiResCanvas cục bộ để cắt hình, đóng gói ảnh cỡ vừa gọn nhẹ gửi API tránh timeout).
 */
export async function renderPdfToPages(
  pdfFile: File,
  onProgress?: (msg: string) => void,
  startPageNumber = 1
): Promise<RenderedExamPage[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pageCount = Math.min(pdf.numPages, 16);
  const pages: RenderedExamPage[] = [];

  for (let i = 1; i <= pageCount; i += 1) {
    const globalPageNumber = startPageNumber + i - 1;
    onProgress?.(`Đang đọc & xử lý trang PDF ${i}/${pageCount} (${pdfFile.name})...`);
    const page = await pdf.getPage(i);
    const extractedText = await extractOrderedPdfPageText(page);
    const hasTextLayer = extractedText.replace(/\s+/g, '').length >= 40;

    const baseViewport = page.getViewport({ scale: 1.0 });
    // Giữ Canvas gốc độ phân giải cao (tới ~2400px ngang) để khi cắt hình đồ thị/BBT sắc nét không vỡ nét
    const hiResScale = Math.max(2.5, Math.min(3.4, 2400 / Math.max(1, baseViewport.width)));
    const hiResViewport = page.getViewport({ scale: hiResScale });

    const hiResCanvas = document.createElement('canvas');
    hiResCanvas.width = Math.round(hiResViewport.width);
    hiResCanvas.height = Math.round(hiResViewport.height);

    const ctx = hiResCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, hiResCanvas.width, hiResCanvas.height);

    await page.render({ canvasContext: ctx, viewport: hiResViewport }).promise;

    // Đóng gói ảnh cỡ vừa gọn nhẹ (1280px, JPEG 0.80 -> đọc rõ nhãn trục & công thức nhỏ) tránh nghẽn GEMINI_TIMEOUT
    const uploadFile = await encodeCanvasForUpload(
      hiResCanvas,
      `page-${globalPageNumber}.jpg`,
      1280,
      0.8
    );
    pages.push({
      pageNumber: globalPageNumber,
      hiResCanvas,
      uploadFile,
      extractedText,
      hasTextLayer,
      sourceName: pdfFile.name,
    });
  }

  return pages;
}

/**
 * Nén nhẹ danh sách ảnh trang (giữ nguyên hiResCanvas gốc để cắt hình sắc nét)
 * sao cho tổng dung lượng gửi lên Vercel luôn nằm gọn dưới ngưỡng giới hạn (~3.8 MB).
 */
export async function fitRenderedPagesIntoBudget(
  pages: RenderedExamPage[],
  maxTotalBytes = 3.7 * 1024 * 1024
): Promise<RenderedExamPage[]> {
  if (pages.length === 0) return pages;
  const totalSize = () => pages.reduce((sum, p) => sum + p.uploadFile.size, 0);
  if (totalSize() <= maxTotalBytes) return pages;

  const tiers = [
    { maxWidth: 1400, quality: 0.78 },
    { maxWidth: 1150, quality: 0.68 },
    { maxWidth: 960, quality: 0.56 },
  ];

  for (const tier of tiers) {
    for (let i = 0; i < pages.length; i += 1) {
      pages[i].uploadFile = await encodeCanvasForUpload(
        pages[i].hiResCanvas,
        `page-${pages[i].pageNumber}.jpg`,
        tier.maxWidth,
        tier.quality
      );
    }
    if (totalSize() <= maxTotalBytes) {
      return pages;
    }
  }

  if (totalSize() > 4.25 * 1024 * 1024) {
    throw new Error(
      `Tổng dung lượng sau nén (${(totalSize() / (1024 * 1024)).toFixed(1)} MB) vượt quá giới hạn tải lên 4.25 MB của Vercel. Vui lòng giảm bớt số trang trong 1 lượt (khuyên dùng tối đa 8–10 trang/ảnh).`
    );
  }
  return pages;
}

/**
 * Đọc ảnh đề thi gốc vào Canvas độ phân giải nguyên bản để cắt hình minh họa chuẩn xác.
 */
export async function renderImageFileToPage(
  imageFile: File,
  pageNumber = 1
): Promise<RenderedExamPage[]> {
  const objectUrl = URL.createObjectURL(imageFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh đề thi.'));
      el.src = objectUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const hiResCanvas = document.createElement('canvas');
    hiResCanvas.width = w;
    hiResCanvas.height = h;
    const ctx = hiResCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const uploadFile =
      imageFile.size <= 750 * 1024 && w <= 1350
        ? new File([imageFile], `page-${pageNumber}.jpg`, { type: imageFile.type || 'image/jpeg' })
        : await encodeCanvasForUpload(hiResCanvas, `page-${pageNumber}.jpg`, 1350, 0.8);

    return [{ pageNumber, hiResCanvas, uploadFile, sourceName: imageFile.name }];
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Cắt trực tiếp vùng ảnh [ymin, xmin, ymax, xmax] từ Canvas trang độ phân giải cao.
 * Tùy chọn `cleanEdges` tự động tẩy chữ thừa rời rạc ở dải lề ngoài cùng (trên/dưới/trái).
 */
export function renderCroppedFigureCanvas(
  hiResCanvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
  options?: { cleanEdges?: boolean; peerBboxes?: Array<[number, number, number, number]>; autoRefine?: boolean }
): HTMLCanvasElement | null {
  const effectiveBbox = options?.autoRefine
    ? refineFigureBboxOnCanvas(hiResCanvas, bbox, options?.peerBboxes || [])
    : bbox;
  const [ymin, xmin, ymax, xmax] = effectiveBbox;
  const sx = Math.max(0, Math.floor((xmin / 1000) * hiResCanvas.width));
  const sy = Math.max(0, Math.floor((ymin / 1000) * hiResCanvas.height));
  const ex = Math.min(hiResCanvas.width, Math.ceil((xmax / 1000) * hiResCanvas.width));
  const ey = Math.min(hiResCanvas.height, Math.ceil((ymax / 1000) * hiResCanvas.height));

  const sw = ex - sx;
  const sh = ey - sy;
  if (sw < 12 || sh < 12) return null;

  let cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;

  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(hiResCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  if (options?.cleanEdges) {
    cropCanvas = cleanEdgeArtifactsOnCanvas(cropCanvas);
  }
  return cropCanvas;
}

export async function cropFigureFromCanvas(
  hiResCanvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
  outputName = 'crop.png',
  options?: { cleanEdges?: boolean; peerBboxes?: Array<[number, number, number, number]>; autoRefine?: boolean }
): Promise<File | null> {
  const cropCanvas = renderCroppedFigureCanvas(hiResCanvas, bbox, options);
  if (!cropCanvas) return null;

  let blob = await canvasToBlob(cropCanvas, 'image/png');
  let mime = 'image/png';
  if (blob.size > 2.4 * 1024 * 1024) {
    blob = await canvasToBlob(cropCanvas, 'image/jpeg', 0.94);
    mime = 'image/jpeg';
  }
  return new File([blob], outputName, { type: mime });
}

export async function uploadOrInlineCroppedFile(file: File): Promise<string> {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/upload-question-figure', {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      const data = (await res.json()) as { url?: string };
      if (data.url) return data.url;
    }
  } catch (err) {
    console.warn('Upload ảnh cắt thất bại, fallback Data URL:', err);
  }
  return blobToDataUrl(file);
}

/**
 * Tự động cắt toàn bộ hình minh họa theo tọa độ Gemini trả về từ ảnh trang PDF/Ảnh gốc độ phân giải cao.
 */
export async function attachCroppedFiguresFromPages(
  exam: ParsedExamData,
  pages: RenderedExamPage[],
  onProgress?: (msg: string) => void
): Promise<ParsedExamData> {
  if (pages.length === 0) return exam;

  type CropTarget = {
    question_number?: number;
    prompt?: string;
    figure_url?: string;
    figure_svg?: string;
    figure_handwritten?: boolean;
    figure_original_url?: string;
    figure_page?: number;
    figure_bbox?: number[];
  };

  const hasDuplicateTableOnly = (q: CropTarget) =>
    hasQuestionTable(q.prompt) && !mentionsStandaloneVisualFigure(q.prompt);

  const needsCrop = (q: CropTarget) =>
    !hasDuplicateTableOnly(q) &&
    Array.isArray(q.figure_bbox) &&
    q.figure_bbox.length === 4 &&
    (q.figure_handwritten ? !q.figure_original_url && !q.figure_url : !q.figure_url);

  const targets: CropTarget[] = [
    ...exam.multiple_choice,
    ...exam.true_false,
    ...exam.short_answer,
    ...exam.essay,
  ].filter(needsCrop);

  if (targets.length === 0) return exam;

  onProgress?.(`Đang cắt ${targets.length} hình minh họa sắc nét từ trang đề gốc...`);

  // Thu thập tọa độ tất cả các hình trên cùng một trang để kẹp ranh giới, không cho vùng đệm lẹm sang câu bên cạnh
  const resolvePageNumber = (q: CropTarget): number => {
    const p = q.figure_page && q.figure_page >= 1 ? pages[q.figure_page - 1] : pages.length === 1 ? pages[0] : null;
    return p ? p.pageNumber : 0;
  };
  const pageRawBoxes = new Map<number, Array<{ ref: CropTarget; box: [number, number, number, number] }>>();
  for (const t of targets) {
    const rawBox = normalizeFigureBbox(t.figure_bbox, 0);
    const pNum = resolvePageNumber(t);
    if (rawBox && pNum > 0) {
      const list = pageRawBoxes.get(pNum) || [];
      list.push({ ref: t, box: rawBox });
      pageRawBoxes.set(pNum, list);
    }
  }

  const cropOne = async <T extends CropTarget>(q: T, prefix: string): Promise<T> => {
    if (!needsCrop(q)) return q;
    const rawNormalized = normalizeFigureBbox(q.figure_bbox, 0);
    if (!rawNormalized) return q;

    const pageObj =
      (q.figure_page && q.figure_page >= 1 ? pages[q.figure_page - 1] : null) ||
      (pages.length === 1 ? pages[0] : null);
    if (!pageObj) return q;

    const peersOnPage = (pageRawBoxes.get(pageObj.pageNumber) || [])
      .filter((entry) => entry.ref !== (q as CropTarget))
      .map((entry) => entry.box);

    const refinedBbox = refineFigureBboxOnCanvas(
      pageObj.hiResCanvas,
      rawNormalized,
      peersOnPage
    );

    const croppedFile = await cropFigureFromCanvas(
      pageObj.hiResCanvas,
      refinedBbox,
      `${prefix}-q${q.question_number || 1}.png`,
      { cleanEdges: true }
    );
    if (!croppedFile) return q;

    const url = await uploadOrInlineCroppedFile(croppedFile);
    // Nếu hình vẽ tay đã được dựng lại sang SVG chuẩn SGK: giữ ảnh gốc trong figure_original_url
    // để xem trước/đối chiếu trên web, KHÔNG gán figure_url nhằm đảm bảo file Word (.docx) chỉ dùng hình chuẩn SGK.
    const hasRedrawnSgk = Boolean(q.figure_handwritten && q.figure_svg);
    return {
      ...q,
      ...(hasRedrawnSgk ? { figure_original_url: url } : { figure_url: url, ...(q.figure_handwritten ? { figure_original_url: url } : {}) }),
      figure_bbox: refinedBbox,
      figure_page: pageObj.pageNumber,
    };
  };

  const [multiple_choice, true_false, short_answer, essay] = await Promise.all([
    Promise.all(exam.multiple_choice.map((q) => cropOne(q, 'mc'))),
    Promise.all(exam.true_false.map((q) => cropOne(q, 'tf'))),
    Promise.all(exam.short_answer.map((q) => cropOne(q, 'sa'))),
    Promise.all(exam.essay.map((q) => cropOne(q, 'es'))),
  ]);

  return {
    ...exam,
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}
