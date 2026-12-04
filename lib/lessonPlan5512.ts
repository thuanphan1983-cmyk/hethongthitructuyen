import { formatMathForVN, restoreLatexControlCharsInText } from './questionContent';
import type { ExamSubject } from './subjects';

export type EducationLevel = 'THCS' | 'THPT';
export type DigitalIntegrationLevel = 'co_ban' | 'chuyen_sau';
export type LessonPlanningMode = 'single_lesson' | 'curriculum_ppct' | 'tutoring_sessions';
export type LessonPlanType =
  | 'standard'
  | 'specialized_topic'
  | 'local_education'
  | 'inclusive_education';
export type InclusiveDisabilityType =
  | 'tri_tue'
  | 'van_dong'
  | 'khiem_thi'
  | 'khiem_thinh'
  | 'tu_ky_tang_dong';
export type DigitalScopeMode = 'whole_lesson' | 'per_period' | 'none';
export type LessonActivityType =
  | 'khoi_dong'
  | 'hinh_thanh_kien_thuc'
  | 'luyen_tap'
  | 'van_dung';

export const MAX_LESSON_PERIODS = 10;
export const MAX_TUTORING_SESSIONS = 12;
export const DEFAULT_BOOK_SERIES_KNTT = 'Kết nối tri thức với cuộc sống (CT GDPT 2018)';

export function sanitizeScienceFormulaText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return formatMathForVN(restoreLatexControlCharsInText(raw)).trim();
}

export const LESSON_PLAN_TYPE_META: ReadonlyArray<{
  type: LessonPlanType;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    type: 'standard',
    label: 'Bài học chuẩn',
    shortLabel: 'Bài học chuẩn',
    description: 'Kế hoạch bài dạy bài học/chủ đề chuẩn SGK Kết nối tri thức với cuộc sống (CV 5512).',
  },
  {
    type: 'specialized_topic',
    label: 'Chuyên đề học tập',
    shortLabel: 'Chuyên đề học tập',
    description: 'Chuyên đề học tập CT GDPT 2018 & KNTT, nhấn mạnh khám phá, thực hành và vận dụng.',
  },
  {
    type: 'local_education',
    label: 'Giáo dục địa phương',
    shortLabel: 'Giáo dục địa phương',
    description: 'Tích hợp ngữ liệu, số liệu thực tiễn địa phương, di tích, kinh tế – xã hội tỉnh/thành phố.',
  },
  {
    type: 'inclusive_education',
    label: 'Giáo dục hòa nhập (có HS khuyết tật)',
    shortLabel: 'Giáo dục hòa nhập',
    description: 'Điều chỉnh mục tiêu vừa sức, học liệu hỗ trợ và hình thức tổ chức ngay trong giờ học chung.',
  },
];

export const INCLUSIVE_DISABILITY_META: ReadonlyArray<{
  type: InclusiveDisabilityType;
  label: string;
  objectiveAdjustment: string;
  materialSupport: string;
  classroomAdjustment: string;
}> = [
  {
    type: 'tri_tue',
    label: 'Khuyết tật trí tuệ / học tập',
    objectiveAdjustment:
      'Nhận biết được ý chính cốt lõi ở mức độ đơn giản, làm theo mẫu hướng dẫn từng bước và tham gia trả lời câu hỏi gợi mở vừa sức.',
    materialSupport:
      'Phiếu học tập chia nhỏ từng bước (gợi ý khung điền từ/mẫu ví dụ trực quan, cỡ chữ rõ).',
    classroomAdjustment:
      'Chia nhiệm vụ thành từng chặng ngắn có ví dụ mẫu; ghép đôi bạn cùng tiến hỗ trợ; động viên kịp thời mọi cố gắng của học sinh.',
  },
  {
    type: 'van_dong',
    label: 'Khuyết tật vận động',
    objectiveAdjustment:
      'Hoàn thành đầy đủ mục tiêu nhận thức của bài học thông qua hình thức trình bày miệng, đánh dấu phiếu hoặc thao tác phù hợp điều kiện vận động.',
    materialSupport:
      'Bố trí chỗ ngồi thuận tiện di chuyển, phiếu in sẵn dạng khoanh/nối để giảm tải chép tay dài.',
    classroomAdjustment:
      'Không yêu cầu di chuyển nhiều hoặc lên bảng viết nhanh; ưu tiên trả lời tại chỗ, thảo luận nhóm tại bàn và có bạn hỗ trợ thao tác thực hành.',
  },
  {
    type: 'khiem_thi',
    label: 'Khiếm thị / nhìn kém',
    objectiveAdjustment:
      'Tiếp nhận kiến thức trọng tâm qua kênh thính giác, mô tả bằng lời rõ ràng hoặc tài liệu chữ phóng đại/nổi và tham gia thảo luận nhóm.',
    materialSupport:
      'Phiếu học tập/đề bài in cỡ chữ lớn (16–18pt), tương phản cao, mô tả bằng lời hình vẽ/đồ thị hoặc tệp audio/đọc màn hình hỗ trợ.',
    classroomAdjustment:
      'Sắp xếp ngồi bàn đầu gần bảng/GV; GV đọc to nội dung viết bảng, mô tả chi tiết hình minh họa/bảng biến thiên; hỗ trợ bạn đọc cùng nhóm.',
  },
  {
    type: 'khiem_thinh',
    label: 'Khiếm thính / nghe kém',
    objectiveAdjustment:
      'Nắm vững kiến thức cốt lõi qua kênh thị giác (chữ viết trên bảng, hình ảnh, sơ đồ, phiếu nhiệm vụ) và hoàn thành sản phẩm nhóm/cá nhân.',
    materialSupport:
      'Thẻ hướng dẫn nhiệm vụ viết ngắn gọn rõ ràng, hình ảnh minh họa, sơ đồ tóm tắt hoặc phụ đề chữ khi dùng video/trình chiếu.',
    classroomAdjustment:
      'GV nói rõ khẩu hình, hướng mặt về phía HS khi giảng; mọi yêu cầu chính đều ghi ngắn gọn lên bảng/phiếu; ưu tiên trao đổi qua giấy nháp và chỉ dẫn trực quan.',
  },
  {
    type: 'tu_ky_tang_dong',
    label: 'Rối loạn phổ tự kỷ / tăng động giảm chú ý',
    objectiveAdjustment:
      'Hoàn thành mục tiêu cốt lõi theo từng chặng thời gian ngắn, tuân thủ nhịp chuyển tiếp hoạt động rõ ràng trong không gian lớp học an toàn.',
    materialSupport:
      'Bảng lịch trình tiết học trực quan theo từng bước (Checklist 3–4 gạch đầu dòng), phiếu bài tập cấu trúc rõ ràng, ít chi tiết gây nhiễu.',
    classroomAdjustment:
      'Báo trước khi chuyển hoạt động; chia nhiệm vụ thành bước 5–7 phút rõ điểm kết thúc; bố trí chỗ ngồi ổn định ít xao nhãng cùng bạn hỗ trợ bình tĩnh.',
  },
];

export const LESSON_ACTIVITY_META: Array<{
  type: LessonActivityType;
  orderNumber: number;
  shortLabel: string;
  fullLabel: string;
}> = [
  {
    type: 'khoi_dong',
    orderNumber: 1,
    shortLabel: 'HĐ 1: Khởi động',
    fullLabel: 'Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)',
  },
  {
    type: 'hinh_thanh_kien_thuc',
    orderNumber: 2,
    shortLabel: 'HĐ 2: Hình thành kiến thức',
    fullLabel: 'Hoạt động 2: Hình thành kiến thức mới',
  },
  {
    type: 'luyen_tap',
    orderNumber: 3,
    shortLabel: 'HĐ 3: Luyện tập',
    fullLabel: 'Hoạt động 3: Luyện tập',
  },
  {
    type: 'van_dung',
    orderNumber: 4,
    shortLabel: 'HĐ 4: Vận dụng',
    fullLabel: 'Hoạt động 4: Vận dụng',
  },
];

export const DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES: LessonActivityType[] = ['luyen_tap'];

export const THCS_GRADES = [6, 7, 8, 9] as const;
export const THPT_GRADES = [10, 11, 12] as const;
export const ALL_LESSON_GRADES = [6, 7, 8, 9, 10, 11, 12] as const;

export const THCS_SUBJECTS: readonly string[] = [
  'Khoa học tự nhiên (KHTN)',
  'Lịch sử và Địa lí',
  'Giáo dục công dân (GDCD)',
  'Toán học',
  'Ngữ văn',
  'Tiếng Anh',
  'Tin học',
  'Công nghệ',
  'Âm nhạc',
  'Mĩ thuật',
  'Giáo dục thể chất (GDTC)',
  'Hoạt động trải nghiệm, hướng nghiệp (HĐTN-HN)',
] as const;

export const THPT_SUBJECTS: readonly string[] = [
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Tiếng Anh',
  'Lịch sử',
  'Địa lí',
  'GDKT & PL',
  'Công nghệ',
  'Âm nhạc',
  'Mĩ thuật',
  'Giáo dục thể chất (GDTC)',
  'Hoạt động trải nghiệm, hướng nghiệp (HĐTN-HN)',
] as const;

export function inferEducationLevelFromGrade(grade: number): EducationLevel {
  return grade >= 6 && grade <= 9 ? 'THCS' : 'THPT';
}

export function getSubjectsForEducationLevel(level: EducationLevel): readonly string[] {
  return level === 'THCS' ? THCS_SUBJECTS : THPT_SUBJECTS;
}

export function normalizeLessonSubjectForLevel(
  rawSubject: string | undefined,
  level: EducationLevel,
  promptContext = ''
): string {
  const allowed = getSubjectsForEducationLevel(level);
  const src = `${rawSubject || ''} ${promptContext}`.toLowerCase();

  if (rawSubject && allowed.includes(rawSubject)) {
    return rawSubject;
  }

  if (level === 'THCS') {
    if (/(?:khtn|khoa\s*h[ọo]c\s*t[ựư]\s*nhi[êe]n|v[ậa]t\s*l[ýí]|h[óo]a\s*h[ọo]c|sinh\s*h[ọo]c)/i.test(src)) {
      return 'Khoa học tự nhiên (KHTN)';
    }
    if (/(?:l[ịi]ch\s*s[ửư].*đ[ịi]a|đ[ịi]a\s*l[íý].*l[ịi]ch\s*s[ửư]|l[ịi]ch\s*s[ửư]|đ[ịi]a\s*l[íý])/i.test(src)) {
      return 'Lịch sử và Địa lí';
    }
    if (/(?:gdcd|c[ôo]ng\s*d[âa]n|ph[áa]p\s*lu[ậa]t|đ[ạa]o\s*đ[ứu]c)/i.test(src)) {
      return 'Giáo dục công dân (GDCD)';
    }
  } else {
    if (/(?:v[ậa]t\s*l[ýí]|l[ýí]\s*1[012]\b|đ[ộo]ng\s*l[ựu]c|nhi[ệe]t\s*đ[ộo]ng|quang\s*h[ọo]c|dao\s*đ[ộo]ng|s[óo]ng)/i.test(src)) {
      return 'Vật lí';
    }
    if (/(?:h[óo]a\s*h[ọo]c|h[óo]a\s*1[012]\b|este|lipit|ph[ảa]n\s*[ứu]ng|mol\b|o-h|hidrocacbon)/i.test(src)) {
      return 'Hóa học';
    }
    if (/(?:sinh\s*h[ọo]c|sinh\s*1[012]\b|di\s*truy[ềe]n|adn|arn|quang\s*h[ợo]p|t[ếe]\s*b[àa]o|ti[ếe]n\s*h[óo]a)/i.test(src)) {
      return 'Sinh học';
    }
    if (/(?:l[ịi]ch\s*s[ửư]|s[ửu]\s*1[012]\b|chi[ếe]n\s*tranh|c[áa]ch\s*m[ạa]ng)/i.test(src)) {
      return 'Lịch sử';
    }
    if (/(?:đ[ịi]a\s*l[íý]|đ[ịi]a\s*1[012]\b|v[ùu]ng\s*kinh\s*t[ếe]|atlat|kh[íi]\s*h[ậa]u)/i.test(src)) {
      return 'Địa lí';
    }
    if (/(?:gdkt|kinh\s*t[ếe].*ph[áa]p\s*lu[ậa]t|gi[áa]o\s*d[ụu]c\s*c[ôo]ng\s*d[âa]n)/i.test(src)) {
      return 'GDKT & PL';
    }
  }

  if (/(?:ti[ếe]ng\s*anh|english|reading|speaking|listening|writing|vocabulary)/i.test(src)) {
    return 'Tiếng Anh';
  }
  if (/(?:ng[ữư]\s*v[ăa]n|v[ăa]n\s*h[ọo]c|ngh[ịi]\s*lu[ậa]n|th[ơo]|truy[ệe]n)/i.test(src)) {
    return 'Ngữ văn';
  }
  if (/(?:tin\s*h[ọo]c|python|thu[ậa]t\s*to[áa]n|l[ậa]p\s*tr[ìi]nh|csdl|c[ơo]\s*s[ởơ]\s*d[ữữ]\s*li[ệe]u|scratch)/i.test(src)) {
    return 'Tin học';
  }
  if (/(?:c[ôo]ng\s*ngh[ệe]|k[ĩi]\s*thu[ậa]t\s*c[ôo]ng|tr[ồo]ng\s*tr[ọo]t|ch[ăa]n\s*nu[ôo]i|m[ạa]ch\s*đi[ệe]n)/i.test(src)) {
    return 'Công nghệ';
  }
  if (/(?:[âa]m\s*nh[ạa]c|h[áa]t|nh[ạa]c\s*l[ýí]|ti[ếe]t\s*t[ấa]u)/i.test(src)) {
    return 'Âm nhạc';
  }
  if (/(?:m[ĩi]\s*thu[ậa]t|m[ỹy]\s*thu[ậa]t|h[ộo]i\s*h[ọo]a|đi[êe]u\s*kh[ắa]c|t[ạa]o\s*h[ìi]nh)/i.test(src)) {
    return 'Mĩ thuật';
  }
  if (/(?:gdtc|th[ểe]\s*ch[ấa]t|th[ểe]\s*d[ụu]c|b[óo]ng\s*đ[áa]|đi[ềe]n\s*kinh|c[ầa]u\s*l[ôo]ng)/i.test(src)) {
    return 'Giáo dục thể chất (GDTC)';
  }
  if (/(?:hđtn|tr[ảa]i\s*nghi[ệe]m|h[ướu][ơo]ng\s*nghi[ệe]p)/i.test(src)) {
    return 'Hoạt động trải nghiệm, hướng nghiệp (HĐTN-HN)';
  }
  if (/(?:to[áa]n|h[àa]m\s*s[ốo]|đ[ạa]o\s*h[àa]m|t[íi]ch\s*ph[âa]n|h[ìi]nh\s*h[ọo]c|tam\s*gi[áa]c|ph[ươu][ơo]ng\s*tr[ìi]nh)/i.test(src)) {
    return 'Toán học';
  }

  return allowed[0] || 'Toán học';
}

export interface DigitalCompetencyDomainInfo {
  domainNumber: number;
  domainName: string;
  subCodes: Array<{ code: string; title: string }>;
}

/**
 * Khung năng lực số cho người học ban hành kèm Thông tư 02/2025/TT-BGDĐT (6 miền năng lực).
 */
