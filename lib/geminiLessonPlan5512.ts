import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
} from './gemini';
import {
  DIGITAL_COMPETENCY_DOMAINS_TT02_2025,
  extractLessonPlanHintsFromPrompt,
  getDigitalLevelSuffixForGrade,
  getSubjectDigitalToolProfile,
  inferEducationLevelFromGrade,
  normalizeLessonPlan5512,
  normalizeLessonSubjectForLevel,
  type DigitalIntegrationLevel,
  type EducationLevel,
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

  const digitalDepthRule =
    digitalLevel === 'chuyen_sau'
      ? `MỨC ĐỘ TÍCH HỢP NĂNG LỰC SỐ: CHUYÊN SÂU
- Tích hợp công cụ số và chỉ báo Năng lực số (Thông tư 02/2025/TT-BGDĐT) xuyên suốt ít nhất 3–4 hoạt động (kể cả Khởi động, Hình thành kiến thức, Luyện tập và Vận dụng).
- Có tối thiểu 3–5 chỉ báo mã Năng lực số khác nhau (kết hợp Khai thác dữ liệu, Giao tiếp hợp tác, Sáng tạo nội dung số, Giải quyết vấn đề, và/hoặc An toàn/AI có trách nhiệm).
- BẮT BUỘC có Phụ lục Rubric/Bảng kiểm chi tiết đánh giá sản phẩm số của học sinh (bảng columns & rows rõ ràng).`
      : `MỨC ĐỘ TÍCH HỢP NĂNG LỰC SỐ: CƠ BẢN
- Tích hợp có trọng tâm ở 1–2 hoạt động phù hợp nhất (ví dụ: Hoạt động 2 Hình thành kiến thức hoặc Hoạt động 3/4 Luyện tập – Vận dụng) để không dàn trải quá tải.
- Chọn 2–3 chỉ báo Năng lực số thiết thực nhất theo Thông tư 02/2025/TT-BGDĐT (ví dụ 1.1.${lvlCode}a, 5.2.${lvlCode}a, 2.2.${lvlCode}b).
- Có ít nhất 1 Phiếu học tập thực tế (kèm Bảng kiểm đánh giá ngắn gọn nếu có sản phẩm số).`;

  const interdisciplinaryNote =
    subject === 'Khoa học tự nhiên (KHTN)'
      ? `ĐẶC THÙ MÔN KHTN CẤP THCS: BẮT BUỘC ghi rõ mạch kiến thức/phân môn trong trường "curriculumBranch" và mục Kiến thức (Chất và sự biến đổi của chất [Hóa học], Năng lượng và sự biến đổi [Vật lí], Vật sống [Sinh học], hoặc Trái Đất và bầu trời).`
      : subject === 'Lịch sử và Địa lí'
      ? `ĐẶC THÙ MÔN LỊCH SỬ VÀ ĐỊA LÍ CẤP THCS: BẮT BUỘC nêu rõ phân môn (Phân môn Lịch sử hoặc Phân môn Địa lí hoặc Tích hợp liên môn) trong trường "curriculumBranch" và mục Kiến thức.`
      : '';

  const systemInstruction = `Bạn là Chuyên gia Giáo dục Phổ thông và Chuyển đổi số của Bộ GD&ĐT Việt Nam, am hiểu sâu sắc:
1) Công văn số 5512/BGDĐT-GDTrH về xây dựng và tổ chức thực hiện kế hoạch bài dạy.
2) Thông tư số 02/2025/TT-BGDĐT ngày 24/01/2025 quy định Khung năng lực số cho người học (chỉ báo cho lớp ${grade} cấp ${educationLevel} dùng hậu tố \`${lvlCode}\`, ví dụ: \`1.1.${lvlCode}a\`, \`2.2.${lvlCode}b\`, \`3.1.${lvlCode}a\`, \`5.2.${lvlCode}a\`, \`6.2.${lvlCode}a\`).
3) Chương trình GDPT 2018 (bộ sách giáo khoa thống nhất toàn quốc từ năm 2026) cho cấp ${educationLevel}, lớp ${grade}, môn ${subject}.

BẢNG THAM CHIẾU KHUNG NĂNG LỰC SỐ (THÔNG TƯ 02/2025/TT-BGDĐT CHO LỚP ${grade}):
${ttDomainsText}

GỢI Ý HỌC LIỆU SỐ ĐẶC THÙ MÔN ${subject.toUpperCase()}:
- Công cụ tiêu biểu: ${toolProfile.digitalTools.join('; ')}.
- Trọng tâm sư phạm: ${toolProfile.pedagogyFocus}
${interdisciplinaryNote}

${digitalDepthRule}

YÊU CẦU ĐỊNH DẠNG CHUYÊN MÔN:
1. Phần "III. Tiến trình dạy học" ("activities") BẮT BUỘC có đủ 4 hoạt động đúng thứ tự chuẩn CV 5512:
   - activityType = "khoi_dong": "Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)"
   - activityType = "hinh_thanh_kien_thuc": "Hoạt động 2: Hình thành kiến thức mới"
   - activityType = "luyen_tap": "Hoạt động 3: Luyện tập"
   - activityType = "van_dung": "Hoạt động 4: Vận dụng"
2. Tổng thời lượng của 4 hoạt động cộng lại phải khớp với ${periods} tiết (${periods * 45} phút).
3. Trong MỖI hoạt động:
   - "objectives": nêu rõ mục tiêu kiến thức/kĩ năng, và nếu "hasDigitalIntegration": true thì GHI RÕ mã chỉ báo Năng lực số rèn luyện (VD: "Rèn Năng lực số (1.1.${lvlCode}a, 5.2.${lvlCode}a): ...").
   - "content": nêu rõ nhiệm vụ học tập giao cho HS (nêu tên công cụ số cụ thể nếu dùng).
   - "products": nêu rõ câu trả lời, phiếu học tập hoặc sản phẩm số HS cần đạt.
   - "organization": trình bày chi tiết, rõ ràng, thực tiễn đúng 4 bước:
     + "transfer" (Chuyển giao nhiệm vụ)
     + "execution" (Thực hiện nhiệm vụ)
     + "reporting" (Báo cáo, thảo luận)
     + "conclusion" (Kết luận, nhận định)
4. Công thức Toán / Vật lí / Hóa học / KHTN viết chuẩn LaTeX bằng cặp dấu \`$...$\` nội tuyến hoặc \`$$...$$\` riêng dòng (với Hóa học/KHTN dùng \`$\\ce{...}$\`; trong JSON nhớ escape đầy đủ dấu \`\\\\\`).
5. Phần "IV. Phụ lục" ("appendices"): trình bày chi tiết Phiếu học tập và Bảng kiểm / Rubric đánh giá sản phẩm số (điền đầy đủ \`columns\` và \`rows\` để xuất thành bảng Word chuẩn xác).

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO SCHEMA (không bọc markdown).`;

  const userPrompt = [
    `SOẠN GIÁO ÁN (KẾ HOẠCH BÀI DẠY) CHUẨN CÔNG VĂN 5512 & THÔNG TƯ 02/2025:`,
    `- Mô tả / Yêu cầu của giáo viên: ${params.promptText.trim() || `Soạn kế hoạch bài dạy môn ${subject} lớp ${grade}, bài "${lessonTitle}", thời lượng ${periods} tiết, tích hợp năng lực số mức ${digitalLevel === 'chuyen_sau' ? 'Chuyên sâu' : 'Cơ bản'}.`}`,
    `- Cấp học: ${educationLevel} · Khối lớp: ${grade}`,
    `- Môn học / Hoạt động giáo dục: ${subject}`,
    `- Tên bài dạy / Chủ đề: ${lessonTitle}`,
    `- Thời lượng: ${periods} tiết (${periods * 45} phút)`,
    `- Mức độ tích hợp Năng lực số: ${digitalLevel === 'chuyen_sau' ? 'Chuyên sâu (tích hợp đa hoạt động + Rubric sản phẩm số)' : 'Cơ bản (trọng tâm 1–2 hoạt động)'}`,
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
    promptText: params.promptText,
    modelUsed,
  });

  return {
    lessonPlan: normalized,
    modelUsed,
  };
}
