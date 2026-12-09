'use client';

import {
  attachCroppedFiguresFromPages,
  fitRenderedPagesIntoBudget,
  inspectPdfPageCount,
  openPdfDocumentForStreaming,
  releaseRenderedPageMemory,
  renderImageFileToPage,
  type PdfStreamingDocumentHandle,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import { parsePdfPageRangeInput } from '@/lib/pdfPageRange';
import {
  classifyPdfPageExtractionStrategy,
  detectEndingActivePartFromTextLines,
  extractPartHeadingsFromTextLines,
  formatPdfFigureCandidatesHint,
  type PdfQuestionPart,
} from '@/lib/pdfDirectParser';
import { sanitizeFriendlyErrorMessage } from '@/lib/geminiError';
import type { FigureTextLineBarrier } from '@/lib/figureCleanup';
import {
  isAnswerSectionHeadingText,
  normalizeExamLabelKey,
} from '@/lib/examGroups';
import { normalizeExamSubject } from '@/lib/subjects';
import type {
  DocumentSourceHint,
  ExamParseMode,
  ExamSolveScope,
  ParsedExamData,
} from '@/lib/types';

export interface QueuedExamFile {
  id: string;
  file: File;
  name: string;
  size: number;
  ext: string;
  kind: 'image' | 'pdf' | 'docx' | 'invalid';
  previewUrl?: string;
  error?: string;
  pdfTotalPages?: number;
  pdfInspecting?: boolean;
  pdfInspectError?: string;
  pdfPageRangeInput?: string;
}

export interface ExamFileParseSummary {
  fileCount: number;
  totalCount: number;
  handwrittenRebuiltCount: number;
  printedOriginalFigureCount: number;
  skippedDeepSolve: boolean;
  directPagesCount?: number;
  textOnlyPagesCount?: number;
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
    ...(kind === 'pdf' && !error
      ? {
          pdfInspecting: true,
          pdfPageRangeInput: '',
        }
      : {}),
  };
}

export function getQueuedPdfRangeValidationError(
  queuedFiles: QueuedExamFile[]
): string | null {
  for (const item of queuedFiles) {
    if (item.error || item.kind !== 'pdf') continue;
    const raw = item.pdfPageRangeInput?.trim() || '';
    if (!raw) continue;
    const res = parsePdfPageRangeInput(raw, item.pdfTotalPages ?? null);
    if (!res.isValid) {
      return `Tệp "${item.name}": ${res.error || 'Phạm vi trang PDF không hợp lệ.'}`;
    }
  }
  return null;
}

/**
 * Đọc ngầm tổng số trang cho các tệp PDF mới được thêm vào hàng đợi (không chặn UI).
 */
export function inspectQueuedPdfFilesMetadata(
  mappedFiles: QueuedExamFile[],
  onUpdateFile: (fileId: string, patch: Partial<QueuedExamFile>) => void
): void {
  mappedFiles.forEach((item) => {
    if (item.kind !== 'pdf' || item.error) return;
    void inspectPdfPageCount(item.file)
      .then((totalPages) => {
        onUpdateFile(item.id, {
          pdfTotalPages: totalPages,
          pdfInspecting: false,
          pdfInspectError:
            totalPages === 0 ? 'Không tìm thấy trang hợp lệ trong tệp PDF này.' : undefined,
        });
      })
      .catch((err) => {
        onUpdateFile(item.id, {
          pdfInspecting: false,
          pdfInspectError:
            err instanceof Error
              ? err.message
              : 'Chưa đọc được trước tổng số trang PDF (sẽ tự kiểm tra khi xử lý).',
        });
      });
  });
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
  exam_label?: string;
  exam_title?: string;
  __isAnswerStub?: boolean;
};

const ANSWER_STUB_PROMPT_RE =
  /^\s*(?:\[\s*ĐÁP\s*ÁN\s*\]|đáp\s*án(?:\s*câu)?\s*[:.]?|lời\s*giải(?:\s*câu)?\s*[:.]?|hướng\s*dẫn\s*giải|chọn\s+[A-D]\s*[.:!]?$)/i;

function isAnswerOnlyQuestionStub(item: ChunkQuestionBase): boolean {
  if (item.__isAnswerStub) return true;
  const cleanPrompt = (item.prompt || '').replace(/\s+/g, ' ').trim();
  if (ANSWER_STUB_PROMPT_RE.test(cleanPrompt) && cleanPrompt.length < 180) return true;
  const rec = item as unknown as Record<string, unknown>;
  const hasRealStatements =
    Array.isArray(rec.statements) &&
    (rec.statements as Array<{ text?: string }>).some(
      (s) => String(s?.text || '').trim().length > 0
    );
  const hasRealOptions =
    Array.isArray(rec.options) &&
    (rec.options as Array<{ text?: string }>).some(
      (o) => String(o?.text || '').trim().length > 0
    );
  // Mảnh câu bị cắt qua trang (VD: trang sau chứa c,d với prompt rỗng) KHÔNG phải là stub đáp án
  if (hasRealStatements || hasRealOptions) {
    return false;
  }
  if (!cleanPrompt || cleanPrompt.length < 10) return true;
  return false;
}

export function mergeAnswerStubIntoQuestion<T extends ChunkQuestionBase>(
  existing: T,
  stub: T
): T {
  const existingRec = existing as unknown as Record<string, unknown>;
  const stubRec = stub as unknown as Record<string, unknown>;
  const merged = { ...existing } as Record<string, unknown>;

  const preferStubAnswer =
    stub.answer_source === 'file' || existing.answer_source !== 'file';

  if (typeof stubRec.correct_answer === 'string' && stubRec.correct_answer.trim()) {
    const val = stubRec.correct_answer.trim();
    if (val !== 'MISSING' && (preferStubAnswer || !existingRec.correct_answer)) {
      merged.correct_answer = stubRec.correct_answer;
      if (stub.answer_source === 'file') merged.answer_source = 'file';
    }
  }

  if (Array.isArray(stubRec.statements) && Array.isArray(existingRec.statements)) {
    const stubByLabel = new Map(
      (stubRec.statements as Array<{ label?: string; text?: string; is_true?: boolean }>).map((s) => [
        String(s.label || '').toLowerCase(),
        s,
      ])
    );
    merged.statements = (
      existingRec.statements as Array<{ label: string; text: string; is_true: boolean }>
    ).map((st) => {
      const incoming = stubByLabel.get(st.label.toLowerCase());
      const filledText =
        !String(st.text || '').trim() && String(incoming?.text || '').trim()
          ? String(incoming?.text || '').trim()
          : st.text;
      return {
        ...st,
        text: filledText,
        is_true:
          preferStubAnswer && incoming && typeof incoming.is_true === 'boolean'
            ? incoming.is_true
            : st.is_true,
      };
    });
    if (preferStubAnswer && stub.answer_source === 'file') merged.answer_source = 'file';
  }

  if (Array.isArray(stubRec.accepted_variants) && stubRec.accepted_variants.length > 0) {
    const existingVars = Array.isArray(existingRec.accepted_variants)
      ? (existingRec.accepted_variants as string[])
      : [];
    merged.accepted_variants = Array.from(
      new Set([...existingVars, ...(stubRec.accepted_variants as string[])])
    );
  }

  const existingExp = typeof existingRec.explanation === 'string' ? existingRec.explanation.trim() : '';
  const stubExp =
    (typeof stubRec.explanation === 'string' && stubRec.explanation.trim()) ||
    (typeof stubRec.step_by_step_solution === 'string' && stubRec.step_by_step_solution.trim()) ||
    '';
  const existingIsFile = existing.answer_source === 'file';
  const stubIsFile = stub.answer_source === 'file';
  if (
    stubExp &&
    ((!existingIsFile && stubIsFile) || !existingExp || stubExp.length > existingExp.length)
  ) {
    merged.explanation = stubExp;
    if (stubIsFile) merged.answer_source = 'file';
  }

  const existingSol = typeof existingRec.solution === 'string' ? existingRec.solution.trim() : '';
  const stubSol =
    (typeof stubRec.solution === 'string' && stubRec.solution.trim()) ||
    (typeof stubRec.step_by_step_solution === 'string' && stubRec.step_by_step_solution.trim()) ||
    (typeof stubRec.explanation === 'string' && stubRec.explanation.trim()) ||
    '';
  if (
    stubSol &&
    ((!existingIsFile && stubIsFile) || !existingSol || stubSol.length > existingSol.length)
  ) {
    merged.solution = stubSol;
    if (stubIsFile) merged.answer_source = 'file';
  }

  if (
    Array.isArray(stubRec.rubric) &&
    stubRec.rubric.length > 0 &&
    ((!existingIsFile && stubIsFile) ||
      !Array.isArray(existingRec.rubric) ||
      existingRec.rubric.length <= 1)
  ) {
    merged.rubric = stubRec.rubric;
    if (stubIsFile) merged.answer_source = 'file';
  }

  return merged as unknown as T;
}

function mergeSplitQuestionFragments<T extends ChunkQuestionBase>(existing: T, incoming: T): T {
  const existingRec = existing as Record<string, unknown>;
  const incomingRec = incoming as Record<string, unknown>;
  const existingPrompt = (existing.prompt || '').trim();
  const incomingPrompt = (incoming.prompt || '').trim();

  let mergedPrompt = existingPrompt;
  if (!existingPrompt) {
    mergedPrompt = incomingPrompt;
  } else if (incomingPrompt && incomingPrompt !== existingPrompt) {
    const eLow = existingPrompt.toLowerCase();
    const iLow = incomingPrompt.toLowerCase();
    if (iLow.includes(eLow)) {
      mergedPrompt = incomingPrompt;
    } else if (eLow.includes(iLow)) {
      mergedPrompt = existingPrompt;
    } else if (!/[.?!:]$/.test(existingPrompt) && incomingPrompt.length < 220) {
      mergedPrompt = `${existingPrompt}\n${incomingPrompt}`.trim();
    } else if (incomingPrompt.length > existingPrompt.length) {
      mergedPrompt = incomingPrompt;
    }
  }

  const preferIncomingMeta =
    existing.answer_source !== 'file' && incoming.answer_source === 'file';
  const merged: Record<string, unknown> = {
    ...(preferIncomingMeta ? incomingRec : existingRec),
    prompt: mergedPrompt,
    exam_label: existing.exam_label || incoming.exam_label,
    exam_title: existing.exam_title || incoming.exam_title,
  };

  // Ghép các phương án A..D bị cắt qua trang
  if (Array.isArray(existingRec.options) || Array.isArray(incomingRec.options)) {
    const eOpts = Array.isArray(existingRec.options)
      ? (existingRec.options as Array<{ label?: string; text?: string }>)
      : [];
    const iOpts = Array.isArray(incomingRec.options)
      ? (incomingRec.options as Array<{ label?: string; text?: string }>)
      : [];
    const optLabels = ['A', 'B', 'C', 'D'];
    merged.options = optLabels.map((lbl) => {
      const eo = eOpts.find((o) => String(o?.label || '').toUpperCase() === lbl);
      const io = iOpts.find((o) => String(o?.label || '').toUpperCase() === lbl);
      const eText = String(eo?.text || '').trim();
      const iText = String(io?.text || '').trim();
      return {
        label: lbl,
        text: iText.length > eText.length ? iText : eText,
      };
    });
  }

  // Ghép các ý Đúng/Sai a..d bị cắt qua trang (VD: trang 2 có a,b; trang 3 có c,d)
  if (Array.isArray(existingRec.statements) || Array.isArray(incomingRec.statements)) {
    const eStmts = Array.isArray(existingRec.statements)
      ? (existingRec.statements as Array<{ label?: string; text?: string; is_true?: boolean }>)
      : [];
    const iStmts = Array.isArray(incomingRec.statements)
      ? (incomingRec.statements as Array<{ label?: string; text?: string; is_true?: boolean }>)
      : [];
    const stmtLabels = ['a', 'b', 'c', 'd'];
    merged.statements = stmtLabels.map((lbl) => {
      const es = eStmts.find((s) => String(s?.label || '').toLowerCase() === lbl);
      const is = iStmts.find((s) => String(s?.label || '').toLowerCase() === lbl);
      const eText = String(es?.text || '').trim();
      const iText = String(is?.text || '').trim();
      const useIncoming = iText.length > eText.length || (!eText && Boolean(is));
      const chosen = useIncoming ? is : es;
      return {
        label: lbl,
        text: iText.length > eText.length ? iText : eText,
        is_true:
          preferIncomingMeta && is && typeof is.is_true === 'boolean'
            ? is.is_true
            : typeof chosen?.is_true === 'boolean'
            ? chosen.is_true
            : true,
      };
    });
  }

  // Giữ hình ảnh / ngữ liệu chung / lời giải tốt nhất từ cả hai mảnh
  for (const field of [
    'figure_url',
    'figure_svg',
    'figure_bbox',
    'figure_page',
    'shared_passage',
    'shared_passage_title',
    'shared_passage_id',
  ]) {
    if (!merged[field] && incomingRec[field]) {
      merged[field] = incomingRec[field];
    } else if (!merged[field] && existingRec[field]) {
      merged[field] = existingRec[field];
    }
  }
  const eExp = String(existingRec.explanation || existingRec.step_by_step_solution || '').trim();
  const iExp = String(incomingRec.explanation || incomingRec.step_by_step_solution || '').trim();
  if ('explanation' in existingRec || 'explanation' in incomingRec || 'step_by_step_solution' in existingRec || 'step_by_step_solution' in incomingRec) {
    const pickedExp =
      preferIncomingMeta && iExp
        ? iExp
        : iExp.length > eExp.length
        ? iExp
        : eExp;
    if ('explanation' in existingRec || 'explanation' in incomingRec) {
      merged.explanation = pickedExp;
    }
    if ('step_by_step_solution' in existingRec || 'step_by_step_solution' in incomingRec) {
      merged.step_by_step_solution = pickedExp;
    }
  }
  const eSol = String(existingRec.solution || '').trim();
  const iSol = String(incomingRec.solution || '').trim();
  if ('solution' in existingRec || 'solution' in incomingRec) {
    merged.solution =
      preferIncomingMeta && iSol
        ? iSol
        : iSol.length > eSol.length
        ? iSol
        : eSol;
  }

  return merged as unknown as T;
}