export const DIGITAL_COMPETENCY_DOMAINS_TT02_2025: readonly DigitalCompetencyDomainInfo[] = [
  {
    domainNumber: 1,
    domainName: 'Khai thác dữ liệu và thông tin',
    subCodes: [
      { code: '1.1', title: 'Duyệt, tìm kiếm và lọc dữ liệu, thông tin và nội dung số' },
      { code: '1.2', title: 'Đánh giá dữ liệu, thông tin và nội dung số' },
      { code: '1.3', title: 'Quản lí dữ liệu, thông tin và nội dung số' },
    ],
  },
  {
    domainNumber: 2,
    domainName: 'Giao tiếp và hợp tác trong môi trường số',
    subCodes: [
      { code: '2.1', title: 'Tương tác thông qua công nghệ số' },
      { code: '2.2', title: 'Chia sẻ thông tin và nội dung thông qua công nghệ số' },
      { code: '2.3', title: 'Thực hiện trách nhiệm công dân thông qua công nghệ số' },
      { code: '2.4', title: 'Hợp tác thông qua công nghệ số' },
    ],
  },
  {
    domainNumber: 3,
    domainName: 'Sáng tạo nội dung số',
    subCodes: [
      { code: '3.1', title: 'Phát triển nội dung số' },
      { code: '3.2', title: 'Tích hợp và tạo lập lại nội dung số' },
      { code: '3.3', title: 'Thực thi bản quyền và giấy phép' },
      { code: '3.4', title: 'Lập trình (giải thuật/kịch bản số)' },
    ],
  },
  {
    domainNumber: 4,
    domainName: 'An toàn trong môi trường số',
    subCodes: [
      { code: '4.1', title: 'Bảo vệ thiết bị' },
      { code: '4.2', title: 'Bảo vệ dữ liệu cá nhân và quyền riêng tư' },
      { code: '4.3', title: 'Bảo vệ sức khỏe và an sinh số' },
      { code: '4.4', title: 'Bảo vệ môi trường' },
    ],
  },
  {
    domainNumber: 5,
    domainName: 'Giải quyết vấn đề trong môi trường số',
    subCodes: [
      { code: '5.1', title: 'Giải quyết các vấn đề kĩ thuật' },
      { code: '5.2', title: 'Xác định nhu cầu và giải pháp công nghệ' },
      { code: '5.3', title: 'Sử dụng sáng tạo công nghệ số' },
      { code: '5.4', title: 'Xác định lỗ hổng năng lực số' },
    ],
  },
  {
    domainNumber: 6,
    domainName: 'Ứng dụng Trí tuệ nhân tạo (AI)',
    subCodes: [
      { code: '6.1', title: 'Hiểu biết về trí tuệ nhân tạo' },
      { code: '6.2', title: 'Sử dụng trí tuệ nhân tạo có đạo đức và trách nhiệm' },
      { code: '6.3', title: 'Đánh giá các công cụ và sản phẩm trí tuệ nhân tạo' },
    ],
  },
] as const;

export function getDigitalLevelSuffixForGrade(grade: number): string {
  if (grade >= 6 && grade <= 7) return 'TC1';
  if (grade >= 8 && grade <= 9) return 'TC2';
  return 'NC1';
}

export interface SubjectDigitalToolProfile {
  digitalTools: string[];
  competencyExamples: string[];
  pedagogyFocus: string;
}

export function getSubjectDigitalToolProfile(
  subject: string,
  grade: number
): SubjectDigitalToolProfile {
  const lvl = getDigitalLevelSuffixForGrade(grade);

  if (subject === 'Toán học') {
    return {
      digitalTools: [
        'GeoGebra (vẽ đồ thị, hình học động 2D/3D)',
        'Desmos Graphing Calculator',
        'Máy tính cầm tay / Casio Emulator',
        'Quizizz / Google Forms kiểm tra nhanh',
      ],
      competencyExamples: [
        `1.1.${lvl}a (Khai thác mô hình đồ thị trên GeoGebra/Desmos)`,
        `5.2.${lvl}a (Sử dụng công cụ phần mềm toán học kiểm chứng & giải quyết bài toán)`,
        `3.1.${lvl}a (Tạo sản phẩm trình bày/hình vẽ toán học số)`,
      ],
      pedagogyFocus:
        'Sử dụng GeoGebra/Desmos giúp học sinh trực quan hóa khái niệm, dự đoán tính chất, đối chiếu biến thiên và trình bày lời giải toán chuẩn LaTeX.',
    };
  }

  if (
    subject === 'Khoa học tự nhiên (KHTN)' ||
    subject === 'Vật lí' ||
    subject === 'Hóa học' ||
    subject === 'Sinh học'
  ) {
    return {
      digitalTools: [
        'PhET Interactive Simulations (mô phỏng thí nghiệm ảo)',
        'Video quan sát thí nghiệm & cấu trúc vi mô/tế bào 3D',
        'Bảng tính Google Sheets / Excel thu thập & xử lí số liệu đo',
        'Ứng dụng cảm biến thực hành hoặc Quizizz',
      ],
      competencyExamples: [
        `1.1.${lvl}a (Khai thác dữ liệu từ mô phỏng thí nghiệm ảo PhET / video vi mô)`,
        `5.2.${lvl}a (Dùng phần mềm mô phỏng/bảng tính phân tích số liệu và giải thích hiện tượng)`,
        `2.2.${lvl}b (Chia sẻ báo cáo kết quả thực hành qua Padlet/nhóm học tập số)`,
      ],
      pedagogyFocus:
        subject === 'Khoa học tự nhiên (KHTN)'
          ? 'Nêu rõ mạch kiến thức/phân môn (Chất và sự biến đổi của chất / Năng lượng và sự biến đổi / Vật sống / Trái Đất và bầu trời), kết hợp thực hành trực tiếp với mô phỏng PhET.'
          : 'Kết hợp thí nghiệm thực tiễn với mô phỏng ảo PhET/vi mô, giúp học sinh thu thập – xử lí dữ liệu thực nghiệm trên bảng tính và thuyết trình khoa học.',
    };
  }

  if (
    subject === 'Lịch sử và Địa lí' ||
    subject === 'Lịch sử' ||
    subject === 'Địa lí' ||
    subject === 'Giáo dục công dân (GDCD)' ||
    subject === 'GDKT & PL'
  ) {
    return {
      digitalTools: [
        'Google Earth / Google Maps (bản đồ số, địa hình & tọa độ)',
        'Lược đồ lịch sử – địa lí tương tác & Atlat số',
        'Bảo tàng ảo 3D / Phim tư liệu lịch sử – kinh tế số',
        'Biểu đồ tương tác & Padlet thảo luận tình huống',
      ],
      competencyExamples: [
        `1.2.${lvl}a (Khai thác, đối chiếu độ tin cậy tư liệu lịch sử / số liệu thống kê – bản đồ số)`,
        `2.4.${lvl}a (Thảo luận, đồng kiến tạo bản đồ tư duy / hồ sơ tình huống trên Padlet/Canva)`,
        `3.1.${lvl}a (Thiết kế infographic / bài thuyết trình số về di sản hoặc tình huống pháp luật – kinh tế)`,
      ],
      pedagogyFocus:
        subject === 'Lịch sử và Địa lí'
          ? 'Nêu rõ phân môn (Phân môn Lịch sử hoặc Phân môn Địa lí) và khai thác bản đồ số Google Earth, bảo tàng ảo 3D, lược đồ tương tác để phát triển tư duy không gian và thời gian.'
          : 'Khai thác bản đồ số, tư liệu gốc, biểu đồ động và phân tích tình huống thực tiễn thông qua nền tảng hợp tác số an toàn, có kiểm chứng nguồn tin.',
    };
  }

  if (subject === 'Tin học' || subject === 'Công nghệ') {
    return {
      digitalTools: [
        subject === 'Tin học'
          ? 'Môi trường lập trình trực quan / Python / IDE trực tuyến & LMS'
          : 'Tinkercad / Phần mềm mô phỏng mạch – vẽ kĩ thuật số',
        'Kho lưu trữ tệp trực tuyến Google Drive / Git',
        'Bảng kiểm rubric số & Google Forms',
      ],
      competencyExamples: [
        `3.4.${lvl}a (Thiết kế kịch bản, thuật toán hoặc mô hình thiết kế kĩ thuật số)`,
        `5.1.${lvl}a (Phát hiện, gỡ lỗi kĩ thuật và tối ưu quy trình thực hiện)`,
        `4.2.${lvl}a (Tuân thủ an toàn thông tin, bản quyền và đạo đức số)`,
      ],
      pedagogyFocus:
        'Thực hành giải quyết vấn đề trên công cụ số, tạo lập sản phẩm kĩ thuật số hoàn chỉnh và đánh giá quy trình theo tiêu chí an toàn – bản quyền.',
    };
  }

  return {
    digitalTools: [
      'Padlet (bảng tương tác chia sẻ sản phẩm & thảo luận nhóm)',
      'Canva (thiết kế infographic, poster, thẻ học tập)',
      'Quizizz / Google Forms (kiểm tra, phản hồi tức thì)',
      subject === 'Tiếng Anh'
        ? 'Công cụ luyện phát âm – nghe tương tác (YouGlish, từ điển số phát âm chuẩn)'
        : 'Tư liệu đa phương tiện (audio, video minh họa chuẩn GDPT 2018)',
    ],
    competencyExamples: [
      `1.1.${lvl}a (Tìm kiếm và chọn lọc học liệu số phục vụ nhiệm vụ bài học)`,
      `2.2.${lvl}b (Chia sẻ bài viết/sản phẩm ngôn ngữ – nghệ thuật qua Padlet/nền tảng lớp học)`,
      `3.1.${lvl}a (Biên tập sản phẩm số sáng tạo trên Canva/slide nhóm)`,
    ],
    pedagogyFocus:
      'Tổ chức hoạt động trải nghiệm giao tiếp, hợp tác và sáng tạo sản phẩm đa phương tiện qua Padlet, Canva, Quizizz phù hợp tâm lí lứa tuổi.',
  };
}

export interface DigitalCompetencyIndicator {
  code: string;
  domainName: string;
  manifestation: string;
  activityRef: string;
}

export interface LessonActivity5512 {
  id: string;
  orderNumber: number;
  activityType: LessonActivityType;
  title: string;
  durationMinutes: number;
  hasDigitalIntegration: boolean;
  digitalCompetencyTag: string;
  objectives: string;
  content: string;
  products: string;
  inclusiveSupport?: string;
  organization: {
    transfer: string;
    execution: string;
    reporting: string;
    conclusion: string;
  };
}

export interface LessonPeriodSection {
  periodNumber: number;
  periodTitle: string;
  mainFocus: string;
  durationMinutes: number;
  hasDigitalIntegration: boolean;
  digitalCompetencyTag: string;
  activities: LessonActivity5512[];
}

export interface LessonWorksheetAppendix {
  id: string;
  title: string;
  purpose: string;
  columns: string[];
  rows: string[][];
  bodyText: string;
}

export interface LessonPlan5512Document {
  id?: string;
  teacherId?: string;
  createdAt?: string;
  updatedAt?: string;
  modelUsed?: string;

  schoolName: string;
  departmentName: string;
  teacherName: string;
  title: string;
  educationLevel: EducationLevel;
  subject: string;
  grade: number;
  periods: number;
  durationText: string;
  lessonPlanType?: LessonPlanType;
  knttAlignmentNote?: string;
  localRegionNote?: string;
  ppctLessonLabel?: string;
  inclusiveDisabilities?: InclusiveDisabilityType[];
  inclusiveNote?: string;
  digitalLevel: DigitalIntegrationLevel;
  digitalScope?: DigitalScopeMode;
  digitalPeriodNumbers?: number[];
  digitalPeriodActivities?: Record<number, LessonActivityType[]>;
  digitalActivities?: LessonActivityType[];
  bookSeries: string;
  promptText: string;
  curriculumBranch?: string;

  objectives: {
    knowledge: string[];
    generalCompetencies: string[];
    subjectCompetencies: string[];
    digitalCompetencies: DigitalCompetencyIndicator[];
    qualities: string[];
    inclusiveObjectives?: string[];
  };

  equipmentAndMaterials: {
    teacherTraditional: string[];
    teacherDigital: string[];
    studentTraditional: string[];
    studentDigital: string[];
  };

  activities: LessonActivity5512[];
  periodPlans?: LessonPeriodSection[];
  appendices: LessonWorksheetAppendix[];
  homework: string;
}

export interface PpctLessonItem {
  id: string;
  orderNumber: number;
  lessonLabel: string;
  title: string;
  periods: number;
  weekRange?: string;
  lessonPlanType?: LessonPlanType;
  selected: boolean;
}

export interface TutoringExerciseItem {
  id: string;
  orderNumber: number;
  level: 'Cơ bản' | 'Củng cố' | 'Vận dụng / Ôn thi';
  prompt: string;
  detailedSolution: string;
}

export interface TutoringProblemTypeGroup {
  id: string;
  typeNumber: number;
  typeName: string;
  method: string;
  examples: TutoringExerciseItem[];
  practiceExercises: TutoringExerciseItem[];
}

export interface TutoringWorksheetQuestion {
  orderNumber: number;
  levelTag: string;
  prompt: string;
}

export interface TutoringWorksheetSection {
  title: string;
  instructions: string;
  questions: TutoringWorksheetQuestion[];
}

export interface TutoringSessionDocument {
  id: string;
  sessionNumber: number;
  sessionTitle: string;
  durationMinutes: number;
  targetAudience: string;
  hasDigitalIntegration: boolean;
  digitalCompetencyTag: string;
  objectives: string[];
  coreKnowledgeSummary: string[];
  inclusiveSupport?: string;
  localContextNote?: string;
  problemTypes: TutoringProblemTypeGroup[];
  worksheet: TutoringWorksheetSection;
}

export interface TutoringCollectionDocument {
  id?: string;
  title: string;
  subject: string;
  grade: number;
  educationLevel: EducationLevel;
  bookSeries: string;
  lessonPlanType: LessonPlanType;
  localRegionNote?: string;
  inclusiveDisabilities?: InclusiveDisabilityType[];
  inclusiveNote?: string;
  totalSessions: number;
  minutesPerSession: number;
  tutoringGoal: string;
  schoolName: string;
  departmentName: string;
  teacherName: string;
  knttAlignmentNote?: string;
  digitalLevel: DigitalIntegrationLevel;
  digitalScope?: DigitalScopeMode;
  digitalPeriodNumbers?: number[];
  digitalActivities?: LessonActivityType[];
  sessions: TutoringSessionDocument[];
  modelUsed?: string;
}

export interface ExtractedLessonPlanPromptHints {
  grade: number;
  educationLevel: EducationLevel;
  subject: string;
  lessonTitle: string;
  periods: number;
  lessonPlanType: LessonPlanType;
  inclusiveDisabilities: InclusiveDisabilityType[];
  digitalLevel: DigitalIntegrationLevel;
  digitalActivities?: LessonActivityType[];
}

