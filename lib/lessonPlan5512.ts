import type { ExamSubject } from './subjects';

export type EducationLevel = 'THCS' | 'THPT';
export type DigitalIntegrationLevel = 'co_ban' | 'chuyen_sau';
export type LessonActivityType =
  | 'khoi_dong'
  | 'hinh_thanh_kien_thuc'
  | 'luyen_tap'
  | 'van_dung';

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
  organization: {
    transfer: string;
    execution: string;
    reporting: string;
    conclusion: string;
  };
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
  digitalLevel: DigitalIntegrationLevel;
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
  };

  equipmentAndMaterials: {
    teacherTraditional: string[];
    teacherDigital: string[];
    studentTraditional: string[];
    studentDigital: string[];
  };

  activities: LessonActivity5512[];
  appendices: LessonWorksheetAppendix[];
  homework: string;
}

export interface ExtractedLessonPlanPromptHints {
  grade: number;
  educationLevel: EducationLevel;
  subject: string;
  lessonTitle: string;
  periods: number;
  digitalLevel: DigitalIntegrationLevel;
  digitalActivities?: LessonActivityType[];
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

export function extractLessonPlanHintsFromPrompt(
  promptText: string,
  fallback?: {
    educationLevel?: EducationLevel;
    grade?: number;
    subject?: string;
    periods?: number;
    digitalLevel?: DigitalIntegrationLevel;
  }
): ExtractedLessonPlanPromptHints {
  const raw = (promptText || '').trim();
  const lower = raw.toLowerCase();

  let grade = fallback?.grade && fallback.grade >= 6 && fallback.grade <= 12 ? fallback.grade : 12;
  const gradeExplicit = raw.match(/(?:l[ớo]p|kh[ốo]i|to[áa]n|khtn|v[ăa]n|anh|s[ửu]|đ[ịi]a|l[ýí]|h[óo]a|sinh|tin|gdcd|c[ôo]ng\s*ngh[ệe])\s*(6|7|8|9|10|11|12)\b/i);
  if (gradeExplicit) {
    grade = Number(gradeExplicit[1]);
  } else {
    const numMatch = raw.match(/\b(6|7|8|9|10|11|12)\b/);
    if (numMatch && !new RegExp(`${numMatch[1]}\\s*(?:ti[ếe]t|ph[úu]t)`, 'i').test(raw)) {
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

  let periods = fallback?.periods && fallback.periods >= 1 && fallback.periods <= 6 ? fallback.periods : 1;
  const periodMatch = raw.match(/(\d)\s*ti[ếe]t/i);
  if (periodMatch) {
    const val = Number(periodMatch[1]);
    if (val >= 1 && val <= 6) periods = val;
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
  const titleMatch = raw.match(/(?:b[àa]i|ch[ủu]\s*đ[ềe])\s*:?\s*["“]?([^,\.\n”"]+?)["”]?(?=(?:,|\.|;|\s+\d\s*ti[ếe]t|\s+t[íi]ch\s*h[ợo]p|\s+l[ồo]ng\s*gh[ée]p|$))/i);
  if (titleMatch && titleMatch[1].trim().length >= 3) {
    lessonTitle = titleMatch[1].trim();
  }

  return {
    grade,
    educationLevel,
    subject,
    lessonTitle,
    periods,
    digitalLevel,
    ...(detectedActs.length > 0 ? { digitalActivities: detectedActs } : {}),
  };
}

function cleanStrList(val: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(val)) {
    const cleaned = val
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/\r?\n+/)
      .map((s) => s.replace(/^[-•*]\s*/, '').trim())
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
  const periods = Number.isFinite(rawPeriods) && rawPeriods >= 1 && rawPeriods <= 6 ? Math.round(rawPeriods) : 1;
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

  const rawActivities = Array.isArray(raw.activities) ? raw.activities : [];
  const activities: LessonActivity5512[] = ACTIVITY_ORDER_TYPES.map((type, idx) => {
    const matched =
      rawActivities.find((a) => a?.activityType === type) || rawActivities[idx];
    const hasDigital = explicitSelectedSet
      ? explicitSelectedSet.has(type)
      : typeof matched?.hasDigitalIntegration === 'boolean'
      ? matched.hasDigitalIntegration
      : type === 'luyen_tap';

    return {
      id: matched?.id || `act-${idx + 1}`,
      orderNumber: idx + 1,
      activityType: type,
      title: (matched?.title || DEFAULT_ACTIVITY_TITLES[type]).trim(),
      durationMinutes:
        Number(matched?.durationMinutes) > 0
          ? Math.round(Number(matched!.durationMinutes))
          : DEFAULT_DURATIONS_BY_TYPE[type] * periods,
      hasDigitalIntegration: hasDigital,
      digitalCompetencyTag: hasDigital ? (matched?.digitalCompetencyTag || '').trim() : '',
      objectives: (
        matched?.objectives ||
        'Học sinh hoàn thành mục tiêu kiến thức và kĩ năng trọng tâm của hoạt động.'
      ).trim(),
      content: (
        matched?.content ||
        'Thực hiện nhiệm vụ học tập cá nhân hoặc theo nhóm dưới sự hướng dẫn của giáo viên.'
      ).trim(),
      products: (
        matched?.products ||
        'Câu trả lời, bài giải trên vở/bảng hoặc phiếu học tập của học sinh.'
      ).trim(),
      organization: {
        transfer: (
          matched?.organization?.transfer ||
          'Giáo viên giao nhiệm vụ rõ ràng, nêu yêu cầu sản phẩm và thời gian thực hiện.'
        ).trim(),
        execution: (
          matched?.organization?.execution ||
          'Học sinh thực hiện nhiệm vụ cá nhân/nhóm; giáo viên quan sát, hỗ trợ kịp thời.'
        ).trim(),
        reporting: (
          matched?.organization?.reporting ||
          'Đại diện học sinh/nhóm trình bày kết quả; cả lớp nhận xét, bổ sung.'
        ).trim(),
        conclusion: (
          matched?.organization?.conclusion ||
          'Giáo viên nhận xét, chuẩn hóa kiến thức và chuyển tiếp sang hoạt động tiếp theo.'
        ).trim(),
      },
    };
  });

  const activeDigitalActivities = activities
    .filter((a) => a.hasDigitalIntegration)
    .map((a) => a.activityType);
  const activeDigitalSet = new Set<LessonActivityType>(activeDigitalActivities);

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

  if (hasExplicitDigitalSelection) {
    if (activeDigitalSet.size === 0) {
      digitalCompetencies = [];
    } else {
      digitalCompetencies = digitalCompetencies.filter((ind) => {
        const refType = inferActivityTypeFromRef(ind.activityRef);
        return refType ? activeDigitalSet.has(refType) : activeDigitalSet.size > 0;
      });
      if (digitalCompetencies.length === 0) {
        digitalCompetencies = activeDigitalActivities
          .slice(0, 2)
          .map((t) => buildFallbackIndicatorForActivity(t, lvl, toolProfile.digitalTools[0]));
      }
    }
  } else if (digitalCompetencies.length === 0 && activeDigitalActivities.length > 0) {
    digitalCompetencies = activeDigitalActivities
      .slice(0, 2)
      .map((t) => buildFallbackIndicatorForActivity(t, lvl, toolProfile.digitalTools[0]));
  }

  // Đồng bộ digitalCompetencyTag trên hoạt động nếu hoạt động có tích hợp nhưng chưa có tag
  if (digitalCompetencies.length > 0) {
    activities.forEach((act) => {
      if (act.hasDigitalIntegration && !act.digitalCompetencyTag) {
        const matchedTags = digitalCompetencies
          .filter((d) => inferActivityTypeFromRef(d.activityRef) === act.activityType)
          .map((d) => d.code)
          .filter(Boolean);
        if (matchedTags.length > 0) {
          act.digitalCompetencyTag = matchedTags.join(', ');
        }
      }
    });
  }

  const rawAppendices = Array.isArray(raw.appendices) ? raw.appendices : [];
  const appendices: LessonWorksheetAppendix[] = rawAppendices
    .filter((ap) => ap && (ap.title || ap.bodyText || (Array.isArray(ap.rows) && ap.rows.length > 0)))
    .map((ap, idx) => ({
      id: ap.id || `app-${idx + 1}`,
      title: (ap.title || `Phụ lục ${idx + 1}: Phiếu học tập`).trim(),
      purpose: (ap.purpose || '').trim(),
      columns: Array.isArray(ap.columns) ? ap.columns.map((c) => String(c || '').trim()).filter(Boolean) : [],
      rows: Array.isArray(ap.rows)
        ? ap.rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
        : [],
      bodyText: (ap.bodyText || '').trim(),
    }));

  const defaultBranch =
    subject === 'Khoa học tự nhiên (KHTN)'
      ? 'Mạch kiến thức KHTN (Hóa học / Vật lí / Sinh học)'
      : subject === 'Lịch sử và Địa lí'
      ? 'Phân môn Lịch sử & Phân môn Địa lí'
      : undefined;

  return {
    id: raw.id,
    teacherId: raw.teacherId,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    modelUsed: raw.modelUsed,
    schoolName: (raw.schoolName || 'TRƯỜNG THCS/THPT ..............................').trim(),
    departmentName: (raw.departmentName || 'TỔ CHUYÊN MÔN ..............................').trim(),
    teacherName: (raw.teacherName || 'Giáo viên: ..............................').trim(),
    title: (raw.title || `Kế hoạch bài dạy môn ${subject} (Lớp ${grade})`).trim(),
    educationLevel,
    subject,
    grade,
    periods,
    durationText: (raw.durationText || `${periods} tiết (${periods * 45} phút)`).trim(),
    digitalLevel,
    digitalActivities: activeDigitalActivities,
    bookSeries: (raw.bookSeries || 'GDPT 2018 (SGK thống nhất từ năm 2026)').trim(),
    promptText: (raw.promptText || '').trim(),
    curriculumBranch: raw.curriculumBranch?.trim() || defaultBranch,
    objectives: {
      knowledge: cleanStrList(raw.objectives?.knowledge, [
        `Trình bày và vận dụng được các kiến thức trọng tâm của bài "${raw.title || subject}" theo Chương trình GDPT 2018.`,
      ]),
      generalCompetencies: cleanStrList(raw.objectives?.generalCompetencies, [
        'Tự chủ và tự học: chủ động tìm đọc tài liệu SGK, hoàn thành nhiệm vụ cá nhân.',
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
    },
    equipmentAndMaterials: {
      teacherTraditional: cleanStrList(raw.equipmentAndMaterials?.teacherTraditional, [
        'SGK, SGV Chương trình GDPT 2018; bảng viết, bảng phụ, phiếu học tập in sẵn.',
      ]),
      teacherDigital:
        activeDigitalActivities.length > 0
          ? cleanStrList(raw.equipmentAndMaterials?.teacherDigital, [toolProfile.digitalTools[0]])
          : cleanStrList(raw.equipmentAndMaterials?.teacherDigital, [
              'Không bắt buộc (sử dụng máy chiếu/tivi lớp học trình chiếu bài giảng nếu cần).',
            ]),
      studentTraditional: cleanStrList(raw.equipmentAndMaterials?.studentTraditional, [
        'SGK, vở ghi, đồ dùng học tập cá nhân theo đặc thù môn học.',
      ]),
      studentDigital:
        activeDigitalActivities.length > 0
          ? cleanStrList(raw.equipmentAndMaterials?.studentDigital, [
              'Thiết bị học tập có kết nối (dùng ngắn gọn tại hoạt động đã chọn, có thể dùng chung theo nhóm).',
            ])
          : cleanStrList(raw.equipmentAndMaterials?.studentDigital, ['Không yêu cầu thiết bị số.']),
    },
    activities,
    appendices,
    homework: (
      raw.homework ||
      'Ôn tập nội dung trọng tâm của bài, hoàn thành bài tập trong SGK/SBT và chuẩn bị bài học tiếp theo.'
    ).trim(),
  };
}

export function createStarterLessonPlan5512(params: {
  educationLevel?: EducationLevel;
  grade?: number;
  subject?: string;
  title?: string;
  periods?: number;
  digitalLevel?: DigitalIntegrationLevel;
  digitalActivities?: LessonActivityType[];
  promptText?: string;
}): LessonPlan5512Document {
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const level = params.educationLevel || inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(params.subject, level, params.title || params.promptText || '');
  const periods = params.periods && params.periods >= 1 ? params.periods : 1;
  const digitalLevel = params.digitalLevel || 'co_ban';
  const selectedDigitalActivities = Array.isArray(params.digitalActivities)
    ? params.digitalActivities.filter((a) => ACTIVITY_ORDER_TYPES.includes(a))
    : [...DEFAULT_SELECTIVE_DIGITAL_ACTIVITIES];
  const selectedSet = new Set<LessonActivityType>(selectedDigitalActivities);

  const lvl = getDigitalLevelSuffixForGrade(grade);
  const tools = getSubjectDigitalToolProfile(subject, grade);

  const defaultTitle =
    params.title?.trim() ||
    (subject === 'Toán học' && grade === 12
      ? 'Khảo sát sự biến thiên và vẽ đồ thị hàm số'
      : subject === 'Khoa học tự nhiên (KHTN)'
      ? 'Phản ứng hóa học và năng lượng của phản ứng'
      : subject === 'Lịch sử và Địa lí'
      ? 'Việt Nam từ năm 1945 đến năm 1954'
      : `Bài dạy môn ${subject} (Lớp ${grade})`);

  const isMath12Sample = subject === 'Toán học' && grade === 12;
  const digitalIndicators = selectedDigitalActivities.map((actType) =>
    buildFallbackIndicatorForActivity(actType, lvl, tools.digitalTools[0])
  );

  const useNls = (t: LessonActivityType) => selectedSet.has(t);

  return normalizeLessonPlan5512({
    schoolName: level === 'THCS' ? 'TRƯỜNG THCS ..............................' : 'TRƯỜNG THPT ..............................',
    departmentName: `TỔ CHUYÊN MÔN ${subject.toUpperCase()}`,
    teacherName: 'Giáo viên: ..............................',
    title: defaultTitle,
    educationLevel: level,
    subject,
    grade,
    periods,
    digitalLevel,
    digitalActivities: selectedDigitalActivities,
    promptText: params.promptText || '',
    curriculumBranch:
      subject === 'Khoa học tự nhiên (KHTN)'
        ? 'Phân môn: Hóa học – Biến đổi chất và năng lượng'
        : subject === 'Lịch sử và Địa lí'
        ? 'Phân môn Lịch sử & Phân môn Địa lí tích hợp'
        : undefined,
    objectives: {
      knowledge: isMath12Sample
        ? [
            'Trình bày được đầy đủ các bước trong sơ đồ khảo sát và vẽ đồ thị hàm số bậc ba, hàm phân thức hữu tỉ.',
            'Vận dụng được đạo hàm để xác định tính đơn điệu, cực trị, tiệm cận và bảng biến thiên của hàm số.',
          ]
        : [
            `Hiểu và trình bày được kiến thức trọng tâm bài "${defaultTitle}" theo Yêu cầu cần đạt Chương trình GDPT 2018.`,
            'Vận dụng được kiến thức để giải quyết các câu hỏi, bài tập trọng tâm trên lớp.',
          ],
      generalCompetencies: [
        'Tự chủ và tự học: chủ động đọc SGK, phân tích ví dụ và hoàn thành nhiệm vụ học tập.',
        'Giao tiếp và hợp tác: trao đổi cặp đôi/nhóm mạch lạc, biết lắng nghe và phản biện tích cực.',
        'Giải quyết vấn đề và sáng tạo: phân tích bài toán/tình huống và trình bày cách giải hợp lí.',
      ],
      subjectCompetencies: [
        isMath12Sample
          ? 'Tư duy và lập luận toán học; Mô hình hóa toán học; Kĩ năng phác thảo và đọc hiểu đồ thị hàm số.'
          : `Phát triển năng lực đặc thù môn ${subject} thông qua phân tích kiến thức, luyện tập và giải quyết vấn đề thực tiễn.`,
      ],
      digitalCompetencies: digitalIndicators,
      qualities: [
        'Chăm chỉ, cẩn thận, trung thực trong tính toán, trình bày bài và hợp tác nhóm.',
        selectedSet.size > 0
          ? 'Có ý thức tuân thủ quy tắc an toàn và liêm chính học thuật khi khai thác công cụ số.'
          : 'Tự giác, có trách nhiệm với nhiệm vụ học tập cá nhân và tập thể.',
      ],
    },
    equipmentAndMaterials: {
      teacherTraditional: [
        'SGK, SGV GDPT 2018; kế hoạch bài dạy; bảng viết, thước kẻ, bảng phụ và Phiếu học tập in giấy.',
      ],
      teacherDigital:
        selectedSet.size > 0
          ? [tools.digitalTools[0]]
          : ['Không bắt buộc (sử dụng máy chiếu trình chiếu slide bài giảng nếu có).'],
      studentTraditional: ['SGK, vở ghi, vở bài tập và dụng cụ học tập cá nhân theo quy định môn học.'],
      studentDigital:
        selectedSet.size > 0
          ? ['Thiết bị học tập có kết nối (dùng ngắn gọn theo nhóm tại hoạt động được tích hợp).']
          : ['Không yêu cầu thiết bị số.'],
    },
    activities: [
      {
        id: 'act-1',
        orderNumber: 1,
        activityType: 'khoi_dong',
        title: 'Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)',
        durationMinutes: Math.round(periods * 5),
        hasDigitalIntegration: useNls('khoi_dong'),
        digitalCompetencyTag: useNls('khoi_dong') ? `1.1.${lvl}a` : '',
        objectives: useNls('khoi_dong')
          ? `Tạo hứng thú, huy động kiến thức nền dẫn vào bài mới; lồng ghép nhẹ Năng lực số (1.1.${lvl}a): quan sát nhanh học liệu/câu hỏi khởi động trực quan.`
          : 'Tạo hứng thú học tập, ôn lại kiến thức cũ và dẫn dắt tự nhiên vào bài học mới.',
        content: useNls('khoi_dong')
          ? `HS quan sát nhanh tình huống gợi mở kết hợp trả lời 2–3 câu hỏi ngắn trên học liệu trực quan/Quiz ngắn liên quan đến "${defaultTitle}".`
          : isMath12Sample
          ? 'HS trả lời nhanh câu hỏi gợi nhớ về mối liên hệ giữa dấu đạo hàm $y\'$ và tính đơn điệu, cực trị của hàm số thông qua hình vẽ/ví dụ trên bảng.'
          : `HS quan sát ví dụ thực tế hoặc trả lời câu hỏi gợi mở của giáo viên về chủ đề "${defaultTitle}".`,
        products: 'Câu trả lời miệng của học sinh và câu hỏi trọng tâm đặt ra cho tiết học.',
        organization: {
          transfer: useNls('khoi_dong')
            ? 'GV nêu tình huống mở đầu ngắn gọn (kết hợp trình chiếu/mã QR câu hỏi nhanh 3 phút).'
            : 'GV nêu câu hỏi gợi mở trên bảng và yêu cầu HS suy nghĩ trong 2 phút.',
          execution: 'HS suy nghĩ cá nhân, trao đổi ngắn với bạn cùng bàn.',
          reporting: 'GV gọi 2 HS trả lời trước lớp; HS khác nhận xét bổ sung.',
          conclusion: 'GV nhận xét, tổng hợp ý kiến và ghi tên bài học lên bảng.',
        },
      },
      {
        id: 'act-2',
        orderNumber: 2,
        activityType: 'hinh_thanh_kien_thuc',
        title: 'Hoạt động 2: Hình thành kiến thức mới',
        durationMinutes: Math.round(periods * 18),
        hasDigitalIntegration: useNls('hinh_thanh_kien_thuc'),
        digitalCompetencyTag: useNls('hinh_thanh_kien_thuc') ? `1.1.${lvl}a` : '',
        objectives: useNls('hinh_thanh_kien_thuc')
          ? `HS nắm vững kiến thức cốt lõi của bài; rèn Năng lực số (1.1.${lvl}a): khai thác học liệu số (${tools.digitalTools[0]}) hỗ trợ trực quan hóa nội dung trọng tâm.`
          : 'Học sinh tự lực tìm hiểu SGK, thảo luận để chiếm lĩnh kiến thức cốt lõi và quy trình giải quyết vấn đề trọng tâm.',
        content: useNls('hinh_thanh_kien_thuc')
          ? isMath12Sample
            ? 'HS hoàn thành Phiếu học tập số 1 trên giấy, kết hợp quan sát/kiểm chứng nhanh đồ thị hàm số $y = x^3 - 3x + 2$ trên GeoGebra.'
            : `HS thực hiện Phiếu học tập số 1 theo nhóm, kết hợp khai thác nhẹ nhàng học liệu số (${tools.digitalTools[0]}) theo hướng dẫn của GV.`
          : isMath12Sample
          ? 'HS nghiên cứu SGK theo nhóm, hoàn thành Phiếu học tập số 1 về sơ đồ 4 bước khảo sát hàm số và trực tiếp thực hành xét $y = x^3 - 3x + 2$ trên bảng nhóm.'
          : `HS đọc SGK kết hợp làm việc nhóm hoàn thành Phiếu học tập số 1 trên giấy để rút ra kiến thức trọng tâm bài "${defaultTitle}".`,
        products: 'Nội dung hoàn chỉnh trên Phiếu học tập số 1 và phần ghi chép kiến thức trọng tâm trong vở.',
        organization: {
          transfer: useNls('hinh_thanh_kien_thuc')
            ? 'GV chia lớp theo nhóm, phát Phiếu học tập số 1 trên giấy và hướng dẫn mở ngắn học liệu số minh họa.'
            : 'GV chia lớp thành 4–6 nhóm, phát Phiếu học tập số 1 bằng giấy và hướng dẫn HS khai thác SGK.',
          execution: useNls('hinh_thanh_kien_thuc')
            ? 'HS thảo luận nhóm hoàn thành phiếu giấy, sử dụng công cụ số đối chiếu điểm nhấn trọng tâm trong 6–8 phút.'
            : 'Các nhóm đọc SGK, thảo luận sôi nổi và ghi kết quả vào phiếu học tập / bảng phụ.',
          reporting: 'Đại diện 1–2 nhóm lên bảng trình bày; các nhóm khác nhận xét, đặt câu hỏi phản biện.',
          conclusion: 'GV nhận xét, sửa sai sót (nếu có) và chốt kiến thức cốt lõi cho cả lớp ghi vở.',
        },
      },
      {
        id: 'act-3',
        orderNumber: 3,
        activityType: 'luyen_tap',
        title: 'Hoạt động 3: Luyện tập',
        durationMinutes: Math.round(periods * 14),
        hasDigitalIntegration: useNls('luyen_tap'),
        digitalCompetencyTag: useNls('luyen_tap') ? `5.2.${lvl}a` : '',
        objectives: useNls('luyen_tap')
          ? `Củng cố kiến thức qua bài tập trọng tâm trên lớp; rèn Năng lực số (5.2.${lvl}a): sử dụng công cụ số kiểm chứng nhanh kết quả hoặc làm bài trắc nghiệm củng cố ngắn.`
          : 'Củng cố kiến thức và rèn kĩ năng trình bày bài giải chuẩn xác thông qua hệ thống bài tập trên lớp.',
        content: useNls('luyen_tap')
          ? isMath12Sample
            ? 'HS giải tay vào vở bài tập khảo sát hàm số $y = \\frac{2x-1}{x+1}$, sau đó dùng GeoGebra/Desmos đối chiếu nhanh hình dáng đồ thị và kiểm tra kiến thức qua 3–4 câu hỏi nhanh.'
            : `HS hoàn thành các bài tập củng cố trên vở/phiếu, sau đó kiểm chứng nhanh hoặc phản hồi đáp án ngắn bằng công cụ số (${tools.digitalTools[0]}).`
          : isMath12Sample
          ? 'HS thực hành giải trực tiếp các bài tập phân mức Biết – Hiểu (tập xác định, tiệm cận, bảng biến thiên và đồ thị $y = \\frac{2x-1}{x+1}$) vào vở và trình bày trên bảng.'
          : 'HS giải các bài tập củng cố phân hóa từ cơ bản đến nâng cao trong vở bài tập và chữa bài trực tiếp trên bảng.',
        products: 'Lời giải chuẩn xác trong vở ghi, bài làm trên bảng của học sinh.',
        organization: {
          transfer: 'GV giao hệ thống bài tập trọng tâm và hướng dẫn học sinh làm việc cá nhân / theo cặp.',
          execution: useNls('luyen_tap')
            ? 'HS trình bày lời giải ra vở trước, rồi đối chiếu nhanh kết quả bằng công cụ số theo hướng dẫn của GV.'
            : 'HS làm việc cá nhân vào vở; GV mời 2 HS lên bảng trình bày lời giải chi tiết.',
          reporting: 'Cả lớp đối chiếu bài giải trên bảng, chỉ ra lỗi sai thường gặp để rút kinh nghiệm.',
          conclusion: 'GV chấm/nhận xét, tổng kết phương pháp giải chuẩn và lưu ý các lỗi dễ mắc.',
        },
      },
      {
        id: 'act-4',
        orderNumber: 4,
        activityType: 'van_dung',
        title: 'Hoạt động 4: Vận dụng',
        durationMinutes: Math.round(periods * 8),
        hasDigitalIntegration: useNls('van_dung'),
        digitalCompetencyTag: useNls('van_dung') ? `2.2.${lvl}b` : '',
        objectives: useNls('van_dung')
          ? `Vận dụng kiến thức giải quyết tình huống thực tế; lồng ghép Năng lực số (2.2.${lvl}b): tra cứu tư liệu thực tiễn có chọn lọc và chia sẻ kết quả ngắn gọn.`
          : 'Vận dụng kiến thức vừa học để giải quyết tình huống thực tế hoặc bài toán mở rộng liên hệ đời sống.',
        content: useNls('van_dung')
          ? `HS phân tích tình huống thực tiễn gắn với bài "${defaultTitle}", có thể tra cứu thêm 1–2 số liệu thực tế xác thực và chia sẻ ngắn gọn sản phẩm/kết luận nhóm.`
          : `HS vận dụng kiến thức đã học giải quyết bài tập tình huống thực tế ngắn về "${defaultTitle}" (trình bày miệng hoặc ghi nhanh vào phiếu).`,
        products: 'Phương án giải quyết tình huống thực tiễn của học sinh.',
        organization: {
          transfer: 'GV nêu tình huống thực tế ngắn gọn và giao yêu cầu thực hiện trong những phút cuối tiết (hoặc mở rộng về nhà).',
          execution: 'HS trao đổi nhanh theo cặp/nhóm để đề xuất hướng giải quyết.',
          reporting: 'GV gọi đại diện 1–2 HS trình bày hướng giải quyết ngắn gọn trên lớp.',
          conclusion: 'GV nhận xét, chốt ý nghĩa thực tiễn của bài học và dặn dò nhiệm vụ về nhà.',
        },
      },
    ],
    appendices: [
      {
        id: 'app-1',
        title: 'Phụ lục 1: Phiếu học tập số 1',
        purpose: 'Phục vụ học sinh thảo luận nhóm tìm hiểu kiến thức ở Hoạt động 2.',
        columns: ['STT', 'Nhiệm vụ học tập', 'Yêu cầu cần đạt', 'Kết quả thực hiện của HS/Nhóm'],
        rows: [
          ['1', 'Đọc SGK và tóm tắt nội dung/khái niệm trọng tâm.', 'Chính xác, đầy đủ ý chính.', ''],
          ['2', 'Thực hiện ví dụ minh họa và rút ra nhận xét.', 'Trình bày rõ từng bước.', ''],
        ],
        bodyText: '',
      },
      ...(digitalLevel === 'chuyen_sau' && selectedSet.size > 0
        ? [
            {
              id: 'app-2',
              title: 'Phụ lục 2: Bảng kiểm nhanh đánh giá sản phẩm tích hợp Năng lực số (TT 02/2025)',
              purpose: 'Đánh giá ngắn gọn hiệu quả ứng dụng công cụ số tại hoạt động đã chọn.',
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
    homework: `Ôn lại nội dung trọng tâm bài "${defaultTitle}", làm đầy đủ bài tập SGK/SBT và chuẩn bị bài học tiếp theo.`,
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
