import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
  resolveTeacherApiKeyPool,
} from './gemini';
import {
  DEFAULT_BOOK_SERIES_KNTT,
  DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  DEFAULT_TUTORING_PERIODS_PER_SESSION,
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  INCLUSIVE_DISABILITY_META,
  LESSON_ACTIVITY_META,
  MAX_LESSON_PERIODS,
  MAX_TUTORING_SESSIONS,
  createStarterTutoringCollection,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getKnttSubjectCurriculumRules,
  getSubjectDigitalToolProfile,
  getSubjectNotationRules,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  normalizeTutoringCollection,
  parsePpctItemsFromText,
  type DigitalIntegrationLevel,
  type DigitalScopeMode,
  type EducationLevel,
  type InclusiveDisabilityType,
  type LessonActivityType,
  type LessonPeriodSection,
  type LessonPlan5512Document,
  type LessonPlanType,
  type PpctLessonItem,
  type TutoringCollectionDocument,
  type TutoringPeriodPlan,
  type TutoringSessionDocument,
} from './lessonPlan5512';

const ACTIVITY_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'orderNumber',
    'activityType',
    'title',
    'durationMinutes',
    'hasDigitalIntegration',
    'digitalCompetencyTag',
    'objectives',
    'content',
    'products',
    'organization',
  ],
  properties: {
    orderNumber: { type: Type.INTEGER },
    activityType: { type: Type.STRING },
    title: { type: Type.STRING },
    durationMinutes: { type: Type.INTEGER },
    hasDigitalIntegration: { type: Type.BOOLEAN },
    digitalCompetencyTag: { type: Type.STRING },
    objectives: { type: Type.STRING },
    content: { type: Type.STRING },
    products: { type: Type.STRING },
    inclusiveSupport: { type: Type.STRING },
    organization: {
      type: Type.OBJECT,
      required: ['transfer', 'execution', 'reporting', 'conclusion'],
      properties: {
        transfer: { type: Type.STRING },
        execution: { type: Type.STRING },
        reporting: { type: Type.STRING },
        conclusion: { type: Type.STRING },
      },
    },
  },
};

const PERIOD_SECTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'periodNumber',
    'periodTitle',
    'mainFocus',
    'durationMinutes',
    'hasDigitalIntegration',
    'digitalCompetencyTag',
    'activities',
  ],
  properties: {
    periodNumber: { type: Type.INTEGER },
    periodTitle: { type: Type.STRING },
    mainFocus: { type: Type.STRING },
    durationMinutes: { type: Type.INTEGER },
    hasDigitalIntegration: { type: Type.BOOLEAN },
    digitalCompetencyTag: { type: Type.STRING },
    activities: {
      type: Type.ARRAY,
      items: ACTIVITY_SCHEMA,
    },
  },
};

const OBJECTIVES_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'knowledge',
    'generalCompetencies',
    'subjectCompetencies',
    'digitalCompetencies',
    'qualities',
  ],
  properties: {
    knowledge: { type: Type.ARRAY, items: { type: Type.STRING } },
    generalCompetencies: { type: Type.ARRAY, items: { type: Type.STRING } },
    subjectCompetencies: { type: Type.ARRAY, items: { type: Type.STRING } },
    digitalCompetencies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'domainName', 'manifestation', 'activityRef'],
        properties: {
          code: { type: Type.STRING },
          domainName: { type: Type.STRING },
          manifestation: { type: Type.STRING },
          activityRef: { type: Type.STRING },
        },
      },
    },
    qualities: { type: Type.ARRAY, items: { type: Type.STRING } },
    inclusiveObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
};

const EQUIPMENT_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['teacherTraditional', 'teacherDigital', 'studentTraditional', 'studentDigital'],
  properties: {
    teacherTraditional: { type: Type.ARRAY, items: { type: Type.STRING } },
    teacherDigital: { type: Type.ARRAY, items: { type: Type.STRING } },
    studentTraditional: { type: Type.ARRAY, items: { type: Type.STRING } },
    studentDigital: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
};

const APPENDICES_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    required: ['title', 'purpose', 'columns', 'rows', 'bodyText'],
    properties: {
      title: { type: Type.STRING },
      purpose: { type: Type.STRING },
      columns: { type: Type.ARRAY, items: { type: Type.STRING } },
      rows: {
        type: Type.ARRAY,
        items: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      bodyText: { type: Type.STRING },
    },
  },
};

const LESSON_PLAN_5512_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'title',
    'educationLevel',
    'subject',
    'grade',
    'periods',
    'objectives',
    'equipmentAndMaterials',
    'activities',
    'appendices',
    'homework',
  ],
  properties: {
    title: { type: Type.STRING },
    curriculumBranch: { type: Type.STRING },
    knttAlignmentNote: { type: Type.STRING },
    educationLevel: { type: Type.STRING },
    subject: { type: Type.STRING },
    grade: { type: Type.INTEGER },
    periods: { type: Type.INTEGER },
    durationText: { type: Type.STRING },
    objectives: OBJECTIVES_SCHEMA,
    equipmentAndMaterials: EQUIPMENT_SCHEMA,
    activities: {
      type: Type.ARRAY,
      items: ACTIVITY_SCHEMA,
    },
    periodPlans: {
      type: Type.ARRAY,
      items: PERIOD_SECTION_SCHEMA,
    },
    appendices: APPENDICES_SCHEMA,
    homework: { type: Type.STRING },
  },
};

export interface LessonPeriodOutlineItem {
  periodNumber: number;
  periodTitle: string;
  mainFocus: string;
}

const LESSON_PLAN_OUTLINE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'title',
    'knttAlignmentNote',
    'educationLevel',
    'subject',
    'grade',
    'periods',
    'objectives',
    'equipmentAndMaterials',
    'periodOutlines',
    'appendices',
    'homework',
  ],
  properties: {
    title: { type: Type.STRING },
    curriculumBranch: { type: Type.STRING },
    knttAlignmentNote: { type: Type.STRING },
    educationLevel: { type: Type.STRING },
    subject: { type: Type.STRING },
    grade: { type: Type.INTEGER },
    periods: { type: Type.INTEGER },
    durationText: { type: Type.STRING },
    objectives: OBJECTIVES_SCHEMA,
    equipmentAndMaterials: EQUIPMENT_SCHEMA,
    periodOutlines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['periodNumber', 'periodTitle', 'mainFocus'],
        properties: {
          periodNumber: { type: Type.INTEGER },
          periodTitle: { type: Type.STRING },
          mainFocus: { type: Type.STRING },
        },
      },
    },
    appendices: APPENDICES_SCHEMA,
    homework: { type: Type.STRING },
  },
};

const LESSON_PERIOD_BATCH_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['periodPlans'],
  properties: {
    periodPlans: {
      type: Type.ARRAY,
      items: PERIOD_SECTION_SCHEMA,
    },
  },
};

export interface GenerateLessonPlan5512Input {
  promptText: string;
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  lessonTitle?: string;
  periods?: number;
  lessonPlanType?: LessonPlanType;
  localRegionNote?: string;
  ppctLessonLabel?: string;
  inclusiveDisabilities?: InclusiveDisabilityType[];
  inclusiveNote?: string;
  digitalLevel?: DigitalIntegrationLevel;
  digitalScope?: DigitalScopeMode;
  digitalPeriodNumbers?: number[];
  digitalPeriodActivities?: Record<number, LessonActivityType[]>;
  digitalActivities?: LessonActivityType[];
  schoolName?: string;
  departmentName?: string;
  teacherName?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}

interface ResolvedLessonGenerationContext {
  grade: number;
  educationLevel: EducationLevel;
  subject: string;
  periods: number;
  lessonPlanType: LessonPlanType;
  localRegionNote: string;
  ppctLessonLabel: string;
  inclusiveDisabilities: InclusiveDisabilityType[];
  inclusiveNote: string;
  digitalLevel: DigitalIntegrationLevel;
  digitalScope: DigitalScopeMode;
  digitalPeriodNumbers: number[];
  digitalPeriodActivities: Record<number, LessonActivityType[]>;
  selectedDigitalActivities: LessonActivityType[];
  lessonTitle: string;
  lvlCode: string;
  toolProfile: ReturnType<typeof getSubjectDigitalToolProfile>;
  knttRules: string;
  subjectNotationRules: string;
  inclusiveRules: string;
  interdisciplinaryNote: string;
  ttDomainsText: string;
}

