'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  TableProperties,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  isDailyQuotaExhaustedError,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import {
  MATRIX_EXAM_PERIOD_TYPES,
  MATRIX_GRADES_LIST,
  PREFILLED_MATRIX_7991_STORAGE_KEY,
  SUBJECT_COMPETENCY_CODES,
  computeMatrix7991Totals,
  createStarterMatrix7991Template,
  extractMatrix7991HintsFromPrompt,
  formatVnNumber,
  getDefaultMatrix7991Profile,
  isMatrixVandungCaoActive,
  normalizeMatrix7991Document,
  serializeMatrix7991ForExamCreation,
  syncMatrix7991QuestionCodes,
  type Matrix7991Chapter,
  type Matrix7991Document,
  type Matrix7991EnabledFormats,
  type Matrix7991UnitRow,
  type MatrixCognitiveLevelKey,
  type MatrixExamPeriodType,
  type MatrixRatioTarget,
} from '@/lib/matrix7991';
import { EXAM_SUBJECTS_LIST, type ExamSubject } from '@/lib/subjects';

const LOCAL_MATRICES_KEY = 'exam_system_saved_matrices_7991_v1';

const PROMPT_SAMPLE_CHIPS = [
  {
    label: 'Toán 12 · Cuối HK1',
    prompt: 'Làm cho tôi ma trận và bảng đặc tả đề thi cuối học kỳ 1 môn Toán 12 chuẩn định kì (MC Biết/Hiểu · Đúng-Sai 1-2-1 · Trả lời ngắn & Tự luận Vận dụng/Vận dụng cao).',
  },
  {
    label: 'Ngữ văn 12 · Đọc hiểu & Viết',
    prompt: 'Làm cho tôi ma trận và bảng đặc tả đề kiểm tra cuối học kỳ 1 môn Ngữ văn 12 gồm Đọc hiểu và Viết theo Công văn 7991.',
  },
  {
    label: 'Tiếng Anh 11 · Định kì',
    prompt: 'Tạo khung ma trận và bản đặc tả đề kiểm tra giữa học kỳ 1 môn Tiếng Anh 11 (60 phút) bám sát GDPT 2018.',
  },
  {
    label: 'Lịch sử 12 · Tư liệu + Tự luận',
    prompt: 'Xây dựng ma trận và bản đặc tả đề kiểm tra cuối học kỳ 1 môn Lịch sử 12 (không dùng trả lời ngắn).',
  },
  {
    label: 'Hóa học 10 · Thi thử 100% TN',
    prompt: 'Làm khung ma trận và đặc tả đề ôn tập / thi thử môn Hóa học 10 (50 phút, 100% trắc nghiệm 3 phần).',
  },
];

type FormatKey = 'mc' | 'tf' | 'sa' | 'es';

