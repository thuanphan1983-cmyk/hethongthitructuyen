'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  Laptop,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Rocket,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { useSupabase } from './SupabaseProvider';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import {
  isDailyQuotaExhaustedError,
  sanitizeFriendlyErrorMessage,
} from '@/lib/geminiError';
import {
  DEFAULT_BOOK_SERIES_KNTT,
  DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  DEFAULT_TUTORING_MINUTES_PER_SESSION,
  DEFAULT_TUTORING_PERIODS_PER_SESSION,
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  INCLUSIVE_DISABILITY_META,
  LESSON_ACTIVITY_META,
  LESSON_PLAN_TYPE_META,
  MAX_LESSON_PERIODS,
  MAX_TUTORING_SESSIONS,
  PREFILLED_LESSON_PLAN_STORAGE_KEY,
  THCS_GRADES,
  THPT_GRADES,
  createStarterLessonPlan5512,
  createStarterTutoringCollection,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getSubjectDigitalToolProfile,
  getSubjectsForEducationLevel,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  normalizeTutoringCollection,
  parsePpctItemsFromText,
  serializeLessonPlanForExamCreation,
  type DigitalIntegrationLevel,
  type DigitalScopeMode,
  type EducationLevel,
  type InclusiveDisabilityType,
  type LessonActivity5512,
  type LessonActivityType,
  type LessonPeriodSection,
  type LessonPlan5512Document,
  type LessonPlanType,
  type LessonPlanningMode,
  type PpctLessonItem,
  type TutoringCollectionDocument,
} from '@/lib/lessonPlan5512';

const LOCAL_LESSON_PLANS_KEY = 'exam_system_saved_lesson_plans_5512_v1';

const LESSON_SAMPLE_CHIPS = [
  {
    label: 'Toán 12 KNTT · 2 tiết (Khảo sát hàm số)',
    prompt:
      'Soạn giáo án Toán 12 SGK Kết nối tri thức bài Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số, 2 tiết, lồng ghép nhẹ nhàng GeoGebra ở hoạt động Luyện tập.',
  },
  {
    label: 'Chủ đề 6 tiết · Toán 11 KNTT (Cả bài)',
    prompt:
      'Soạn kế hoạch bài dạy chủ đề Hàm số lượng giác và phương trình lượng giác Toán 11 SGK Kết nối tri thức, 6 tiết, phân bổ nhẹ nhàng Năng lực số cả bài.',
  },
  {
    label: 'Chuyên đề học tập · Toán 10 KNTT (4 tiết)',
    prompt:
      'Soạn giáo án Chuyên đề học tập Toán 10 Kết nối tri thức chủ đề Hệ phương trình bậc nhất ba ẩn, 4 tiết, lồng ghép GeoGebra ở Luyện tập.',
  },
  {
    label: 'Giáo dục hòa nhập · KHTN 8 KNTT (2 tiết)',
    prompt:
      'Soạn giáo án Giáo dục hòa nhập (có học sinh khuyết tật trí tuệ / học tập) môn KHTN 8 Kết nối tri thức bài Phản ứng hóa học và năng lượng của phản ứng, 2 tiết.',
  },
  {
    label: 'Sử & Địa 9 KNTT · 1 tiết (Bản đồ số)',
    prompt:
      'Kế hoạch bài dạy Lịch sử và Địa lí 9 Kết nối tri thức, 1 tiết, lồng ghép bản đồ số Google Earth ở hoạt động Vận dụng.',
  },
  {
    label: 'Giáo dục địa phương · Lớp 10 (2 tiết)',
    prompt:
      'Soạn kế hoạch bài dạy Giáo dục địa phương lớp 10 (2 tiết): Di sản văn hóa và phát triển kinh tế – du lịch bền vững tại địa phương.',
  },
];