function resolveLessonGenerationContext(
  params: GenerateLessonPlan5512Input
): ResolvedLessonGenerationContext {
  const hints = extractLessonPlanHintsFromPrompt(params.promptText, {
    educationLevel: params.educationLevel,
    grade: params.grade,
    subject: params.subject,
    periods: params.periods,
    lessonPlanType: params.lessonPlanType,
    digitalLevel: params.digitalLevel,
  });

  const grade =
    params.grade && params.grade >= 6 && params.grade <= 12
      ? Math.round(params.grade)
      : hints.grade;
  const educationLevel: EducationLevel =
    params.educationLevel || inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(
    params.subject || hints.subject,
    educationLevel,
    params.promptText
  );
  const rawPeriods = Number(params.periods);
  const periods =
    Number.isFinite(rawPeriods) && rawPeriods >= 1 && rawPeriods <= MAX_LESSON_PERIODS
      ? Math.round(rawPeriods)
      : hints.periods;

  const lessonPlanType: LessonPlanType = params.lessonPlanType || hints.lessonPlanType;
  const validDisabilitySet = new Set(INCLUSIVE_DISABILITY_META.map((m) => m.type));
  const rawDisabilities =
    lessonPlanType === 'inclusive_education'
      ? Array.isArray(params.inclusiveDisabilities) && params.inclusiveDisabilities.length > 0
        ? params.inclusiveDisabilities.filter((d) => validDisabilitySet.has(d))
        : hints.inclusiveDisabilities.length > 0
        ? hints.inclusiveDisabilities
        : (['tri_tue'] as InclusiveDisabilityType[])
      : [];
  const inclusiveNote =
    lessonPlanType === 'inclusive_education' ? (params.inclusiveNote || '').trim() : '';

  const digitalLevel: DigitalIntegrationLevel =
    params.digitalLevel || hints.digitalLevel;

  const validActSet = new Set<LessonActivityType>([
    'khoi_dong',
    'hinh_thanh_kien_thuc',
    'luyen_tap',
    'van_dung',
  ]);
  const selectedDigitalActivities: LessonActivityType[] = Array.isArray(params.digitalActivities)
    ? params.digitalActivities.filter((a) => validActSet.has(a))
    : hints.digitalActivities && hints.digitalActivities.length > 0
    ? hints.digitalActivities
    : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES];

  const digitalPeriodNumbers = Array.isArray(params.digitalPeriodNumbers)
    ? Array.from(
        new Set(
          params.digitalPeriodNumbers
            .map((n) => Math.round(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= periods)
        )
      ).sort((a, b) => a - b)
    : selectedDigitalActivities.length === 0
    ? []
    : Array.from({ length: periods }, (_, i) => i + 1);

  const digitalPeriodActivities: Record<number, LessonActivityType[]> = {};
  if (params.digitalPeriodActivities && typeof params.digitalPeriodActivities === 'object') {
    for (const [k, v] of Object.entries(params.digitalPeriodActivities)) {
      const pNum = Math.round(Number(k));
      if (!Number.isFinite(pNum) || pNum < 1 || pNum > periods || !Array.isArray(v)) continue;
      digitalPeriodActivities[pNum] = v.filter((a) => validActSet.has(a));
    }
  }

  let digitalScope: DigitalScopeMode = params.digitalScope || 'whole_lesson';
  if (
    digitalPeriodNumbers.length === 0 ||
    (selectedDigitalActivities.length === 0 && Object.keys(digitalPeriodActivities).length === 0)
  ) {
    digitalScope = 'none';
  } else if (periods >= 2 && digitalPeriodNumbers.length < periods) {
    digitalScope = 'per_period';
  }

  const lessonTitle =
    (params.lessonTitle || '').trim() ||
    hints.lessonTitle ||
    `Bài dạy môn ${subject} lớp ${grade}`;

  const localRegionNote =
    lessonPlanType === 'local_education' ? (params.localRegionNote || '').trim() : '';
  const ppctLessonLabel = (params.ppctLessonLabel || '').trim();
  const lvlCode = getDigitalLevelSuffixForGrade(grade);
  const toolProfile = getSubjectDigitalToolProfile(subject, grade);
  const knttRules = getKnttSubjectCurriculumRules(
    subject,
    grade,
    lessonPlanType,
    localRegionNote
  );
  const subjectNotationRules = getSubjectNotationRules(subject);

  const inclusiveRules =
    lessonPlanType === 'inclusive_education'
      ? `CHẾ ĐỘ GIÁO DỤC HÒA NHẬP (CÓ HỌC SINH KHUYẾT TẬT TRONG LỚP):
- Dạng khuyết tật của HS: ${INCLUSIVE_DISABILITY_META.filter((m) => rawDisabilities.includes(m.type))
          .map((m) => m.label)
          .join(', ')}.
${inclusiveNote ? `- Lưu ý cụ thể từ giáo viên: ${inclusiveNote}\n` : ''}- Hướng dẫn điều chỉnh bắt buộc trong giáo án:
${INCLUSIVE_DISABILITY_META.filter((m) => rawDisabilities.includes(m.type))
  .map(
    (m) =>
      `  + [${m.label}] Mục tiêu: ${m.objectiveAdjustment} | Học liệu: ${m.materialSupport} | Tổ chức lớp: ${m.classroomAdjustment}`
  )
  .join('\n')}
- BẮT BUỘC:
  1) Trong "objectives.inclusiveObjectives": ghi rõ 2–3 mục tiêu vừa sức dành riêng cho HS khuyết tật.
  2) Trong "equipmentAndMaterials": bổ sung học liệu trực quan/công cụ hỗ trợ chuyên biệt.
  3) Ngay trong TỪNG hoạt động (trường "inclusiveSupport" và lồng khéo léo trong bước tổ chức): mô tả rõ giáo viên điều chỉnh nhiệm vụ, ghép đôi bạn hỗ trợ, giao sản phẩm vừa sức mà KHÔNG tách rời tiến trình học tập chung của cả lớp.`
      : '';

  const interdisciplinaryNote =
    subject === 'Khoa học tự nhiên (KHTN)'
      ? `ĐẶC THÙ MÔN KHTN CẤP THCS: Ghi rõ mạch kiến thức/phân môn trong trường "curriculumBranch" (Chất và sự biến đổi [Hóa học], Năng lượng và sự biến đổi [Vật lí], Vật sống [Sinh học], Trái Đất và bầu trời).`
      : subject === 'Lịch sử và Địa lí'
      ? `ĐẶC THÙ MÔN LỊCH SỬ VÀ ĐỊA LÍ CẤP THCS: Ghi rõ phân môn trong "curriculumBranch" (Phân môn Lịch sử hoặc Phân môn Địa lí hoặc Tích hợp liên môn).`
      : lessonPlanType === 'local_education'
      ? `ĐẶC THÙ GIÁO DỤC ĐỊA PHƯƠNG: Lồng ghép thiết thực ngữ liệu, số liệu thực tế địa phương (${localRegionNote || 'Tỉnh/Thành phố'}), di tích văn hóa – lịch sử, làng nghề hoặc vấn đề môi trường/kinh tế – xã hội địa phương.`
      : lessonPlanType === 'specialized_topic'
      ? `ĐẶC THÙ CHUYÊN ĐỀ HỌC TẬP: Nhấn mạnh tính khám phá, thực hành, mô hình hóa, báo cáo dự án/bài toán chuyên đề trong "curriculumBranch" và từng hoạt động.`
      : '';

  const ttDomainsText = DIGITAL_COMPETENCY_DOMAINS_TT02_2025.map(
    (d) =>
      `${d.domainNumber}. ${d.domainName}: ${d.subCodes
        .map((s) => `${s.code}.${lvlCode}a (${s.title})`)
        .join('; ')}`
  ).join('\n');

  return {
    grade,
    educationLevel,
    subject,
    periods,
    lessonPlanType,
    localRegionNote,
    ppctLessonLabel,
    inclusiveDisabilities: rawDisabilities,
    inclusiveNote,
    digitalLevel,
    digitalScope,
    digitalPeriodNumbers,
    digitalPeriodActivities,
    selectedDigitalActivities,
    lessonTitle,
    lvlCode,
    toolProfile,
    knttRules,
    subjectNotationRules,
    inclusiveRules,
    interdisciplinaryNote,
    ttDomainsText,
  };
}

function buildAllowedActsSpecForPeriod(
  ctx: ResolvedLessonGenerationContext,
  periodNum: number
): LessonActivityType[] {
  if (ctx.digitalScope === 'none' || !ctx.digitalPeriodNumbers.includes(periodNum)) {
    return [];
  }
  const override = ctx.digitalPeriodActivities[periodNum];
  if (Array.isArray(override)) return override;
  return ctx.selectedDigitalActivities;
}

function buildDigitalInstructionBlock(
  ctx: ResolvedLessonGenerationContext,
  targetPeriods: number[]
): string {
  if (ctx.digitalScope === 'none' || ctx.digitalPeriodNumbers.length === 0) {
    return `CHẾ ĐỘ DẠY HỌC TRỰC TIẾP 100% (KHÔNG TÍCH HỢP NĂNG LỰC SỐ):
- TẤT CẢ các hoạt động của mọi tiết đặt "hasDigitalIntegration": false, "digitalCompetencyTag": "", và "objectives.digitalCompetencies": [].
- Không chèn phần mềm hay nền tảng số; tập trung hoàn toàn bài giảng trực tiếp, phiếu học tập giấy, thí nghiệm/bảng viết và tương tác lớp học.`;
  }

  const perPeriodRules = targetPeriods
    .map((pNum) => {
      const allowed = buildAllowedActsSpecForPeriod(ctx, pNum);
      if (allowed.length === 0) {
        return `- Tiết ${pNum}: [DẠY HỌC TRỰC TIẾP 100% — KHÔNG TÍCH HỢP SỐ] -> Cả 4 hoạt động đặt "hasDigitalIntegration": false, "digitalCompetencyTag": "".`;
      }
      const allowedLabels = allowed
        .map((t) => LESSON_ACTIVITY_META.find((m) => m.type === t)?.shortLabel || t)
        .join(', ');
      return ctx.digitalScope === 'whole_lesson' && ctx.periods >= 2 && ctx.digitalLevel === 'co_ban'
        ? `- Tiết ${pNum}: Thuộc phạm vi "Cả bài" -> Chọn lọc nhẹ nhàng ĐÚNG 1 điểm chạm số thiết thực nhất trong số (${allowedLabels}); các hoạt động còn lại dạy trực tiếp ("hasDigitalIntegration": false).`
        : `- Tiết ${pNum}: CHỈ lồng ghép số tại (${allowedLabels}) ("hasDigitalIntegration": true, gắn mã TT 02/2025); các hoạt động khác đặt "hasDigitalIntegration": false, dạy trực tiếp bình thường.`;
    })
    .join('\n');

  const depthDesc =
    ctx.digitalLevel === 'chuyen_sau'
      ? `Mức RÕ NÉT / CHUYÊN SÂU tại các tiết/hoạt động được chọn (kèm tiêu chí đánh giá sản phẩm số ở Phụ lục).`
      : `Mức NHẸ NHÀNG, TỰ NHIÊN (1 điểm chạm ngắn ~5–8 phút trong tiết được chọn, tuyệt đối không biến giờ học thành tiết Tin học hay nhồi nhét mọi hoạt động đều dùng công nghệ).`;

  return `TÍCH HỢP NĂNG LỰC SỐ LINH HOẠT (${depthDesc}):
${perPeriodRules}
- Ghi "activityRef" trong "objectives.digitalCompetencies" rõ theo dạng "${
    ctx.periods >= 2 ? 'Tiết X - Hoạt động Y' : 'Hoạt động Y'
  }" để khớp chính xác vị trí tích hợp.`;
}

