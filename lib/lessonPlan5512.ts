import type { ExamSubject } from './subjects';

export type EducationLevel = 'THCS' | 'THPT';
export type DigitalIntegrationLevel = 'co_ban' | 'chuyen_sau';
export type LessonActivityType =
  | 'khoi_dong'
  | 'hinh_thanh_kien_thuc'
  | 'luyen_tap'
  | 'van_dung';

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
}

export function extractLessonPlanHintsFromPrompt(
  promptText: string,
  fallback?: {
    educationLevel?: EducationLevel;
    grade?: number;
    subject?: string;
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

  let periods = 2;
  const periodMatch = raw.match(/(\d)\s*ti[ếe]t/i);
  if (periodMatch) {
    const val = Number(periodMatch[1]);
    if (val >= 1 && val <= 6) periods = val;
  }

  let digitalLevel: DigitalIntegrationLevel = fallback?.digitalLevel || 'co_ban';
  if (/chuy[êe]n\s*s[âa]u|to[àa]n\s*di[ệe]n|rubric\s*s[ốo]|d[ựu]\s*[áa]n\s*s[ốo]/i.test(lower)) {
    digitalLevel = 'chuyen_sau';
  } else if (/c[ơo]\s*b[ảa]n/i.test(lower)) {
    digitalLevel = 'co_ban';
  }

  let lessonTitle = '';
  const titleMatch = raw.match(/(?:b[àa]i|ch[ủu]\s*đ[ềe])\s*:?\s*["“]?([^,\.\n”"]+?)["”]?(?=(?:,|\.|;|\s+\d\s*ti[ếe]t|\s+t[íi]ch\s*h[ợo]p|$))/i);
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
  const periods = Number.isFinite(rawPeriods) && rawPeriods >= 1 && rawPeriods <= 6 ? Math.round(rawPeriods) : 2;
  const digitalLevel: DigitalIntegrationLevel =
    raw.digitalLevel === 'chuyen_sau' ? 'chuyen_sau' : 'co_ban';
  const lvl = getDigitalLevelSuffixForGrade(grade);
  const toolProfile = getSubjectDigitalToolProfile(subject, grade);

  const rawIndicators = Array.isArray(raw.objectives?.digitalCompetencies)
    ? raw.objectives!.digitalCompetencies
    : [];
  const digitalCompetencies: DigitalCompetencyIndicator[] = rawIndicators
    .filter((d) => d && (d.code || d.manifestation))
    .map((d, idx) => ({
      code: (d.code || `1.1.${lvl}a`).trim(),
      domainName: (d.domainName || 'Khai thác dữ liệu và thông tin').trim(),
      manifestation: (d.manifestation || '').trim(),
      activityRef: (d.activityRef || `Hoạt động ${(idx % 4) + 1}`).trim(),
    }));

  if (digitalCompetencies.length === 0) {
    digitalCompetencies.push(
      {
        code: `1.1.${lvl}a`,
        domainName: 'Khai thác dữ liệu và thông tin',
        manifestation: `Tìm kiếm, quan sát và khai thác học liệu số (${toolProfile.digitalTools[0]}) phục vụ tìm hiểu nội dung bài học.`,
        activityRef: 'Hoạt động 2',
      },
      {
        code: `5.2.${lvl}a`,
        domainName: 'Giải quyết vấn đề trong môi trường số',
        manifestation: 'Sử dụng công cụ số phù hợp để kiểm chứng, thực hành và hoàn thành nhiệm vụ học tập.',
        activityRef: 'Hoạt động 3',
      }
    );
  }

  const rawActivities = Array.isArray(raw.activities) ? raw.activities : [];
  const perActMin = Math.max(5, Math.round((periods * 45) / 4));
  const activities: LessonActivity5512[] = ACTIVITY_ORDER_TYPES.map((type, idx) => {
    const matched =
      rawActivities.find((a) => a?.activityType === type) || rawActivities[idx];
    return {
      id: matched?.id || `act-${idx + 1}`,
      orderNumber: idx + 1,
      activityType: type,
      title: (matched?.title || DEFAULT_ACTIVITY_TITLES[type]).trim(),
      durationMinutes: Number(matched?.durationMinutes) > 0 ? Math.round(Number(matched!.durationMinutes)) : perActMin,
      hasDigitalIntegration:
        typeof matched?.hasDigitalIntegration === 'boolean'
          ? matched.hasDigitalIntegration
          : idx === 1 || idx === 3,
      digitalCompetencyTag: (matched?.digitalCompetencyTag || '').trim(),
      objectives: (matched?.objectives || 'Học sinh hoàn thành mục tiêu nhiệm vụ học tập trọng tâm của hoạt động.').trim(),
      content: (matched?.content || 'Thực hiện nhiệm vụ học tập cá nhân hoặc theo nhóm dưới sự hướng dẫn của giáo viên.').trim(),
      products: (matched?.products || 'Câu trả lời, phiếu học tập hoặc sản phẩm thực hành của học sinh.').trim(),
      organization: {
        transfer: (matched?.organization?.transfer || 'Giáo viên giao nhiệm vụ rõ ràng, nêu yêu cầu sản phẩm và thời gian thực hiện.').trim(),
        execution: (matched?.organization?.execution || 'Học sinh thực hiện nhiệm vụ cá nhân/nhóm; giáo viên theo dõi, hỗ trợ kịp thời.').trim(),
        reporting: (matched?.organization?.reporting || 'Đại diện nhóm báo cáo sản phẩm; các học sinh khác nhận xét, bổ sung.').trim(),
        conclusion: (matched?.organization?.conclusion || 'Giáo viên chuẩn hóa kiến thức, nhận xét quá trình làm việc và kết nối sang hoạt động tiếp theo.').trim(),
      },
    };
  });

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
    bookSeries: (raw.bookSeries || 'GDPT 2018 (SGK thống nhất từ năm 2026)').trim(),
    promptText: (raw.promptText || '').trim(),
    curriculumBranch: raw.curriculumBranch?.trim() || defaultBranch,
    objectives: {
      knowledge: cleanStrList(raw.objectives?.knowledge, [
        `Trình bày và vận dụng được các kiến thức trọng tâm của bài "${raw.title || subject}" theo Chương trình GDPT 2018.`,
      ]),
      generalCompetencies: cleanStrList(raw.objectives?.generalCompetencies, [
        'Tự chủ và tự học: chủ động tìm đọc tài liệu, hoàn thành nhiệm vụ cá nhân.',
        'Giao tiếp và hợp tác: tích cực thảo luận nhóm, trình bày rõ ràng kết quả thực hiện.',
        'Giải quyết vấn đề và sáng tạo: phân tích tình huống và đề xuất cách giải phù hợp.',
      ]),
      subjectCompetencies: cleanStrList(raw.objectives?.subjectCompetencies, [
        `Vận dụng năng lực đặc thù môn ${subject} để giải thích hiện tượng và giải quyết bài tập thực tiễn.`,
      ]),
      digitalCompetencies,
      qualities: cleanStrList(raw.objectives?.qualities, [
        'Chăm chỉ, trung thực trong học tập và thực hành thí nghiệm/số liệu.',
        'Trách nhiệm khi làm việc nhóm và tuân thủ quy tắc an toàn thông tin trên không gian số.',
      ]),
    },
    equipmentAndMaterials: {
      teacherTraditional: cleanStrList(raw.equipmentAndMaterials?.teacherTraditional, [
        'SGK, SGV Chương trình GDPT 2018; máy chiếu/tivi tương tác; bảng phụ, phiếu học tập.',
      ]),
      teacherDigital: cleanStrList(raw.equipmentAndMaterials?.teacherDigital, toolProfile.digitalTools),
      studentTraditional: cleanStrList(raw.equipmentAndMaterials?.studentTraditional, [
        'SGK, vở ghi, dụng cụ học tập cá nhân theo đặc thù môn học.',
      ]),
      studentDigital: cleanStrList(raw.equipmentAndMaterials?.studentDigital, [
        'Điện thoại thông minh/máy tính bảng hoặc máy tính thực hành theo nhóm để truy cập học liệu số.',
      ]),
    },
    activities,
    appendices,
    homework: (
      raw.homework ||
      'Ôn tập nội dung trọng tâm của bài, hoàn thiện bài tập vận dụng và chuẩn bị học liệu cho tiết học tiếp theo.'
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
  promptText?: string;
}): LessonPlan5512Document {
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const level = params.educationLevel || inferEducationLevelFromGrade(grade);
  const subject = normalizeLessonSubjectForLevel(params.subject, level, params.title || params.promptText || '');
  const periods = params.periods && params.periods >= 1 ? params.periods : 2;
  const digitalLevel = params.digitalLevel || 'co_ban';
  const lvl = getDigitalLevelSuffixForGrade(grade);
  const tools = getSubjectDigitalToolProfile(subject, grade);

  const defaultTitle =
    params.title?.trim() ||
    (subject === 'Toán học' && grade === 12
      ? 'Khảo sát sự biến thiên và vẽ đồ thị hàm số'
      : subject === 'Khoa học tự nhiên (KHTN)'
      ? 'Phản ứng hóa học và năng lượng của phản ứng'
      : subject === 'Lịch sử và Địa lí'
      ? 'Việt Nam từ năm 1945 đến năm 1954 và Khai thác bản đồ số lãnh thổ'
      : `Bài học minh họa môn ${subject} (Lớp ${grade})`);

  const isMath12Sample = subject === 'Toán học' && grade === 12;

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
            'Vận dụng được kiến thức để giải quyết các câu hỏi, bài tập gắn với bối cảnh thực tiễn.',
          ],
      generalCompetencies: [
        'Tự chủ và tự học: chủ động nghiên cứu SGK và học liệu số trước khi thảo luận.',
        'Giao tiếp và hợp tác: phân công nhiệm vụ nhóm hiệu quả, trình bày và phản biện lịch sự.',
        'Giải quyết vấn đề và sáng tạo: sử dụng linh hoạt công cụ truyền thống và công nghệ số.',
      ],
      subjectCompetencies: [
        isMath12Sample
          ? 'Tư duy và lập luận toán học; Mô hình hóa toán học; Sử dụng công cụ vẽ đồ thị GeoGebra.'
          : `Phát triển năng lực đặc thù môn ${subject} thông qua phân tích, thực hành và vận dụng.`,
      ],
      digitalCompetencies: [
        {
          code: `1.1.${lvl}a`,
          domainName: 'Khai thác dữ liệu và thông tin',
          manifestation: `Tìm kiếm, quan sát và đọc dữ liệu từ học liệu số (${tools.digitalTools[0]}).`,
          activityRef: 'Hoạt động 2',
        },
        {
          code: `2.2.${lvl}b`,
          domainName: 'Giao tiếp và hợp tác',
          manifestation: 'Nộp và chia sẻ sản phẩm thảo luận nhóm qua bảng tương tác Padlet/nền tảng lớp học.',
          activityRef: 'Hoạt động 3',
        },
        {
          code: `5.2.${lvl}a`,
          domainName: 'Giải quyết vấn đề',
          manifestation: isMath12Sample
            ? 'Sử dụng GeoGebra/Desmos để vẽ, kiểm chứng cực trị, tiệm cận và đồ thị hàm số $y = f(x)$.'
            : `Sử dụng công cụ số (${tools.digitalTools[0]}) để kiểm chứng, giải quyết nhiệm vụ thực tiễn.`,
          activityRef: 'Hoạt động 4',
        },
      ],
      qualities: [
        'Chăm chỉ, cẩn thận, trung thực trong tính toán và ghi chép kết quả.',
        'Có ý thức bảo vệ thông tin cá nhân và tuân thủ quy định an toàn khi khai thác tài nguyên số.',
      ],
    },
    equipmentAndMaterials: {
      teacherTraditional: ['SGK, SGV GDPT 2018; bảng nhóm, bút lông, phiếu học tập in sẵn.'],
      teacherDigital: tools.digitalTools,
      studentTraditional: ['SGK, vở ghi, dụng cụ học tập theo môn học.'],
      studentDigital: ['Máy tính bảng / điện thoại kết nối Internet theo nhóm (theo hướng dẫn của GV).'],
    },
    activities: [
      {
        id: 'act-1',
        orderNumber: 1,
        activityType: 'khoi_dong',
        title: 'Hoạt động 1: Xác định vấn đề / Mở đầu (Khởi động)',
        durationMinutes: Math.round(periods * 5),
        hasDigitalIntegration: false,
        digitalCompetencyTag: '',
        objectives: 'Tạo hứng thú học tập, huy động kiến thức nền và dẫn dắt vào vấn đề trọng tâm của bài dạy.',
        content: isMath12Sample
          ? 'Học sinh quan sát mô hình đường cong chuyển động thực tế và trả lời câu hỏi trắc nghiệm nhanh về dấu đạo hàm.'
          : `Học sinh quan sát tình huống mở đầu liên quan đến chủ đề "${defaultTitle}" và dự đoán câu trả lời.`,
        products: 'Câu trả lời nhanh của học sinh và định hướng câu hỏi trung tâm của tiết học.',
        organization: {
          transfer: 'GV trình chiếu tình huống mở đầu trên màn hình và nêu câu hỏi gợi mở trong 3 phút.',
          execution: 'HS suy nghĩ cá nhân, trao đổi nhanh với bạn cùng bàn.',
          reporting: 'GV gọi 2 HS phát biểu ý kiến; cả lớp lắng nghe.',
          conclusion: 'GV ghi nhận câu trả lời và dẫn vào bài mới.',
        },
      },
      {
        id: 'act-2',
        orderNumber: 2,
        activityType: 'hinh_thanh_kien_thuc',
        title: 'Hoạt động 2: Hình thành kiến thức mới',
        durationMinutes: Math.round(periods * 18),
        hasDigitalIntegration: true,
        digitalCompetencyTag: `1.1.${lvl}a, 5.2.${lvl}a`,
        objectives: `Chiếm lĩnh kiến thức cốt lõi của bài; rèn Năng lực số (1.1.${lvl}a): khai thác học liệu số trực quan.`,
        content: isMath12Sample
          ? 'Nhóm HS thao tác trên GeoGebra khảo sát hàm số $y = x^3 - 3x + 2$ và đối chiếu các bước lập bảng biến thiên, tìm tiệm cận hàm phân thức $y = \\frac{ax+b}{cx+d}$.'
          : `Học sinh làm việc nhóm theo Phiếu học tập số 1 kết hợp khai thác học liệu số (${tools.digitalTools[0]}).`,
        products: 'Nội dung hoàn thành trên Phiếu học tập số 1 và kết luận kiến thức chuẩn trong vở.',
        organization: {
          transfer: 'GV chia lớp thành 4–6 nhóm, phát Phiếu học tập số 1 và cung cấp mã QR/link mở công cụ số.',
          execution: 'Các nhóm thao tác mô phỏng/tài liệu số, ghi chép kết quả vào phiếu học tập.',
          reporting: 'Đại diện 2 nhóm trình bày kết quả; nhóm khác nhận xét, chất vấn.',
          conclusion: 'GV nhận xét quá trình khai thác dữ liệu số và chốt quy trình kiến thức chuẩn.',
        },
      },
      {
        id: 'act-3',
        orderNumber: 3,
        activityType: 'luyen_tap',
        title: 'Hoạt động 3: Luyện tập',
        durationMinutes: Math.round(periods * 14),
        hasDigitalIntegration: true,
        digitalCompetencyTag: `2.2.${lvl}b`,
        objectives: `Củng cố kiến thức vừa học qua hệ thống bài tập phân hóa; rèn Năng lực số (2.2.${lvl}b): chia sẻ kết quả qua nền tảng số.`,
        content: isMath12Sample
          ? 'HS thực hành giải bài tập khảo sát hàm số $y = \\frac{2x-1}{x+1}$ và hoàn thành 5 câu Quizizz củng cố.'
          : 'HS giải các câu hỏi luyện tập theo mức độ Biết – Hiểu – Vận dụng và tải ảnh bài làm/phiếu lên Padlet.',
        products: 'Lời giải chuẩn xác của học sinh và kết quả chấm tự động trên Quizizz/Padlet.',
        organization: {
          transfer: 'GV giao bộ bài tập luyện tập trên màn hình/phiếu học tập kèm đường dẫn Quizizz hoặc Padlet.',
          execution: 'HS làm việc cá nhân trước, sau đó kiểm tra chéo theo cặp và phản hồi trên nền tảng.',
          reporting: 'GV chiếu một số bài làm tiêu biểu trên Padlet để cả lớp nhận xét lỗi sai thường gặp.',
          conclusion: 'GV tổng kết phương pháp giải nhanh, lưu ý kỹ thuật trình bày.',
        },
      },
      {
        id: 'act-4',
        orderNumber: 4,
        activityType: 'van_dung',
        title: 'Hoạt động 4: Vận dụng',
        durationMinutes: Math.round(periods * 8),
        hasDigitalIntegration: true,
        digitalCompetencyTag: `3.1.${lvl}a, 5.2.${lvl}a`,
        objectives: `Vận dụng kiến thức giải quyết tình huống thực tế; rèn Năng lực số (3.1.${lvl}a): tạo sản phẩm học tập số.`,
        content: 'Nhóm học sinh xây dựng sản phẩm số ngắn (infographic Canva hoặc mô hình trình chiếu kết quả thực tế) và đánh giá theo Rubric.',
        products: 'Sản phẩm số của nhóm nộp trực tuyến kèm phần tự đánh giá theo bảng kiểm.',
        organization: {
          transfer: 'GV giao nhiệm vụ vận dụng gắn với thực tiễn địa phương và phổ biến Rubric đánh giá.',
          execution: 'HS lập kế hoạch nhóm, bắt đầu phác thảo trên lớp và hoàn thiện tại nhà (nếu cần).',
          reporting: 'Nhóm nộp link sản phẩm lên Padlet/LMS và thuyết trình tóm tắt.',
          conclusion: 'GV đánh giá theo Rubric, khen thưởng nhóm làm việc sáng tạo và dặn dò bài mới.',
        },
      },
    ],
    appendices: [
      {
        id: 'app-1',
        title: 'Phụ lục 1: Phiếu học tập số 1',
        purpose: 'Hỗ trợ học sinh thực hành khám phá kiến thức ở Hoạt động 2.',
        columns: ['STT', 'Nhiệm vụ học tập', 'Gợi ý sử dụng công cụ số', 'Kết quả nhóm'],
        rows: [
          ['1', 'Quan sát dữ liệu và mô tả hiện tượng/đặc điểm chính của bài học.', tools.digitalTools[0], ''],
          ['2', 'Rút ra kết luận tổng quát và đối chiếu với kiến thức SGK.', 'Ghi chú nhóm / Padlet', ''],
        ],
        bodyText: '',
      },
      {
        id: 'app-2',
        title: 'Phụ lục 2: Rubric đánh giá sản phẩm số của học sinh (Thông tư 02/2025/TT-BGDĐT)',
        purpose: 'Đánh giá sản phẩm số của học sinh ở Hoạt động 4.',
        columns: ['Tiêu chí đánh giá', 'Mức Tốt (8–10đ)', 'Mức Đạt (5–7đ)', 'Cần cố gắng (<5đ)'],
        rows: [
          ['1. Tính chính xác kiến thức', 'Đúng hoàn toàn, lập luận khoa học.', 'Đúng phần lớn, còn vài thiếu sót nhỏ.', 'Còn sai kiến thức cơ bản.'],
          [`2. Kĩ năng số (${lvl})`, 'Khai thác công cụ số thành thạo, trình bày đẹp, ghi rõ nguồn.', 'Sử dụng được công cụ ở mức cơ bản.', 'Thao tác rời rạc, chưa đảm bảo bản quyền nguồn.'],
          ['3. Hợp tác & Thuyết trình', 'Phân công hợp lí, trình bày tự tin.', 'Có hợp tác nhóm, trình bày đủ ý.', 'Thiếu gắn kết khi báo cáo.'],
        ],
        bodyText: '',
      },
    ],
    homework: `Hoàn thiện sản phẩm số nộp lên nền tảng lớp học và ôn tập kiến thức bài "${defaultTitle}".`,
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