export function getSubjectNotationRules(subject: string): string {
  if (subject === 'Toán học') {
    return `QUY CHUẨN KÝ HIỆU & CÔNG THỨC TOÁN HỌC (BẮT BUỘC):
- Bọc mọi biểu thức Toán trong cặp \`$...$\` (nội tuyến) hoặc \`$$...$$\` (công thức riêng dòng); tuyệt đối không viết biểu thức thô thiếu ngoặc làm sai nghĩa (VD viết \`\\frac{2x-1}{x+1}\`, không viết \`2x-1/x+1\`).
- Chuẩn hóa đủ dạng: phân số \`\\frac{a}{b}\`, lũy thừa \`x^{2n}\`, căn thức \`\\sqrt{x^2+1}\`, \`\\sqrt[3]{x}\`, giới hạn \`\\lim\\limits_{x \\to x_0} f(x)\`, nguyên hàm/tích phân \`\\int\\limits_a^b f(x)\\,dx\`, vectơ \`\\vec{a}\`, \`\\overrightarrow{AB}\`, hệ phương trình \`\\begin{cases} ... \\\\ ... \\end{cases}\`, tập hợp & kí hiệu logic \`\\mathbb{R}, \\in, \\notin, \\subset, \\cup, \\cap, \\varnothing, \\Rightarrow, \\Leftrightarrow\`.`;
  }
  if (subject === 'Vật lí') {
    return `QUY CHUẨN KÝ HIỆU & CÔNG THỨC VẬT LÍ (BẮT BUỘC):
- Bọc biểu thức trong \`$...$\` / \`$$...$$\`, ghi chuẩn chỉ số dưới/trên: \`v_0, a_x, m_1, \\Delta t, \\omega, \\varphi_0, \\lambda, ^{238}_{92}\\text{U}\`; vectơ lực/vận tốc/trường: \`\\vec{F}, \\vec{v}, \\vec{a}, \\vec{E}, \\vec{B}\`; phân số: \`\\frac{v^2 - v_0^2}{2s}\`, \`\\frac{1}{2}mv^2\`.
- Kí hiệu chuẩn đơn vị SI bên trong \`\\text{...}\`: \`\\text{m/s}, \\text{m/s}^2, \\text{N}, \\text{J}, \\text{W}, \\text{V}, \\text{A}, \\Omega, \\text{Hz}, \\mu\\text{C}, ^\\circ\\text{C}, \\text{K}\`; phép xấp xỉ/tỉ lệ dùng \`\\approx, \\sim, \\propto\`.`;
  }
  if (subject === 'Hóa học') {
    return `QUY CHUẨN KÝ HIỆU & PHƯƠNG TRÌNH HÓA HỌC (BẮT BUỘC):
- Mọi công thức phân tử, ion và phương trình hóa học BẮT BUỘC bọc bằng \`\\ce{...}\` bên trong \`$...$\` hoặc \`$$...$$\`.
- Chỉ số nguyên tử, ion & điện tích rõ ràng (\`\\ce{H2SO4}\`, \`\\ce{Fe^{3+}}\`, \`\\ce{SO4^{2-}}\`, \`\\ce{NH4+}\`), trạng thái (\`\\ce{H2O(l)}\`, \`\\ce{CO2(g)}\`, \`\\ce{NaCl(aq)}\`, \`\\ce{Fe(s)}\`).
- Phương trình phản ứng viết trên 1 dòng liên tục (không gãy dòng giữa phương trình), mũi tên chuẩn một chiều \`->[t^\\circ, \\text{xt}]\` hoặc thuận nghịch \`<=>[t^\\circ, p, \\text{xt}]\`, kết tủa \`\\downarrow\`, bay hơi \`\\uparrow\`, kèm \`\\Delta_r H^\\circ_{298}\` đúng chuẩn KNTT.`;
  }
  if (subject === 'Sinh học') {
    return `QUY CHUẨN KÝ HIỆU & CÔNG THỨC SINH HỌC (BẮT BUỘC):
- Chuẩn kí hiệu di truyền & phép lai trong \`$...$\`: \`$P$\`, \`$P_{tc}$\`, \`$G$\`, \`$F_1$\`, \`$F_2$\`, dấu lai \`$\\times$\` (VD: \`$P: AaBb \\times aabb$\`, \`$X^A X^a \\times X^A Y$\`, \`$\\frac{AB}{ab}$\`, tỉ lệ kiểu hình \`$3 : 1$\`, \`$9 : 3 : 3 : 1$\`).
- Chuẩn công thức tính toán sinh học: \`$N = \\frac{2L}{3{,}4}$\`, \`$C = \\frac{N}{20}$\`, \`$L = 3{,}4 \\cdot \\frac{N}{2}$\`, \`$2^k$\`, kèm đơn vị chuẩn (\`\\text{bp}, \\text{nu}, \\text{aa}, \\text{kb}, \\text{kCal}, \\mu\\text{m}, \\text{\\AA}\`).`;
  }
  if (subject === 'Khoa học tự nhiên (KHTN)') {
    return `QUY CHUẨN KÝ HIỆU KHTN (LÍ – HÓA – SINH, BẮT BUỘC):
- Công thức Vật lí: chuẩn chỉ số dưới/trên, vectơ \`\\vec{F}\`, phân số \`\\frac{...}{...}\`, đơn vị SI (\`\\text{m/s}, \\text{N}, \\text{J}, \\text{W}, \\text{V}, \\text{A}, \\Omega, \\text{Hz}, ^\\circ\\text{C}\`).
- Công thức/Phương trình Hóa học: dùng \`$\\ce{...}$\` (\`\\ce{2H2(g) + O2(g) ->[t^\\circ] 2H2O(l)}\`, ion \`\\ce{Fe^{3+}}\`, mũi tên \`->\` / \`<=>\`).
- Kí hiệu Sinh học: \`$P$\`, \`$G$\`, \`$F_1$\`, \`$F_2$\`, phép lai \`$AA \\times aa$\`, đơn vị sinh học (\`bp, nu, kCal...\`).`;
  }
  return `QUY CHUẨN CÔNG THỨC KHOA HỌC: Nếu có biểu thức Toán/Lí/Hóa/Sinh học hoặc số liệu kí hiệu, trình bày gọn trong \`$...$\` hoặc \`$$...$$\` với dấu ngoặc và chỉ số trên/dưới rõ ràng.`;
}

export function getKnttSubjectCurriculumRules(
  subject: string,
  grade: number,
  lessonPlanType: LessonPlanType,
  localRegionNote?: string
): string {
  const modeNote =
    lessonPlanType === 'specialized_topic'
      ? `Chế độ CHUYÊN ĐỀ HỌC TẬP (CT GDPT 2018 – Sách Chuyên đề học tập Kết nối tri thức với cuộc sống lớp ${grade}): tập trung đúng mạch chuyên đề lựa chọn của bộ KNTT, tăng cường hoạt động khám phá, mô hình hóa, thực hành và vận dụng giải quyết bài toán/dự án chuyên đề.`
      : lessonPlanType === 'local_education'
      ? `Chế độ GIÁO DỤC ĐỊA PHƯƠNG (tích hợp Tài liệu Giáo dục địa phương gắn CT GDPT 2018 – KNTT lớp ${grade}): ${
          localRegionNote?.trim()
            ? `Gắn trực tiếp ngữ liệu, số liệu thực tế, di tích/kinh tế – văn hóa/môi trường của "${localRegionNote.trim()}".`
            : 'Gắn ngữ liệu thực tiễn, số liệu thống kê, di sản, nghề truyền thống, đặc điểm kinh tế – tự nhiên – xã hội của địa phương vào bài dạy.'
        }`
      : `Chế độ BÀI HỌC CHUẨN (SGK Kết nối tri thức với cuộc sống lớp ${grade} – CT GDPT 2018): bám đúng tên bài/mục lục, trình tự hình thành khái niệm – định lí – ví dụ – luyện tập – vận dụng của sách KNTT.`;

  if (subject === 'Toán học') {
    return `${modeNote}
- BẮT BUỘC dùng kí hiệu, định nghĩa và phạm vi kiến thức chuẩn SGK Toán ${grade} Kết nối tri thức với cuộc sống:
  + Đặc biệt với Toán 12 bài Khảo sát sự biến thiên và vẽ đồ thị hàm số: CHỈ khảo sát 3 dạng hàm chuẩn chương trình hiện hành: hàm bậc ba ($y = ax^3+bx^2+cx+d$), hàm phân thức hữu tỉ bậc nhất/bậc nhất ($y = \\frac{ax+b}{cx+d}$), và hàm phân thức bậc hai/bậc nhất có tiệm cận xiên ($y = \\frac{ax^2+bx+c}{px+q}$). TUYỆT ĐỐI KHÔNG đưa hàm trùng phương ($y = ax^4+bx^2+c$) hay kiến thức giảm tải của chương trình 2006.
  + Dùng đúng thuật ngữ/kí hiệu KNTT (tọa độ vectơ trong không gian $Oxyz$, khoảng biến thiên/tứ phân vị mẫu số liệu ghép nhóm, nguyên hàm/tích phân, xác suất có điều kiện & công thức Bayes...).`;
  }

  if (subject === 'Hóa học' || subject === 'Khoa học tự nhiên (KHTN)' || subject === 'Vật lí' || subject === 'Sinh học') {
    return `${modeNote}
- BẮT BUỘC dùng chuẩn danh pháp quốc tế IUPAC, đơn vị SI và kí hiệu SGK Kết nối tri thức lớp ${grade} (VD: biến thiên enthalpy chuẩn $\\Delta_r H^\\circ_{298}$, $\\ce{...}$ cân bằng phản ứng, thuật ngữ KHTN đúng phân môn và mạch kiến thức KNTT). Không lấy ví dụ/thuật ngữ chương trình cũ.`;
  }

  if (subject === 'Ngữ văn' || subject === 'Tiếng Anh') {
    return `${modeNote}
- Bám đúng cấu trúc đơn vị bài học (Ngữ văn: Đọc hiểu văn bản – Thực hành tiếng Việt – Viết – Nói và nghe; Tiếng Anh: Getting Started / Reading / Language / Speaking / Listening / Writing / Communication & Culture theo SGK Global Success – Kết nối tri thức lớp ${grade}). Không kéo ngữ liệu ngoài phạm vi sách KNTT khi đề không yêu cầu.`;
  }

  return `${modeNote}
- Trình bày đúng phạm vi nội dung, thuật ngữ, ví dụ đặc trưng và Yêu cầu cần đạt của bộ SGK Kết nối tri thức với cuộc sống lớp ${grade} môn ${subject}; không chèn kiến thức của chương trình cũ hoặc bộ sách khác ngoài phạm vi KNTT.`;
}

export function inferActivityTypeFromRef(ref: string): LessonActivityType | null {
  const lower = (ref || '').toLowerCase();
  if (/ho[ạa]t\s*đ[ộo]ng\s*1|hđ\s*1|kh[ởo]i\s*đ[ộo]ng|m[ởo]\s*đ[ầa]u/i.test(lower)) {
    return 'khoi_dong';
  }
  if (/ho[ạa]t\s*đ[ộo]ng\s*2|hđ\s*2|h[ìi]nh\s*th[àa]nh|ki[ếe]n\s*th[ứu]c\s*m[ớo]i/i.test(lower)) {
    return 'hinh_thanh_kien_thuc';
  }
  if (/ho[ạa]t\s*đ[ộo]ng\s*3|hđ\s*3|luy[ệe]n\s*t[ậa]p/i.test(lower)) {
    return 'luyen_tap';
  }
  if (/ho[ạa]t\s*đ[ộo]ng\s*4|hđ\s*4|v[ậa]n\s*d[ụu]ng/i.test(lower)) {
    return 'van_dung';
  }
  return null;
}

export function extractPeriodNumberFromRef(ref: string): number | null {
  const m = (ref || '').match(/ti[ếe]t\s*(\d{1,2})/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= MAX_LESSON_PERIODS ? n : null;
}

export function extractLessonPlanHintsFromPrompt(
  promptText: string,
  fallback?: {
    educationLevel?: EducationLevel;
    grade?: number;
    subject?: string;
    periods?: number;
    lessonPlanType?: LessonPlanType;
    digitalLevel?: DigitalIntegrationLevel;
  }
): ExtractedLessonPlanPromptHints {
  const raw = (promptText || '').trim();
  const lower = raw.toLowerCase();

  let grade = fallback?.grade && fallback.grade >= 6 && fallback.grade <= 12 ? fallback.grade : 12;
  const gradeExplicit = raw.match(
    /(?:l[ớo]p|kh[ốo]i|to[áa]n|khtn|v[ăa]n|anh|s[ửu]|đ[ịi]a|l[ýí]|h[óo]a|sinh|tin|gdcd|c[ôo]ng\s*ngh[ệe])\s*(6|7|8|9|10|11|12)\b/i
  );
  if (gradeExplicit) {
    grade = Number(gradeExplicit[1]);
  } else {
    const cleanedNoPeriods = raw.replace(/\b\d{1,2}\s*(?:ti[ếe]t|ph[úu]t)\b/gi, ' ');
    const numMatch = cleanedNoPeriods.match(/\b(6|7|8|9|10|11|12)\b/);
    if (numMatch) {
      grade = Number(numMatch[1]);
    }
  }

  let educationLevel: EducationLevel = inferEducationLevelFromGrade(grade);
  if (/\bthcs\b|c[ấa]p\s*2\b/i.test(lower)) {
    educationLevel = 'THCS';
    if (grade > 9) grade = 8;
  } else if (/\bthpt\b|c[ấa]p\s*3\b/i.test(lower)) {
    educationLevel = 'THPT';
    if (grade < 10) grade = 10;
  }

  const subject = normalizeLessonSubjectForLevel(fallback?.subject, educationLevel, raw);

  let periods =
    fallback?.periods && fallback.periods >= 1 && fallback.periods <= MAX_LESSON_PERIODS
      ? fallback.periods
      : 1;
  const periodMatch = raw.match(/\b(\d{1,2})\s*ti[ếe]t\b/i);
  if (periodMatch) {
    const val = Number(periodMatch[1]);
    if (val >= 1 && val <= MAX_LESSON_PERIODS) periods = val;
  }

  let lessonPlanType: LessonPlanType = fallback?.lessonPlanType || 'standard';
  if (/h[òo]a\s*nh[ậa]p|khuy[ếe]t\s*t[ậa]t|khi[ếe]m\s*th[ịi]|khi[ếe]m\s*th[íi]nh|t[ựư]\s*k[ỷy]|t[ăa]ng\s*đ[ộo]ng/i.test(lower)) {
    lessonPlanType = 'inclusive_education';
  } else if (/gi[áa]o\s*d[ụu]c\s*đ[ịi]a\s*ph[ươu][ơo]ng|gdđp|ng[ữữ]\s*li[ệe]u\s*đ[ịi]a\s*ph[ươu][ơo]ng/i.test(lower)) {
    lessonPlanType = 'local_education';
  } else if (/chuy[êe]n\s*đ[ềe]/i.test(lower)) {
    lessonPlanType = 'specialized_topic';
  }

  const inclusiveDisabilities: InclusiveDisabilityType[] = [];
  if (/tr[íi]\s*tu[ệe]|ch[ậa]m\s*ph[áa]t\s*tri[ểe]n|kh[óo]\s*kh[ăa]n\s*h[ọo]c\s*t[ậa]p/i.test(lower)) {
    inclusiveDisabilities.push('tri_tue');
  }
  if (/v[ậa]n\s*đ[ộo]ng/i.test(lower)) inclusiveDisabilities.push('van_dong');
  if (/khi[ếe]m\s*th[ịi]|nh[ìi]n\s*k[ée]m/i.test(lower)) inclusiveDisabilities.push('khiem_thi');
  if (/khi[ếe]m\s*th[íi]nh|nghe\s*k[ée]m/i.test(lower)) inclusiveDisabilities.push('khiem_thinh');
  if (/t[ựư]\s*k[ỷy]|t[ăa]ng\s*đ[ộo]ng|adhd/i.test(lower)) inclusiveDisabilities.push('tu_ky_tang_dong');
  if (lessonPlanType === 'inclusive_education' && inclusiveDisabilities.length === 0) {
    inclusiveDisabilities.push('tri_tue');
  }

  let digitalLevel: DigitalIntegrationLevel = fallback?.digitalLevel || 'co_ban';
  if (/chuy[êe]n\s*s[âa]u|to[àa]n\s*di[ệe]n|rubric\s*s[ốo]|d[ựu]\s*[áa]n\s*s[ốo]/i.test(lower)) {
    digitalLevel = 'chuyen_sau';
  } else if (/c[ơo]\s*b[ảa]n|nh[ẹe]\s*nh[àa]ng/i.test(lower)) {
    digitalLevel = 'co_ban';
  }

  const detectedActs: LessonActivityType[] = [];
  if (/kh[ởo]i\s*đ[ộo]ng|m[ởo]\s*đ[ầa]u/i.test(lower)) detectedActs.push('khoi_dong');
  if (/h[ìi]nh\s*th[àa]nh\s*ki[ếe]n\s*th[ứu]c/i.test(lower)) detectedActs.push('hinh_thanh_kien_thuc');
  if (/luy[ệe]n\s*t[ậa]p/i.test(lower)) detectedActs.push('luyen_tap');
  if (/v[ậa]n\s*d[ụu]ng/i.test(lower)) detectedActs.push('van_dung');

  let lessonTitle = '';
  const titleMatch = raw.match(
    /(?:b[àa]i|ch[ủu]\s*đ[ềe]|chuy[êe]n\s*đ[ềe])\s*:?\s*["“]?([^,\.\n”"]+?)["”]?(?=(?:,|\.|;|\s+\d{1,2}\s*ti[ếe]t|\s+t[íi]ch\s*h[ợo]p|\s+l[ồo]ng\s*gh[ée]p|\s+b[áa]m\s*s[áa]t|\s+sgk|$))/i
  );
  if (titleMatch && titleMatch[1].trim().length >= 3) {
    lessonTitle = titleMatch[1].trim();
  }

  return {
    grade,
    educationLevel,
    subject,
    lessonTitle,
    periods,
    lessonPlanType,
    inclusiveDisabilities,
    digitalLevel,
    ...(detectedActs.length > 0 ? { digitalActivities: detectedActs } : {}),
  };
}

function cleanStrList(val: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(val)) {
    const cleaned = val
      .map((item) => (typeof item === 'string' ? sanitizeScienceFormulaText(item) : ''))
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/\r?\n+/)
      .map((s) => sanitizeScienceFormulaText(s.replace(/^[-•*]\s*/, '')))
      .filter(Boolean);
  }
  return fallback;
}

const DEFAULT_ACTIVITY_TITLES: Record<LessonActivityType, string> = {
  khoi_dong: 'Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)',
  hinh_thanh_kien_thuc: 'Hoạt động 2: Hình thành kiến thức mới',
  luyen_tap: 'Hoạt động 3: Luyện tập',
  van_dung: 'Hoạt động 4: Vận dụng',
};

const ACTIVITY_ORDER_TYPES: LessonActivityType[] = [
  'khoi_dong',
  'hinh_thanh_kien_thuc',
  'luyen_tap',
  'van_dung',
];