const TUTORING_SAMPLE_CHIPS = [
  {
    label: 'Dạy thêm Toán 12 · 3 buổi (Khảo sát hàm số)',
    prompt:
      'Xây dựng kế hoạch dạy thêm Toán 12 KNTT chuyên đề Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số (tính đơn điệu, cực trị, GTLN-GTNN, đường tiệm cận và bài toán thực tế).',
  },
  {
    label: 'Bồi dưỡng Hóa 11 · 2 buổi (Cân bằng hóa học)',
    prompt:
      'Soạn giáo án dạy thêm Hóa học 11 KNTT: Cân bằng hóa học, hằng số cân bằng Kc, nguyên lí chuyển dịch cân bằng Le Chatelier và phản ứng thuận nghịch.',
  },
  {
    label: 'Ôn tập KHTN 9 · 2 buổi (Điện học – Công suất)',
    prompt:
      'Kế hoạch dạy thêm KHTN 9 KNTT (phần Vật lí): Định luật Ohm, đoạn mạch nối tiếp – song song, công và công suất điện kèm phiếu bài tập phân hóa.',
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

  // Chế độ làm việc: 1 bài CV 5512 | Theo PPCT chính khóa | Dạy thêm theo từng buổi
  const [planningMode, setPlanningMode] = useState<LessonPlanningMode>('single_lesson');

  // Trạng thái bộ lọc & Prompt
  const [promptText, setPromptText] = useState(
    'Soạn giáo án Toán 12 SGK Kết nối tri thức bài Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số, 2 tiết, lồng ghép nhẹ nhàng GeoGebra ở hoạt động Luyện tập.'
  );
  const [autoDetectPrompt, setAutoDetectPrompt] = useState(true);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('THPT');
  const [grade, setGrade] = useState<number>(12);
  const [subject, setSubject] = useState<string>('Toán học');
  const [lessonTitle, setLessonTitle] = useState<string>(
    'Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số'
  );
  const [periods, setPeriods] = useState<number>(2);
  const [lessonPlanType, setLessonPlanType] = useState<LessonPlanType>('standard');
  const [localRegionNote, setLocalRegionNote] = useState<string>('');
  const [inclusiveDisabilities, setInclusiveDisabilities] = useState<InclusiveDisabilityType[]>([
    'tri_tue',
  ]);
  const [inclusiveNote, setInclusiveNote] = useState<string>('');
  const [digitalLevel, setDigitalLevel] = useState<DigitalIntegrationLevel>('co_ban');
  const [digitalScope, setDigitalScope] = useState<DigitalScopeMode>('whole_lesson');
  const [digitalPeriodNumbers, setDigitalPeriodNumbers] = useState<number[]>([1, 2]);
  const [digitalPeriodActivities, setDigitalPeriodActivities] = useState<
    Record<number, LessonActivityType[]>
  >({});
  const [digitalActivities, setDigitalActivities] = useState<LessonActivityType[]>([
    ...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  ]);
  const [showPerPeriodCustomize, setShowPerPeriodCustomize] = useState(false);

  // State cho Phân phối chương trình (PPCT)
  const [ppctRawText, setPpctRawText] = useState<string>(
    'Bài 1: Tính đơn điệu và cực trị của hàm số (4 tiết)\nBài 2: Giá trị lớn nhất và giá trị nhỏ nhất của hàm số (2 tiết)\nBài 3: Đường tiệm cận của đồ thị hàm số (2 tiết)'
  );
  const [ppctItems, setPpctItems] = useState<PpctLessonItem[]>(() =>
    parsePpctItemsFromText(
      'Bài 1: Tính đơn điệu và cực trị của hàm số (4 tiết)\nBài 2: Giá trị lớn nhất và giá trị nhỏ nhất của hàm số (2 tiết)\nBài 3: Đường tiệm cận của đồ thị hàm số (2 tiết)'
    )
  );
  const [ppctExtracting, setPpctExtracting] = useState(false);
  const [ppctGeneratedLessons, setPpctGeneratedLessons] = useState<LessonPlan5512Document[]>([]);
  const [activePpctLessonIdx, setActivePpctLessonIdx] = useState<number>(0);

  // State cho Dạy thêm theo từng buổi (chuẩn 3 tiết = 135 phút/buổi)
  const [tutoringTotalSessions, setTutoringTotalSessions] = useState<number>(3);
  const [tutoringPeriodsPerSession, setTutoringPeriodsPerSession] = useState<number>(
    DEFAULT_TUTORING_PERIODS_PER_SESSION
  );
  const [tutoringMinutesPerSession, setTutoringMinutesPerSession] = useState<number>(
    DEFAULT_TUTORING_MINUTES_PER_SESSION
  );
  const [tutoringGoal, setTutoringGoal] = useState<string>(
    'Củng cố chắc lí thuyết trọng tâm SGK Kết nối tri thức, phân dạng bài tập Cơ bản -> Thông hiểu -> Vận dụng / Ôn thi và đánh giá cuối buổi (3 tiết/buổi).'
  );
  const [tutoringCollection, setTutoringCollection] = useState<TutoringCollectionDocument>(() =>
    createStarterTutoringCollection({
      educationLevel: 'THPT',
      grade: 12,
      subject: 'Toán học',
      title: 'Kế hoạch Dạy thêm Toán 12 – Ứng dụng đạo hàm (KNTT)',
      totalSessions: 2,
      periodsPerSession: DEFAULT_TUTORING_PERIODS_PER_SESSION,
      minutesPerSession: DEFAULT_TUTORING_MINUTES_PER_SESSION,
      digitalScope: 'none',
    })
  );
  const [activeTutoringTab, setActiveTutoringTab] = useState<number>(0);
  const [tutoringViewMode, setTutoringViewMode] = useState<'full' | 'worksheet'>('full');
  const [showTutoringSolutions, setShowTutoringSolutions] = useState<boolean>(true);

  const [schoolName, setSchoolName] = useState('TRƯỜNG THPT ..............................');
  const [departmentName, setDepartmentName] = useState('TỔ CHUYÊN MÔN TOÁN – TIN');
  const [teacherName, setTeacherName] = useState('Giáo viên: ..............................');

  const [lessonPlan, setLessonPlan] = useState<LessonPlan5512Document>(() =>
    createStarterLessonPlan5512({
      educationLevel: 'THPT',
      grade: 12,
      subject: 'Toán học',
      title: 'Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số',
      periods: 2,
      lessonPlanType: 'standard',
      digitalLevel: 'co_ban',
      digitalScope: 'whole_lesson',
      digitalPeriodNumbers: [1, 2],
      digitalActivities: DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
    })
  );

  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [activePreviewPeriod, setActivePreviewPeriod] = useState<number>(0); // 0 = Tất cả tiết
  const [activeEditPeriodIdx, setActiveEditPeriodIdx] = useState<number>(0);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [savedPlans, setSavedPlans] = useState<LessonPlan5512Document[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState<string>('');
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

  const nlsUnitCount = planningMode === 'tutoring_sessions' ? tutoringTotalSessions : periods;
  const nlsUnitLabel = planningMode === 'tutoring_sessions' ? 'Buổi' : 'Tiết';

  const handlePeriodsChange = (nextPeriodsRaw: number) => {
    const nextPeriods = Math.max(1, Math.min(MAX_LESSON_PERIODS, Math.round(nextPeriodsRaw)));
    setPeriods(nextPeriods);
    setDigitalPeriodNumbers((prev) => {
      if (digitalScope === 'none') return [];
      if (digitalScope === 'whole_lesson') {
        return Array.from({ length: nextPeriods }, (_, i) => i + 1);
      }
      const kept = prev.filter((n) => n >= 1 && n <= nextPeriods);
      return kept.length > 0 ? kept : [1];
    });
    setDigitalPeriodActivities((prev) => {
      const cleaned: Record<number, LessonActivityType[]> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const p = Number(k);
        if (p >= 1 && p <= nextPeriods) cleaned[p] = v;
      });
      return cleaned;
    });
  };

  const handleTutoringSessionsChange = (nextSessionsRaw: number) => {
    const nextSessions = Math.max(1, Math.min(MAX_TUTORING_SESSIONS, Math.round(nextSessionsRaw)));
    setTutoringTotalSessions(nextSessions);
    setDigitalPeriodNumbers((prev) => {
      if (digitalScope === 'none') return [];
      if (digitalScope === 'whole_lesson') {
        return Array.from({ length: nextSessions }, (_, i) => i + 1);
      }
      const kept = prev.filter((n) => n >= 1 && n <= nextSessions);
      return kept.length > 0 ? kept : [1];
    });
  };

  const handleDigitalScopeWholeLesson = () => {
    const allPeriods = Array.from({ length: nlsUnitCount }, (_, i) => i + 1);
    setDigitalScope('whole_lesson');
    setDigitalPeriodNumbers(allPeriods);
    setDigitalActivities((prev) =>
      prev.length > 0 ? prev : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES]
    );
  };

  const handleDigitalScopeClearAll = () => {
    setDigitalScope('none');
    setDigitalPeriodNumbers([]);
    setDigitalActivities([]);
    setDigitalPeriodActivities({});
    setShowPerPeriodCustomize(false);
  };

  const handleToggleDigitalPeriod = (pNum: number) => {
    setDigitalPeriodNumbers((prev) => {
      const exists = prev.includes(pNum);
      const next = exists
        ? prev.filter((p) => p !== pNum)
        : [...prev, pNum].sort((a, b) => a - b);
      if (next.length === 0) {
        setDigitalScope('none');
      } else {
        setDigitalScope(next.length === nlsUnitCount ? 'whole_lesson' : 'per_period');
        setDigitalActivities((cur) =>
          cur.length > 0 ? cur : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES]
        );
      }
      return next;
    });
  };

  const handleToggleDigitalActivity = (actType: LessonActivityType) => {
    setDigitalActivities((prev) => {
      const next = prev.includes(actType)
        ? prev.filter((a) => a !== actType)
        : [...prev, actType];
      if (next.length === 0) {
        setDigitalScope('none');
      } else {
        if (digitalScope === 'none') {
          const allP = Array.from({ length: nlsUnitCount }, (_, i) => i + 1);
          setDigitalPeriodNumbers(allP);
          setDigitalScope('whole_lesson');
        }
      }
      return next;
    });
  };

  const handleTogglePerPeriodActivity = (pNum: number, actType: LessonActivityType) => {
    setDigitalPeriodActivities((prev) => {
      const base = prev[pNum] ?? digitalActivities;
      const next = base.includes(actType)
        ? base.filter((a) => a !== actType)
        : [...base, actType];
      return { ...prev, [pNum]: next };
    });
  };

  const handleToggleDisability = (type: InclusiveDisabilityType) => {
    setInclusiveDisabilities((prev) => {
      if (prev.includes(type)) {
        return prev.length > 1 ? prev.filter((d) => d !== type) : prev;
      }
      return [...prev, type];
    });
  };

  const handlePromptChange = (val: string) => {
    setPromptText(val);
    if (autoDetectPrompt && val.trim().length > 6) {
      const hints = extractLessonPlanHintsFromPrompt(val, {
        educationLevel,
        grade,
        subject,
        periods,
        lessonPlanType,
        digitalLevel,
      });
      setEducationLevel(hints.educationLevel);
      setGrade(hints.grade);
      setSubject(hints.subject);
      handlePeriodsChange(hints.periods);
      setLessonPlanType(hints.lessonPlanType);
      if (hints.inclusiveDisabilities.length > 0) {
        setInclusiveDisabilities(hints.inclusiveDisabilities);
      }
      setDigitalLevel(hints.digitalLevel);
      if (hints.digitalActivities && hints.digitalActivities.length > 0) {
        setDigitalActivities(hints.digitalActivities);
        setDigitalScope('whole_lesson');
        setDigitalPeriodNumbers(Array.from({ length: hints.periods }, (_, i) => i + 1));
      }
      if (hints.lessonTitle) {
        setLessonTitle(hints.lessonTitle);
      }
      if (planningMode === 'tutoring_sessions') {
        if (hints.tutoringSessions) {
          handleTutoringSessionsChange(hints.tutoringSessions);
        }
        if (hints.tutoringPeriodsPerSession) {
          setTutoringPeriodsPerSession(hints.tutoringPeriodsPerSession);
          setTutoringMinutesPerSession(hints.tutoringPeriodsPerSession * 45);
        }
      }
    }
  };

  const handleApplyStarterSample = () => {
    if (planningMode === 'tutoring_sessions') {
      const starterTut = createStarterTutoringCollection({
        educationLevel,
        grade,
        subject,
        title: lessonTitle || `Kế hoạch Dạy thêm ${subject} Lớp ${grade}`,
        totalSessions: tutoringTotalSessions,
        periodsPerSession: tutoringPeriodsPerSession,
        minutesPerSession: tutoringMinutesPerSession,
        tutoringGoal,
        lessonPlanType,
        localRegionNote,
        inclusiveDisabilities,
        inclusiveNote,
        digitalLevel,
        digitalScope,
        digitalPeriodNumbers,
        digitalActivities,
      });
      starterTut.schoolName = schoolName;
      starterTut.departmentName = departmentName;
      starterTut.teacherName = teacherName;
      setTutoringCollection(starterTut);
      setActiveTutoringTab(0);
      setNotice({
        type: 'success',
        text: `Đã nạp khung Dạy thêm mẫu (${starterTut.totalSessions} buổi · ${starterTut.periodsPerSession} tiết = ${starterTut.minutesPerSession} phút/buổi) bám sát SGK Kết nối tri thức.`,
      });
      return;
    }

    const starter = createStarterLessonPlan5512({
      educationLevel,
      grade,
      subject,
      title: lessonTitle,
      periods,
      lessonPlanType,
      localRegionNote,
      inclusiveDisabilities,
      inclusiveNote,
      digitalLevel,
      digitalScope,
      digitalPeriodNumbers,
      digitalPeriodActivities,
      digitalActivities,
      promptText,
    });
    starter.schoolName = schoolName;
    starter.departmentName = departmentName;
    starter.teacherName = teacherName;
    setLessonPlan(starter);
    if (planningMode === 'curriculum_ppct') {
      setPpctGeneratedLessons([starter]);
      setActivePpctLessonIdx(0);
    }
    setActivePreviewPeriod(0);
    setActiveEditPeriodIdx(0);
    setNotice({
      type: 'success',
      text: `Đã nạp khung giáo án mẫu CV 5512 bám sát SGK Kết nối tri thức cho ${subject} lớp ${grade} (${periods} tiết · ${
        starter.digitalActivities && starter.digitalActivities.length > 0
          ? `lồng ghép NLS tại ${starter.digitalPeriodNumbers?.length || periods}/${periods} tiết`
          : 'thuần dạy học trực tiếp'
      }).`,
    });
  };

  const handleExtractPpctFromText = async () => {
    const raw = ppctRawText.trim();
    if (!raw) {
      setNotice({ type: 'error', text: 'Vui lòng dán bảng/danh sách Phân phối chương trình trước khi phân tích.' });
      return;
    }
    const localParsed = parsePpctItemsFromText(raw, lessonPlanType);
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !savedKey) {
      if (localParsed.length > 0) {
        setPpctItems(localParsed);
        setNotice({
          type: 'success',
          text: `Đã tách nhanh ${localParsed.length} bài học từ văn bản PPCT. Kiểm tra lại số tiết trước khi soạn.`,
        });
      } else {
        openGeminiKeyModal('Vui lòng nhập Gemini API Key để phân tích văn bản PPCT phức tạp.');
      }
      return;
    }

    setPpctExtracting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
        },
        body: JSON.stringify({
          action: 'extract_ppct',
          rawText: raw,
          educationLevel,
          grade,
          subject,
          lessonPlanType,
          geminiApiKey: savedKey || undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        lessons?: PpctLessonItem[];
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok || !Array.isArray(payload.lessons) || payload.lessons.length === 0) {
        if (localParsed.length > 0) {
          setPpctItems(localParsed);
          setNotice({
            type: 'success',
            text: `Đã tách ${localParsed.length} bài học từ PPCT.`,
          });
          return;
        }
        throw new Error(payload.error || 'Không trích xuất được danh sách bài học từ PPCT.');
      }
      setPpctItems(payload.lessons);
      setNotice({
        type: 'success',
        text: `Đã phân tích PPCT và tách được ${payload.lessons.length} bài học riêng biệt (${payload.modelUsed || 'AI'}). Tick chọn các bài muốn soạn rồi nhấn "Soạn theo PPCT".`,
      });
    } catch (err) {
      if (localParsed.length > 0) {
        setPpctItems(localParsed);
        setNotice({
          type: 'success',
          text: `Đã tách nhanh ${localParsed.length} bài học từ văn bản PPCT.`,
        });
      } else {
        setNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Không thể phân tích PPCT.',
        });
      }
    } finally {
      setPpctExtracting(false);
    }
  };

  const handleUploadSyllabusFile = async (
    file: File | undefined,
    target: 'ppct' | 'tutoring'
  ) => {
    if (!file) return;
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !savedKey) {
      openGeminiKeyModal('Vui lòng nhập Gemini API Key trước khi đọc file PPCT/Đề cương (.docx/.pdf).');
      return;
    }

    setPpctExtracting(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('action', 'extract_ppct');
      formData.append('file', file);
      formData.append('educationLevel', educationLevel);
      formData.append('grade', String(grade));
      formData.append('subject', subject);
      formData.append('lessonPlanType', lessonPlanType);
      if (savedKey) formData.append('geminiApiKey', savedKey);

      const res = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: savedKey ? { 'x-gemini-api-key': savedKey } : undefined,
        body: formData,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        lessons?: PpctLessonItem[];
        extractedText?: string;
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || `Không thể đọc tệp "${file.name}".`);
      }

      if (target === 'ppct') {
        if (payload.extractedText) setPpctRawText(payload.extractedText);
        if (Array.isArray(payload.lessons) && payload.lessons.length > 0) {
          setPpctItems(payload.lessons);
          setNotice({
            type: 'success',
            text: `Đã đọc tệp "${file.name}" và trích xuất ${payload.lessons.length} bài học từ PPCT.`,
          });
        } else {
          setNotice({
            type: 'success',
            text: `Đã nạp nội dung văn bản từ "${file.name}". Kiểm tra lại danh sách bài hoặc bấm "Phân tích PPCT".`,
          });
        }
      } else {
        const summaryText =
          payload.extractedText ||
          (payload.lessons || []).map((l) => `${l.lessonLabel}: ${l.title} (${l.periods} tiết)`).join('\n');
        if (summaryText) {
          setPromptText((prev) =>
            prev.trim()
              ? `${prev.trim()}\n\nTài liệu đề cương đính kèm (${file.name}):\n${summaryText.slice(0, 6000)}`
              : `Dựa trên tài liệu "${file.name}" (${subject} ${grade}), soạn kế hoạch dạy thêm ${tutoringTotalSessions} buổi (${tutoringPeriodsPerSession} tiết/buổi):\n${summaryText.slice(0, 6000)}`
          );
          setNotice({
            type: 'success',
            text: `Đã nạp nội dung tư liệu "${file.name}" vào yêu cầu soạn giáo án dạy thêm.`,
          });
        }
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi đọc file đính kèm.',
      });
    } finally {
      setPpctExtracting(false);
    }
  };

  const generateSingleLessonPlanInternal = async (params: {
    title: string;
    prompt: string;
    targetPeriods: number;
    targetType: LessonPlanType;
    ppctLessonLabel?: string;
    prefixLabel?: string;
    savedKey: string;
  }): Promise<LessonPlan5512Document> => {
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...(params.savedKey ? { 'x-gemini-api-key': params.savedKey } : {}),
    };
    const pCount = Math.max(1, Math.min(MAX_LESSON_PERIODS, params.targetPeriods));
    const adjustedDigitalPeriods = digitalPeriodNumbers.filter((n) => n >= 1 && n <= pCount);
    const commonBody = {
      promptText: params.prompt,
      educationLevel,
      grade,
      subject,
      lessonTitle: params.title,
      periods: pCount,
      lessonPlanType: params.targetType,
      localRegionNote: params.targetType === 'local_education' ? localRegionNote : undefined,
      ppctLessonLabel: params.ppctLessonLabel,
      inclusiveDisabilities:
        params.targetType === 'inclusive_education' ? inclusiveDisabilities : undefined,
      inclusiveNote: params.targetType === 'inclusive_education' ? inclusiveNote : undefined,
      digitalLevel,
      digitalScope,
      digitalPeriodNumbers:
        digitalScope === 'whole_lesson'
          ? Array.from({ length: pCount }, (_, i) => i + 1)
          : adjustedDigitalPeriods,
      digitalPeriodActivities,
      digitalActivities,
      schoolName,
      departmentName,
      teacherName,
      geminiApiKey: params.savedKey || undefined,
    };

    if (pCount <= 2) {
      setGeneratingStatus(
        `${params.prefixLabel || ''}AI đang soạn "${params.title}" (${pCount} tiết) chuẩn SGK Kết nối tri thức & CV 5512...`
      );
      const res = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({ action: 'generate', ...commonBody }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        lessonPlan?: Partial<LessonPlan5512Document>;
        code?: string;
        error?: string;
      };
      if (!res.ok || !payload.lessonPlan) {
        if (payload.code === 'MISSING_TEACHER_GEMINI_KEY') {
          openGeminiKeyModal(payload.error);
        }
        throw new Error(
          payload.error || 'Không thể tạo giáo án từ Gemini AI. Vui lòng thử lại sau ít giây.'
        );
      }
      return normalizeLessonPlan5512(payload.lessonPlan);
    }

    setGeneratingStatus(
      `${params.prefixLabel || ''}Bước 1: Đang đối chiếu SGK KNTT & lập khung phân phối ${pCount} tiết cho "${params.title}"...`
    );
    const outlineRes = await fetch('/api/lesson-plans', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({ action: 'generate_outline', ...commonBody }),
    });
    const outlinePayload = (await outlineRes.json().catch(() => ({}))) as {
      outlinePlan?: Partial<LessonPlan5512Document>;
      periodOutlines?: Array<{ periodNumber: number; periodTitle: string; mainFocus: string }>;
      modelUsed?: string;
      code?: string;
      error?: string;
    };
    if (!outlineRes.ok || !outlinePayload.outlinePlan || !outlinePayload.periodOutlines) {
      if (outlinePayload.code === 'MISSING_TEACHER_GEMINI_KEY') {
        openGeminiKeyModal(outlinePayload.error);
      }
      throw new Error(
        outlinePayload.error || 'Không thể lập khung phân phối tiết từ Gemini AI. Vui lòng thử lại.'
      );
    }

    const collectedPeriodPlans: LessonPeriodSection[] = [];
    const usedModels = new Set<string>(
      outlinePayload.modelUsed ? [outlinePayload.modelUsed] : []
    );

    for (let startP = 1; startP <= pCount; startP += 2) {
      const endP = Math.min(pCount, startP + 1);
      const labelRange = startP === endP ? `Tiết ${startP}` : `Tiết ${startP}–${endP}`;
      setGeneratingStatus(
        `${params.prefixLabel || ''}Đang soạn chi tiết ${labelRange}/${pCount} bài "${params.title}" (đủ 4 hoạt động CV 5512)...`
      );

      const batchRes = await fetch('/api/lesson-plans', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          action: 'generate_period_batch',
          ...commonBody,
          outlinePlan: outlinePayload.outlinePlan,
          periodOutlines: outlinePayload.periodOutlines,
          startPeriod: startP,
          endPeriod: endP,
        }),
      });
      const batchPayload = (await batchRes.json().catch(() => ({}))) as {
        periodPlans?: LessonPeriodSection[];
        modelUsed?: string;
        code?: string;
        error?: string;
      };
      if (!batchRes.ok || !batchPayload.periodPlans) {
        if (batchPayload.code === 'MISSING_TEACHER_GEMINI_KEY') {
          openGeminiKeyModal(batchPayload.error);
        }
        throw new Error(
          batchPayload.error || `Lỗi khi soạn chi tiết ${labelRange}/${pCount}. Vui lòng thử lại.`
        );
      }
      collectedPeriodPlans.push(...batchPayload.periodPlans);
      if (batchPayload.modelUsed) usedModels.add(batchPayload.modelUsed);

      if (planningMode === 'single_lesson') {
        setLessonPlan(
          normalizeLessonPlan5512({
            ...outlinePayload.outlinePlan,
            periods: pCount,
            periodPlans: collectedPeriodPlans,
            modelUsed: Array.from(usedModels).join(' / '),
          })
        );
      }
    }

    const modelSummary = Array.from(usedModels).filter(Boolean).join(' / ') || 'gemini-2.5-flash';
    return normalizeLessonPlan5512({
      ...outlinePayload.outlinePlan,
      periods: pCount,
      periodPlans: collectedPeriodPlans,
      modelUsed: modelSummary,
    });
  };

  const handleGenerateLessonPlan = async () => {
    const savedKey = getSavedGeminiKey(teacherSession?.teacherId);
    if (teacherSession?.role === 'teacher' && !hasEffectiveGeminiKey && !savedKey) {
      openGeminiKeyModal(
        'Vui lòng nhập và kiểm tra Google Gemini API Key cá nhân (miễn phí) trước khi để AI soạn Giáo án.'
      );
      return;
    }

    if (planningMode === 'curriculum_ppct') {
      const selectedItems = ppctItems.filter((item) => item.selected);
      if (selectedItems.length === 0) {
        setNotice({ type: 'error', text: 'Vui lòng chọn ít nhất 1 bài trong danh sách PPCT để soạn.' });
        return;
      }

      setGenerating(true);
      setNotice(null);
      setPpctGeneratedLessons([]);
      const completed: LessonPlan5512Document[] = [];
      try {
        for (let i = 0; i < selectedItems.length; i += 1) {
          const item = selectedItems[i];
          const itemType = item.lessonPlanType || lessonPlanType;
          const prefixLabel = `[${i + 1}/${selectedItems.length} · ${item.lessonLabel}] `;
          const prompt = [
            `Soạn Kế hoạch bài dạy riêng biệt cho ${item.lessonLabel}: "${item.title}" (${item.periods} tiết) trong PPCT môn ${subject} Lớp ${grade} SGK Kết nối tri thức.`,
            item.weekRange ? `Thời điểm thực hiện theo PPCT: ${item.weekRange}.` : '',
            promptText.trim() ? `Yêu cầu bổ sung của GV: ${promptText.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          const doc = await generateSingleLessonPlanInternal({
            title: item.title,
            prompt,
            targetPeriods: item.periods,
            targetType: itemType,
            ppctLessonLabel: item.lessonLabel,
            prefixLabel,
            savedKey,
          });
          completed.push(doc);
          setPpctGeneratedLessons([...completed]);
          setLessonPlan(doc);
          setActivePpctLessonIdx(completed.length - 1);
          setActivePreviewPeriod(0);
          setActiveEditPeriodIdx(0);
        }

        setNotice({
          type: 'success',
          text: `Đã soạn hoàn chỉnh ${completed.length} bài giáo án tách riêng theo PPCT (${subject} · Lớp ${grade}). Bạn có thể xem/chỉnh sửa từng bài hoặc tải toàn bộ Bộ Giáo án PPCT (.docx).`,
        });
      } catch (err) {
        const friendly = sanitizeFriendlyErrorMessage(err, 'Lỗi khi soạn bộ giáo án theo PPCT.');
        setNotice({
          type: 'error',
          text: completed.length > 0
            ? `Đã soạn xong ${completed.length}/${selectedItems.length} bài thì gặp lỗi: ${friendly}`
            : friendly,
        });
      } finally {
        setGenerating(false);
        setGeneratingStatus('');
      }
      return;
    }

    if (planningMode === 'tutoring_sessions') {
      if (!promptText.trim() && !lessonTitle.trim()) {
        setNotice({ type: 'error', text: 'Vui lòng nhập chủ đề hoặc nội dung cần soạn giáo án dạy thêm.' });
        return;
      }
      setGenerating(true);
      setNotice(null);
      const reqHeaders = {
        'Content-Type': 'application/json',
        ...(savedKey ? { 'x-gemini-api-key': savedKey } : {}),
      };
      const baseBody = {
        promptText,
        educationLevel,
        grade,
        subject,
        lessonTitle,
        totalSessions: tutoringTotalSessions,
        periodsPerSession: tutoringPeriodsPerSession,
        minutesPerSession: tutoringMinutesPerSession,
        tutoringGoal,
        lessonPlanType,
        localRegionNote: lessonPlanType === 'local_education' ? localRegionNote : undefined,
        inclusiveDisabilities:
          lessonPlanType === 'inclusive_education' ? inclusiveDisabilities : undefined,
        inclusiveNote: lessonPlanType === 'inclusive_education' ? inclusiveNote : undefined,
        digitalLevel,
        digitalScope,
        digitalPeriodNumbers:
          digitalScope === 'whole_lesson'
            ? Array.from({ length: tutoringTotalSessions }, (_, i) => i + 1)
            : digitalPeriodNumbers.filter((n) => n <= tutoringTotalSessions),
        digitalActivities,
        schoolName,
        departmentName,
        teacherName,
        geminiApiKey: savedKey || undefined,
      };

      try {
        setGeneratingStatus(
          `Bước 1: Đang lập khung kế hoạch dạy thêm ${tutoringTotalSessions} buổi × ${tutoringPeriodsPerSession} tiết/buổi (${tutoringMinutesPerSession} phút/buổi)...`
        );
        const outlineRes = await fetch('/api/lesson-plans', {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({ action: 'generate_tutoring_outline', ...baseBody }),
        });
        const outlinePayload = (await outlineRes.json().catch(() => ({}))) as {
          collectionHeader?: Partial<TutoringCollectionDocument>;
          sessionOutlines?: Array<{
            sessionNumber: number;
            sessionTitle: string;
            curriculumStrand?: string;
            periodsPerSession?: number;
            durationMinutes: number;
            targetAudience: string;
            keyTopics: string;
            period1Focus?: string;
            period2Focus?: string;
            period3Focus?: string;
          }>;
          modelUsed?: string;
          code?: string;
          error?: string;
        };
        if (!outlineRes.ok || !outlinePayload.collectionHeader || !outlinePayload.sessionOutlines) {
          if (outlinePayload.code === 'MISSING_TEACHER_GEMINI_KEY') {
            openGeminiKeyModal(outlinePayload.error);
          }
          throw new Error(outlinePayload.error || 'Không thể lập khung các buổi dạy thêm.');
        }

        const collectedSessions = [];
        const usedModels = new Set<string>(
          outlinePayload.modelUsed ? [outlinePayload.modelUsed] : []
        );

        const sessionBatchSize = tutoringPeriodsPerSession >= 3 ? 1 : 2;
        for (let sStart = 1; sStart <= tutoringTotalSessions; sStart += sessionBatchSize) {
          const sEnd = Math.min(tutoringTotalSessions, sStart + sessionBatchSize - 1);
          setGeneratingStatus(
            `Bước 2: Đang soạn chi tiết ${tutoringPeriodsPerSession} tiết (Lí thuyết · Phân dạng · Vận dụng) & Phiếu BT cho Buổi ${sStart}${sEnd > sStart ? `–${sEnd}` : ''}/${tutoringTotalSessions}...`
          );
          const sendSessionReq = async () => {
            const res = await fetch('/api/lesson-plans', {
              method: 'POST',
              headers: reqHeaders,
              body: JSON.stringify({
                action: 'generate_tutoring_sessions',
                ...baseBody,
                collectionHeader: outlinePayload.collectionHeader,
                sessionOutlines: outlinePayload.sessionOutlines,
                startSession: sStart,
                endSession: sEnd,
              }),
            });
            const payload = (await res.json().catch(() => ({}))) as {
              sessions?: TutoringCollectionDocument['sessions'];
              modelUsed?: string;
              code?: string;
              error?: string;
            };
            return { res, payload };
          };

          let { res: batchRes, payload: batchPayload } = await sendSessionReq();
          for (
            let retryRound = 1;
            retryRound <= 2 && !batchRes.ok && [429, 503, 504].includes(batchRes.status);
            retryRound += 1
          ) {
            setGeneratingStatus(
              `Google AI đang bận, tự động thử lại lần ${retryRound}/2 cho Buổi ${sStart}/${tutoringTotalSessions}...`
            );
            await new Promise((r) => setTimeout(r, 1800 * retryRound));
            ({ res: batchRes, payload: batchPayload } = await sendSessionReq());
          }
          if (!batchRes.ok || !Array.isArray(batchPayload.sessions)) {
            if (batchPayload.code === 'MISSING_TEACHER_GEMINI_KEY') {
              openGeminiKeyModal(batchPayload.error);
            }
            throw new Error(
              batchPayload.error || `Không thể soạn chi tiết Buổi ${sStart}${sEnd > sStart ? `–${sEnd}` : ''}.`
            );
          }
          collectedSessions.push(...batchPayload.sessions);
          if (batchPayload.modelUsed) usedModels.add(batchPayload.modelUsed);

          setTutoringCollection(
            normalizeTutoringCollection({
              ...outlinePayload.collectionHeader,
              sessions: collectedSessions,
              modelUsed: Array.from(usedModels).join(' / '),
            })
          );
        }

        const modelSummary = Array.from(usedModels).filter(Boolean).join(' / ') || 'gemini-2.5-flash';
        setTutoringCollection(
          normalizeTutoringCollection({
            ...outlinePayload.collectionHeader,
            sessions: collectedSessions,
            modelUsed: modelSummary,
          })
        );
        setActiveTutoringTab(0);
        setNotice({
          type: 'success',
          text: `Đã soạn trọn vẹn Bộ Giáo án Dạy thêm ${collectedSessions.length} buổi (${tutoringPeriodsPerSession} tiết/buổi · ${subject} Lớp ${grade}, model ${modelSummary}) đủ Tiết 1–2–3, lời giải chi tiết & Phiếu bài tập riêng.`,
        });
      } catch (err) {
        const friendly = sanitizeFriendlyErrorMessage(
          err,
          'Không thể soạn kế hoạch dạy thêm bằng Gemini AI.'
        );
        setNotice({
          type: 'error',
          text: isDailyQuotaExhaustedError(err)
            ? `${friendly} (Bạn vẫn có thể nhấn "Nạp mẫu 5512 nhanh" để xem khung Dạy thêm mẫu và xuất Word).`
            : friendly,
        });
      } finally {
        setGenerating(false);
        setGeneratingStatus('');
      }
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
    setGeneratingStatus('Đang chuẩn bị đối chiếu SGK Kết nối tri thức (CT GDPT 2018)...');
    setNotice(null);

    try {
      const finalized = await generateSingleLessonPlanInternal({
        title: lessonTitle || `Bài dạy ${subject} ${grade}`,
        prompt: promptText,
        targetPeriods: periods,
        targetType: lessonPlanType,
        savedKey,
      });
      setLessonPlan(finalized);
      setLessonTitle(finalized.title);
      setActivePreviewPeriod(0);
      setActiveEditPeriodIdx(0);
      setNotice({
        type: 'success',
        text: `Đã soạn trọn vẹn Giáo án ${finalized.periods} tiết (${finalized.durationText}) chuẩn SGK Kết nối tri thức (${finalized.subject} · Lớp ${finalized.grade}, model ${finalized.modelUsed || 'gemini-2.5-flash'}).`,
      });
    } catch (err) {
      const friendly = sanitizeFriendlyErrorMessage(
        err,
        'Không thể soạn giáo án bằng Gemini AI.'
      );
      setNotice({
        type: 'error',
        text: isDailyQuotaExhaustedError(err)
          ? `${friendly} (Bạn vẫn có thể nhấn "Nạp mẫu 5512 nhanh" để tự biên soạn và xuất file Word).`
          : friendly,
      });
    } finally {
      setGenerating(false);
      setGeneratingStatus('');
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

  const downloadDocxPayload = async (
    bodyPayload: Record<string, unknown>,
    fallbackFilename: string
  ) => {
    setExportingDocx(true);
    setNotice(null);
    try {
      const res = await fetch('/api/lesson-plans/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Không thể xuất file Word (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const fnMatch = cd.match(/filename="([^"]+)"/i);
      const filename = fnMatch ? fnMatch[1] : fallbackFilename;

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
        text: err instanceof Error ? err.message : 'Lỗi xuất file Word.',
      });
    } finally {
      setExportingDocx(false);
    }
  };

  const handleExportDocx = async () => {
    const normalized = normalizeLessonPlan5512(lessonPlan);
    await downloadDocxPayload({ lessonPlan: normalized }, `giao-an-5512-${normalized.grade}.docx`);
  };

  const handleExportPpctBundleDocx = async () => {
    if (ppctGeneratedLessons.length === 0) return;
    const syncedLessons = ppctGeneratedLessons.map((doc, idx) =>
      normalizeLessonPlan5512(idx === activePpctLessonIdx ? lessonPlan : doc)
    );
    setPpctGeneratedLessons(syncedLessons);
    await downloadDocxPayload(
      {
        ppctCollection: {
          title: `Bộ giáo án theo PPCT ${subject} Lớp ${grade}`,
          subject,
          grade,
          educationLevel,
          schoolName,
          departmentName,
          teacherName,
          lessons: syncedLessons,
        },
      },
      `bo-giao-an-ppct-${grade}.docx`
    );
  };

  const handleExportTutoringDocx = async (sessionNumber?: number, worksheetOnly = false) => {
    const normalized = normalizeTutoringCollection(tutoringCollection);
    await downloadDocxPayload(
      {
        tutoringCollection: normalized,
        ...(typeof sessionNumber === 'number' ? { sessionNumber } : {}),
        ...(worksheetOnly ? { worksheetOnly: true } : {}),
      },
      `day-them-${grade}${sessionNumber ? `-buoi-${sessionNumber}` : ''}${worksheetOnly ? '-phieu-bai-tap' : ''}.docx`
    );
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
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-300 bg-white px-3 py-1 text-xs font-bold text-emerald-800 shadow-sm">
              <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
              <span>SGK Kết nối tri thức với cuộc sống (CT GDPT 2018) · CV 5512 &amp; TT 02/2025</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Soạn Giáo án (Kế hoạch bài dạy) CV 5512 · Theo PPCT · Dạy thêm theo buổi
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Bám sát triệt để bộ <strong>SGK Kết nối tri thức với cuộc sống</strong> cho cả{' '}
              <strong>THCS (Lớp 6–9)</strong> và <strong>THPT (Lớp 10–12)</strong>. Hỗ trợ đầy đủ{' '}
              <strong>Bài học chuẩn (1–10 tiết)</strong>, <strong>Chuyên đề học tập</strong>,{' '}
              <strong>Giáo dục địa phương</strong>, <strong>Giáo dục hòa nhập</strong>,{' '}
              <strong>Soạn bộ bài theo PPCT</strong> và <strong>Giáo án Dạy thêm + Phiếu bài tập</strong>.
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
                      {LESSON_PLAN_TYPE_META.find((m) => m.type === (item.lessonPlanType || 'standard'))?.shortLabel || 'Chuẩn'}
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
                        setLessonPlanType(opened.lessonPlanType || 'standard');
                        setLocalRegionNote(opened.localRegionNote || '');
                        setInclusiveDisabilities(
                          opened.inclusiveDisabilities && opened.inclusiveDisabilities.length > 0
                            ? opened.inclusiveDisabilities
                            : ['tri_tue']
                        );
                        setInclusiveNote(opened.inclusiveNote || '');
                        setDigitalLevel(opened.digitalLevel);
                        setDigitalScope(opened.digitalScope || 'whole_lesson');
                        setDigitalPeriodNumbers(opened.digitalPeriodNumbers || []);
                        setDigitalPeriodActivities(opened.digitalPeriodActivities || {});
                        setDigitalActivities(opened.digitalActivities || []);
                        setActivePreviewPeriod(0);
                        setActiveEditPeriodIdx(0);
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
            <span>Mô tả yêu cầu &amp; Thông số Kế hoạch bài dạy (SGK Kết nối tri thức · CV 5512)</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDetectPrompt}
              onChange={(e) => setAutoDetectPrompt(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Tự nhận diện Lớp / Môn / Số tiết / Hình thức</span>
          </label>
        </div>

        {/* Chế độ quy trình soạn: 1 Bài CV 5512 | Theo PPCT chính khóa | Dạy thêm theo từng buổi */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            {
              mode: 'single_lesson' as const,
              title: 'Soạn 1 bài (CV 5512)',
              desc: 'Soạn chi tiết từng hoạt động cho 1 bài học / chuyên đề (1–10 tiết).',
              icon: <BookOpen className="h-4 w-4 text-emerald-600 shrink-0" />,
              activeCls: 'border-emerald-500 bg-emerald-50/90 ring-1 ring-emerald-400',
            },
            {
              mode: 'curriculum_ppct' as const,
              title: 'Theo PPCT chính khóa (tách từng bài)',
              desc: 'Dán/tải bảng PPCT (.docx/.pdf), tách danh sách bài riêng và xuất từng bài/cả bộ.',
              icon: <Calendar className="h-4 w-4 text-sky-600 shrink-0" />,
              activeCls: 'border-sky-500 bg-sky-50/90 ring-1 ring-sky-400',
            },
            {
              mode: 'tutoring_sessions' as const,
              title: 'Dạy thêm (theo từng buổi)',
              desc: 'Lập từng buổi 45–120p: kiến thức, phân dạng + lời giải chi tiết & Phiếu BT in riêng.',
              icon: <FileText className="h-4 w-4 text-amber-600 shrink-0" />,
              activeCls: 'border-amber-500 bg-amber-50/90 ring-1 ring-amber-400',
            },
          ].map((item) => {
            const active = planningMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                onClick={() => {
                  setPlanningMode(item.mode);
                  if (item.mode === 'tutoring_sessions') {
                    setViewMode('preview');
                  }
                }}
                className={`text-left rounded-xl border p-3 transition-all ${
                  active ? `${item.activeCls} shadow-xs` : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  {item.icon}
                  <span>{item.title}</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">{item.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Chế độ Kế hoạch bài dạy: Bài học chuẩn | Chuyên đề học tập | Giáo dục địa phương | Giáo dục hòa nhập */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Loại Kế hoạch bài dạy (bám sát CT GDPT 2018 &amp; SGK Kết nối tri thức):
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {LESSON_PLAN_TYPE_META.map((modeMeta) => {
              const active = lessonPlanType === modeMeta.type;
              return (
                <button
                  key={modeMeta.type}
                  type="button"
                  onClick={() => {
                    setLessonPlanType(modeMeta.type);
                    if (modeMeta.type === 'inclusive_education' && inclusiveDisabilities.length === 0) {
                      setInclusiveDisabilities(['tri_tue']);
                    }
                  }}
                  className={`text-left rounded-xl border p-3 transition-all ${
                    active
                      ? modeMeta.type === 'inclusive_education'
                        ? 'border-teal-500 bg-teal-50/80 ring-1 ring-teal-400 shadow-xs'
                        : modeMeta.type === 'specialized_topic'
                        ? 'border-purple-500 bg-purple-50/80 ring-1 ring-purple-400 shadow-xs'
                        : modeMeta.type === 'local_education'
                        ? 'border-emerald-600 bg-emerald-50/80 ring-1 ring-emerald-500 shadow-xs'
                        : 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-400 shadow-xs'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                    {modeMeta.type === 'inclusive_education' ? (
                      <Users className="h-4 w-4 text-teal-600 shrink-0" />
                    ) : modeMeta.type === 'specialized_topic' ? (
                      <Layers className="h-4 w-4 text-purple-600 shrink-0" />
                    ) : modeMeta.type === 'local_education' ? (
                      <MapPin className="h-4 w-4 text-emerald-700 shrink-0" />
                    ) : (
                      <BookOpen className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                    <span>{modeMeta.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                    {modeMeta.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ghi chú địa phương khi chọn Giáo dục địa phương */}
        {lessonPlanType === 'local_education' && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-3.5 space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
              <MapPin className="h-4 w-4 text-emerald-700" />
              <span>Địa phương / Ngữ liệu tỉnh thành tích hợp (Giáo dục địa phương):</span>
            </label>
            <input
              type="text"
              value={localRegionNote}
              onChange={(e) => setLocalRegionNote(e.target.value)}
              placeholder="VD: Tỉnh Bắc Ninh – làng nghề truyền thống, dân ca Quan họ và chuyển đổi kinh tế công nghiệp sạch..."
              className="w-full rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        )}

        {/* Tùy chọn chi tiết khi chọn Giáo dục hòa nhập (có HS khuyết tật) */}
        {lessonPlanType === 'inclusive_education' && (
          <div className="rounded-xl border border-teal-300 bg-teal-50/60 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-950">
              <Users className="h-4 w-4 text-teal-700 shrink-0" />
              <span>Chọn dạng khuyết tật cần hỗ trợ hòa nhập (có thể chọn nhiều):</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {INCLUSIVE_DISABILITY_META.map((dMeta) => {
                const selected = inclusiveDisabilities.includes(dMeta.type);
                return (
                  <button
                    key={dMeta.type}
                    type="button"
                    onClick={() => handleToggleDisability(dMeta.type)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-teal-600 bg-teal-600 text-white shadow-2xs'
                        : 'border-teal-200 bg-white text-teal-900 hover:bg-teal-100'
                    }`}
                  >
                    {dMeta.label}
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-teal-900 mb-1">
                Ghi chú đặc điểm HS hòa nhập / hỗ trợ riêng (tùy chọn):
              </label>
              <input
                type="text"
                value={inclusiveNote}
                onChange={(e) => setInclusiveNote(e.target.value)}
                placeholder="VD: Có 1 HS chậm tiếp thu ngồi bàn 2 cạnh bạn học khá; hoặc HS khiếm thị cần đọc mô tả đồ thị..."
                className="w-full rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Khối nhập riêng theo chế độ: 1 bài | PPCT chính khóa | Dạy thêm theo từng buổi */}
        {planningMode === 'curriculum_ppct' ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-950">
                <Calendar className="h-4 w-4 text-sky-600" />
                <span>Dán bảng / danh sách Phân phối chương trình (PPCT) hoặc tải file (.docx, .pdf, .txt, ảnh):</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-bold text-sky-800 hover:bg-sky-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Tải file PPCT</span>
                  <input
                    type="file"
                    accept=".docx,.pdf,.txt,.csv,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handleUploadSyllabusFile(f, 'ppct');
                    }}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleExtractPpctFromText}
                  disabled={ppctExtracting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {ppctExtracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>Phân tích PPCT thành từng bài</span>
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={ppctRawText}
              onChange={(e) => setPpctRawText(e.target.value)}
              placeholder={'VD:\nTuần 1-2 | Bài 1: Tính đơn điệu và cực trị của hàm số | 4 tiết\nTuần 3 | Bài 2: Giá trị lớn nhất và nhỏ nhất của hàm số | 2 tiết'}
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Danh sách bài tách từ PPCT ({ppctItems.filter((i) => i.selected).length}/{ppctItems.length} bài được chọn):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPpctItems((prev) => [
                        ...prev,
                        {
                          id: `ppct-${Date.now()}`,
                          orderNumber: prev.length + 1,
                          lessonLabel: `Bài ${prev.length + 1}`,
                          title: `Bài mới ${prev.length + 1}`,
                          periods: 2,
                          lessonPlanType,
                          selected: true,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Thêm bài</span>
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-lg border border-sky-200 bg-white divide-y divide-slate-100">
                {ppctItems.map((item, idx) => (
                  <div key={item.id} className="grid grid-cols-12 items-center gap-2 px-2.5 py-2 text-xs">
                    <div className="col-span-1 flex justify-center">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) =>
                          setPpctItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x))
                          )
                        }
                        className="rounded border-slate-300 text-sky-600"
                      />
                    </div>
                    <input
                      type="text"
                      value={item.lessonLabel}
                      onChange={(e) =>
                        setPpctItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, lessonLabel: e.target.value } : x))
                        )
                      }
                      className="col-span-2 rounded border border-slate-200 px-2 py-1 font-bold text-sky-900"
                    />
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        setPpctItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                        )
                      }
                      className="col-span-5 rounded border border-slate-200 px-2 py-1 text-slate-900"
                    />
                    <select
                      value={item.periods}
                      onChange={(e) =>
                        setPpctItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, periods: Number(e.target.value) } : x))
                        )
                      }
                      className="col-span-2 rounded border border-slate-200 px-1.5 py-1 font-semibold"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                        <option key={p} value={p}>
                          {p} tiết
                        </option>
                      ))}
                    </select>
                    <select
                      value={item.lessonPlanType || lessonPlanType}
                      onChange={(e) =>
                        setPpctItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, lessonPlanType: e.target.value as LessonPlanType } : x
                          )
                        )
                      }
                      className="col-span-1 rounded border border-slate-200 px-1 py-1 text-[11px]"
                      title="Loại giáo án"
                    >
                      <option value="standard">Chuẩn</option>
                      <option value="specialized_topic">CĐ</option>
                      <option value="local_education">ĐP</option>
                      <option value="inclusive_education">HN</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setPpctItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-red-600 hover:text-red-800"
                      title="Xóa bài"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder="Ghi chú chung áp dụng cho cả bộ giáo án PPCT (tùy chọn)..."
              className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
        ) : planningMode === 'tutoring_sessions' ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {TUTORING_SAMPLE_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handlePromptChange(chip.prompt)}
                    className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100">
                <Upload className="h-3.5 w-3.5" />
                <span>Tải đề cương (.docx/.pdf)</span>
                <input
                  type="file"
                  accept=".docx,.pdf,.txt,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadSyllabusFile(f, 'tutoring');
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={3}
              value={promptText}
              onChange={(e) => handlePromptChange(e.target.value)}
              placeholder="Nhập chuyên đề / phạm vi kiến thức cần dạy thêm & đối tượng học sinh (lớp củng cố, ôn thi HSG/THPT)..."
              className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none"
            />

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Định hướng / Mục tiêu dạy thêm &amp; Phân hóa bài tập:
              </label>
              <input
                type="text"
                value={tutoringGoal}
                onChange={(e) => setTutoringGoal(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {tutoringPeriodsPerSession >= 3 && (
              <div className="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-[11px] text-amber-950 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold">Cấu trúc chuẩn 3 tiết/buổi ({tutoringMinutesPerSession} phút):</span>
                <span>• <strong>Tiết 1:</strong> Hệ thống lí thuyết + sai lầm hay gặp + Bài cơ bản</span>
                <span>• <strong>Tiết 2:</strong> Phân dạng bài tập + Chữa chi tiết</span>
                <span>• <strong>Tiết 3:</strong> Vận dụng / Ôn thi + Đánh giá cuối buổi</span>
              </div>
            )}
          </div>
        ) : (
          <>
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
              placeholder='VD: "Soạn giáo án Toán 12 SGK Kết nối tri thức bài Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số, 2 tiết"...'
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </>
        )}

        {/* Bộ chọn Cấp học - Khối lớp - Môn học - Số tiết (1..10) - Mức độ NLS */}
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

          {planningMode === 'tutoring_sessions' ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số buổi (1–12)
                </label>
                <select
                  value={tutoringTotalSessions}
                  onChange={(e) => handleTutoringSessionsChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                >
                  {Array.from({ length: MAX_TUTORING_SESSIONS }, (_, i) => i + 1).map((s) => (
                    <option key={s} value={s}>
                      {s} buổi
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Quy mô mỗi buổi
                </label>
                <select
                  value={tutoringPeriodsPerSession}
                  onChange={(e) => {
                    const pPer = Number(e.target.value);
                    setTutoringPeriodsPerSession(pPer);
                    setTutoringMinutesPerSession(pPer * 45);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-900"
                >
                  <option value={3}>3 tiết (135p · Chuẩn)</option>
                  <option value={2}>2 tiết (90p)</option>
                  <option value={4}>4 tiết (180p)</option>
                  <option value={1}>1 tiết (45p)</option>
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Thời lượng (1–10 tiết)
              </label>
              <select
                value={periods}
                onChange={(e) => handlePeriodsChange(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                  <option key={p} value={p}>
                    {p} tiết ({p * 45} phút)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mức độ Năng lực số
            </label>
            <select
              value={digitalLevel}
              onChange={(e) => setDigitalLevel(e.target.value as DigitalIntegrationLevel)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="co_ban">Nhẹ nhàng (1 điểm chạm chọn lọc)</option>
              <option value="chuyen_sau">Rõ nét (+ Rubric sản phẩm số)</option>
            </select>
          </div>
        </div>

        {/* Chọn nhanh các mốc số tiết hay dùng (đặc biệt chủ đề dài 6-8 tiết) */}
        {planningMode === 'single_lesson' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Chọn nhanh số tiết:</span>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePeriodsChange(p)}
                className={`rounded-lg border px-2.5 py-0.5 font-bold transition-colors ${
                  periods === p
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50'
                }`}
              >
                {p} tiết
              </button>
            ))}
            {periods >= 3 && (
              <span className="ml-1 text-emerald-700 font-medium">
                (Tự động lập khung mạch tiết &amp; soạn chi tiết từng đợt 2 tiết để giữ đủ 4 hoạt động mọi tiết)
              </span>
            )}
          </div>
        )}

        {/* Tùy chọn Năng lực số theo tiết / buổi / cả bài / hoạt động */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
              <Cpu className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                Tích hợp Năng lực số linh hoạt (các {nlsUnitLabel.toLowerCase()}/hoạt động không chọn vẫn dạy trực tiếp bình thường):
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {nlsUnitCount >= 2 && (
                <button
                  type="button"
                  onClick={handleDigitalScopeWholeLesson}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    digitalScope === 'whole_lesson' && digitalPeriodNumbers.length === nlsUnitCount
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100'
                  }`}
                >
                  Cả bộ (tất cả {nlsUnitCount} {nlsUnitLabel.toLowerCase()})
                </button>
              )}
              <button
                type="button"
                onClick={handleDigitalScopeClearAll}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  digitalScope === 'none' || digitalPeriodNumbers.length === 0 || digitalActivities.length === 0
                    ? 'border-slate-500 bg-slate-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Bỏ chọn hết (0 NLS)
              </button>
            </div>
          </div>

          {/* Bộ chọn từng tiết / từng buổi khi >= 2 đơn vị */}
          {nlsUnitCount >= 2 && (
            <div className="space-y-1.5 rounded-lg border border-indigo-100 bg-white/80 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700">
                  Chọn {nlsUnitLabel.toLowerCase()} lồng ghép Năng lực số ({digitalPeriodNumbers.length}/{nlsUnitCount} {nlsUnitLabel.toLowerCase()}):
                </span>
                <span className="text-[11px] text-slate-500">
                  {digitalScope === 'whole_lesson'
                    ? `Đang bật cả bài/bộ — điểm chạm công nghệ rải nhẹ nhàng`
                    : digitalScope === 'none'
                    ? `Đang tắt NLS — dạy trực tiếp 100%`
                    : `Chỉ các ${nlsUnitLabel.toLowerCase()} đang bật mới tích hợp Năng lực số`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: nlsUnitCount }, (_, i) => i + 1).map((pNum) => {
                  const enabled = digitalScope !== 'none' && digitalPeriodNumbers.includes(pNum);
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => handleToggleDigitalPeriod(pNum)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                        enabled
                          ? 'border-indigo-400 bg-indigo-600 text-white shadow-2xs'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {nlsUnitLabel} {pNum}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chọn nhanh theo hoạt động */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700">
              Chọn hoạt động lồng ghép trong các {nlsUnitLabel.toLowerCase()} đã bật:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Chỉ Khởi động', acts: ['khoi_dong'] as LessonActivityType[] },
                { label: 'Chỉ Luyện tập', acts: ['luyen_tap'] as LessonActivityType[] },
                { label: 'Chỉ Vận dụng', acts: ['van_dung'] as LessonActivityType[] },
                {
                  label: 'Hình thành KT + Vận dụng',
                  acts: ['hinh_thanh_kien_thuc', 'van_dung'] as LessonActivityType[],
                },
              ].map((preset) => {
                const isSelectedPreset =
                  digitalScope !== 'none' &&
                  preset.acts.length === digitalActivities.length &&
                  preset.acts.every((a) => digitalActivities.includes(a));
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDigitalActivities([...preset.acts]);
                      if (digitalScope === 'none') {
                        setDigitalScope('whole_lesson');
                        setDigitalPeriodNumbers(Array.from({ length: nlsUnitCount }, (_, i) => i + 1));
                      }
                    }}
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
              const checked = digitalScope !== 'none' && digitalActivities.includes(meta.type);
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

          {/* Tùy chỉnh hoạt động chi tiết riêng từng tiết nếu muốn */}
          {planningMode !== 'tutoring_sessions' &&
            periods >= 2 &&
            digitalScope !== 'none' &&
            digitalPeriodNumbers.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPerPeriodCustomize((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-800 hover:text-indigo-950"
              >
                {showPerPeriodCustomize ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>Tùy chỉnh hoạt động NLS riêng cho từng tiết đã chọn (nâng cao)</span>
              </button>
              {showPerPeriodCustomize && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {digitalPeriodNumbers.map((pNum) => {
                    const actsForP = digitalPeriodActivities[pNum] ?? digitalActivities;
                    return (
                      <div
                        key={pNum}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-bold text-indigo-900">Tiết {pNum}:</span>
                        <div className="flex flex-wrap gap-1">
                          {LESSON_ACTIVITY_META.map((m, idx) => {
                            const active = actsForP.includes(m.type);
                            const shortTags = ['KĐ', 'HTKT', 'LT', 'VD'];
                            return (
                              <button
                                key={m.type}
                                type="button"
                                onClick={() => handleTogglePerPeriodActivity(pNum, m.type)}
                                className={`rounded border px-2 py-0.5 font-semibold ${
                                  active
                                    ? 'border-indigo-400 bg-indigo-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
                                title={m.shortLabel}
                              >
                                {shortTags[idx]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-600">
            Mỗi tiết học vẫn đầy đủ cả 4 hoạt động chuẩn CV 5512 với kiến thức SGK Kết nối tri thức là trung tâm. Nếu chọn &quot;Cả bài&quot;, điểm chạm công nghệ được rải nhẹ nhàng, không biến toàn bộ tiết dạy thành giờ học công nghệ.
          </p>
        </div>

        {/* Tên bài dạy + Thông tin hành chính */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="md:col-span-2 lg:col-span-1">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tên bài dạy / Chủ đề / Chuyên đề
            </label>
            <input
              type="text"
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="Nhập tên bài dạy theo SGK KNTT..."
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
              <span>
                {generating
                  ? generatingStatus || 'AI đang soạn...'
                  : planningMode === 'curriculum_ppct'
                  ? `✨ Soạn ${ppctItems.filter((i) => i.selected).length} bài theo PPCT`
                  : planningMode === 'tutoring_sessions'
                  ? `✨ Soạn ${tutoringTotalSessions} buổi Dạy thêm`
                  : '✨ Soạn Giáo án ngay'}
              </span>
            </button>
          </div>
        </div>

        {generating && generatingStatus && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
            <span className="font-medium">{generatingStatus}</span>
          </div>
        )}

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

      {/* Thanh hành động cho Giáo án / Dạy thêm */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setViewMode('preview');
                if (planningMode === 'tutoring_sessions') setTutoringViewMode('full');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                viewMode === 'preview' && (planningMode !== 'tutoring_sessions' || tutoringViewMode === 'full')
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3.5 w-3.5 text-emerald-600" />
              <span>Xem trước chuẩn (LaTeX)</span>
            </button>
            {planningMode === 'tutoring_sessions' && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('preview');
                  setTutoringViewMode('worksheet');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  viewMode === 'preview' && tutoringViewMode === 'worksheet'
                    ? 'bg-white text-amber-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="h-3.5 w-3.5 text-amber-600" />
                <span>Phiếu Bài Tập (in phát HS)</span>
              </button>
            )}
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

          {planningMode === 'tutoring_sessions' && viewMode === 'preview' && tutoringViewMode === 'full' && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showTutoringSolutions}
                onChange={(e) => setShowTutoringSolutions(e.target.checked)}
                className="rounded border-slate-300 text-amber-600"
              />
              <span>Hiện lời giải chi tiết (GV)</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {planningMode !== 'tutoring_sessions' && (
            <button
              type="button"
              onClick={handleSaveLessonPlan}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Lưu Giáo án</span>
            </button>
          )}

          {planningMode === 'tutoring_sessions' ? (
            <>
              <button
                type="button"
                onClick={() => handleExportTutoringDocx(undefined, false)}
                disabled={exportingDocx}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
              >
                {exportingDocx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                <span>📥 Tải Cả bộ Dạy thêm (.docx)</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportTutoringDocx(activeTutoringTab > 0 ? activeTutoringTab : undefined, true)}
                disabled={exportingDocx}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {activeTutoringTab > 0
                    ? `Tải Phiếu BT Buổi ${activeTutoringTab} (.docx)`
                    : 'Tải riêng Phiếu Bài Tập (.docx)'}
                </span>
              </button>
              {activeTutoringTab > 0 && (
                <button
                  type="button"
                  onClick={() => handleExportTutoringDocx(activeTutoringTab, false)}
                  disabled={exportingDocx}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải riêng Buổi {activeTutoringTab} (.docx)</span>
                </button>
              )}
            </>
          ) : (
            <>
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
                <span>
                  {planningMode === 'curriculum_ppct' && ppctGeneratedLessons.length > 0
                    ? '📥 Tải bài đang xem (.docx)'
                    : '📥 Tải Giáo án Word (.docx)'}
                </span>
              </button>
              {planningMode === 'curriculum_ppct' && ppctGeneratedLessons.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportPpctBundleDocx}
                  disabled={exportingDocx}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải Bộ PPCT ({ppctGeneratedLessons.length} bài .docx)</span>
                </button>
              )}
            </>
          )}

          {planningMode !== 'tutoring_sessions' && (
            <button
              type="button"
              onClick={handleGenerateQuizFromLesson}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <Rocket className="h-3.5 w-3.5" />
              <span>🚀 Sinh câu hỏi luyện tập từ bài dạy này</span>
            </button>
          )}
        </div>
      </section>

      {/* Thanh chọn bài khi ở chế độ PPCT chính khóa */}
      {planningMode === 'curriculum_ppct' && ppctGeneratedLessons.length > 0 && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-sky-900 mr-1">
            Bài giáo án đã soạn theo PPCT ({ppctGeneratedLessons.length}):
          </span>
          {ppctGeneratedLessons.map((doc, idx) => (
            <button
              key={`${doc.ppctLessonLabel || doc.title}-${idx}`}
              type="button"
              onClick={() => {
                setPpctGeneratedLessons((prev) =>
                  prev.map((d, i) => (i === activePpctLessonIdx ? normalizeLessonPlan5512(lessonPlan) : d))
                );
                setActivePpctLessonIdx(idx);
                setLessonPlan(doc);
                setActivePreviewPeriod(0);
                setActiveEditPeriodIdx(0);
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                activePpctLessonIdx === idx
                  ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                  : 'border-sky-200 bg-white text-sky-900 hover:bg-sky-100'
              }`}
            >
              {doc.ppctLessonLabel ? `${doc.ppctLessonLabel}: ` : `Bài ${idx + 1}: `}
              {doc.title.slice(0, 32)}
              {doc.title.length > 32 ? '…' : ''} ({doc.periods}t)
            </button>
          ))}
        </div>
      )}

      {/* Nội dung Giáo án hoặc Giáo án Dạy thêm theo từng buổi */}
      {planningMode === 'tutoring_sessions' ? (
        <section className="space-y-4">
          {/* Tab chọn Toàn bộ buổi / từng buổi */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTutoringTab(0)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTutoringTab === 0
                  ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                  : 'border-amber-200 bg-white text-amber-900 hover:bg-amber-100'
              }`}
            >
              Tất cả ({tutoringCollection.sessions.length} buổi)
            </button>
            {tutoringCollection.sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveTutoringTab(s.sessionNumber)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  activeTutoringTab === s.sessionNumber
                    ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                    : 'border-amber-200 bg-white text-amber-900 hover:bg-amber-100'
                }`}
              >
                Buổi {s.sessionNumber} ({s.periodsPerSession}t · {s.durationMinutes}p)
              </button>
            ))}
          </div>

          {viewMode === 'preview' ? (
            <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 text-slate-900">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center border-b border-slate-200 pb-4 text-xs sm:text-sm">
                <div>
                  <p className="font-bold uppercase">{tutoringCollection.schoolName}</p>
                  <p className="font-bold uppercase text-slate-700">{tutoringCollection.departmentName}</p>
                </div>
                <div>
                  <p className="font-bold uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
                  <p className="font-bold">Độc lập - Tự do - Hạnh phúc</p>
                  <p className="italic text-slate-600 mt-1">{tutoringCollection.teacherName}</p>
                </div>
              </div>

              <div className="text-center space-y-1">
                <h2 className="text-lg sm:text-xl font-extrabold uppercase">
                  {tutoringViewMode === 'worksheet'
                    ? 'PHIẾU BÀI TẬP TỰ LUYỆN DẠY THÊM (IN PHÁT HỌC SINH)'
                    : `KẾ HOẠCH DẠY THÊM / BỒI DƯỠNG THEO TỪNG BUỔI (${tutoringCollection.periodsPerSession} TIẾT/BUỔI)`}
                </h2>
                <p className="text-base font-bold text-amber-900">{tutoringCollection.title.toUpperCase()}</p>
                <p className="text-xs sm:text-sm text-slate-600 italic">
                  Môn <strong>{tutoringCollection.subject}</strong> · Lớp <strong>{tutoringCollection.grade}</strong> ({tutoringCollection.educationLevel}) ·{' '}
                  <strong>{tutoringCollection.totalSessions} buổi</strong> · {tutoringCollection.periodsPerSession} tiết ({tutoringCollection.minutesPerSession} phút/buổi) · Bộ sách {tutoringCollection.bookSeries}
                </p>
                {tutoringCollection.knttAlignmentNote && (
                  <p className="text-[11px] text-emerald-800 font-medium">{tutoringCollection.knttAlignmentNote}</p>
                )}
              </div>

              {(activeTutoringTab === 0
                ? tutoringCollection.sessions
                : tutoringCollection.sessions.filter((s) => s.sessionNumber === activeTutoringTab)
              ).map((sec) => (
                <div key={sec.id} className="rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div>
                      <h3 className="text-base font-extrabold text-amber-950">
                        BUỔI {sec.sessionNumber}: {sec.sessionTitle} ({sec.periodsPerSession} tiết · {sec.durationMinutes} phút)
                      </h3>
                      {sec.curriculumStrand && (
                        <p className="text-xs text-slate-600 mt-0.5">
                          <strong>Mạch kiến thức KNTT:</strong> <MathRenderer content={sec.curriculumStrand} />
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sec.inclusiveSupport && (
                        <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                          Hòa nhập
                        </span>
                      )}
                      {sec.hasDigitalIntegration && sec.digitalCompetencyTag ? (
                        <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                          NLS: {sec.digitalCompetencyTag}
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          Dạy trực tiếp
                        </span>
                      )}
                    </div>
                  </div>

                  {tutoringViewMode === 'full' ? (
                    <div className="space-y-4 text-sm">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200">
                        <div>
                          <span className="font-bold text-slate-700">Đối tượng &amp; Thời lượng: </span>
                          <span>
                            {sec.targetAudience} ({sec.periodsPerSession} tiết = {sec.durationMinutes} phút)
                          </span>
                        </div>
                        {sec.inclusiveSupport && (
                          <div className="text-teal-900">
                            <span className="font-bold">Hỗ trợ HS hòa nhập: </span>
                            <MathRenderer content={sec.inclusiveSupport} />
                          </div>
                        )}
                        {sec.localContextNote && (
                          <div className="text-emerald-900">
                            <span className="font-bold">Thực tiễn địa phương: </span>
                            <MathRenderer content={sec.localContextNote} />
                          </div>
                        )}
                      </div>

                      <div>
                        <p className="font-bold text-slate-900 mb-1">I. Mục tiêu buổi học:</p>
                        {(sec.knowledgeObjectives?.length || sec.competencyObjectives?.length || sec.qualityObjectives?.length) ? (
                          <div className="space-y-1.5 pl-2">
                            {sec.knowledgeObjectives && sec.knowledgeObjectives.length > 0 && (
                              <div>
                                <span className="font-semibold text-slate-800">1. Kiến thức:</span>
                                <ul className="list-disc pl-6 space-y-0.5">
                                  {sec.knowledgeObjectives.map((obj, idx) => (
                                    <li key={idx}><MathRenderer content={obj} /></li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {sec.competencyObjectives && sec.competencyObjectives.length > 0 && (
                              <div>
                                <span className="font-semibold text-slate-800">2. Kĩ năng / Năng lực:</span>
                                <ul className="list-disc pl-6 space-y-0.5">
                                  {sec.competencyObjectives.map((obj, idx) => (
                                    <li key={idx}><MathRenderer content={obj} /></li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {sec.qualityObjectives && sec.qualityObjectives.length > 0 && (
                              <div>
                                <span className="font-semibold text-slate-800">3. Phẩm chất:</span>
                                <ul className="list-disc pl-6 space-y-0.5">
                                  {sec.qualityObjectives.map((obj, idx) => (
                                    <li key={idx}><MathRenderer content={obj} /></li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        ) : (
                          <ul className="list-disc pl-6 space-y-1">
                            {sec.objectives.map((obj, idx) => (
                              <li key={idx}><MathRenderer content={obj} /></li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <p className="font-bold text-slate-900 mb-1">II. Kiến thức trọng tâm &amp; Sai lầm cần tránh:</p>
                        <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2">
                          <ul className="list-disc pl-6 space-y-1">
                            {sec.coreKnowledgeSummary.map((item, idx) => (
                              <li key={idx}><MathRenderer content={item} /></li>
                            ))}
                          </ul>
                          {sec.commonMistakes && sec.commonMistakes.length > 0 && (
                            <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-xs">
                              <p className="font-bold text-rose-900 mb-1">Lưu ý sai lầm thường gặp:</p>
                              <ul className="list-disc pl-5 space-y-0.5 text-rose-950">
                                {sec.commonMistakes.map((m, mIdx) => (
                                  <li key={mIdx}><MathRenderer content={m} /></li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <p className="font-bold text-slate-900">
                          III. Tiến trình dạy thêm chi tiết theo {sec.periods.length} tiết ({sec.durationMinutes} phút):
                        </p>
                        {sec.periods.map((period) => (
                          <div
                            key={period.id}
                            className="rounded-xl border border-indigo-200 bg-indigo-50/20 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/80 pb-2">
                              <p className="font-extrabold text-indigo-950">
                                <MathRenderer content={period.periodTitle} /> ({period.durationMinutes} phút)
                              </p>
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                                  {period.periodRole === 'theory_basic'
                                    ? 'Lý thuyết & Cơ bản'
                                    : period.periodRole === 'problem_types_practice'
                                    ? 'Phân dạng & Luyện tập'
                                    : 'Vận dụng – Ôn thi & Đánh giá'}
                                </span>
                                {period.hasDigitalIntegration && period.digitalCompetencyTag && (
                                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                                    NLS: {period.digitalCompetencyTag}
                                  </span>
                                )}
                              </div>
                            </div>

                            <p className="text-xs sm:text-sm text-slate-700">
                              <strong>Trọng tâm tiết {period.periodNumber}:</strong> <MathRenderer content={period.focusSummary} />
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                                <p className="font-bold text-slate-800 mb-1">Hoạt động của Giáo viên:</p>
                                <MathRenderer content={period.teacherActivity} />
                              </div>
                              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                                <p className="font-bold text-slate-800 mb-1">Hoạt động của Học sinh:</p>
                                <MathRenderer content={period.studentActivity} />
                              </div>
                            </div>

                            {period.inclusiveSupport && (
                              <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs text-teal-950">
                                <strong>Điều chỉnh HS hòa nhập (Tiết {period.periodNumber}):</strong>{' '}
                                <MathRenderer content={period.inclusiveSupport} />
                              </div>
                            )}

                            {period.examples.length > 0 && (
                              <div className="space-y-2">
                                <p className="text-xs font-bold uppercase text-slate-700">Ví dụ minh họa mẫu:</p>
                                {period.examples.map((ex) => (
                                  <div key={ex.id} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1 text-xs sm:text-sm">
                                    <p>
                                      <strong>Ví dụ {ex.orderNumber} ({ex.level}):</strong>{' '}
                                      <MathRenderer content={ex.prompt} />
                                    </p>
                                    {showTutoringSolutions && (
                                      <div className="rounded bg-emerald-50/70 px-2.5 py-1.5 text-emerald-950">
                                        <strong>Lời giải chi tiết:</strong>{' '}
                                        <MathRenderer content={ex.detailedSolution} />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {period.problemTypes && period.problemTypes.length > 0 && (
                              <div className="space-y-2.5">
                                <p className="text-xs font-bold uppercase text-indigo-900">Phân dạng bài tập &amp; Luyện tập theo dạng:</p>
                                {period.problemTypes.map((pt) => (
                                  <div key={pt.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                                    <p className="font-bold text-indigo-950">
                                      Dạng {pt.typeNumber}: <MathRenderer content={pt.typeName} />
                                    </p>
                                    <p className="text-xs sm:text-sm text-slate-700 italic">
                                      <strong>Phương pháp giải:</strong> <MathRenderer content={pt.method} />
                                    </p>
                                    {pt.examples.map((ex) => (
                                      <div key={ex.id} className="rounded border border-slate-100 bg-slate-50/70 p-2 text-xs sm:text-sm space-y-1">
                                        <p>
                                          <strong>Ví dụ {ex.orderNumber} ({ex.level}):</strong> <MathRenderer content={ex.prompt} />
                                        </p>
                                        {showTutoringSolutions && (
                                          <div className="rounded bg-emerald-50/80 px-2 py-1 text-emerald-950">
                                            <strong>Lời giải chi tiết:</strong> <MathRenderer content={ex.detailedSolution} />
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                    {pt.practiceExercises.map((ex) => (
                                      <div key={ex.id} className="rounded border border-slate-200 bg-white p-2 text-xs sm:text-sm space-y-1">
                                        <p>
                                          <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900 mr-1.5">
                                            {ex.level}
                                          </span>
                                          <strong>Bài {ex.orderNumber}:</strong> <MathRenderer content={ex.prompt} />
                                        </p>
                                        {showTutoringSolutions && (
                                          <div className="rounded bg-teal-50/70 px-2 py-1 text-teal-950">
                                            <strong>Hướng dẫn giải / Đáp số:</strong> <MathRenderer content={ex.detailedSolution} />
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                            )}

                            {period.exercises.length > 0 && (
                              <div className="space-y-2">
                                <p className="text-xs font-bold uppercase text-slate-700">
                                  Bài tập rèn luyện Tiết {period.periodNumber}:
                                </p>
                                {period.exercises.map((ex) => (
                                  <div key={ex.id} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1 text-xs sm:text-sm">
                                    <p>
                                      <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900 mr-1.5">
                                        {ex.level}
                                      </span>
                                      <strong>Bài {ex.orderNumber}:</strong> <MathRenderer content={ex.prompt} />
                                    </p>
                                    {showTutoringSolutions && (
                                      <div className="rounded bg-teal-50/70 px-2.5 py-1.5 text-teal-950">
                                        <strong>Đáp án &amp; Lời giải chi tiết:</strong>{' '}
                                        <MathRenderer content={ex.detailedSolution} />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {period.assessmentAndHomework && (
                              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs sm:text-sm text-amber-950">
                                <strong>Kiểm tra đánh giá cuối buổi &amp; Nhiệm vụ về nhà:</strong>{' '}
                                <MathRenderer content={period.assessmentAndHomework} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-amber-300 bg-amber-50/50 p-4 space-y-2">
                        <p className="text-xs font-extrabold uppercase text-amber-950">
                          IV. {sec.worksheet.title} ({sec.worksheet.questions.length} câu — không kèm đáp án để in phát cho HS)
                        </p>
                        <p className="text-xs italic text-slate-700">{sec.worksheet.instructions}</p>
                        <ol className="space-y-1.5 pl-4 text-xs sm:text-sm">
                          {sec.worksheet.questions.map((q) => (
                            <li key={q.orderNumber}>
                              <span className="inline-block rounded bg-white border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 mr-1.5">
                                {q.sectionTag || q.levelTag}
                              </span>
                              <strong>
                                Câu {q.orderNumber} [{q.levelTag}]:
                              </strong>{' '}
                              <MathRenderer content={q.prompt} />
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-300 bg-white p-4 space-y-3 text-sm">
                      <div className="text-center border-b border-slate-200 pb-2">
                        <p className="font-extrabold text-amber-950 uppercase">{sec.worksheet.title}</p>
                        <p className="text-xs italic text-slate-600">{sec.worksheet.instructions}</p>
                      </div>
                      <ol className="space-y-2.5">
                        {sec.worksheet.questions.map((q) => (
                          <li key={q.orderNumber} className="leading-relaxed">
                            <span className="inline-block rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 mr-1.5">
                              {q.sectionTag || q.levelTag}
                            </span>
                            <span className="font-bold mr-1">
                              Câu {q.orderNumber} [{q.levelTag}]:
                            </span>
                            <MathRenderer content={q.prompt} />
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              ))}
            </article>
          ) : (
            <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tiêu đề Bộ Kế hoạch Dạy thêm</label>
                  <input
                    type="text"
                    value={tutoringCollection.title}
                    onChange={(e) =>
                      setTutoringCollection((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mục tiêu chung</label>
                  <input
                    type="text"
                    value={tutoringCollection.tutoringGoal}
                    onChange={(e) =>
                      setTutoringCollection((prev) => ({ ...prev, tutoringGoal: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              {(activeTutoringTab === 0
                ? tutoringCollection.sessions
                : tutoringCollection.sessions.filter((s) => s.sessionNumber === activeTutoringTab)
              ).map((sec) => (
                <div key={sec.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-900">Buổi {sec.sessionNumber}</span>
                    <input
                      type="text"
                      value={sec.sessionTitle}
                      onChange={(e) =>
                        setTutoringCollection((prev) => ({
                          ...prev,
                          sessions: prev.sessions.map((s) =>
                            s.sessionNumber === sec.sessionNumber ? { ...s, sessionTitle: e.target.value } : s
                          ),
                        }))
                      }
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Mục tiêu buổi học (mỗi dòng 1 ý)</label>
                      <textarea
                        rows={3}
                        value={sec.objectives.join('\n')}
                        onChange={(e) =>
                          setTutoringCollection((prev) => ({
                            ...prev,
                            sessions: prev.sessions.map((s) =>
                              s.sessionNumber === sec.sessionNumber
                                ? { ...s, objectives: linesToArray(e.target.value) }
                                : s
                            ),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Tóm tắt kiến thức trọng tâm (LaTeX)</label>
                      <textarea
                        rows={3}
                        value={sec.coreKnowledgeSummary.join('\n')}
                        onChange={(e) =>
                          setTutoringCollection((prev) => ({
                            ...prev,
                            sessions: prev.sessions.map((s) =>
                              s.sessionNumber === sec.sessionNumber
                                ? { ...s, coreKnowledgeSummary: linesToArray(e.target.value) }
                                : s
                            ),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 mb-1">
                      Hướng dẫn Phiếu bài tập Buổi {sec.sessionNumber}
                    </label>
                    <input
                      type="text"
                      value={sec.worksheet.instructions}
                      onChange={(e) =>
                        setTutoringCollection((prev) => ({
                          ...prev,
                          sessions: prev.sessions.map((s) =>
                            s.sessionNumber === sec.sessionNumber
                              ? { ...s, worksheet: { ...s.worksheet, instructions: e.target.value } }
                              : s
                          ),
                        }))
                      }
                      className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>

                  {sec.periods.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold text-indigo-900">
                        Chỉnh sửa nội dung {sec.periods.length} tiết trong Buổi {sec.sessionNumber}:
                      </p>
                      {sec.periods.map((period) => (
                        <div key={period.id} className="rounded-lg border border-indigo-200 bg-white p-2.5 space-y-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-indigo-800 whitespace-nowrap">Tiết {period.periodNumber}:</span>
                            <input
                              type="text"
                              value={period.periodTitle}
                              onChange={(e) =>
                                setTutoringCollection((prev) => ({
                                  ...prev,
                                  sessions: prev.sessions.map((s) =>
                                    s.sessionNumber === sec.sessionNumber
                                      ? {
                                          ...s,
                                          periods: s.periods.map((p) =>
                                            p.periodNumber === period.periodNumber
                                              ? { ...p, periodTitle: e.target.value }
                                              : p
                                          ),
                                        }
                                      : s
                                  ),
                                }))
                              }
                              className="flex-1 rounded border border-slate-300 px-2 py-1 font-semibold"
                            />
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <textarea
                              rows={2}
                              value={period.teacherActivity}
                              onChange={(e) =>
                                setTutoringCollection((prev) => ({
                                  ...prev,
                                  sessions: prev.sessions.map((s) =>
                                    s.sessionNumber === sec.sessionNumber
                                      ? {
                                          ...s,
                                          periods: s.periods.map((p) =>
                                            p.periodNumber === period.periodNumber
                                              ? { ...p, teacherActivity: e.target.value }
                                              : p
                                          ),
                                        }
                                      : s
                                  ),
                                }))
                              }
                              placeholder="Hoạt động GV..."
                              className="w-full rounded border border-slate-200 p-1.5 text-[11px]"
                            />
                            <textarea
                              rows={2}
                              value={period.studentActivity}
                              onChange={(e) =>
                                setTutoringCollection((prev) => ({
                                  ...prev,
                                  sessions: prev.sessions.map((s) =>
                                    s.sessionNumber === sec.sessionNumber
                                      ? {
                                          ...s,
                                          periods: s.periods.map((p) =>
                                            p.periodNumber === period.periodNumber
                                              ? { ...p, studentActivity: e.target.value }
                                              : p
                                          ),
                                        }
                                      : s
                                  ),
                                }))
                              }
                              placeholder="Hoạt động HS..."
                              className="w-full rounded border border-slate-200 p-1.5 text-[11px]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
        </section>
      ) : viewMode === 'preview' ? (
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

          <div className="text-center space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold uppercase">
              {lessonPlan.lessonPlanType === 'specialized_topic'
                ? 'KẾ HOẠCH BÀI DẠY CHUYÊN ĐỀ HỌC TẬP'
                : lessonPlan.lessonPlanType === 'local_education'
                ? 'KẾ HOẠCH BÀI DẠY GIÁO DỤC ĐỊA PHƯƠNG'
                : lessonPlan.lessonPlanType === 'inclusive_education'
                ? 'KẾ HOẠCH BÀI DẠY (GIÁO DỤC HÒA NHẬP)'
                : 'KẾ HOẠCH BÀI DẠY'}
            </h2>
            <p className="text-base font-bold text-emerald-900">
              {lessonPlan.ppctLessonLabel ? `${lessonPlan.ppctLessonLabel.toUpperCase()}: ` : 'TÊN BÀI DẠY: '}
              {lessonPlan.title.toUpperCase()}
            </p>
            {lessonPlan.localRegionNote && (
              <p className="text-xs font-semibold text-emerald-700 italic">
                Ngữ liệu địa phương: {lessonPlan.localRegionNote}
              </p>
            )}
            <p className="text-xs sm:text-sm text-slate-600 italic">
              Môn học/Hoạt động giáo dục: <strong>{lessonPlan.subject}</strong> · Lớp{' '}
              <strong>{lessonPlan.grade}</strong> ({lessonPlan.educationLevel}) · Bộ sách:{' '}
              <strong>{lessonPlan.bookSeries}</strong> · Thời lượng:{' '}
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
            {lessonPlan.knttAlignmentNote && (
              <div className="mx-auto mt-1 max-w-2xl rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-900">
                <strong>Đối chiếu SGK Kết nối tri thức:</strong> {lessonPlan.knttAlignmentNote}
              </div>
            )}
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

            {lessonPlan.lessonPlanType === 'inclusive_education' &&
              lessonPlan.objectives.inclusiveObjectives &&
              lessonPlan.objectives.inclusiveObjectives.length > 0 && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 space-y-1.5 text-sm">
                  <p className="font-bold italic text-teal-900">
                    4. Mục tiêu điều chỉnh dành cho học sinh khuyết tật (Giáo dục hòa nhập):
                  </p>
                  <ul className="list-disc pl-6 space-y-1 text-teal-950">
                    {lessonPlan.objectives.inclusiveObjectives.map((item, i) => (
                      <li key={i}>
                        <MathRenderer content={item} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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

          {/* III. TIẾN TRÌNH DẠY HỌC (THEO MẠCH TỪNG TIẾT HOẶC 4 HOẠT ĐỘNG 5512) */}
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
              <h3 className="text-base font-extrabold uppercase text-slate-900">
                III. Tiến trình dạy học
              </h3>
              {lessonPlan.periodPlans && lessonPlan.periodPlans.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActivePreviewPeriod(0)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      activePreviewPeriod === 0
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Tất cả ({lessonPlan.periodPlans.length} tiết)
                  </button>
                  {lessonPlan.periodPlans.map((sec) => (
                    <button
                      key={sec.periodNumber}
                      type="button"
                      onClick={() => setActivePreviewPeriod(sec.periodNumber)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        activePreviewPeriod === sec.periodNumber
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Tiết {sec.periodNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(() => {
              const renderActivityCard = (act: LessonActivity5512) => (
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
                    {act.inclusiveSupport && (
                      <div className="rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-2 text-xs text-teal-950">
                        <span className="font-bold text-teal-900">
                          Điều chỉnh / Hỗ trợ HS khuyết tật (Giáo dục hòa nhập):{' '}
                        </span>
                        <MathRenderer content={act.inclusiveSupport} inline />
                      </div>
                    )}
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
              );

              if (lessonPlan.periodPlans && lessonPlan.periodPlans.length > 0) {
                const visiblePeriods =
                  activePreviewPeriod > 0
                    ? lessonPlan.periodPlans.filter((p) => p.periodNumber === activePreviewPeriod)
                    : lessonPlan.periodPlans;
                return (
                  <div className="space-y-6">
                    {visiblePeriods.map((sec) => (
                      <div
                        key={sec.periodNumber}
                        className="rounded-2xl border border-emerald-200 bg-emerald-50/20 p-4 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2">
                          <div>
                            <h4 className="text-sm sm:text-base font-extrabold text-emerald-950">
                              TIẾT {sec.periodNumber}:{' '}
                              {sec.periodTitle.replace(/^Tiết\s*\d+\s*:?\s*/i, '') ||
                                lessonPlan.title}{' '}
                              <span className="text-xs font-semibold text-emerald-700">
                                ({sec.durationMinutes} phút)
                              </span>
                            </h4>
                            {sec.mainFocus && (
                              <p className="text-xs text-slate-700 mt-0.5">
                                <strong>Trọng tâm tiết học:</strong>{' '}
                                <MathRenderer content={sec.mainFocus} inline />
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              sec.hasDigitalIntegration
                                ? 'border-blue-300 bg-blue-50 text-blue-800'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {sec.hasDigitalIntegration
                              ? `Tích hợp NLS${sec.digitalCompetencyTag ? `: ${sec.digitalCompetencyTag}` : ''}`
                              : 'Dạy học trực tiếp'}
                          </span>
                        </div>
                        <div className="space-y-4">
                          {sec.activities.map((act) => renderActivityCard(act))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {lessonPlan.activities.map((act) => renderActivityCard(act))}
                </div>
              );
            })()}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ghi chú đối chiếu SGK Kết nối tri thức
              </label>
              <input
                type="text"
                value={lessonPlan.knttAlignmentNote || ''}
                onChange={(e) =>
                  setLessonPlan((p) => ({ ...p, knttAlignmentNote: e.target.value }))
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

            {lessonPlan.lessonPlanType === 'inclusive_education' && (
              <div>
                <label className="block text-xs font-semibold text-teal-800 mb-1">
                  4. Mục tiêu điều chỉnh cho HS khuyết tật (Giáo dục hòa nhập, mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={3}
                  value={(lessonPlan.objectives.inclusiveObjectives || []).join('\n')}
                  onChange={(e) =>
                    setLessonPlan((p) => ({
                      ...p,
                      objectives: {
                        ...p.objectives,
                        inclusiveObjectives: linesToArray(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-teal-200 bg-teal-50/40 p-2 text-xs"
                />
              </div>
            )}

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

          {/* III. Tiến trình dạy học (theo từng Tiết hoặc 4 hoạt động CV 5512) */}
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                III. Tiến trình dạy học (Chuẩn CV 5512)
              </h3>
              {lessonPlan.periodPlans && lessonPlan.periodPlans.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {lessonPlan.periodPlans.map((sec, pIdx) => (
                    <button
                      key={sec.periodNumber}
                      type="button"
                      onClick={() => setActiveEditPeriodIdx(pIdx)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                        activeEditPeriodIdx === pIdx
                          ? 'border-blue-500 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Tiết {sec.periodNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(() => {
              const hasPeriodSections =
                Array.isArray(lessonPlan.periodPlans) && lessonPlan.periodPlans.length > 0;
              const safePeriodIdx = hasPeriodSections
                ? Math.min(activeEditPeriodIdx, lessonPlan.periodPlans!.length - 1)
                : 0;
              const currentPeriod = hasPeriodSections
                ? lessonPlan.periodPlans![safePeriodIdx]
                : null;
              const editableActivities = currentPeriod
                ? currentPeriod.activities
                : lessonPlan.activities;

              const updateEditableActivity = (
                aIdx: number,
                updater: (cur: LessonActivity5512) => LessonActivity5512
              ) => {
                setLessonPlan((p) => {
                  if (Array.isArray(p.periodPlans) && p.periodPlans.length > 0) {
                    const nextPeriodPlans = p.periodPlans.map((sec, pIdx) => {
                      if (pIdx !== safePeriodIdx) return sec;
                      const nextActs = sec.activities.map((a, i) =>
                        i === aIdx ? updater(a) : a
                      );
                      return {
                        ...sec,
                        activities: nextActs,
                        durationMinutes: nextActs.reduce((s, a) => s + a.durationMinutes, 0),
                        hasDigitalIntegration: nextActs.some((a) => a.hasDigitalIntegration),
                        digitalCompetencyTag: Array.from(
                          new Set(nextActs.map((a) => a.digitalCompetencyTag).filter(Boolean))
                        ).join(', '),
                      };
                    });
                    return { ...p, periodPlans: nextPeriodPlans };
                  }
                  return {
                    ...p,
                    activities: p.activities.map((a, i) => (i === aIdx ? updater(a) : a)),
                  };
                });
              };

              return (
                <div className="space-y-4">
                  {currentPeriod && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                      <div>
                        <label className="block text-[11px] font-bold text-blue-950 mb-1">
                          Tiêu đề Tiết {currentPeriod.periodNumber}
                        </label>
                        <input
                          type="text"
                          value={currentPeriod.periodTitle}
                          onChange={(e) =>
                            setLessonPlan((p) => ({
                              ...p,
                              periodPlans: p.periodPlans?.map((sec, idx) =>
                                idx === safePeriodIdx
                                  ? { ...sec, periodTitle: e.target.value }
                                  : sec
                              ),
                            }))
                          }
                          className="w-full rounded border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-blue-950 mb-1">
                          Trọng tâm nội dung Tiết {currentPeriod.periodNumber}
                        </label>
                        <input
                          type="text"
                          value={currentPeriod.mainFocus}
                          onChange={(e) =>
                            setLessonPlan((p) => ({
                              ...p,
                              periodPlans: p.periodPlans?.map((sec, idx) =>
                                idx === safePeriodIdx ? { ...sec, mainFocus: e.target.value } : sec
                              ),
                            }))
                          }
                          className="w-full rounded border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {editableActivities.map((act, aIdx) => (
                    <div key={act.id} className="rounded-xl border border-slate-300 p-3.5 space-y-2.5">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={act.title}
                          onChange={(e) =>
                            updateEditableActivity(aIdx, (a) => ({ ...a, title: e.target.value }))
                          }
                          className="md:col-span-6 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                        />
                        <div className="md:col-span-2 flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            value={act.durationMinutes}
                            onChange={(e) =>
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                durationMinutes: Number(e.target.value) || 5,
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
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                hasDigitalIntegration: e.target.checked,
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
                            updateEditableActivity(aIdx, (a) => ({
                              ...a,
                              digitalCompetencyTag: e.target.value,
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
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                objectives: e.target.value,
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
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                content: e.target.value,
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
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                products: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-slate-300 p-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {(lessonPlan.lessonPlanType === 'inclusive_education' || act.inclusiveSupport) && (
                        <div>
                          <label className="block text-[11px] font-bold text-teal-800">
                            Điều chỉnh / Hỗ trợ HS khuyết tật (Giáo dục hòa nhập)
                          </label>
                          <textarea
                            rows={2}
                            value={act.inclusiveSupport || ''}
                            onChange={(e) =>
                              updateEditableActivity(aIdx, (a) => ({
                                ...a,
                                inclusiveSupport: e.target.value,
                              }))
                            }
                            className="w-full rounded border border-teal-200 bg-teal-50/40 p-1.5 text-xs"
                          />
                        </div>
                      )}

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
                            <label className="block text-[11px] font-semibold text-slate-600">
                              {label}
                            </label>
                            <textarea
                              rows={2}
                              value={act.organization[key]}
                              onChange={(e) =>
                                updateEditableActivity(aIdx, (a) => ({
                                  ...a,
                                  organization: { ...a.organization, [key]: e.target.value },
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
              );
            })()}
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