function buildCoreSystemPreamble(ctx: ResolvedLessonGenerationContext): string {
  return `Bạn là Chuyên gia Giáo dục Phổ thông và Phương pháp dạy học bộ môn ${ctx.subject} của Bộ GD&ĐT Việt Nam, am hiểu sâu sắc:
1) Công văn số 5512/BGDĐT-GDTrH về xây dựng Kế hoạch bài dạy trọn vẹn trên lớp.
2) Thông tư số 02/2025/TT-BGDĐT (Khung năng lực số; lớp ${ctx.grade} cấp ${ctx.educationLevel} dùng hậu tố \`${ctx.lvlCode}\`).
3) Bộ SGK **${DEFAULT_BOOK_SERIES_KNTT}** cho cấp ${ctx.educationLevel}, lớp ${ctx.grade}, môn ${ctx.subject}.

QUY TẮC TUYỆT ĐỐI VỀ CHƯƠNG TRÌNH & SÁCH GIÁO KHOA KẾT NỐI TRI THỨC:
${ctx.knttRules}
- Nếu tên bài giáo viên nhập vào có sai lệch nhỏ so với tên chính thức trong SGK Kết nối tri thức với cuộc sống: tự động căn khớp đúng tên bài/mạch kiến thức KNTT và ghi chú ngắn gọn, lịch sự vào trường "knttAlignmentNote" (VD: "Đã căn khớp theo bài 'Khảo sát sự biến thiên và vẽ đồ thị của một số hàm số' – SGK Toán 12 KNTT"). Nếu đã khớp, ghi ngắn xác nhận phạm vi SGK KNTT.

NGUYÊN TẮC SƯ PHẠM TRÊN LỚP:
- Giáo án phải là một kế hoạch dạy học thực tế, trọn vẹn trên lớp với **kiến thức và năng lực đặc thù môn ${ctx.subject} làm trung tâm**.
- Mục II liệt kê thiết bị/học liệu truyền thống đầy đủ trước; phần học liệu số chỉ ghi công cụ thực sự dùng ở hoạt động đã chọn.
${ctx.interdisciplinaryNote}
${ctx.inclusiveRules}

BẢNG THAM CHIẾU KHUNG NĂNG LỰC SỐ (CHỈ DÙNG TẠI TIẾT/HOẠT ĐỘNG CÓ TÍCH HỢP):
${ctx.ttDomainsText}

GỢI Ý CÔNG CỤ SỐ ĐẶC THÙ MÔN ${ctx.subject.toUpperCase()}:
- ${ctx.toolProfile.digitalTools.join('; ')}.

${ctx.subjectNotationRules}
QUY TẮC JSON CHO CÔNG THỨC: Trong chuỗi JSON, BẮT BUỘC escape mọi dấu gạch chéo ngược thành hai dấu \`\\\\\` (VD \`$\\\\frac{1}{2}$\`, \`$\\\\ce{2H2 + O2 -> 2H2O}$\`, \`$\\\\vec{F}$\`, \`$\\\\tau_1$\`, \`$\\\\rho_0$\`, \`$\\\\rightarrow$\`, \`$\\\\rightleftharpoons$\`) để tuyệt đối không làm gãy JSON hoặc mất kí tự lệnh LaTeX. Không bọc markdown quanh JSON.`;
}

function buildUserContextHeader(
  ctx: ResolvedLessonGenerationContext,
  params: GenerateLessonPlan5512Input
): string {
  return [
    `- Mô tả / Yêu cầu của giáo viên: ${params.promptText.trim() || `Soạn kế hoạch bài dạy môn ${ctx.subject} lớp ${ctx.grade}, bài "${ctx.lessonTitle}", thời lượng ${ctx.periods} tiết (${ctx.periods * 45} phút).`}`,
    `- Bộ SGK chuẩn: ${DEFAULT_BOOK_SERIES_KNTT}`,
    `- Loại kế hoạch bài dạy: ${
      ctx.lessonPlanType === 'local_education'
        ? `Giáo dục địa phương${ctx.localRegionNote ? ` (${ctx.localRegionNote})` : ''}`
        : ctx.lessonPlanType === 'specialized_topic'
        ? 'Chuyên đề học tập'
        : ctx.lessonPlanType === 'inclusive_education'
        ? 'Giáo dục hòa nhập (có HS khuyết tật)'
        : 'Bài học chuẩn'
    }`,
    ctx.ppctLessonLabel ? `- Vị trí bài trong PPCT: ${ctx.ppctLessonLabel}` : '',
    `- Cấp học: ${ctx.educationLevel} · Khối lớp: ${ctx.grade} · Môn: ${ctx.subject}`,
    `- Tên bài dạy / Chủ đề: ${ctx.lessonTitle}`,
    `- Tổng thời lượng: ${ctx.periods} tiết (${ctx.periods * 45} phút)`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateLessonPlanOutlineWithGemini(
  params: GenerateLessonPlan5512Input
): Promise<{
  outlinePlan: Partial<LessonPlan5512Document>;
  periodOutlines: LessonPeriodOutlineItem[];
  modelUsed: string;
}> {
  const ctx = resolveLessonGenerationContext(params);
  const allPeriodNums = Array.from({ length: ctx.periods }, (_, i) => i + 1);
  const systemInstruction = `${buildCoreSystemPreamble(ctx)}

NHIỆM VỤ LẦN NÀY (GIAI ĐOẠN 1/2 — LẬP KHUNG MỤC TIÊU & PHÂN PHỐI MẠCH ${ctx.periods} TIẾT):
- Xác định chuẩn xác "title" & "knttAlignmentNote" bám sát SGK Kết nối tri thức lớp ${ctx.grade}.
- Soạn đầy đủ Phần I (Mục tiêu kiến thức, năng lực chung, năng lực đặc thù, năng lực số chọn lọc, phẩm chất${
    ctx.lessonPlanType === 'inclusive_education' ? ', và "inclusiveObjectives"' : ''
  }), Phần II (Thiết bị & học liệu), Phần IV (Phụ lục Phiếu học tập phục vụ trực tiếp bài dạy), và Hướng dẫn tự học ("homework").
- Thiết kế "periodOutlines" gồm ĐÚNG ${ctx.periods} mục theo thứ tự Tiết 1 .. Tiết ${ctx.periods}, phân bổ mạch kiến thức hợp lí theo đúng SGK Kết nối tri thức để các bước tiếp theo soạn chi tiết từng tiết KHÔNG bị trùng lặp hay cụt ý ở các tiết cuối.
${buildDigitalInstructionBlock(ctx, allPeriodNums)}`;

  const userPrompt = `LẬP KHUNG KẾ HOẠCH BÀI DẠY CHUẨN CV 5512 (SGK KẾT NỐI TRI THỨC · ${ctx.periods} TIẾT):\n${buildUserContextHeader(ctx, params)}`;

  const { data, modelUsed } = await generateStructuredJsonWithFallback<
    Partial<LessonPlan5512Document> & { periodOutlines?: LessonPeriodOutlineItem[] }
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: LESSON_PLAN_OUTLINE_SCHEMA,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.25,
    maxOutputTokens: 8192,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 42_000,
    overloadRetryDelayMs: 0,
  });

  const rawOutlines = Array.isArray(data.periodOutlines) ? data.periodOutlines : [];
  const periodOutlines: LessonPeriodOutlineItem[] = allPeriodNums.map((pNum) => {
    const found = rawOutlines.find((o) => Number(o?.periodNumber) === pNum) || rawOutlines[pNum - 1];
    return {
      periodNumber: pNum,
      periodTitle: (found?.periodTitle || `Tiết ${pNum}: ${data.title || ctx.lessonTitle}`).trim(),
      mainFocus: (
        found?.mainFocus ||
        `Triển khai mạch kiến thức tiết ${pNum}/${ctx.periods} theo SGK Kết nối tri thức.`
      ).trim(),
    };
  });

  return {
    outlinePlan: {
      ...data,
      schoolName: params.schoolName?.trim() || data.schoolName,
      departmentName: params.departmentName?.trim() || data.departmentName,
      teacherName: params.teacherName?.trim() || data.teacherName,
      educationLevel: ctx.educationLevel,
      subject: ctx.subject,
      grade: ctx.grade,
      periods: ctx.periods,
      lessonPlanType: ctx.lessonPlanType,
      ...(ctx.localRegionNote ? { localRegionNote: ctx.localRegionNote } : {}),
      ...(ctx.ppctLessonLabel ? { ppctLessonLabel: ctx.ppctLessonLabel } : {}),
      inclusiveDisabilities: ctx.inclusiveDisabilities,
      inclusiveNote: ctx.inclusiveNote,
      digitalLevel: ctx.digitalLevel,
      digitalScope: ctx.digitalScope,
      digitalPeriodNumbers: ctx.digitalPeriodNumbers,
      digitalPeriodActivities: ctx.digitalPeriodActivities,
      digitalActivities: ctx.selectedDigitalActivities,
      promptText: params.promptText,
      bookSeries: DEFAULT_BOOK_SERIES_KNTT,
    },
    periodOutlines,
    modelUsed,
  };
}

export async function generateLessonPlanPeriodBatchWithGemini(
  params: GenerateLessonPlan5512Input & {
    outlinePlan: Partial<LessonPlan5512Document>;
    periodOutlines: LessonPeriodOutlineItem[];
    startPeriod: number;
    endPeriod: number;
  }
): Promise<{ periodPlans: LessonPeriodSection[]; modelUsed: string }> {
  const ctx = resolveLessonGenerationContext(params);
  const start = Math.max(1, Math.min(ctx.periods, Math.round(params.startPeriod)));
  const end = Math.max(start, Math.min(ctx.periods, Math.round(params.endPeriod)));
  const targetPeriods = Array.from({ length: end - start + 1 }, (_, idx) => start + idx);

  const outlinesSummary = params.periodOutlines
    .map((o) => `- Tiết ${o.periodNumber}: ${o.periodTitle} — Trọng tâm: ${o.mainFocus}`)
    .join('\n');
  const targetOutlines = params.periodOutlines
    .filter((o) => o.periodNumber >= start && o.periodNumber <= end)
    .map((o) => `* Tiết ${o.periodNumber} (45 phút): "${o.periodTitle}" -> Mạch kiến thức: ${o.mainFocus}`)
    .join('\n');

  const systemInstruction = `${buildCoreSystemPreamble(ctx)}

NHIỆM VỤ LẦN NÀY (SOẠN CHI TIẾT ĐỢT TIẾT ${start}–${end}/${ctx.periods}):
- Đây là đợt soạn chi tiết cho **Tiết ${start} đến Tiết ${end}** trong tổng số ${ctx.periods} tiết. Hãy đầu tư độ sâu chi tiết ĐẦY ĐỦ NHƯ NHAU cho mọi tiết (tuyệt đối KHÔNG rút gọn hay cụt ý ở các tiết cuối).
- MỖI TIẾT (durationMinutes = 45 phút) BẮT BUỘC có ĐỦ 4 hoạt động đúng thứ tự chuẩn CV 5512:
  1. "khoi_dong" (~5 phút)
  2. "hinh_thanh_kien_thuc" (~18 phút)
  3. "luyen_tap" (~14 phút)
  4. "van_dung" (~8 phút)
  (Tổng thời lượng 4 hoạt động trong 1 tiết = ĐÚNG 45 phút).
- Trong MỖI hoạt động, ghi đầy đủ, cụ thể, thực tế trên lớp: "objectives", "content" (ví dụ/bài tập cụ thể chuẩn SGK KNTT), "products",${
    ctx.lessonPlanType === 'inclusive_education' ? ' "inclusiveSupport",' : ''
  } và 4 bước "organization" ("transfer", "execution", "reporting", "conclusion").
${buildDigitalInstructionBlock(ctx, targetPeriods)}`;

  const userPrompt = [
    `SOẠN CHI TIẾT TIẾT ${start}–${end} TRONG TỔNG ${ctx.periods} TIẾT:`,
    buildUserContextHeader(ctx, params),
    `MỤC TIÊU KIẾN THỨC CHUNG ĐÃ CHỐT:\n${(params.outlinePlan.objectives?.knowledge || [])
      .slice(0, 5)
      .map((k) => `- ${k}`)
      .join('\n')}`,
    `PHÂN PHỐI CHƯƠNG TRÌNH TOÀN BÀI (THAM CHIẾU ĐỂ TRÁNH TRÙNG Ý):\n${outlinesSummary}`,
    `NHIỆM VỤ CẦN SOẠN ĐỢT NÀY:\n${targetOutlines}`,
  ].join('\n\n');

  const { data, modelUsed } = await generateStructuredJsonWithFallback<{
    periodPlans?: LessonPeriodSection[];
  }>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: LESSON_PERIOD_BATCH_SCHEMA,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.25,
    maxOutputTokens: 12288,
    firstChunkTimeoutMs: 10_000,
    totalBudgetMs: 45_000,
  });

  const normalizedBatchDoc = normalizeLessonPlan5512({
    ...params.outlinePlan,
    periods: ctx.periods,
    lessonPlanType: ctx.lessonPlanType,
    ...(ctx.localRegionNote ? { localRegionNote: ctx.localRegionNote } : {}),
    ...(ctx.ppctLessonLabel ? { ppctLessonLabel: ctx.ppctLessonLabel } : {}),
    inclusiveDisabilities: ctx.inclusiveDisabilities,
    inclusiveNote: ctx.inclusiveNote,
    digitalLevel: ctx.digitalLevel,
    digitalScope: ctx.digitalScope,
    digitalPeriodNumbers: ctx.digitalPeriodNumbers,
    digitalPeriodActivities: ctx.digitalPeriodActivities,
    digitalActivities: ctx.selectedDigitalActivities,
    periodPlans: data.periodPlans || [],
  });

  const normalizedPeriodPlans = targetPeriods.map((pNum, idx) => {
    const found =
      normalizedBatchDoc.periodPlans?.find((p) => p.periodNumber === pNum) ||
      normalizedBatchDoc.periodPlans?.[idx];
    const outlineItem = params.periodOutlines.find((o) => o.periodNumber === pNum);
    if (found) {
      return {
        ...found,
        periodNumber: pNum,
        periodTitle: found.periodTitle || outlineItem?.periodTitle || `Tiết ${pNum}`,
        mainFocus: found.mainFocus || outlineItem?.mainFocus || '',
      };
    }
    return {
      periodNumber: pNum,
      periodTitle: outlineItem?.periodTitle || `Tiết ${pNum}: ${ctx.lessonTitle}`,
      mainFocus: outlineItem?.mainFocus || '',
      durationMinutes: 45,
      hasDigitalIntegration: false,
      digitalCompetencyTag: '',
      activities: normalizedBatchDoc.activities,
    };
  });

  return {
    periodPlans: normalizedPeriodPlans,
    modelUsed,
  };
}