function hasComplementaryArrayParts(a: ChunkQuestionBase, b: ChunkQuestionBase): boolean {
  const aRec = a as Record<string, unknown>;
  const bRec = b as Record<string, unknown>;
  if (Array.isArray(aRec.statements) && Array.isArray(bRec.statements)) {
    const aFilled = new Set(
      (aRec.statements as Array<{ label?: string; text?: string }>)
        .filter((s) => String(s?.text || '').trim().length > 0)
        .map((s) => String(s?.label || '').toLowerCase())
    );
    const bFilled = new Set(
      (bRec.statements as Array<{ label?: string; text?: string }>)
        .filter((s) => String(s?.text || '').trim().length > 0)
        .map((s) => String(s?.label || '').toLowerCase())
    );
    const bAddsMissing = Array.from(bFilled).some((lbl) => !aFilled.has(lbl));
    const aAddsMissing = Array.from(aFilled).some((lbl) => !bFilled.has(lbl));
    if ((aFilled.size < 4 || bFilled.size < 4) && (bAddsMissing || aAddsMissing)) {
      return true;
    }
  }
  if (Array.isArray(aRec.options) && Array.isArray(bRec.options)) {
    const aFilled = new Set(
      (aRec.options as Array<{ label?: string; text?: string }>)
        .filter((o) => String(o?.text || '').trim().length > 0)
        .map((o) => String(o?.label || '').toUpperCase())
    );
    const bFilled = new Set(
      (bRec.options as Array<{ label?: string; text?: string }>)
        .filter((o) => String(o?.text || '').trim().length > 0)
        .map((o) => String(o?.label || '').toUpperCase())
    );
    const bAddsMissing = Array.from(bFilled).some((lbl) => !aFilled.has(lbl));
    const aAddsMissing = Array.from(aFilled).some((lbl) => !bFilled.has(lbl));
    if ((aFilled.size < 4 || bFilled.size < 4) && (bAddsMissing || aAddsMissing)) {
      return true;
    }
  }
  return false;
}

function mergeExamPartItems<T extends ChunkQuestionBase>(
  lists: T[][],
  allowSameNumberDedup: boolean
): T[] {
  const byNum = new Map<number, T>();
  const ordered: T[] = [];
  const normHead = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 36).toLowerCase();

  for (const list of lists) {
    for (const rawItem of list) {
      const qNum = Number(rawItem.question_number);
      const existing = Number.isFinite(qNum) && qNum > 0 ? byNum.get(qNum) : undefined;
      const isStub = isAnswerOnlyQuestionStub(rawItem);
      const cleanedItem = (() => {
        if (!('__isAnswerStub' in rawItem)) return rawItem;
        const copy = { ...rawItem };
        delete copy.__isAnswerStub;
        return copy;
      })();

      if (isStub) {
        if (existing) {
          const mergedExisting = mergeAnswerStubIntoQuestion(existing, cleanedItem);
          byNum.set(qNum, mergedExisting);
          const idx = ordered.indexOf(existing);
          if (idx >= 0) ordered[idx] = mergedExisting;
        }
        // Tuyệt đối không chèn trang đáp án rỗng / stub lời giải thành câu hỏi giả bị trùng
        continue;
      }

      const itemHead = normHead(cleanedItem.prompt);
      const existingHead = existing ? normHead(existing.prompt) : '';
      const samePrefix =
        existingHead.length >= 16 &&
        itemHead.length >= 16 &&
        (existingHead === itemHead ||
          existingHead.startsWith(itemHead.slice(0, 20)) ||
          itemHead.startsWith(existingHead.slice(0, 20)));
      const complementarySplit =
        Boolean(existing) && hasComplementaryArrayParts(existing!, cleanedItem);
      const emptyContinuationStem =
        Boolean(existing) && (!existingHead || !itemHead);
      const canDedup =
        Boolean(existing) &&
        (existingHead === itemHead ||
          samePrefix ||
          complementarySplit ||
          (allowSameNumberDedup && emptyContinuationStem));
      if (!canDedup || !existing) {
        if (Number.isFinite(qNum) && qNum > 0 && !existing) {
          byNum.set(qNum, cleanedItem);
        }
        ordered.push(cleanedItem);
      } else {
        const mergedSplit = mergeSplitQuestionFragments(existing, cleanedItem);
        byNum.set(qNum, mergedSplit);
        const idx = ordered.indexOf(existing);
        if (idx >= 0) ordered[idx] = mergedSplit;
      }
    }
  }

  // Giữ nguyên số câu gốc nếu hợp lệ và tăng dần duy nhất (VD: Câu 13..16 Phần II, Câu 17..22 Phần III);
  // chỉ đánh số lại 1..N khi bị thiếu hoặc trùng lặp do ghép nối nhiều đoạn.
  let hasUniqueIncreasingNums = ordered.length > 0;
  let prevNum = 0;
  const seenOutNums = new Set<number>();
  for (const item of ordered) {
    const n = Number(item.question_number);
    if (!Number.isInteger(n) || n <= 0 || seenOutNums.has(n) || n < prevNum) {
      hasUniqueIncreasingNums = false;
      break;
    }
    seenOutNums.add(n);
    prevNum = n;
  }

  return hasUniqueIncreasingNums
    ? ordered
    : ordered.map((item, idx) => ({ ...item, question_number: idx + 1 }));
}

const PART_KEYS = ['multiple_choice', 'true_false', 'short_answer', 'essay'] as const;

interface ExamLabelState {
  lastKey: string;
  lastTitle: string;
  lastLabel: string;
  lastNumByPart: Record<string, number>;
  seenKeys: string[];
  autoCounter: number;
  inAnswerSection?: boolean;
}

export function createExamLabelState(): ExamLabelState {
  return {
    lastKey: '',
    lastTitle: '',
    lastLabel: '',
    lastNumByPart: {},
    seenKeys: [],
    autoCounter: 1,
    inAnswerSection: false,
  };
}

