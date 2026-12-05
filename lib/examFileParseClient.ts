'use client';

import {
  attachCroppedFiguresFromPages,
  fitRenderedPagesIntoBudget,
  openPdfDocumentForStreaming,
  releaseRenderedPageMemory,
  renderImageFileToPage,
  type PdfStreamingDocumentHandle,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import type { DocumentSourceHint, ExamParseMode, ParsedExamData } from '@/lib/types';

export interface QueuedExamFile {
  id: string;
  file: File;
  name: string;
  size: number;
  ext: string;
  kind: 'image' | 'pdf' | 'docx' | 'invalid';
  previewUrl?: string;
  error?: string;
}

export interface ExamFileParseSummary {
  fileCount: number;
  totalCount: number;
  handwrittenRebuiltCount: number;
  printedOriginalFigureCount: number;
  skippedDeepSolve: boolean;
  modelUsed: string;
  mode: ExamParseMode;
  processedFiles: string[];
  warnings: string[];
}

export interface ExamFileParseProgress {
  currentPage: number;
  totalPages: number;
  percent: number;
  message: string;
}

export function formatUploadFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) {
    return `${Math.max(0, Math.round(bytes))} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function classifyExamUploadFile(rawFile: File): QueuedExamFile {
  const ext = (rawFile.name.split('.').pop() || '').toLowerCase();
  const isPdf = ext === 'pdf' || rawFile.type === 'application/pdf';
  const isDocx =
    ext === 'docx' ||
    rawFile.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isImage =
    ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ||
    (rawFile.type.startsWith('image/') && !rawFile.type.includes('svg'));

  let kind: QueuedExamFile['kind'] = 'invalid';
  let error: string | undefined;

  if (isImage) kind = 'image';
  else if (isPdf) kind = 'pdf';
  else if (isDocx) kind = 'docx';

  if (rawFile.size === 0) {
    error = 'Tệp bị rỗng (0 B).';
  } else if (kind === 'invalid') {
    error = 'Định dạng chưa hỗ trợ (chỉ nhận .pdf, .docx, .jpg, .jpeg, .png, .webp).';
  } else if (kind === 'docx' && rawFile.size > 4.4 * 1024 * 1024) {
    error = 'File Word vượt quá 4.4 MB (giới hạn Vercel). Nên nén ảnh hoặc tách/xuất PDF.';
  } else if (kind === 'pdf' && rawFile.size > 45 * 1024 * 1024) {
    error = 'File PDF vượt quá 45 MB.';
  }

  const previewUrl =
    kind === 'image' && !error ? URL.createObjectURL(rawFile) : undefined;

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file: rawFile,
    name: rawFile.name,
    size: rawFile.size,
    ext,
    kind,
    previewUrl,
    error,
  };
}

type SliceManifestItem = {
  order: number;
  name: string;
  kind: 'image' | 'pdf' | 'docx';
  pageStart?: number;
  pageEnd?: number;
  docxIndex?: number;
};

function buildRelativeSliceManifest(
  slice: RenderedExamPage[],
  fallbackName: string
): SliceManifestItem[] {
  const out: SliceManifestItem[] = [];
  for (let idx = 0; idx < slice.length; idx += 1) {
    const name = slice[idx].sourceName || fallbackName;
    const isPdf = /\.pdf$/i.test(name);
    const localPage = idx + 1;
    const prev = out[out.length - 1];
    if (prev && prev.name === name && prev.pageEnd === localPage - 1) {
      prev.pageEnd = localPage;
    } else {
      out.push({
        order: out.length + 1,
        name,
        kind: isPdf ? 'pdf' : 'image',
        pageStart: localPage,
        pageEnd: localPage,
      });
    }
  }
  return out;
}

function shiftSliceFigures(
  exam: ParsedExamData,
  offsetZeroBased: number,
  sliceLen: number
): ParsedExamData {
  const shiftItem = <T extends { figure_page?: number; figure_bbox?: number[] }>(q: T): T => {
    if (!Array.isArray(q.figure_bbox) || q.figure_bbox.length !== 4) return q;
    const rawPage = Number(q.figure_page) || 0;
    const localPage =
      rawPage >= 1 && rawPage <= sliceLen ? rawPage : sliceLen === 1 ? 1 : 0;
    return localPage > 0 ? { ...q, figure_page: offsetZeroBased + localPage } : q;
  };
  return {
    ...exam,
    multiple_choice: exam.multiple_choice.map(shiftItem),
    true_false: exam.true_false.map(shiftItem),
    short_answer: exam.short_answer.map(shiftItem),
    essay: exam.essay.map(shiftItem),
  };
}

type ChunkQuestionBase = {
  question_number: number;
  answer_source?: string;
  prompt: string;
};

function mergeExamPartItems<T extends ChunkQuestionBase>(
  lists: T[][],
  allowSameNumberDedup: boolean
): T[] {
  const byNum = new Map<number, T>();
  const ordered: T[] = [];
  const normHead = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 36).toLowerCase();

  for (const list of lists) {
    for (const item of list) {
      const qNum = Number(item.question_number);
      const existing = Number.isFinite(qNum) && qNum > 0 ? byNum.get(qNum) : undefined;
      const itemHead = normHead(item.prompt);
      const existingHead = existing ? normHead(existing.prompt) : '';
      const canDedup =
        Boolean(existing) &&
        (existingHead === itemHead ||
          (allowSameNumberDedup &&
            (existingHead.length < 18 || itemHead.length < 18)));
      if (!canDedup || !existing) {
        if (Number.isFinite(qNum) && qNum > 0 && !existing) {
          byNum.set(qNum, item);
        }
        ordered.push(item);
      } else {
        const shouldReplace =
          (existing.answer_source !== 'file' && item.answer_source === 'file') ||
          (item.answer_source === existing.answer_source &&
            item.prompt.trim().length > existing.prompt.trim().length);
        if (shouldReplace) {
          byNum.set(qNum, item);
          const idx = ordered.indexOf(existing);
          if (idx >= 0) ordered[idx] = item;
        }
      }
    }
  }

  return ordered.map((item, idx) => ({ ...item, question_number: idx + 1 }));
}

function mergeParsedExamChunks(
  chunks: ParsedExamData[],
  fallbackSubject: string,
  allowSameNumberDedup: boolean
): ParsedExamData {
  const first = chunks[0];
  return {
    title: first.title || 'Đề thi',
    description: first.description || '',
    subject: first.subject || fallbackSubject,
    parse_mode: first.parse_mode,
    model_used:
      Array.from(new Set(chunks.map((c) => c.model_used).filter(Boolean))).join(' / ') ||
      'gemini-2.5-flash',
    skipped_deep_solve: chunks.every((c) => c.skipped_deep_solve !== false),
    multiple_choice: mergeExamPartItems(
      chunks.map((c) => c.multiple_choice || []),
      allowSameNumberDedup
    ),
    true_false: mergeExamPartItems(
      chunks.map((c) => c.true_false || []),
      allowSameNumberDedup
    ),
    short_answer: mergeExamPartItems(
      chunks.map((c) => c.short_answer || []),
      allowSameNumberDedup
    ),
    essay: mergeExamPartItems(
      chunks.map((c) => c.essay || []),
      allowSameNumberDedup
    ),
  };
}

interface ParseApiPayload {
  exam?: ParsedExamData;
  error?: string;
  code?: string;
  modelUsed?: string;
  skippedDeepSolve?: boolean;
  processedFiles?: string[];
  warnings?: string[];
}

function buildExamSummarySnapshot(params: {
  exam: ParsedExamData;
  chunkPayloads: Array<{ payload: ParseApiPayload; exam: ParsedExamData }>;
  warnings: string[];
  fallbackFileNames: string[];
  parseMode: ExamParseMode;
}): ExamFileParseSummary {
  const { exam, chunkPayloads, warnings, fallbackFileNames, parseMode } = params;
  const allQs = [
    ...exam.multiple_choice,
    ...exam.true_false,
    ...exam.short_answer,
    ...exam.essay,
  ];
  const fileCount = allQs.filter((q) => q.answer_source === 'file').length;
  const handwrittenRebuiltCount = allQs.filter((q) =>
    Boolean(q.figure_handwritten && q.figure_svg && !q.figure_url)
  ).length;
  const printedOriginalFigureCount = allQs.filter((q) =>
    Boolean(!q.figure_handwritten && q.figure_url)
  ).length;
  const mergedWarnings = Array.from(
    new Set([...warnings, ...chunkPayloads.flatMap((c) => c.payload.warnings || [])])
  );
  const chunkProcessedNames = Array.from(
    new Set(chunkPayloads.flatMap((c) => c.payload.processedFiles || []))
  );
  const processedNames =
    chunkProcessedNames.length > 0 ? chunkProcessedNames : fallbackFileNames;
  const usedModels = Array.from(
    new Set(
      chunkPayloads
        .map((c) => c.payload.modelUsed || c.exam.model_used)
        .filter((v): v is string => Boolean(v))
    )
  );

  return {
    fileCount,
    totalCount: allQs.length,
    handwrittenRebuiltCount,
    printedOriginalFigureCount,
    skippedDeepSolve: chunkPayloads.every((c) =>
      Boolean(c.payload.skippedDeepSolve ?? c.exam.skipped_deep_solve)
    ),
    modelUsed: usedModels.join(' / ') || 'gemini-2.5-flash',
    mode: parseMode,
    processedFiles: processedNames,
    warnings: mergedWarnings,
  };
}

export async function runQueuedExamFilesParse(params: {
  queuedFiles: QueuedExamFile[];
  subject: string;
  parseMode: ExamParseMode;
  documentSourceHint?: DocumentSourceHint;
  skipMissingSolve?: boolean;
  savedKey?: string;
  onStatus?: (status: string) => void;
  onProgress?: (progress: ExamFileParseProgress) => void;
  onPartialExam?: (partial: {
    exam: ParsedExamData;
    summary: ExamFileParseSummary;
  }) => void;
  onNeedGeminiKey?: (message?: string) => void;
}): Promise<{
  exam: ParsedExamData;
  sourcePages: RenderedExamPage[];
  summary: ExamFileParseSummary;
}> {
  const {
    queuedFiles,
    subject,
    parseMode,
    documentSourceHint = 'auto',
    skipMissingSolve = false,
    savedKey = '',
    onStatus,
    onProgress,
    onPartialExam,
    onNeedGeminiKey,
  } = params;

  if (queuedFiles.length === 0) {
    throw new Error('Vui lòng chọn hoặc kéo thả ít nhất 1 file PDF, ảnh hoặc bài viết tay.');
  }

  onStatus?.(`Đang chuẩn bị ${queuedFiles.length} tệp đính kèm...`);

  const warnings: string[] = [];
  const pdfHandles: PdfStreamingDocumentHandle[] = [];
  const trailingHints: string[] = [];
  const docxFiles: File[] = [];
  const docxManifest: SliceManifestItem[] = [];
  const processedSourceNames: string[] = [];

  type VisualSlot =
    | {
        kind: 'pdf';
        handle: PdfStreamingDocumentHandle;
        localPage: number;
        globalPage: number;
        sourceName: string;
      }
    | {
        kind: 'image';
        renderedPage: RenderedExamPage;
        globalPage: number;
        sourceName: string;
      };

  const visualSlots: VisualSlot[] = [];
  let nextVisualPageNum = 1;

  try {
    for (let i = 0; i < queuedFiles.length; i += 1) {
      const item = queuedFiles[i];
      onStatus?.(`Đang kiểm tra tệp ${i + 1}/${queuedFiles.length} (${item.name})...`);

      if (item.error || item.kind === 'invalid') {
        warnings.push(`${item.name}: ${item.error || 'Tệp không hợp lệ.'}`);
        continue;
      }

      try {
        if (item.kind === 'pdf') {
          const handle = await openPdfDocumentForStreaming(item.file, (msg) =>
            onStatus?.(`Đang chuẩn bị tệp ${i + 1}/${queuedFiles.length} · ${msg}`)
          );
          pdfHandles.push(handle);
          if (handle.numPages === 0) {
            warnings.push(`${item.name}: không trích xuất được trang PDF nào.`);
            continue;
          }
          if (handle.trailingAnswerKeyHint) {
            trailingHints.push(handle.trailingAnswerKeyHint);
          }
          processedSourceNames.push(item.name);
          for (let localP = 1; localP <= handle.numPages; localP += 1) {
            visualSlots.push({
              kind: 'pdf',
              handle,
              localPage: localP,
              globalPage: nextVisualPageNum,
              sourceName: item.name,
            });
            nextVisualPageNum += 1;
          }
        } else if (item.kind === 'image') {
          const pageNum = nextVisualPageNum;
          const rendered = await renderImageFileToPage(item.file, pageNum);
          if (rendered.length > 0) {
            processedSourceNames.push(item.name);
            visualSlots.push({
              kind: 'image',
              renderedPage: rendered[0],
              globalPage: pageNum,
              sourceName: item.name,
            });
            nextVisualPageNum += 1;
          }
        } else if (item.kind === 'docx') {
          const docxIdx = docxFiles.length;
          docxFiles.push(item.file);
          processedSourceNames.push(item.name);
          docxManifest.push({
            order: docxManifest.length + 1,
            name: item.name,
            kind: 'docx',
            docxIndex: docxIdx,
          });
        }
      } catch (fileErr) {
        warnings.push(
          `${item.name}: ${fileErr instanceof Error ? fileErr.message : 'Lỗi đọc tệp.'}`
        );
      }
    }

    const totalVisualPages = visualSlots.length;
    if (totalVisualPages === 0 && docxManifest.length === 0) {
      throw new Error(
        warnings.length > 0
          ? `Không có tệp hợp lệ nào để xử lý: ${warnings.join(' · ')}`
          : 'Không có tệp hợp lệ nào để xử lý.'
      );
    }

    const docxTotalBytes = docxFiles.reduce((sum, f) => sum + f.size, 0);
    if (docxTotalBytes > 4.2 * 1024 * 1024) {
      throw new Error(
        `Tổng dung lượng các tệp Word (${formatUploadFileSize(docxTotalBytes)}) vượt giới hạn 4.2 MB của Vercel. Vui lòng tách thành các lượt nhỏ hơn.`
      );
    }

    const summaryTitleName =
      processedSourceNames.length === 1
        ? processedSourceNames[0]
        : `${processedSourceNames.length} tệp (${processedSourceNames.slice(0, 2).join(', ')}${
            processedSourceNames.length > 2 ? ', ...' : ''
          })`;

    const trailingAnswerKeyHint = trailingHints.join('\n\n').slice(0, 3200);

    const sendSliceParseRequest = async (opts: {
      slicePages: RenderedExamPage[];
      sliceManifest: SliceManifestItem[];
      sliceDocxFiles: File[];
      chunkLabel?: string;
    }): Promise<ParseApiPayload> => {
      const execFetch = async () => {
        const formData = new FormData();
        formData.append('fileName', summaryTitleName);
        formData.append('parseMode', parseMode);
        formData.append('subject', subject);
        formData.append('documentSourceHint', documentSourceHint);
        if (skipMissingSolve) {
          formData.append('skipMissingSolve', 'true');
        }
        formData.append('manifest', JSON.stringify(opts.sliceManifest));
        if (opts.chunkLabel) {
          formData.append('chunkLabel', opts.chunkLabel);
        }
        if (trailingAnswerKeyHint && parseMode === 'extract_with_answers') {
          formData.append('trailingAnswerKeyText', trailingAnswerKeyHint);
        }

        opts.slicePages.forEach((p) => {
          if (p.uploadFile) {
            formData.append('pages', p.uploadFile);
            formData.append('pageTexts', p.extractedText || '');
          }
        });
        opts.sliceDocxFiles.forEach((docxFile) => {
          formData.append('docxFiles', docxFile);
        });
        if (savedKey) {
          formData.append('geminiApiKey', savedKey);
        }

        const response = await fetch('/api/parse-exam', {
          method: 'POST',
          headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
          body: formData,
        });

        const rawResponseText = await response.text();
        let payload: ParseApiPayload = {};
        try {
          payload = rawResponseText ? (JSON.parse(rawResponseText) as ParseApiPayload) : {};
        } catch {
          const isTimeout =
            response.status === 504 || /timeout|an error occurred/i.test(rawResponseText);
          const err = new Error(
            isTimeout
              ? 'HTTP 504: Máy chủ xử lý quá thời gian (timeout).'
              : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`
          ) as Error & { status?: number };
          err.status = response.status;
          throw err;
        }

        return { response, payload };
      };

      const maxRetries = 3;
      let lastRes: { response: Response; payload: ParseApiPayload } | null = null;
      let lastThrown: unknown = null;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          const res = await execFetch();
          lastRes = res;
          if (res.response.ok && res.payload.exam) {
            return res.payload;
          }

          const errMsg = res.payload.error || '';
          if (
            res.response.status === 400 &&
            (res.payload.code === 'MISSING_TEACHER_GEMINI_KEY' ||
              /gemini api key/i.test(errMsg))
          ) {
            onNeedGeminiKey?.(errMsg);
            throw new Error(sanitizeFriendlyErrorMessage(errMsg));
          }

          const isTransient =
            res.response.status === 429 ||
            res.response.status === 503 ||
            res.response.status === 504 ||
            /429|503|504|unavailable|resource_exhausted|overloaded|high demand|timeout|quá thời gian/i.test(
              errMsg
            );

          if (!isTransient || attempt >= maxRetries) {
            throw new Error(
              sanitizeFriendlyErrorMessage(
                errMsg || `Không thể phân tích tài liệu (HTTP ${res.response.status}).`
              )
            );
          }

          const waitMs = (attempt + 1) * 1400 + Math.round(Math.random() * 450);
          onStatus?.(
            `${opts.chunkLabel ? `${opts.chunkLabel}: ` : ''}AI đang xoay API Key / chuyển model dự phòng gemini-2.5-flash-lite (lần thử ${attempt + 2})...`
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        } catch (err) {
          lastThrown = err;
          const status =
            err && typeof err === 'object' && 'status' in err
              ? Number((err as { status?: unknown }).status)
              : NaN;
          const msg = err instanceof Error ? err.message : String(err || '');
          const isTransient =
            status === 429 ||
            status === 503 ||
            status === 504 ||
            /429|503|504|unavailable|resource_exhausted|overloaded|high demand|timeout|quá thời gian|fetch failed|network/i.test(
              msg
            );
          if (!isTransient || attempt >= maxRetries) {
            throw err;
          }
          const waitMs = (attempt + 1) * 1400 + Math.round(Math.random() * 450);
          onStatus?.(
            `${opts.chunkLabel ? `${opts.chunkLabel}: ` : ''}Đang giãn nhịp & thử lại qua API Key / gemini-2.5-flash-lite...`
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }

      if (lastThrown) throw lastThrown;
      throw new Error(
        sanitizeFriendlyErrorMessage(
          lastRes?.payload.error || 'Không thể phân tích tài liệu.'
        )
      );
    };

    const chunkPayloads: Array<{ payload: ParseApiPayload; exam: ParsedExamData }> = [];
    const allSourcePages: RenderedExamPage[] = [];
    const shouldFreeCanvasPerChunk = totalVisualPages > 8;
    const isSingleSourceDoc = processedSourceNames.length === 1;

    const emitPartialSnapshot = () => {
      if (chunkPayloads.length === 0) return;
      const merged =
        chunkPayloads.length === 1
          ? {
              ...chunkPayloads[0].exam,
              subject: chunkPayloads[0].exam.subject || subject,
            }
          : mergeParsedExamChunks(
              chunkPayloads.map((c) => c.exam),
              subject,
              isSingleSourceDoc
            );
      const summarySnapshot = buildExamSummarySnapshot({
        exam: merged,
        chunkPayloads,
        warnings,
        fallbackFileNames: processedSourceNames,
        parseMode,
      });
      onPartialExam?.({ exam: merged, summary: summarySnapshot });
    };

    // Bước A: Nếu có file Word (.docx) kèm theo, xử lý DOCX gọn trước
    if (docxFiles.length > 0) {
      const docxMsg = `Đang xử lý ${docxFiles.length} tệp Word (.docx) — ưu tiên gemini-2.5-flash...`;
      onStatus?.(docxMsg);
      onProgress?.({
        currentPage: 0,
        totalPages: totalVisualPages,
        percent: totalVisualPages > 0 ? 5 : 50,
        message: docxMsg,
      });
      const docxPayload = await sendSliceParseRequest({
        slicePages: [],
        sliceManifest: docxManifest,
        sliceDocxFiles: docxFiles,
      });
      chunkPayloads.push({ payload: docxPayload, exam: docxPayload.exam! });
      emitPartialSnapshot();
    }

    // Bước B: Render & chuyển đổi tuần tự từng 1–2 trang PDF/Ảnh -> cắt hình ngay -> giải phóng RAM ngay -> ghép nối liên tục
    if (totalVisualPages > 0) {
      const modeDesc =
        parseMode === 'extract_with_answers'
          ? documentSourceHint === 'handwritten'
            ? 'nhận diện viết tay & vẽ hình SGK'
            : 'bảo toàn nội dung & hình gốc'
          : 'tự giải chi tiết';

      // Tài liệu nhiều trang (>12 trang) hoặc chế độ tự giải/viết tay: chạy tuần tự 1 trang/lượt để không quá tải RAM & timeout;
      // Tài liệu ngắn (2–12 trang) chế độ giữ nguyên: có thể gộp tối đa 2 trang/lượt và tự động hạ về 1 trang nếu trang nặng hoặc timeout.
      const defaultChunkSize =
        totalVisualPages === 1 ||
        totalVisualPages > 12 ||
        parseMode === 'extract_and_solve' ||
        documentSourceHint === 'handwritten'
          ? 1
          : 2;

      const materializeSlicePages = async (
        sliceSlots: VisualSlot[]
      ): Promise<RenderedExamPage[]> => {
        const renderedSlice: RenderedExamPage[] = [];
        for (const slot of sliceSlots) {
          if (slot.kind === 'pdf') {
            const pages = await slot.handle.renderPageRange(
              slot.localPage,
              slot.localPage,
              slot.globalPage - slot.localPage
            );
            if (pages[0]) renderedSlice.push(pages[0]);
          } else {
            renderedSlice.push(slot.renderedPage);
          }
        }
        if (renderedSlice.length > 0) {
          await fitRenderedPagesIntoBudget(renderedSlice, 3.65 * 1024 * 1024);
        }
        return renderedSlice;
      };

      const processVisualRange = async (startIdx: number, endExclusive: number) => {
        const sliceSlots = visualSlots.slice(startIdx, endExclusive);
        if (sliceSlots.length === 0) return;

        const firstGlobal = sliceSlots[0].globalPage;
        const lastGlobal = sliceSlots[sliceSlots.length - 1].globalPage;
        const rangeLabel =
          sliceSlots.length > 1
            ? `Trang ${firstGlobal}–${lastGlobal}/${totalVisualPages}`
            : `Trang ${firstGlobal}/${totalVisualPages}`;
        const progressPercent = Math.min(
          99,
          Math.max(1, Math.round((startIdx / totalVisualPages) * 100))
        );
        const renderMsg = `Đang đọc ${rangeLabel}...`;
        onStatus?.(renderMsg);
        onProgress?.({
          currentPage: firstGlobal,
          totalPages: totalVisualPages,
          percent: progressPercent,
          message: renderMsg,
        });

        const slicePages = await materializeSlicePages(sliceSlots);
        allSourcePages.push(...slicePages);

        // Nếu gộp 2 trang mà tổng dung lượng nặng (> 950 KB), tự chia thành từng trang đơn để đảm bảo AI trả về nhanh & chuẩn tọa độ hình
        const sliceUploadBytes = slicePages.reduce(
          (sum, p) => sum + (p.uploadFile?.size || 0),
          0
        );
        if (slicePages.length > 1 && sliceUploadBytes > 950 * 1024) {
          for (let subIdx = 0; subIdx < slicePages.length; subIdx += 1) {
            const singlePage = slicePages[subIdx];
            const singleLabel = `Trang ${singlePage.pageNumber}/${totalVisualPages}`;
            const subMsg = `Đang xử lý ${singleLabel} (${modeDesc} · ưu tiên gemini-2.5-flash)...`;
            onStatus?.(subMsg);
            onProgress?.({
              currentPage: singlePage.pageNumber,
              totalPages: totalVisualPages,
              percent: Math.min(
                99,
                Math.max(1, Math.round(((singlePage.pageNumber - 1) / totalVisualPages) * 100))
              ),
              message: subMsg,
            });
            const subPayload = await sendSliceParseRequest({
              slicePages: [singlePage],
              sliceManifest: buildRelativeSliceManifest([singlePage], summaryTitleName),
              sliceDocxFiles: [],
              chunkLabel: singleLabel,
            });
            const shiftedSub = shiftSliceFigures(
              subPayload.exam!,
              singlePage.pageNumber - 1,
              1
            );
            const croppedSub = await attachCroppedFiguresFromPages(
              shiftedSub,
              [singlePage],
              (cropMsg) => onStatus?.(`${singleLabel}: ${cropMsg}`)
            );
            if (shouldFreeCanvasPerChunk) {
              releaseRenderedPageMemory(singlePage);
            }
            chunkPayloads.push({ payload: subPayload, exam: croppedSub });
            emitPartialSnapshot();
            if (subIdx + 1 < slicePages.length) {
              await new Promise((r) => setTimeout(r, 420));
            }
          }
          return;
        }

        const aiMsg = `Đang xử lý ${rangeLabel} (${modeDesc} · ưu tiên gemini-2.5-flash)...`;
        onStatus?.(aiMsg);
        onProgress?.({
          currentPage: lastGlobal,
          totalPages: totalVisualPages,
          percent: progressPercent,
          message: aiMsg,
        });

        try {
          const payload = await sendSliceParseRequest({
            slicePages,
            sliceManifest: buildRelativeSliceManifest(slicePages, summaryTitleName),
            sliceDocxFiles: [],
            chunkLabel: rangeLabel,
          });
          const shiftedExam = shiftSliceFigures(payload.exam!, startIdx, slicePages.length);
          const croppedExam = await attachCroppedFiguresFromPages(
            shiftedExam,
            slicePages,
            (cropMsg) => onStatus?.(`${rangeLabel}: ${cropMsg}`)
          );
          if (shouldFreeCanvasPerChunk) {
            slicePages.forEach(releaseRenderedPageMemory);
          }
          chunkPayloads.push({ payload, exam: croppedExam });
          emitPartialSnapshot();
        } catch (sliceErr) {
          const errMsg = sliceErr instanceof Error ? sliceErr.message : '';
          if (
            slicePages.length > 1 &&
            /timeout|GEMINI_TIMEOUT|quá thời gian|429|503|504|unavailable/i.test(errMsg)
          ) {
            for (let singleIdx = 0; singleIdx < slicePages.length; singleIdx += 1) {
              const singlePage = slicePages[singleIdx];
              const singleLabel = `Trang ${singlePage.pageNumber}/${totalVisualPages}`;
              onStatus?.(`Chia nhỏ xử lý ${singleLabel}...`);
              const singlePayload = await sendSliceParseRequest({
                slicePages: [singlePage],
                sliceManifest: buildRelativeSliceManifest([singlePage], summaryTitleName),
                sliceDocxFiles: [],
                chunkLabel: singleLabel,
              });
              const shiftedSingle = shiftSliceFigures(
                singlePayload.exam!,
                singlePage.pageNumber - 1,
                1
              );
              const croppedSingle = await attachCroppedFiguresFromPages(
                shiftedSingle,
                [singlePage],
                (cropMsg) => onStatus?.(`${singleLabel}: ${cropMsg}`)
              );
              if (shouldFreeCanvasPerChunk) {
                releaseRenderedPageMemory(singlePage);
              }
              chunkPayloads.push({ payload: singlePayload, exam: croppedSingle });
              emitPartialSnapshot();
            }
            return;
          }
          if (shouldFreeCanvasPerChunk) {
            slicePages.forEach(releaseRenderedPageMemory);
          }
          throw sliceErr;
        }
      };

      for (let i = 0; i < totalVisualPages; i += defaultChunkSize) {
        const endExclusive = Math.min(totalVisualPages, i + defaultChunkSize);
        await processVisualRange(i, endExclusive);

        // Giãn nhịp nhẹ giữa các lượt khi xử lý PDF nhiều trang để giữ ổn định RPM & giải phóng event loop
        if (endExclusive < totalVisualPages) {
          const gapMs = totalVisualPages > 12 ? 550 : 320;
          await new Promise((resolve) => setTimeout(resolve, gapMs));
        }
      }
    }

    onProgress?.({
      currentPage: totalVisualPages,
      totalPages: totalVisualPages,
      percent: 100,
      message:
        totalVisualPages > 0
          ? `Đã hoàn tất ${totalVisualPages}/${totalVisualPages} trang.`
          : 'Đã hoàn tất chuyển đổi tài liệu.',
    });

    const finalExam: ParsedExamData =
      chunkPayloads.length === 1
        ? {
            ...chunkPayloads[0].exam,
            subject: chunkPayloads[0].exam.subject || subject,
          }
        : mergeParsedExamChunks(
            chunkPayloads.map((c) => c.exam),
            subject,
            isSingleSourceDoc
          );

    const summary = buildExamSummarySnapshot({
      exam: finalExam,
      chunkPayloads,
      warnings,
      fallbackFileNames: processedSourceNames,
      parseMode,
    });

    return {
      exam: finalExam,
      sourcePages: allSourcePages,
      summary,
    };
  } finally {
    await Promise.all(pdfHandles.map((h) => h.destroy().catch(() => {})));
  }
}
