import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
} from './gemini';
import {
  DEFAULT_BOOK_SERIES_KNTT,
  DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  INCLUSIVE_DISABILITY_META,
  LESSON_ACTIVITY_META,
  MAX_LESSON_PERIODS,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getKnttSubjectCurriculumRules,
  getSubjectDigitalToolProfile,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  type DigitalIntegrationLevel,
  type DigitalScopeMode,
  type EducationLevel,
  type InclusiveDisabilityType,
  type LessonActivityType,
  type LessonPeriodSection,
  type LessonPlan5512Document,
  type LessonPlanType,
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

  const lvlCode = getDigitalLevelSuffixForGrade(grade);
  const toolProfile = getSubjectDigitalToolProfile(subject, grade);
  const knttRules = getKnttSubjectCurriculumRules(subject, grade, lessonPlanType);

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

QUY CHUẨN CÔNG THỨC TOÁN/LÝ/HÓA/KHTN: Viết bằng LaTeX \`$...$\` hoặc \`$$...$$\` (Hóa học/KHTN dùng \`$\\ce{...}$\`; escape \`\\\\\` hợp lệ trong JSON). Không bọc markdown.`;
}

function buildUserContextHeader(
  ctx: ResolvedLessonGenerationContext,
  params: GenerateLessonPlan5512Input
): string {
  return [
    `- Mô tả / Yêu cầu của giáo viên: ${params.promptText.trim() || `Soạn kế hoạch bài dạy môn ${ctx.subject} lớp ${ctx.grade}, bài "${ctx.lessonTitle}", thời lượng ${ctx.periods} tiết (${ctx.periods * 45} phút).`}`,
    `- Bộ SGK chuẩn: ${DEFAULT_BOOK_SERIES_KNTT}`,
    `- Loại kế hoạch bài dạy: ${
      ctx.lessonPlanType === 'specialized_topic'
        ? 'Chuyên đề học tập'
        : ctx.lessonPlanType === 'inclusive_education'
        ? 'Giáo dục hòa nhập (có HS khuyết tật)'
        : 'Bài học chuẩn'
    }`,
    `- Cấp học: ${ctx.educationLevel} · Khối lớp: ${ctx.grade} · Môn: ${ctx.subject}`,
    `- Tên bài dạy / Chủ đề: ${ctx.lessonTitle}`,
    `- Tổng thời lượng: ${ctx.periods} tiết (${ctx.periods * 45} phút)`,
  ].join('\n');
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
    firstChunkTimeoutMs: 20_000,
    totalBudgetMs: 45_000,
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
    firstChunkTimeoutMs: 22_000,
    totalBudgetMs: 50_000,
  });

  const normalizedBatchDoc = normalizeLessonPlan5512({
    ...params.outlinePlan,
    periods: ctx.periods,
    lessonPlanType: ctx.lessonPlanType,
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
    firstChunkTimeoutMs: 22_000,
    totalBudgetMs: 55_000,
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