const DEFAULT_DURATIONS_BY_TYPE: Record<LessonActivityType, number> = {
  khoi_dong: 5,
  hinh_thanh_kien_thuc: 18,
  luyen_tap: 14,
  van_dung: 8,
};

function buildFallbackIndicatorForActivity(
  type: LessonActivityType,
  lvl: string,
  subjectTool: string
): DigitalCompetencyIndicator {
  if (type === 'khoi_dong') {
    return {
      code: `1.1.${lvl}a`,
      domainName: 'Khai thác dữ liệu và thông tin',
      manifestation: 'Quan sát, trả lời nhanh câu hỏi gợi mở qua học liệu trực quan/trắc nghiệm ngắn.',
      activityRef: 'Hoạt động 1',
    };
  }
  if (type === 'hinh_thanh_kien_thuc') {
    return {
      code: `1.1.${lvl}a`,
      domainName: 'Khai thác dữ liệu và thông tin',
      manifestation: `Khai thác học liệu trực quan (${subjectTool}) hỗ trợ khám phá kiến thức mới theo hướng dẫn của giáo viên.`,
      activityRef: 'Hoạt động 2',
    };
  }
  if (type === 'luyen_tap') {
    return {
      code: `5.2.${lvl}a`,
      domainName: 'Giải quyết vấn đề trong môi trường số',
      manifestation: `Sử dụng công cụ số phù hợp (${subjectTool}) để kiểm chứng kết quả hoặc luyện tập củng cố.`,
      activityRef: 'Hoạt động 3',
    };
  }
  return {
    code: `2.2.${lvl}b`,
    domainName: 'Giao tiếp và hợp tác',
    manifestation: 'Tìm kiếm thêm tư liệu thực tiễn có chọn lọc hoặc chia sẻ sản phẩm học tập ngắn đúng quy tắc an toàn số.',
    activityRef: 'Hoạt động 4',
  };
}

const VALID_DISABILITY_SET = new Set<InclusiveDisabilityType>(
  INCLUSIVE_DISABILITY_META.map((m) => m.type)
);

function normalizeInclusiveDisabilities(
  rawList: unknown,
  lessonPlanType: LessonPlanType
): InclusiveDisabilityType[] {
  if (lessonPlanType !== 'inclusive_education') return [];
  const filtered = Array.isArray(rawList)
    ? Array.from(
        new Set(
          rawList.filter((item): item is InclusiveDisabilityType =>
            typeof item === 'string' && VALID_DISABILITY_SET.has(item as InclusiveDisabilityType)
          )
        )
      )
    : [];
  return filtered.length > 0 ? filtered : ['tri_tue'];
}

function buildDefaultInclusiveSupportHint(
  disabilities: InclusiveDisabilityType[],
  inclusiveNote?: string
): string {
  const matched = INCLUSIVE_DISABILITY_META.filter((m) => disabilities.includes(m.type));
  const base =
    matched.length > 0
      ? matched.map((m) => `${m.label}: ${m.classroomAdjustment}`).join(' ')
      : 'Điều chỉnh nhiệm vụ vừa sức, ghép đôi bạn hỗ trợ và chấp nhận sản phẩm phù hợp với học sinh hòa nhập.';
  return inclusiveNote?.trim() ? `${base} (Lưu ý HS: ${inclusiveNote.trim()})` : base;
}

function normalizeActivityItem(params: {
  rawAct?: Partial<LessonActivity5512>;
  type: LessonActivityType;
  idx: number;
  hasDigital: boolean;
  defaultDuration: number;
  idPrefix?: string;
  inclusiveEnabled: boolean;
  defaultInclusiveSupport?: string;
}): LessonActivity5512 {
  const { rawAct, type, idx, hasDigital, defaultDuration, idPrefix, inclusiveEnabled } = params;
  const inclusiveText = inclusiveEnabled
    ? sanitizeScienceFormulaText(rawAct?.inclusiveSupport || params.defaultInclusiveSupport || '')
    : '';
  return {
    id: rawAct?.id || `${idPrefix || 'act'}-${idx + 1}`,
    orderNumber: idx + 1,
    activityType: type,
    title: sanitizeScienceFormulaText(rawAct?.title || DEFAULT_ACTIVITY_TITLES[type]) || DEFAULT_ACTIVITY_TITLES[type],
    durationMinutes:
      Number(rawAct?.durationMinutes) > 0
        ? Math.round(Number(rawAct!.durationMinutes))
        : defaultDuration,
    hasDigitalIntegration: hasDigital,
    digitalCompetencyTag: hasDigital ? (rawAct?.digitalCompetencyTag || '').trim() : '',
    objectives:
      sanitizeScienceFormulaText(rawAct?.objectives) ||
      'Học sinh hoàn thành mục tiêu kiến thức và kĩ năng trọng tâm của hoạt động.',
    content:
      sanitizeScienceFormulaText(rawAct?.content) ||
      'Thực hiện nhiệm vụ học tập cá nhân hoặc theo nhóm dưới sự hướng dẫn của giáo viên.',
    products:
      sanitizeScienceFormulaText(rawAct?.products) ||
      'Câu trả lời, bài giải trên vở/bảng hoặc phiếu học tập của học sinh.',
    ...(inclusiveText ? { inclusiveSupport: inclusiveText } : {}),
    organization: {
      transfer:
        sanitizeScienceFormulaText(rawAct?.organization?.transfer) ||
        'Giáo viên giao nhiệm vụ rõ ràng, nêu yêu cầu sản phẩm và thời gian thực hiện.',
      execution:
        sanitizeScienceFormulaText(rawAct?.organization?.execution) ||
        'Học sinh thực hiện nhiệm vụ cá nhân/nhóm; giáo viên quan sát, hỗ trợ kịp thời.',
      reporting:
        sanitizeScienceFormulaText(rawAct?.organization?.reporting) ||
        'Đại diện học sinh/nhóm trình bày kết quả; cả lớp nhận xét, bổ sung.',
      conclusion:
        sanitizeScienceFormulaText(rawAct?.organization?.conclusion) ||
        'Giáo viên nhận xét, chuẩn hóa kiến thức và chuyển tiếp sang hoạt động tiếp theo.',
    },
  };
}