export function Matrix7991Workspace() {
  const router = useRouter();
  const { dbProvider, teacherSession, hasEffectiveGeminiKey, openGeminiKeyModal } = useSupabase();

  // Form điều khiển Prompt-to-Matrix
  const [promptText, setPromptText] = useState(
    'Làm cho tôi ma trận và bảng đặc tả đề thi cuối học kỳ 1 môn Toán 12'
  );
  const [autoDetectPrompt, setAutoDetectPrompt] = useState(true);
  const [subject, setSubject] = useState<ExamSubject>('Toán học');
  const [grade, setGrade] = useState<number>(12);
  const [examType, setExamType] = useState<MatrixExamPeriodType>('Cuối HK1');
  const [durationMinutes, setDurationMinutes] = useState<number>(90);
  const [enabledFormats, setEnabledFormats] = useState<Matrix7991EnabledFormats>(
    () => getDefaultMatrix7991Profile('Toán học', 'Cuối HK1').enabledFormats
  );
  const [targetRatios, setTargetRatios] = useState<MatrixRatioTarget>({
    biet: 40,
    hieu: 30,
    vandung: 20,
    vandungCao: 10,
  });

  // Tài liệu ma trận hiện tại
  const [matrixDoc, setMatrixDoc] = useState<Matrix7991Document>(() =>
    createStarterMatrix7991Template({
      subject: 'Toán học',
      grade: 12,
      examType: 'Cuối HK1',
      promptText: 'Làm cho tôi ma trận và bảng đặc tả đề thi cuối học kỳ 1 môn Toán 12',
      targetRatios: { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 },
    })
  );

  // Danh sách ma trận đã lưu & trạng thái API
  const [savedMatrices, setSavedMatrices] = useState<Matrix7991Document[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [docxOrientation, setDocxOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadLocalMatrices = useCallback((): Matrix7991Document[] => {
    try {
      const raw = window.localStorage.getItem(LOCAL_MATRICES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<Matrix7991Document>[];
      return Array.isArray(parsed) ? parsed.map((m) => normalizeMatrix7991Document(m)) : [];
    } catch {
      return [];
    }
  }, []);

  const persistLocalMatrices = useCallback((list: Matrix7991Document[]) => {
    try {
      window.localStorage.setItem(LOCAL_MATRICES_KEY, JSON.stringify(list.slice(0, 30)));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const loadSavedMatrices = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const res = await fetch('/api/matrix-7991', { cache: 'no-store' });
      const payload = (await res.json().catch(() => ({}))) as {
        matrices?: Partial<Matrix7991Document>[];
        storage?: string;
      };
      if (res.ok && payload.storage === 'neon' && Array.isArray(payload.matrices)) {
        setSavedMatrices(payload.matrices.map((m) => normalizeMatrix7991Document(m)));
      } else {
        setSavedMatrices(loadLocalMatrices());
      }
    } catch {
      setSavedMatrices(loadLocalMatrices());
    } finally {
      setLoadingSaved(false);
    }
  }, [loadLocalMatrices]);

  useEffect(() => {
    loadSavedMatrices();
  }, [loadSavedMatrices]);

  const applySubjectAndTypeProfile = (
    nextSubject: ExamSubject,
    nextType: MatrixExamPeriodType,
    nextGrade: number,
    customDuration?: number
  ) => {
    const profile = getDefaultMatrix7991Profile(nextSubject, nextType);
    const nextDuration = customDuration || profile.defaultDurationMinutes;
    setSubject(nextSubject);
    setExamType(nextType);
    setGrade(nextGrade);
    setDurationMinutes(nextDuration);
    setEnabledFormats(profile.enabledFormats);

    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        subject: nextSubject,
        grade: nextGrade,
        examType: nextType,
        durationMinutes: nextDuration,
        enabledFormats: profile.enabledFormats,
        pointsConfig: profile.pointsConfig,
      })
    );
  };

  const applyTargetRatios = (nextRatios: MatrixRatioTarget, toastMessage?: string) => {
    setTargetRatios(nextRatios);
    const collapseVdc = nextRatios.vandungCao <= 0;
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        targetRatios: nextRatios,
        ...(collapseVdc
          ? {
              chapters: prev.chapters.map((ch) => ({
                ...ch,
                units: ch.units.map((u) => ({
                  ...u,
                  mc: {
                    biet: u.mc.biet,
                    hieu: u.mc.hieu,
                    vandung: u.mc.vandung + (u.mc.vandungCao || 0),
                    vandungCao: 0,
                  },
                  tf: {
                    biet: u.tf.biet,
                    hieu: u.tf.hieu,
                    vandung: u.tf.vandung + (u.tf.vandungCao || 0),
                    vandungCao: 0,
                  },
                  sa: {
                    biet: u.sa.biet,
                    hieu: u.sa.hieu,
                    vandung: u.sa.vandung + (u.sa.vandungCao || 0),
                    vandungCao: 0,
                  },
                  es: {
                    biet: u.es.biet,
                    hieu: u.es.hieu,
                    vandung: u.es.vandung + (u.es.vandungCao || 0),
                    vandungCao: 0,
                  },
                  ...(u.esPoints
                    ? {
                        esPoints: {
                          biet: u.esPoints.biet,
                          hieu: u.esPoints.hieu,
                          vandung:
                            Math.round(
                              (u.esPoints.vandung + (u.esPoints.vandungCao || 0)) * 100
                            ) / 100,
                          vandungCao: 0,
                        },
                      }
                    : {}),
                  spec: {
                    ...u.spec,
                    vandungYccd:
                      u.spec.vandungYccd || u.spec.vandungCaoYccd || '',
                    vandungCaoYccd: '',
                  },
                })),
              })),
            }
          : {}),
      })
    );
    if (toastMessage) {
      setNotice({ type: 'success', text: toastMessage });
    }
  };

  const handlePromptChange = (val: string) => {
    setPromptText(val);
    if (!autoDetectPrompt || !val.trim()) return;
    const hints = extractMatrix7991HintsFromPrompt(val, undefined, targetRatios);
    const profile = getDefaultMatrix7991Profile(hints.subject, hints.examType);
    setSubject(hints.subject);
    setGrade(hints.grade);
    setExamType(hints.examType);
    setDurationMinutes(hints.durationMinutes);
    setEnabledFormats(profile.enabledFormats);
    setTargetRatios(hints.targetRatios);
  };

  const handleToggleFormat = (fmt: FormatKey) => {
    const nextFormats = {
      ...enabledFormats,
      [fmt]: !enabledFormats[fmt],
    };
    if (!nextFormats.mc && !nextFormats.tf && !nextFormats.sa && !nextFormats.es) {
      setNotice({ type: 'error', text: 'Phải giữ ít nhất 1 dạng thức câu hỏi trong ma trận.' });
      return;
    }
    setEnabledFormats(nextFormats);
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        enabledFormats: nextFormats,
      })
    );
  };

  const handleQuickSwitchFullMc = (toFullMc: boolean) => {
    const nextType: MatrixExamPeriodType = toFullMc ? 'Ôn tập / Thi thử' : 'Cuối HK1';
    applySubjectAndTypeProfile(subject, nextType, grade);
    setNotice({
      type: 'success',
      text: toFullMc
        ? `Đã chuyển cấu trúc môn ${subject} sang 100% Trắc nghiệm (chuẩn Đề ôn tập / Thi thử).`
        : `Đã chuyển cấu trúc môn ${subject} sang Kiểm tra định kì chuẩn CV 7991.`,
    });
  };

  const handleLoadStarterTemplate = () => {
    const template = createStarterMatrix7991Template({
      subject,
      grade,
      examType,
      promptText,
      targetRatios,
    });
    template.durationMinutes = durationMinutes;
    template.enabledFormats = enabledFormats;
    template.targetRatios = targetRatios;
    setMatrixDoc(syncMatrix7991QuestionCodes(template));
    setNotice({
      type: 'success',
      text: `Đã nạp khung mẫu chuẩn ${subject} lớp ${grade} (${
        targetRatios.vandungCao > 0
          ? `4 mức: ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}-${targetRatios.vandungCao}`
          : `3 mức CV 7991: ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}`
      }). Bạn có thể chỉnh sửa trực tiếp các ô.`,
    });
  };

  const handleGenerateWithAi = async () => {
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !savedKey) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (miễn phí) trước khi tạo Ma trận & Bản đặc tả bằng AI.'
      );
      return;
    }

    setGenerating(true);
    setNotice(null);

    try {
      const profile = getDefaultMatrix7991Profile(subject, examType);
      const res = await fetch('/api/matrix-7991', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          action: 'generate',
          promptText: promptText.trim(),
          subject,
          grade,
          examType,
          durationMinutes,
          targetRatios,
          enabledFormats,
          pointsConfig: profile.pointsConfig,
          geminiApiKey: savedKey || undefined,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        matrix?: Matrix7991Document;
        modelUsed?: string;
        error?: string;
        code?: string;
      };

      if (!res.ok || !payload.matrix) {
        if (
          res.status === 400 &&
          (payload.code === 'MISSING_TEACHER_GEMINI_KEY' || /gemini api key/i.test(payload.error || ''))
        ) {
          openGeminiKeyModal(payload.error);
        }
        const msg = sanitizeFriendlyErrorMessage(
          { message: payload.error, status: res.status, code: payload.code },
          'Không thể tạo khung ma trận & bản đặc tả bằng AI.'
        );
        if (isDailyQuotaExhaustedError({ message: payload.error, code: payload.code })) {
          openGeminiKeyModal(msg);
        }
        throw new Error(msg);
      }

      const normalized = normalizeMatrix7991Document(payload.matrix);
      setMatrixDoc(normalized);
      setSubject(normalized.subject);
      setGrade(normalized.grade);
      setExamType(normalized.examType);
      setDurationMinutes(normalized.durationMinutes);
      setEnabledFormats(normalized.enabledFormats);
      setTargetRatios(normalized.targetRatios);
      setNotice({
        type: 'success',
        text: `Đã tạo xong Khung ma trận & Bản đặc tả CV 7991 (${payload.modelUsed || 'Gemini AI'}). Kiểm tra và chỉnh sửa trực tiếp nếu cần.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi kết nối Gemini AI khi tạo ma trận.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveMatrix = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const synced = syncMatrix7991QuestionCodes(matrixDoc);
      const res = await fetch('/api/matrix-7991', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          matrix: synced,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        matrix?: Matrix7991Document;
        storage?: string;
        error?: string;
      };
      if (!res.ok || !payload.matrix) {
        throw new Error(payload.error || 'Không thể lưu khung ma trận.');
      }

      const saved = normalizeMatrix7991Document(payload.matrix);
      setMatrixDoc(saved);

      if (payload.storage !== 'neon') {
        const current = loadLocalMatrices().filter((m) => m.id !== saved.id);
        const nextList = [saved, ...current];
        persistLocalMatrices(nextList);
        setSavedMatrices(nextList);
      } else {
        await loadSavedMatrices();
      }

      setNotice({
        type: 'success',
        text:
          payload.storage === 'neon'
            ? `Đã lưu "${saved.title}" lên Neon Postgres Cloud.`
            : `Đã lưu "${saved.title}" vào bộ nhớ trình duyệt.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi lưu ma trận.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedMatrix = async (id: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa khung ma trận này?')) return;
    try {
      await fetch(`/api/matrix-7991?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const nextLocal = loadLocalMatrices().filter((m) => m.id !== id);
      persistLocalMatrices(nextLocal);
      setSavedMatrices((prev) => prev.filter((m) => m.id !== id));
    } catch {
      // Ignore
    }
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    setNotice(null);
    try {
      const synced = syncMatrix7991QuestionCodes(matrixDoc);
      const res = await fetch('/api/matrix-7991/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matrix: synced, orientation: docxOrientation }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Không thể xuất file Word (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const fnMatch = cd.match(/filename="([^"]+)"/i);
      const filename = fnMatch ? fnMatch[1] : `ma-tran-dac-ta-${synced.grade}.docx`;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi xuất file Word (.docx).',
      });
    } finally {
      setExportingDocx(false);
    }
  };

  const handleProceedToGenerateExam = () => {
    const synced = syncMatrix7991QuestionCodes(matrixDoc);
    const bridgePayload = serializeMatrix7991ForExamCreation(synced);
    try {
      window.sessionStorage.setItem(
        PREFILLED_MATRIX_7991_STORAGE_KEY,
        JSON.stringify(bridgePayload)
      );
    } catch {
      // Ignore
    }
    const qs = new URLSearchParams({
      mode: 'matrix',
      fromMatrix7991: '1',
    });
    if (synced.id) qs.set('matrixId', synced.id);
    router.push(`/admin/exams/create?${qs.toString()}`);
  };

  // Hàm chỉnh sửa trực tiếp Bảng 1 & Bảng 2
  const updateChapterName = (chIdx: number, name: string) => {
    setMatrixDoc((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch, i) => (i === chIdx ? { ...ch, chapterName: name } : ch)),
    }));
  };

  const addChapter = () => {
    const nextNum = matrixDoc.chapters.length + 1;
    const id = `ch-${Date.now()}`;
    const nl = SUBJECT_COMPETENCY_CODES[matrixDoc.subject]?.[0]?.code || 'NL1';
    const newChapter: Matrix7991Chapter = {
      id,
      orderNumber: nextNum,
      chapterName: `Chủ đề ${nextNum}. Chủ đề bổ sung`,
      units: [
        {
          id: `${id}-u-1`,
          unitName: `Đơn vị kiến thức ${nextNum}.1`,
          mc: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
          tf: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
          sa: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
          es: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
          spec: {
            bietYccd: '',
            hieuYccd: '',
            vandungYccd: '',
            vandungCaoYccd: '',
            bietQuestionCodes: '',
            hieuQuestionCodes: '',
            vandungQuestionCodes: '',
            vandungCaoQuestionCodes: '',
            competencyCodes: nl,
          },
        },
      ],
    };
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        chapters: [...prev.chapters, newChapter],
      })
    );
  };

  const removeChapter = (chIdx: number) => {
    if (matrixDoc.chapters.length <= 1) {
      setNotice({ type: 'error', text: 'Khung ma trận phải có ít nhất 1 chủ đề / chương.' });
      return;
    }
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        chapters: prev.chapters.filter((_, i) => i !== chIdx),
      })
    );
  };

  const addUnitToChapter = (chIdx: number) => {
    const ch = matrixDoc.chapters[chIdx];
    if (!ch) return;
    const nl = SUBJECT_COMPETENCY_CODES[matrixDoc.subject]?.[0]?.code || 'NL1';
    const newUnit: Matrix7991UnitRow = {
      id: `${ch.id}-u-${Date.now()}`,
      unitName: `Đơn vị kiến thức ${ch.orderNumber}.${ch.units.length + 1}`,
      mc: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
      tf: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
      sa: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
      es: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
      spec: {
        bietYccd: '',
        hieuYccd: '',
        vandungYccd: '',
        vandungCaoYccd: '',
        bietQuestionCodes: '',
        hieuQuestionCodes: '',
        vandungQuestionCodes: '',
        vandungCaoQuestionCodes: '',
        competencyCodes: nl,
      },
    };
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        chapters: prev.chapters.map((c, idx) =>
          idx === chIdx ? { ...c, units: [...c.units, newUnit] } : c
        ),
      })
    );
  };

  const removeUnitFromChapter = (chIdx: number, uIdx: number) => {
    const ch = matrixDoc.chapters[chIdx];
    if (!ch || ch.units.length <= 1) return;
    setMatrixDoc((prev) =>
      syncMatrix7991QuestionCodes({
        ...prev,
        chapters: prev.chapters.map((c, idx) =>
          idx === chIdx ? { ...c, units: c.units.filter((_, ui) => ui !== uIdx) } : c
        ),
      })
    );
  };

  const updateUnitField = (
    chIdx: number,
    uIdx: number,
    updater: (u: Matrix7991UnitRow) => Matrix7991UnitRow,
    resyncCodes = false
  ) => {
    setMatrixDoc((prev) => {
      const updated: Matrix7991Document = {
        ...prev,
        chapters: prev.chapters.map((ch, ci) =>
          ci === chIdx
            ? {
                ...ch,
                units: ch.units.map((u, ui) => (ui === uIdx ? updater(u) : u)),
              }
            : ch
        ),
      };
      return resyncCodes ? syncMatrix7991QuestionCodes(updated) : updated;
    });
  };

  const totals = useMemo(() => computeMatrix7991Totals(matrixDoc), [matrixDoc]);

  const activeFormats = useMemo(() => {
    const list: Array<{ key: FormatKey; label: string; shortLabel: string }> = [];
    if (matrixDoc.enabledFormats.mc) {
      list.push({ key: 'mc', label: 'TNKQ Nhiều lựa chọn', shortLabel: 'Nhiều lựa chọn' });
    }
    if (matrixDoc.enabledFormats.tf) {
      list.push({ key: 'tf', label: 'TNKQ Đúng – Sai (lệnh)', shortLabel: 'Đúng – Sai' });
    }
    if (matrixDoc.enabledFormats.sa) {
      list.push({ key: 'sa', label: 'TNKQ Trả lời ngắn', shortLabel: 'Trả lời ngắn' });
    }
    if (matrixDoc.enabledFormats.es) {
      list.push({ key: 'es', label: 'Tự luận', shortLabel: 'Tự luận' });
    }
    return list;
  }, [matrixDoc.enabledFormats]);

  const competencyLegend = SUBJECT_COMPETENCY_CODES[matrixDoc.subject] || [];
  const targetRatioSum =
    targetRatios.biet + targetRatios.hieu + targetRatios.vandung + targetRatios.vandungCao;
  const includeVdc =
    isMatrixVandungCaoActive(matrixDoc) || totals.commandsByLevel.vandungCao > 0;
  const levelColumns = useMemo(() => {
    const cols: Array<{
      key: MatrixCognitiveLevelKey;
      label: string;
      shortLabel: string;
      thClass: string;
    }> = [
      { key: 'biet', label: 'Biết', shortLabel: 'Biết', thClass: 'bg-blue-50/70' },
      { key: 'hieu', label: 'Hiểu', shortLabel: 'Hiểu', thClass: 'bg-emerald-50/70' },
      { key: 'vandung', label: 'Vận dụng', shortLabel: 'VD', thClass: 'bg-amber-50/70' },
    ];
    if (includeVdc) {
      cols.push({
        key: 'vandungCao',
        label: 'VD cao',
        shortLabel: 'VDC',
        thClass: 'bg-rose-50/70 text-rose-900',
      });
    }
    return cols;
  }, [includeVdc]);
  const lvlCnt = levelColumns.length;

  return (
    <div className="space-y-6">
      {/* Tiêu đề trang */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <TableProperties className="h-6 w-6 text-indigo-600" />
            <span>Tạo Khung Ma trận &amp; Bản đặc tả (Chuẩn Công văn 7991)</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 · Chương trình GDPT 2018 (Bộ SGK thống nhất 2026) · Hỗ trợ tất cả 10 môn học từ Khối 6 đến Khối 12.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowSavedDrawer((v) => !v);
            if (!showSavedDrawer) loadSavedMatrices();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
        >
          <FolderOpen className="h-4 w-4 text-indigo-600" />
          <span>Ma trận đã lưu ({savedMatrices.length})</span>
        </button>
      </div>

      {/* Ngăn kéo Ma trận đã lưu */}
      {showSavedDrawer && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-indigo-950 flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-indigo-600" />
              <span>
                Kho Ma trận &amp; Đặc tả đã lưu ({dbProvider === 'neon' ? 'Neon Postgres Cloud' : 'Trình duyệt'})
              </span>
            </p>
            <button
              type="button"
              onClick={loadSavedMatrices}
              disabled={loadingSaved}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingSaved ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          {savedMatrices.length === 0 ? (
            <p className="text-xs text-slate-600">
              Chưa có ma trận nào được lưu. Hãy tạo bằng AI hoặc chỉnh sửa bảng mẫu rồi bấm &quot;Lưu Ma trận&quot;.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {savedMatrices.map((item) => (
                <div
                  key={item.id || item.title}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const norm = normalizeMatrix7991Document(item);
                      setMatrixDoc(norm);
                      setSubject(norm.subject);
                      setGrade(norm.grade);
                      setExamType(norm.examType);
                      setDurationMinutes(norm.durationMinutes);
                      setEnabledFormats(norm.enabledFormats);
                      setTargetRatios(norm.targetRatios);
                      setPromptText(norm.promptText || norm.title);
                      setShowSavedDrawer(false);
                      setNotice({ type: 'success', text: `Đã nạp "${norm.title}".` });
                    }}
                    className="text-left flex-1 min-w-0 group"
                  >
                    <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {item.subject} · Lớp {item.grade} · {item.examType} · {item.durationMinutes}p
                    </p>
                  </button>
                  {item.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedMatrix(item.id!)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Xóa ma trận"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Khối 1: Prompt-to-Matrix & Cấu hình thông số CV 7991 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <span>1. Nhập mô tả ngôn ngữ tự nhiên (Prompt-to-Matrix) &amp; Cấu hình dạng thức</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Mô tả yêu cầu bằng tiếng Việt tự nhiên — hệ thống tự nhận diện môn học, khối lớp, kỳ kiểm tra và tự áp dụng dạng thức chuẩn Bộ GD&amp;ĐT.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDetectPrompt}
              onChange={(e) => setAutoDetectPrompt(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Tự nhận diện Môn &amp; Lớp từ câu mô tả</span>
          </label>
        </div>

        {/* Mẫu nhanh */}
        <div className="flex flex-wrap gap-2">
          {PROMPT_SAMPLE_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                setAutoDetectPrompt(true);
                handlePromptChange(chip.prompt);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 transition-colors"
            >
              <Wand2 className="h-3 w-3 text-indigo-600" />
              <span>{chip.label}</span>
            </button>
          ))}
        </div>

        {/* Ô nhập mô tả tự nhiên */}
        <div>
          <textarea
            rows={3}
            value={promptText}
            onChange={(e) => handlePromptChange(e.target.value)}
            placeholder='Ví dụ: "Làm cho tôi ma trận và bảng đặc tả đề thi cuối học kỳ 1 môn Toán 12"'
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        {/* Bộ chọn hỗ trợ: Môn học, Khối, Kỳ, Thời gian */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Môn học (GDPT 2018)</label>
            <select
              value={subject}
              onChange={(e) => applySubjectAndTypeProfile(e.target.value as ExamSubject, examType, grade)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {EXAM_SUBJECTS_LIST.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Khối lớp</label>
            <select
              value={grade}
              onChange={(e) => applySubjectAndTypeProfile(subject, examType, Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {MATRIX_GRADES_LIST.map((g) => (
                <option key={g} value={g}>
                  Lớp {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kỳ kiểm tra / Loại đề</label>
            <select
              value={examType}
              onChange={(e) =>
                applySubjectAndTypeProfile(subject, e.target.value as MatrixExamPeriodType, grade)
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {MATRIX_EXAM_PERIOD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Thời gian (phút)</label>
            <input
              type="number"
              min={15}
              max={180}
              value={durationMinutes}
              onChange={(e) => {
                const v = Math.max(15, Math.min(180, Number(e.target.value) || 45));
                setDurationMinutes(v);
                setMatrixDoc((prev) => ({ ...prev, durationMinutes: v }));
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Cấu hình dạng thức & Tỉ lệ Biết - Hiểu - Vận dụng */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
                <span>Bật / Tắt Dạng thức câu hỏi (CV 7991)</span>
              </p>
              {subject !== 'Ngữ văn' && subject !== 'Tiếng Anh' && (
                <div className="inline-flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickSwitchFullMc(false)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      enabledFormats.es
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Định kì (TN + TL)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickSwitchFullMc(true)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      !enabledFormats.es
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    100% Trắc nghiệm
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { key: 'mc' as const, label: 'Nhiều lựa chọn' },
                { key: 'tf' as const, label: 'Đúng – Sai (4 ý)' },
                { key: 'sa' as const, label: 'Trả lời ngắn' },
                { key: 'es' as const, label: 'Tự luận' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    enabledFormats[item.key]
                      ? 'border-indigo-300 bg-white text-indigo-900 shadow-2xs'
                      : 'border-slate-200 bg-slate-100/60 text-slate-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={enabledFormats[item.key]}
                    onChange={() => handleToggleFormat(item.key)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              {getDefaultMatrix7991Profile(subject, examType).structureLabel}
            </p>
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Tỉ lệ mức độ đánh giá (%)
              </p>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  targetRatioSum === 100
                    ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                    : 'border-red-300 bg-red-100 text-red-800'
                }`}
              >
                Tổng: {targetRatioSum}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  applyTargetRatios(
                    { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 },
                    'Đã chuyển sang cấu trúc 4 mức (40% Biết – 30% Hiểu – 20% Vận dụng – 10% Vận dụng cao).'
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  targetRatios.vandungCao > 0
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                4 mức (40 - 30 - 20 - 10)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyTargetRatios(
                    { biet: 40, hieu: 30, vandung: 30, vandungCao: 0 },
                    'Đã thu gọn sang khung 3 mức chuẩn CV 7991 (40% Biết – 30% Hiểu – 30% Vận dụng).'
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  targetRatios.vandungCao === 0
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                3 mức chuẩn CV 7991 (40 - 30 - 30)
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Biết (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={targetRatios.biet}
                  onChange={(e) =>
                    applyTargetRatios({
                      ...targetRatios,
                      biet: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-blue-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Hiểu (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={targetRatios.hieu}
                  onChange={(e) =>
                    applyTargetRatios({
                      ...targetRatios,
                      hieu: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-emerald-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Vận dụng (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={targetRatios.vandung}
                  onChange={(e) =>
                    applyTargetRatios({
                      ...targetRatios,
                      vandung: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-amber-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Vận dụng cao (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={targetRatios.vandungCao}
                  onChange={(e) =>
                    applyTargetRatios({
                      ...targetRatios,
                      vandungCao: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-rose-700"
                />
              </div>
            </div>
            {targetRatioSum !== 100 && (
              <p className="text-[11px] font-bold text-red-600">
                Tổng 4 mức hiện tại là {targetRatioSum}% (phải bằng đúng 100%).
              </p>
            )}
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Mặc định định kì: <strong>P.I Nhiều lựa chọn</strong> 100% Biết/Hiểu (8+4) ·{' '}
              <strong>P.II Đúng-Sai</strong> 1 Biết – 2 Hiểu – 1 VD/câu ·{' '}
              <strong>P.III &amp; P.IV</strong> Vận dụng{targetRatios.vandungCao > 0 ? '/VDC' : ''} (3+1 / 2+1).
              Giáo viên vẫn chỉnh tay từng ô trên bảng bên dưới tự do.
            </p>
          </div>
        </div>

        {/* Nút thực thi */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLoadStarterTemplate}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-4 w-4 text-slate-600" />
            <span>Nạp khung mẫu chuẩn {subject} (không gọi AI)</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateWithAi}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>
              {generating ? 'Gemini AI đang lập Ma trận & Bản đặc tả...' : 'Tạo Ma trận & Bản đặc tả bằng AI'}
            </span>
          </button>
        </div>

        {notice && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs sm:text-sm font-medium ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}
      </section>

      {/* Thanh tiêu đề + Hành động chính cho 2 bảng */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
              Tên hồ sơ Ma trận &amp; Bản đặc tả
            </label>
            <input
              type="text"
              value={matrixDoc.title}
              onChange={(e) => setMatrixDoc((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMatrixDoc((prev) => syncMatrix7991QuestionCodes(prev))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Đánh số lại mã câu TN, ĐS, TLN, TL từ trên xuống dưới khớp với Bảng 1"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Đồng bộ mã câu</span>
            </button>

            <button
              type="button"
              onClick={handleSaveMatrix}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Lưu Ma trận</span>
            </button>

            <div className="inline-flex items-center rounded-xl border border-blue-300 bg-blue-50/70 p-0.5">
              <button
                type="button"
                onClick={() => setDocxOrientation('landscape')}
                disabled={exportingDocx}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  docxOrientation === 'landscape'
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Xuất Word khổ giấy A4 Ngang (Landscape)"
              >
                A4 Ngang
              </button>
              <button
                type="button"
                onClick={() => setDocxOrientation('portrait')}
                disabled={exportingDocx}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  docxOrientation === 'portrait'
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Xuất Word khổ giấy A4 Dọc (Portrait)"
              >
                A4 Dọc
              </button>
              <button
                type="button"
                onClick={handleExportDocx}
                disabled={exportingDocx}
                className="ml-0.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {exportingDocx ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Tải Word (.docx)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleProceedToGenerateExam}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Sinh đề từ Ma trận này</span>
            </button>
          </div>
        </div>

        {/* Huy hiệu thống kê nhanh theo thời gian thực */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-800">
            Môn: <strong>{matrixDoc.subject}</strong> · Lớp <strong>{matrixDoc.grade}</strong> · {matrixDoc.durationMinutes} phút
          </span>
          <span
            className={`rounded-lg border px-2.5 py-1 font-bold ${
              Math.abs(totals.grandTotalPoints - 10) <= 0.05
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-900'
            }`}
          >
            Tổng điểm: {formatVnNumber(totals.grandTotalPoints)} / 10 điểm
          </span>
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
            Tổng lệnh hỏi: <strong>{totals.grandTotalCommands}</strong> · Số câu: <strong>{formatVnNumber(totals.questionsByFormat.grandTotalQuestions)}</strong>
          </span>
          <span className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">
            Biết: {formatVnNumber(totals.percentByLevel.biet)}% · Hiểu: {formatVnNumber(totals.percentByLevel.hieu)}% · Vận dụng: {formatVnNumber(totals.percentByLevel.vandung)}%
            {includeVdc ? ` · VD cao: ${formatVnNumber(totals.percentByLevel.vandungCao)}%` : ''}
          </span>
        </div>
      </section>

      {/* BẢNG 1 — KHUNG MA TRẬN ĐỀ KIỂM TRA ĐỊNH KÌ */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-blue-600" />
              <span>Bảng 1 — KHUNG MA TRẬN ĐỀ KIỂM TRA ĐỊNH KÌ</span>
            </h2>
            <p className="text-xs text-slate-500">
              Chỉnh sửa trực tiếp tên chương, đơn vị kiến thức hoặc số lượng câu/lệnh hỏi — điểm số &amp; tỉ lệ % tự động tính lại ngay lập tức.
            </p>
          </div>
          <button
            type="button"
            onClick={addChapter}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm Chủ đề / Chương</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-300">
          <table className="w-full min-w-[960px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold">
                <th rowSpan={3} className="border border-slate-300 px-2 py-2 w-10 text-center">
                  TT
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2.5 py-2 min-w-[170px] text-left">
                  Chủ đề / Chương
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2.5 py-2 min-w-[200px] text-left">
                  Nội dung / Đơn vị kiến thức
                </th>
                <th
                  colSpan={activeFormats.length * lvlCnt}
                  className="border border-slate-300 px-2 py-2 text-center bg-indigo-50 text-indigo-950"
                >
                  Mức độ đánh giá
                </th>
                <th
                  colSpan={lvlCnt}
                  rowSpan={2}
                  className="border border-slate-300 px-2 py-2 text-center bg-slate-100"
                >
                  Tổng số lệnh hỏi
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2 py-2 w-20 text-center">
                  Điểm ĐVKT
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2 py-2 w-20 text-center">
                  Điểm theo Chương
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2 py-2 w-20 text-center">
                  Tỉ lệ % điểm
                </th>
              </tr>
              <tr className="bg-slate-50 text-slate-900 font-bold">
                {activeFormats.map((fmt) => (
                  <th
                    key={fmt.key}
                    colSpan={lvlCnt}
                    className="border border-slate-300 px-2 py-1.5 text-center"
                  >
                    {fmt.label}
                  </th>
                ))}
              </tr>
              <tr className="bg-slate-50 text-slate-700 font-semibold text-[11px]">
                {activeFormats.flatMap((fmt) =>
                  levelColumns.map((lv) => (
                    <th
                      key={`${fmt.key}-${lv.key}`}
                      className={`border border-slate-300 px-1.5 py-1 text-center w-14 ${lv.thClass}`}
                    >
                      {lv.label}
                    </th>
                  ))
                )}
                {levelColumns.map((lv) => (
                  <th
                    key={`sum-head-${lv.key}`}
                    className={`border border-slate-300 px-1.5 py-1 text-center w-12 ${lv.thClass}`}
                  >
                    {lv.label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {matrixDoc.chapters.map((ch, chIdx) => {
                const chStat = totals.chapterStatsById[ch.id] || {
                  chapterTotalPoints: 0,
                  chapterPercent: 0,
                };
                return ch.units.map((u, uIdx) => {
                  const uStat = totals.unitStatsById[u.id];
                  const isFirst = uIdx === 0;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 px-2 py-2 text-center font-bold text-slate-800 align-top bg-slate-50/40"
                        >
                          {ch.orderNumber}
                        </td>
                      )}

                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 p-2 align-top bg-slate-50/40 space-y-1.5"
                        >
                          <textarea
                            rows={Math.max(2, ch.units.length + 1)}
                            value={ch.chapterName}
                            onChange={(e) => updateChapterName(chIdx, e.target.value)}
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => addUnitToChapter(chIdx)}
                              className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              <Plus className="h-3 w-3" />
                              <span>ĐVKT</span>
                            </button>
                            {matrixDoc.chapters.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeChapter(chIdx)}
                                className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Xóa chương</span>
                              </button>
                            )}
                          </div>
                        </td>
                      )}

                      <td className="border border-slate-300 p-2 align-top space-y-1">
                        <div className="flex items-start gap-1">
                          <textarea
                            rows={2}
                            value={u.unitName}
                            onChange={(e) =>
                              updateUnitField(chIdx, uIdx, (prev) => ({
                                ...prev,
                                unitName: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                          {ch.units.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeUnitFromChapter(chIdx, uIdx)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 shrink-0"
                              title="Xóa đơn vị kiến thức này"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      {activeFormats.flatMap((fmt) =>
                        levelColumns.map((lv) => {
                          const val = u[fmt.key][lv.key];
                          const esPts =
                            fmt.key === 'es' && uStat ? uStat.esPointsByLevel[lv.key] : undefined;
                          return (
                            <td key={`${u.id}-${fmt.key}-${lv.key}`} className="border border-slate-300 p-1 text-center align-middle">
                              <input
                                type="number"
                                min={0}
                                max={40}
                                value={val}
                                onChange={(e) => {
                                  const nextVal = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  updateUnitField(
                                    chIdx,
                                    uIdx,
                                    (prev) => ({
                                      ...prev,
                                      [fmt.key]: {
                                        ...prev[fmt.key],
                                        [lv.key]: nextVal,
                                      },
                                    }),
                                    true
                                  );
                                }}
                                className="w-11 rounded border border-slate-200 px-1 py-1 text-center text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                              />
                              {fmt.key === 'es' && (val > 0 || (esPts || 0) > 0) && (
                                <div className="mt-1 flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.25}
                                    value={esPts ?? 0}
                                    onChange={(e) => {
                                      const pt = Math.max(0, Number(e.target.value) || 0);
                                      updateUnitField(chIdx, uIdx, (prev) => ({
                                        ...prev,
                                        esPoints: {
                                          biet: uStat?.esPointsByLevel.biet ?? prev.esPoints?.biet ?? 0,
                                          hieu: uStat?.esPointsByLevel.hieu ?? prev.esPoints?.hieu ?? 0,
                                          vandung: uStat?.esPointsByLevel.vandung ?? prev.esPoints?.vandung ?? 0,
                                          vandungCao:
                                            uStat?.esPointsByLevel.vandungCao ??
                                            prev.esPoints?.vandungCao ??
                                            0,
                                          [lv.key]: pt,
                                        },
                                      }));
                                    }}
                                    title="Điểm Tự luận mức này"
                                    className="w-11 rounded border border-indigo-200 bg-indigo-50/50 px-0.5 py-0.5 text-center text-[10px] font-semibold text-indigo-800"
                                  />
                                  <span className="text-[10px] text-slate-500">đ</span>
                                </div>
                              )}
                            </td>
                          );
                        })
                      )}

                      {levelColumns.map((lv) => (
                        <td
                          key={`u-sum-${u.id}-${lv.key}`}
                          className="border border-slate-300 px-1.5 py-2 text-center font-bold text-slate-900"
                        >
                          {uStat?.byLevelCommands[lv.key] || 0}
                        </td>
                      ))}
                      <td className="border border-slate-300 px-2 py-2 text-center font-semibold text-slate-800">
                        {formatVnNumber(uStat?.unitTotalPoints || 0)}
                      </td>

                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 px-2 py-2 text-center font-bold text-indigo-900 bg-indigo-50/30"
                        >
                          {formatVnNumber(chStat.chapterTotalPoints)}
                        </td>
                      )}
                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 px-2 py-2 text-center font-bold text-indigo-900 bg-indigo-50/30"
                        >
                          {formatVnNumber(chStat.chapterPercent)}%
                        </td>
                      )}
                    </tr>
                  );
                });
              })}
            </tbody>

            <tfoot>
              {/* Tổng số lệnh hỏi */}
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                  Tổng số lệnh hỏi
                </td>
                {activeFormats.flatMap((fmt) => {
                  const c = totals.commandsByFormatAndLevel[fmt.key];
                  return levelColumns.map((lv) => (
                    <td key={`f-cmd-${fmt.key}-${lv.key}`} className="border border-slate-300 px-1.5 py-2 text-center">
                      {c[lv.key]}
                    </td>
                  ));
                })}
                {levelColumns.map((lv) => (
                  <td key={`f-lvl-cmd-${lv.key}`} className="border border-slate-300 px-1.5 py-2 text-center text-indigo-900">
                    {totals.commandsByLevel[lv.key]}
                  </td>
                ))}
                <td colSpan={3} className="border border-slate-300 px-2 py-2 text-center text-[11px] text-slate-700">
                  Tổng: {totals.grandTotalCommands} lệnh
                </td>
              </tr>

              {/* Tổng số câu theo dạng thức */}
              <tr className="bg-slate-50 font-bold text-slate-800">
                <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                  Tổng số câu theo dạng thức
                </td>
                {activeFormats.map((fmt) => {
                  const label =
                    fmt.key === 'mc'
                      ? `${totals.questionsByFormat.mc} câu`
                      : fmt.key === 'tf'
                      ? `${formatVnNumber(totals.questionsByFormat.tfQuestions)} câu (${totals.questionsByFormat.tfCommands} lệnh)`
                      : fmt.key === 'sa'
                      ? `${totals.questionsByFormat.sa} câu`
                      : `${totals.questionsByFormat.es} câu`;
                  return (
                    <td key={`f-q-${fmt.key}`} colSpan={lvlCnt} className="border border-slate-300 px-2 py-2 text-center">
                      {label}
                    </td>
                  );
                })}
                <td colSpan={lvlCnt} className="border border-slate-300 px-2 py-2 text-center">
                  {formatVnNumber(totals.questionsByFormat.grandTotalQuestions)} câu
                </td>
                <td colSpan={3} className="border border-slate-300 px-2 py-2" />
              </tr>

              {/* Tổng số điểm */}
              <tr className="bg-slate-50 font-bold text-slate-900">
                <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                  Tổng số điểm
                </td>
                {activeFormats.map((fmt) => (
                  <td key={`f-pt-${fmt.key}`} colSpan={lvlCnt} className="border border-slate-300 px-2 py-2 text-center text-indigo-800">
                    {formatVnNumber(totals.pointsByFormat[fmt.key])}
                  </td>
                ))}
                {levelColumns.map((lv) => (
                  <td key={`f-pt-lvl-${lv.key}`} className="border border-slate-300 px-1.5 py-2 text-center text-indigo-900">
                    {formatVnNumber(totals.pointsByLevel[lv.key])}
                  </td>
                ))}
                <td className="border border-slate-300 px-2 py-2 text-center text-emerald-700">
                  {formatVnNumber(totals.grandTotalPoints)}
                </td>
                <td colSpan={2} className="border border-slate-300 px-2 py-2 text-center text-emerald-700">
                  {formatVnNumber(totals.grandTotalPoints)}
                </td>
              </tr>

              {/* Tỉ lệ % */}
              <tr className="bg-indigo-50/80 font-bold text-indigo-950">
                <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                  Tỉ lệ %
                </td>
                {activeFormats.map((fmt) => (
                  <td key={`f-pct-${fmt.key}`} colSpan={lvlCnt} className="border border-slate-300 px-2 py-2 text-center">
                    {formatVnNumber(totals.percentByFormat[fmt.key])}%
                  </td>
                ))}
                {levelColumns.map((lv) => (
                  <td key={`f-pct-lvl-${lv.key}`} className="border border-slate-300 px-1.5 py-2 text-center">
                    {formatVnNumber(totals.percentByLevel[lv.key])}%
                  </td>
                ))}
                <td colSpan={3} className="border border-slate-300 px-2 py-2 text-center">
                  {formatVnNumber(totals.grandTotalPercent)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* BẢNG 2 — BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-emerald-600" />
              <span>Bảng 2 — BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ</span>
            </h2>
            <p className="text-xs text-slate-500">
              Chỉnh sửa trực tiếp Yêu cầu cần đạt (Biết / Hiểu / Vận dụng) và mã năng lực đặc thù môn {matrixDoc.subject}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {competencyLegend.map((c) => (
              <span
                key={c.code}
                title={c.name}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700"
              >
                <strong className="text-indigo-700">{c.code}</strong>: {c.name}
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-300">
          <table className="w-full min-w-[980px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold">
                <th rowSpan={3} className="border border-slate-300 px-2 py-2 w-10 text-center">
                  TT
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2.5 py-2 min-w-[150px] text-left">
                  Chủ đề / Chương
                </th>
                <th rowSpan={3} className="border border-slate-300 px-2.5 py-2 min-w-[165px] text-left">
                  Nội dung / Đơn vị kiến thức
                </th>
                <th rowSpan={3} className="border border-slate-300 px-3 py-2 min-w-[340px] text-left">
                  Yêu cầu cần đạt ({includeVdc ? 'Biết · Hiểu · Vận dụng · Vận dụng cao' : 'Biết · Hiểu · Vận dụng'} &amp; Mã câu)
                </th>
                <th
                  colSpan={activeFormats.length * lvlCnt}
                  className="border border-slate-300 px-2 py-2 text-center bg-emerald-50 text-emerald-950"
                >
                  Số câu hỏi ở các mức độ đánh giá
                </th>
              </tr>
              <tr className="bg-slate-50 text-slate-900 font-bold">
                {activeFormats.map((fmt) => (
                  <th
                    key={`spec-h-${fmt.key}`}
                    colSpan={lvlCnt}
                    className="border border-slate-300 px-2 py-1.5 text-center"
                  >
                    {fmt.label}
                  </th>
                ))}
              </tr>
              <tr className="bg-slate-50 text-slate-700 font-semibold text-[11px]">
                {activeFormats.flatMap((fmt) =>
                  levelColumns.map((lv) => (
                    <th
                      key={`spec-sub-${fmt.key}-${lv.key}`}
                      className={`border border-slate-300 px-1.5 py-1 text-center w-16 ${lv.thClass}`}
                    >
                      {lv.label}
                    </th>
                  ))
                )}
              </tr>
            </thead>

            <tbody>
              {matrixDoc.chapters.map((ch, chIdx) =>
                ch.units.map((u, uIdx) => {
                  const isFirst = uIdx === 0;
                  return (
                    <tr key={`spec-row-${u.id}`} className="hover:bg-slate-50/60">
                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 px-2 py-2 text-center font-bold text-slate-800 align-top bg-slate-50/40"
                        >
                          {ch.orderNumber}
                        </td>
                      )}
                      {isFirst && (
                        <td
                          rowSpan={ch.units.length}
                          className="border border-slate-300 p-2 font-semibold text-slate-900 align-top bg-slate-50/40"
                        >
                          {ch.chapterName}
                        </td>
                      )}
                      <td className="border border-slate-300 p-2 font-medium text-slate-800 align-top">
                        <p>{u.unitName}</p>
                        <div className="mt-2">
                          <label className="block text-[10px] font-bold text-slate-500">
                            Mã năng lực:
                          </label>
                          <input
                            type="text"
                            value={u.spec.competencyCodes}
                            onChange={(e) =>
                              updateUnitField(chIdx, uIdx, (prev) => ({
                                ...prev,
                                spec: { ...prev.spec, competencyCodes: e.target.value },
                              }))
                            }
                            placeholder={competencyLegend.map((c) => c.code).join(', ')}
                            className="mt-0.5 w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700"
                          />
                        </div>
                      </td>

                      <td className="border border-slate-300 p-2.5 align-top space-y-2">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="text-[11px] font-bold text-blue-700">Biết:</span>
                            <input
                              type="text"
                              value={u.spec.bietQuestionCodes}
                              onChange={(e) =>
                                updateUnitField(chIdx, uIdx, (prev) => ({
                                  ...prev,
                                  spec: { ...prev.spec, bietQuestionCodes: e.target.value },
                                }))
                              }
                              placeholder="VD: TN1, TN2 (TD)"
                              className="w-44 rounded border border-blue-200 bg-blue-50/50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 text-right"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={u.spec.bietYccd}
                            onChange={(e) =>
                              updateUnitField(chIdx, uIdx, (prev) => ({
                                ...prev,
                                spec: { ...prev.spec, bietYccd: e.target.value },
                              }))
                            }
                            placeholder="Yêu cầu cần đạt mức Biết..."
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="text-[11px] font-bold text-emerald-700">Hiểu:</span>
                            <input
                              type="text"
                              value={u.spec.hieuQuestionCodes}
                              onChange={(e) =>
                                updateUnitField(chIdx, uIdx, (prev) => ({
                                  ...prev,
                                  spec: { ...prev.spec, hieuQuestionCodes: e.target.value },
                                }))
                              }
                              placeholder="VD: ĐS1a,b (GQ)"
                              className="w-44 rounded border border-emerald-200 bg-emerald-50/50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 text-right"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={u.spec.hieuYccd}
                            onChange={(e) =>
                              updateUnitField(chIdx, uIdx, (prev) => ({
                                ...prev,
                                spec: { ...prev.spec, hieuYccd: e.target.value },
                              }))
                            }
                            placeholder="Yêu cầu cần đạt mức Hiểu..."
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="text-[11px] font-bold text-amber-700">Vận dụng:</span>
                            <input
                              type="text"
                              value={u.spec.vandungQuestionCodes}
                              onChange={(e) =>
                                updateUnitField(chIdx, uIdx, (prev) => ({
                                  ...prev,
                                  spec: { ...prev.spec, vandungQuestionCodes: e.target.value },
                                }))
                              }
                              placeholder="VD: TL1 (MH)"
                              className="w-44 rounded border border-amber-200 bg-amber-50/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 text-right"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={u.spec.vandungYccd}
                            onChange={(e) =>
                              updateUnitField(chIdx, uIdx, (prev) => ({
                                ...prev,
                                spec: { ...prev.spec, vandungYccd: e.target.value },
                              }))
                            }
                            placeholder="Yêu cầu cần đạt mức Vận dụng..."
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        {includeVdc && (
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span className="text-[11px] font-bold text-rose-700">Vận dụng cao:</span>
                              <input
                                type="text"
                                value={u.spec.vandungCaoQuestionCodes}
                                onChange={(e) =>
                                  updateUnitField(chIdx, uIdx, (prev) => ({
                                    ...prev,
                                    spec: { ...prev.spec, vandungCaoQuestionCodes: e.target.value },
                                  }))
                                }
                                placeholder="VD: TLN4, TL3 (MH)"
                                className="w-44 rounded border border-rose-200 bg-rose-50/50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 text-right"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={u.spec.vandungCaoYccd}
                              onChange={(e) =>
                                updateUnitField(chIdx, uIdx, (prev) => ({
                                  ...prev,
                                  spec: { ...prev.spec, vandungCaoYccd: e.target.value },
                                }))
                              }
                              placeholder="Yêu cầu cần đạt mức Vận dụng cao..."
                              className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        )}
                      </td>

                      {activeFormats.flatMap((fmt) =>
                        levelColumns.map((lv) => {
                          const cnt = u[fmt.key][lv.key];
                          return (
                            <td
                              key={`spec-cell-${u.id}-${fmt.key}-${lv.key}`}
                              className="border border-slate-300 px-1.5 py-2 text-center align-middle"
                            >
                              {cnt > 0 ? (
                                <span className="inline-flex flex-col items-center">
                                  <span className="font-bold text-slate-900">
                                    {cnt}
                                    {fmt.key === 'tf' ? ' ý' : ''}
                                  </span>
                                  {u.spec.competencyCodes && (
                                    <span className="text-[10px] font-semibold text-indigo-700">
                                      ({u.spec.competencyCodes.split(',')[0].trim()})
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>

            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td colSpan={4} className="border border-slate-300 px-3 py-2 text-right">
                  Tổng số câu / lệnh hỏi theo mức độ
                </td>
                {activeFormats.flatMap((fmt) => {
                  const c = totals.commandsByFormatAndLevel[fmt.key];
                  return levelColumns.map((lv) => (
                    <td
                      key={`spec-tot-${fmt.key}-${lv.key}`}
                      className="border border-slate-300 px-1.5 py-2 text-center"
                    >
                      {c[lv.key]}
                    </td>
                  ));
                })}
              </tr>
              <tr className="bg-emerald-50/70 font-bold text-emerald-950">
                <td colSpan={4} className="border border-slate-300 px-3 py-2 text-right">
                  Tỉ lệ % chung đạt được: Biết {formatVnNumber(totals.percentByLevel.biet)}% – Hiểu {formatVnNumber(totals.percentByLevel.hieu)}% – Vận dụng {formatVnNumber(totals.percentByLevel.vandung)}%
                  {includeVdc ? ` – Vận dụng cao ${formatVnNumber(totals.percentByLevel.vandungCao)}%` : ''}
                </td>
                {activeFormats.map((fmt) => (
                  <td key={`spec-pct-${fmt.key}`} colSpan={lvlCnt} className="border border-slate-300 px-2 py-2 text-center">
                    {formatVnNumber(totals.pointsByFormat[fmt.key])}đ ({formatVnNumber(totals.percentByFormat[fmt.key])}%)
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
