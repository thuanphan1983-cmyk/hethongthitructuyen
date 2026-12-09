'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Cpu,
  Crop,
  FileUp,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { GenerationCheckpointPanel } from './GenerationCheckpointPanel';
import { PdfPageRangeControl } from './PdfPageRangeControl';
import { useSupabase } from './SupabaseProvider';
import { serializeQuestionForAi } from '@/lib/examMapper';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  isDailyQuotaExhaustedError,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import {
  clearSessionCheckpoint,
  collectExamTopicSnippets,
  HSG_CHECKPOINT_STORAGE_KEY,
  loadSessionCheckpoint,
  saveSessionCheckpoint,
  shouldActivateCheckpoint,
} from '@/lib/generationCheckpoint';
import {
  attachCroppedFiguresFromPages,
  inspectPdfPageCount,
  renderPdfToPages,
  type RenderedExamPage,
} from '@/lib/pdfClient';
import { parsePdfPageRangeInput } from '@/lib/pdfPageRange';
import {
  getSubjectMetadata,
  normalizeExamSubject,
  subjectUsesPythonCodeExecution,
  type ExamSubject,
} from '@/lib/subjects';
import type {
  HsgExamLevel,
  HsgExamPlan,
  ParsedExamData,
  QuestionPart,
} from '@/lib/types';

const HSG_LOOP_PAUSE_MS = 2500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const HSG_LEVEL_OPTIONS: readonly HsgExamLevel[] = [
  'HSG Cấp Trường/Huyện',
  'HSG Cấp Tỉnh',
  'Ôn thi Chuyên',
];

interface StagedHsgPhoto {
  id: string;
  fileName: string;
  canvas: HTMLCanvasElement;
  previewUrl: string;
}

interface HsgSolveCheckpointState {
  kind: 'solve';
  displayFileName: string;
  queue: Array<{ part: QuestionPart; index: number; num: number }>;
  nextIndex: number;
  currentExam: ParsedExamData;
  completedLabels: string[];
  lastModel: string;
  errorDetail?: string | null;
}

interface HsgGenerateCheckpointState {
  kind: 'generate';
  plan: HsgExamPlan;
  totalPoints: 20 | 10;
  hsgLevel: HsgExamLevel;
  hsgPrompt: string;
  nextIndex: number;
  workingExam: ParsedExamData;
  completedLabels: string[];
  avoidTopics: string[];
  lastModel: string;
  errorDetail?: string | null;
}

type HsgCheckpointState = HsgSolveCheckpointState | HsgGenerateCheckpointState;

interface HsgExamCreatorProps {
  subject?: ExamSubject;
  clientGeminiKey: string;
  onExamStart: () => void;
  onExamUpdate: (exam: ParsedExamData, sourcePages?: RenderedExamPage[], sourceFileName?: string | null) => void;
}

function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', 0.88);
}