export function normalizeLessonPlan5512(
  raw: Partial<LessonPlan5512Document>
): LessonPlan5512Document {
  const rawGrade = Number(raw.grade);
  const grade = Number.isFinite(rawGrade) && rawGrade >= 6 && rawGrade <= 12 ? Math.round(rawGrade) : 12;
  const educationLevel: EducationLevel =
    raw.educationLevel === 'THCS' || raw.educationLevel === 'THPT'
      ? raw.educationLevel
      : inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(raw.subject, educationLevel, raw.promptText || raw.title || '');
  const rawPeriods = Number(raw.periods);
  const periods =
    Number.isFinite(rawPeriods) && rawPeriods >= 1 && rawPeriods <= MAX_LESSON_PERIODS
      ? Math.round(rawPeriods)
      : 1;
  const lessonPlanType: LessonPlanType =
    raw.lessonPlanType === 'specialized_topic' ||
    raw.lessonPlanType === 'local_education' ||
    raw.lessonPlanType === 'inclusive_education'
      ? raw.lessonPlanType
      : 'standard';
  const localRegionNote =
    typeof raw.localRegionNote === 'string' && raw.localRegionNote.trim()
      ? sanitizeScienceFormulaText(raw.localRegionNote)
      : '';
  const ppctLessonLabel =
    typeof raw.ppctLessonLabel === 'string' && raw.ppctLessonLabel.trim()
      ? raw.ppctLessonLabel.trim()
      : '';
  const inclusiveDisabilities = normalizeInclusiveDisabilities(
    raw.inclusiveDisabilities,
    lessonPlanType
  );
  const inclusiveNote =
    lessonPlanType === 'inclusive_education' && typeof raw.inclusiveNote === 'string'
      ? sanitizeScienceFormulaText(raw.inclusiveNote)
      : '';
  const digitalLevel: DigitalIntegrationLevel =
    raw.digitalLevel === 'chuyen_sau' ? 'chuyen_sau' : 'co_ban';
  const lvl = getDigitalLevelSuffixForGrade(grade);
  const toolProfile = getSubjectDigitalToolProfile(subject, grade);

  const hasExplicitDigitalSelection = Array.isArray(raw.digitalActivities);
  const explicitSelectedSet = hasExplicitDigitalSelection
    ? new Set<LessonActivityType>(
        raw.digitalActivities!.filter((t): t is LessonActivityType =>
          ACTIVITY_ORDER_TYPES.includes(t as LessonActivityType)
        )
      )
    : null;

  const hasExplicitPeriodSelection = Array.isArray(raw.digitalPeriodNumbers);
  const normalizedDigitalPeriodNumbers = hasExplicitPeriodSelection
    ? Array.from(
        new Set(
          raw.digitalPeriodNumbers!
            .map((n) => Math.round(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= periods)
        )
      ).sort((a, b) => a - b)
    : null;

  const normalizedPeriodActivities: Record<number, LessonActivityType[]> = {};
  if (raw.digitalPeriodActivities && typeof raw.digitalPeriodActivities === 'object') {
    for (const [k, v] of Object.entries(raw.digitalPeriodActivities)) {
      const pNum = Math.round(Number(k));
      if (!Number.isFinite(pNum) || pNum < 1 || pNum > periods || !Array.isArray(v)) continue;
      normalizedPeriodActivities[pNum] = Array.from(
        new Set(v.filter((t): t is LessonActivityType => ACTIVITY_ORDER_TYPES.includes(t)))
      );
    }
  }

  let digitalScope: DigitalScopeMode =
    raw.digitalScope === 'whole_lesson' || raw.digitalScope === 'per_period' || raw.digitalScope === 'none'
      ? raw.digitalScope
      : 'whole_lesson';
  if (
    (explicitSelectedSet && explicitSelectedSet.size === 0) ||
    (normalizedDigitalPeriodNumbers && normalizedDigitalPeriodNumbers.length === 0)
  ) {
    digitalScope = 'none';
  } else if (
    normalizedDigitalPeriodNumbers &&
    periods >= 2 &&
    normalizedDigitalPeriodNumbers.length < periods
  ) {
    digitalScope = 'per_period';
  }

  const resolveAllowedSetForPeriod = (periodNum: number): Set<LessonActivityType> | null => {
    if (digitalScope === 'none') return new Set<LessonActivityType>();
    if (
      normalizedDigitalPeriodNumbers &&
      !normalizedDigitalPeriodNumbers.includes(periodNum)
    ) {
      return new Set<LessonActivityType>();
    }
    if (Array.isArray(normalizedPeriodActivities[periodNum])) {
      return new Set<LessonActivityType>(normalizedPeriodActivities[periodNum]);
    }
    return explicitSelectedSet;
  };

  const defaultInclusiveActHint =
    lessonPlanType === 'inclusive_education'
      ? buildDefaultInclusiveSupportHint(inclusiveDisabilities, inclusiveNote)
      : undefined;

  const rawPeriodPlans = Array.isArray(raw.periodPlans) ? raw.periodPlans : [];
  let periodPlans: LessonPeriodSection[] | undefined =
    rawPeriodPlans.length > 0
      ? rawPeriodPlans
          .slice(0, MAX_LESSON_PERIODS)
          .map((rawSec, secIdx) => {
            const periodNumber =
              Number(rawSec?.periodNumber) >= 1 && Number(rawSec?.periodNumber) <= periods
                ? Math.round(Number(rawSec!.periodNumber))
                : secIdx + 1;
            const periodAllowedSet = resolveAllowedSetForPeriod(periodNumber);
            const rawSecActs = Array.isArray(rawSec?.activities) ? rawSec.activities : [];
            const secActs: LessonActivity5512[] = ACTIVITY_ORDER_TYPES.map((type, idx) => {
              const matched = rawSecActs.find((a) => a?.activityType === type) || rawSecActs[idx];
              const hasDigital = periodAllowedSet
                ? periodAllowedSet.has(type)
                : typeof matched?.hasDigitalIntegration === 'boolean'
                ? matched.hasDigitalIntegration
                : false;
              return normalizeActivityItem({
                rawAct: matched,
                type,
                idx,
                hasDigital,
                defaultDuration: DEFAULT_DURATIONS_BY_TYPE[type],
                idPrefix: `p${periodNumber}-act`,
                inclusiveEnabled: lessonPlanType === 'inclusive_education',
                defaultInclusiveSupport: defaultInclusiveActHint,
              });
            });
            const hasDigitalSec = secActs.some((a) => a.hasDigitalIntegration);
            const tagSec = hasDigitalSec
              ? Array.from(
                  new Set(
                    secActs
                      .map((a) => a.digitalCompetencyTag)
                      .filter(Boolean)
                  )
                ).join(', ')
              : '';
            const totalMin = secActs.reduce((sum, a) => sum + a.durationMinutes, 0);
            return {
              periodNumber,
              periodTitle:
                sanitizeScienceFormulaText(rawSec?.periodTitle || `Tiết ${periodNumber}: ${raw.title || subject}`) ||
                `Tiết ${periodNumber}: ${raw.title || subject}`,
              mainFocus:
                sanitizeScienceFormulaText(rawSec?.mainFocus) ||
                'Triển khai mạch kiến thức SGK Kết nối tri thức & rèn kĩ năng trọng tâm trong tiết học.',
              durationMinutes: totalMin > 0 ? totalMin : 45,
              hasDigitalIntegration: hasDigitalSec,
              digitalCompetencyTag: tagSec,
              activities: secActs,
            };
          })
          .sort((a, b) => a.periodNumber - b.periodNumber)
      : undefined;

  const rawActivities = Array.isArray(raw.activities) ? raw.activities : [];
  const activities: LessonActivity5512[] = ACTIVITY_ORDER_TYPES.map((type, idx) => {
    const matched =
      rawActivities.find((a) => a?.activityType === type) ||
      rawActivities[idx] ||
      periodPlans?.[0]?.activities[idx];
    const hasDigital =
      digitalScope === 'none' ||
      (normalizedDigitalPeriodNumbers !== null && normalizedDigitalPeriodNumbers.length === 0)
        ? false
        : periodPlans && periodPlans.length > 0
        ? periodPlans.some((p) => p.activities.some((a) => a.activityType === type && a.hasDigitalIntegration))
        : explicitSelectedSet
        ? explicitSelectedSet.has(type)
        : typeof matched?.hasDigitalIntegration === 'boolean'
        ? matched.hasDigitalIntegration
        : type === 'luyen_tap';

    return normalizeActivityItem({
      rawAct: matched,
      type,
      idx,
      hasDigital,
      defaultDuration: DEFAULT_DURATIONS_BY_TYPE[type] * (periodPlans?.length ? 1 : periods),
      idPrefix: 'act',
      inclusiveEnabled: lessonPlanType === 'inclusive_education',
      defaultInclusiveSupport: defaultInclusiveActHint,
    });
  });

  const activeDigitalSet = new Set<LessonActivityType>();
  const activePeriodsSet = new Set<number>();
  if (periodPlans && periodPlans.length > 0) {
    periodPlans.forEach((p) => {
      p.activities.forEach((a) => {
        if (a.hasDigitalIntegration) {
          activeDigitalSet.add(a.activityType);
          activePeriodsSet.add(p.periodNumber);
        }
      });
    });
  } else {
    activities.forEach((a) => {
      if (a.hasDigitalIntegration) {
        activeDigitalSet.add(a.activityType);
      }
    });
    if (activeDigitalSet.size > 0) {
      const srcPeriods =
        normalizedDigitalPeriodNumbers && normalizedDigitalPeriodNumbers.length > 0
          ? normalizedDigitalPeriodNumbers
          : Array.from({ length: periods }, (_, i) => i + 1);
      srcPeriods.forEach((n) => activePeriodsSet.add(n));
    }
  }
  const activeDigitalActivities = Array.from(activeDigitalSet);
  const effectiveDigitalPeriodNumbers = Array.from(activePeriodsSet).sort((a, b) => a - b);

  const rawIndicators = Array.isArray(raw.objectives?.digitalCompetencies)
    ? raw.objectives!.digitalCompetencies
    : [];
  let digitalCompetencies: DigitalCompetencyIndicator[] = rawIndicators
    .filter((d) => d && (d.code || d.manifestation))
    .map((d, idx) => ({
      code: (d.code || `1.1.${lvl}a`).trim(),
      domainName: (d.domainName || 'Khai thác dữ liệu và thông tin').trim(),
      manifestation: (d.manifestation || '').trim(),
      activityRef: (d.activityRef || `Hoạt động ${(idx % 4) + 1}`).trim(),
    }));

  if (digitalScope === 'none' || activeDigitalSet.size === 0 || effectiveDigitalPeriodNumbers.length === 0) {
    digitalCompetencies = [];
  } else if (
    hasExplicitDigitalSelection ||
    hasExplicitPeriodSelection ||
    Object.keys(normalizedPeriodActivities).length > 0
  ) {
    digitalCompetencies = digitalCompetencies.filter((ind) => {
      const refPeriod = extractPeriodNumberFromRef(ind.activityRef);
      const refType = inferActivityTypeFromRef(ind.activityRef);
      if (refPeriod && !activePeriodsSet.has(refPeriod)) return false;
      if (refPeriod && periodPlans) {
        const sec = periodPlans.find((p) => p.periodNumber === refPeriod);
        if (sec && refType) {
          return sec.activities.some((a) => a.activityType === refType && a.hasDigitalIntegration);
        }
      }
      return refType ? activeDigitalSet.has(refType) : activeDigitalSet.size > 0;
    });
    if (digitalCompetencies.length === 0) {
      digitalCompetencies = activeDigitalActivities
        .slice(0, 3)
        .map((t) => buildFallbackIndicatorForActivity(t, lvl, toolProfile.digitalTools[0]));
    }
  } else if (digitalCompetencies.length === 0 && activeDigitalActivities.length > 0) {
    digitalCompetencies = activeDigitalActivities
      .slice(0, 3)
      .map((t) => buildFallbackIndicatorForActivity(t, lvl, toolProfile.digitalTools[0]));
  }

  // Đồng bộ digitalCompetencyTag trên hoạt động & từng tiết nếu còn thiếu
  if (digitalCompetencies.length > 0) {
    const syncTag = (act: LessonActivity5512, pNum?: number) => {
      if (act.hasDigitalIntegration && !act.digitalCompetencyTag) {
        const matchedTags = digitalCompetencies
          .filter((d) => {
            const typeMatches = inferActivityTypeFromRef(d.activityRef) === act.activityType;
            if (!typeMatches) return false;
            if (!pNum) return true;
            const refP = extractPeriodNumberFromRef(d.activityRef);
            return !refP || refP === pNum;
          })
          .map((d) => d.code)
          .filter(Boolean);
        if (matchedTags.length > 0) {
          act.digitalCompetencyTag = matchedTags.join(', ');
        }
      }
    };
    activities.forEach((act) => syncTag(act));
    periodPlans?.forEach((p) => {
      p.activities.forEach((act) => syncTag(act, p.periodNumber));
      p.digitalCompetencyTag = p.hasDigitalIntegration
        ? Array.from(new Set(p.activities.map((a) => a.digitalCompetencyTag).filter(Boolean))).join(', ')
        : '';
    });
  }

  if (periodPlans && periodPlans.length === 0) {
    periodPlans = undefined;
  }

  const rawAppendices = Array.isArray(raw.appendices) ? raw.appendices : [];
  const appendices: LessonWorksheetAppendix[] = rawAppendices
    .filter((ap) => ap && (ap.title || ap.bodyText || (Array.isArray(ap.rows) && ap.rows.length > 0)))
    .map((ap, idx) => ({
      id: ap.id || `app-${idx + 1}`,
      title: sanitizeScienceFormulaText(ap.title || `Phụ lục ${idx + 1}: Phiếu học tập`),
      purpose: sanitizeScienceFormulaText(ap.purpose || ''),
      columns: Array.isArray(ap.columns)
        ? ap.columns.map((c) => sanitizeScienceFormulaText(String(c || ''))).filter(Boolean)
        : [],
      rows: Array.isArray(ap.rows)
        ? ap.rows.map((r) =>
            Array.isArray(r) ? r.map((c) => sanitizeScienceFormulaText(String(c ?? ''))) : []
          )
        : [],
      bodyText: sanitizeScienceFormulaText(ap.bodyText || ''),
    }));

  const defaultBranch =
    lessonPlanType === 'local_education'
      ? `Chủ đề Giáo dục địa phương (${localRegionNote || 'Tỉnh/Thành phố'}) – Lớp ${grade}`
      : lessonPlanType === 'specialized_topic'
      ? `Chuyên đề học tập ${subject} Lớp ${grade} – SGK Kết nối tri thức`
      : subject === 'Khoa học tự nhiên (KHTN)'
      ? 'Mạch kiến thức KHTN (Hóa học / Vật lí / Sinh học) – SGK Kết nối tri thức'
      : subject === 'Lịch sử và Địa lí'
      ? 'Phân môn Lịch sử & Phân môn Địa lí – SGK Kết nối tri thức'
      : undefined;

  const rawBookSeries = (raw.bookSeries || '').trim();
  const bookSeries =
    !rawBookSeries || rawBookSeries === 'GDPT 2018 (SGK thống nhất từ năm 2026)'
      ? DEFAULT_BOOK_SERIES_KNTT
      : rawBookSeries;

  const defaultInclusiveObjectives =
    lessonPlanType === 'inclusive_education'
      ? [
          ...INCLUSIVE_DISABILITY_META.filter((m) => inclusiveDisabilities.includes(m.type)).map(
            (m) => `[${m.label}] ${m.objectiveAdjustment}`
          ),
          ...(inclusiveNote ? [`Lưu ý cá nhân hóa: ${inclusiveNote}`] : []),
        ]
      : undefined;

  const inclusiveObjectives =
    lessonPlanType === 'inclusive_education'
      ? cleanStrList(raw.objectives?.inclusiveObjectives, defaultInclusiveObjectives)
      : undefined;

  const inclusiveEquipmentTeacher =
    lessonPlanType === 'inclusive_education'
      ? INCLUSIVE_DISABILITY_META.filter((m) => inclusiveDisabilities.includes(m.type)).map(
          (m) => `Hỗ trợ ${m.label}: ${m.materialSupport}`
        )
      : [];

  return {
    id: raw.id,
    teacherId: raw.teacherId,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    modelUsed: raw.modelUsed,
    schoolName: (raw.schoolName || 'TRƯỜNG THCS/THPT ..............................').trim(),
    departmentName: (raw.departmentName || 'TỔ CHUYÊN MÔN ..............................').trim(),
    teacherName: (raw.teacherName || 'Giáo viên: ..............................').trim(),
    title: sanitizeScienceFormulaText(raw.title || `Kế hoạch bài dạy môn ${subject} (Lớp ${grade})`),
    educationLevel,
    subject,
    grade,
    periods,
    durationText: (raw.durationText || `${periods} tiết (${periods * 45} phút)`).trim(),
    lessonPlanType,
    ...(raw.knttAlignmentNote?.trim() ? { knttAlignmentNote: sanitizeScienceFormulaText(raw.knttAlignmentNote) } : {}),
    ...(localRegionNote ? { localRegionNote } : {}),
    ...(ppctLessonLabel ? { ppctLessonLabel } : {}),
    ...(inclusiveDisabilities.length > 0 ? { inclusiveDisabilities } : {}),
    ...(inclusiveNote ? { inclusiveNote } : {}),
    digitalLevel,
    digitalScope,
    digitalPeriodNumbers: effectiveDigitalPeriodNumbers,
    ...(Object.keys(normalizedPeriodActivities).length > 0
      ? { digitalPeriodActivities: normalizedPeriodActivities }
      : {}),
    digitalActivities: activeDigitalActivities,
    bookSeries,
    promptText: (raw.promptText || '').trim(),
    curriculumBranch: raw.curriculumBranch?.trim() || defaultBranch,
    objectives: {
      knowledge: cleanStrList(raw.objectives?.knowledge, [
        `Trình bày và vận dụng được các kiến thức trọng tâm của bài "${raw.title || subject}" đúng phạm vi SGK Kết nối tri thức với cuộc sống (CT GDPT 2018).`,
      ]),
      generalCompetencies: cleanStrList(raw.objectives?.generalCompetencies, [
        'Tự chủ và tự học: chủ động tìm đọc tài liệu SGK Kết nối tri thức, hoàn thành nhiệm vụ cá nhân.',
        'Giao tiếp và hợp tác: tích cực thảo luận nhóm, trình bày rõ ràng kết quả thực hiện.',
        'Giải quyết vấn đề và sáng tạo: phân tích tình huống và đề xuất cách giải phù hợp.',
      ]),
      subjectCompetencies: cleanStrList(raw.objectives?.subjectCompetencies, [
        `Vận dụng năng lực đặc thù môn ${subject} để giải thích hiện tượng và giải quyết bài tập trọng tâm.`,
      ]),
      digitalCompetencies,
      qualities: cleanStrList(raw.objectives?.qualities, [
        'Chăm chỉ, trung thực trong học tập và rèn luyện.',
        activeDigitalActivities.length > 0
          ? 'Trách nhiệm khi làm việc nhóm và sử dụng học liệu/công cụ số an toàn, đúng mục đích.'
          : 'Trách nhiệm với nhiệm vụ học tập cá nhân và hợp tác nhóm trên lớp.',
      ]),
      ...(inclusiveObjectives && inclusiveObjectives.length > 0 ? { inclusiveObjectives } : {}),
    },
    equipmentAndMaterials: {
      teacherTraditional: cleanStrList(raw.equipmentAndMaterials?.teacherTraditional, [
        'SGK, SGV Kết nối tri thức với cuộc sống (CT GDPT 2018); bảng viết, bảng phụ, phiếu học tập in sẵn.',
        ...inclusiveEquipmentTeacher,
      ]),
      teacherDigital:
        activeDigitalActivities.length > 0
          ? cleanStrList(raw.equipmentAndMaterials?.teacherDigital, [toolProfile.digitalTools[0]])
          : cleanStrList(raw.equipmentAndMaterials?.teacherDigital, [
              'Không bắt buộc (sử dụng máy chiếu/tivi lớp học trình chiếu bài giảng nếu cần).',
            ]),
      studentTraditional: cleanStrList(raw.equipmentAndMaterials?.studentTraditional, [
        'SGK Kết nối tri thức, vở ghi, đồ dùng học tập cá nhân theo đặc thù môn học.',
      ]),
      studentDigital:
        activeDigitalActivities.length > 0
          ? cleanStrList(raw.equipmentAndMaterials?.studentDigital, [
              'Thiết bị học tập có kết nối (dùng ngắn gọn tại hoạt động đã chọn, có thể dùng chung theo nhóm).',
            ])
          : cleanStrList(raw.equipmentAndMaterials?.studentDigital, ['Không yêu cầu thiết bị số.']),
    },
    activities,
    ...(periodPlans ? { periodPlans } : {}),
    appendices,
    homework:
      sanitizeScienceFormulaText(raw.homework) ||
      'Ôn tập nội dung trọng tâm trong SGK Kết nối tri thức với cuộc sống, hoàn thành bài tập SGK/SBT và chuẩn bị bài học tiếp theo.',
  };
}

export function createStarterLessonPlan5512(params: {
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  title?: string;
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
  promptText?: string;
}): LessonPlan5512Document {
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const level = params.educationLevel || inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(
    params.subject,
    level,
    params.title || params.promptText || ''
  );
  const rawPeriods = Number(params.periods);
  const periods =
    Number.isFinite(rawPeriods) && rawPeriods >= 1 && rawPeriods <= MAX_LESSON_PERIODS
      ? Math.round(rawPeriods)
      : 1;
  const lessonPlanType: LessonPlanType = params.lessonPlanType || 'standard';
  const inclusiveDisabilities = normalizeInclusiveDisabilities(
    params.inclusiveDisabilities,
    lessonPlanType
  );
  const digitalLevel = params.digitalLevel || 'co_ban';
  const selectedDigitalActivities = Array.isArray(params.digitalActivities)
    ? params.digitalActivities.filter((a) => ACTIVITY_ORDER_TYPES.includes(a))
    : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES];
  const selectedSet = new Set<LessonActivityType>(selectedDigitalActivities);

  const digitalPeriodNumbers =
    Array.isArray(params.digitalPeriodNumbers)
      ? params.digitalPeriodNumbers.filter((n) => n >= 1 && n <= periods)
      : selectedDigitalActivities.length === 0
      ? []
      : Array.from({ length: periods }, (_, i) => i + 1);
  const digitalScope: DigitalScopeMode =
    params.digitalScope ||
    (digitalPeriodNumbers.length === 0 || selectedDigitalActivities.length === 0
      ? 'none'
      : periods >= 2 && digitalPeriodNumbers.length < periods
      ? 'per_period'
      : 'whole_lesson');

  const lvl = getDigitalLevelSuffixForGrade(grade);
  const tools = getSubjectDigitalToolProfile(subject, grade);

  const localRegionNote = (params.localRegionNote || '').trim();
  const ppctLessonLabel = (params.ppctLessonLabel || '').trim();
  const defaultTitle =
    params.title?.trim() ||
    (lessonPlanType === 'local_education'
      ? `Chủ đề Giáo dục địa phương: ${localRegionNote || 'Bản sắc văn hóa, lịch sử – kinh tế địa phương'} (Lớp ${grade})`
      : lessonPlanType === 'specialized_topic'
      ? `Chuyên đề ${subject} Lớp ${grade} (SGK Kết nối tri thức)`
      : subject === 'Toán học' && grade === 12
      ? 'Khảo sát sự biến thiên và vẽ đồ thị hàm số'
      : subject === 'Khoa học tự nhiên (KHTN)'
      ? 'Phản ứng hóa học và năng lượng của phản ứng'
      : subject === 'Lịch sử và Địa lí'
      ? 'Việt Nam từ năm 1945 đến năm 1954'
      : `Bài dạy môn ${subject} (Lớp ${grade})`);

  const isMath12Sample = subject === 'Toán học' && grade === 12;
  const isKhtnSample = subject === 'Khoa học tự nhiên (KHTN)';
  const inclusiveHint =
    lessonPlanType === 'inclusive_education'
      ? buildDefaultInclusiveSupportHint(inclusiveDisabilities, params.inclusiveNote)
      : undefined;

  const isActivityEnabledInPeriod = (pNum: number, t: LessonActivityType): boolean => {
    if (digitalScope === 'none' || !digitalPeriodNumbers.includes(pNum)) return false;
    const override = params.digitalPeriodActivities?.[pNum];
    if (Array.isArray(override)) return override.includes(t);
    if (!selectedSet.has(t)) return false;
    // Ở chế độ Cả bài mức cơ bản nhiều tiết (>= 2 tiết), phân bổ điểm chạm luân phiên nhẹ nhàng giữa các tiết
    if (
      digitalScope === 'whole_lesson' &&
      digitalLevel === 'co_ban' &&
      periods >= 2 &&
      selectedDigitalActivities.length > 1
    ) {
      return selectedDigitalActivities[(pNum - 1) % selectedDigitalActivities.length] === t;
    }
    return true;
  };

  const buildPeriodActivities = (pNum: number, idPrefix: string): LessonActivity5512[] => {
    const checkNls = (t: LessonActivityType) => isActivityEnabledInPeriod(pNum, t);
    const phaseNote =
      periods >= 2 ? ` (Tiết ${pNum}/${periods} – SGK Kết nối tri thức)` : '';
    const mult = periods >= 2 ? 1 : periods;

    return [
      {
        id: `${idPrefix}-1`,
        orderNumber: 1,
        activityType: 'khoi_dong',
        title: 'Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)',
        durationMinutes: Math.round(mult * 5),
        hasDigitalIntegration: checkNls('khoi_dong'),
        digitalCompetencyTag: checkNls('khoi_dong') ? `1.1.${lvl}a` : '',
        objectives: checkNls('khoi_dong')
          ? `Tạo hứng thú, huy động kiến thức nền dẫn vào nội dung trọng tâm${phaseNote}; rèn Năng lực số (1.1.${lvl}a).`
          : `Tạo hứng thú học tập, ôn lại kiến thức liên quan và dẫn dắt tự nhiên vào nội dung trọng tâm${phaseNote}.`,
        content: checkNls('khoi_dong')
          ? `HS quan sát tình huống gợi mở kết hợp trả lời 2–3 câu hỏi trắc nghiệm ngắn qua học liệu trực quan liên quan đến "${defaultTitle}".`
          : isMath12Sample
          ? 'HS trả lời nhanh câu hỏi gợi nhớ về mối liên hệ giữa dấu đạo hàm $y\'$ và tính đơn điệu, cực trị, đường tiệm cận của đồ thị hàm số theo SGK Kết nối tri thức.'
          : `HS quan sát ví dụ thực tế trong SGK Kết nối tri thức hoặc trả lời câu hỏi gợi mở của giáo viên về "${defaultTitle}".`,
        products: 'Câu trả lời miệng của học sinh và vấn đề trọng tâm đặt ra cho tiết học.',
        ...(inclusiveHint ? { inclusiveSupport: inclusiveHint } : {}),
        organization: {
          transfer: checkNls('khoi_dong')
            ? 'GV nêu tình huống mở đầu ngắn gọn (kết hợp trình chiếu/mã QR câu hỏi nhanh 3 phút).'
            : 'GV nêu câu hỏi gợi mở trên bảng và yêu cầu HS suy nghĩ trong 2 phút.',
          execution: 'HS suy nghĩ cá nhân, trao đổi ngắn với bạn cùng bàn.',
          reporting: 'GV gọi 2 HS trả lời trước lớp; HS khác nhận xét bổ sung.',
          conclusion: 'GV nhận xét, tổng hợp ý kiến và ghi mục tiêu tiết học lên bảng.',
        },
      },
      {
        id: `${idPrefix}-2`,
        orderNumber: 2,
        activityType: 'hinh_thanh_kien_thuc',
        title: 'Hoạt động 2: Hình thành kiến thức mới',
        durationMinutes: Math.round(mult * 18),
        hasDigitalIntegration: checkNls('hinh_thanh_kien_thuc'),
        digitalCompetencyTag: checkNls('hinh_thanh_kien_thuc') ? `1.1.${lvl}a` : '',
        objectives: checkNls('hinh_thanh_kien_thuc')
          ? `HS nắm vững kiến thức cốt lõi SGK Kết nối tri thức${phaseNote}; rèn Năng lực số (1.1.${lvl}a) thông qua ${tools.digitalTools[0]}.`
          : `HS tự lực tìm hiểu SGK Kết nối tri thức, thảo luận để chiếm lĩnh kiến thức cốt lõi${phaseNote}.`,
        content: checkNls('hinh_thanh_kien_thuc')
          ? isMath12Sample
            ? pNum % 3 === 1
              ? 'HS hoàn thành Phiếu học tập số 1 trên giấy, kết hợp kiểm chứng nhanh đồ thị hàm bậc ba $y = x^3 - 3x + 2$ trên GeoGebra.'
              : pNum % 3 === 2
              ? 'HS tìm hiểu quy trình khảo sát hàm phân thức bậc nhất/bậc nhất $y = \\frac{2x-1}{x+1}$ và quan sát tiệm cận trên GeoGebra.'
              : 'HS khảo sát hàm phân thức bậc hai/bậc nhất có tiệm cận xiên $y = \\frac{x^2+2x-1}{x+1}$ và đối chiếu hình dạng trên GeoGebra.'
            : isKhtnSample
            ? `HS thảo luận nhóm tìm hiểu biến thiên năng lượng phản ứng hóa học ($\\ce{2H2 + O2 -> 2H2O}$, $\\Delta_r H^\\circ_{298}$), kết hợp quan sát ngắn mô phỏng ${tools.digitalTools[0]}.`
            : `HS thực hiện Phiếu học tập số 1 theo nhóm từ SGK Kết nối tri thức, kết hợp khai thác nhẹ nhàng học liệu số (${tools.digitalTools[0]}).`
          : isMath12Sample
          ? pNum % 3 === 1
            ? 'HS nghiên cứu SGK Toán 12 Kết nối tri thức theo nhóm, thực hành 4 bước khảo sát và vẽ đồ thị hàm bậc ba $y = x^3 - 3x + 2$ trên bảng nhóm.'
            : pNum % 3 === 2
            ? 'HS nghiên cứu SGK Kết nối tri thức, thực hành khảo sát hàm phân thức hữu tỉ $y = \\frac{2x-1}{x+1}$ (tiệm cận đứng, tiệm cận ngang) trên bảng nhóm.'
            : 'HS thực hành khảo sát hàm phân thức bậc hai/bậc nhất $y = \\frac{x^2+2x-1}{x+1}$ (xác định tiệm cận xiên) theo đúng trình tự SGK Kết nối tri thức.'
          : isKhtnSample
          ? 'HS đọc SGK KHTN Kết nối tri thức, phân tích thí nghiệm minh họa phản ứng tỏa nhiệt/thu nhiệt ($\\ce{2H2 + O2 -> 2H2O}$) và hoàn thành Phiếu học tập số 1.'
          : `HS đọc SGK Kết nối tri thức, thảo luận nhóm hoàn thành Phiếu học tập trên giấy để rút ra kiến thức trọng tâm${phaseNote}.`,
        products: 'Nội dung hoàn chỉnh trên Phiếu học tập và phần ghi chép chuẩn xác trong vở.',
        ...(inclusiveHint ? { inclusiveSupport: inclusiveHint } : {}),
        organization: {
          transfer: checkNls('hinh_thanh_kien_thuc')
            ? 'GV chia lớp theo nhóm, phát Phiếu học tập trên giấy và hướng dẫn mở ngắn học liệu số minh họa.'
            : 'GV chia lớp thành 4–6 nhóm, phát Phiếu học tập bằng giấy và hướng dẫn HS khai thác SGK Kết nối tri thức.',
          execution: checkNls('hinh_thanh_kien_thuc')
            ? 'HS thảo luận nhóm hoàn thành phiếu giấy, sử dụng công cụ số đối chiếu điểm nhấn trọng tâm trong 6–8 phút.'
            : 'Các nhóm đọc SGK, thảo luận và trình bày kết quả vào phiếu học tập / bảng phụ.',
          reporting: 'Đại diện 1–2 nhóm trình bày; các nhóm khác nhận xét, đặt câu hỏi phản biện.',
          conclusion: 'GV nhận xét, chuẩn hóa kiến thức theo đúng SGK Kết nối tri thức cho cả lớp ghi vở.',
        },
      },
      {
        id: `${idPrefix}-3`,
        orderNumber: 3,
        activityType: 'luyen_tap',
        title: 'Hoạt động 3: Luyện tập',
        durationMinutes: Math.round(mult * 14),
        hasDigitalIntegration: checkNls('luyen_tap'),
        digitalCompetencyTag: checkNls('luyen_tap') ? `5.2.${lvl}a` : '',
        objectives: checkNls('luyen_tap')
          ? `Củng cố kiến thức qua hệ thống bài tập SGK Kết nối tri thức${phaseNote}; rèn Năng lực số (5.2.${lvl}a).`
          : `Củng cố kiến thức và rèn kĩ năng trình bày bài giải chuẩn xác theo SGK Kết nối tri thức${phaseNote}.`,
        content: checkNls('luyen_tap')
          ? isMath12Sample
            ? 'HS giải tay vào vở bài tập khảo sát hàm số chuẩn KNTT ($y = \\frac{2x-1}{x+1}$ hoặc $y = \\frac{x^2+2x-1}{x+1}$), sau đó dùng GeoGebra/Desmos đối chiếu nhanh hình dáng đồ thị.'
            : `HS giải hệ thống bài tập trong SGK/SBT Kết nối tri thức ra vở, sau đó kiểm chứng nhanh kết quả bằng ${tools.digitalTools[0]}.`
          : isMath12Sample
          ? 'HS thực hành giải trực tiếp các bài tập trong SGK Toán 12 Kết nối tri thức vào vở và chữa bài trên bảng.'
          : 'HS giải các bài tập củng cố trong SGK Kết nối tri thức phân hóa từ cơ bản đến vận dụng trong vở và chữa trực tiếp trên bảng.',
        products: 'Lời giải chuẩn xác trong vở ghi và phần trình bày trên bảng của học sinh.',
        ...(inclusiveHint ? { inclusiveSupport: inclusiveHint } : {}),
        organization: {
          transfer: 'GV giao hệ thống bài tập trọng tâm SGK Kết nối tri thức và hướng dẫn HS làm cá nhân / theo cặp.',
          execution: checkNls('luyen_tap')
            ? 'HS trình bày lời giải ra vở trước, sau đó đối chiếu nhanh kết quả bằng công cụ số theo hướng dẫn.'
            : 'HS làm việc cá nhân vào vở; GV mời 2 HS lên bảng trình bày lời giải chi tiết.',
          reporting: 'Cả lớp đối chiếu bài giải trên bảng, chỉ ra lỗi sai thường gặp để rút kinh nghiệm.',
          conclusion: 'GV chấm/nhận xét, tổng kết phương pháp giải chuẩn và lưu ý các lỗi dễ mắc.',
        },
      },
      {
        id: `${idPrefix}-4`,
        orderNumber: 4,
        activityType: 'van_dung',
        title: 'Hoạt động 4: Vận dụng',
        durationMinutes: Math.round(mult * 8),
        hasDigitalIntegration: checkNls('van_dung'),
        digitalCompetencyTag: checkNls('van_dung') ? `2.2.${lvl}b` : '',
        objectives: checkNls('van_dung')
          ? `Vận dụng kiến thức giải quyết tình huống thực tế${phaseNote}; rèn Năng lực số (2.2.${lvl}b).`
          : `Vận dụng kiến thức vừa học để giải quyết tình huống thực tế gắn với đời sống${phaseNote}.`,
        content: checkNls('van_dung')
          ? `HS phân tích tình huống thực tiễn gắn với bài "${defaultTitle}", tra cứu nhanh 1–2 dữ liệu xác thực và chia sẻ kết luận nhóm.`
          : `HS vận dụng kiến thức đã học giải quyết bài tập tình huống thực tế trong SGK Kết nối tri thức về "${defaultTitle}".`,
        products: 'Phương án giải quyết tình huống thực tiễn của học sinh.',
        ...(inclusiveHint ? { inclusiveSupport: inclusiveHint } : {}),
        organization: {
          transfer: 'GV nêu tình huống thực tế ngắn gọn và giao yêu cầu thực hiện vào cuối tiết (hoặc mở rộng về nhà).',
          execution: 'HS trao đổi nhanh theo cặp/nhóm để đề xuất hướng giải quyết.',
          reporting: 'GV gọi đại diện 1–2 HS trình bày hướng giải quyết ngắn gọn trên lớp.',
          conclusion: 'GV nhận xét, chốt ý nghĩa thực tiễn của bài học và dặn dò nhiệm vụ tiếp theo.',
        },
      },
    ];
  };

  const periodPlans: LessonPeriodSection[] | undefined =
    periods >= 2
      ? Array.from({ length: periods }, (_, idx) => {
          const pNum = idx + 1;
          const pActs = buildPeriodActivities(pNum, `p${pNum}-act`);
          const defaultFocus =
            pNum === 1
              ? `Khởi động, tiếp cận khái niệm cốt lõi mở đầu bài "${defaultTitle}" theo SGK Kết nối tri thức.`
              : pNum === periods
              ? `Hệ thống hóa kiến thức toàn bài, luyện tập tổng hợp và vận dụng thực tiễn.`
              : `Triển khai mạch kiến thức tiếp theo (phần ${pNum}) và luyện tập củng cố từng bước.`;
          return {
            periodNumber: pNum,
            periodTitle: `Tiết ${pNum}: ${defaultTitle} (Phần ${pNum}/${periods})`,
            mainFocus: defaultFocus,
            durationMinutes: pActs.reduce((s, a) => s + a.durationMinutes, 0),
            hasDigitalIntegration: pActs.some((a) => a.hasDigitalIntegration),
            digitalCompetencyTag: Array.from(
              new Set(pActs.map((a) => a.digitalCompetencyTag).filter(Boolean))
            ).join(', '),
            activities: pActs,
          };
        })
      : undefined;

  const summaryActivities = buildPeriodActivities(1, 'act');
  const digitalIndicators: DigitalCompetencyIndicator[] = [];
  if (digitalScope !== 'none' && digitalPeriodNumbers.length > 0) {
    selectedDigitalActivities.forEach((actType) => {
      const ind = buildFallbackIndicatorForActivity(actType, lvl, tools.digitalTools[0]);
      if (periods >= 2) {
        const matchedPeriod = periodPlans?.find((p) =>
          p.activities.some((a) => a.activityType === actType && a.hasDigitalIntegration)
        );
        if (matchedPeriod) {
          ind.activityRef = `Tiết ${matchedPeriod.periodNumber} - ${ind.activityRef}`;
        }
      }
      digitalIndicators.push(ind);
    });
  }

  return normalizeLessonPlan5512({
    schoolName: level === 'THCS' ? 'TRƯỜNG THCS ..............................' : 'TRƯỜNG THPT ..............................',
    departmentName: `TỔ CHUYÊN MÔN ${subject.toUpperCase()}`,
    teacherName: 'Giáo viên: ..............................',
    title: defaultTitle,
    educationLevel: level,
    subject,
    grade,
    periods,
    lessonPlanType,
    knttAlignmentNote:
      lessonPlanType === 'local_education'
        ? `Tích hợp nội dung Giáo dục địa phương (${localRegionNote || 'Tỉnh/Thành phố'}) gắn với chương trình Lớp ${grade} theo Công văn 5512/BGDĐT.`
        : lessonPlanType === 'specialized_topic'
        ? `Bám sát Chuyên đề học tập ${subject} Lớp ${grade} – bộ sách Kết nối tri thức với cuộc sống (CT GDPT 2018).`
        : `Bám sát chuẩn phạm vi, kí hiệu và trình tự bài học trong SGK ${subject} Lớp ${grade} – Kết nối tri thức với cuộc sống (CT GDPT 2018).`,
    ...(localRegionNote ? { localRegionNote } : {}),
    ...(ppctLessonLabel ? { ppctLessonLabel } : {}),
    ...(inclusiveDisabilities.length > 0 ? { inclusiveDisabilities } : {}),
    ...(params.inclusiveNote ? { inclusiveNote: params.inclusiveNote } : {}),
    digitalLevel,
    digitalScope,
    digitalPeriodNumbers,
    ...(params.digitalPeriodActivities ? { digitalPeriodActivities: params.digitalPeriodActivities } : {}),
    digitalActivities: selectedDigitalActivities,
    bookSeries: DEFAULT_BOOK_SERIES_KNTT,
    promptText: params.promptText || '',
    curriculumBranch:
      lessonPlanType === 'local_education'
        ? `Giáo dục địa phương (${localRegionNote || 'Tỉnh/Thành phố'}) – Lớp ${grade}`
        : lessonPlanType === 'specialized_topic'
        ? `Chuyên đề học tập ${subject} Lớp ${grade} (KNTT)`
        : subject === 'Khoa học tự nhiên (KHTN)'
        ? 'Phân môn: Hóa học – Biến đổi chất và năng lượng (KNTT)'
        : subject === 'Lịch sử và Địa lí'
        ? 'Phân môn Lịch sử & Phân môn Địa lí tích hợp (KNTT)'
        : undefined,
    objectives: {
      knowledge: isMath12Sample
        ? [
            'Trình bày được đầy đủ 4 bước trong sơ đồ khảo sát và vẽ đồ thị hàm số theo SGK Toán 12 Kết nối tri thức với cuộc sống.',
            'Khảo sát và vẽ được đồ thị các dạng hàm số chuẩn chương trình hiện hành: hàm bậc ba ($y = ax^3+bx^2+cx+d$), hàm phân thức hữu tỉ bậc nhất/bậc nhất ($y = \\frac{ax+b}{cx+d}$) và bậc hai/bậc nhất có tiệm cận xiên ($y = \\frac{ax^2+bx+c}{px+q}$).',
          ]
        : [
            `Hiểu và trình bày được kiến thức trọng tâm bài "${defaultTitle}" theo đúng SGK Kết nối tri thức với cuộc sống (CT GDPT 2018).`,
            'Vận dụng được kiến thức để giải quyết các câu hỏi, bài tập trọng tâm và tình huống thực tiễn trong bài.',
          ],
      generalCompetencies: [
        'Tự chủ và tự học: chủ động đọc SGK Kết nối tri thức, phân tích ví dụ và hoàn thành nhiệm vụ học tập.',
        'Giao tiếp và hợp tác: trao đổi cặp đôi/nhóm mạch lạc, biết lắng nghe và phản biện tích cực.',
        'Giải quyết vấn đề và sáng tạo: phân tích bài toán/tình huống và trình bày cách giải hợp lí.',
      ],
      subjectCompetencies: [
        isMath12Sample
          ? 'Tư duy và lập luận toán học; Mô hình hóa toán học; Kĩ năng phác thảo và đọc hiểu đồ thị hàm số chuẩn CT GDPT 2018.'
          : `Phát triển năng lực đặc thù môn ${subject} thông qua phân tích kiến thức, luyện tập và giải quyết vấn đề thực tiễn.`,
      ],
      digitalCompetencies: digitalIndicators,
      qualities: [
        'Chăm chỉ, cẩn thận, trung thực trong tính toán, trình bày bài và hợp tác nhóm.',
        digitalIndicators.length > 0
          ? 'Có ý thức tuân thủ quy tắc an toàn và liêm chính học thuật khi khai thác công cụ số.'
          : 'Tự giác, có trách nhiệm với nhiệm vụ học tập cá nhân và tập thể.',
      ],
    },
    equipmentAndMaterials: {
      teacherTraditional: [
        'SGK, SGV Kết nối tri thức với cuộc sống (CT GDPT 2018); kế hoạch bài dạy; bảng viết, thước kẻ, bảng phụ và Phiếu học tập in giấy.',
        ...(lessonPlanType === 'inclusive_education'
          ? INCLUSIVE_DISABILITY_META.filter((m) => inclusiveDisabilities.includes(m.type)).map(
              (m) => `Học liệu hỗ trợ ${m.label}: ${m.materialSupport}`
            )
          : []),
      ],
      teacherDigital:
        digitalIndicators.length > 0
          ? [tools.digitalTools[0]]
          : ['Không bắt buộc (sử dụng máy chiếu trình chiếu slide bài giảng nếu có).'],
      studentTraditional: ['SGK Kết nối tri thức, vở ghi, vở bài tập và dụng cụ học tập cá nhân theo quy định môn học.'],
      studentDigital:
        digitalIndicators.length > 0
          ? ['Thiết bị học tập có kết nối (dùng ngắn gọn theo nhóm tại hoạt động được tích hợp).']
          : ['Không yêu cầu thiết bị số.'],
    },
    activities: summaryActivities,
    ...(periodPlans ? { periodPlans } : {}),
    appendices: [
      {
        id: 'app-1',
        title: 'Phụ lục 1: Phiếu học tập số 1',
        purpose: 'Phục vụ học sinh thảo luận nhóm tìm hiểu kiến thức ở Hoạt động 2.',
        columns: ['STT', 'Nhiệm vụ học tập', 'Yêu cầu cần đạt', 'Kết quả thực hiện của HS/Nhóm'],
        rows: [
          ['1', 'Đọc SGK Kết nối tri thức và tóm tắt nội dung/khái niệm trọng tâm.', 'Chính xác, đầy đủ ý chính.', ''],
          ['2', 'Thực hiện ví dụ minh họa và rút ra nhận xét.', 'Trình bày rõ từng bước.', ''],
        ],
        bodyText: '',
      },
      ...(lessonPlanType === 'inclusive_education'
        ? [
            {
              id: 'app-inclusive',
              title: 'Phụ lục hỗ trợ Giáo dục hòa nhập: Phiếu hướng dẫn từng bước cho HS khuyết tật',
              purpose: 'Giúp học sinh khuyết tật tham gia thực chất vào bài học chung vừa sức.',
              columns: ['Bước', 'Nhiệm vụ rút gọn / Gợi ý trực quan', 'Cách HS thể hiện sản phẩm'],
              rows: [
                ['1', 'Quan sát ví dụ mẫu / hình ảnh minh họa nổi bật.', 'Chỉ/khoanh đáp án hoặc nhắc lại 1 ý chính.'],
                ['2', 'Thực hiện bài tập tương tự ở mức độ cơ bản cùng bạn hỗ trợ.', 'Viết ngắn / trình bày miệng / hoàn thành bảng điền khuyết.'],
              ],
              bodyText: '',
            },
          ]
        : []),
      ...(digitalLevel === 'chuyen_sau' && digitalIndicators.length > 0
        ? [
            {
              id: 'app-2',
              title: 'Phụ lục 2: Bảng kiểm nhanh đánh giá sản phẩm tích hợp Năng lực số (TT 02/2025)',
              purpose: 'Đánh giá ngắn gọn hiệu quả ứng dụng công cụ số tại tiết/hoạt động đã chọn.',
              columns: ['Tiêu chí đánh giá', 'Mức Tốt', 'Mức Đạt', 'Cần lưu ý'],
              rows: [
                ['1. Nội dung chuyên môn', 'Chính xác kiến thức bài học.', 'Cơ bản đúng trọng tâm.', 'Còn nhầm kiến thức.'],
                [`2. Kĩ năng số (${lvl})`, 'Thao tác công cụ số đúng mục tiêu, an toàn.', 'Thực hiện được ở mức cơ bản.', 'Cần GV hỗ trợ thêm.'],
              ],
              bodyText: '',
            },
          ]
        : []),
    ],
    homework: `Ôn lại nội dung trọng tâm bài "${defaultTitle}" trong SGK Kết nối tri thức với cuộc sống, hoàn thành bài tập SGK/SBT và chuẩn bị bài học tiếp theo.`,
  });
}