function findPromptYInPageLines(
  prompt: string | undefined,
  pageLines: FigureTextLineBarrier[] | undefined
): number | null {
  if (!prompt || !pageLines || pageLines.length === 0) return null;
  const norm = (s: string) =>
    s
      .replace(/^\s*(?:Câu|Bài)\s*\d+\s*[:.]?\s*/i, '')
      .replace(/\$\$?/g, ' ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const target = norm(prompt).slice(0, 32);
  if (target.length < 10) return null;
  const shortNeedle = target.slice(0, 18);

  for (const line of pageLines) {
    const cleanLine = norm(line.text || '');
    if (cleanLine.length < 8) continue;
    if (cleanLine.includes(shortNeedle) || (cleanLine.length >= 12 && target.includes(cleanLine.slice(0, 18)))) {
      return Math.round(line.bbox[0]);
    }
  }
  return null;
}

/**
 * Gán nhãn đề cho từng câu của 1 lượt trang theo đúng thứ tự tài liệu:
 * - Ưu tiên `exam_label` AI trả về (đã chuẩn hóa).
 * - Dự phòng từ lớp văn bản PDF (`pageHeadings` phát hiện "ĐỀ SỐ k") và phát hiện quay vòng số câu (Câu 1..2 sau Câu >= 3)
 *   TRƯỚC KHI kế thừa nhãn đề đang dở.
 * - Dùng cả tọa độ `figure_bbox` lẫn vị trí dòng chữ đề bài (`pageLines`) để phân tách chính xác đề trên/dưới tiêu đề giữa trang.
 * - Gắn cờ trang Đáp án/Hướng dẫn giải (`isAnswerSectionPage`) để hợp nhất đáp án vào đúng đề, không tạo câu hỏi giả.
 */
export function assignExamLabelsToChunk(
  exam: ParsedExamData,
  state: ExamLabelState,
  pageHeadings: Array<{
    label: string;
    title?: string;
    y: number;
    isAnswerSection?: boolean;
  }> = [],
  options?: {
    pageLines?: FigureTextLineBarrier[];
    isAnswerSectionPage?: boolean;
  }
): ParsedExamData {
  const prevKeyBeforeChunk = state.lastKey;
  const prevLabelBeforeChunk = state.lastLabel;
  const prevTitleBeforeChunk = state.lastTitle;
  const next: ParsedExamData = { ...exam };

  const sortedHeadings = [...(pageHeadings || [])].sort((a, b) => a.y - b.y);
  const topHeading = sortedHeadings.find((h) => h.y <= 280);
  const midHeading = sortedHeadings.find((h) => h.y > 280);

  const chunkRealQuestionCount =
    (exam.multiple_choice || []).filter(
      (q) =>
        Array.isArray(q.options) &&
        q.options.filter((o) => (o?.text || '').trim().length > 0).length >= 3
    ).length +
    (exam.true_false || []).filter(
      (q) =>
        Array.isArray(q.statements) &&
        q.statements.filter((s) => (s?.text || '').trim().length > 0).length >= 2 &&
        !ANSWER_STUB_PROMPT_RE.test((q.prompt || '').trim())
    ).length +
    (exam.short_answer || []).filter((q) => {
      const p = (q.prompt || '').trim();
      return p.length >= 22 && !ANSWER_STUB_PROMPT_RE.test(p);
    }).length +
    (exam.essay || []).filter((q) => {
      const p = (q.prompt || '').trim();
      return p.length >= 22 && !ANSWER_STUB_PROMPT_RE.test(p);
    }).length;

  if (options?.isAnswerSectionPage || topHeading?.isAnswerSection) {
    state.inAnswerSection = chunkRealQuestionCount === 0;
  } else if (
    (topHeading && !topHeading.isAnswerSection) ||
    (!options?.isAnswerSectionPage && chunkRealQuestionCount > 0)
  ) {
    // Tiêu đề đề thi mới HOẶC trang có câu hỏi thật -> thoát ngay chế độ đáp án để tránh xóa câu phần II/III/IV
    state.inAnswerSection = false;
  }
  const chunkIsAnswerSection = Boolean(
    (options?.isAnswerSectionPage || state.inAnswerSection) && chunkRealQuestionCount === 0
  );

  // Kiểm tra xem trong lượt này AI đã tự trả về nhãn mới nào chưa
  let chunkHasAnyExplicitLabel = false;
  let newKeyInEarlyPart = '';
  for (let pIdx = 0; pIdx < PART_KEYS.length; pIdx += 1) {
    const part = PART_KEYS[pIdx];
    const arr = (exam[part] || []) as Array<{ exam_label?: string }>;
    for (const q of arr) {
      const k = normalizeExamLabelKey(q.exam_label);
      if (k) {
        chunkHasAnyExplicitLabel = true;
        if (k !== prevKeyBeforeChunk && pIdx <= 1 && !newKeyInEarlyPart) {
          newKeyInEarlyPart = k;
        }
      }
    }
  }

  // Nếu đầu trang có tiêu đề "ĐỀ SỐ k" rõ ràng nhưng AI quên gắn nhãn -> kích hoạt đề mới theo tiêu đề trang
  if (!chunkHasAnyExplicitLabel && topHeading) {
    const hKey = normalizeExamLabelKey(topHeading.label);
    if (hKey && hKey !== state.lastKey) {
      state.lastKey = hKey;
      state.lastLabel = topHeading.label.trim();
      state.lastTitle =
        topHeading.title && !isAnswerSectionHeadingText(topHeading.title)
          ? topHeading.title.trim()
          : topHeading.label.trim();
      state.lastNumByPart = {};
    }
  }

  let maxSeenIdxInChunk = -1;

  for (let pIdx = 0; pIdx < PART_KEYS.length; pIdx += 1) {
    const part = PART_KEYS[pIdx];
    const list = (exam[part] || []) as Array<{
      question_number: number;
      prompt?: string;
      exam_label?: string;
      exam_title?: string;
      figure_bbox?: number[];
      options?: Array<{ text?: string }>;
    }>;

    next[part] = list.map((q) => {
      const num = Number(q.question_number) || 0;
      const aiKey = normalizeExamLabelKey(q.exam_label);
      let key = aiKey;
      let label = q.exam_label?.trim() || '';
      let title =
        q.exam_title?.trim() && !isAnswerSectionHeadingText(q.exam_title)
          ? q.exam_title.trim()
          : '';

      const qY =
        Array.isArray(q.figure_bbox) && q.figure_bbox.length === 4
          ? q.figure_bbox[0]
          : findPromptYInPageLines(q.prompt, options?.pageLines);

      if (aiKey) {
        const matchedHeading = sortedHeadings.find(
          (h) => normalizeExamLabelKey(h.label) === aiKey
        );
        const prevSeenIdx = state.seenKeys.indexOf(aiKey);
        const curSeenIdx = state.lastKey ? state.seenKeys.indexOf(state.lastKey) : -1;
        const looksLikeStaleRegression =
          !chunkIsAnswerSection &&
          !matchedHeading &&
          prevSeenIdx !== -1 &&
          curSeenIdx !== -1 &&
          prevSeenIdx < curSeenIdx &&
          num > 1 &&
          num > (state.lastNumByPart[part] || 0);

        if (looksLikeStaleRegression) {
          key = state.lastKey;
          label = state.lastLabel || state.lastKey;
          title = state.lastTitle;
        } else {
          if (!title && matchedHeading?.title && !isAnswerSectionHeadingText(matchedHeading.title)) {
            title = matchedHeading.title.trim();
          }
          if (aiKey !== state.lastKey) {
            state.lastNumByPart = {};
          }
          state.lastKey = aiKey;
          if (label) state.lastLabel = label;
          if (title) state.lastTitle = title;
        }
      } else {
        // 1. Nếu câu khuyết nhãn nằm hẳn trên tiêu đề đề mới giữa trang (hoặc thuộc phần sau khi Phần I mở đề mới), giữ thuộc đề cũ
        const sitsAboveMidHeading =
          Boolean(prevKeyBeforeChunk && midHeading) &&
          qY !== null &&
          qY < midHeading!.y;
        const leftoverTailOfPrevExam =
          Boolean(prevKeyBeforeChunk && newKeyInEarlyPart) && pIdx >= 2;

        if (sitsAboveMidHeading || leftoverTailOfPrevExam) {
          key = prevKeyBeforeChunk;
          label = prevLabelBeforeChunk || prevKeyBeforeChunk;
          title = prevTitleBeforeChunk;
        } else {
          // 2. Nếu câu nằm hẳn dưới tiêu đề đề mới giữa trang HOẶC số câu quay vòng về 1..2 sau Câu >= 3 -> bắt đầu đề mới (chạy TRƯỚC khi kế thừa lastKey!)
          const midHeadingKey = midHeading ? normalizeExamLabelKey(midHeading.label) : '';
          const sitsBelowNewMidHeading =
            Boolean(midHeading && midHeadingKey && midHeadingKey !== state.lastKey) &&
            qY !== null &&
            qY >= midHeading!.y;
          const lastNum = state.lastNumByPart[part] || 0;
          const hasSeenMcBefore = (state.lastNumByPart.multiple_choice || 0) > 0;
          const isMcMultiExamRestart =
            part === 'multiple_choice' &&
            !chunkIsAnswerSection &&
            lastNum >= 3 &&
            num > 0 &&
            num < lastNum &&
            num <= 2 &&
            (state.seenKeys.length >= 1 || lastNum >= 4);
          const isNonMcOnlyMultiExamRestart =
            !hasSeenMcBefore &&
            (part === 'true_false' || part === 'short_answer' || part === 'essay') &&
            !chunkIsAnswerSection &&
            lastNum >= 3 &&
            num === 1;
          if (sitsBelowNewMidHeading || isMcMultiExamRestart || isNonMcOnlyMultiExamRestart) {
            const candidateHeading = sitsBelowNewMidHeading
              ? midHeading
              : midHeading || topHeading;
            const headingKey = candidateHeading ? normalizeExamLabelKey(candidateHeading.label) : '';
            if (headingKey && headingKey !== state.lastKey) {
              key = headingKey;
              label = candidateHeading!.label.trim();
              title =
                candidateHeading!.title && !isAnswerSectionHeadingText(candidateHeading!.title)
                  ? candidateHeading!.title.trim()
                  : candidateHeading!.label.trim();
            } else {
              state.autoCounter += 1;
              key = `ĐỀ ${state.autoCounter}`;
              label = `ĐỀ SỐ ${state.autoCounter}`;
              title = '';
            }
            state.lastKey = key;
            state.lastLabel = label;
            state.lastTitle = title;
            state.lastNumByPart = {};
          } else if (state.lastKey) {
            key = state.lastKey;
            label = state.lastLabel || state.lastKey;
            title = state.lastTitle;
          }
        }
      }

      if (key && !state.seenKeys.includes(key)) state.seenKeys.push(key);
      if (key) maxSeenIdxInChunk = Math.max(maxSeenIdxInChunk, state.seenKeys.indexOf(key));
      if (num > 0) state.lastNumByPart[part] = num;

      const trimmedPrompt = (q.prompt || '').trim();
      const isStubPrefix = ANSWER_STUB_PROMPT_RE.test(trimmedPrompt);
      const hasFullMcOptions =
        Array.isArray(q.options) &&
        q.options.filter((o) => (o?.text || '').trim().length > 0).length >= 3;
      const qStatements = (q as { statements?: Array<{ text?: string }> }).statements;
      const hasRealTfContent =
        Array.isArray(qStatements) &&
        qStatements.filter((s) => (s?.text || '').trim().length > 0).length >= 2 &&
        !isStubPrefix;
      const hasRealPromptContent = trimmedPrompt.length >= 22 && !isStubPrefix;
      const markAsAnswerStub = Boolean(
        chunkIsAnswerSection &&
          !hasFullMcOptions &&
          !hasRealTfContent &&
          !hasRealPromptContent
      );

      return {
        ...q,
        ...(key
          ? {
              exam_label: label || key,
              ...(title ? { exam_title: title } : {}),
            }
          : {}),
        ...(markAsAnswerStub ? { __isAnswerStub: true } : {}),
      } as typeof q;
    }) as never;
  }

  // Đề đang dở sau lượt này = đề xuất hiện muộn nhất theo thứ tự tài liệu trong lượt
  if (maxSeenIdxInChunk >= 0) {
    state.lastKey = state.seenKeys[maxSeenIdxInChunk];
  }
  return next;
}

export function mergeParsedExamChunks(
  chunks: ParsedExamData[],
  fallbackSubject: string,
  allowSameNumberDedup: boolean
): ParsedExamData {
  const first = chunks[0];
  const keyOf = (q: { exam_label?: string }) => normalizeExamLabelKey(q.exam_label);

  let firstLabeledKey = '';
  let firstLabeledChunkIdx = -1;
  let sawFirstLabeled = false;
  const leadingUnlabeledItems: Array<{
    chunkIdx: number;
    part: (typeof PART_KEYS)[number];
    qNum: number;
  }> = [];
  const firstLabeledNumKeys = new Set<string>();
  let firstLabeledMinMc = Infinity;
  let leadingMaxMcNum = 0;

  const order: string[] = [];
  const displayLabels = new Map<string, string>();
  const titles = new Map<string, string>();
  for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
    const chunk = chunks[cIdx];
    for (const part of PART_KEYS) {
      for (const q of (chunk[part] || []) as ChunkQuestionBase[]) {
        const k = keyOf(q);
        const qNum = Number(q.question_number) || 0;
        if (!k) {
          if (!sawFirstLabeled && !isAnswerOnlyQuestionStub(q)) {
            leadingUnlabeledItems.push({ chunkIdx: cIdx, part, qNum });
            if (part === 'multiple_choice' && qNum > leadingMaxMcNum) {
              leadingMaxMcNum = qNum;
            }
          }
          continue;
        }
        sawFirstLabeled = true;
        if (!firstLabeledKey && !isAnswerOnlyQuestionStub(q)) {
          firstLabeledKey = k;
          firstLabeledChunkIdx = cIdx;
        }
        if (firstLabeledKey && k === firstLabeledKey && !isAnswerOnlyQuestionStub(q)) {
          if (qNum > 0) firstLabeledNumKeys.add(`${part}:${qNum}`);
          if (part === 'multiple_choice' && qNum > 0 && qNum < firstLabeledMinMc) {
            firstLabeledMinMc = qNum;
          }
        }
        if (!isAnswerOnlyQuestionStub(q) && !order.includes(k)) {
          order.push(k);
        }
        if (!displayLabels.has(k) && q.exam_label?.trim() && !isAnswerSectionHeadingText(q.exam_label)) {
          displayLabels.set(k, q.exam_label.trim());
        }
        const candTitle = q.exam_title?.trim();
        if (candTitle && !isAnswerSectionHeadingText(candTitle)) {
          const prevTitle = titles.get(k) || '';
          const prevKey = prevTitle ? normalizeExamLabelKey(prevTitle) : '';
          const candKey = normalizeExamLabelKey(candTitle);
          if (
            !prevTitle ||
            (candKey === k && prevKey !== k) ||
            (candKey === k && candTitle.length > prevTitle.length && candTitle.length <= 160)
          ) {
            titles.set(k, candTitle);
          }
        }
      }
    }
  }

  // Nếu các trang đầu tiên bị AI bỏ sót exam_label trong khi mã đề tiếp theo (VD: Mã đề 102 / ĐỀ SỐ 2) đã xuất hiện ở sau,
  // tự động giữ các câu đầu chưa gắn nhãn thành Đề đầu tiên thay vì gộp nhầm vào Mã đề 102.
  const leadingMaxChunk =
    leadingUnlabeledItems.length > 0
      ? Math.max(...leadingUnlabeledItems.map((item) => item.chunkIdx))
      : -1;
  const overlapsFirstLabeled =
    Boolean(firstLabeledKey) &&
    leadingUnlabeledItems.some(
      (item) => item.qNum > 0 && firstLabeledNumKeys.has(`${item.part}:${item.qNum}`)
    );
  const restartedAfterLeading =
    Boolean(firstLabeledKey) &&
    leadingMaxMcNum >= 3 &&
    firstLabeledMinMc !== Infinity &&
    firstLabeledMinMc <= 2;
  const clearlyNextOrdinalExam =
    Boolean(firstLabeledKey) &&
    leadingUnlabeledItems.length > 0 &&
    leadingMaxChunk < firstLabeledChunkIdx &&
    /^(?:ĐỀ\s*[2-9]\d*|MÃ\s*ĐỀ\s*(?:0*[2-9]|[1-9]\d*[2-9]|010[2-9]|[B-H]))$/i.test(
      firstLabeledKey
    );
  if (overlapsFirstLabeled || restartedAfterLeading || clearlyNextOrdinalExam) {
    const syntheticLeadingKey = firstLabeledKey === 'ĐỀ 1' ? 'ĐỀ ĐẦU TIÊN' : 'ĐỀ 1';
    const syntheticLeadingDisplay =
      syntheticLeadingKey === 'ĐỀ ĐẦU TIÊN'
        ? 'Đề đầu tiên'
        : firstLabeledKey.startsWith('MÃ ĐỀ')
        ? 'Mã đề đầu tiên (Đề 1)'
        : 'ĐỀ SỐ 1';
    if (!order.includes(syntheticLeadingKey)) {
      order.unshift(syntheticLeadingKey);
      displayLabels.set(syntheticLeadingKey, syntheticLeadingDisplay);
    }
  }
  // Phòng trường hợp toàn bộ tài liệu chỉ trích xuất được stub chưa gắn nhãn non-stub nào
  if (order.length === 0) {
    for (const chunk of chunks) {
      for (const part of PART_KEYS) {
        for (const q of (chunk[part] || []) as ChunkQuestionBase[]) {
          const k = keyOf(q);
          if (k && !order.includes(k)) order.push(k);
        }
      }
    }
  }

  const mergedPartHeadings: NonNullable<ParsedExamData['part_headings']> = {};
  for (const chunk of chunks) {
    const ph = chunk.part_headings;
    if (!ph) continue;
    for (const k of PART_KEYS) {
      if (ph[k] && !mergedPartHeadings[k]) {
        mergedPartHeadings[k] = ph[k];
      }
    }
  }

  const base = {
    title: first.title || 'Đề thi',
    description: first.description || '',
    subject: first.subject || fallbackSubject,
    parse_mode: first.parse_mode,
    ...(chunks.some((c) => Boolean(c.pure_convert)) ? { pure_convert: true } : {}),
    ...(Object.keys(mergedPartHeadings).length > 0
      ? { part_headings: mergedPartHeadings }
      : {}),
    model_used:
      Array.from(new Set(chunks.map((c) => c.model_used).filter(Boolean))).join(' / ') ||
      'gemini-2.5-flash',
    skipped_deep_solve: chunks.every((c) => c.skipped_deep_solve !== false),
  };

  // Tài liệu có từ 2 đề trở lên: gộp RIÊNG từng đề (không dồn câu của các đề vào cùng một dãy số)
  if (order.length >= 2) {
    const result: ParsedExamData = {
      ...base,
      multiple_choice: [],
      true_false: [],
      short_answer: [],
      essay: [],
    };
    const firstKey = order[0];
    const resolvedKeyMap = new WeakMap<object, string>();
    let rollingMergedKey = '';
    for (const chunk of chunks) {
      for (const part of PART_KEYS) {
        for (const q of (chunk[part] || []) as ChunkQuestionBase[]) {
          const rawK = keyOf(q);
          if (rawK) {
            rollingMergedKey = rawK;
            resolvedKeyMap.set(q, rawK);
          } else {
            resolvedKeyMap.set(q, rollingMergedKey || firstKey);
          }
        }
      }
    }

    for (const k of order) {
      for (const part of PART_KEYS) {
        const lists = chunks.map((c) =>
          ((c[part] || []) as Array<{
            question_number: number;
            answer_source?: string;
            prompt: string;
            exam_label?: string;
          }>).filter((q) => (resolvedKeyMap.get(q) || keyOf(q) || firstKey) === k)
        );
        const merged = mergeExamPartItems(lists, true).map((q) => ({
          ...q,
          exam_label: displayLabels.get(k) || k,
          ...(titles.get(k) ? { exam_title: titles.get(k) } : {}),
        }));
        (result[part] as unknown as typeof merged).push(...merged);
      }
    }
    return result;
  }

  return {
    ...base,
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
  rateLimitedModels?: string[];
  rateLimitedModelDetails?: Array<{ model: string; kind: string }>;
  skippedDeepSolve?: boolean;
  textOnlyPage?: boolean;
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

  const directPagesCount = chunkPayloads.filter((c) => c.payload.modelUsed === 'pdf-direct').length;
  const textOnlyPagesCount = chunkPayloads.filter((c) => c.payload.textOnlyPage).length;

  return {
    fileCount,
    totalCount: allQs.length,
    handwrittenRebuiltCount,
    printedOriginalFigureCount,
    skippedDeepSolve: chunkPayloads.every((c) =>
      Boolean(c.payload.skippedDeepSolve ?? c.exam.skipped_deep_solve)
    ),
    ...(directPagesCount > 0 ? { directPagesCount } : {}),
    ...(textOnlyPagesCount > 0 ? { textOnlyPagesCount } : {}),
    modelUsed: usedModels.join(' / ') || 'gemini-2.5-flash',
    mode: parseMode,
    processedFiles: processedNames,
    warnings: mergedWarnings,
  };
}

export interface ExamParseResumeCheckpoint {
  nextSlotIndex: number;
  totalVisualPages: number;
  docxDone: boolean;
  completedDocxCount?: number;
  chunkPayloads: Array<{ payload: ParseApiPayload; exam: ParsedExamData }>;
  examLabelState: ExamLabelState;
  pausedAtPage: number;
  pauseReason: 'quota_exhausted' | 'user_paused';
  pauseMessage: string;
  pausedAtTimestamp: number;
}

export function isQuotaOrRateLimitPauseError(err: unknown): boolean {
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    status === 429 ||
    status === 503 ||
    /429|resource_exhausted|rate[_\s-]*limit|quota|hết hạn mức|quá hạn mức|vượt giới hạn|vượt hạn mức|limit:\s*0|tạm quá tải|overloaded|high demand|503|504|unavailable/i.test(
      msg
    )
  );
}