async function decodeImageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Không đọc được ảnh "${file.name}".`));
      el.src = url;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function rotateCanvas90(source: HTMLCanvasElement, clockwise: boolean): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.height;
  out.height = source.width;
  const ctx = out.getContext('2d');
  if (!ctx) return source;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

function cropCanvasByPercent(
  source: HTMLCanvasElement,
  topPct: number,
  leftPct: number,
  bottomPct: number,
  rightPct: number
): HTMLCanvasElement {
  const sx = Math.max(0, Math.floor((leftPct / 100) * source.width));
  const sy = Math.max(0, Math.floor((topPct / 100) * source.height));
  const ex = Math.min(source.width, Math.ceil((rightPct / 100) * source.width));
  const ey = Math.min(source.height, Math.ceil((bottomPct / 100) * source.height));
  const sw = Math.max(32, ex - sx);
  const sh = Math.max(32, ey - sy);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return source;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

async function stagedPhotosToRenderedPages(
  photos: StagedHsgPhoto[]
): Promise<RenderedExamPage[]> {
  const pages: RenderedExamPage[] = [];
  const maxWidth = photos.length > 4 ? 1250 : 1550;
  const quality = photos.length > 4 ? 0.78 : 0.86;

  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i];
    let targetCanvas = p.canvas;
    if (p.canvas.width > maxWidth) {
      const ratio = maxWidth / p.canvas.width;
      const resized = document.createElement('canvas');
      resized.width = Math.round(p.canvas.width * ratio);
      resized.height = Math.round(p.canvas.height * ratio);
      const ctx = resized.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, resized.width, resized.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(p.canvas, 0, 0, resized.width, resized.height);
        targetCanvas = resized;
      }
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      targetCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không xuất được ảnh trang.'))),
        'image/jpeg',
        quality
      );
    });

    const uploadFile = new File([blob], `hsg-page-${i + 1}.jpg`, {
      type: 'image/jpeg',
    });
    pages.push({
      pageNumber: i + 1,
      hiResCanvas: p.canvas,
      uploadFile,
    });
  }
  return pages;
}

export function HsgExamCreator({
  subject = 'Toán học',
  clientGeminiKey,
  onExamStart,
  onExamUpdate,
}: HsgExamCreatorProps) {
  const { teacherSession, hasEffectiveGeminiKey, openGeminiKeyModal } = useSupabase();
  const effectiveSubject = normalizeExamSubject(subject);
  const subjectMeta = getSubjectMetadata(effectiveSubject);
  const usesPython = subjectUsesPythonCodeExecution(effectiveSubject);

  const [hsgMode, setHsgMode] = useState<'upload' | 'generate'>('upload');

  // Mode 1 state: Existing HSG Exam (PDF / Multi-photo / DOCX)
  const [hasFileAnswers, setHasFileAnswers] = useState(true);
  const [stagedPhotos, setStagedPhotos] = useState<StagedHsgPhoto[]>([]);
  const [stagedPdfFile, setStagedPdfFile] = useState<File | null>(null);
  const stagedPdfRef = useRef<File | null>(null);
  stagedPdfRef.current = stagedPdfFile;
  const [stagedPdfTotalPages, setStagedPdfTotalPages] = useState<number | undefined>(undefined);
  const [stagedPdfInspecting, setStagedPdfInspecting] = useState(false);
  const [stagedPdfInspectError, setStagedPdfInspectError] = useState<string | undefined>(undefined);
  const [stagedPdfPageRange, setStagedPdfPageRange] = useState('');
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState({ top: 4, left: 4, bottom: 96, right: 96 });

  // Mode 2 state: AI Generate new HSG exam
  const [totalPoints, setTotalPoints] = useState<20 | 10>(20);
  const [hsgLevel, setHsgLevel] = useState<HsgExamLevel>('HSG Cấp Tỉnh');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [hsgTitle, setHsgTitle] = useState('');
  const [hsgPrompt, setHsgPrompt] = useState('');

  // Shared rolling progress state
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    percent: number;
    completedLabels: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null);
  const [hsgCheckpoint, setHsgCheckpoint] = useState<HsgCheckpointState | null>(null);
  const cancelRef = useRef(false);
  const renderedPagesRef = useRef<RenderedExamPage[]>([]);
  const onExamUpdateRef = useRef(onExamUpdate);
  onExamUpdateRef.current = onExamUpdate;

  useEffect(() => {
    const saved = loadSessionCheckpoint<HsgCheckpointState>(HSG_CHECKPOINT_STORAGE_KEY);
    if (!saved) return;
    if (
      saved.kind === 'solve' &&
      saved.nextIndex > 0 &&
      saved.nextIndex < (saved.queue?.length || 0)
    ) {
      setHsgCheckpoint(saved);
      setHsgMode('upload');
      onExamUpdateRef.current(saved.currentExam, [], saved.displayFileName);
    } else if (
      saved.kind === 'generate' &&
      saved.nextIndex > 0 &&
      saved.nextIndex < (saved.plan?.slots?.length || 0)
    ) {
      setHsgCheckpoint(saved);
      setHsgMode('generate');
      setTotalPoints(saved.totalPoints);
      setHsgLevel(saved.hsgLevel);
      if (saved.hsgPrompt) setHsgPrompt(saved.hsgPrompt);
      onExamUpdateRef.current(saved.workingExam, [], 'AI-HSG-Generated');
    }
  }, []);

  const ensureTeacherKeyOrModal = (): string | null => {
    const key = (getSavedGeminiKey(teacherSession?.teacherId) || clientGeminiKey || '').trim();
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !key) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (miễn phí) trước khi sử dụng Python & Gemini Pro cho Đề HSG.'
      );
      return null;
    }
    return key;
  };

  const handleStopRolling = () => {
    cancelRef.current = true;
    setStatusMsg('Đang dừng sau câu hiện tại...');
  };

  // ==================== CHẾ ĐỘ 1: FILE / NHIỀU ẢNH HSG ====================
  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setSummaryMsg(null);

    const firstExt = (files[0].name.split('.').pop() || '').toLowerCase();
    const firstIsPdf =
      files.length === 1 &&
      (firstExt === 'pdf' || files[0].type === 'application/pdf');
    const firstIsDocx = files.length === 1 && firstExt === 'docx';

    if (firstIsPdf) {
      const pdfFile = files[0];
      setStagedPhotos([]);
      setStagedPdfFile(pdfFile);
      setStagedPdfPageRange('');
      setStagedPdfTotalPages(undefined);
      setStagedPdfInspectError(undefined);
      setStagedPdfInspecting(true);
      void inspectPdfPageCount(pdfFile)
        .then((count) => {
          if (stagedPdfRef.current === pdfFile) {
            setStagedPdfTotalPages(count);
            setStagedPdfInspecting(false);
          }
        })
        .catch(() => {
          if (stagedPdfRef.current === pdfFile) {
            setStagedPdfInspecting(false);
            setStagedPdfInspectError('Chưa đọc được trước tổng số trang PDF.');
          }
        });
      return;
    }

    if (firstIsDocx) {
      await runParseHsgUpload({ docOrPdfFile: files[0], photos: [] });
      return;
    }

    // Chế độ nhiều ảnh chụp: nạp vào khay để giáo viên xoay/cắt/sắp xếp
    const imageFiles = files.filter(
      (f) =>
        f.type.startsWith('image/') ||
        ['jpg', 'jpeg', 'png', 'webp'].includes((f.name.split('.').pop() || '').toLowerCase())
    );
    if (imageFiles.length === 0) {
      setErrorMsg('Vui lòng chọn file .pdf, .docx hoặc các file ảnh (.jpg, .png, .webp).');
      return;
    }

    try {
      const nextPhotos: StagedHsgPhoto[] = [];
      for (let i = 0; i < imageFiles.length; i += 1) {
        const f = imageFiles[i];
        const canvas = await decodeImageFileToCanvas(f);
        nextPhotos.push({
          id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: f.name,
          canvas,
          previewUrl: canvasToDataUrl(canvas),
        });
      }
      setStagedPhotos((prev) => [...prev, ...nextPhotos]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không đọc được ảnh tải lên.');
    }
  };

  const handleRotatePhoto = (id: string, clockwise: boolean) => {
    setStagedPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const rotated = rotateCanvas90(p.canvas, clockwise);
        return {
          ...p,
          canvas: rotated,
          previewUrl: canvasToDataUrl(rotated),
        };
      })
    );
  };

  const handleMovePhoto = (idx: number, dir: -1 | 1) => {
    setStagedPhotos((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleApplyCropToPhoto = () => {
    if (!editingPhotoId) return;
    setStagedPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== editingPhotoId) return p;
        const cropped = cropCanvasByPercent(
          p.canvas,
          cropBox.top,
          cropBox.left,
          cropBox.bottom,
          cropBox.right
        );
        return {
          ...p,
          canvas: cropped,
          previewUrl: canvasToDataUrl(cropped),
        };
      })
    );
    setEditingPhotoId(null);
  };

  const runHsgSolveLoop = async (
    initialState: HsgSolveCheckpointState,
    savedKey: string,
    pages: RenderedExamPage[]
  ) => {
    const { queue, displayFileName } = initialState;
    let currentExam = initialState.currentExam;
    const completedLabels = [...initialState.completedLabels];
    let lastModel = initialState.lastModel || 'gemini-2.5-flash (Python)';
    let activeIdx = initialState.nextIndex;

    cancelRef.current = false;
    setBusy(true);
    setHsgCheckpoint(null);
    setErrorMsg(null);
    setSummaryMsg(null);
    onExamUpdate(currentExam, pages, displayFileName);

    try {
      for (let i = initialState.nextIndex; i < queue.length; i += 1) {
        activeIdx = i;
        if (cancelRef.current) break;

        const job = queue[i];
        const targetQ = currentExam[job.part][job.index];
        if (!targetQ) continue;

        setStatusMsg(
          usesPython
            ? `Đang dùng Python & Gemini Pro giải chuyên sâu Câu ${i + 1}/${queue.length}...`
            : `Đang dùng Gemini Pro giải chuyên sâu môn ${effectiveSubject} Câu ${i + 1}/${queue.length}...`
        );
        setProgress({
          current: i + 1,
          total: queue.length,
          percent: Math.round((i / queue.length) * 100),
          completedLabels: [...completedLabels],
        });

        const solveRes = await fetch('/api/exams/solve-hsg-question', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
          },
          body: JSON.stringify({
            part: job.part,
            subject: effectiveSubject,
            questionNumber: job.num,
            points: targetQ.points,
            examTitle: currentExam.title,
            examDescription: currentExam.description,
            question: serializeQuestionForAi(targetQ, job.num),
            figureUrl: targetQ.figure_url,
            figureSvg: targetQ.figure_svg,
            geminiApiKey: savedKey,
          }),
        });

        const solveJson = (await solveRes.json().catch(() => ({}))) as {
          question?: ParsedExamData[QuestionPart][number];
          modelUsed?: string;
          error?: string;
          code?: string;
        };

        if (!solveRes.ok || !solveJson.question) {
          const cleanErr = sanitizeFriendlyErrorMessage(
            { message: solveJson.error, status: solveRes.status, code: solveJson.code },
            `Lỗi giải Câu ${i + 1}/${queue.length} bằng Python & Gemini Pro.`
          );
          if (
            isDailyQuotaExhaustedError({ message: solveJson.error, code: solveJson.code }) ||
            (solveRes.status === 400 &&
              (solveJson.code === 'MISSING_TEACHER_GEMINI_KEY' ||
                /gemini api key/i.test(solveJson.error || '')))
          ) {
            openGeminiKeyModal(cleanErr);
          }
          throw new Error(cleanErr);
        }

        if (solveJson.modelUsed) {
          lastModel = solveJson.modelUsed;
        }

        const updatedList = [...currentExam[job.part]];
        updatedList[job.index] = {
          ...targetQ,
          ...solveJson.question,
          question_number: targetQ.question_number || job.index + 1,
          points: targetQ.points,
          ...(targetQ.figure_url ? { figure_url: targetQ.figure_url } : {}),
          ...(targetQ.figure_svg ? { figure_svg: targetQ.figure_svg } : {}),
          ...(targetQ.figure_handwritten ? { figure_handwritten: true } : {}),
          ...(targetQ.figure_original_url ? { figure_original_url: targetQ.figure_original_url } : {}),
          ...(targetQ.figure_page ? { figure_page: targetQ.figure_page } : {}),
          ...(targetQ.figure_bbox ? { figure_bbox: targetQ.figure_bbox } : {}),
        } as never;

        currentExam = {
          ...currentExam,
          [job.part]: updatedList,
        };
        onExamUpdate(currentExam, pages, displayFileName);

        completedLabels.push(`Câu ${i + 1} (${targetQ.points}đ)`);
        setProgress({
          current: i + 1,
          total: queue.length,
          percent: Math.round(((i + 1) / queue.length) * 100),
          completedLabels: [...completedLabels],
        });

        const nextCheckpoint: HsgSolveCheckpointState = {
          kind: 'solve',
          displayFileName,
          queue,
          nextIndex: i + 1,
          currentExam,
          completedLabels: [...completedLabels],
          lastModel,
          errorDetail: null,
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, nextCheckpoint);

        // Van điều áp 2500ms giữa các câu chống lỗi 429 RPM trên API Key miễn phí
        if (i < queue.length - 1 && !cancelRef.current) {
          setStatusMsg(
            `Đã xong Câu ${i + 1}/${queue.length}. Nghỉ điều áp 2,5 giây trước khi giải Câu ${i + 2}...`
          );
          await sleep(HSG_LOOP_PAUSE_MS);
        }
      }

      const solvedCount = completedLabels.length;
      if (cancelRef.current && shouldActivateCheckpoint(solvedCount, queue.length, solvedCount)) {
        const pausedState: HsgSolveCheckpointState = {
          kind: 'solve',
          displayFileName,
          queue,
          nextIndex: solvedCount,
          currentExam,
          completedLabels: [...completedLabels],
          lastModel,
          errorDetail: 'Giáo viên đã chủ động tạm dừng tiến trình.',
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, pausedState);
        setHsgCheckpoint(pausedState);
        return;
      }

      clearSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY);
      setHsgCheckpoint(null);
      setSummaryMsg(
        cancelRef.current
          ? `Đã tạm dừng ở ${completedLabels.length}/${queue.length} câu.`
          : usesPython
          ? `Đã bóc tách & giải chuyên sâu bằng Python thành công ${completedLabels.length}/${queue.length} câu (${lastModel}).`
          : `Đã bóc tách & giải chuyên sâu môn ${effectiveSubject} thành công ${completedLabels.length}/${queue.length} câu (${lastModel}).`
      );
    } catch (err) {
      const errMsg = sanitizeFriendlyErrorMessage(err, 'Lỗi xử lý đề thi Học sinh giỏi.');
      const solvedCount = completedLabels.length;
      if (shouldActivateCheckpoint(solvedCount, queue.length, activeIdx)) {
        const pausedState: HsgSolveCheckpointState = {
          kind: 'solve',
          displayFileName,
          queue,
          nextIndex: activeIdx,
          currentExam,
          completedLabels: [...completedLabels],
          lastModel,
          errorDetail: errMsg,
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, pausedState);
        setHsgCheckpoint(pausedState);
        onExamUpdate(currentExam, pages, displayFileName);
        setErrorMsg(null);
      } else {
        setErrorMsg(errMsg);
      }
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const runParseHsgUpload = async (input: {
    docOrPdfFile?: File;
    pageRangeInput?: string;
    photos: StagedHsgPhoto[];
  }) => {
    if (input.docOrPdfFile && input.pageRangeInput?.trim()) {
      const rangeCheck = parsePdfPageRangeInput(
        input.pageRangeInput,
        stagedPdfTotalPages ?? null
      );
      if (!rangeCheck.isValid) {
        setErrorMsg(`Tệp "${input.docOrPdfFile.name}": ${rangeCheck.error}`);
        return;
      }
    }
    const keyCheck = ensureTeacherKeyOrModal();
    if (keyCheck === null) return;
    const savedKey = keyCheck;

    clearSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY);
    setHsgCheckpoint(null);
    cancelRef.current = false;
    setBusy(true);
    setErrorMsg(null);
    setSummaryMsg(null);
    setProgress(null);
    onExamStart();

    try {
      let renderedPages: RenderedExamPage[] = [];
      let rawFileForUpload: File | null = null;
      let displayFileName = 'de-thi-hsg';

      if (input.photos.length > 0) {
        displayFileName =
          input.photos.length === 1
            ? input.photos[0].fileName
            : `${input.photos.length}-anh-de-hsg.jpg`;
        setStatusMsg(`Đang nén ${input.photos.length} ảnh đề HSG chuẩn độ nét cao...`);
        renderedPages = await stagedPhotosToRenderedPages(input.photos);
      } else if (input.docOrPdfFile) {
        const f = input.docOrPdfFile;
        displayFileName = f.name;
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        if (ext === 'pdf' || f.type === 'application/pdf') {
          const trimmedRange = (input.pageRangeInput || '').trim();
          renderedPages = await renderPdfToPages(
            f,
            (msg) => setStatusMsg(msg),
            1,
            trimmedRange ? { pageRangeInput: trimmedRange } : undefined
          );
        } else {
          if (f.size > 4.4 * 1024 * 1024) {
            throw new Error(
              'Dung lượng tệp Word vượt quá 4.4 MB. Vui lòng nén nhẹ ảnh hoặc xuất sang PDF.'
            );
          }
          rawFileForUpload = f;
        }
      } else {
        throw new Error('Vui lòng chọn tệp hoặc ảnh đề HSG.');
      }

      renderedPagesRef.current = renderedPages;

      setStatusMsg(
        hasFileAnswers
          ? 'Đang bóc tách nguyên văn đề HSG & ghép đáp án/biểu điểm có sẵn từ file...'
          : 'Đang bóc tách nguyên văn danh sách câu hỏi & hình vẽ từ đề HSG trắng...'
      );

      const formData = new FormData();
      formData.append('fileName', displayFileName);
      formData.append('subject', effectiveSubject);
      formData.append('hasFileAnswers', hasFileAnswers ? 'true' : 'false');
      if (renderedPages.length > 0) {
        renderedPages.forEach((p) => {
          if (p.uploadFile) formData.append('pages', p.uploadFile);
        });
      } else if (rawFileForUpload) {
        formData.append('file', rawFileForUpload);
      }
      if (savedKey) {
        formData.append('geminiApiKey', savedKey);
      }

      const parseRes = await fetch('/api/exams/parse-hsg-file', {
        method: 'POST',
        headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
        body: formData,
      });

      const parseJson = (await parseRes.json().catch(() => ({}))) as {
        exam?: ParsedExamData;
        error?: string;
        code?: string;
        modelUsed?: string;
      };

      if (!parseRes.ok || !parseJson.exam) {
        if (
          parseRes.status === 400 &&
          (parseJson.code === 'MISSING_TEACHER_GEMINI_KEY' ||
            /gemini api key/i.test(parseJson.error || ''))
        ) {
          openGeminiKeyModal(parseJson.error);
        }
        throw new Error(
          parseJson.error || `Không thể bóc tách file đề HSG (HTTP ${parseRes.status}).`
        );
      }

      let currentExam: ParsedExamData = {
        ...parseJson.exam,
        subject: parseJson.exam.subject || effectiveSubject,
      };
      if (renderedPages.length > 0) {
        currentExam = await attachCroppedFiguresFromPages(
          currentExam,
          renderedPages,
          (msg) => setStatusMsg(msg)
        );
      }

      onExamUpdate(currentExam, renderedPages, displayFileName);

      if (hasFileAnswers) {
        const totalQs =
          currentExam.multiple_choice.length +
          currentExam.true_false.length +
          currentExam.short_answer.length +
          currentExam.essay.length;
        setSummaryMsg(
          `Đã bóc tách nguyên văn ${totalQs} câu từ "${displayFileName}" và ghép đáp án/thang điểm trực tiếp từ file gốc (${parseJson.modelUsed || 'gemini-2.5-flash-lite'}).`
        );
        setBusy(false);
        setStatusMsg('');
        return;
      }

      // ĐỀ TRẮNG: Chạy cuốn chiếu giải từng câu bằng Python (codeExecution) + Gemini Pro
      const queue: Array<{ part: QuestionPart; index: number; num: number }> = [];
      currentExam.multiple_choice.forEach((q, idx) =>
        queue.push({ part: 'multiple_choice', index: idx, num: q.question_number || idx + 1 })
      );
      currentExam.true_false.forEach((q, idx) =>
        queue.push({ part: 'true_false', index: idx, num: q.question_number || idx + 1 })
      );
      currentExam.short_answer.forEach((q, idx) =>
        queue.push({ part: 'short_answer', index: idx, num: q.question_number || idx + 1 })
      );
      currentExam.essay.forEach((q, idx) =>
        queue.push({ part: 'essay', index: idx, num: q.question_number || idx + 1 })
      );

      if (queue.length === 0) {
        setSummaryMsg('Không phát hiện câu hỏi nào trong tài liệu tải lên.');
        setBusy(false);
        setStatusMsg('');
        return;
      }

      await runHsgSolveLoop(
        {
          kind: 'solve',
          displayFileName,
          queue,
          nextIndex: 0,
          currentExam,
          completedLabels: [],
          lastModel: 'gemini-2.5-flash (Python)',
        },
        savedKey,
        renderedPages
      );
    } catch (err) {
      setErrorMsg(
        sanitizeFriendlyErrorMessage(err, 'Lỗi xử lý đề thi Học sinh giỏi.')
      );
      setBusy(false);
      setStatusMsg('');
    }
  };

  // ==================== CHẾ ĐỘ 2: AI TẠO ĐỀ HSG MỚI CUỐN CHIẾU ====================
  const runHsgGenerateLoop = async (
    initialState: HsgGenerateCheckpointState,
    savedKey: string
  ) => {
    const { plan } = initialState;
    let workingExam = initialState.workingExam;
    const completedLabels = [...initialState.completedLabels];
    let avoidTopics = collectExamTopicSnippets(workingExam, 20);
    if (avoidTopics.length === 0 && initialState.avoidTopics.length > 0) {
      avoidTopics = [...initialState.avoidTopics];
    }
    let lastModel = initialState.lastModel || 'gemini-2.5-flash (Python)';
    let activeIdx = initialState.nextIndex;

    cancelRef.current = false;
    setBusy(true);
    setHsgCheckpoint(null);
    setErrorMsg(null);
    setSummaryMsg(null);
    onExamUpdate(workingExam, [], 'AI-HSG-Generated');

    try {
      for (let i = initialState.nextIndex; i < plan.slots.length; i += 1) {
        activeIdx = i;
        if (cancelRef.current) break;

        const slot = plan.slots[i];
        setStatusMsg(
          usesPython
            ? `Đang dùng Python & Gemini Pro biên soạn Câu ${i + 1}/${plan.slots.length}: ${slot.topic} (${slot.points} đ)...`
            : `Đang dùng Gemini Pro biên soạn môn ${effectiveSubject} Câu ${i + 1}/${plan.slots.length}: ${slot.topic} (${slot.points} đ)...`
        );
        setProgress({
          current: i + 1,
          total: plan.slots.length,
          percent: Math.round((i / plan.slots.length) * 100),
          completedLabels: [...completedLabels],
        });

        const genRes = await fetch('/api/exams/generate-hsg-question', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
          },
          body: JSON.stringify({
            mode: 'generate',
            subject: effectiveSubject,
            examTitle: plan.title,
            level: initialState.hsgLevel,
            totalPoints: initialState.totalPoints,
            questionNumber: slot.question_number,
            totalQuestions: plan.slots.length,
            points: slot.points,
            topicHint: slot.topic,
            difficultyNote: slot.difficulty_note,
            topicsDescription: initialState.hsgPrompt,
            needsFigure: slot.needs_figure,
            avoidTopics: avoidTopics.slice(0, 12),
            geminiApiKey: savedKey,
          }),
        });

        const genJson = (await genRes.json().catch(() => ({}))) as {
          question?: ParsedExamData['essay'][number];
          modelUsed?: string;
          error?: string;
          code?: string;
        };

        if (!genRes.ok || !genJson.question) {
          const cleanErr = sanitizeFriendlyErrorMessage(
            { message: genJson.error, status: genRes.status, code: genJson.code },
            `Không thể biên soạn Câu ${i + 1}/${plan.slots.length}.`
          );
          if (
            isDailyQuotaExhaustedError({ message: genJson.error, code: genJson.code }) ||
            (genRes.status === 400 &&
              (genJson.code === 'MISSING_TEACHER_GEMINI_KEY' ||
                /gemini api key/i.test(genJson.error || '')))
          ) {
            openGeminiKeyModal(cleanErr);
          }
          throw new Error(cleanErr);
        }

        if (genJson.modelUsed) {
          lastModel = genJson.modelUsed;
        }

        workingExam = {
          ...workingExam,
          essay: [...workingExam.essay, genJson.question],
        };
        avoidTopics = collectExamTopicSnippets(workingExam, 20);
        onExamUpdate(workingExam, [], 'AI-HSG-Generated');

        completedLabels.push(`Câu ${i + 1} (${slot.points}đ)`);
        setProgress({
          current: i + 1,
          total: plan.slots.length,
          percent: Math.round(((i + 1) / plan.slots.length) * 100),
          completedLabels: [...completedLabels],
        });

        const nextCheckpoint: HsgGenerateCheckpointState = {
          kind: 'generate',
          plan,
          totalPoints: initialState.totalPoints,
          hsgLevel: initialState.hsgLevel,
          hsgPrompt: initialState.hsgPrompt,
          nextIndex: i + 1,
          workingExam,
          completedLabels: [...completedLabels],
          avoidTopics,
          lastModel,
          errorDetail: null,
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, nextCheckpoint);

        if (i < plan.slots.length - 1 && !cancelRef.current) {
          setStatusMsg(
            `Đã xong Câu ${i + 1}/${plan.slots.length}. Nghỉ điều áp 2,5 giây trước khi sang Câu ${i + 2}...`
          );
          await sleep(HSG_LOOP_PAUSE_MS);
        }
      }

      const doneCount = workingExam.essay.length;
      if (cancelRef.current && shouldActivateCheckpoint(doneCount, plan.slots.length, doneCount)) {
        const pausedState: HsgGenerateCheckpointState = {
          kind: 'generate',
          plan,
          totalPoints: initialState.totalPoints,
          hsgLevel: initialState.hsgLevel,
          hsgPrompt: initialState.hsgPrompt,
          nextIndex: doneCount,
          workingExam,
          completedLabels: [...completedLabels],
          avoidTopics,
          lastModel,
          errorDetail: 'Giáo viên đã chủ động tạm dừng tiến trình.',
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, pausedState);
        setHsgCheckpoint(pausedState);
        return;
      }

      clearSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY);
      setHsgCheckpoint(null);
      setSummaryMsg(
        cancelRef.current
          ? `Đã tạm dừng ở Câu ${completedLabels.length}/${plan.slots.length}.`
          : `Đã biên soạn & kiểm chứng bằng Python hoàn chỉnh ${completedLabels.length} câu Tự luận HSG (${initialState.totalPoints} điểm · ${lastModel}).`
      );
    } catch (err) {
      const errMsg = sanitizeFriendlyErrorMessage(err, 'Lỗi biên soạn đề thi Học sinh giỏi.');
      const doneCount = workingExam.essay.length;
      if (shouldActivateCheckpoint(doneCount, plan.slots.length, activeIdx)) {
        const pausedState: HsgGenerateCheckpointState = {
          kind: 'generate',
          plan,
          totalPoints: initialState.totalPoints,
          hsgLevel: initialState.hsgLevel,
          hsgPrompt: initialState.hsgPrompt,
          nextIndex: activeIdx,
          workingExam,
          completedLabels: [...completedLabels],
          avoidTopics,
          lastModel,
          errorDetail: errMsg,
        };
        saveSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY, pausedState);
        setHsgCheckpoint(pausedState);
        onExamUpdate(workingExam, [], 'AI-HSG-Generated');
        setErrorMsg(null);
      } else {
        setErrorMsg(errMsg);
      }
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleGenerateHsgExam = async () => {
    const keyCheck = ensureTeacherKeyOrModal();
    if (keyCheck === null) return;
    const savedKey = keyCheck;

    clearSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY);
    setHsgCheckpoint(null);
    cancelRef.current = false;
    setBusy(true);
    setErrorMsg(null);
    setSummaryMsg(null);
    setProgress(null);
    onExamStart();

    const safeCount = Math.max(1, Math.min(12, Math.round(questionCount || 5)));

    try {
      setStatusMsg(
        `Bước 1/${safeCount + 1}: Đang lập dàn ý ${safeCount} câu Tự luận (${hsgLevel} · ${totalPoints} điểm)...`
      );

      const planRes = await fetch('/api/exams/generate-hsg-question', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          mode: 'plan',
          subject: effectiveSubject,
          title: hsgTitle.trim(),
          level: hsgLevel,
          totalPoints,
          questionCount: safeCount,
          topicsPrompt: hsgPrompt.trim(),
          geminiApiKey: savedKey,
        }),
      });

      const planJson = (await planRes.json().catch(() => ({}))) as {
        plan?: HsgExamPlan;
        error?: string;
        code?: string;
      };

      if (!planRes.ok || !planJson.plan) {
        if (
          planRes.status === 400 &&
          (planJson.code === 'MISSING_TEACHER_GEMINI_KEY' ||
            /gemini api key/i.test(planJson.error || ''))
        ) {
          openGeminiKeyModal(planJson.error);
        }
        throw new Error(planJson.error || 'Không thể lập dàn ý đề Học sinh giỏi.');
      }

      const plan = planJson.plan;
      const initialExam: ParsedExamData = {
        title: plan.title,
        description: plan.description,
        subject: effectiveSubject,
        multiple_choice: [],
        true_false: [],
        short_answer: [],
        essay: [],
      };

      await runHsgGenerateLoop(
        {
          kind: 'generate',
          plan,
          totalPoints,
          hsgLevel,
          hsgPrompt: hsgPrompt.trim(),
          nextIndex: 0,
          workingExam: initialExam,
          completedLabels: [],
          avoidTopics: [],
          lastModel: 'gemini-2.5-flash (Python)',
        },
        savedKey
      );
    } catch (err) {
      setErrorMsg(
        sanitizeFriendlyErrorMessage(err, 'Lỗi biên soạn đề thi Học sinh giỏi.')
      );
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleResumeHsgCheckpoint = async () => {
    if (!hsgCheckpoint) return;
    const keyCheck = ensureTeacherKeyOrModal();
    if (keyCheck === null) return;
    if (hsgCheckpoint.kind === 'solve') {
      await runHsgSolveLoop(hsgCheckpoint, keyCheck, renderedPagesRef.current);
    } else {
      await runHsgGenerateLoop(hsgCheckpoint, keyCheck);
    }
  };

  const handleStopAndUseHsgCheckpoint = () => {
    if (!hsgCheckpoint) return;
    clearSessionCheckpoint(HSG_CHECKPOINT_STORAGE_KEY);
    if (hsgCheckpoint.kind === 'solve') {
      onExamUpdate(
        hsgCheckpoint.currentExam,
        renderedPagesRef.current,
        hsgCheckpoint.displayFileName
      );
      setSummaryMsg(
        `Đã giữ lại ${hsgCheckpoint.completedLabels.length}/${hsgCheckpoint.queue.length} câu đã giải hoàn chỉnh. Bạn có thể kiểm tra, chỉnh sửa hoặc xuất Word ngay bên dưới.`
      );
    } else {
      onExamUpdate(hsgCheckpoint.workingExam, [], 'AI-HSG-Generated');
      setSummaryMsg(
        `Đã giữ lại ${hsgCheckpoint.workingExam.essay.length}/${hsgCheckpoint.plan.slots.length} câu Tự luận HSG đã biên soạn. Bạn có thể kiểm tra, chỉnh sửa hoặc xuất Word ngay bên dưới.`
      );
    }
    setHsgCheckpoint(null);
    setErrorMsg(null);
  };

  const editingPhoto = stagedPhotos.find((p) => p.id === editingPhotoId) || null;

  return (
    <div className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
      {/* Header + 2 Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-0.5 text-[11px] font-bold text-amber-800">
            <Cpu className="h-3.5 w-3.5 text-amber-600" />
            <span>Gemini 2.5 Pro + Python codeExecution · Chạy cuốn chiếu từng câu</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Phòng biên soạn &amp; giải Đề Học sinh giỏi (HSG)
          </h2>
        </div>

        <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setHsgMode('upload');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              hsgMode === 'upload'
                ? 'bg-white text-amber-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Chế độ 1: Đề HSG có sẵn (PDF / Ảnh / Word)</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setHsgMode('generate');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              hsgMode === 'generate'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Chế độ 2: AI tạo đề HSG mới</span>
          </button>
        </div>
      </div>

      {/* ==================== TAB 1: UPLOAD FILE / NHIỀU ẢNH HSG ==================== */}
      {hsgMode === 'upload' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setHasFileAnswers(true)}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                hasFileAnswers
                  ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  hasFileAnswers ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300'
                }`}
              >
                {hasFileAnswers && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              <div className="space-y-1">
                <span className="block text-xs sm:text-sm font-bold text-slate-900">
                  File đã có sẵn đáp án / hướng dẫn giải
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bóc tách nguyên văn 100% đề gốc + hình vẽ và ghép đúng đáp án/biểu điểm theo file (không giải lại).
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setHasFileAnswers(false)}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                !hasFileAnswers
                  ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  !hasFileAnswers ? 'border-amber-600 bg-amber-600' : 'border-slate-300'
                }`}
              >
                {!hasFileAnswers && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              <div className="space-y-1">
                <span className="block text-xs sm:text-sm font-bold text-slate-900">
                  File chỉ có đề trắng (chưa có lời giải)
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bóc tách nguyên văn từng câu rồi kích hoạt ngay luồng <strong>Giải cuốn chiếu bằng Python + Gemini Pro</strong> (thang điểm chi tiết 0,25 đ).
                </p>
              </div>
            </button>
          </div>

          <label
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-colors ${
              busy
                ? 'border-amber-400 bg-amber-50/40 pointer-events-none'
                : 'border-slate-300 bg-slate-50 hover:border-amber-400 hover:bg-amber-50/30'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 mb-2.5">
              <ImagePlus className="h-5 w-5" />
            </div>
            <p className="text-sm font-bold text-slate-800">
              Chọn 1 file PDF / Word (.docx) hoặc chọn NHIỀU ảnh chụp đề HSG (.jpg, .png) cùng lúc
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Ảnh chụp đề thi có thể xoay chiều và cắt gọn lề ngay trước khi gửi AI xử lý.
            </p>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
              disabled={busy}
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>

          {/* Tệp PDF HSG đã nạp kèm tùy chọn phạm vi trang */}
          {stagedPdfFile && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {stagedPdfFile.name}
                    {stagedPdfTotalPages ? ` · Tổng ${stagedPdfTotalPages} trang` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setStagedPdfFile(null);
                      setStagedPdfTotalPages(undefined);
                      setStagedPdfPageRange('');
                      setStagedPdfInspectError(undefined);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Bỏ tệp PDF
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runParseHsgUpload({
                        docOrPdfFile: stagedPdfFile,
                        pageRangeInput: stagedPdfPageRange,
                        photos: [],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {hasFileAnswers
                        ? 'Bóc tách PDF & ghép đáp án'
                        : usesPython
                        ? 'Bóc tách PDF & giải Python từng câu'
                        : 'Bóc tách PDF & giải chi tiết'}
                    </span>
                  </button>
                </div>
              </div>

              <PdfPageRangeControl
                totalPages={stagedPdfTotalPages}
                inspecting={stagedPdfInspecting}
                inspectError={stagedPdfInspectError}
                value={stagedPdfPageRange}
                disabled={busy}
                onChange={(next) => {
                  setStagedPdfPageRange(next);
                  setErrorMsg(null);
                }}
              />
            </div>
          )}

          {/* Danh sách nhiều ảnh chụp đề HSG đã nạp + công cụ Cắt / Xoay */}
          {stagedPhotos.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800">
                  Danh sách ảnh chụp đề HSG đã chọn ({stagedPhotos.length} trang)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setStagedPhotos([])}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Xóa tất cả ảnh
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runParseHsgUpload({ photos: stagedPhotos })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {hasFileAnswers
                        ? `Bóc tách ${stagedPhotos.length} ảnh & ghép đáp án`
                        : usesPython
                        ? `Bóc tách ${stagedPhotos.length} ảnh & giải Python từng câu`
                        : `Bóc tách ${stagedPhotos.length} ảnh & giải chi tiết từng câu`}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {stagedPhotos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span className="truncate">
                        Trang {idx + 1}: {photo.fileName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy || idx === 0}
                          onClick={() => handleMovePhoto(idx, -1)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                          title="Đưa lên trước"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || idx === stagedPhotos.length - 1}
                          onClick={() => handleMovePhoto(idx, 1)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                          title="Đưa xuống sau"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setStagedPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                          }
                          className="rounded p-1 text-red-500 hover:bg-red-50"
                          title="Bỏ ảnh này"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="h-40 w-full overflow-hidden rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.previewUrl}
                        alt={`Trang ${idx + 1}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRotatePhoto(photo.id, false)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Xoay trái</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRotatePhoto(photo.id, true)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <RotateCw className="h-3 w-3" />
                        <span>Xoay phải</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setCropBox({ top: 3, left: 3, bottom: 97, right: 97 });
                          setEditingPhotoId(photo.id);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <Crop className="h-3 w-3" />
                        <span>Cắt ảnh</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: AI TẠO ĐỀ HSG MỚI ==================== */}
      {hsgMode === 'generate' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500">
              Mẫu chuyên đề HSG nhanh ({subjectMeta.label}):
            </p>
            <div className="flex flex-wrap gap-2">
              {subjectMeta.hsgPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setHsgLevel(preset.level);
                    setTotalPoints(preset.totalPoints);
                    setQuestionCount(preset.questionCount);
                    setHsgTitle(preset.title);
                    setHsgPrompt(preset.prompt);
                  }}
                  className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4 space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Thang điểm</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setTotalPoints(20)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                    totalPoints === 20
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  20 điểm (Chuẩn HSG)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setTotalPoints(10)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                    totalPoints === 10
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  10 điểm
                </button>
              </div>
            </div>

            <div className="md:col-span-5 space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Cấp độ thi</label>
              <select
                disabled={busy}
                value={hsgLevel}
                onChange={(e) => setHsgLevel(e.target.value as HsgExamLevel)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                {HSG_LEVEL_OPTIONS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Số câu Tự luận (mặc định 5–7)
              </label>
              <div className="flex items-center gap-1.5">
                {[5, 6, 7].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={busy}
                    onClick={() => setQuestionCount(cnt)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-bold ${
                      questionCount === cnt
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={12}
                  disabled={busy}
                  value={questionCount}
                  onChange={(e) =>
                    setQuestionCount(Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 5)))
                  }
                  className="w-16 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm font-bold text-center focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên đề thi HSG (tùy chọn)
              </label>
              <input
                type="text"
                disabled={busy}
                value={hsgTitle}
                onChange={(e) => setHsgTitle(e.target.value)}
                placeholder={`VD: Đề thi thử ${hsgLevel} môn Toán`}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex items-end justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerateHsgExam}
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Award className="h-4 w-4" />
                )}
                <span>
                  {busy
                    ? 'Đang chạy cuốn chiếu Python + Gemini Pro...'
                    : `AI Tạo Đề HSG (${questionCount} câu · ${totalPoints} điểm)`}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mô tả chuyên đề / Dạng toán từng câu
            </label>
            <textarea
              rows={4}
              disabled={busy}
              value={hsgPrompt}
              onChange={(e) => setHsgPrompt(e.target.value)}
              placeholder="VD: Câu 1 Khảo sát hàm số & tham số; Câu 2 Bất đẳng thức / Giá trị lớn nhất - nhỏ nhất; Câu 3 Phương trình hàm / Dãy số; Câu 4 Hình học không gian / Hình học phẳng; Câu 5 Tổ hợp - Số học..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* ==================== TIẾN TRÌNH CUỐN CHIẾU & THÔNG BÁO ==================== */}
      {busy && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-amber-950">
            <div className="flex items-center gap-2.5 font-semibold">
              <Loader2 className="h-4 w-4 animate-spin text-amber-700 shrink-0" />
              <span>{statusMsg || 'Đang xử lý bằng Python & Gemini Pro...'}</span>
            </div>
            <div className="flex items-center gap-2">
              {progress && (
                <span className="font-mono text-xs font-bold text-amber-800">
                  {progress.percent}%
                </span>
              )}
              {progress && (
                <button
                  type="button"
                  onClick={handleStopRolling}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
                >
                  <Square className="h-3 w-3" />
                  <span>Dừng</span>
                </button>
              )}
            </div>
          </div>

          {progress && (
            <>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-amber-200/70">
                <div
                  className="h-full rounded-full bg-amber-600 transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              {progress.completedLabels.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {progress.completedLabels.map((lbl, idx) => (
                    <span
                      key={`${lbl}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      <span>{lbl}</span>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {summaryMsg && !busy && !errorMsg && !hsgCheckpoint && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{summaryMsg}</span>
        </div>
      )}

      {hsgCheckpoint && !busy && (
        <GenerationCheckpointPanel
          completedCount={
            hsgCheckpoint.kind === 'solve'
              ? hsgCheckpoint.completedLabels.length
              : hsgCheckpoint.workingExam.essay.length
          }
          totalCount={
            hsgCheckpoint.kind === 'solve'
              ? hsgCheckpoint.queue.length
              : hsgCheckpoint.plan.slots.length
          }
          completedLabels={hsgCheckpoint.completedLabels}
          errorDetail={hsgCheckpoint.errorDetail}
          actionVerb={hsgCheckpoint.kind === 'solve' ? 'giải' : 'tạo'}
          onResume={handleResumeHsgCheckpoint}
          onStopAndUseCompleted={handleStopAndUseHsgCheckpoint}
        />
      )}

      {errorMsg && !hsgCheckpoint && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Lỗi xử lý Đề Học sinh giỏi</p>
            <p className="text-xs mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* ==================== MODAL CẮT / XOAY ẢNH CHỤP ĐỀ HSG ==================== */}
      {editingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <p className="text-sm font-bold text-slate-900">
                Cắt &amp; xoay ảnh đề HSG ({editingPhoto.fileName})
              </p>
              <button
                type="button"
                onClick={() => setEditingPhotoId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="relative mx-auto max-h-[55vh] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center">
                <div className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={editingPhoto.previewUrl}
                    alt="Xem trước ảnh cắt"
                    className="max-h-[52vh] w-auto block select-none"
                  />
                  <div
                    className="absolute border-2 border-amber-500 bg-amber-400/15 pointer-events-none"
                    style={{
                      top: `${cropBox.top}%`,
                      left: `${cropBox.left}%`,
                      width: `${Math.max(5, cropBox.right - cropBox.left)}%`,
                      height: `${Math.max(5, cropBox.bottom - cropBox.top)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Lề trên ({cropBox.top}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, cropBox.bottom - 10)}
                    value={cropBox.top}
                    onChange={(e) =>
                      setCropBox((b) => ({ ...b, top: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Lề dưới ({cropBox.bottom}%)</span>
                  <input
                    type="range"
                    min={Math.min(100, cropBox.top + 10)}
                    max={100}
                    value={cropBox.bottom}
                    onChange={(e) =>
                      setCropBox((b) => ({ ...b, bottom: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Lề trái ({cropBox.left}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, cropBox.right - 10)}
                    value={cropBox.left}
                    onChange={(e) =>
                      setCropBox((b) => ({ ...b, left: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600">Lề phải ({cropBox.right}%)</span>
                  <input
                    type="range"
                    min={Math.min(100, cropBox.left + 10)}
                    max={100}
                    value={cropBox.right}
                    onChange={(e) =>
                      setCropBox((b) => ({ ...b, right: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRotatePhoto(editingPhoto.id, false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Xoay trái 90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRotatePhoto(editingPhoto.id, true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Xoay phải 90°</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPhotoId(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleApplyCropToPhoto}
                  className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                >
                  Áp dụng cắt ảnh
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
