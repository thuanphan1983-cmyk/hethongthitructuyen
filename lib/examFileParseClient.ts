'use client';

import {
  attachCroppedFiguresFromPages,
  extractTrailingAnswerKeyHint,
  fitRenderedPagesIntoBudget,
  renderImageFileToPage,
  renderPdfToPages,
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
      const canDedup =
        Boolean(existing) &&
        (allowSameNumberDedup || normHead(existing!.prompt) === normHead(item.prompt));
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

  return allowSameNumberDedup
    ? [...ordered].sort((a, b) => (a.question_number || 0) - (b.question_number || 0))
    : ordered.map((item, idx) => ({ ...item, question_number: idx + 1 }));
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

export async function runQueuedExamFilesParse(params: {
  queuedFiles: QueuedExamFile[];
  subject: string;
  parseMode: ExamParseMode;
  documentSourceHint?: DocumentSourceHint;
  skipMissingSolve?: boolean;
  savedKey?: string;
  onStatus?: (status: string) => void;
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
    onNeedGeminiKey,
  } = params;

  if (queuedFiles.length === 0) {
    throw new Error('Vui lòng chọn hoặc kéo thả ít nhất 1 file PDF, ảnh hoặc bài viết tay.');
  }

  onStatus?.(`Đang chuẩn bị ${queuedFiles.length} tệp đính kèm...`);

  const warnings: string[] = [];
  const allRenderedPages: RenderedExamPage[] = [];
  const docxFiles: File[] = [];
  const manifest: SliceManifestItem[] = [];

  for (let i = 0; i < queuedFiles.length; i += 1) {
    const item = queuedFiles[i];
    onStatus?.(`Đang xử lý ${i + 1}/${queuedFiles.length} tệp đính kèm (${item.name})...`);

    if (item.error || item.kind === 'invalid') {
      warnings.push(`${item.name}: ${item.error || 'Tệp không hợp lệ.'}`);
      continue;
    }

    try {
      if (item.kind === 'pdf') {
        const startPage = allRenderedPages.length + 1;
        const rendered = await renderPdfToPages(
          item.file,
          (msg) => onStatus?.(`Đang xử lý ${i + 1}/${queuedFiles.length} tệp · ${msg}`),
          startPage
        );
        if (rendered.length === 0) {
          warnings.push(`${item.name}: không trích xuất được trang PDF nào.`);
          continue;
        }
        allRenderedPages.push(...rendered);
        manifest.push({
          order: manifest.length + 1,
          name: item.name,
          kind: 'pdf',
          pageStart: startPage,
          pageEnd: startPage + rendered.length - 1,
        });
      } else if (item.kind === 'image') {
        const pageNum = allRenderedPages.length + 1;
        const rendered = await renderImageFileToPage(item.file, pageNum);
        allRenderedPages.push(...rendered);
        manifest.push({
          order: manifest.length + 1,
          name: item.name,
          kind: 'image',
          pageStart: pageNum,
          pageEnd: pageNum,
        });
      } else if (item.kind === 'docx') {
        const docxIdx = docxFiles.length;
        docxFiles.push(item.file);
        manifest.push({
          order: manifest.length + 1,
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

  if (manifest.length === 0) {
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

  if (allRenderedPages.length > 0) {
    const pageBudgetBytes = Math.max(
      750 * 1024,
      Math.floor(3.85 * 1024 * 1024 - docxTotalBytes)
    );
    onStatus?.(
      `Đang tối ưu dung lượng ${allRenderedPages.length} trang ảnh trước khi gửi AI...`
    );
    await fitRenderedPagesIntoBudget(allRenderedPages, pageBudgetBytes);
  }

  const summaryTitleName =
    manifest.length === 1
      ? manifest[0].name
      : `${manifest.length} tệp (${manifest
          .slice(0, 2)
          .map((m) => m.name)
          .join(', ')}${manifest.length > 2 ? ', ...' : ''})`;

  const trailingAnswerKeyHint =
    allRenderedPages.length > 0 ? extractTrailingAnswerKeyHint(allRenderedPages) : '';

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
        formData.append('pages', p.uploadFile);
        formData.append('pageTexts', p.extractedText || '');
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
        throw new Error(
          response.status === 504 || /timeout|an error occurred/i.test(rawResponseText)
            ? 'Máy chủ xử lý đề thi quá thời gian cho phép (timeout). Vui lòng thử lại hoặc tách nhỏ số tệp/trang mỗi lượt.'
            : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}). Vui lòng thử lại.`
        );
      }

      return { response, payload };
    };

    let { response, payload } = await execFetch();
    if ((response.status === 503 || response.status === 429) && !payload.exam) {
      onStatus?.('Hệ thống AI đang xoay Key / chuyển sang model dự phòng...');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      ({ response, payload } = await execFetch());
    }

    if (!response.ok || !payload.exam) {
      if (
        response.status === 400 &&
        (payload.code === 'MISSING_TEACHER_GEMINI_KEY' || /gemini api key/i.test(payload.error || ''))
      ) {
        onNeedGeminiKey?.(payload.error);
      }
      throw new Error(
        sanitizeFriendlyErrorMessage(
          payload.error || `Không thể phân tích tài liệu (HTTP ${response.status}).`
        )
      );
    }

    return payload;
  };

  const chunkPayloads: Array<{ payload: ParseApiPayload; exam: ParsedExamData }> = [];
  const canChunkPages = docxFiles.length === 0 && allRenderedPages.length >= 2;

  if (canChunkPages) {
    const hasHeavyPage = allRenderedPages.some((p) => p.uploadFile.size > 650 * 1024);
    const chunkSize = hasHeavyPage ? 1 : 2;
    const modeDesc =
      parseMode === 'extract_with_answers'
        ? documentSourceHint === 'handwritten'
          ? 'nhận diện viết tay & vẽ hình SGK'
          : 'bảo toàn nội dung & hình gốc'
        : 'tự giải chi tiết';

    const parsePageRange = async (startIdx: number, endExclusive: number) => {
      const slice = allRenderedPages.slice(startIdx, endExclusive);
      const rangeLabel =
        slice.length > 1
          ? `Trang ${startIdx + 1}–${endExclusive}/${allRenderedPages.length}`
          : `Trang ${startIdx + 1}/${allRenderedPages.length}`;
      onStatus?.(`Đang xử lý ${rangeLabel} (${modeDesc} · ưu tiên gemini-2.5-flash)...`);

      try {
        const payload = await sendSliceParseRequest({
          slicePages: slice,
          sliceManifest: buildRelativeSliceManifest(slice, summaryTitleName),
          sliceDocxFiles: [],
          chunkLabel: rangeLabel,
        });
        const shiftedExam = shiftSliceFigures(payload.exam!, startIdx, slice.length);
        chunkPayloads.push({ payload, exam: shiftedExam });
      } catch (sliceErr) {
        const errMsg = sliceErr instanceof Error ? sliceErr.message : '';
        if (slice.length > 1 && /timeout|GEMINI_TIMEOUT|quá thời gian|504/i.test(errMsg)) {
          for (let singleIdx = startIdx; singleIdx < endExclusive; singleIdx += 1) {
            await parsePageRange(singleIdx, singleIdx + 1);
          }
          return;
        }
        throw sliceErr;
      }
    };

    for (let i = 0; i < allRenderedPages.length; i += chunkSize) {
      await parsePageRange(i, Math.min(allRenderedPages.length, i + chunkSize));
    }
  } else {
    onStatus?.(
      parseMode === 'extract_with_answers'
        ? `Gemini AI (ưu tiên gemini-2.5-flash) đang xử lý ${manifest.length} tệp (${allRenderedPages.length} trang · ${docxFiles.length} file Word)...`
        : `Gemini AI đang đọc ${manifest.length} tệp & tự giải toàn bộ...`
    );
    const singlePayload = await sendSliceParseRequest({
      slicePages: allRenderedPages,
      sliceManifest: manifest,
      sliceDocxFiles: docxFiles,
    });
    chunkPayloads.push({ payload: singlePayload, exam: singlePayload.exam! });
  }

  let finalExam: ParsedExamData =
    chunkPayloads.length === 1
      ? {
          ...chunkPayloads[0].exam,
          subject: chunkPayloads[0].exam.subject || subject,
        }
      : mergeParsedExamChunks(
          chunkPayloads.map((c) => c.exam),
          subject,
          manifest.length === 1
        );

  if (allRenderedPages.length > 0) {
    finalExam = await attachCroppedFiguresFromPages(finalExam, allRenderedPages, onStatus);
  }

  const allQs = [
    ...finalExam.multiple_choice,
    ...finalExam.true_false,
    ...finalExam.short_answer,
    ...finalExam.essay,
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
    chunkProcessedNames.length > 0 ? chunkProcessedNames : manifest.map((m) => m.name);
  const usedModels = Array.from(
    new Set(
      chunkPayloads
        .map((c) => c.payload.modelUsed || c.exam.model_used)
        .filter((v): v is string => Boolean(v))
    )
  );

  return {
    exam: finalExam,
    sourcePages: allRenderedPages,
    summary: {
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
    },
  };
}