export async function runQueuedExamFilesParse(params: {
  queuedFiles: QueuedExamFile[];
  subject: string;
  parseMode: ExamParseMode;
  solveScope?: ExamSolveScope;
  documentSourceHint?: DocumentSourceHint;
  skipMissingSolve?: boolean;
  pureConvert?: boolean;
  customInstruction?: string;
  savedKey?: string;
  availableKeyCount?: number;
  resumeCheckpoint?: ExamParseResumeCheckpoint | null;
  existingSourcePages?: RenderedExamPage[];
  shouldPause?: () => boolean;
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
  paused?: boolean;
  pauseReason?: 'quota_exhausted' | 'user_paused';
  pauseMessage?: string;
  checkpoint?: ExamParseResumeCheckpoint;
}> {
  const {
    queuedFiles,
    subject,
    parseMode,
    solveScope = 'essay_and_vdc',
    documentSourceHint = 'auto',
    skipMissingSolve = false,
    pureConvert = false,
    customInstruction,
    savedKey = '',
    availableKeyCount = 1,
    resumeCheckpoint = null,
    existingSourcePages = [],
    shouldPause,
    onStatus,
    onProgress,
    onPartialExam,
    onNeedGeminiKey,
  } = params;

  if (queuedFiles.length === 0) {
    throw new Error('Vui lòng chọn hoặc kéo thả ít nhất 1 file PDF, ảnh hoặc bài viết tay.');
  }

  for (const item of queuedFiles) {
    if (item.error || item.kind !== 'pdf') continue;
    if (item.pdfPageRangeInput && item.pdfPageRangeInput.trim()) {
      const rangeCheck = parsePdfPageRangeInput(
        item.pdfPageRangeInput,
        item.pdfTotalPages ?? null
      );
      if (!rangeCheck.isValid) {
        throw new Error(
          `Tệp "${item.name}": ${rangeCheck.error || 'Phạm vi trang PDF không hợp lệ.'}`
        );
      }
    }
  }

  onStatus?.(
    resumeCheckpoint
      ? `Đang khôi phục tiến trình từ Trang ${resumeCheckpoint.pausedAtPage}...`
      : `Đang chuẩn bị ${queuedFiles.length} tệp đính kèm...`
  );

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
          const rangeText = item.pdfPageRangeInput?.trim() || '';
          const handle = await openPdfDocumentForStreaming(
            item.file,
            (msg) =>
              onStatus?.(`Đang chuẩn bị tệp ${i + 1}/${queuedFiles.length} · ${msg}`),
            rangeText ? { pageRangeInput: rangeText } : undefined
          );
          pdfHandles.push(handle);
          if (handle.numPages === 0 || handle.selectedPages.length === 0) {
            warnings.push(`${item.name}: không trích xuất được trang PDF nào.`);
            continue;
          }
          if (handle.ignoredOutOfRangePages && handle.ignoredOutOfRangePages.length > 0) {
            warnings.push(
              `${item.name}: đã tự động bỏ qua ${handle.ignoredOutOfRangePages.length} trang ngoài phạm vi 1-${handle.numPages}.`
            );
          }
          if (handle.trailingAnswerKeyHint) {
            trailingHints.push(handle.trailingAnswerKeyHint);
          }
          processedSourceNames.push(item.name);
          for (const localP of handle.selectedPages) {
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

    for (const df of docxFiles) {
      if (df.size > 4.2 * 1024 * 1024) {
        throw new Error(
          `Tệp Word "${df.name}" (${formatUploadFileSize(df.size)}) vượt giới hạn 4.2 MB của Vercel. Vui lòng tách nhỏ tệp trước khi tải lên.`
        );
      }
    }
    const trimmedCustomInstruction = (customInstruction || '').trim().slice(0, 1500);
    const hasCustomSolveDirective = Boolean(
      trimmedCustomInstruction &&
        !pureConvert &&
        !/(?:không\s*(?:cần\s*)?giải\s*(?:bất\s*kỳ|nào|hết|câu\s*nào|chi\s*tiết\s*nào)|chỉ\s*(?:bóc|trích(?:\s*xuất)?)\s*(?:đề|nội\s*dung|lấy\s*đáp\s*án))/i.test(
          trimmedCustomInstruction
        )
    );

    const summaryTitleName =
      processedSourceNames.length === 1
        ? processedSourceNames[0]
        : `${processedSourceNames.length} tệp (${processedSourceNames.slice(0, 2).join(', ')}${
            processedSourceNames.length > 2 ? ', ...' : ''
          })`;

    const trailingAnswerKeyHint = trailingHints.join('\n\n').slice(0, 5200);
    const examLabelState: ExamLabelState = resumeCheckpoint?.examLabelState
      ? {
          ...resumeCheckpoint.examLabelState,
          lastNumByPart: { ...resumeCheckpoint.examLabelState.lastNumByPart },
          seenKeys: [...resumeCheckpoint.examLabelState.seenKeys],
        }
      : createExamLabelState();

    const buildExamHeadingHints = (pages: RenderedExamPage[]): string =>
      pages
        .flatMap((p) =>
          (p.examHeadings || []).map((h) => {
            const titleNote = h.title && h.title !== h.label ? ` | Tiêu đề="${h.title}"` : '';
            const ansNote = h.isAnswerSection ? ' [MỤC ĐÁP ÁN/LỜI GIẢI]' : '';
            return `- Trang ${p.pageNumber}: Nhãn="${h.label}"${titleNote}${ansNote} (y≈${h.y}/1000)`;
          })
        )
        .join('\n');

    const modelCooldownUntil = new Map<string, { until: number; reason: string }>();
    let stickyPreferredModel = 'gemini-2.5-flash';
    let hasCompletedSlice = false;
    let lastRateLimitOrFallbackAt = 0;

    const getActiveAvoidModels = (): string[] => {
      const now = Date.now();
      const avoided: string[] = [];
      for (const [m, info] of Array.from(modelCooldownUntil.entries())) {
        if (info.until > now) avoided.push(m);
        else modelCooldownUntil.delete(m);
      }
      return avoided;
    };

    const getEffectivePreferredModel = (): string => {
      const now = Date.now();
      const primaryCooldown = modelCooldownUntil.get('gemini-2.5-flash');
      if (!primaryCooldown || primaryCooldown.until <= now) {
        return 'gemini-2.5-flash';
      }
      const stickyCooldown = modelCooldownUntil.get(stickyPreferredModel);
      if (stickyCooldown && stickyCooldown.until > now) {
        return 'gemini-2.5-flash-lite';
      }
      return stickyPreferredModel || 'gemini-2.5-flash-lite';
    };

    const getActiveModelStatusTag = (): string => {
      const activeModelHint = getEffectivePreferredModel();
      return activeModelHint === 'gemini-2.5-flash'
        ? 'ưu tiên gemini-2.5-flash'
        : `tự chuyển nhanh ${activeModelHint}`;
    };

    const recordSliceModelOutcome = (payload: ParseApiPayload) => {
      const now = Date.now();
      let hitLimiter = false;
      if (Array.isArray(payload.rateLimitedModelDetails)) {
        for (const item of payload.rateLimitedModelDetails) {
          if (!item?.model) continue;
          const isLongCooldown =
            item.kind === 'daily_quota' ||
            item.kind === 'zero_limit' ||
            item.kind === 'not_found';
          const ttl = isLongCooldown ? 600_000 : 45_000;
          modelCooldownUntil.set(item.model, { until: now + ttl, reason: item.kind });
          hitLimiter = true;
        }
      } else if (Array.isArray(payload.rateLimitedModels)) {
        for (const m of payload.rateLimitedModels) {
          if (!m) continue;
          modelCooldownUntil.set(m, { until: now + 45_000, reason: 'rate_limit' });
          hitLimiter = true;
        }
      }
      if (payload.modelUsed) {
        stickyPreferredModel = payload.modelUsed;
        if (payload.modelUsed !== 'gemini-2.5-flash' && !modelCooldownUntil.has('gemini-2.5-flash')) {
          modelCooldownUntil.set('gemini-2.5-flash', {
            until: now + 45_000,
            reason: 'fallback_downgrade',
          });
          hitLimiter = true;
        } else if (payload.modelUsed === 'gemini-2.5-flash') {
          modelCooldownUntil.delete('gemini-2.5-flash');
        }
      }
      hasCompletedSlice = true;
      if (hitLimiter) {
        lastRateLimitOrFallbackAt = now;
      }
    };

    const recordClientFailureHint = (attemptedModel: string, kind: 'rate_limit' | 'overload' | 'timeout') => {
      const now = Date.now();
      if (attemptedModel === 'gemini-2.5-flash') {
        modelCooldownUntil.set('gemini-2.5-flash', { until: now + 45_000, reason: kind });
        stickyPreferredModel = 'gemini-2.5-flash-lite';
      }
      lastRateLimitOrFallbackAt = now;
    };

    const isFastConvertMode =
      parseMode === 'extract_with_answers' && documentSourceHint !== 'handwritten';
    const isCompactBatchMode =
      documentSourceHint !== 'handwritten' &&
      (parseMode === 'extract_with_answers' || solveScope === 'essay_and_vdc');

    const sendSliceParseRequest = async (opts: {
      slicePages: RenderedExamPage[];
      sliceManifest: SliceManifestItem[];
      sliceDocxFiles: File[];
      chunkLabel?: string;
      keyOffset?: number;
      contextLabelOverride?: string;
      partContextHint?: PdfQuestionPart | null;
      prevPageTailText?: string;
      nextPageHeadText?: string;
      requestTimeoutMs?: number;
      textOnlyMode?: boolean;
    }): Promise<ParseApiPayload> => {
      const execFetch = async (attempt: number) => {
        const formData = new FormData();
        formData.append('fileName', summaryTitleName);
        formData.append('parseMode', parseMode);
        formData.append('solveScope', solveScope);
        formData.append('subject', subject);
        formData.append('documentSourceHint', documentSourceHint);
        const hasDocumentProvidedAnswers =
          parseMode === 'extract_with_answers' &&
          (Boolean(trailingAnswerKeyHint) ||
            queuedFiles.some((f) =>
              /(?:đáp\s*án|dap\s*an|lời\s*giải|loi\s*giai|hướng\s*dẫn\s*(?:giải|chấm)|key|solution)/i.test(
                f.name || ''
              )
            ));
        if (skipMissingSolve || pureConvert || hasDocumentProvidedAnswers) {
          formData.append('skipMissingSolve', 'true');
        }
        if (pureConvert) {
          formData.append('pureConvert', 'true');
        }
        if (trimmedCustomInstruction) {
          formData.append('customInstruction', trimmedCustomInstruction);
        }
        if (opts.textOnlyMode) {
          formData.append('textOnlyMode', 'true');
        }
        if (opts.partContextHint) {
          formData.append('partContextHint', opts.partContextHint);
        }
        if (opts.prevPageTailText) {
          formData.append('prevPageTailText', opts.prevPageTailText);
        }
        if (opts.nextPageHeadText) {
          formData.append('nextPageHeadText', opts.nextPageHeadText);
        }
        const preferredModel = getEffectivePreferredModel();
        if (preferredModel) {
          formData.append('preferredModel', preferredModel);
        }
        const avoidModels = getActiveAvoidModels();
        if (avoidModels.length > 0) {
          formData.append('avoidModels', JSON.stringify(avoidModels));
        }
        if (hasCompletedSlice) {
          formData.append('skipModelDiscovery', 'true');
        }
        const effectiveKeyOffset = Math.max(0, Math.floor((opts.keyOffset || 0) + attempt));
        if (effectiveKeyOffset > 0) {
          formData.append('keyOffset', String(effectiveKeyOffset));
        }
        formData.append('manifest', JSON.stringify(opts.sliceManifest));
        if (opts.chunkLabel) {
          formData.append('chunkLabel', opts.chunkLabel);
        }
        const effectiveContextLabel =
          opts.contextLabelOverride !== undefined
            ? opts.contextLabelOverride
            : examLabelState.lastLabel;
        if (effectiveContextLabel) {
          formData.append('examContextLabel', effectiveContextLabel);
        }
        if (examLabelState.seenKeys.length > 0) {
          formData.append('knownExamLabels', examLabelState.seenKeys.join(', '));
        }
        const headingHints = buildExamHeadingHints(opts.slicePages);
        if (headingHints) {
          formData.append('examHeadingHints', headingHints);
        }
        if (opts.slicePages.some((p) => p.isAnswerSectionPage)) {
          formData.append('isAnswerSectionPage', 'true');
        }
        if (trailingAnswerKeyHint && parseMode === 'extract_with_answers') {
          formData.append('trailingAnswerKeyText', trailingAnswerKeyHint);
        }

        opts.slicePages.forEach((p) => {
          if (opts.textOnlyMode) {
            formData.append('pageTexts', p.extractedText || '');
          } else if (p.uploadFile) {
            formData.append('pages', p.uploadFile);
            formData.append('pageTexts', p.extractedText || '');
            formData.append(
              'pageFigureHints',
              formatPdfFigureCandidatesHint(p.operatorMeta?.detectedFigureBoxes, p.textLines)
            );
          }
        });
        opts.sliceDocxFiles.forEach((docxFile) => {
          formData.append('docxFiles', docxFile);
        });
        if (savedKey) {
          formData.append('geminiApiKey', savedKey);
        }

        const timeoutMs =
          opts.requestTimeoutMs ??
          (isCompactBatchMode
            ? opts.textOnlyMode
              ? 16_000
              : attempt === 0
              ? 22_000
              : 26_000
            : 42_000);
        const fetchAbortCtrl = new AbortController();
        const timeoutTimer = setTimeout(() => {
          fetchAbortCtrl.abort(
            new Error(
              `HTTP 504: Quá thời gian chờ ${Math.round(timeoutMs / 1000)}s — chuyển nhanh Key / model dự phòng.`
            )
          );
        }, timeoutMs);

        let response: Response;
        try {
          response = await fetch('/api/parse-exam', {
            method: 'POST',
            headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
            body: formData,
            signal: fetchAbortCtrl.signal,
          });
        } catch (fetchErr) {
          if (fetchAbortCtrl.signal.aborted) {
            const timeoutErr = new Error(
              `HTTP 504: Quá thời gian chờ ${Math.round(timeoutMs / 1000)}s (timeout).`
            ) as Error & { status?: number };
            timeoutErr.status = 504;
            throw timeoutErr;
          }
          throw fetchErr;
        } finally {
          clearTimeout(timeoutTimer);
        }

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

        return { response, payload, attemptedModel: preferredModel };
      };

      const maxRetries = 3;
      let lastRes: { response: Response; payload: ParseApiPayload } | null = null;
      let lastThrown: unknown = null;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        const attemptedModelForRun = getEffectivePreferredModel();
        try {
          const res = await execFetch(attempt);
          lastRes = res;
          if (res.response.ok && res.payload.exam) {
            recordSliceModelOutcome(res.payload);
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

          recordClientFailureHint(
            attemptedModelForRun,
            res.response.status === 504 ? 'timeout' : res.response.status === 503 ? 'overload' : 'rate_limit'
          );
          const waitMs = (attempt + 1) * 750 + Math.round(Math.random() * 250);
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
          recordClientFailureHint(
            attemptedModelForRun,
            status === 504 || /timeout|quá thời gian/i.test(msg) ? 'timeout' : 'rate_limit'
          );
          const waitMs = (attempt + 1) * 750 + Math.round(Math.random() * 250);
          onStatus?.(
            `${opts.chunkLabel ? `${opts.chunkLabel}: ` : ''}Đang chuyển Key / thử nhanh qua gemini-2.5-flash-lite...`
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

    const chunkPayloads: Array<{ payload: ParseApiPayload; exam: ParsedExamData }> =
      resumeCheckpoint?.chunkPayloads ? [...resumeCheckpoint.chunkPayloads] : [];
    const allSourcePages: RenderedExamPage[] =
      existingSourcePages.length > 0
        ? existingSourcePages.map((p) => {
            const slot = visualSlots.find((s) => s.globalPage === p.pageNumber);
            if (slot && slot.kind === 'pdf') {
              return {
                ...p,
                loadHiResCanvas: () => slot.handle.renderSingleCanvas(slot.localPage),
              };
            }
            return p;
          })
        : [];
    const shouldFreeCanvasPerChunk = totalVisualPages > 8;
    const isSingleSourceDoc = processedSourceNames.length === 1;
    let completedDocxCount = resumeCheckpoint?.docxDone
      ? docxManifest.length
      : Math.max(0, resumeCheckpoint?.completedDocxCount ?? 0);
    let docxDone = completedDocxCount >= docxManifest.length;

    const buildCurrentMergedAndSummary = (): {
      exam: ParsedExamData;
      summary: ExamFileParseSummary;
    } => {
      const merged: ParsedExamData =
        chunkPayloads.length === 0
          ? {
              title: summaryTitleName || 'Tài liệu chuyển đổi',
              description: '',
              subject,
              parse_mode: parseMode,
              multiple_choice: [],
              true_false: [],
              short_answer: [],
              essay: [],
            }
          : chunkPayloads.length === 1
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
      return { exam: merged, summary: summarySnapshot };
    };

    const emitPartialSnapshot = () => {
      if (chunkPayloads.length === 0) return;
      onPartialExam?.(buildCurrentMergedAndSummary());
    };

    const buildPausedReturn = (opts: {
      nextSlotIndex: number;
      pauseReason: 'quota_exhausted' | 'user_paused';
      pauseMessage: string;
    }) => {
      const snap = buildCurrentMergedAndSummary();
      const pausedAtPage = Math.min(
        Math.max(1, totalVisualPages),
        opts.nextSlotIndex + 1
      );
      const checkpoint: ExamParseResumeCheckpoint = {
        nextSlotIndex: opts.nextSlotIndex,
        totalVisualPages,
        docxDone,
        completedDocxCount,
        chunkPayloads: [...chunkPayloads],
        examLabelState: {
          ...examLabelState,
          lastNumByPart: { ...examLabelState.lastNumByPart },
          seenKeys: [...examLabelState.seenKeys],
        },
        pausedAtPage,
        pauseReason: opts.pauseReason,
        pauseMessage: opts.pauseMessage,
        pausedAtTimestamp: Date.now(),
      };
      onPartialExam?.(snap);
      return {
        exam: snap.exam,
        sourcePages: allSourcePages,
        summary: snap.summary,
        paused: true,
        pauseReason: opts.pauseReason,
        pauseMessage: opts.pauseMessage,
        checkpoint,
      };
    };

    // Bước A: Nếu có file Word (.docx) kèm theo, xử lý từng tệp Word (.docx) độc lập để chống quá tải / timeout khi nạp nhiều file
    if (docxFiles.length > 0 && !docxDone) {
      for (let dIdx = completedDocxCount; dIdx < docxManifest.length; dIdx += 1) {
        if (shouldPause?.()) {
          return buildPausedReturn({
            nextSlotIndex: 0,
            pauseReason: 'user_paused',
            pauseMessage: `Đã tạm dừng ở tệp Word ${dIdx + 1}/${docxManifest.length}.`,
          });
        }
        const entry = docxManifest[dIdx];
        const docxFile =
          typeof entry.docxIndex === 'number' ? docxFiles[entry.docxIndex] : docxFiles[dIdx];
        if (!docxFile) continue;
        const docxLabel =
          docxManifest.length > 1
            ? `Tệp Word ${dIdx + 1}/${docxManifest.length}: ${entry.name}`
            : `Tệp Word: ${entry.name}`;
        const docxMsg = `Đang xử lý ${docxLabel} (OMML & ảnh XML · ${getActiveModelStatusTag()})...`;
        onStatus?.(docxMsg);
        onProgress?.({
          currentPage: 0,
          totalPages: totalVisualPages,
          percent:
            totalVisualPages > 0
              ? Math.max(2, Math.round(((dIdx + 1) / Math.max(1, docxManifest.length)) * 8))
              : Math.min(95, Math.round(((dIdx + 0.5) / Math.max(1, docxManifest.length)) * 100)),
          message: docxMsg,
        });
        try {
          const singleManifest = [{ ...entry, order: dIdx + 1, docxIndex: 0 }];
          const docxPayload = await sendSliceParseRequest({
            slicePages: [],
            sliceManifest: singleManifest,
            sliceDocxFiles: [docxFile],
            chunkLabel: docxLabel,
          });
          chunkPayloads.push({
            payload: docxPayload,
            exam: assignExamLabelsToChunk(docxPayload.exam!, examLabelState),
          });
          completedDocxCount = dIdx + 1;
          docxDone = completedDocxCount >= docxManifest.length;
          emitPartialSnapshot();
        } catch (docxErr) {
          if (isQuotaOrRateLimitPauseError(docxErr)) {
            const msg = sanitizeFriendlyErrorMessage(
              docxErr,
              'API Key tạm quá hạn mức. Vui lòng tạm dừng ít phút hoặc đổi Key rồi bấm Tiếp tục.'
            );
            return buildPausedReturn({
              nextSlotIndex: 0,
              pauseReason: 'quota_exhausted',
              pauseMessage: msg,
            });
          }
          throw docxErr;
        }
      }
      docxDone = true;
    }

    // Bước B: Ưu tiên kiểm tra & bóc tách trực tiếp trang PDF (0 gọi AI) -> trang cần AI chạy gọn từng trang / cụm nhỏ
    if (totalVisualPages > 0) {
      const modeDesc =
        parseMode === 'extract_with_answers'
          ? documentSourceHint === 'handwritten'
            ? 'nhận diện viết tay & vẽ hình SGK'
            : 'bảo toàn nội dung & hình gốc'
          : 'tự giải chi tiết';

      const resolvedSubjectForPdf = normalizeExamSubject(subject, summaryTitleName);
      const effectiveKeyCount = Math.max(1, Math.min(5, Math.floor(availableKeyCount || 1)));
      const parallelBatchSize =
        totalVisualPages > 1 && documentSourceHint !== 'handwritten'
          ? effectiveKeyCount >= 3
            ? 3
            : effectiveKeyCount === 2
            ? 2
            : 1
          : 1;

      // Luôn gửi 1 trang/request để giảm tối đa dung lượng ảnh gửi đi & tránh timeout trên mỗi lượt AI
      const defaultChunkSize = 1;

      type SlotInspectionEntry =
        | {
            mode: 'pdf_inspected';
            page: RenderedExamPage;
            strategyRes: ReturnType<typeof classifyPdfPageExtractionStrategy>;
          }
        | { mode: 'vision_required' };

      const inspectedCache = new Map<number, SlotInspectionEntry>();
      const endingPartBySlot = new Map<number, PdfQuestionPart | null>();

      const areContiguousPdfSlots = (a?: VisualSlot, b?: VisualSlot): boolean =>
        Boolean(
          a &&
            b &&
            a.kind === 'pdf' &&
            b.kind === 'pdf' &&
            a.handle === b.handle &&
            a.localPage + 1 === b.localPage
        );

      const formatPageSlotLabel = (p: RenderedExamPage): string =>
        p.sourcePageNumber && p.sourcePageNumber !== p.pageNumber
          ? `Trang ${p.pageNumber}/${totalVisualPages} (gốc tr. ${p.sourcePageNumber})`
          : `Trang ${p.pageNumber}/${totalVisualPages}`;

      const inferEndingPartFromParsedExam = (
        exam?: ParsedExamData | null
      ): PdfQuestionPart | null => {
        if (!exam) return null;
        if ((exam.essay || []).length > 0) return 'essay';
        if ((exam.short_answer || []).length > 0) return 'short_answer';
        if ((exam.true_false || []).length > 0) return 'true_false';
        if ((exam.multiple_choice || []).length > 0) return 'multiple_choice';
        return null;
      };

      const inspectSlotEntry = async (slotIdx: number): Promise<SlotInspectionEntry> => {
        const cached = inspectedCache.get(slotIdx);
        if (cached) return cached;

        let initialActivePart: PdfQuestionPart | null = null;
        if (
          slotIdx > 0 &&
          areContiguousPdfSlots(visualSlots[slotIdx - 1], visualSlots[slotIdx])
        ) {
          if (!endingPartBySlot.has(slotIdx - 1) && visualSlots[slotIdx - 1]?.kind === 'pdf') {
            await inspectSlotEntry(slotIdx - 1);
          }
          initialActivePart = endingPartBySlot.get(slotIdx - 1) ?? null;
        }

        const slot = visualSlots[slotIdx];
        if (!slot || slot.kind !== 'pdf' || typeof slot.handle.inspectSinglePage !== 'function') {
          const entry: SlotInspectionEntry = { mode: 'vision_required' };
          inspectedCache.set(slotIdx, entry);
          if (!endingPartBySlot.has(slotIdx)) {
            endingPartBySlot.set(slotIdx, initialActivePart);
          }
          return entry;
        }

        const page = await slot.handle.inspectSinglePage(slot.localPage, slot.globalPage);
        const endingPart = detectEndingActivePartFromTextLines(page.textLines, initialActivePart);
        endingPartBySlot.set(slotIdx, endingPart);
        const strategyRes = classifyPdfPageExtractionStrategy({
          pageNumber: page.pageNumber,
          extractedText: page.extractedText || '',
          hasTextLayer: Boolean(page.hasTextLayer),
          textLines: page.textLines || [],
          examHeadings: page.examHeadings || [],
          isAnswerSectionPage: Boolean(page.isAnswerSectionPage),
          operatorMeta: page.operatorMeta,
          textQualityMeta: page.textQualityMeta,
          parseMode,
          documentSourceHint,
          subject: resolvedSubjectForPdf,
          skipMissingSolve: Boolean(pureConvert || skipMissingSolve),
          pureConvert,
          hasCustomInstruction: hasCustomSolveDirective,
          hasTrailingAnswerKey: Boolean(trailingAnswerKeyHint),
          initialActivePart,
          fallbackTitle: summaryTitleName,
        });
        const entry: SlotInspectionEntry = { mode: 'pdf_inspected', page, strategyRes };
        inspectedCache.set(slotIdx, entry);
        return entry;
      };

      const getNeighborPageContext = async (
        slotIndex: number,
        rollingPartOverride?: PdfQuestionPart | null
      ): Promise<{
        partContextHint: PdfQuestionPart | null;
        prevPageTailText: string;
        nextPageHeadText: string;
      }> => {
        const isPrevContiguous =
          slotIndex > 0 &&
          areContiguousPdfSlots(visualSlots[slotIndex - 1], visualSlots[slotIndex]);
        const isNextContiguous =
          slotIndex + 1 < totalVisualPages &&
          areContiguousPdfSlots(visualSlots[slotIndex], visualSlots[slotIndex + 1]);

        let partContextHint: PdfQuestionPart | null = isPrevContiguous
          ? rollingPartOverride ?? null
          : null;
        if (!partContextHint && isPrevContiguous) {
          if (!endingPartBySlot.has(slotIndex - 1) && visualSlots[slotIndex - 1]?.kind === 'pdf') {
            await inspectSlotEntry(slotIndex - 1);
          }
          partContextHint = endingPartBySlot.get(slotIndex - 1) ?? null;
        }
        let prevPageTailText = '';
        if (isPrevContiguous) {
          const prevCached = inspectedCache.get(slotIndex - 1);
          if (prevCached?.mode === 'pdf_inspected' && prevCached.page.extractedText) {
            prevPageTailText = prevCached.page.extractedText.trim().slice(-500);
          }
        }
        let nextPageHeadText = '';
        if (isNextContiguous) {
          const nextEntry = await inspectSlotEntry(slotIndex + 1);
          if (nextEntry.mode === 'pdf_inspected' && nextEntry.page.extractedText) {
            nextPageHeadText = nextEntry.page.extractedText.trim().slice(0, 500);
          }
        }
        return { partContextHint, prevPageTailText, nextPageHeadText };
      };

      const materializeSlicePages = async (
        sliceSlots: VisualSlot[],
        renderTier: 'scan' | 'hires' = documentSourceHint === 'handwritten' ? 'hires' : 'scan'
      ): Promise<RenderedExamPage[]> => {
        const renderedSlice: RenderedExamPage[] = [];
        for (const slot of sliceSlots) {
          if (slot.kind === 'pdf') {
            const pages = await slot.handle.renderPageRange(
              slot.localPage,
              slot.localPage,
              slot.globalPage - slot.localPage,
              undefined,
              { renderTier }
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

      const pushRenderedSourcePages = (rendered: RenderedExamPage[]) => {
        for (const p of rendered) {
          const idxExisting = allSourcePages.findIndex((ex) => ex.pageNumber === p.pageNumber);
          if (idxExisting >= 0) allSourcePages[idxExisting] = p;
          else allSourcePages.push(p);
        }
      };

      const commitDirectPdfPage = async (
        slotIdx: number,
        page: RenderedExamPage,
        strategyRes: ReturnType<typeof classifyPdfPageExtractionStrategy>
      ): Promise<void> => {
        pushRenderedSourcePages([page]);
        const singleLabel = formatPageSlotLabel(page);
        const directMsg =
          strategyRes.strategy === 'skip_empty_or_cover'
            ? `${singleLabel}: bỏ qua trang trống / bìa (0 gọi AI)`
            : strategyRes.strategy === 'direct_local_answer_key'
            ? `${singleLabel}: bóc tách trực tiếp Bảng đáp án PDF (0 gọi AI)...`
            : `${singleLabel}: bóc tách trực tiếp văn bản & hình PDF (0 gọi AI)...`;
        onStatus?.(directMsg);

        let directExam = strategyRes.directExam!;
        const hasAnyFigureToCrop = [
          ...directExam.multiple_choice,
          ...directExam.true_false,
          ...directExam.short_answer,
          ...directExam.essay,
        ].some((q) => Array.isArray(q.figure_bbox) && q.figure_bbox.length === 4);

        if (hasAnyFigureToCrop) {
          directExam = await attachCroppedFiguresFromPages(
            directExam,
            [page],
            (cropMsg) => onStatus?.(`${singleLabel}: ${cropMsg}`)
          );
          if (shouldFreeCanvasPerChunk) {
            releaseRenderedPageMemory(page);
          }
        }

        const labeled =
          strategyRes.strategy === 'skip_empty_or_cover'
            ? directExam
            : assignExamLabelsToChunk(
                directExam,
                examLabelState,
                page.examHeadings || [],
                {
                  pageLines: page.textLines,
                  isAnswerSectionPage: Boolean(page.isAnswerSectionPage),
                }
              );
        const pagePartHeadings = extractPartHeadingsFromTextLines(page.textLines);
        const mergedDirectPartHeadings = {
          ...pagePartHeadings,
          ...(labeled.part_headings || {}),
        };

        chunkPayloads.push({
          payload: {
            modelUsed: 'pdf-direct',
            skippedDeepSolve: true,
            processedFiles: [page.sourceName || summaryTitleName],
          },
          exam: {
            ...labeled,
            ...(Object.keys(mergedDirectPartHeadings).length > 0
              ? { part_headings: mergedDirectPartHeadings }
              : {}),
          },
        });

        onProgress?.({
          currentPage: page.pageNumber,
          totalPages: totalVisualPages,
          percent: Math.min(
            99,
            Math.max(1, Math.round(((slotIdx + 1) / totalVisualPages) * 100))
          ),
          message: directMsg,
        });
        emitPartialSnapshot();
      };

      const processSingleSlicePage = async (
        singlePage: RenderedExamPage,
        slotIndex: number,
        textOnlyMode = false
      ): Promise<ExamParseResumeCheckpoint | null> => {
        if (shouldPause?.()) {
          return buildPausedReturn({
            nextSlotIndex: slotIndex,
            pauseReason: 'user_paused',
            pauseMessage: `Đã tạm dừng theo yêu cầu tại Trang ${slotIndex + 1}/${totalVisualPages}.`,
          }).checkpoint!;
        }

        const singleLabel = formatPageSlotLabel(singlePage);
        const subMsg = textOnlyMode
          ? `Đang chuẩn hóa văn bản thuần ${singleLabel} (không gửi ảnh · ${getActiveModelStatusTag()})...`
          : `Đang xử lý ${singleLabel} (${modeDesc} · ${getActiveModelStatusTag()})...`;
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

        try {
          const neighborCtx = await getNeighborPageContext(slotIndex);
          const subPayload = await sendSliceParseRequest({
            slicePages: [singlePage],
            sliceManifest: buildRelativeSliceManifest([singlePage], summaryTitleName),
            sliceDocxFiles: [],
            chunkLabel: singleLabel,
            partContextHint: neighborCtx.partContextHint,
            prevPageTailText: neighborCtx.prevPageTailText,
            nextPageHeadText: neighborCtx.nextPageHeadText,
            textOnlyMode,
          });
          if (textOnlyMode) {
            subPayload.textOnlyPage = true;
          }
          const shiftedSub = shiftSliceFigures(
            subPayload.exam!,
            singlePage.pageNumber - 1,
            1
          );
          const croppedSub = textOnlyMode
            ? shiftedSub
            : await attachCroppedFiguresFromPages(
                shiftedSub,
                [singlePage],
                (cropMsg) => onStatus?.(`${singleLabel}: ${cropMsg}`)
              );
          if (shouldFreeCanvasPerChunk && !textOnlyMode) {
            releaseRenderedPageMemory(singlePage);
          }
          const labeledSub = assignExamLabelsToChunk(
            croppedSub,
            examLabelState,
            singlePage.examHeadings || [],
            {
              pageLines: singlePage.textLines,
              isAnswerSectionPage: singlePage.isAnswerSectionPage,
            }
          );
          const singlePartHeadings = extractPartHeadingsFromTextLines(singlePage.textLines);
          const parsedEndPart = inferEndingPartFromParsedExam(labeledSub);
          if (parsedEndPart && (!endingPartBySlot.get(slotIndex) || !singlePage.hasTextLayer)) {
            endingPartBySlot.set(slotIndex, parsedEndPart);
          }
          chunkPayloads.push({
            payload: subPayload,
            exam: {
              ...labeledSub,
              ...(Object.keys(singlePartHeadings).length > 0
                ? {
                    part_headings: {
                      ...singlePartHeadings,
                      ...(labeledSub.part_headings || {}),
                    },
                  }
                : {}),
            },
          });
          emitPartialSnapshot();
          return null;
        } catch (err) {
          if (shouldFreeCanvasPerChunk && !textOnlyMode) {
            releaseRenderedPageMemory(singlePage);
          }
          if (isQuotaOrRateLimitPauseError(err)) {
            const msg = sanitizeFriendlyErrorMessage(
              err,
              `API Key tạm quá hạn mức tại ${singleLabel}. Đã lưu toàn bộ kết quả trước đó — hãy nghỉ ít phút hoặc đổi Key rồi bấm Tiếp tục.`
            );
            return buildPausedReturn({
              nextSlotIndex: slotIndex,
              pauseReason: 'quota_exhausted',
              pauseMessage: msg,
            }).checkpoint!;
          }
          throw err;
        }
      };

      const processVisualRange = async (
        startIdx: number,
        endExclusive: number
      ): Promise<ReturnType<typeof buildPausedReturn> | null> => {
        if (shouldPause?.()) {
          return buildPausedReturn({
            nextSlotIndex: startIdx,
            pauseReason: 'user_paused',
            pauseMessage: `Đã tạm dừng theo yêu cầu tại Trang ${startIdx + 1}/${totalVisualPages}.`,
          });
        }

        const sliceSlots = visualSlots.slice(startIdx, endExclusive);
        if (sliceSlots.length === 0) return null;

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
        pushRenderedSourcePages(slicePages);

        // Nếu gộp 2 trang mà tổng dung lượng nặng (> 950 KB), tự chia thành từng trang đơn
        const sliceUploadBytes = slicePages.reduce(
          (sum, p) => sum + (p.uploadFile?.size || 0),
          0
        );
        if (slicePages.length > 1 && sliceUploadBytes > 950 * 1024) {
          for (let subIdx = 0; subIdx < slicePages.length; subIdx += 1) {
            const singlePage = slicePages[subIdx];
            const pausedCkpt = await processSingleSlicePage(singlePage, startIdx + subIdx);
            if (pausedCkpt) {
              for (let k = subIdx + 1; k < slicePages.length; k += 1) {
                if (shouldFreeCanvasPerChunk) releaseRenderedPageMemory(slicePages[k]);
              }
              return buildPausedReturn({
                nextSlotIndex: pausedCkpt.nextSlotIndex,
                pauseReason: pausedCkpt.pauseReason,
                pauseMessage: pausedCkpt.pauseMessage,
              });
            }
            if (subIdx + 1 < slicePages.length) {
              await new Promise((r) => setTimeout(r, 420));
            }
          }
          return null;
        }

        const aiMsg = `Đang xử lý ${rangeLabel} (${modeDesc} · ${getActiveModelStatusTag()})...`;
        onStatus?.(aiMsg);
        onProgress?.({
          currentPage: lastGlobal,
          totalPages: totalVisualPages,
          percent: progressPercent,
          message: aiMsg,
        });

        try {
          const rangeCtx = await getNeighborPageContext(startIdx);
          const payload = await sendSliceParseRequest({
            slicePages,
            sliceManifest: buildRelativeSliceManifest(slicePages, summaryTitleName),
            sliceDocxFiles: [],
            chunkLabel: rangeLabel,
            partContextHint: rangeCtx.partContextHint,
            prevPageTailText: rangeCtx.prevPageTailText,
            nextPageHeadText: rangeCtx.nextPageHeadText,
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
          const labeledRange = assignExamLabelsToChunk(
            croppedExam,
            examLabelState,
            slicePages.flatMap((p) => p.examHeadings || []),
            {
              pageLines: slicePages.length === 1 ? slicePages[0].textLines : undefined,
              isAnswerSectionPage:
                slicePages.length > 0 && slicePages.every((p) => Boolean(p.isAnswerSectionPage)),
            }
          );
          const parsedRangeEndPart = inferEndingPartFromParsedExam(labeledRange);
          if (parsedRangeEndPart && slicePages.length > 0) {
            const lastSlot = startIdx + slicePages.length - 1;
            if (!endingPartBySlot.get(lastSlot) || !slicePages[slicePages.length - 1].hasTextLayer) {
              endingPartBySlot.set(lastSlot, parsedRangeEndPart);
            }
          }
          const rangePartHeadings = Object.assign(
            {},
            ...slicePages.map((p) => extractPartHeadingsFromTextLines(p.textLines)),
            labeledRange.part_headings || {}
          );
          chunkPayloads.push({
            payload,
            exam: {
              ...labeledRange,
              ...(Object.keys(rangePartHeadings).length > 0
                ? { part_headings: rangePartHeadings }
                : {}),
            },
          });
          emitPartialSnapshot();
          return null;
        } catch (sliceErr) {
          const errMsg = sliceErr instanceof Error ? sliceErr.message : '';
          if (
            slicePages.length > 1 &&
            /timeout|GEMINI_TIMEOUT|quá thời gian|429|503|504|unavailable/i.test(errMsg)
          ) {
            for (let singleIdx = 0; singleIdx < slicePages.length; singleIdx += 1) {
              const singlePage = slicePages[singleIdx];
              const pausedCkpt = await processSingleSlicePage(singlePage, startIdx + singleIdx);
              if (pausedCkpt) {
                for (let k = singleIdx + 1; k < slicePages.length; k += 1) {
                  if (shouldFreeCanvasPerChunk) releaseRenderedPageMemory(slicePages[k]);
                }
                return buildPausedReturn({
                  nextSlotIndex: pausedCkpt.nextSlotIndex,
                  pauseReason: pausedCkpt.pauseReason,
                  pauseMessage: pausedCkpt.pauseMessage,
                });
              }
            }
            return null;
          }
          if (shouldFreeCanvasPerChunk) {
            slicePages.forEach(releaseRenderedPageMemory);
          }
          if (isQuotaOrRateLimitPauseError(sliceErr)) {
            const msg = sanitizeFriendlyErrorMessage(
              sliceErr,
              `API Key tạm quá hạn mức tại ${rangeLabel}. Đã lưu toàn bộ kết quả trước đó — hãy nghỉ ít phút hoặc đổi Key rồi bấm Tiếp tục.`
            );
            return buildPausedReturn({
              nextSlotIndex: startIdx,
              pauseReason: 'quota_exhausted',
              pauseMessage: msg,
            });
          }
          throw sliceErr;
        }
      };

      const processParallelBatch = async (
        startIdx: number,
        batchSlots: VisualSlot[],
        textOnlyFlags?: boolean[]
      ): Promise<ReturnType<typeof buildPausedReturn> | null> => {
        if (shouldPause?.()) {
          return buildPausedReturn({
            nextSlotIndex: startIdx,
            pauseReason: 'user_paused',
            pauseMessage: `Đã tạm dừng theo yêu cầu tại Trang ${startIdx + 1}/${totalVisualPages}.`,
          });
        }

        const firstPageNum = batchSlots[0].globalPage;
        const lastPageNum = batchSlots[batchSlots.length - 1].globalPage;
        const batchLabel =
          batchSlots.length > 1
            ? `Trang ${firstPageNum}–${lastPageNum}/${totalVisualPages}`
            : `Trang ${firstPageNum}/${totalVisualPages}`;
        const startPct = Math.min(99, Math.max(1, Math.round((startIdx / totalVisualPages) * 100)));
        const allTextOnly =
          Boolean(textOnlyFlags?.length) && textOnlyFlags!.every(Boolean);

        const readMsg = allTextOnly
          ? `Đang chuẩn hóa văn bản ${batchLabel} (0 gửi ảnh · ${getActiveModelStatusTag()})...`
          : `Đang đọc ${batchLabel} (${batchSlots.length} trang/lượt · ảnh nén gọn ~155 DPI · ${getActiveModelStatusTag()})...`;
        onStatus?.(readMsg);
        onProgress?.({
          currentPage: firstPageNum,
          totalPages: totalVisualPages,
          percent: startPct,
          message: readMsg,
        });

        let batchPages: RenderedExamPage[];
        if (allTextOnly) {
          batchPages = [];
          for (let k = 0; k < batchSlots.length; k += 1) {
            const inspected = inspectedCache.get(startIdx + k);
            if (inspected && inspected.mode === 'pdf_inspected') {
              batchPages.push(inspected.page);
            } else {
              const mat = await materializeSlicePages([batchSlots[k]], 'scan');
              if (mat[0]) batchPages.push(mat[0]);
            }
          }
        } else {
          batchPages = await materializeSlicePages(batchSlots, 'scan');
        }
        pushRenderedSourcePages(batchPages);

        const expectedContextByPage: string[] = [];
        let rollingLabel = examLabelState.lastLabel;
        let sawScannedPageWithoutHeadings = false;
        for (const p of batchPages) {
          const hs = p.examHeadings || [];
          if (hs.length > 0) {
            expectedContextByPage.push(rollingLabel);
            rollingLabel = hs[hs.length - 1].label;
            sawScannedPageWithoutHeadings = false;
          } else if (!p.hasTextLayer && sawScannedPageWithoutHeadings) {
            // Trang scan đứng sau một trang scan khác không có text-layer: tránh gán nhãn cũ sang trang sau nếu trang giữa đã đổi Mã đề
            expectedContextByPage.push('');
          } else {
            expectedContextByPage.push(rollingLabel);
            if (!p.hasTextLayer) {
              sawScannedPageWithoutHeadings = true;
            }
          }
        }

        const neighborCtxByPage: Array<{
          partContextHint: PdfQuestionPart | null;
          prevPageTailText: string;
          nextPageHeadText: string;
        }> = [];
        let rollingPart: PdfQuestionPart | null =
          startIdx > 0 && areContiguousPdfSlots(visualSlots[startIdx - 1], batchSlots[0])
            ? endingPartBySlot.get(startIdx - 1) ?? null
            : null;
        for (let k = 0; k < batchPages.length; k += 1) {
          const curSlotIdx = startIdx + k;
          if (
            k > 0 &&
            !areContiguousPdfSlots(batchSlots[k - 1], batchSlots[k])
          ) {
            rollingPart = null;
          }
          const ctx = await getNeighborPageContext(curSlotIdx, rollingPart);
          neighborCtxByPage.push(ctx);
          rollingPart =
            detectEndingActivePartFromTextLines(batchPages[k].textLines, rollingPart) ??
            endingPartBySlot.get(curSlotIdx) ??
            rollingPart;
        }

        const aiBatchMsg = allTextOnly
          ? `Đang chuẩn hóa song song văn bản ${batchLabel} (${getActiveModelStatusTag()})...`
          : `Đang xử lý song song ${batchLabel} (${modeDesc} · ${getActiveModelStatusTag()})...`;
        onStatus?.(aiBatchMsg);

        type PageWorkerOutcome =
          | {
              ok: true;
              page: RenderedExamPage;
              payload: ParseApiPayload;
              croppedExam: ParsedExamData;
            }
          | {
              ok: false;
              page: RenderedExamPage;
              error: unknown;
            };

        const outcomes: PageWorkerOutcome[] = await Promise.all(
          batchPages.map(async (page, idx): Promise<PageWorkerOutcome> => {
            const singleLabel = formatPageSlotLabel(page);
            const isTextOnly = Boolean(textOnlyFlags?.[idx]);
            const ctx = neighborCtxByPage[idx];
            try {
              const payload = await sendSliceParseRequest({
                slicePages: [page],
                sliceManifest: buildRelativeSliceManifest([page], summaryTitleName),
                sliceDocxFiles: [],
                chunkLabel: singleLabel,
                keyOffset: idx,
                contextLabelOverride: expectedContextByPage[idx],
                partContextHint: ctx?.partContextHint,
                prevPageTailText: ctx?.prevPageTailText,
                nextPageHeadText: ctx?.nextPageHeadText,
                textOnlyMode: isTextOnly,
                requestTimeoutMs: isTextOnly ? 16_000 : isCompactBatchMode ? 22_000 : 32_000,
              });
              if (isTextOnly) {
                payload.textOnlyPage = true;
              }
              const shifted = shiftSliceFigures(payload.exam!, page.pageNumber - 1, 1);
              const cropped = isTextOnly
                ? shifted
                : await attachCroppedFiguresFromPages(
                    shifted,
                    [page],
                    (cropMsg) => onStatus?.(`${singleLabel}: ${cropMsg}`)
                  );
              if (shouldFreeCanvasPerChunk && !isTextOnly) {
                releaseRenderedPageMemory(page);
              }
              return { ok: true, page, payload, croppedExam: cropped };
            } catch (err) {
              if (shouldFreeCanvasPerChunk && !isTextOnly) {
                releaseRenderedPageMemory(page);
              }
              return { ok: false, page, error: err };
            }
          })
        );

        // Kết nạp đúng thứ tự từng trang 0..N-1 để giữ trọn thứ tự câu, ranh giới đề & điểm Checkpoint
        for (let idx = 0; idx < outcomes.length; idx += 1) {
          const out = outcomes[idx];
          const slotIdx = startIdx + idx;
          if (!out.ok) {
            if (isQuotaOrRateLimitPauseError(out.error)) {
              const singleLabel = formatPageSlotLabel(out.page);
              const msg = sanitizeFriendlyErrorMessage(
                out.error,
                `API Key tạm quá hạn mức tại ${singleLabel}. Đã lưu toàn bộ kết quả trước đó — hãy nghỉ ít phút hoặc đổi Key rồi bấm Tiếp tục.`
              );
              return buildPausedReturn({
                nextSlotIndex: slotIdx,
                pauseReason: 'quota_exhausted',
                pauseMessage: msg,
              });
            }
            throw out.error;
          }

          const labeledOut = assignExamLabelsToChunk(
            out.croppedExam,
            examLabelState,
            out.page.examHeadings || [],
            {
              pageLines: out.page.textLines,
              isAnswerSectionPage: out.page.isAnswerSectionPage,
            }
          );
          const batchPageHeadings = extractPartHeadingsFromTextLines(out.page.textLines);
          const parsedBatchEndPart = inferEndingPartFromParsedExam(labeledOut);
          if (parsedBatchEndPart && (!endingPartBySlot.get(slotIdx) || !out.page.hasTextLayer)) {
            endingPartBySlot.set(slotIdx, parsedBatchEndPart);
          }
          chunkPayloads.push({
            payload: out.payload,
            exam: {
              ...labeledOut,
              ...(Object.keys(batchPageHeadings).length > 0
                ? {
                    part_headings: {
                      ...batchPageHeadings,
                      ...(labeledOut.part_headings || {}),
                    },
                  }
                : {}),
            },
          });
          const doneMsg = `Đã xong ${formatPageSlotLabel(out.page)} (${out.payload.modelUsed || 'gemini-2.5-flash'})`;
          onProgress?.({
            currentPage: out.page.pageNumber,
            totalPages: totalVisualPages,
            percent: Math.min(
              99,
              Math.max(1, Math.round(((slotIdx + 1) / totalVisualPages) * 100))
            ),
            message: doneMsg,
          });
          emitPartialSnapshot();
        }

        return null;
      };

      const startSlotIndex = Math.max(
        0,
        Math.min(totalVisualPages, resumeCheckpoint?.nextSlotIndex ?? 0)
      );

      for (let i = startSlotIndex; i < totalVisualPages; ) {
        if (shouldPause?.()) {
          return buildPausedReturn({
            nextSlotIndex: i,
            pauseReason: 'user_paused',
            pauseMessage: `Đã tạm dừng theo yêu cầu tại Trang ${i + 1}/${totalVisualPages}.`,
          });
        }

        const firstEntry = await inspectSlotEntry(i);
        if (firstEntry.mode === 'pdf_inspected') {
          const kind = firstEntry.strategyRes.strategy;
          if (
            kind === 'skip_empty_or_cover' ||
            kind === 'direct_local_answer_key' ||
            kind === 'direct_local_questions'
          ) {
            await commitDirectPdfPage(i, firstEntry.page, firstEntry.strategyRes);
            i += 1;
            continue;
          }
          if (kind === 'text_only_ai') {
            const batchLen = parallelBatchSize > 1 ? parallelBatchSize : 1;
            const batchSlots: VisualSlot[] = [visualSlots[i]];
            const flags: boolean[] = [true];
            for (let off = 1; off < batchLen && i + off < totalVisualPages; off += 1) {
              const nextEntry = await inspectSlotEntry(i + off);
              if (
                nextEntry.mode === 'pdf_inspected' &&
                nextEntry.strategyRes.strategy === 'text_only_ai'
              ) {
                batchSlots.push(visualSlots[i + off]);
                flags.push(true);
              } else {
                break;
              }
            }
            if (batchSlots.length > 1) {
              const pausedRes = await processParallelBatch(i, batchSlots, flags);
              if (pausedRes) return pausedRes;
            } else {
              const pausedCkpt = await processSingleSlicePage(firstEntry.page, i, true);
              if (pausedCkpt) {
                return buildPausedReturn({
                  nextSlotIndex: pausedCkpt.nextSlotIndex,
                  pauseReason: pausedCkpt.pauseReason,
                  pauseMessage: pausedCkpt.pauseMessage,
                });
              }
            }
            i += batchSlots.length;
            if (i < totalVisualPages) {
              await new Promise((r) => setTimeout(r, 150));
            }
            continue;
          }
        }

        // Lượt Vision AI (ảnh nén gọn ~155 DPI): gom nhóm gọn <= parallelBatchSize / defaultChunkSize
        const targetLen = parallelBatchSize > 1 ? parallelBatchSize : defaultChunkSize;
        const visionSlots: VisualSlot[] = [visualSlots[i]];
        for (let off = 1; off < targetLen && i + off < totalVisualPages; off += 1) {
          const nextEntry = await inspectSlotEntry(i + off);
          if (
            nextEntry.mode === 'pdf_inspected' &&
            nextEntry.strategyRes.strategy !== 'compact_vision_ai'
          ) {
            break;
          }
          visionSlots.push(visualSlots[i + off]);
        }

        if (parallelBatchSize > 1 && visionSlots.length > 1) {
          const pausedRes = await processParallelBatch(i, visionSlots);
          if (pausedRes) return pausedRes;
        } else {
          const pausedRes = await processVisualRange(i, i + visionSlots.length);
          if (pausedRes) return pausedRes;
        }

        i += visionSlots.length;
        if (i < totalVisualPages) {
          const msSinceLimit = lastRateLimitOrFallbackAt
            ? Date.now() - lastRateLimitOrFallbackAt
            : Number.POSITIVE_INFINITY;
          const gapMs =
            msSinceLimit <= 12_000
              ? totalVisualPages > 6
                ? 950
                : 600
              : msSinceLimit <= 25_000
              ? 400
              : totalVisualPages > 12
              ? 200
              : 150;
          await new Promise((resolve) => setTimeout(resolve, gapMs));
        }
      }
    }

    let finalSnap = buildCurrentMergedAndSummary();

    if (!pureConvert && !skipMissingSolve) {
      const candidateExam = finalSnap.exam;
      const postMergeMissingTasks: Array<{
        part: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
        index: number;
        questionNumber: number;
      }> = [];

      candidateExam.multiple_choice.forEach((q, index) => {
        if (q.answer_source !== 'file' && q.answer_source !== 'ai') {
          postMergeMissingTasks.push({
            part: 'multiple_choice',
            index,
            questionNumber: Number(q.question_number) || index + 1,
          });
        }
      });
      candidateExam.true_false.forEach((q, index) => {
        if (q.answer_source !== 'file' && q.answer_source !== 'ai') {
          postMergeMissingTasks.push({
            part: 'true_false',
            index,
            questionNumber: Number(q.question_number) || index + 1,
          });
        }
      });
      candidateExam.short_answer.forEach((q, index) => {
        const missingAns =
          (q.answer_source !== 'file' && q.answer_source !== 'ai') ||
          !String(q.correct_answer || '').trim();
        const missingDetailedSa =
          !hasCustomSolveDirective && !String(q.explanation || '').trim();
        if (missingAns || missingDetailedSa) {
          postMergeMissingTasks.push({
            part: 'short_answer',
            index,
            questionNumber: Number(q.question_number) || index + 1,
          });
        }
      });
      candidateExam.essay.forEach((q, index) => {
        const missingAns =
          q.answer_source !== 'file' &&
          q.answer_source !== 'ai' &&
          !String(q.solution || '').trim() &&
          (!Array.isArray(q.rubric) || q.rubric.length === 0);
        const missingDetailedEssay =
          !hasCustomSolveDirective && !String(q.solution || '').trim();
        if (missingAns || missingDetailedEssay) {
          postMergeMissingTasks.push({
            part: 'essay',
            index,
            questionNumber: Number(q.question_number) || index + 1,
          });
        }
      });

      if (postMergeMissingTasks.length > 0) {
        onStatus?.(
          `Đang bổ sung đáp án & lời giải chi tiết (TLN/Tự luận) cho ${postMergeMissingTasks.length} câu còn thiếu...`
        );
        try {
          let workingExam = candidateExam;
          const BATCH_SIZE = 18;
          for (let offset = 0; offset < postMergeMissingTasks.length; offset += BATCH_SIZE) {
            const batch = postMergeMissingTasks.slice(offset, offset + BATCH_SIZE);
            const ctrl = new AbortController();
            const tmr = setTimeout(() => ctrl.abort(), 35_000);
            try {
              const resp = await fetch('/api/parse-exam', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
                },
                body: JSON.stringify({
                  action: 'solve_missing_batch',
                  exam: workingExam,
                  tasks: batch,
                  subject,
                  solveScope,
                  customInstruction: trimmedCustomInstruction || undefined,
                  ...(savedKey ? { geminiApiKey: savedKey } : {}),
                }),
                signal: ctrl.signal,
              });
              if (resp.ok) {
                const payload = (await resp.json().catch(() => null)) as
                  | { exam?: ParsedExamData }
                  | null;
                if (payload?.exam) {
                  workingExam = payload.exam;
                }
              }
            } finally {
              clearTimeout(tmr);
            }
          }
          finalSnap = {
            exam: workingExam,
            summary: buildExamSummarySnapshot({
              exam: workingExam,
              chunkPayloads,
              warnings,
              fallbackFileNames: processedSourceNames,
              parseMode,
            }),
          };
          onPartialExam?.(finalSnap);
        } catch (err) {
          console.warn('[runQueuedExamFilesParse] Bổ sung đáp án/lời giải sau ghép đề:', err);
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

    return {
      exam: finalSnap.exam,
      sourcePages: allSourcePages,
      summary: finalSnap.summary,
      paused: false,
    };
  } finally {
    await Promise.all(pdfHandles.map((h) => h.destroy().catch(() => {})));
  }
}
