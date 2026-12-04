'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  Eye,
  FolderOpen,
  Laptop,
  Loader2,
  Plus,
  Rocket,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { useSupabase } from './SupabaseProvider';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  isDailyQuotaExhaustedError,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import {
  DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  LESSON_ACTIVITY_META,
  PREFILLED_LESSON_PLAN_STORAGE_KEY,
  THCS_GRADES,
  THPT_GRADES,
  createStarterLessonPlan5512,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getSubjectDigitalToolProfile,
  getSubjectsForEducationLevel,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  serializeLessonPlanForExamCreation,
  type DigitalIntegrationLevel,
  type EducationLevel,
  type LessonActivityType,
  type LessonPlan5512Document,
} from '@/lib/lessonPlan5512';

const LOCAL_LESSON_PLANS_KEY = 'exam_system_saved_lesson_plans_5512_v1';

const LESSON_SAMPLE_CHIPS = [
  {
    label: 'Toán 12 · 1 tiết (Luyện tập GeoGebra)',
    prompt:
      'Soạn giáo án Toán 12 bài Khảo sát sự biến thiên và vẽ đồ thị hàm số, 1 tiết, lồng ghép nhẹ nhàng GeoGebra ở hoạt động Luyện tập.',
  },
  {
    label: 'KHTN 8 · 1 tiết (Phản ứng hóa học)',
    prompt:
      'Giáo án KHTN 8 bài Phản ứng hóa học và năng lượng của phản ứng, 1 tiết, tích hợp nhẹ nhàng mô phỏng PhET ở Hình thành kiến thức.',
  },
  {
    label: 'Sử & Địa 9 · 1 tiết (Vận dụng bản đồ số)',
    prompt:
      'Kế hoạch bài dạy Lịch sử và Địa lí 9 bài Vùng kinh tế trọng điểm, 1 tiết, lồng ghép bản đồ số Google Earth ở hoạt động Vận dụng.',
  },
  {
    label: 'Ngữ văn 11 · 1 tiết (Nghị luận XH)',
    prompt:
      'Soạn kế hoạch bài dạy Ngữ văn 11 bài Đọc hiểu văn bản nghị luận xã hội, 1 tiết, lồng ghép nhẹ nhàng công cụ số ở hoạt động Khởi động.',
  },
  {
    label: 'Tiếng Anh 10 · 1 tiết (Đọc & Nói)',
    prompt:
      'Soạn giáo án Tiếng Anh 10 Unit Family Life (Reading & Speaking), 1 tiết, tích hợp nhẹ nhàng Quizizz ở hoạt động Luyện tập.',
  },
];