export async function generateLessonPlan5512WithGemini(
  params: GenerateLessonPlan5512Input
): Promise<{ lessonPlan: LessonPlan5512Document; modelUsed: string }> {
  const ctx = resolveLessonGenerationContext(params);

  // Với bài học/chuyên đề dài >= 3 tiết, tự động tách khung + các đợt 2 tiết để mọi tiết (1..N) đều đầy đủ 4 hoạt động không bị cụt ý hay timeout
  if (ctx.periods >= 3) {
    const outlineRes = await generateLessonPlanOutlineWithGemini(params);
    const allPeriodPlans: LessonPeriodSection[] = [];
    const usedModels = new Set<string>([outlineRes.modelUsed]);

    for (let startP = 1; startP <= ctx.periods; startP += 2) {
      const endP = Math.min(ctx.periods, startP + 1);
      const batchRes = await generateLessonPlanPeriodBatchWithGemini({
        ...params,
        outlinePlan: outlineRes.outlinePlan,
        periodOutlines: outlineRes.periodOutlines,
        startPeriod: startP,
        endPeriod: endP,
      });
      allPeriodPlans.push(...batchRes.periodPlans);
      usedModels.add(batchRes.modelUsed);
    }

    const modelSummary = Array.from(usedModels).filter(Boolean).join(' / ') || 'gemini-2.5-flash';
    const finalized = normalizeLessonPlan5512({
      ...outlineRes.outlinePlan,
      periods: ctx.periods,
      periodPlans: allPeriodPlans,
      modelUsed: modelSummary,
    });
    return {
      lessonPlan: finalized,
      modelUsed: modelSummary,
    };
  }

  // Bài 1–2 tiết: sinh gọn trong 1 lượt gọi (kèm đầy đủ 4 hoạt động chuẩn CV 5512)
  const targetPeriods = Array.from({ length: ctx.periods }, (_, i) => i + 1);
  const systemInstruction = `${buildCoreSystemPreamble(ctx)}

${buildDigitalInstructionBlock(ctx, targetPeriods)}

YÊU CẦU ĐỊNH DẠNG CHUẨN CÔNG VĂN 5512:
1. Phần "III. Tiến trình dạy học":
   - Trường "activities" BẮT BUỘC có đủ 4 hoạt động đúng thứ tự ("khoi_dong", "hinh_thanh_kien_thuc", "luyen_tap", "van_dung") với tổng thời lượng = ĐÚNG ${ctx.periods * 45} phút (mỗi tiết 45 phút phân bổ khoảng 5p – 18p – 14p – 8p).
   ${
     ctx.periods === 2
       ? `- Với bài 2 tiết: BẮT BUỘC trả thêm "periodPlans" gồm 2 phần tử cho Tiết 1 (45 phút, đủ 4 hoạt động) và Tiết 2 (45 phút, đủ 4 hoạt động), chia rõ mạch nội dung giữa Tiết 1 và Tiết 2 đúng SGK Kết nối tri thức.`
       : ''
   }
2. Trong MỖI hoạt động, trình bày rõ nét: "objectives", "content", "products",${
    ctx.lessonPlanType === 'inclusive_education' ? ' "inclusiveSupport",' : ''
  } và 4 bước "organization" ("transfer", "execution", "reporting", "conclusion") thực tế trên lớp.
3. Phần "IV. Phụ lục" ("appendices"): soạn Phiếu học tập phục vụ trực tiếp bài dạy trên lớp (bảng columns & rows rõ ràng).

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO SCHEMA (không bọc markdown).`;

  const userPrompt = [
    `SOẠN GIÁO ÁN (KẾ HOẠCH BÀI DẠY) CHUẨN CÔNG VĂN 5512 (SGK KẾT NỐI TRI THỨC · ${ctx.periods} TIẾT):`,
    buildUserContextHeader(ctx, params),
    `Tùy chọn Năng lực số: ${
      ctx.digitalScope === 'none' || ctx.digitalPeriodNumbers.length === 0
        ? 'Không chọn (dạy học trực tiếp 100%)'
        : `${ctx.selectedDigitalActivities
            .map((t) => LESSON_ACTIVITY_META.find((m) => m.type === t)?.shortLabel || t)
            .join(', ')} (${ctx.digitalLevel === 'chuyen_sau' ? 'Chuyên sâu' : 'Nhẹ nhàng, tự nhiên'})`
    }`,
  ].join('\n');

  const { data: rawPlan, modelUsed } = await generateStructuredJsonWithFallback<
    Partial<LessonPlan5512Document>
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: LESSON_PLAN_5512_SCHEMA,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.25,
    maxOutputTokens: 16384,
    firstChunkTimeoutMs: 10_000,
    totalBudgetMs: 48_000,
  });

  const normalized = normalizeLessonPlan5512({
    ...rawPlan,
    schoolName: params.schoolName?.trim() || rawPlan.schoolName,
    departmentName: params.departmentName?.trim() || rawPlan.departmentName,
    teacherName: params.teacherName?.trim() || rawPlan.teacherName,
    educationLevel: ctx.educationLevel,
    subject: ctx.subject,
    grade: ctx.grade,
    periods: ctx.periods,
    lessonPlanType: ctx.lessonPlanType,
    ...(ctx.localRegionNote ? { localRegionNote: ctx.localRegionNote } : {}),
    ...(ctx.ppctLessonLabel ? { ppctLessonLabel: ctx.ppctLessonLabel } : {}),
    inclusiveDisabilities: ctx.inclusiveDisabilities,
    inclusiveNote: ctx.inclusiveNote,
    digitalLevel: ctx.digitalLevel,
    digitalScope: ctx.digitalScope,
    digitalPeriodNumbers: ctx.digitalPeriodNumbers,
    digitalPeriodActivities: ctx.digitalPeriodActivities,
    digitalActivities: ctx.selectedDigitalActivities,
    promptText: params.promptText,
    bookSeries: DEFAULT_BOOK_SERIES_KNTT,
    modelUsed,
  });

  return {
    lessonPlan: normalized,
    modelUsed,
  };
}

const PPCT_EXTRACT_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['lessons'],
  properties: {
    lessons: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['orderNumber', 'lessonLabel', 'title', 'periods'],
        properties: {
          orderNumber: { type: Type.INTEGER },
          lessonLabel: { type: Type.STRING },
          title: { type: Type.STRING },
          periods: { type: Type.INTEGER },
          weekRange: { type: Type.STRING },
          lessonPlanType: { type: Type.STRING },
        },
      },
    },
  },
};

