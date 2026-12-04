import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
} from './gemini';
import {
  DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES,
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  LESSON_ACTIVITY_META,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getSubjectDigitalToolProfile,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  type DigitalIntegrationLevel,
  type EducationLevel,
  type LessonActivityType,
  type LessonPlan5512Document,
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
    educationLevel: { type: Type.STRING },
    subject: { type: Type.STRING },
    grade: { type: Type.INTEGER },
    periods: { type: Type.INTEGER },
    durationText: { type: Type.STRING },
    objectives: {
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
      },
    },
    equipmentAndMaterials: {
      type: Type.OBJECT,
      required: ['teacherTraditional', 'teacherDigital', 'studentTraditional', 'studentDigital'],
      properties: {
        teacherTraditional: { type: Type.ARRAY, items: { type: Type.STRING } },
        teacherDigital: { type: Type.ARRAY, items: { type: Type.STRING } },
        studentTraditional: { type: Type.ARRAY, items: { type: Type.STRING } },
        studentDigital: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    activities: {
      type: Type.ARRAY,
      items: ACTIVITY_SCHEMA,
    },
    appendices: {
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
    },
    homework: { type: Type.STRING },
  },
};

export interface GenerateLessonPlan5512Input {
  promptText: string;
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  lessonTitle?: string;
  periods?: number;
  digitalLevel?: DigitalIntegrationLevel;
  digitalActivities?: LessonActivityType[];
  schoolName?: string;
  departmentName?: string;
  teacherName?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}