function linesToArray(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function LessonPlanWorkspace() {
  const router = useRouter();
  const { teacherSession, hasEffectiveGeminiKey, openGeminiKeyModal } = useSupabase();

  // Trạng thái bộ lọc & Prompt
  const [promptText, setPromptText] = useState(
    'Soạn giáo án Toán 12 bài Khảo sát sự biến thiên và vẽ đồ thị hàm số, 1 tiết, lồng ghép nhẹ nhàng GeoGebra ở hoạt động Luyện tập.'
  );
  const [autoDetectPrompt, setAutoDetectPrompt] = useState(true);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('THPT');
  const [grade, setGrade] = useState<number>(12);
  const [subject, setSubject] = useState<string>('Toán học');
  const [lessonTitle, setLessonTitle] = useState<string>(
    'Khảo sát sự biến thiên và vẽ đồ thị hàm số'
  );
  const [periods, setPeriods] = useState<number>(1);
  const [digitalLevel, setDigitalLevel] = useState<DigitalIntegrationLevel>('co_ban');
  const [digitalActivities, setDigitalActivities] = useState<LessonActivityType[]>([
    ...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  ]);

  const [schoolName, setSchoolName] = useState('TRƯỜNG THPT ..............................');
  const [departmentName, setDepartmentName] = useState('TỔ CHUYÊN MÔN TOÁN – TIN');
  const [teacherName, setTeacherName] = useState('Giáo viên: ..............................');

  const [lessonPlan, setLessonPlan] = useState<LessonPlan5512Document>(() =>
    createStarterLessonPlan5512({
      educationLevel: 'THPT',
      grade: 12,
      subject: 'Toán học',
      title: 'Khảo sát sự biến thiên và vẽ đồ thị hàm số',
      periods: 1,
      digitalLevel: 'co_ban',
      digitalActivities: DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
    })
  );

  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [savedPlans, setSavedPlans] = useState<LessonPlan5512Document[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (teacherSession?.fullName) {
      setTeacherName(`Giáo viên: ${teacherSession.fullName}`);
      setLessonPlan((prev) =>
        prev.teacherName.includes('...')
          ? { ...prev, teacherName: `Giáo viên: ${teacherSession.fullName}` }
          : prev
      );
    }
  }, [teacherSession?.fullName]);

  const loadLocalPlans = useCallback((): LessonPlan5512Document[] => {
    try {
      const raw = window.localStorage.getItem(LOCAL_LESSON_PLANS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<LessonPlan5512Document>[];
      return Array.isArray(parsed) ? parsed.map((p) => normalizeLessonPlan5512(p)) : [];
    } catch {
      return [];
    }
  }, []);

  const persistLocalPlans = useCallback((list: LessonPlan5512Document[]) => {
    try {
      window.localStorage.setItem(LOCAL_LESSON_PLANS_KEY, JSON.stringify(list.slice(0, 30)));
    } catch {
      // Ignore storage quota error
    }
  }, []);

  const loadSavedPlans = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const res = await fetch('/api/lesson-plans', { cache: 'no-store' });
      const payload = (await res.json().catch(() => ({}))) as {
        lessonPlans?: Partial<LessonPlan5512Document>[];
        storage?: string;
      };
      if (res.ok && payload.storage === 'neon' && Array.isArray(payload.lessonPlans)) {
        setSavedPlans(payload.lessonPlans.map((p) => normalizeLessonPlan5512(p)));
      } else {
        setSavedPlans(loadLocalPlans());
      }
    } catch {
      setSavedPlans(loadLocalPlans());
    } finally {
      setLoadingSaved(false);
    }
  }, [loadLocalPlans]);

  useEffect(() => {
    loadSavedPlans();
  }, [loadSavedPlans]);

  const availableGrades = useMemo(
    () => (educationLevel === 'THCS' ? THCS_GRADES : THPT_GRADES),
    [educationLevel]
  );

  const availableSubjects = useMemo(
    () => getSubjectsForEducationLevel(educationLevel),
    [educationLevel]
  );

  const subjectToolsPreview = useMemo(
    () => getSubjectDigitalToolProfile(subject, grade),
    [subject, grade]
  );

  const handleEducationLevelChange = (nextLevel: EducationLevel) => {
    setEducationLevel(nextLevel);
    const nextGrade = nextLevel === 'THCS' ? (grade <= 9 ? grade : 8) : grade >= 10 ? grade : 12;
    setGrade(nextGrade);
    setSubject((prevSub) => normalizeLessonSubjectForLevel(prevSub, nextLevel));
    setSchoolName(
      nextLevel === 'THCS'
        ? 'TRƯỜNG THCS ..............................'
        : 'TRƯỜNG THPT ..............................'
    );
  };

  const handleToggleDigitalActivity = (actType: LessonActivityType) => {
    setDigitalActivities((prev) =>
      prev.includes(actType) ? prev.filter((a) => a !== actType) : [...prev, actType]
    );
  };

  const handlePromptChange = (val: string) => {
    setPromptText(val);
    if (autoDetectPrompt && val.trim().length > 6) {
      const hints = extractLessonPlanHintsFromPrompt(val, {
        educationLevel,
        grade,
        subject,
        periods,
        digitalLevel,
      });
      setEducationLevel(hints.educationLevel);
      setGrade(hints.grade);
      setSubject(hints.subject);
      setPeriods(hints.periods);
      setDigitalLevel(hints.digitalLevel);
      if (hints.digitalActivities && hints.digitalActivities.length > 0) {
        setDigitalActivities(hints.digitalActivities);
      }
      if (hints.lessonTitle) {
        setLessonTitle(hints.lessonTitle);
      }
    }
  };

  const handleApplyStarterSample = () => {
    const starter = createStarterLessonPlan5512({
      educationLevel,
      grade,
      subject,
      title: lessonTitle,
      periods,
      digitalLevel,
      digitalActivities,
      promptText,
    });
    starter.schoolName = schoolName;
    starter.departmentName = departmentName;
    starter.teacherName = teacherName;
    setLessonPlan(starter);
    setNotice({
      type: 'success',
      text: `Đã nạp khung giáo án mẫu CV 5512 cho ${subject} lớp ${grade} (${periods} tiết · ${
        digitalActivities.length > 0
          ? `lồng ghép NLS tại ${digitalActivities.length} hoạt động`
          : 'thuần dạy học trực tiếp'
      }).`,
    });
  };

  const handleGenerateLessonPlan = async () => {
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !savedKey) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (miễn phí) trước khi để AI soạn Giáo án 5512.'
      );
      return;
    }

    if (!promptText.trim() && !lessonTitle.trim()) {
      setNotice({
        type: 'error',
        text: 'Vui lòng nhập tên bài dạy hoặc mô tả yêu cầu soạn giáo án.',
      });
      return;
    }

    setGenerating(true);
    setNotice(null);
    try {
      const res = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          action: 'generate',
          promptText,
          educationLevel,
          grade,
          subject,
          lessonTitle,
          periods,
          digitalLevel,
          digitalActivities,
          schoolName,
          departmentName,
          teacherName,
          geminiApiKey: savedKey || undefined,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        lessonPlan?: Partial<LessonPlan5512Document>;
        modelUsed?: string;
        code?: string;
        error?: string;
      };

      if (!res.ok || !payload.lessonPlan) {
        if (payload.code === 'MISSING_TEACHER_GEMINI_KEY') {
          openGeminiKeyModal(payload.error);
        }
        throw new Error(
          payload.error ||
            'Không thể tạo giáo án từ Gemini AI. Vui lòng thử lại sau ít giây.'
        );
      }

      const normalized = normalizeLessonPlan5512(payload.lessonPlan);
      setLessonPlan(normalized);
      setLessonTitle(normalized.title);
      setNotice({
        type: 'success',
        text: `Đã soạn xong Giáo án 5512 tích hợp Năng lực số (${normalized.subject} · Lớp ${normalized.grade}, model ${payload.modelUsed || 'Gemini'}). Bạn có thể xem trước, sửa trực tiếp và tải Word (.docx).`,
      });
    } catch (err) {
      const friendly = sanitizeFriendlyErrorMessage(
        err,
        'Không thể soạn giáo án bằng Gemini AI.'
      );
      setNotice({
        type: 'error',
        text: isDailyQuotaExhaustedError(err)
          ? `${friendly} (Bạn vẫn có thể nhấn "Nạp mẫu chuẩn 5512" để tự biên soạn và xuất file Word).`
          : friendly,
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveLessonPlan = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const normalized = normalizeLessonPlan5512(lessonPlan);
      const res = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          lessonPlan: normalized,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        lessonPlan?: Partial<LessonPlan5512Document>;
        storage?: string;
        error?: string;
      };
      if (!res.ok || !payload.lessonPlan) {
        throw new Error(payload.error || 'Không thể lưu giáo án.');
      }

      const saved = normalizeLessonPlan5512(payload.lessonPlan);
      setLessonPlan(saved);

      const currentLocal = loadLocalPlans().filter((m) => m.id !== saved.id);
      const nextLocal = [saved, ...currentLocal];
      persistLocalPlans(nextLocal);
      setSavedPlans((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);

      setNotice({
        type: 'success',
        text:
          payload.storage === 'neon'
            ? `Đã lưu giáo án "${saved.title}" lên hệ thống (Neon Postgres).`
            : `Đã lưu giáo án "${saved.title}" vào bộ nhớ trình duyệt.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi lưu giáo án.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedPlan = async (id: string) => {
    try {
      await fetch(`/api/lesson-plans?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const nextLocal = loadLocalPlans().filter((p) => p.id !== id);
      persistLocalPlans(nextLocal);
      setSavedPlans((prev) => prev.filter((p) => p.id !== id));
    } catch {
      // Ignore
    }
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    setNotice(null);
    try {
      const normalized = normalizeLessonPlan5512(lessonPlan);
      const res = await fetch('/api/lesson-plans/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonPlan: normalized }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Không thể xuất file Word (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const fnMatch = cd.match(/filename="([^"]+)"/i);
      const filename = fnMatch ? fnMatch[1] : `giao-an-5512-${normalized.grade}.docx`;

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
        text: err instanceof Error ? err.message : 'Lỗi xuất file Word Giáo án.',
      });
    } finally {
      setExportingDocx(false);
    }
  };

  const handleGenerateQuizFromLesson = () => {
    const normalized = normalizeLessonPlan5512(lessonPlan);
    const bridgePayload = serializeLessonPlanForExamCreation(normalized);
    try {
      window.sessionStorage.setItem(
        PREFILLED_LESSON_PLAN_STORAGE_KEY,
        JSON.stringify(bridgePayload)
      );
    } catch {
      // Ignore storage error
    }
    const qs = new URLSearchParams({
      mode: 'matrix',
      fromLessonPlan: '1',
    });
    if (normalized.id) qs.set('lessonPlanId', normalized.id);
    router.push(`/admin/exams/create?${qs.toString()}`);
  };

  const levelSuffix = getDigitalLevelSuffixForGrade(lessonPlan.grade);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-white px-3 py-1 text-xs font-bold text-emerald-800 shadow-sm">
              <Cpu className="h-3.5 w-3.5 text-emerald-600" />
              <span>Công văn 5512/BGDĐT-GDTrH &amp; Thông tư 02/2025/TT-BGDĐT (Năng lực số)</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Soạn Giáo án (Kế hoạch bài dạy) tích hợp Năng lực số
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Hỗ trợ đầy đủ <strong>THCS (Lớp 6–9)</strong> gồm KHTN, Lịch sử &amp; Địa lí, GDCD… và{' '}
              <strong>THPT (Lớp 10–12)</strong> theo Chương trình GDPT 2018 (SGK thống nhất 2026). Xuất
              Word <code>.docx</code> chuẩn A4 dọc hành chính &amp; sinh bài tập củng cố 1 chạm.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowSavedDrawer((v) => !v);
              if (!showSavedDrawer) loadSavedPlans();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <FolderOpen className="h-4 w-4 text-emerald-600" />
            <span>Giáo án đã lưu ({savedPlans.length})</span>
          </button>
        </div>
      </div>

      {/* Ngăn kéo Giáo án đã lưu */}
      {showSavedDrawer && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-emerald-600" />
              <span>Thư viện Giáo án CV 5512 đã lưu</span>
            </h2>
            {loadingSaved && <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />}
          </div>
          {savedPlans.length === 0 ? (
            <p className="text-xs text-slate-500">
              Chưa có giáo án nào được lưu. Bấm &quot;Lưu Giáo án&quot; sau khi soạn xong.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {savedPlans.map((item) => (
                <div
                  key={item.id || item.title}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-2">{item.title}</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      {item.educationLevel} · {item.subject} Lớp {item.grade} · {item.periods} tiết ·{' '}
                      {item.digitalLevel === 'chuyen_sau' ? 'NLS Chuyên sâu' : 'NLS Cơ bản'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        const opened = normalizeLessonPlan5512(item);
                        setLessonPlan(opened);
                        setEducationLevel(opened.educationLevel);
                        setGrade(opened.grade);
                        setSubject(opened.subject);
                        setLessonTitle(opened.title);
                        setPeriods(opened.periods);
                        setDigitalLevel(opened.digitalLevel);
                        setDigitalActivities(opened.digitalActivities || []);
                        setShowSavedDrawer(false);
                        setNotice({ type: 'success', text: `Đã nạp giáo án "${opened.title}".` });
                      }}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      Mở giáo án
                    </button>
                    {item.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedPlan(item.id!)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bảng điều khiển Prompt-to-LessonPlan */}
      <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            <span>Mô tả yêu cầu &amp; Thông số Kế hoạch bài dạy (CV 5512)</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDetectPrompt}
              onChange={(e) => setAutoDetectPrompt(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Tự nhận diện Cấp học / Lớp / Môn từ mô tả</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {LESSON_SAMPLE_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => handlePromptChange(chip.prompt)}
              className="rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
            >
              {chip.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={promptText}
          onChange={(e) => handlePromptChange(e.target.value)}
          placeholder='VD: "Soạn giáo án Toán 12 bài Khảo sát sự biến thiên và vẽ đồ thị hàm số, 2 tiết, tích hợp GeoGebra"...'
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
        />

        {/* Bộ chọn Cấp học - Khối lớp - Môn học - Số tiết - Mức độ NLS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Cấp học</label>
            <div className="grid grid-cols-2 rounded-xl border border-slate-300 bg-slate-50 p-0.5">
              {(['THCS', 'THPT'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => handleEducationLevelChange(lvl)}
                  className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    educationLevel === lvl
                      ? 'bg-white text-emerald-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl === 'THCS' ? 'THCS (6–9)' : 'THPT (10–12)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Khối lớp</label>
            <select
              value={grade}
              onChange={(e) => {
                const g = Number(e.target.value);
                setGrade(g);
                setEducationLevel(inferEducationLevelFromGrade(g));
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {availableGrades.map((g) => (
                <option key={g} value={g}>
                  Lớp {g} ({educationLevel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Môn học / Hoạt động GD
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Thời lượng (Số tiết)</label>
            <select
              value={periods}
              onChange={(e) => setPeriods(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {[1, 2, 3, 4].map((p) => (
                <option key={p} value={p}>
                  {p} tiết ({p * 45} phút)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mức độ Năng lực số
            </label>
            <select
              value={digitalLevel}
              onChange={(e) => setDigitalLevel(e.target.value as DigitalIntegrationLevel)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="co_ban">Nhẹ nhàng (1–2 điểm chạm thiết thực)</option>
              <option value="chuyen_sau">Rõ nét (+ Rubric sản phẩm số)</option>
            </select>
          </div>
        </div>

        {/* Tùy chọn hoạt động lồng ghép Năng lực số linh hoạt */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
              <Cpu className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>Chọn hoạt động lồng ghép Năng lực số (để trống những hoạt động dạy trực tiếp bình thường):</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Chỉ Khởi động', acts: ['khoi_dong'] as LessonActivityType[] },
                { label: 'Chỉ Luyện tập', acts: ['luyen_tap'] as LessonActivityType[] },
                { label: 'Chỉ Vận dụng', acts: ['van_dung'] as LessonActivityType[] },
                {
                  label: 'Hình thành KT + Vận dụng',
                  acts: ['hinh_thanh_kien_thuc', 'van_dung'] as LessonActivityType[],
                },
                { label: 'Thuần trực tiếp (0 NLS)', acts: [] as LessonActivityType[] },
              ].map((preset) => {
                const isSelectedPreset =
                  preset.acts.length === digitalActivities.length &&
                  preset.acts.every((a) => digitalActivities.includes(a));
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDigitalActivities([...preset.acts])}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      isSelectedPreset
                        ? 'border-indigo-400 bg-indigo-600 text-white'
                        : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {LESSON_ACTIVITY_META.map((meta) => {
              const checked = digitalActivities.includes(meta.type);
              return (
                <label
                  key={meta.type}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    checked
                      ? 'border-indigo-400 bg-white text-indigo-900 shadow-2xs ring-1 ring-indigo-300'
                      : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleDigitalActivity(meta.type)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{meta.shortLabel}</span>
                </label>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-600">
            Tiết học vẫn đầy đủ cả 4 hoạt động chuẩn CV 5512 với kiến thức môn học là trung tâm. Chỉ các hoạt động được tick chọn mới lồng ghép công cụ số &amp; mã chỉ báo Thông tư 02/2025; các hoạt động còn lại tổ chức dạy học trực tiếp tự nhiên.
          </p>
        </div>

        {/* Tên bài dạy + Thông tin hành chính */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="md:col-span-2 lg:col-span-1">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tên bài dạy / Chủ đề
            </label>
            <input
              type="text"
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="Nhập tên bài dạy..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Trường</label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => {
                setSchoolName(e.target.value);
                setLessonPlan((p) => ({ ...p, schoolName: e.target.value }));
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Tổ chuyên môn</label>
            <input
              type="text"
              value={departmentName}
              onChange={(e) => {
                setDepartmentName(e.target.value);
                setLessonPlan((p) => ({ ...p, departmentName: e.target.value }));
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Giáo viên thực hiện</label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => {
                setTeacherName(e.target.value);
                setLessonPlan((p) => ({ ...p, teacherName: e.target.value }));
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Gợi ý học liệu số đặc thù môn */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs text-sky-950">
            <div className="font-bold flex items-center gap-1.5">
              <Laptop className="h-3.5 w-3.5 text-sky-700" />
              <span>Học liệu &amp; Công cụ số gợi ý cho {subject} ({educationLevel}):</span>
            </div>
            <p className="text-[11px] text-sky-900">
              {subjectToolsPreview.digitalTools.join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyStarterSample}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              <span>Nạp mẫu 5512 nhanh</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateLessonPlan}
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{generating ? 'AI đang soạn Giáo án 5512...' : '✨ Soạn Giáo án ngay'}</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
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

      {/* Thanh hành động cho Giáo án */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              viewMode === 'preview'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="h-3.5 w-3.5 text-emerald-600" />
            <span>Xem trước chuẩn (LaTeX)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('edit')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              viewMode === 'edit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Edit3 className="h-3.5 w-3.5 text-blue-600" />
            <span>Chỉnh sửa trực tiếp</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveLessonPlan}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>Lưu Giáo án</span>
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            disabled={exportingDocx}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {exportingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>📥 Tải Giáo án Word (.docx)</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateQuizFromLesson}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>🚀 Sinh câu hỏi luyện tập từ bài dạy này</span>
          </button>
        </div>
      </section>

      {/* Nội dung Giáo án: Chế độ Xem trước hoặc Chỉnh sửa */}
      {viewMode === 'preview' ? (
        <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 text-slate-900">
          {/* Header hành chính */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center border-b border-slate-200 pb-4 text-xs sm:text-sm">
            <div>
              <p className="font-bold uppercase">{lessonPlan.schoolName}</p>
              <p className="font-bold uppercase text-slate-700">{lessonPlan.departmentName}</p>
            </div>
            <div>
              <p className="font-bold uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
              <p className="font-bold">Độc lập - Tự do - Hạnh phúc</p>
              <p className="italic text-slate-600 mt-1">{lessonPlan.teacherName}</p>
            </div>
          </div>

          <div className="text-center space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold uppercase">KẾ HOẠCH BÀI DẠY</h2>
            <p className="text-base font-bold text-emerald-900">
              TÊN BÀI DẠY: {lessonPlan.title.toUpperCase()}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 italic">
              Môn học/Hoạt động giáo dục: <strong>{lessonPlan.subject}</strong> · Lớp{' '}
              <strong>{lessonPlan.grade}</strong> ({lessonPlan.educationLevel}) · Thời lượng:{' '}
              <strong>{lessonPlan.durationText}</strong> ·{' '}
              {lessonPlan.objectives.digitalCompetencies.length > 0 ? (
                <>
                  Năng lực số chọn lọc:{' '}
                  <strong>
                    {lessonPlan.digitalLevel === 'chuyen_sau'
                      ? 'Chuyên sâu'
                      : 'Nhẹ nhàng, tự nhiên'}
                  </strong>{' '}
                  (Thông tư 02/2025/TT-BGDĐT)
                </>
              ) : (
                <strong>Giáo án dạy học trực tiếp chuẩn Công văn 5512</strong>
              )}
            </p>
          </div>

          {/* I. MỤC TIÊU */}
          <section className="space-y-4">
            <h3 className="text-base font-extrabold uppercase text-slate-900 border-b border-slate-200 pb-1">
              I. Mục tiêu
            </h3>

            <div className="space-y-1.5 text-sm">
              <p className="font-bold italic text-slate-800">1. Về kiến thức:</p>
              {lessonPlan.curriculumBranch && (
                <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 inline-block px-2.5 py-0.5 rounded-lg">
                  Mạch kiến thức / Phân môn: {lessonPlan.curriculumBranch}
                </p>
              )}
              <ul className="list-disc pl-6 space-y-1">
                {lessonPlan.objectives.knowledge.map((k, i) => (
                  <li key={i}>
                    <MathRenderer content={k} />
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3 text-sm">
              <p className="font-bold italic text-slate-800">2. Về năng lực:</p>
              <div className="pl-3 space-y-2">
                <div>
                  <p className="font-semibold text-slate-800">a) Năng lực chung:</p>
                  <ul className="list-disc pl-6 space-y-1">
                    {lessonPlan.objectives.generalCompetencies.map((g, i) => (
                      <li key={i}>
                        <MathRenderer content={g} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">
                    b) Năng lực đặc thù môn {lessonPlan.subject}:
                  </p>
                  <ul className="list-disc pl-6 space-y-1">
                    {lessonPlan.objectives.subjectCompetencies.map((s, i) => (
                      <li key={i}>
                        <MathRenderer content={s} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-blue-900 mb-2">
                    c) Năng lực số{lessonPlan.objectives.digitalCompetencies.length > 0 ? ` chọn lọc (Thông tư 02/2025/TT-BGDĐT – Mã cấp độ ${levelSuffix})` : ''}:
                  </p>
                  {lessonPlan.objectives.digitalCompetencies.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-slate-300">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-900 font-bold">
                            <th className="border border-slate-300 px-3 py-2 text-center w-28">
                              Mã chỉ báo
                            </th>
                            <th className="border border-slate-300 px-3 py-2 text-left w-48">
                              Miền năng lực số
                            </th>
                            <th className="border border-slate-300 px-3 py-2 text-left">
                              Biểu hiện cụ thể của học sinh trong bài
                            </th>
                            <th className="border border-slate-300 px-3 py-2 text-center w-28">
                              Hoạt động
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {lessonPlan.objectives.digitalCompetencies.map((ind, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="border border-slate-300 px-3 py-2 text-center font-bold text-blue-700">
                                {ind.code}
                              </td>
                              <td className="border border-slate-300 px-3 py-2 font-semibold">
                                {ind.domainName}
                              </td>
                              <td className="border border-slate-300 px-3 py-2">
                                <MathRenderer content={ind.manifestation} />
                              </td>
                              <td className="border border-slate-300 px-3 py-2 text-center text-slate-700">
                                {ind.activityRef}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs italic text-slate-600 pl-3">
                      Tiết dạy thực hiện trực tiếp trên lớp, tập trung vào kiến thức và năng lực đặc thù môn học (không yêu cầu tích hợp chỉ báo số).
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 text-sm">
              <p className="font-bold italic text-slate-800">3. Về phẩm chất:</p>
              <ul className="list-disc pl-6 space-y-1">
                {lessonPlan.objectives.qualities.map((q, i) => (
                  <li key={i}>
                    <MathRenderer content={q} />
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* II. THIẾT BỊ DẠY HỌC VÀ HỌC LIỆU */}
          <section className="space-y-3">
            <h3 className="text-base font-extrabold uppercase text-slate-900 border-b border-slate-200 pb-1">
              II. Thiết bị dạy học và học liệu
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="w-full border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold">
                    <th className="border border-slate-300 px-3 py-2 w-28 text-center">Đối tượng</th>
                    <th className="border border-slate-300 px-3 py-2 text-left">
                      Thiết bị, học liệu truyền thống
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-left bg-blue-50/60">
                      Học liệu số / Phần mềm / Nền tảng số
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2 font-bold text-center">
                      Giáo viên
                    </td>
                    <td className="border border-slate-300 px-3 py-2">
                      <ul className="list-disc pl-5 space-y-1">
                        {lessonPlan.equipmentAndMaterials.teacherTraditional.map((t, i) => (
                          <li key={i}>
                            <MathRenderer content={t} />
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="border border-slate-300 px-3 py-2 bg-blue-50/20">
                      <ul className="list-disc pl-5 space-y-1">
                        {lessonPlan.equipmentAndMaterials.teacherDigital.map((t, i) => (
                          <li key={i}>
                            <MathRenderer content={t} />
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2 font-bold text-center">
                      Học sinh
                    </td>
                    <td className="border border-slate-300 px-3 py-2">
                      <ul className="list-disc pl-5 space-y-1">
                        {lessonPlan.equipmentAndMaterials.studentTraditional.map((t, i) => (
                          <li key={i}>
                            <MathRenderer content={t} />
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="border border-slate-300 px-3 py-2 bg-blue-50/20">
                      <ul className="list-disc pl-5 space-y-1">
                        {lessonPlan.equipmentAndMaterials.studentDigital.map((t, i) => (
                          <li key={i}>
                            <MathRenderer content={t} />
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* III. TIẾN TRÌNH DẠY HỌC (4 HOẠT ĐỘNG 5512) */}
          <section className="space-y-5">
            <h3 className="text-base font-extrabold uppercase text-slate-900 border-b border-slate-200 pb-1">
              III. Tiến trình dạy học
            </h3>

            {lessonPlan.activities.map((act) => (
              <div
                key={act.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm sm:text-base font-bold text-slate-900">
                    {act.title}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      ({act.durationMinutes} phút)
                    </span>
                  </h4>
                  {act.hasDigitalIntegration && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                      <Cpu className="h-3 w-3" />
                      <span>
                        Rèn Năng lực số{act.digitalCompetencyTag ? `: ${act.digitalCompetencyTag}` : ''}
                      </span>
                    </span>
                  )}
                </div>

                <div className="space-y-2 text-sm">
                  <div>
                    <span className="font-bold">a) Mục tiêu: </span>
                    <MathRenderer content={act.objectives} inline />
                  </div>
                  <div>
                    <span className="font-bold">b) Nội dung: </span>
                    <MathRenderer content={act.content} inline />
                  </div>
                  <div>
                    <span className="font-bold">c) Sản phẩm: </span>
                    <MathRenderer content={act.products} inline />
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <p className="font-bold">d) Tổ chức thực hiện:</p>
                    <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
                      <table className="w-full border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-slate-100 font-bold">
                            <th className="border border-slate-300 px-3 py-1.5 w-48 text-left">
                              Các bước
                            </th>
                            <th className="border border-slate-300 px-3 py-1.5 text-left">
                              Hoạt động của Giáo viên và Học sinh
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            { label: 'Bước 1: Chuyển giao nhiệm vụ', val: act.organization.transfer },
                            { label: 'Bước 2: Thực hiện nhiệm vụ', val: act.organization.execution },
                            { label: 'Bước 3: Báo cáo, thảo luận', val: act.organization.reporting },
                            { label: 'Bước 4: Kết luận, nhận định', val: act.organization.conclusion },
                          ].map((s) => (
                            <tr key={s.label}>
                              <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50 align-top">
                                {s.label}
                              </td>
                              <td className="border border-slate-300 px-3 py-2 align-top">
                                <MathRenderer content={s.val} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* IV. PHỤ LỤC */}
          {lessonPlan.appendices.length > 0 && (
            <section className="space-y-4">
              <h3 className="text-base font-extrabold uppercase text-slate-900 border-b border-slate-200 pb-1">
                IV. Phụ lục (Phiếu học tập &amp; Rubric đánh giá sản phẩm số)
              </h3>

              {lessonPlan.appendices.map((ap) => (
                <div key={ap.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <h4 className="text-sm font-bold text-slate-900">{ap.title}</h4>
                  {ap.purpose && (
                    <p className="text-xs italic text-slate-600">Mục đích: {ap.purpose}</p>
                  )}
                  {ap.bodyText && (
                    <div className="text-sm">
                      <MathRenderer content={ap.bodyText} />
                    </div>
                  )}
                  {(ap.columns.length > 0 || ap.rows.length > 0) && (
                    <div className="overflow-x-auto rounded-lg border border-slate-300">
                      <table className="w-full border-collapse text-xs">
                        {ap.columns.length > 0 && (
                          <thead>
                            <tr className="bg-slate-100 font-bold">
                              {ap.columns.map((c, cIdx) => (
                                <th key={cIdx} className="border border-slate-300 px-3 py-2 text-left">
                                  <MathRenderer content={c} inline />
                                </th>
                              ))}
                            </tr>
                          </thead>
                        )}
                        <tbody>
                          {ap.rows.map((r, rIdx) => (
                            <tr key={rIdx}>
                              {r.map((cell, cIdx) => (
                                <td key={cIdx} className="border border-slate-300 px-3 py-2 align-top">
                                  <MathRenderer content={cell} />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {/* DẶN DÒ */}
          {lessonPlan.homework && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <span className="font-bold">Hướng dẫn tự học &amp; dặn dò về nhà: </span>
              <MathRenderer content={lessonPlan.homework} inline />
            </section>
          )}
        </article>
      ) : (
        /* CHẾ ĐỘ CHỈNH SỬA TRỰC TIẾP */
        <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm space-y-6">
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
            <strong>Chế độ chỉnh sửa trực tiếp:</strong> Chỉnh sửa mọi đề mục bên dưới (hỗ trợ cú
            pháp LaTeX <code>$...$</code>). Nhấn <strong>&quot;Xem trước chuẩn (LaTeX)&quot;</strong>{' '}
            hoặc tải thẳng <strong>Word (.docx)</strong> bất cứ lúc nào.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên bài dạy</label>
              <input
                type="text"
                value={lessonPlan.title}
                onChange={(e) => setLessonPlan((p) => ({ ...p, title: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mạch kiến thức / Phân môn (nếu có)
              </label>
              <input
                type="text"
                value={lessonPlan.curriculumBranch || ''}
                onChange={(e) =>
                  setLessonPlan((p) => ({ ...p, curriculumBranch: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* I. Mục tiêu */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">I. Mục tiêu bài dạy</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Về kiến thức (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={4}
                  value={lessonPlan.objectives.knowledge.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: { ...p.objectives, knowledge: linesToArray(e.target.value) },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2a. Năng lực chung (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={4}
                  value={lessonPlan.objectives.generalCompetencies.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: {
                        ...p.objectives,
                        generalCompetencies: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2b. Năng lực đặc thù môn học (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={3}
                  value={lessonPlan.objectives.subjectCompetencies.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: {
                        ...p.objectives,
                        subjectCompetencies: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  3. Về phẩm chất (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={3}
                  value={lessonPlan.objectives.qualities.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: { ...p.objectives, qualities: linesToArray(e.target.value) },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
            </div>

            {/* Chỉ báo Năng lực số */}
            <div className="space-y-2 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-blue-900">
                  2c. Chỉ báo Năng lực số (Thông tư 02/2025/TT-BGDĐT)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: {
                        ...p.objectives,
                        digitalCompetencies: [
                          ...p.objectives.digitalCompetencies,
                          {
                            code: `1.1.${levelSuffix}a`,
                            domainName: DIGITAL_COMPETENCY_DOMAINS_TT02_2025[0].domainName,
                            manifestation: 'Biểu hiện mới...',
                            activityRef: 'Hoạt động 2',
                          },
                        ],
                      },
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-3 w-3" />
                  <span>Thêm chỉ báo</span>
                </button>
              </div>
              {lessonPlan.objectives.digitalCompetencies.map((ind, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg border border-slate-200 p-2 bg-slate-50"
                >
                  <input
                    type="text"
                    value={ind.code}
                    placeholder="Mã (VD: 1.1.TC1a)"
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        objectives: {
                          ...p.objectives,
                          digitalCompetencies: p.objectives.digitalCompetencies.map((d, di) =>
                            di === idx ? { ...d, code: e.target.value } : d
                          ),
                        },
                      }))
                    }
                    className="md:col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-blue-700"
                  />
                  <input
                    type="text"
                    value={ind.domainName}
                    placeholder="Miền năng lực"
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        objectives: {
                          ...p.objectives,
                          digitalCompetencies: p.objectives.digitalCompetencies.map((d, di) =>
                            di === idx ? { ...d, domainName: e.target.value } : d
                          ),
                        },
                      }))
                    }
                    className="md:col-span-3 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={ind.manifestation}
                    placeholder="Biểu hiện cụ thể"
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        objectives: {
                          ...p.objectives,
                          digitalCompetencies: p.objectives.digitalCompetencies.map((d, di) =>
                            di === idx ? { ...d, manifestation: e.target.value } : d
                          ),
                        },
                      }))
                    }
                    className="md:col-span-5 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <div className="md:col-span-2 flex items-center gap-1">
                    <input
                      type="text"
                      value={ind.activityRef}
                      placeholder="Hoạt động"
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          objectives: {
                            ...p.objectives,
                            digitalCompetencies: p.objectives.digitalCompetencies.map((d, di) =>
                              di === idx ? { ...d, activityRef: e.target.value } : d
                            ),
                          },
                        }))
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setLessonPlan((p) => ({
                          ...p,
                          objectives: {
                            ...p.objectives,
                            digitalCompetencies: p.objectives.digitalCompetencies.filter(
                              (_, di) => di !== idx
                            ),
                          },
                        }))
                      }
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                      title="Xóa chỉ báo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* II. Thiết bị dạy học */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">
              II. Thiết bị dạy học và học liệu (mỗi dòng 1 ý)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giáo viên — Thiết bị truyền thống
                </label>
                <textarea
                  rows={3}
                  value={lessonPlan.equipmentAndMaterials.teacherTraditional.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      equipmentAndMaterials: {
                        ...p.equipmentAndMaterials,
                        teacherTraditional: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-blue-800 mb-1">
                  Giáo viên — Học liệu số / Phần mềm
                </label>
                <textarea
                  rows={3}
                  value={lessonPlan.equipmentAndMaterials.teacherDigital.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      equipmentAndMaterials: {
                        ...p.equipmentAndMaterials,
                        teacherDigital: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-blue-200 bg-blue-50/30 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Học sinh — Thiết bị truyền thống
                </label>
                <textarea
                  rows={2}
                  value={lessonPlan.equipmentAndMaterials.studentTraditional.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      equipmentAndMaterials: {
                        ...p.equipmentAndMaterials,
                        studentTraditional: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-blue-800 mb-1">
                  Học sinh — Học liệu số / Công cụ số
                </label>
                <textarea
                  rows={2}
                  value={lessonPlan.equipmentAndMaterials.studentDigital.join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      equipmentAndMaterials: {
                        ...p.equipmentAndMaterials,
                        studentDigital: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-blue-200 bg-blue-50/30 p-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* III. 4 Hoạt động */}
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">
              III. Tiến trình dạy học (4 hoạt động CV 5512)
            </h3>
            {lessonPlan.activities.map((act, aIdx) => (
              <div key={act.id} className="rounded-xl border border-slate-300 p-3.5 space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={act.title}
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        activities: p.activities.map((a, i) =>
                          i === aIdx ? { ...a, title: e.target.value } : a
                        ),
                      }))
                    }
                    className="md:col-span-6 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                  />
                  <div className="md:col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      value={act.durationMinutes}
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          activities: p.activities.map((a, i) =>
                            i === aIdx ? { ...a, durationMinutes: Number(e.target.value) || 5 } : a
                          ),
                        }))
                      }
                      className="w-16 rounded border border-slate-300 px-2 py-1.5 text-xs text-center"
                    />
                    <span className="text-xs text-slate-600">phút</span>
                  </div>
                  <label className="md:col-span-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                    <input
                      type="checkbox"
                      checked={act.hasDigitalIntegration}
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          activities: p.activities.map((a, i) =>
                            i === aIdx ? { ...a, hasDigitalIntegration: e.target.checked } : a
                          ),
                        }))
                      }
                    />
                    <span>Tích hợp NLS</span>
                  </label>
                  <input
                    type="text"
                    value={act.digitalCompetencyTag}
                    placeholder="Mã NLS (VD: 1.1.TC1a)"
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        activities: p.activities.map((a, i) =>
                          i === aIdx ? { ...a, digitalCompetencyTag: e.target.value } : a
                        ),
                      }))
                    }
                    className="md:col-span-2 rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700">a) Mục tiêu</label>
                    <textarea
                      rows={2}
                      value={act.objectives}
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          activities: p.activities.map((a, i) =>
                            i === aIdx ? { ...a, objectives: e.target.value } : a
                          ),
                        }))
                      }
                      className="w-full rounded border border-slate-300 p-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700">b) Nội dung</label>
                    <textarea
                      rows={2}
                      value={act.content}
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          activities: p.activities.map((a, i) =>
                            i === aIdx ? { ...a, content: e.target.value } : a
                          ),
                        }))
                      }
                      className="w-full rounded border border-slate-300 p-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700">c) Sản phẩm</label>
                    <textarea
                      rows={2}
                      value={act.products}
                      onChange={(e) =>
                        setLessonPlan((p) => ({
                          ...p,
                          activities: p.activities.map((a, i) =>
                            i === aIdx ? { ...a, products: e.target.value } : a
                          ),
                        }))
                      }
                      className="w-full rounded border border-slate-300 p-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {(
                    [
                      ['transfer', 'Bước 1: Chuyển giao nhiệm vụ'],
                      ['execution', 'Bước 2: Thực hiện nhiệm vụ'],
                      ['reporting', 'Bước 3: Báo cáo, thảo luận'],
                      ['conclusion', 'Bước 4: Kết luận, nhận định'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] font-semibold text-slate-600">{label}</label>
                      <textarea
                        rows={2}
                        value={act.organization[key]}
                        onChange={(e) =>
                          setLessonPlan((p) => ({
                            ...p,
                            activities: p.activities.map((a, i) =>
                              i === aIdx
                                ? { ...a, organization: { ...a.organization, [key]: e.target.value } }
                                : a
                            ),
                          }))
                        }
                        className="w-full rounded border border-slate-300 p-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* IV. Phụ lục & Dặn dò */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">
              IV. Phụ lục &amp; Hướng dẫn về nhà
            </h3>
            {lessonPlan.appendices.map((ap, apIdx) => (
              <div key={ap.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={ap.title}
                    onChange={(e) =>
                      setLessonPlan((p) => ({
                        ...p,
                        appendices: p.appendices.map((item, i) =>
                          i === apIdx ? { ...item, title: e.target.value } : item
                        ),
                      }))
                    }
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setLessonPlan((p) => ({
                        ...p,
                        appendices: p.appendices.filter((_, i) => i !== apIdx),
                      }))
                    }
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={ap.bodyText}
                  placeholder="Nội dung câu hỏi / hướng dẫn thêm cho phiếu học tập..."
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      appendices: p.appendices.map((item, i) =>
                        i === apIdx ? { ...item, bodyText: e.target.value } : item
                      ),
                    }))
                  }
                  className="w-full rounded border border-slate-300 p-1.5 text-xs"
                />
              </div>
            ))}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Hướng dẫn tự học &amp; dặn dò
              </label>
              <textarea
                rows={2}
                value={lessonPlan.homework}
                onChange={(e) => setLessonPlan((p) => ({ ...p, homework: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