export async function extractPpctSyllabusWithGemini(params: {
  rawText?: string;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  lessonPlanType?: LessonPlanType;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{ lessons: PpctLessonItem[]; rawSummaryText?: string; modelUsed: string }> {
  const defaultType: LessonPlanType = params.lessonPlanType || 'standard';
  const rawText = (params.rawText || '').trim();
  const hasFileData = Boolean(params.fileBase64 && params.fileMimeType);
  const heuristicLessons = rawText ? parsePpctItemsFromText(rawText, defaultType) : [];

  try {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (hasFileData && params.fileBase64 && params.fileMimeType) {
      parts.push({
        inlineData: {
          mimeType: params.fileMimeType,
          data: params.fileBase64,
        },
      });
    }
    const promptLines = [
      `PHÂN TÍCH PHÂN PHỐI CHƯƠNG TRÌNH (PPCT) / KẾ HOẠCH DẠY HỌC:`,
      `- Môn: ${params.subject || 'Chưa rõ'} · Lớp: ${params.grade || 12} (${params.educationLevel || 'THPT'})`,
      `- Loại mặc định: ${defaultType}`,
      params.fileName ? `- Tên tệp đính kèm: ${params.fileName}` : '',
      rawText ? `- NỘI DUNG VĂN BẢN PPCT:\n${rawText.slice(0, 24000)}` : '',
      `YÊU CẦU: Trích xuất ĐẦY ĐỦ, ĐÚNG THỨ TỰ danh sách từng bài học / chuyên đề / chủ đề có phân bổ số tiết cụ thể.`,
      `- "lessonLabel": VD "Bài 1", "Bài 2", "Chủ đề 3", "Chuyên đề 1"...`,
      `- "title": Tên bài học chuẩn xác, không lặp lại từ "Bài X:" hay số tiết ở cuối.`,
      `- "periods": Số nguyên từ 1 đến ${MAX_LESSON_PERIODS} (nếu bài dài 6-8 tiết giữ nguyên đúng số tiết).`,
      `- "weekRange": Ghi ngắn tuần thực hiện nếu có trong bảng (VD "Tuần 1-2").`,
      `- "lessonPlanType": "standard", "specialized_topic" (nếu là chuyên đề), hoặc "local_education" (nếu là nội dung GDĐP).`,
      `- Bỏ qua dòng tiêu đề cột bảng, tên chương đơn thuần không có tiết, hoặc dòng kiểm tra định kì nếu không phải bài dạy (trừ khi ghi rõ Tiết ôn tập).`,
    ]
      .filter(Boolean)
      .join('\n');
    parts.push({ text: promptLines });

    const { data, modelUsed } = await generateStructuredJsonWithFallback<{
      lessons?: Array<Partial<PpctLessonItem>>;
    }>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts,
      systemInstruction:
        'Bạn là Chuyên gia Chương trình GDPT 2018. Hãy trích xuất chuẩn xác danh sách bài học từ bảng Phân phối chương trình (PPCT) sang JSON hợp lệ theo schema.',
      responseSchema: PPCT_EXTRACT_SCHEMA,
      modelChain: GEMINI_MATRIX_MODEL_CHAIN,
      temperature: 0.1,
      maxOutputTokens: 8192,
      firstChunkTimeoutMs: 10_000,
      totalBudgetMs: 45_000,
    });

    const rawList = Array.isArray(data.lessons) ? data.lessons : [];
    const normalized: PpctLessonItem[] = rawList
      .filter((item) => item && (item.title || item.lessonLabel))
      .map((item, idx) => {
        const typeStr = String(item.lessonPlanType || defaultType);
        const itemType: LessonPlanType =
          typeStr === 'specialized_topic' || typeStr === 'local_education' || typeStr === 'inclusive_education'
            ? typeStr
            : defaultType;
        const p = Math.min(MAX_LESSON_PERIODS, Math.max(1, Math.round(Number(item.periods) || 2)));
        return {
          id: `ppct-${idx + 1}`,
          orderNumber: idx + 1,
          lessonLabel: String(item.lessonLabel || `Bài ${idx + 1}`).trim(),
          title: String(item.title || item.lessonLabel || `Bài ${idx + 1}`).trim(),
          periods: p,
          ...(item.weekRange ? { weekRange: String(item.weekRange).trim() } : {}),
          lessonPlanType: itemType,
          selected: true,
        };
      });

    if (normalized.length > 0) {
      return {
        lessons: normalized,
        rawSummaryText: rawText || normalized.map((l) => `${l.lessonLabel}: ${l.title} (${l.periods} tiết)`).join('\n'),
        modelUsed,
      };
    }
    if (heuristicLessons.length > 0) {
      return { lessons: heuristicLessons, rawSummaryText: rawText, modelUsed: 'parser-heuristic' };
    }
    return { lessons: [], rawSummaryText: rawText, modelUsed };
  } catch (err) {
    if (heuristicLessons.length > 0) {
      return { lessons: heuristicLessons, rawSummaryText: rawText, modelUsed: 'parser-heuristic' };
    }
    throw err;
  }
}

export interface TutoringSessionOutlineItem {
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
}

const TUTORING_OUTLINE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['title', 'knttAlignmentNote', 'tutoringGoal', 'sessionOutlines'],
  properties: {
    title: { type: Type.STRING },
    knttAlignmentNote: { type: Type.STRING },
    tutoringGoal: { type: Type.STRING },
    sessionOutlines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'sessionNumber',
          'sessionTitle',
          'curriculumStrand',
          'durationMinutes',
          'targetAudience',
          'keyTopics',
          'period1Focus',
          'period2Focus',
          'period3Focus',
        ],
        properties: {
          sessionNumber: { type: Type.INTEGER },
          sessionTitle: { type: Type.STRING },
          curriculumStrand: { type: Type.STRING },
          periodsPerSession: { type: Type.INTEGER },
          durationMinutes: { type: Type.INTEGER },
          targetAudience: { type: Type.STRING },
          keyTopics: { type: Type.STRING },
          period1Focus: { type: Type.STRING },
          period2Focus: { type: Type.STRING },
          period3Focus: { type: Type.STRING },
        },
      },
    },
  },
};

const TUTORING_EXERCISE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['orderNumber', 'level', 'prompt', 'detailedSolution'],
  properties: {
    orderNumber: { type: Type.INTEGER },
    level: { type: Type.STRING },
    topicGroup: { type: Type.STRING },
    topicMethod: { type: Type.STRING },
    prompt: { type: Type.STRING },
    detailedSolution: { type: Type.STRING },
  },
};

const TUTORING_PERIOD_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'periodNumber',
    'periodTitle',
    'periodRole',
    'focusSummary',
    'durationMinutes',
    'teacherActivity',
    'studentActivity',
    'examples',
    'exercises',
    'hasDigitalIntegration',
    'digitalCompetencyTag',
  ],
  properties: {
    periodNumber: { type: Type.INTEGER },
    periodTitle: { type: Type.STRING },
    periodRole: { type: Type.STRING },
    focusSummary: { type: Type.STRING },
    durationMinutes: { type: Type.INTEGER },
    coreKnowledge: { type: Type.ARRAY, items: { type: Type.STRING } },
    commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
    teacherActivity: { type: Type.STRING },
    studentActivity: { type: Type.STRING },
    examples: { type: Type.ARRAY, items: TUTORING_EXERCISE_SCHEMA },
    exercises: { type: Type.ARRAY, items: TUTORING_EXERCISE_SCHEMA },
    assessmentAndHomework: { type: Type.STRING },
    hasDigitalIntegration: { type: Type.BOOLEAN },
    digitalCompetencyTag: { type: Type.STRING },
    inclusiveSupport: { type: Type.STRING },
  },
};

const TUTORING_SINGLE_PERIOD_ONLY_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['period'],
  properties: {
    period: TUTORING_PERIOD_SCHEMA,
  },
};

const TUTORING_PERIOD1_WITH_META_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'curriculumStrand',
    'targetAudience',
    'hasDigitalIntegration',
    'digitalCompetencyTag',
    'knowledgeObjectives',
    'competencyObjectives',
    'qualityObjectives',
    'objectives',
    'coreKnowledgeSummary',
    'commonMistakes',
    'period',
  ],
  properties: {
    curriculumStrand: { type: Type.STRING },
    targetAudience: { type: Type.STRING },
    localContextNote: { type: Type.STRING },
    inclusiveSupport: { type: Type.STRING },
    hasDigitalIntegration: { type: Type.BOOLEAN },
    digitalCompetencyTag: { type: Type.STRING },
    knowledgeObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    competencyObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    qualityObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    coreKnowledgeSummary: { type: Type.ARRAY, items: { type: Type.STRING } },
    commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
    sessionAssessmentAndHomework: { type: Type.STRING },
    period: TUTORING_PERIOD_SCHEMA,
  },
};

const TUTORING_SESSIONS_BATCH_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['sessions'],
  properties: {
    sessions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'sessionNumber',
          'sessionTitle',
          'curriculumStrand',
          'periodsPerSession',
          'durationMinutes',
          'targetAudience',
          'hasDigitalIntegration',
          'digitalCompetencyTag',
          'knowledgeObjectives',
          'competencyObjectives',
          'qualityObjectives',
          'objectives',
          'coreKnowledgeSummary',
          'commonMistakes',
          'periods',
          'sessionAssessmentAndHomework',
          'worksheet',
        ],
        properties: {
          sessionNumber: { type: Type.INTEGER },
          sessionTitle: { type: Type.STRING },
          curriculumStrand: { type: Type.STRING },
          periodsPerSession: { type: Type.INTEGER },
          durationMinutes: { type: Type.INTEGER },
          targetAudience: { type: Type.STRING },
          hasDigitalIntegration: { type: Type.BOOLEAN },
          digitalCompetencyTag: { type: Type.STRING },
          knowledgeObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          competencyObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          qualityObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          coreKnowledgeSummary: { type: Type.ARRAY, items: { type: Type.STRING } },
          commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
          inclusiveSupport: { type: Type.STRING },
          localContextNote: { type: Type.STRING },
          periods: { type: Type.ARRAY, items: TUTORING_PERIOD_SCHEMA },
          sessionAssessmentAndHomework: { type: Type.STRING },
          worksheet: {
            type: Type.OBJECT,
            required: ['title', 'instructions'],
            properties: {
              title: { type: Type.STRING },
              instructions: { type: Type.STRING },
            },
          },
        },
      },
    },
  },
};

export interface GenerateTutoringInput extends GenerateLessonPlan5512Input {
  totalSessions?: number;
  periodsPerSession?: number;
  minutesPerSession?: number;
  tutoringGoal?: string;
}

function resolveTutoringScale(params: {
  periodsPerSession?: unknown;
  minutesPerSession?: unknown;
}): { periodsPerSession: number; minutesPerSession: number } {
  const rawPps = Number(params.periodsPerSession);
  const rawMins = Number(params.minutesPerSession);
  const periodsPerSession =
    Number.isFinite(rawPps) && rawPps >= 1 && rawPps <= 4
      ? Math.round(rawPps)
      : [45, 90, 135, 180].includes(rawMins)
      ? Math.max(1, Math.min(4, Math.round(rawMins / 45)))
      : DEFAULT_TUTORING_PERIODS_PER_SESSION;
  const minutesPerSession =
    [45, 60, 90, 120, 135, 180].includes(rawMins) && (!Number.isFinite(rawPps) || rawPps * 45 === rawMins)
      ? rawMins
      : periodsPerSession * 45;
  return { periodsPerSession, minutesPerSession };
}