export async function generateLessonPlan5512WithGemini(
  params: GenerateLessonPlan5512Input
): Promise<{ lessonPlan: LessonPlan5512Document; modelUsed: string }> {
  const hints = extractLessonPlanHintsFromPrompt(params.promptText, {
    educationLevel: params.educationLevel,
    grade: params.grade,
    subject: params.subject,
    periods: params.periods,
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
  const periods =
    params.periods && params.periods >= 1 && params.periods <= 6
      ? Math.round(params.periods)
      : hints.periods;
  const digitalLevel: DigitalIntegrationLevel =
    params.digitalLevel || hints.digitalLevel;

  const selectedDigitalActivities: LessonActivityType[] = Array.isArray(params.digitalActivities)
    ? params.digitalActivities.filter((a) =>
        ['khoi_dong', 'hinh_thanh_kien_thuc', 'luyen_tap', 'van_dung'].includes(a)
      )
    : hints.digitalActivities && hints.digitalActivities.length > 0
    ? hints.digitalActivities
    : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES];
  const selectedSet = new Set<LessonActivityType>(selectedDigitalActivities);

  const lessonTitle =
    (params.lessonTitle || '').trim() ||
    hints.lessonTitle ||
    `Bài dạy môn ${subject} lớp ${grade}`;

  const lvlCode = getDigitalLevelSuffixForGrade(grade);
  const toolProfile = getSubjectDigitalToolProfile(subject, grade);
  const ttDomainsText = DIGITAL_COMPETENCY_DOMAINS_TT02_2025.map(
    (d) =>
      `${d.domainNumber}. ${d.domainName}: ${d.subCodes
        .map((s) => `${s.code}.${lvlCode}a (${s.title})`)
        .join('; ')}`
  ).join('\n');

  const activityMatrixSpec = LESSON_ACTIVITY_META.map((meta) => {
    const enabled = selectedSet.has(meta.type);
    return enabled
      ? `- ${meta.fullLabel} ("${meta.type}"): [CÓ TÍCH HỢP NĂNG LỰC SỐ] -> "hasDigitalIntegration": true; lồng ghép ${
          digitalLevel === 'chuyen_sau' ? 'rõ nét, có công cụ & đánh giá' : 'nhẹ nhàng, tự nhiên 1 điểm chạm thiết thực vừa sức tiết học'
        }; ghi mã chỉ báo phù hợp vào "digitalCompetencyTag".`
      : `- ${meta.fullLabel} ("${meta.type}"): [KHÔNG TÍCH HỢP SỐ — DẠY HỌC TRỰC TIẾP TRÊN LỚP] -> BẮT BUỘC đặt "hasDigitalIntegration": false, "digitalCompetencyTag": "". Tổ chức dạy học truyền thống bình thường (bảng viết, SGK, vấn đáp, phiếu học tập giấy, thảo luận nhóm/cặp đôi, chữa bài trên bảng); TUYỆT ĐỐI KHÔNG chèn phần mềm hay nền tảng số vào hoạt động này.`;
  }).join('\n');

  const digitalDepthRule =
    selectedDigitalActivities.length === 0
      ? `CHẾ ĐỘ DẠY HỌC TRỰC TIẾP (KHÔNG TÍCH HỢP NĂNG LỰC SỐ):
- Đặt "objectives.digitalCompetencies" = [] (mảng rỗng), TẤT CẢ 4 hoạt động đặt "hasDigitalIntegration": false và "digitalCompetencyTag": "".
- Không đưa phần mềm/nền tảng số vào các hoạt động của học sinh; tập trung 100% vào bài giảng trực tiếp, phiếu học tập giấy và tương tác thầy – trò trên lớp.`
      : digitalLevel === 'chuyen_sau'
      ? `MỨC ĐỘ TÍCH HỢP NĂNG LỰC SỐ: CHỌN LỌC CHUYÊN SÂU (CHỈ Ở CÁC HOẠT ĐỘNG ĐƯỢC CHỌN)
- CHỈ lồng ghép công cụ số & chỉ báo TT 02/2025 tại ${selectedDigitalActivities.length} hoạt động được giáo viên chọn bên dưới (${selectedDigitalActivities.join(', ')}); các hoạt động KHÔNG được chọn PHẢI dạy trực tiếp bình thường ("hasDigitalIntegration": false).
- Trong "objectives.digitalCompetencies": chỉ liệt kê các chỉ báo tương ứng CHÍNH XÁC với những hoạt động được chọn.
- Bổ sung 1 Phiếu học tập truyền thống và 1 Bảng kiểm/Rubric ngắn gọn đánh giá phần ứng dụng số ở hoạt động đã chọn.`
      : `MỨC ĐỘ TÍCH HỢP NĂNG LỰC SỐ: NHẸ NHÀNG, TỰ NHIÊN (1–2 ĐIỂM CHẠM THIẾT THỰC)
- Thiết kế tiết học ĐẦY ĐỦ, CÂN ĐỐI trên lớp với kiến thức và năng lực đặc thù môn ${subject} làm TRUNG TÂM.
- CHỈ lồng ghép nhẹ nhàng, thiết thực Năng lực số (1 điểm chạm ngắn ~5–8 phút) đúng vào hoạt động được chọn (${selectedDigitalActivities.join(', ')}); mọi hoạt động còn lại dạy học trực tiếp bình thường trên lớp, KHÔNG gượng ép gắn công nghệ hay mã Năng lực số.
- Trong "objectives.digitalCompetencies": CHỈ ghi đúng 1–2 chỉ báo gắn với hoạt động đã chọn (activityRef phải khớp đúng tên Hoạt động 1/2/3/4 tương ứng).`;

  const interdisciplinaryNote =
    subject === 'Khoa học tự nhiên (KHTN)'
      ? `ĐẶC THÙ MÔN KHTN CẤP THCS: BẮT BUỘC ghi rõ mạch kiến thức/phân môn trong trường "curriculumBranch" và mục Kiến thức (Chất và sự biến đổi của chất [Hóa học], Năng lượng và sự biến đổi [Vật lí], Vật sống [Sinh học], hoặc Trái Đất và bầu trời).`
      : subject === 'Lịch sử và Địa lí'
      ? `ĐẶC THÙ MÔN LỊCH SỬ VÀ ĐỊA LÍ CẤP THCS: BẮT BUỘC nêu rõ phân môn (Phân môn Lịch sử hoặc Phân môn Địa lí hoặc Tích hợp liên môn) trong trường "curriculumBranch" và mục Kiến thức.`
      : '';

  const systemInstruction = `Bạn là Chuyên gia Giáo dục Phổ thông và Phương pháp dạy học bộ môn ${subject} của Bộ GD&ĐT Việt Nam, am hiểu sâu sắc:
1) Công văn số 5512/BGDĐT-GDTrH về xây dựng Kế hoạch bài dạy trọn vẹn, thực chất trên lớp.
2) Thông tư số 02/2025/TT-BGDĐT quy định Khung năng lực số cho người học (lớp ${grade} cấp ${educationLevel} dùng hậu tố \`${lvlCode}\`).
3) Chương trình GDPT 2018 (bộ sách giáo khoa thống nhất từ năm 2026) cho cấp ${educationLevel}, lớp ${grade}, môn ${subject}.

NGUYÊN TẮC CỐT LÕI (TRÁNH NHỒI NHÉT CÔNG NGHỆ):
- Đây là một tiết học thực tế trên lớp (${periods} tiết = ${periods * 45} phút). **Kiến thức chuyên môn và Năng lực đặc thù môn ${subject} phải giữ vai trò trung tâm.** Không biến cả tiết dạy thành giờ thực hành công nghệ.
- Mục "II. Thiết bị dạy học và học liệu": liệt kê ĐẦY ĐỦ thiết bị, học liệu truyền thống trước (SGK, bảng viết, bảng phụ, phiếu học tập giấy, thí nghiệm/tranh ảnh...); phần học liệu số CHỈ liệt kê công cụ thực sự dùng ở hoạt động được chọn (hoặc ghi "Không bắt buộc" nếu không chọn hoạt động số).
${interdisciplinaryNote}

PHÂN CÔNG CHI TIẾT TỪNG HOẠT ĐỘNG TRONG TIẾN TRÌNH DẠY HỌC:
${activityMatrixSpec}

${digitalDepthRule}

BẢNG THAM CHIẾU KHUNG NĂNG LỰC SỐ (CHỈ CHỌN KHI HOẠT ĐỘNG CÓ TÍCH HỢP):
${ttDomainsText}

GỢI Ý CÔNG CỤ SỐ ĐẶC THÙ MÔN ${subject.toUpperCase()} (CHỈ DÙNG TẠI HOẠT ĐỘNG ĐƯỢC CHỌN):
- ${toolProfile.digitalTools.join('; ')}.

YÊU CẦU ĐỊNH DẠNG CHUẨN CÔNG VĂN 5512:
1. Phần "III. Tiến trình dạy học" ("activities") BẮT BUỘC có đủ 4 hoạt động đúng thứ tự:
   - activityType = "khoi_dong": "Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)"
   - activityType = "hinh_thanh_kien_thuc": "Hoạt động 2: Hình thành kiến thức mới"
   - activityType = "luyen_tap": "Hoạt động 3: Luyện tập"
   - activityType = "van_dung": "Hoạt động 4: Vận dụng"
2. Tổng thời lượng của 4 hoạt động BẮT BUỘC cộng lại bằng ĐÚNG ${periods * 45} phút (với 1 tiết 45 phút phân bổ hợp lí khoảng: 5p – 18p – 14p – 8p).
3. Trong MỖI hoạt động, phải trình bày rõ nét:
   - "objectives", "content", "products", và 4 bước "organization" ("transfer", "execution", "reporting", "conclusion") cụ thể, thực tế trên lớp học.
   - Chỉ hoạt động nào có "hasDigitalIntegration": true mới ghi chỉ báo NLS; hoạt động "hasDigitalIntegration": false phải thuần dạy học trực tiếp không chứa thuật ngữ Năng lực số.
4. Công thức Toán / Vật lí / Hóa học / KHTN viết chuẩn LaTeX bằng cặp dấu \`$...$\` nội tuyến hoặc \`$$...$$\` riêng dòng (Hóa học/KHTN dùng \`$\\ce{...}$\`; escape đầy đủ \`\\\\\` trong JSON).
5. Phần "IV. Phụ lục" ("appendices"): soạn Phiếu học tập phục vụ trực tiếp bài dạy trên lớp (bảng columns & rows rõ ràng).

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO SCHEMA (không bọc markdown).`;

  const userPrompt = [
    `SOẠN GIÁO ÁN (KẾ HOẠCH BÀI DẠY) CHUẨN CÔNG VĂN 5512 (CÂN ĐỐI TRÊN LỚP & TÍCH HỢP NĂNG LỰC SỐ CÓ CHỌN LỌC):`,
    `- Mô tả / Yêu cầu của giáo viên: ${params.promptText.trim() || `Soạn kế hoạch bài dạy môn ${subject} lớp ${grade}, bài "${lessonTitle}", thời lượng ${periods} tiết (${periods * 45} phút).`}`,
    `- Cấp học: ${educationLevel} · Khối lớp: ${grade}`,
    `- Môn học / Hoạt động giáo dục: ${subject}`,
    `- Tên bài dạy / Chủ đề: ${lessonTitle}`,
    `- Thời lượng: ${periods} tiết (${periods * 45} phút)`,
    `- Các hoạt động CHỌN tích hợp Năng lực số: ${
      selectedDigitalActivities.length > 0
        ? selectedDigitalActivities
            .map((t) => LESSON_ACTIVITY_META.find((m) => m.type === t)?.shortLabel || t)
            .join(', ')
        : 'Không chọn (dạy học trực tiếp 100%, không gắn mã NLS)'
    }`,
    `- Mức độ tích hợp: ${
      digitalLevel === 'chuyen_sau'
        ? 'Chuyên sâu (ở hoạt động đã chọn)'
        : 'Nhẹ nhàng, tự nhiên (1–2 điểm chạm thiết thực)'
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
    educationLevel,
    subject,
    grade,
    periods,
    digitalLevel,
    digitalActivities: selectedDigitalActivities,
    promptText: params.promptText,
    modelUsed,
  });

  return {
    lessonPlan: normalized,
    modelUsed,
  };
}