export const PREFILLED_LESSON_PLAN_STORAGE_KEY = 'exam_system_prefilled_lesson_plan_v1';

export interface SerializedLessonPlanExamBridgePayload {
  lessonPlanId?: string;
  mappedExamSubject: ExamSubject;
  originalSubject: string;
  grade: number;
  examTitle: string;
  promptText: string;
  lessonSummary: string;
}

export function mapLessonSubjectToExamSubject(
  lessonSubject: string,
  contextText = ''
): ExamSubject {
  const lower = `${lessonSubject} ${contextText}`.toLowerCase();
  if (lessonSubject === 'Toán học') return 'Toán học';
  if (lessonSubject === 'Vật lí') return 'Vật lý';
  if (lessonSubject === 'Hóa học') return 'Hóa học';
  if (lessonSubject === 'Sinh học') return 'Sinh học';
  if (lessonSubject === 'Tin học') return 'Tin học';
  if (lessonSubject === 'Ngữ văn') return 'Ngữ văn';
  if (lessonSubject === 'Tiếng Anh') return 'Tiếng Anh';
  if (lessonSubject === 'Lịch sử') return 'Lịch sử';
  if (lessonSubject === 'Địa lí') return 'Địa lý';
  if (lessonSubject === 'GDKT & PL' || lessonSubject === 'Giáo dục công dân (GDCD)') {
    return 'GDKT & PL';
  }
  if (lessonSubject === 'Khoa học tự nhiên (KHTN)') {
    if (/(?:quang\s*h[ọo]p|h[ôo]\s*h[ấa]p|t[ếe]\s*b[àa]o|di\s*truy[ềe]n|sinh\s*v[ậa]t|h[ệe]\s*sinh\s*th[áa]i)/i.test(lower)) {
      return 'Sinh học';
    }
    if (/(?:[áa]p\s*su[ấa]t|l[ựu]c|đ[iệe]n|quang\s*h[ọo]c|kh[ốo]i\s*l[ượu][ơo]ng\s*ri[êe]ng|[âa]m\s*thanh|nhi[ệe]t)/i.test(lower)) {
      return 'Vật lý';
    }
    return 'Hóa học';
  }
  if (lessonSubject === 'Lịch sử và Địa lí') {
    if (/(?:b[ảa]n\s*đ[ồo]|kh[íi]\s*h[ậa]u|đ[ịi]a\s*h[ìi]nh|s[ôo]ng|d[âa]n\s*c[ư]|v[ùu]ng\s*kinh\s*t[ếe]|bi[ểe]n\s*đ[ảa]o)/i.test(lower)) {
      return 'Địa lý';
    }
    return 'Lịch sử';
  }
  if (lessonSubject === 'Công nghệ') {
    return /(?:m[ạa]ng|l[ậa]p\s*tr[ìi]nh|tin|ph[ầa]n\s*m[ềe]m)/i.test(lower) ? 'Tin học' : 'Vật lý';
  }
  if (lessonSubject === 'Hoạt động trải nghiệm, hướng nghiệp (HĐTN-HN)') {
    return 'GDKT & PL';
  }
  return 'Ngữ văn';
}