export async function generateTutoringOutlineWithGemini(
  params: GenerateTutoringInput
): Promise<{
  collectionHeader: Partial<TutoringCollectionDocument>;
  sessionOutlines: TutoringSessionOutlineItem[];
  modelUsed: string;
}> {
  const totalSessions = Math.min(MAX_TUTORING_SESSIONS, Math.max(1, Math.round(Number(params.totalSessions) || 3)));
  const { periodsPerSession, minutesPerSession } = resolveTutoringScale(params);
  const ctx = resolveLessonGenerationContext({
    ...params,
    periods: totalSessions,
  });

  const periodLayoutRule =
    periodsPerSession >= 3
      ? `Mỗi buổi dạy thêm gồm ĐÚNG ${periodsPerSession} tiết (${minutesPerSession} phút), lập rõ nội dung cụ thể cho cả 3 tiết:
   + "period1Focus" (Tiết 1): Hệ thống hóa lý thuyết trọng tâm, lỗi sai cần tránh, ví dụ mẫu & bài tập cơ bản (Nhận biết – Thông hiểu).
   + "period2Focus" (Tiết 2): Phân dạng bài tập trọng tâm (tên từng dạng cụ thể), phương pháp giải & luyện tập chuyên sâu từ cơ bản đến vận dụng.
   + "period3Focus" (Tiết 3): Bài tập Vận dụng – Nâng cao / Ôn thi bám sát cấu trúc GDPT 2018, kiểm tra đánh giá cuối buổi & tự luyện.`
      : `Mỗi buổi dạy thêm gồm ${periodsPerSession} tiết (${minutesPerSession} phút): phân bổ rõ nội dung lí thuyết + phân dạng + luyện tập theo đúng từng tiết.`;

  const systemInstruction = `${buildCoreSystemPreamble(ctx)}

NHIỆM VỤ LẦN NÀY (GIAI ĐOẠN 1/2 — LẬP KHUNG KẾ HOẠCH DẠY THÊM / BỒI DƯỠNG THEO TỪNG BUỔI ${periodsPerSession} TIẾT):
- Nếu giáo viên có danh sách bài/chuyên đề/kế hoạch riêng trong mô tả, BẮT BUỘC chia tuần tự thành ĐÚNG ${totalSessions} buổi độc lập (${periodsPerSession} tiết/buổi = ${minutesPerSession} phút/buổi), không gộp sơ sài hay bỏ sót chuyên đề.
- Bám sát 100% mạch kiến thức SGK ${DEFAULT_BOOK_SERIES_KNTT}.
- ${periodLayoutRule}
- Mục tiêu dạy thêm: ${params.tutoringGoal || 'Củng cố chắc kiến thức chuẩn SGK Kết nối tri thức, phân dạng bài tập rõ ràng và rèn kĩ năng giải đề chuyên sâu.'}`;

  const userPrompt = [
    `LẬP KHUNG KẾ HOẠCH DẠY THÊM / ÔN TẬP (${totalSessions} BUỔI × ${periodsPerSession} TIẾT/BUỔI = ${minutesPerSession} PHÚT/BUỔI):`,
    buildUserContextHeader(ctx, params),
    `- Quy mô: ${totalSessions} buổi · Mỗi buổi ${periodsPerSession} tiết (${minutesPerSession} phút)`,
    `- Trọng tâm / Mục tiêu dạy thêm: ${params.tutoringGoal || 'Hệ thống hóa lí thuyết, phân dạng bài tập Cơ bản -> Thông hiểu -> Vận dụng / Ôn thi và kiểm tra cuối buổi.'}`,
  ].join('\n');

  const { data, modelUsed } = await generateStructuredJsonWithFallback<{
    title?: string;
    knttAlignmentNote?: string;
    tutoringGoal?: string;
    sessionOutlines?: TutoringSessionOutlineItem[];
  }>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: TUTORING_OUTLINE_SCHEMA,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.25,
    maxOutputTokens: 8192,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 42_000,
    overloadRetryDelayMs: 0,
  });

  const rawOutlines = Array.isArray(data.sessionOutlines) ? data.sessionOutlines : [];
  const sessionOutlines: TutoringSessionOutlineItem[] = Array.from({ length: totalSessions }, (_, idx) => {
    const sNum = idx + 1;
    const found = rawOutlines.find((o) => Number(o?.sessionNumber) === sNum) || rawOutlines[idx];
    return {
      sessionNumber: sNum,
      sessionTitle: (found?.sessionTitle || `Buổi ${sNum}: ${ctx.lessonTitle} (Phần ${sNum}/${totalSessions})`).trim(),
      curriculumStrand: (
        found?.curriculumStrand || `Mạch kiến thức trọng tâm SGK ${ctx.subject} Lớp ${ctx.grade} – Kết nối tri thức`
      ).trim(),
      periodsPerSession,
      durationMinutes: Number(found?.durationMinutes) > 0 ? Math.round(Number(found!.durationMinutes)) : minutesPerSession,
      targetAudience: (found?.targetAudience || `Học sinh lớp ${ctx.grade} học thêm củng cố và nâng cao (${periodsPerSession} tiết/buổi).`).trim(),
      keyTopics: (found?.keyTopics || `Hệ thống kiến thức và dạng bài trọng tâm Buổi ${sNum}.`).trim(),
      period1Focus: (found?.period1Focus || `Tiết 1: Hệ thống hóa lí thuyết cốt lõi, lỗi sai hay gặp và bài tập Nhận biết – Thông hiểu.`).trim(),
      period2Focus: (found?.period2Focus || `Tiết 2: Phân dạng bài tập chi tiết, phương pháp giải và luyện tập chữa bài tại lớp.`).trim(),
      period3Focus: (found?.period3Focus || `Tiết 3: Bài tập Vận dụng – Vận dụng cao / Ôn thi, kiểm tra đánh giá cuối buổi & giao nhiệm vụ.`).trim(),
    };
  });

  return {
    collectionHeader: {
      title: data.title?.trim() || `Kế hoạch Dạy thêm ${ctx.subject} Lớp ${ctx.grade} (${totalSessions} buổi × ${periodsPerSession} tiết)`,
      subject: ctx.subject,
      grade: ctx.grade,
      educationLevel: ctx.educationLevel,
      bookSeries: DEFAULT_BOOK_SERIES_KNTT,
      lessonPlanType: ctx.lessonPlanType,
      ...(ctx.localRegionNote ? { localRegionNote: ctx.localRegionNote } : {}),
      inclusiveDisabilities: ctx.inclusiveDisabilities,
      inclusiveNote: ctx.inclusiveNote,
      totalSessions,
      periodsPerSession,
      minutesPerSession,
      tutoringGoal: data.tutoringGoal?.trim() || params.tutoringGoal || 'Củng cố kiến thức và rèn kĩ năng giải bài tập.',
      schoolName: params.schoolName?.trim(),
      departmentName: params.departmentName?.trim(),
      teacherName: params.teacherName?.trim(),
      knttAlignmentNote: data.knttAlignmentNote?.trim(),
      digitalLevel: ctx.digitalLevel,
      digitalScope: ctx.digitalScope,
      digitalPeriodNumbers: ctx.digitalPeriodNumbers,
      digitalActivities: ctx.selectedDigitalActivities,
      modelUsed,
    },
    sessionOutlines,
    modelUsed,
  };
}