export function serializeLessonPlanForExamCreation(
  doc: LessonPlan5512Document
): SerializedLessonPlanExamBridgePayload {
  const mappedExamSubject = mapLessonSubjectToExamSubject(
    doc.subject,
    `${doc.title} ${doc.curriculumBranch || ''} ${doc.objectives.knowledge.join(' ')}`
  );
  const knowledgeBullets = doc.objectives.knowledge
    .slice(0, 5)
    .map((k) => `- ${k}`)
    .join('\n');
  const digitalBullets = doc.objectives.digitalCompetencies
    .slice(0, 3)
    .map((d) => `- [${d.code}] ${d.manifestation}`)
    .join('\n');

  const promptText = [
    `Soạn bộ câu hỏi luyện tập / kiểm tra 15 phút củng cố cuối bài học: "${doc.title}"`,
    `- Cấp học & Lớp: ${doc.educationLevel} · Lớp ${doc.grade} · Môn học gốc: ${doc.subject}${doc.curriculumBranch ? ` (${doc.curriculumBranch})` : ''}`,
    `KIẾN THỨC TRỌNG TÂM CẦN KIỂM TRA:\n${knowledgeBullets}`,
    digitalBullets ? `NĂNG LỰC SỐ GẮN BÀI HỌC:\n${digitalBullets}` : '',
    `YÊU CẦU CẤU TRÚC ĐỀ LUYỆN TẬP (tổng 10 điểm):`,
    `- Phần I: 4–8 câu Trắc nghiệm nhiều lựa chọn (kiểm tra mức Biết và Hiểu các khái niệm cốt lõi).`,
    mappedExamSubject === 'Ngữ văn'
      ? `- Phần IV: 1–2 câu Tự luận Đọc hiểu / Viết ngắn vận dụng nội dung bài học.`
      : `- Phần II: 1–2 câu Đúng/Sai (mỗi câu 4 ý a, b, c, d gắn tình huống thực tế của bài) + Phần IV: 1 câu Tự luận/Thực hành ngắn.`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    lessonPlanId: doc.id,
    mappedExamSubject,
    originalSubject: doc.subject,
    grade: doc.grade,
    examTitle: `Phiếu luyện tập 15 phút – ${doc.title} (${doc.subject} ${doc.grade})`,
    promptText,
    lessonSummary: `${doc.subject} Lớp ${doc.grade} · ${doc.durationText}`,
  };
}

export function parsePpctItemsFromText(
  rawText: string,
  defaultType: LessonPlanType = 'standard'
): PpctLessonItem[] {
  const lines = (rawText || '')
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const items: PpctLessonItem[] = [];
  for (const rawLine of lines) {
    if (/^(?:stt|tuần|tiết\s*ppct|tên\s*bài|nội\s*dung|chủ\s*đề\s*\|)/i.test(rawLine) && !/\d+\s*tiết/i.test(rawLine)) {
      continue;
    }
    if (/^chương\s+[ivxlcdm\d]+\b/i.test(rawLine) && !/(?:bài|chủ\s*đề|tiết)\s*\d+/i.test(rawLine)) {
      continue;
    }

    const parts = rawLine.split(/\t|\|/).map((p) => p.trim()).filter(Boolean);
    let weekRange = '';
    let working = rawLine;
    if (parts.length >= 2) {
      const maybeWeek = parts.find((p) => /^tuần\s*\d+/i.test(p));
      if (maybeWeek) weekRange = maybeWeek;
      const longestText = parts
        .filter((p) => p !== maybeWeek && !/^\d{1,2}(?:\s*tiết)?$/i.test(p))
        .sort((a, b) => b.length - a.length)[0];
      if (longestText) working = `${longestText} ${parts.join(' ')}`;
    }

    let periods = 2;
    const periodExplicit = rawLine.match(/(\d{1,2})\s*ti[ếe]t/i);
    if (periodExplicit) {
      periods = Math.min(MAX_LESSON_PERIODS, Math.max(1, Number(periodExplicit[1])));
    } else if (parts.length >= 2) {
      const lastCol = parts[parts.length - 1];
      const numCol = lastCol.match(/^(\d{1,2})$/);
      if (numCol) {
        const val = Number(numCol[1]);
        if (val >= 1 && val <= MAX_LESSON_PERIODS) periods = val;
      } else {
        const rangeCol = rawLine.match(/(?:tiết|t)\s*(\d+)\s*[-–]\s*(\d+)/i);
        if (rangeCol) {
          const span = Number(rangeCol[2]) - Number(rangeCol[1]) + 1;
          if (span >= 1 && span <= MAX_LESSON_PERIODS) periods = span;
        }
      }
    }

    let cleanedTitle = (parts.length >= 2
      ? parts.filter((p) => !/^tuần\s*\d+/i.test(p) && !/^\d{1,2}(?:\s*tiết)?$/i.test(p)).join(' — ')
      : rawLine
    )
      .replace(/^\d+[\.)]\s*/, '')
      .replace(/\(?\s*\d{1,2}\s*ti[ếe]t\s*\)?/gi, '')
      .replace(/\[?\s*tu[ầa]n\s*\d+(?:\s*[-–]\s*\d+)?\s*\]?/gi, '')
      .replace(/^\s*[-–—|:]+\s*|\s*[-–—|:]+\s*$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    let lessonLabel = `Bài ${items.length + 1}`;
    const labelMatch = cleanedTitle.match(/^((?:Bài|Chủ\s*đề|Chuyên\s*đề|Tiết)\s*[\d\.]+)\s*[:.\-–]?\s*(.*)$/i);
    if (labelMatch) {
      lessonLabel = labelMatch[1].replace(/\s+/g, ' ').trim();
      cleanedTitle = (labelMatch[2] || cleanedTitle).trim();
    }
    if (!cleanedTitle) cleanedTitle = lessonLabel;

    let itemType: LessonPlanType = defaultType;
    if (/gi[áa]o\s*d[ụu]c\s*đ[ịi]a\s*ph[ươu][ơo]ng|gdđp/i.test(rawLine)) {
      itemType = 'local_education';
    } else if (/chuy[êe]n\s*đ[ềe]/i.test(rawLine)) {
      itemType = 'specialized_topic';
    }

    items.push({
      id: `ppct-${items.length + 1}`,
      orderNumber: items.length + 1,
      lessonLabel,
      title: sanitizeScienceFormulaText(cleanedTitle),
      periods,
      ...(weekRange ? { weekRange } : {}),
      lessonPlanType: itemType,
      selected: true,
    });
  }
  return items;
}

function normalizeTutoringLevel(raw: unknown): 'Cơ bản' | 'Củng cố' | 'Vận dụng / Ôn thi' {
  const s = String(raw || '').toLowerCase();
  if (/vận\s*dụng|ôn\s*thi|nâng\s*cao/.test(s)) return 'Vận dụng / Ôn thi';
  if (/củng\s*cố|thông\s*hiểu|trung\s*bình/.test(s)) return 'Củng cố';
  return 'Cơ bản';
}