export async function generateTutoringSessionsBatchWithGemini(
  params: GenerateTutoringInput & {
    collectionHeader: Partial<TutoringCollectionDocument>;
    sessionOutlines: TutoringSessionOutlineItem[];
    startSession: number;
    endSession: number;
  }
): Promise<{ sessions: TutoringSessionDocument[]; modelUsed: string }> {
  const totalSessions = Math.min(
    MAX_TUTORING_SESSIONS,
    Math.max(1, Math.round(Number(params.totalSessions) || params.sessionOutlines.length || 1))
  );
  const { periodsPerSession, minutesPerSession } = resolveTutoringScale({
    periodsPerSession: params.periodsPerSession ?? params.collectionHeader.periodsPerSession,
    minutesPerSession: params.minutesPerSession ?? params.collectionHeader.minutesPerSession,
  });
  const start = Math.max(1, Math.min(totalSessions, Math.round(params.startSession)));
  const end = Math.max(start, Math.min(totalSessions, Math.round(params.endSession)));
  const targetNums = Array.from({ length: end - start + 1 }, (_, idx) => start + idx);

  const ctx = resolveLessonGenerationContext({
    ...params,
    periods: totalSessions,
  });

  const outlineList = params.sessionOutlines
    .map((o) => `- Buổi ${o.sessionNumber}: ${o.sessionTitle} (${o.keyTopics})`)
    .join('\n');
  const targetOutlines = params.sessionOutlines
    .filter((o) => o.sessionNumber >= start && o.sessionNumber <= end)
    .map(
      (o) =>
        `* Buổi ${o.sessionNumber} (${periodsPerSession} tiết = ${o.durationMinutes} phút): "${o.sessionTitle}"
  - Mạch kiến thức KNTT: ${o.curriculumStrand || o.keyTopics}
  - Phân bổ chuẩn: Tiết 1: ${o.period1Focus || 'Lý thuyết & Cơ bản'} | Tiết 2: ${o.period2Focus || 'Phân dạng & Luyện tập'} | Tiết 3: ${o.period3Focus || 'Vận dụng – Ôn thi & Đánh giá'}`
    )
    .join('\n');

  const nlsPerSessionRules = targetNums
    .map((sNum) => {
      const enabled =
        ctx.digitalScope !== 'none' &&
        (ctx.digitalPeriodNumbers.length === 0 || ctx.digitalPeriodNumbers.includes(sNum)) &&
        ctx.selectedDigitalActivities.length > 0;
      return enabled
        ? `- Buổi ${sNum}: Tích hợp nhẹ 1 điểm chạm công cụ số ("hasDigitalIntegration": true, gắn mã TT 02/2025 ví dụ "5.2.${ctx.lvlCode}a" tại tiết thực hành phù hợp, không biến buổi học thành tiết tin học).`
        : `- Buổi ${sNum}: Dạy thêm trực tiếp 100% ("hasDigitalIntegration": false, "digitalCompetencyTag": "").`;
    })
    .join('\n');

  const systemInstruction = `${buildCoreSystemPreamble(ctx)}

NHIỆM VỤ LẦN NÀY (SOẠN GIÁO ÁN DẠY THÊM CHI TIẾT — QUY MÔ ${periodsPerSession} TIẾT/BUỔI · BUỔI ${start}–${end}/${totalSessions}):
NGHIÊM CẤM VIẾT CHUNG CHUNG, SƠ SÀI HAY VIẾT GỘP! Tuyệt đối KHÔNG viết các câu như "Học sinh làm một số bài tập trong sách giáo khoa", "Giáo viên tự chọn ví dụ", "Tự tóm tắt kiến thức". Mọi lí thuyết, ví dụ và bài tập PHẢI ĐƯỢC VIẾT NGUYÊN VĂN ĐẦY ĐỦ SỐ LIỆU, CÔNG THỨC VÀ LỜI GIẢI CHI TIẾT.

Mỗi buổi dạy thêm PHẢI hoàn chỉnh theo đúng cấu trúc ${periodsPerSession} tiết (${minutesPerSession} phút):
1. THÔNG TIN & MỤC TIÊU BUỔI HỌC:
   - "curriculumStrand": Tên chủ đề / chương / mạch kiến thức khớp SGK ${ctx.subject} Lớp ${ctx.grade} (Kết nối tri thức với cuộc sống).
   - Tách rõ "knowledgeObjectives" (kiến thức), "competencyObjectives" (kĩ năng/năng lực), "qualityObjectives" (phẩm chất) và gộp đủ vào "objectives".
   - "coreKnowledgeSummary" & "commonMistakes": Công thức/định lí trọng tâm + tối thiểu 2–3 sai lầm học sinh hay mắc phải.
2. CHI TIẾT TỪNG TIẾT TRONG BUỔI ("periods" có ĐÚNG ${periodsPerSession} phần tử ứng với Tiết 1..Tiết ${periodsPerSession}):
   - **Tiết 1 (periodNumber: 1, periodRole: "theory_basic", 45 phút) — Hệ thống hóa lý thuyết trọng tâm & Dạng bài cơ bản:**
     + Tóm tắt kiến thức cốt lõi ("coreKnowledge"), chỉ rõ sai lầm hay gặp ("commonMistakes").
     + Soạn rõ hoạt động giáo viên ("teacherActivity") và học sinh ("studentActivity").
     + BẮT BUỘC có **2 Ví dụ mẫu minh họa từng bước** ("examples", mỗi ví dụ có "prompt" đầy đủ + "detailedSolution" súc tích từng bước) và **2–3 bài tập khởi động/củng cố** mức "Cơ bản" hoặc "Củng cố" ("exercises", mỗi bài ĐỀU CÓ "prompt" + "detailedSolution" rõ ràng).
   - **Tiết 2 (periodNumber: 2, periodRole: "problem_types_practice", 45 phút) — Phân dạng bài tập & Luyện tập chuyên sâu:**
     + Tổ chức thành **2–3 Dạng bài tập cụ thể**: điền tên dạng vào "topicGroup" (VD: "Dạng 1: Xét tính đơn điệu và tìm cực trị hàm bậc ba") và phương pháp giải chi tiết vào "topicMethod" trên các phần tử của "examples[]" và "exercises[]"!
     + BẮT BUỘC có **2 Ví dụ minh họa** ("examples", gắn "topicGroup" + "topicMethod") và **3–4 Bài tập rèn luyện tại lớp** ("exercises", trải đều mức "Cơ bản" & "Củng cố", gắn đúng "topicGroup" + "topicMethod", MỖI BÀI ĐỀU CÓ đáp án và "detailedSolution" súc tích).
     + "teacherActivity" & "studentActivity" mô tả cụ thể cách GV hướng dẫn nhận diện dạng bài, tổ chức HS giải trực tiếp và chữa/chốt phương pháp (trình bày gọn rõ, không viết dàn trải quá dài tránh ngắt JSON).
   - **Tiết 3 (periodNumber: 3, periodRole: "advanced_assessment", 45 phút) — Bài tập vận dụng – nâng cao / ôn thi & Kiểm tra đánh giá cuối buổi:**
     + Gồm **2–3 bài tập mức "Vận dụng / Ôn thi"** ("exercises" gắn bài toán thực tế/tham số/tổng hợp chuẩn cấu trúc đề GDPT 2018, mỗi bài ĐỀU CÓ đề bài đầy đủ "prompt" + đáp án và "detailedSolution" rõ bước).
     + "assessmentAndHomework": Nội dung kiểm tra đánh giá nhanh cuối buổi (hình thức, tiêu chí đạt) + dặn dò tự luyện về nhà.
   (Nếu periodsPerSession < 3 hoặc = 4 thì phân bổ tương ứng nhưng vẫn đầy đủ lí thuyết, phân dạng bài tập giải chi tiết và đánh giá).
3. PHIẾU BÀI TẬP TỰ LUYỆN CỦA BUỔI ("worksheet"):
   - Điền "title" (VD: "PHIẾU BÀI TẬP TỰ LUYỆN – BUỔI ${start}") và "instructions" rõ ràng cho HS; hệ thống sẽ tự động tổng hợp trọn bộ bài tập Tiết 1–2–3 thành Phiếu bài tập phân phần (KHÔNG kèm lời giải) để giáo viên in phát HS!
4. ĐẶC THÙ BỔ SUNG:
   ${
     ctx.lessonPlanType === 'inclusive_education'
       ? `- BẮT BUỘC ghi rõ "inclusiveSupport" trong buổi và trong các tiết (${ctx.inclusiveRules}).`
       : ctx.lessonPlanType === 'local_education'
       ? '- Ghi rõ "localContextNote" gắn thực tiễn địa phương vào bài tập/ví dụ nếu phù hợp.'
       : '- Bám sát đúng định hướng SGK Kết nối tri thức với cuộc sống (CT GDPT 2018).'
   }

TÍCH HỢP NĂNG LỰC SỐ CHO BUỔI HỌC:
${nlsPerSessionRules}`;

  const userPrompt = [
    `SOẠN CHI TIẾT GIÁO ÁN DẠY THÊM BUỔI ${start}–${end}/${totalSessions} (${periodsPerSession} TIẾT/BUỔI = ${minutesPerSession} PHÚT):`,
    buildUserContextHeader(ctx, params),
    `TOÀN BỘ KHUNG ${totalSessions} BUỔI:\n${outlineList}`,
    `CHI TIẾT CẦN SOẠN TRỌN VẸN ĐỢT NÀY (ĐỦ ${periodsPerSession} TIẾT/BUỔI + ĐÁP ÁN CHI TIẾT):\n${targetOutlines}`,
  ].join('\n\n');

  const countSessionContent = (s?: TutoringSessionDocument): number => {
    if (!s) return 0;
    const pCount = (s.periods || []).reduce(
      (acc, p) =>
        acc +
        (p.examples?.length || 0) +
        (p.exercises?.length || 0) +
        (p.problemTypes || []).reduce(
          (tAcc, pt) => tAcc + (pt.examples?.length || 0) + (pt.practiceExercises?.length || 0),
          0
        ),
      0
    );
    const topCount = (s.problemTypes || []).reduce(
      (tAcc, pt) => tAcc + (pt.examples?.length || 0) + (pt.practiceExercises?.length || 0),
      0
    );
    return pCount + topCount;
  };

  if (targetNums.length === 1 && periodsPerSession >= 2) {
    const sNum = targetNums[0];
    const sOutline =
      params.sessionOutlines.find((o) => o.sessionNumber === sNum) || params.sessionOutlines[0];
    const poolRes = await resolveTeacherApiKeyPool({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
    });
    const poolKeys = poolRes.keys;
    // Chạy tuần tự từng tiết kèm xoay API Key để không bắn dồn nhiều request cùng lúc làm nặng lỗi 429
    const parallelMode = false;
    const corePreamble = buildCoreSystemPreamble(ctx);
    const nlsEnabled =
      ctx.digitalScope !== 'none' &&
      (ctx.digitalPeriodNumbers.length === 0 || ctx.digitalPeriodNumbers.includes(sNum)) &&
      ctx.selectedDigitalActivities.length > 0;

    type Period1MetaPayload = {
      curriculumStrand?: string;
      targetAudience?: string;
      localContextNote?: string;
      inclusiveSupport?: string;
      hasDigitalIntegration?: boolean;
      digitalCompetencyTag?: string;
      knowledgeObjectives?: string[];
      competencyObjectives?: string[];
      qualityObjectives?: string[];
      objectives?: string[];
      coreKnowledgeSummary?: string[];
      commonMistakes?: string[];
      sessionAssessmentAndHomework?: string;
      period?: Partial<TutoringPeriodPlan>;
    };

    const generateOnePeriod = async (
      pNum: number
    ): Promise<{ meta?: Period1MetaPayload; period: Partial<TutoringPeriodPlan>; modelUsed: string }> => {
      const pRole =
        pNum === 1
          ? 'theory_basic'
          : pNum === 2
          ? 'problem_types_practice'
          : 'advanced_assessment';
      const pFocus =
        pNum === 1
          ? sOutline?.period1Focus || 'Hệ thống hóa lý thuyết trọng tâm & Dạng bài cơ bản'
          : pNum === 2
          ? sOutline?.period2Focus || 'Phân dạng bài tập & Luyện tập chuyên sâu'
          : sOutline?.period3Focus || 'Bài tập vận dụng – nâng cao / ôn thi & Đánh giá cuối buổi';

      const rotatedKeys =
        poolKeys.length > 1
          ? [...poolKeys.slice((pNum - 1) % poolKeys.length), ...poolKeys.slice(0, (pNum - 1) % poolKeys.length)]
          : poolKeys;

      const periodDirective =
        pNum === 1
          ? `CHỈ SOẠN PHẦN THÔNG TIN BUỔI HỌC + TIẾT 1 (45 phút, periodRole: "theory_basic"):
- Tóm tắt "coreKnowledge" + "commonMistakes" (2–3 lỗi sai hay gặp).
- "teacherActivity" & "studentActivity" súc tích theo CV 5512.
- BẮT BUỘC có 2 "examples" + 2–3 "exercises" mức "Cơ bản"/"Củng cố", mỗi bài có "prompt" và "detailedSolution" súc tích.`
          : pNum === 2
          ? `CHỈ SOẠN TIẾT 2 (45 phút, periodRole: "problem_types_practice"):
- Phân thành 2–3 Dạng bài tập cụ thể qua trường "topicGroup" (VD: "Dạng 1: ...") và "topicMethod" trên các phần tử "examples[]" và "exercises[]".
- BẮT BUỘC có 2 "examples" + 3–4 "exercises" mức "Cơ bản"/"Củng cố", mỗi bài có "prompt" và "detailedSolution" súc tích.
- "teacherActivity" & "studentActivity" gọn rõ.`
          : `CHỈ SOẠN TIẾT ${pNum} (45 phút, periodRole: "advanced_assessment"):
- BẮT BUỘC có 2–3 "exercises" mức "Vận dụng / Ôn thi" (bài toán thực tế/tham số chuẩn GDPT 2018), mỗi bài có "prompt" và "detailedSolution" súc tích.
- Điền "assessmentAndHomework" cụ thể + 2 bài tự luyện kèm đáp án/hướng dẫn.`;

      const periodPrompt = [
        `BUỔI ${sNum}/${totalSessions}: "${sOutline?.sessionTitle || ctx.lessonTitle}" (${periodsPerSession} tiết = ${minutesPerSession} phút)`,
        buildUserContextHeader(ctx, params),
        `Mạch KNTT: ${sOutline?.curriculumStrand || sOutline?.keyTopics || ctx.lessonTitle}`,
        `TIẾT ${pNum}/${periodsPerSession} — Trọng tâm: ${pFocus}`,
        nlsEnabled
          ? `Năng lực số: ${pNum === 2 ? `Tích hợp nhẹ 1 điểm chạm công cụ số ("hasDigitalIntegration": true, mã TT 02/2025 "5.2.${ctx.lvlCode}a").` : 'Tập trung chuyên môn trực tiếp.'}`
          : 'Dạy thêm trực tiếp 100% ("hasDigitalIntegration": false, "digitalCompetencyTag": "").',
        ctx.lessonPlanType === 'inclusive_education'
          ? `Hỗ trợ HS khuyết tật (${ctx.inclusiveRules}).`
          : '',
        periodDirective,
      ]
        .filter(Boolean)
        .join('\n\n');

      let bestPeriod: Partial<TutoringPeriodPlan> | null = null;
      let bestMeta: Period1MetaPayload | undefined;
      let bestModel = 'gemini-2.5-flash';
      let lastErr: unknown = null;

      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const { data, modelUsed } = await generateStructuredJsonWithFallback<Period1MetaPayload>({
            teacherId: poolKeys.length > 1 ? undefined : params.teacherId,
            apiKey: poolKeys.length > 0 ? undefined : params.apiKey,
            apiKeys: rotatedKeys.length > 0 ? rotatedKeys : params.apiKeys,
            allowSystemKeyFallback: poolRes.allowSystemKeyFallback || params.allowSystemKeyFallback,
            bypassRateLimitCooldown: attempt > 1,
            parts: [{ text: periodPrompt }],
            systemInstruction: `${corePreamble}\n\nQUY TẮC BẮT BUỘC: Viết nguyên văn đề bài, công thức LaTeX chuẩn SGK và lời giải từng bước; trình bày súc tích để JSON hoàn chỉnh.`,
            responseSchema:
              pNum === 1 ? TUTORING_PERIOD1_WITH_META_SCHEMA : TUTORING_SINGLE_PERIOD_ONLY_SCHEMA,
            modelChain: GEMINI_MATRIX_MODEL_CHAIN,
            temperature: attempt === 1 ? 0.25 : 0.2,
            maxOutputTokens: 6144,
            firstChunkTimeoutMs: 9_000,
            totalBudgetMs: attempt === 1 ? (parallelMode ? 32_000 : 17_000) : 18_000,
            overloadRetryDelayMs: 1_500,
          });

          const rawPeriod = (data?.period || {}) as Partial<TutoringPeriodPlan>;
          rawPeriod.periodNumber = pNum;
          rawPeriod.periodRole = rawPeriod.periodRole || pRole;
          rawPeriod.durationMinutes = rawPeriod.durationMinutes || Math.round(minutesPerSession / periodsPerSession);
          const itemCount = (rawPeriod.examples?.length || 0) + (rawPeriod.exercises?.length || 0);
          if (!bestPeriod || itemCount > (bestPeriod.examples?.length || 0) + (bestPeriod.exercises?.length || 0)) {
            bestPeriod = rawPeriod;
            bestMeta = pNum === 1 ? data : undefined;
            bestModel = modelUsed;
          }
          if (itemCount >= 2) {
            break;
          }
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err || '');
          if (attempt === 2 || /MISSING_TEACHER_GEMINI_KEY|GEMINI_AUTH_ERROR|401|403/.test(msg)) {
            if (!bestPeriod) throw err;
            break;
          }
          await new Promise((r) => setTimeout(r, 1200));
        }
      }

      if (!bestPeriod && lastErr) throw lastErr;
      return {
        meta: bestMeta,
        period: bestPeriod || { periodNumber: pNum, periodRole: pRole },
        modelUsed: bestModel,
      };
    };

    const periodIndices = Array.from({ length: periodsPerSession }, (_, i) => i + 1);
    const periodResults = parallelMode
      ? await Promise.all(periodIndices.map((pNum) => generateOnePeriod(pNum)))
      : await (async () => {
          const seq: Array<Awaited<ReturnType<typeof generateOnePeriod>>> = [];
          for (const pNum of periodIndices) {
            seq.push(await generateOnePeriod(pNum));
          }
          return seq;
        })();

    const meta1 = periodResults[0]?.meta || {};
    const assembledSession: Partial<TutoringSessionDocument> = {
      sessionNumber: sNum,
      sessionTitle: sOutline?.sessionTitle || ctx.lessonTitle || `Buổi ${sNum}`,
      curriculumStrand: meta1.curriculumStrand || sOutline?.curriculumStrand || '',
      periodsPerSession,
      durationMinutes: minutesPerSession,
      targetAudience: meta1.targetAudience || sOutline?.targetAudience || '',
      localContextNote: meta1.localContextNote,
      inclusiveSupport: meta1.inclusiveSupport,
      hasDigitalIntegration: Boolean(
        meta1.hasDigitalIntegration ?? periodResults.some((r) => r.period.hasDigitalIntegration)
      ),
      digitalCompetencyTag:
        meta1.digitalCompetencyTag ||
        periodResults.find((r) => r.period.digitalCompetencyTag)?.period.digitalCompetencyTag ||
        '',
      knowledgeObjectives: meta1.knowledgeObjectives,
      competencyObjectives: meta1.competencyObjectives,
      qualityObjectives: meta1.qualityObjectives,
      objectives: meta1.objectives,
      coreKnowledgeSummary: meta1.coreKnowledgeSummary,
      commonMistakes: meta1.commonMistakes,
      sessionAssessmentAndHomework:
        meta1.sessionAssessmentAndHomework ||
        periodResults[periodResults.length - 1]?.period.assessmentAndHomework ||
        '',
      periods: periodResults.map((r) => r.period as TutoringPeriodPlan),
      worksheet: {
        title: `PHIẾU BÀI TẬP TỰ LUYỆN – BUỔI ${sNum} (${periodsPerSession} TIẾT)`,
        instructions: 'Học sinh tự trình bày chi tiết từng phần theo Tiết 1 – Tiết 2 – Tiết 3.',
        questions: [],
      },
    };

    const normalizedSingle = normalizeTutoringCollection({
      ...params.collectionHeader,
      totalSessions,
      periodsPerSession,
      minutesPerSession,
      sessions: [assembledSession as TutoringSessionDocument],
      modelUsed: periodResults[0]?.modelUsed || 'gemini-2.5-flash',
    });

    return {
      sessions: normalizedSingle.sessions.slice(0, 1),
      modelUsed: periodResults[0]?.modelUsed || 'gemini-2.5-flash',
    };
  }

  let bestNormalized: TutoringCollectionDocument | null = null;
  let finalModelUsed = 'gemini-2.5-flash';
  let lastAttemptErr: unknown = null;
  const batchStartedAt = Date.now();

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const attemptPrompt =
      attempt === 1
        ? userPrompt
        : `${userPrompt}\n\n[LƯU Ý BẮT BUỘC]: Ở lần sinh trước dữ liệu bị thiếu bài tập hoặc bị cắt ngang. Hãy viết đầy đủ TẤT CẢ các trường trong "periods" (Tiết 1, Tiết 2, Tiết 3) kèm tối thiểu 8 ví dụ & bài tập có "prompt" và "detailedSolution" hoàn chỉnh, ngắn gọn súc tích nhưng trọn vẹn JSON.`;
    const remainingLambdaMs = Math.max(14_000, 52_000 - (Date.now() - batchStartedAt));

    try {
      const { data, modelUsed } = await generateStructuredJsonWithFallback<{
        sessions?: Partial<TutoringSessionDocument>[];
      }>({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        bypassRateLimitCooldown: attempt > 1,
        parts: [{ text: attemptPrompt }],
        systemInstruction,
        responseSchema: TUTORING_SESSIONS_BATCH_SCHEMA,
        modelChain: GEMINI_MATRIX_MODEL_CHAIN,
        temperature: attempt === 1 ? 0.25 : 0.2,
        maxOutputTokens: 16384,
        firstChunkTimeoutMs: 9_500,
        totalBudgetMs: attempt === 1 ? 36_000 : Math.min(28_000, remainingLambdaMs),
        overloadRetryDelayMs: 0,
      });

      finalModelUsed = modelUsed;
      const candidate = normalizeTutoringCollection({
        ...params.collectionHeader,
        totalSessions,
        periodsPerSession,
        minutesPerSession,
        sessions: Array.isArray(data.sessions) ? (data.sessions as TutoringSessionDocument[]) : [],
        modelUsed,
      });

      const isCompleteEnough = targetNums.every((sNum, idx) => {
        const found = candidate.sessions.find((s) => s.sessionNumber === sNum) || candidate.sessions[idx];
        return found && countSessionContent(found) >= 3 && (found.targetAudience || '').length >= 4;
      });

      if (
        !bestNormalized ||
        candidate.sessions.reduce((sum, s) => sum + countSessionContent(s), 0) >
          bestNormalized.sessions.reduce((sum, s) => sum + countSessionContent(s), 0)
      ) {
        bestNormalized = candidate;
      }

      if (isCompleteEnough) {
        break;
      }
    } catch (attemptErr) {
      lastAttemptErr = attemptErr;
      const errMsg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr || '');
      const isNonRetryable = /MISSING_TEACHER_GEMINI_KEY|GEMINI_AUTH_ERROR|401|403/.test(errMsg);
      if (attempt === 2 || isNonRetryable) {
        if (!bestNormalized) {
          throw attemptErr;
        }
        break;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  if (!bestNormalized && lastAttemptErr) {
    throw lastAttemptErr;
  }

  const normalized =
    bestNormalized ||
    normalizeTutoringCollection({
      ...params.collectionHeader,
      totalSessions,
      periodsPerSession,
      minutesPerSession,
      sessions: [],
      modelUsed: finalModelUsed,
    });

  const resultSessions = targetNums.map((sNum, idx) => {
    const found =
      normalized.sessions.find((s) => s.sessionNumber === sNum) ||
      normalized.sessions[idx];
    const outline = params.sessionOutlines.find((o) => o.sessionNumber === sNum);
    if (found && countSessionContent(found) > 0) {
      return {
        ...found,
        sessionNumber: sNum,
        periodsPerSession,
        sessionTitle: found.sessionTitle || outline?.sessionTitle || `Buổi ${sNum}`,
      };
    }
    const fallbackStarter = createStarterTutoringCollection({
      educationLevel: ctx.educationLevel,
      grade: ctx.grade,
      subject: ctx.subject,
      title: outline?.sessionTitle || ctx.lessonTitle,
      totalSessions: 1,
      periodsPerSession,
      minutesPerSession,
      lessonPlanType: ctx.lessonPlanType,
      inclusiveDisabilities: ctx.inclusiveDisabilities,
      inclusiveNote: ctx.inclusiveNote,
    }).sessions[0];
    return {
      ...fallbackStarter,
      id: `tutoring-session-${sNum}`,
      sessionNumber: sNum,
      sessionTitle: outline?.sessionTitle || `Buổi ${sNum}`,
      curriculumStrand: outline?.curriculumStrand || fallbackStarter.curriculumStrand,
      targetAudience: outline?.targetAudience || fallbackStarter.targetAudience,
      ...(found?.inclusiveSupport ? { inclusiveSupport: found.inclusiveSupport } : {}),
    };
  });

  return {
    sessions: resultSessions,
    modelUsed: finalModelUsed,
  };
}