export function normalizeTutoringCollection(
  raw: Partial<TutoringCollectionDocument>
): TutoringCollectionDocument {
  const rawGrade = Number(raw.grade);
  const grade = Number.isFinite(rawGrade) && rawGrade >= 6 && rawGrade <= 12 ? Math.round(rawGrade) : 12;
  const educationLevel: EducationLevel =
    raw.educationLevel === 'THCS' || raw.educationLevel === 'THPT'
      ? raw.educationLevel
      : inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(raw.subject, educationLevel, raw.title || raw.tutoringGoal || '');
  const totalSessions = Math.min(
    MAX_TUTORING_SESSIONS,
    Math.max(1, Math.round(Number(raw.totalSessions) || (Array.isArray(raw.sessions) ? raw.sessions.length : 2)))
  );
  const minutesPerSession = [45, 60, 90, 120].includes(Number(raw.minutesPerSession))
    ? Number(raw.minutesPerSession)
    : 90;
  const lessonPlanType: LessonPlanType =
    raw.lessonPlanType === 'specialized_topic' ||
    raw.lessonPlanType === 'local_education' ||
    raw.lessonPlanType === 'inclusive_education'
      ? raw.lessonPlanType
      : 'standard';
  const localRegionNote = sanitizeScienceFormulaText(raw.localRegionNote || '');
  const inclusiveDisabilities = normalizeInclusiveDisabilities(raw.inclusiveDisabilities, lessonPlanType);
  const inclusiveNote =
    lessonPlanType === 'inclusive_education' ? sanitizeScienceFormulaText(raw.inclusiveNote || '') : '';
  const digitalLevel: DigitalIntegrationLevel =
    raw.digitalLevel === 'chuyen_sau' ? 'chuyen_sau' : 'co_ban';
  const digitalScope: DigitalScopeMode =
    raw.digitalScope === 'whole_lesson' || raw.digitalScope === 'per_period' || raw.digitalScope === 'none'
      ? raw.digitalScope
      : 'none';
  const digitalPeriodNumbers = Array.isArray(raw.digitalPeriodNumbers)
    ? Array.from(new Set(raw.digitalPeriodNumbers.map(Number).filter((n) => n >= 1 && n <= totalSessions))).sort((a, b) => a - b)
    : [];
  const digitalActivities = Array.isArray(raw.digitalActivities)
    ? raw.digitalActivities.filter((a): a is LessonActivityType => ACTIVITY_ORDER_TYPES.includes(a))
    : [];

  const rawSessions = Array.isArray(raw.sessions) ? raw.sessions : [];
  const sessions: TutoringSessionDocument[] = rawSessions.slice(0, MAX_TUTORING_SESSIONS).map((sec, sIdx) => {
    const sessionNumber =
      Number(sec?.sessionNumber) >= 1 && Number(sec?.sessionNumber) <= MAX_TUTORING_SESSIONS
        ? Math.round(Number(sec!.sessionNumber))
        : sIdx + 1;
    const rawTypes = Array.isArray(sec?.problemTypes) ? sec.problemTypes : [];
    const problemTypes: TutoringProblemTypeGroup[] = rawTypes.map((pt, ptIdx) => {
      const normalizeExList = (list: unknown, prefix: string): TutoringExerciseItem[] =>
        Array.isArray(list)
          ? list
              .filter((item) => item && (item.prompt || item.detailedSolution))
              .map((item, idx) => ({
                id: item.id || `${prefix}-${idx + 1}`,
                orderNumber: Number(item.orderNumber) > 0 ? Math.round(Number(item.orderNumber)) : idx + 1,
                level: normalizeTutoringLevel(item.level),
                prompt: sanitizeScienceFormulaText(item.prompt || ''),
                detailedSolution: sanitizeScienceFormulaText(item.detailedSolution || ''),
              }))
          : [];
      return {
        id: pt?.id || `s${sessionNumber}-type-${ptIdx + 1}`,
        typeNumber: Number(pt?.typeNumber) > 0 ? Math.round(Number(pt!.typeNumber)) : ptIdx + 1,
        typeName: sanitizeScienceFormulaText(pt?.typeName || `Dạng ${ptIdx + 1}: Bài tập trọng tâm`),
        method: sanitizeScienceFormulaText(pt?.method || 'Áp dụng định nghĩa, công thức chuẩn SGK Kết nối tri thức và kiểm tra điều kiện xác định.'),
        examples: normalizeExList(pt?.examples, `s${sessionNumber}-pt${ptIdx + 1}-ex`),
        practiceExercises: normalizeExList(pt?.practiceExercises, `s${sessionNumber}-pt${ptIdx + 1}-pr`),
      };
    });

    const autoWorksheetQuestions: TutoringWorksheetQuestion[] = [];
    problemTypes.forEach((pt) => {
      pt.practiceExercises.forEach((ex) => {
        autoWorksheetQuestions.push({
          orderNumber: autoWorksheetQuestions.length + 1,
          levelTag: ex.level,
          prompt: ex.prompt,
        });
      });
    });

    const rawWorksheetQs = Array.isArray(sec?.worksheet?.questions) ? sec.worksheet.questions : [];
    const worksheetQuestions: TutoringWorksheetQuestion[] =
      rawWorksheetQs.length > 0
        ? rawWorksheetQs
            .filter((q) => q && q.prompt)
            .map((q, qIdx) => ({
              orderNumber: Number(q.orderNumber) > 0 ? Math.round(Number(q.orderNumber)) : qIdx + 1,
              levelTag: normalizeTutoringLevel(q.levelTag),
              prompt: sanitizeScienceFormulaText(q.prompt),
            }))
        : autoWorksheetQuestions;

    const hasDigitalSec =
      digitalScope !== 'none' &&
      (digitalPeriodNumbers.length === 0 || digitalPeriodNumbers.includes(sessionNumber)) &&
      Boolean(sec?.hasDigitalIntegration);

    return {
      id: sec?.id || `tutoring-session-${sessionNumber}`,
      sessionNumber,
      sessionTitle: sanitizeScienceFormulaText(
        sec?.sessionTitle || `Buổi ${sessionNumber}: Ôn tập và rèn kĩ năng ${subject}`
      ),
      durationMinutes: Number(sec?.durationMinutes) > 0 ? Math.round(Number(sec!.durationMinutes)) : minutesPerSession,
      targetAudience: sanitizeScienceFormulaText(sec?.targetAudience || 'Học sinh cần củng cố kiến thức nền tảng và nâng cao kĩ năng giải bài tập.'),
      hasDigitalIntegration: hasDigitalSec,
      digitalCompetencyTag: hasDigitalSec ? String(sec?.digitalCompetencyTag || '').trim() : '',
      objectives: cleanStrList(sec?.objectives, [
        `Hệ thống hóa kiến thức trọng tâm và giải thành thạo các dạng bài tập của Buổi ${sessionNumber}.`,
      ]),
      coreKnowledgeSummary: cleanStrList(sec?.coreKnowledgeSummary, [
        'Tóm tắt khái niệm, định lí, công thức chuẩn SGK Kết nối tri thức với cuộc sống.',
      ]),
      ...(sec?.inclusiveSupport ? { inclusiveSupport: sanitizeScienceFormulaText(sec.inclusiveSupport) } : {}),
      ...(sec?.localContextNote ? { localContextNote: sanitizeScienceFormulaText(sec.localContextNote) } : {}),
      problemTypes,
      worksheet: {
        title: sanitizeScienceFormulaText(
          sec?.worksheet?.title || `PHIẾU BÀI TẬP TỰ LUYỆN – BUỔI ${sessionNumber}`
        ),
        instructions: sanitizeScienceFormulaText(
          sec?.worksheet?.instructions ||
            'Học sinh trình bày rõ ràng các bước giải vào vở; chú ý điều kiện xác định, đơn vị và quy tắc làm tròn (nếu có).'
        ),
        questions: worksheetQuestions,
      },
    };
  });

  return {
    ...(raw.id ? { id: raw.id } : {}),
    title: sanitizeScienceFormulaText(raw.title || `Kế hoạch Dạy thêm / Bồi dưỡng ${subject} Lớp ${grade}`),
    subject,
    grade,
    educationLevel,
    bookSeries: sanitizeScienceFormulaText(raw.bookSeries || DEFAULT_BOOK_SERIES_KNTT) || DEFAULT_BOOK_SERIES_KNTT,
    lessonPlanType,
    ...(localRegionNote ? { localRegionNote } : {}),
    ...(inclusiveDisabilities.length > 0 ? { inclusiveDisabilities } : {}),
    ...(inclusiveNote ? { inclusiveNote } : {}),
    totalSessions,
    minutesPerSession,
    tutoringGoal: sanitizeScienceFormulaText(
      raw.tutoringGoal || 'Củng cố kiến thức chuẩn SGK Kết nối tri thức, phân dạng bài tập rõ ràng và rèn kĩ năng giải đề.'
    ),
    schoolName: (raw.schoolName || 'TRƯỜNG THCS/THPT ..............................').trim(),
    departmentName: (raw.departmentName || `TỔ CHUYÊN MÔN ${subject.toUpperCase()}`).trim(),
    teacherName: (raw.teacherName || 'Giáo viên: ..............................').trim(),
    knttAlignmentNote:
      sanitizeScienceFormulaText(raw.knttAlignmentNote) ||
      `Hệ thống kiến thức và bài tập dạy thêm bám sát SGK ${subject} Lớp ${grade} – Kết nối tri thức với cuộc sống.`,
    digitalLevel,
    digitalScope,
    digitalPeriodNumbers,
    digitalActivities,
    sessions,
    ...(raw.modelUsed ? { modelUsed: raw.modelUsed } : {}),
  };
}

export function createStarterTutoringCollection(params: {
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  title?: string;
  totalSessions?: number;
  minutesPerSession?: number;
  tutoringGoal?: string;
  lessonPlanType?: LessonPlanType;
  localRegionNote?: string;
  inclusiveDisabilities?: InclusiveDisabilityType[];
  inclusiveNote?: string;
  digitalLevel?: DigitalIntegrationLevel;
  digitalScope?: DigitalScopeMode;
  digitalPeriodNumbers?: number[];
  digitalActivities?: LessonActivityType[];
}): TutoringCollectionDocument {
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const level = params.educationLevel || inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(params.subject, level, params.title || '');
  const totalSessions = Math.min(MAX_TUTORING_SESSIONS, Math.max(1, Math.round(params.totalSessions || 2)));
  const minutesPerSession = params.minutesPerSession || 90;
  const isMath12 = subject === 'Toán học' && grade === 12;
  const lvl = getDigitalLevelSuffixForGrade(grade);

  const sessions: TutoringSessionDocument[] = Array.from({ length: totalSessions }, (_, idx) => {
    const sNum = idx + 1;
    const hasNls =
      params.digitalScope !== 'none' &&
      (!params.digitalPeriodNumbers?.length || params.digitalPeriodNumbers.includes(sNum)) &&
      (params.digitalActivities?.length ?? 0) > 0;
    const samplePrompt1 = isMath12
      ? 'Tìm các khoảng đồng biến, nghịch biến và điểm cực trị của hàm số $y = x^3 - 3x^2 + 2$.'
      : `Trình bày và giải bài tập cơ bản trọng tâm Buổi ${sNum} môn ${subject} Lớp ${grade} theo SGK Kết nối tri thức.`;
    const sampleSol1 = isMath12
      ? 'Tập xác định $D = \\mathbb{R}$. Ta có $y\' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$. Lập bảng xét dấu $y\'$: hàm số đồng biến trên $(-\\infty; 0)$ và $(2; +\\infty)$, nghịch biến trên $(0; 2)$; đạt cực đại tại $x=0$ ($y_{CĐ}=2$) và cực tiểu tại $x=2$ ($y_{CT}=-2$).'
      : 'Áp dụng trực tiếp công thức/định nghĩa chuẩn SGK Kết nối tri thức để tính toán theo từng bước rõ ràng.';

    return {
      id: `tutoring-session-${sNum}`,
      sessionNumber: sNum,
      sessionTitle: isMath12
        ? sNum === 1
          ? 'Buổi 1: Tính đơn điệu, cực trị và đường tiệm cận của đồ thị hàm số'
          : `Buổi ${sNum}: Khảo sát, vẽ đồ thị và bài toán ứng dụng thực tiễn (Phần ${sNum})`
        : `Buổi ${sNum}: ${params.title || `Chuyên đề ôn tập ${subject} Lớp ${grade}`} (Phần ${sNum})`,
      durationMinutes: minutesPerSession,
      targetAudience: 'Học sinh học thêm theo lớp / nhóm củng cố và nâng cao.',
      hasDigitalIntegration: hasNls,
      digitalCompetencyTag: hasNls ? `5.2.${lvl}a` : '',
      objectives: [
        `Nắm vững hệ thống kiến thức nền tảng và công thức trọng tâm của Buổi ${sNum} chuẩn SGK Kết nối tri thức.`,
        'Thành thạo phương pháp nhận dạng bài tập theo từng dạng và tự giải được Phiếu bài tập cuối buổi.',
      ],
      coreKnowledgeSummary: isMath12
        ? [
            'Điều kiện cần và đủ về dấu của $y\'$ để hàm số đồng biến, nghịch biến trên khoảng $K$.',
            'Tiệm cận đứng $x = x_0$, tiệm cận ngang $y = y_0$ và tiệm cận xiên $y = ax + b$ ($a \\neq 0$) của đồ thị hàm phân thức.',
          ]
        : [
            `Hệ thống khái niệm, công thức cốt lõi và lưu ý điều kiện áp dụng trong ${subject} Lớp ${grade} (SGK KNTT).`,
          ],
      problemTypes: [
        {
          id: `s${sNum}-type-1`,
          typeNumber: 1,
          typeName: isMath12
            ? 'Dạng 1: Xét tính đơn điệu, cực trị và nhận dạng đồ thị'
            : `Dạng 1: Câu hỏi, bài tập nhận biết – củng cố nền tảng (Buổi ${sNum})`,
          method: isMath12
            ? 'Bước 1: Tìm tập xác định $D$. Bước 2: Tính $y\'$, giải $y\'=0$. Bước 3: Lập bảng biến thiên và kết luận.'
            : 'Bước 1: Xác định đúng dữ kiện bài toán và điều kiện kèm theo. Bước 2: Áp dụng công thức chuẩn và kết luận.',
          examples: [
            {
              id: `s${sNum}-ex-1`,
              orderNumber: 1,
              level: 'Cơ bản',
              prompt: samplePrompt1,
              detailedSolution: sampleSol1,
            },
          ],
          practiceExercises: [
            {
              id: `s${sNum}-pr-1`,
              orderNumber: 1,
              level: 'Cơ bản',
              prompt: isMath12
                ? `Tìm đường tiệm cận đứng và tiệm cận ngang của đồ thị hàm số $y = \\frac{2x + 1}{x - ${sNum}}$.`
                : `Bài 1 (Cơ bản): Vận dụng công thức trọng tâm Buổi ${sNum} để giải bài tập mẫu số ${sNum}.`,
              detailedSolution: isMath12
                ? `Tập xác định $D = \\mathbb{R} \\setminus \\{${sNum}\\}$. Ta có $\\lim\\limits_{x \\to ${sNum}^+} y = +\\infty$ nên tiệm cận đứng $x = ${sNum}$; $\\lim\\limits_{x \\to \\pm\\infty} y = 2$ nên tiệm cận ngang $y = 2$.`
                : 'Thay số liệu đúng đơn vị chuẩn và kiểm tra kết quả sau mỗi bước tính.',
            },
            {
              id: `s${sNum}-pr-2`,
              orderNumber: 2,
              level: 'Củng cố',
              prompt: isMath12
                ? 'Xác định đường tiệm cận xiên của đồ thị hàm số $y = \\frac{x^2 + 2x + 3}{x + 1}$.'
                : `Bài 2 (Củng cố): Phân tích tình huống kết hợp 2 bước suy luận trong phạm vi Buổi ${sNum}.`,
              detailedSolution: isMath12
                ? 'Chia đa thức: $y = x + 1 + \\frac{2}{x+1}$. Vì $\\lim\\limits_{x \\to \\pm\\infty} \\frac{2}{x+1} = 0$ nên đường tiệm cận xiên là $y = x + 1$.'
                : 'Thiết lập mối liên hệ giữa các đại lượng theo đúng định luật/định lí trong SGK Kết nối tri thức.',
            },
            {
              id: `s${sNum}-pr-3`,
              orderNumber: 3,
              level: 'Vận dụng / Ôn thi',
              prompt: isMath12
                ? 'Tìm giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = x^3 - 3x + 5$ trên đoạn $[0; 2]$.'
                : `Bài 3 (Vận dụng / Ôn thi): Giải quyết bài toán thực tiễn gắn với chủ đề Buổi ${sNum}.`,
              detailedSolution: isMath12
                ? 'Tính $y\' = 3x^2 - 3 = 0 \\Rightarrow x = 1 \\in [0; 2]$. Ta có $y(0) = 5$, $y(1) = 3$, $y(2) = 7$. Vậy $\\max_{[0;2]} y = 7$ và $\\min_{[0;2]} y = 3$.'
                : 'Mô hình hóa bài toán thực tiễn, giải phương trình/hệ biểu thức và đối chiếu điều kiện thực tế.',
            },
          ],
        },
      ],
      worksheet: {
        title: `PHIẾU BÀI TẬP TỰ LUYỆN – BUỔI ${sNum}`,
        instructions: 'Học sinh trình bày lời giải chi tiết vào vở (không xem trước phần hướng dẫn của giáo viên).',
        questions: [],
      },
    };
  });

  return normalizeTutoringCollection({
    title: params.title?.trim() || `Kế hoạch Dạy thêm ${subject} Lớp ${grade} (${totalSessions} buổi)`,
    subject,
    grade,
    educationLevel: level,
    lessonPlanType: params.lessonPlanType || 'standard',
    localRegionNote: params.localRegionNote,
    inclusiveDisabilities: params.inclusiveDisabilities,
    inclusiveNote: params.inclusiveNote,
    totalSessions,
    minutesPerSession,
    tutoringGoal: params.tutoringGoal,
    digitalLevel: params.digitalLevel,
    digitalScope: params.digitalScope,
    digitalPeriodNumbers: params.digitalPeriodNumbers,
    digitalActivities: params.digitalActivities,
    sessions,
  });
}
