import { getKnttCurriculumChapters } from './knttCurriculum';
import type { ExamSubject } from './subjects';
import { getSubjectMetadata, normalizeExamSubject } from './subjects';
import type { CognitiveLevel, QuestionPart } from './types';

export type MatrixExamPeriodType =
  | 'Giữa HK1'
  | 'Cuối HK1'
  | 'Giữa HK2'
  | 'Cuối HK2'
  | 'Kiểm tra định kì'
  | 'Ôn tập / Thi thử';

export const MATRIX_EXAM_PERIOD_TYPES: readonly MatrixExamPeriodType[] = [
  'Giữa HK1',
  'Cuối HK1',
  'Giữa HK2',
  'Cuối HK2',
  'Kiểm tra định kì',
  'Ôn tập / Thi thử',
] as const;

export const MATRIX_GRADES_LIST = [6, 7, 8, 9, 10, 11, 12] as const;
export type MatrixGradeLevel = (typeof MATRIX_GRADES_LIST)[number];

export type MatrixCognitiveLevelKey = 'biet' | 'hieu' | 'vandung' | 'vandungCao';

export interface MatrixCognitiveCounts {
  biet: number;
  hieu: number;
  vandung: number;
  vandungCao: number;
}

export interface MatrixRatioTarget {
  biet: number;
  hieu: number;
  vandung: number;
  vandungCao: number;
}

export interface Matrix7991EnabledFormats {
  mc: boolean; // TNKQ Nhiều lựa chọn
  tf: boolean; // TNKQ Đúng - Sai
  sa: boolean; // TNKQ Trả lời ngắn
  es: boolean; // Tự luận
}

export interface Matrix7991PointsConfig {
  mcPerItem: number;
  tfPerCommand: number; // 1 câu Đúng-Sai gồm 4 lệnh hỏi = 1.0đ -> 0.25đ/lệnh quy đổi trên ma trận
  saPerItem: number;
  esTotalTarget: number;
}

export interface Matrix7991UnitSpec {
  bietYccd: string;
  hieuYccd: string;
  vandungYccd: string;
  vandungCaoYccd: string;
  bietQuestionCodes: string;
  hieuQuestionCodes: string;
  vandungQuestionCodes: string;
  vandungCaoQuestionCodes: string;
  competencyCodes: string;
}

export interface Matrix7991UnitRow {
  id: string;
  unitName: string;
  mc: MatrixCognitiveCounts;
  tf: MatrixCognitiveCounts;
  sa: MatrixCognitiveCounts;
  es: MatrixCognitiveCounts;
  /** Cho phép tinh chỉnh trực tiếp điểm Tự luận theo từng mức của đơn vị kiến thức (đặc biệt hữu ích cho Ngữ văn / định kỳ). */
  esPoints?: {
    biet: number;
    hieu: number;
    vandung: number;
    vandungCao?: number;
  };
  spec: Matrix7991UnitSpec;
}

export interface Matrix7991Chapter {
  id: string;
  orderNumber: number;
  chapterName: string;
  units: Matrix7991UnitRow[];
}

export interface Matrix7991Document {
  id?: string;
  title: string;
  subject: ExamSubject;
  grade: number;
  examType: MatrixExamPeriodType;
  durationMinutes: number;
  bookSeries: string;
  promptText: string;
  targetRatios: MatrixRatioTarget;
  enabledFormats: Matrix7991EnabledFormats;
  pointsConfig: Matrix7991PointsConfig;
  chapters: Matrix7991Chapter[];
  notes?: string;
  modelUsed?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function isMatrixVandungCaoActive(doc: Pick<Matrix7991Document, 'targetRatios'>): boolean {
  return Number(doc.targetRatios?.vandungCao) > 0;
}

export interface SubjectCompetencyCodeInfo {
  code: string;
  name: string;
}

export const SUBJECT_COMPETENCY_CODES: Record<ExamSubject, SubjectCompetencyCodeInfo[]> = {
  'Toán học': [
    { code: 'TD', name: 'Tư duy và lập luận toán học' },
    { code: 'GQ', name: 'Giải quyết vấn đề toán học' },
    { code: 'MH', name: 'Mô hình hóa toán học' },
    { code: 'GT', name: 'Giao tiếp toán học' },
    { code: 'CC', name: 'Sử dụng công cụ, phương tiện học toán' },
  ],
  'Vật lý': [
    { code: 'NT', name: 'Nhận thức vật lý' },
    { code: 'TH', name: 'Tìm hiểu thế giới tự nhiên dưới góc độ vật lý' },
    { code: 'VD', name: 'Vận dụng kiến thức, kĩ năng đã học' },
  ],
  'Hóa học': [
    { code: 'NT', name: 'Nhận thức hóa học' },
    { code: 'TH', name: 'Tìm hiểu thế giới tự nhiên dưới góc độ hóa học' },
    { code: 'VD', name: 'Vận dụng kiến thức, kĩ năng đã học' },
  ],
  'Sinh học': [
    { code: 'NT', name: 'Nhận thức sinh học' },
    { code: 'TH', name: 'Tìm hiểu thế giới sống' },
    { code: 'VD', name: 'Vận dụng kiến thức, kĩ năng đã học' },
  ],
  'Tin học': [
    { code: 'NLa', name: 'Sử dụng và quản lí phương tiện CNTT&TT' },
    { code: 'NLb', name: 'Ứng xử phù hợp trong môi trường số' },
    { code: 'NLc', name: 'Giải quyết vấn đề với sự hỗ trợ của CNTT&TT' },
    { code: 'NLd', name: 'Ứng dụng CNTT&TT trong học và tự học' },
    { code: 'NLe', name: 'Hợp tác trong môi trường số' },
  ],
  'Ngữ văn': [
    { code: 'ĐH', name: 'Năng lực Đọc hiểu văn bản' },
    { code: 'VT', name: 'Năng lực Viết (tạo lập văn bản)' },
    { code: 'NN', name: 'Năng lực ngôn ngữ' },
    { code: 'VH', name: 'Năng lực văn học' },
  ],
  'Tiếng Anh': [
    { code: 'NN', name: 'Kiến thức ngôn ngữ (Ngữ âm - Từ vựng - Ngữ pháp)' },
    { code: 'Đ', name: 'Kĩ năng Đọc hiểu (Reading)' },
    { code: 'V', name: 'Kĩ năng Viết (Writing)' },
    { code: 'GT', name: 'Giao tiếp ngôn ngữ' },
  ],
  'Lịch sử': [
    { code: 'TH', name: 'Tìm hiểu lịch sử' },
    { code: 'NT', name: 'Nhận thức và tư duy lịch sử' },
    { code: 'VD', name: 'Vận dụng kiến thức, kĩ năng đã học' },
  ],
  'Địa lý': [
    { code: 'NT', name: 'Nhận thức khoa học địa lý' },
    { code: 'TH', name: 'Tìm hiểu địa lý (Atlat, số liệu, biểu đồ)' },
    { code: 'VD', name: 'Vận dụng kiến thức, kĩ năng đã học' },
  ],
  'GDKT & PL': [
    { code: 'ĐC', name: 'Điều chỉnh hành vi' },
    { code: 'PT', name: 'Tìm hiểu và tham gia hoạt động kinh tế - xã hội' },
    { code: 'VD', name: 'Phát triển bản thân & vận dụng pháp luật - kinh tế' },
  ],
  'Công nghệ': [
    { code: 'NT', name: 'Nhận thức công nghệ' },
    { code: 'GT', name: 'Giao tiếp công nghệ' },
    { code: 'SD', name: 'Sử dụng công nghệ' },
    { code: 'TK', name: 'Thiết kế kĩ thuật' },
    { code: 'ĐG', name: 'Đánh giá công nghệ' },
  ],
};

export interface SubjectMatrix7991Profile {
  enabledFormats: Matrix7991EnabledFormats;
  pointsConfig: Matrix7991PointsConfig;
  defaultDurationMinutes: number;
  structureLabel: string;
}

export function getDefaultMatrix7991Profile(
  subject: ExamSubject,
  examType: MatrixExamPeriodType
): SubjectMatrix7991Profile {
  const isMockThpt = examType === 'Ôn tập / Thi thử';

  if (subject === 'Ngữ văn') {
    return {
      enabledFormats: { mc: false, tf: false, sa: false, es: true },
      pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 10 },
      defaultDurationMinutes: isMockThpt ? 120 : 90,
      structureLabel: '100% Tự luận (Phần I. Đọc hiểu 4,0đ + Phần II. Viết 6,0đ · Biết 40% - Hiểu 30% - Vận dụng 30%)',
    };
  }

  if (subject === 'Tiếng Anh') {
    if (isMockThpt) {
      return {
        enabledFormats: { mc: true, tf: false, sa: false, es: false },
        pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 0 },
        defaultDurationMinutes: 50,
        structureLabel: '100% TNKQ Nhiều lựa chọn (40 câu = 10,0đ, không dùng Đúng-Sai 4 ý hay Trả lời ngắn)',
      };
    }
    return {
      enabledFormats: { mc: true, tf: false, sa: false, es: true },
      pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 3.0 },
      defaultDurationMinutes: 60,
      structureLabel: '28 TNKQ Nhiều lựa chọn (7,0đ) + Tự luận Viết (3,0đ), không dùng Đúng-Sai 4 ý hay Trả lời ngắn',
    };
  }

  if (subject === 'Lịch sử' || subject === 'GDKT & PL' || subject === 'Công nghệ') {
    if (isMockThpt) {
      return {
        enabledFormats: { mc: true, tf: true, sa: false, es: false },
        pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 0 },
        defaultDurationMinutes: 50,
        structureLabel: '100% Trắc nghiệm THPT: 24 Nhiều lựa chọn (6,0đ) + 4 Đúng-Sai (4,0đ), không có Trả lời ngắn',
      };
    }
    return {
      enabledFormats: { mc: true, tf: true, sa: false, es: true },
      pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 3.0 },
      defaultDurationMinutes: 45,
      structureLabel: '16 Nhiều lựa chọn (4,0đ) + 3 Đúng-Sai gắn tư liệu/tình huống (3,0đ) + Tự luận (3,0đ)',
    };
  }

  if (subject === 'Tin học') {
    if (isMockThpt) {
      return {
        enabledFormats: { mc: true, tf: true, sa: false, es: false },
        pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 0 },
        defaultDurationMinutes: 50,
        structureLabel: '100% Trắc nghiệm THPT: 24 Nhiều lựa chọn (6,0đ) + 4 Đúng-Sai (4,0đ)',
      };
    }
    return {
      enabledFormats: { mc: true, tf: true, sa: true, es: true },
      pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 3.0 },
      defaultDurationMinutes: 45,
      structureLabel: '12 Nhiều lựa chọn (3,0đ) + 2 Đúng-Sai (2,0đ) + 4 Trả lời ngắn (2,0đ) + Tự luận (3,0đ)',
    };
  }

  // Toán, Vật lý, Hóa học, Sinh học, Địa lý
  if (isMockThpt) {
    if (subject === 'Toán học') {
      return {
        enabledFormats: { mc: true, tf: true, sa: true, es: false },
        pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 0 },
        defaultDurationMinutes: 90,
        structureLabel: '100% Trắc nghiệm THPT: 12 Nhiều lựa chọn (3,0đ) + 4 Đúng-Sai (4,0đ) + 6 Trả lời ngắn (3,0đ)',
      };
    }
    return {
      enabledFormats: { mc: true, tf: true, sa: true, es: false },
      pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.25, esTotalTarget: 0 },
      defaultDurationMinutes: 50,
      structureLabel: '100% Trắc nghiệm THPT: 18 Nhiều lựa chọn (4,5đ) + 4 Đúng-Sai (4,0đ) + 6 Trả lời ngắn (1,5đ)',
    };
  }

  return {
    enabledFormats: { mc: true, tf: true, sa: true, es: true },
    pointsConfig: { mcPerItem: 0.25, tfPerCommand: 0.25, saPerItem: 0.5, esTotalTarget: 3.0 },
    defaultDurationMinutes: subject === 'Toán học' ? 90 : 45,
    structureLabel: 'Mẫu tham khảo 4 phần: 12 Nhiều lựa chọn (3,0đ) + 2 Đúng-Sai (2,0đ) + 4 Trả lời ngắn (2,0đ) + 3 Tự luận (3,0đ) — mức độ theo ma trận/mô tả',
  };
}

export interface ExtractedMatrixPromptCounts {
  mc?: number;
  tf?: number;
  sa?: number;
  es?: number;
}

export interface ExtractedMatrixPromptHints {
  subject: ExamSubject;
  grade: number;
  examType: MatrixExamPeriodType;
  durationMinutes: number;
  targetRatios: MatrixRatioTarget;
  hasExplicitRatiosInPrompt?: boolean;
  requestedCounts: ExtractedMatrixPromptCounts;
  enabledFormats?: Matrix7991EnabledFormats;
  pointsConfig?: Matrix7991PointsConfig;
}

export function inferPointsConfigForRequestedCounts(
  counts: ExtractedMatrixPromptCounts,
  fallbackConfig: Matrix7991PointsConfig
): Matrix7991PointsConfig {
  const mc = Math.max(0, Math.round(counts.mc ?? 0));
  const tf = Math.max(0, Math.round(counts.tf ?? 0));
  const sa = Math.max(0, Math.round(counts.sa ?? 0));
  const es = Math.max(0, Math.round(counts.es ?? 0));

  let mcPer = fallbackConfig.mcPerItem > 0 ? fallbackConfig.mcPerItem : 0.25;
  const tfCmdPer = fallbackConfig.tfPerCommand > 0 ? fallbackConfig.tfPerCommand : 0.25;
  const tfTotalPts = round2(tf * tfCmdPer * 4);
  if (sa === 0 && es === 0 && mc > 0 && round2(mc * mcPer + tfTotalPts) !== 10 && 10 - tfTotalPts > 0) {
    const idealMc = (10 - tfTotalPts) / mc;
    const snappedMc = Math.round(idealMc * 4) / 4;
    if (snappedMc >= 0.25 && Math.abs(idealMc - snappedMc) < 1e-6) {
      mcPer = snappedMc;
    }
  }
  const objBasePts = round2(mc * mcPer + tfTotalPts);
  const remaining = Math.max(0, round2(10 - objBasePts));

  if (sa > 0 && es === 0) {
    const idealSa = remaining / sa;
    const snappedSa = Math.max(0.25, Math.round(idealSa * 4) / 4);
    return {
      mcPerItem: mcPer,
      tfPerCommand: tfCmdPer,
      saPerItem: snappedSa,
      esTotalTarget: 0,
    };
  }

  if (sa > 0 && es > 0) {
    let saPer = fallbackConfig.saPerItem > 0 ? fallbackConfig.saPerItem : 0.5;
    if (remaining - sa * saPer < 0.5 && remaining >= sa * 0.25 + 0.5) {
      saPer = 0.25;
    }
    const esTarget = Math.max(0.5, round2(remaining - sa * saPer));
    return {
      mcPerItem: mcPer,
      tfPerCommand: tfCmdPer,
      saPerItem: saPer,
      esTotalTarget: esTarget,
    };
  }

  return {
    mcPerItem: mcPer,
    tfPerCommand: tfCmdPer,
    saPerItem: fallbackConfig.saPerItem > 0 ? fallbackConfig.saPerItem : 0.5,
    esTotalTarget: es > 0 ? remaining : 0,
  };
}

export function extractMatrix7991HintsFromPrompt(
  promptText: string,
  fallbackSubject?: ExamSubject,
  fallbackRatios?: MatrixRatioTarget
): ExtractedMatrixPromptHints {
  const raw = (promptText || '').trim();
  const lower = raw.toLowerCase();

  const inferredSubject = raw
    ? normalizeExamSubject(undefined, raw)
    : fallbackSubject || 'Toán học';
  const subject =
    fallbackSubject &&
    !/(?:toán|vật\s*l[ýí]|h[óo]a|sinh|tin|văn|tiếng\s*anh|lịch\s*sử|địa\s*l[ýí]|gdkt|công\s*nghệ)/i.test(
      raw
    )
      ? fallbackSubject
      : inferredSubject;

  let grade = 12;
  const explicitGradeMatch = raw.match(
    /(?:lớp|khối|toán|vật\s*l[ýí]|h[óo]a(?:\s*học)?|sinh(?:\s*học)?|tin(?:\s*học)?|ngữ\s*văn|văn|tiếng\s*anh|anh|lịch\s*sử|sử|địa(?:\s*l[ýí])?|gdkt\s*&?\s*pl|công\s*nghệ)\s*(6|7|8|9|10|11|12)\b/i
  );
  if (explicitGradeMatch) {
    grade = Number(explicitGradeMatch[1]);
  } else {
    const standaloneGrade = raw.match(
      /\b(6|7|8|9|10|11|12)\b(?!\s*(?:câu|phút|điểm|đ\b|ý|lệnh|%|bài|chương|lần|p\b))/i
    );
    if (standaloneGrade) {
      grade = Number(standaloneGrade[1]);
    }
  }

  let examType: MatrixExamPeriodType = 'Cuối HK1';
  if (/(?:thi\s*thử|tốt\s*nghiệp|ôn\s*tập|100%\s*trắc\s*nghiệm)/i.test(lower)) {
    examType = 'Ôn tập / Thi thử';
  } else if (/(?:giữa\s*(?:học\s*)?(?:kỳ|kì|hk)\s*(?:1|i)\b|gk1)/i.test(lower)) {
    examType = 'Giữa HK1';
  } else if (/(?:cuối\s*(?:học\s*)?(?:kỳ|kì|hk)\s*(?:1|i)\b|hk1\b|ck1\b|học\s*(?:kỳ|kì)\s*1)/i.test(lower)) {
    examType = 'Cuối HK1';
  } else if (/(?:giữa\s*(?:học\s*)?(?:kỳ|kì|hk)\s*(?:2|ii)\b|gk2)/i.test(lower)) {
    examType = 'Giữa HK2';
  } else if (/(?:cuối\s*(?:học\s*)?(?:kỳ|kì|hk)\s*(?:2|ii)\b|hk2\b|ck2\b|học\s*(?:kỳ|kì)\s*2)/i.test(lower)) {
    examType = 'Cuối HK2';
  } else if (/(?:định\s*k[ìỳ]|kiểm\s*tra\s*1\s*tiết)/i.test(lower)) {
    examType = 'Kiểm tra định kì';
  }

  const profile = getDefaultMatrix7991Profile(subject, examType);
  let durationMinutes = profile.defaultDurationMinutes;
  const durMatch = raw.match(/(\d{2,3})\s*(?:phút|p\b)/i);
  if (durMatch) {
    const val = Number(durMatch[1]);
    if (val >= 15 && val <= 180) durationMinutes = val;
  }

  let targetRatios: MatrixRatioTarget = fallbackRatios || {
    biet: 40,
    hieu: 30,
    vandung: 20,
    vandungCao: 10,
  };
  let hasExplicitRatiosInPrompt = false;

  const fourLabeledMatch = raw.match(
    /(?:nb|nhận\s*biết|biết)\s*[:=]?\s*(\d{1,2})\s*%?\s*[-/:,;\s]+(?:th|thông\s*hiểu|hiểu)\s*[:=]?\s*(\d{1,2})\s*%?\s*[-/:,;\s]+(?:vd|vận\s*dụng)\s*[:=]?\s*(\d{1,2})\s*%?\s*[-/:,;\s]+(?:vdc|vận\s*dụng\s*cao|vd\s*cao)\s*[:=]?\s*(\d{1,2})\s*%?/i
  );
  const fourRatioMatch = raw.match(
    /(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?/
  );
  if (fourLabeledMatch || fourRatioMatch) {
    const m = fourLabeledMatch || fourRatioMatch!;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    const d = Number(m[4]);
    if (a + b + c + d === 100 && a > 0) {
      targetRatios = { biet: a, hieu: b, vandung: c, vandungCao: d };
      hasExplicitRatiosInPrompt = true;
    }
  } else {
    const threeRatioMatch = raw.match(/(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?/);
    if (threeRatioMatch) {
      const a = Number(threeRatioMatch[1]);
      const b = Number(threeRatioMatch[2]);
      const c = Number(threeRatioMatch[3]);
      if (a + b + c === 100 && a > 0) {
        targetRatios = { biet: a, hieu: b, vandung: c, vandungCao: 0 };
        hasExplicitRatiosInPrompt = true;
      }
    } else if (/3\s*m[ứu]c|chu[ẩa]n\s*(?:cv\s*)?7991\s*3/i.test(lower)) {
      targetRatios = { biet: 40, hieu: 30, vandung: 30, vandungCao: 0 };
      hasExplicitRatiosInPrompt = true;
    } else if (/v[ậa]n\s*d[ụu]ng\s*cao|4\s*m[ứu]c/i.test(lower)) {
      targetRatios = { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };
      hasExplicitRatiosInPrompt = true;
    }
  }

  // Nhận diện chính xác số lượng từng dạng thức câu hỏi GV mô tả: TN, ĐS, TLN, TL
  const requestedCounts: ExtractedMatrixPromptCounts = {};
  const mcNumMatch = raw.match(
    /(\d{1,2})\s*(?:câu\s*(?:hỏi\s*)?)?(?:trắc\s*nghiệm\s*nhiều\s*lựa\s*chọn|trắc\s*nghiệm\s*nhiều\s*phương\s*án|nhiều\s*lựa\s*chọn|nhiều\s*phương\s*án|tnkq\b|tn\b(?!\s*đúng))/i
  );
  if (mcNumMatch) {
    requestedCounts.mc = Math.min(50, Math.max(0, Number(mcNumMatch[1])));
  } else if (/không\s*(?:có|dùng)?\s*(?:trắc\s*nghiệm\s*nhiều\s*lựa\s*chọn|tnkq)/i.test(lower)) {
    requestedCounts.mc = 0;
  }

  const tfNumMatch = raw.match(
    /(\d{1,2})\s*(?:câu\s*(?:hỏi\s*)?)?(?:trắc\s*nghiệm\s*)?(?:đúng\s*[-–/&,]*\s*sai|đs\b|đ\/s\b|tf\b)/i
  );
  if (tfNumMatch) {
    requestedCounts.tf = Math.min(12, Math.max(0, Number(tfNumMatch[1])));
  } else if (/không\s*(?:có|dùng)?\s*(?:đúng\s*[-–/]?\s*sai|đs\b)/i.test(lower)) {
    requestedCounts.tf = 0;
  }

  const saNumMatch = raw.match(
    /(\d{1,2})\s*(?:câu\s*(?:hỏi\s*)?)?(?:trắc\s*nghiệm\s*)?(?:trả\s*lời\s*ngắn|tln\b|tl\s*ngắn|sa\b)/i
  );
  if (saNumMatch) {
    requestedCounts.sa = Math.min(20, Math.max(0, Number(saNumMatch[1])));
  } else if (/không\s*(?:có|dùng)?\s*(?:trả\s*lời\s*ngắn|tln\b)/i.test(lower)) {
    requestedCounts.sa = 0;
  }

  const esNumMatch = raw.match(
    /(\d{1,2})\s*(?:câu\s*(?:hỏi\s*)?|bài\s*)?(?:tự\s*luận|tl\b(?!\s*ngắn|n\b))/i
  );
  if (esNumMatch) {
    requestedCounts.es = Math.min(15, Math.max(0, Number(esNumMatch[1])));
  } else if (/không\s*(?:có|dùng)?\s*tự\s*luận|100%\s*trắc\s*nghiệm/i.test(lower)) {
    requestedCounts.es = 0;
  }

  const explicitlyNamedCount = Object.values(requestedCounts).filter(
    (v) => typeof v === 'number' && v > 0
  ).length;
  let enabledFormats: Matrix7991EnabledFormats | undefined;
  let pointsConfig: Matrix7991PointsConfig | undefined;

  if (Object.keys(requestedCounts).length > 0) {
    const hasCustomMix = explicitlyNamedCount >= 2;
    enabledFormats = {
      mc:
        requestedCounts.mc !== undefined
          ? requestedCounts.mc > 0
          : hasCustomMix
          ? false
          : profile.enabledFormats.mc,
      tf:
        requestedCounts.tf !== undefined
          ? requestedCounts.tf > 0
          : hasCustomMix
          ? false
          : profile.enabledFormats.tf,
      sa:
        requestedCounts.sa !== undefined
          ? requestedCounts.sa > 0
          : hasCustomMix
          ? false
          : profile.enabledFormats.sa,
      es:
        requestedCounts.es !== undefined
          ? requestedCounts.es > 0
          : hasCustomMix
          ? false
          : profile.enabledFormats.es,
    };
    if (explicitlyNamedCount >= 1) {
      pointsConfig = inferPointsConfigForRequestedCounts(
        {
          mc: enabledFormats.mc ? requestedCounts.mc ?? 0 : 0,
          tf: enabledFormats.tf ? requestedCounts.tf ?? 0 : 0,
          sa: enabledFormats.sa ? requestedCounts.sa ?? 0 : 0,
          es: enabledFormats.es ? requestedCounts.es ?? 0 : 0,
        },
        profile.pointsConfig
      );
    }
  }

  return {
    subject,
    grade,
    examType,
    durationMinutes,
    targetRatios,
    hasExplicitRatiosInPrompt,
    requestedCounts,
    ...(enabledFormats ? { enabledFormats } : {}),
    ...(pointsConfig ? { pointsConfig } : {}),
  };
}

export interface ComputedUnitRowStats {
  mcCount: number;
  tfCommands: number;
  saCount: number;
  esCount: number;
  totalCommands: number;
  byLevelCommands: MatrixCognitiveCounts;
  mcPointsByLevel: MatrixCognitiveCounts;
  tfPointsByLevel: MatrixCognitiveCounts;
  saPointsByLevel: MatrixCognitiveCounts;
  esPointsByLevel: MatrixCognitiveCounts;
  unitTotalPoints: number;
  unitPointsByLevel: MatrixCognitiveCounts;
}

export interface ComputedChapterStats {
  chapterTotalPoints: number;
  chapterPercent: number;
  chapterTotalCommands: number;
}

export interface Matrix7991ComputedTotals {
  unitStatsById: Record<string, ComputedUnitRowStats>;
  chapterStatsById: Record<string, ComputedChapterStats>;
  commandsByFormatAndLevel: {
    mc: MatrixCognitiveCounts;
    tf: MatrixCognitiveCounts;
    sa: MatrixCognitiveCounts;
    es: MatrixCognitiveCounts;
  };
  commandsByLevel: MatrixCognitiveCounts;
  grandTotalCommands: number;
  questionsByFormat: {
    mc: number;
    tfQuestions: number;
    tfCommands: number;
    sa: number;
    es: number;
    grandTotalQuestions: number;
  };
  pointsByFormat: {
    mc: number;
    tf: number;
    sa: number;
    es: number;
  };
  pointsByLevel: MatrixCognitiveCounts;
  grandTotalPoints: number;
  percentByFormat: {
    mc: number;
    tf: number;
    sa: number;
    es: number;
  };
  percentByLevel: MatrixCognitiveCounts;
  grandTotalPercent: number;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function nonNegInt(val: unknown): number {
  const n = Math.round(Number(val) || 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function nonNegNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? round2(n) : 0;
}

export function computeMatrix7991Totals(doc: Matrix7991Document): Matrix7991ComputedTotals {
  const { enabledFormats, pointsConfig } = doc;
  const includeVdc = isMatrixVandungCaoActive(doc);
  const mcPer = nonNegNum(pointsConfig?.mcPerItem) || 0.25;
  const tfPer = nonNegNum(pointsConfig?.tfPerCommand) || 0.25;
  const saPer = nonNegNum(pointsConfig?.saPerItem) || 0.5;
  const esTarget = nonNegNum(pointsConfig?.esTotalTarget);

  const unitStatsById: Record<string, ComputedUnitRowStats> = {};
  const chapterStatsById: Record<string, ComputedChapterStats> = {};

  let totalExplicitEsPoints = 0;
  let totalEsCommands = 0;

  for (const ch of doc.chapters) {
    for (const u of ch.units) {
      if (enabledFormats.es) {
        const esCmd =
          nonNegInt(u.es?.biet) +
          nonNegInt(u.es?.hieu) +
          nonNegInt(u.es?.vandung) +
          (includeVdc ? nonNegInt(u.es?.vandungCao) : 0);
        totalEsCommands += esCmd;
        if (u.esPoints) {
          totalExplicitEsPoints +=
            nonNegNum(u.esPoints.biet) +
            nonNegNum(u.esPoints.hieu) +
            nonNegNum(u.esPoints.vandung) +
            (includeVdc ? nonNegNum(u.esPoints.vandungCao) : 0);
        }
      }
    }
  }

  const useExplicitEsPoints = totalExplicitEsPoints > 0;
  const perEsCommandAuto =
    totalEsCommands > 0 && esTarget > 0 ? esTarget / totalEsCommands : 1.0;

  let remainingEsAutoPoints = esTarget > 0 ? esTarget : totalEsCommands * 1.0;
  let seenEsCommands = 0;

  const zeroCounts = (): MatrixCognitiveCounts => ({ biet: 0, hieu: 0, vandung: 0, vandungCao: 0 });

  const cmdTotals = {
    mc: zeroCounts(),
    tf: zeroCounts(),
    sa: zeroCounts(),
    es: zeroCounts(),
  };
  const pointsByFormat = { mc: 0, tf: 0, sa: 0, es: 0 };
  const pointsByLevel = zeroCounts();

  const readCounts = (src: Partial<MatrixCognitiveCounts> | undefined, enabled: boolean): MatrixCognitiveCounts =>
    enabled
      ? {
          biet: nonNegInt(src?.biet),
          hieu: nonNegInt(src?.hieu),
          vandung: nonNegInt(src?.vandung),
          vandungCao: includeVdc ? nonNegInt(src?.vandungCao) : 0,
        }
      : zeroCounts();

  for (const ch of doc.chapters) {
    let chapterPoints = 0;
    let chapterCommands = 0;

    for (const u of ch.units) {
      const mc = readCounts(u.mc, enabledFormats.mc);
      const tf = readCounts(u.tf, enabledFormats.tf);
      const sa = readCounts(u.sa, enabledFormats.sa);
      const es = readCounts(u.es, enabledFormats.es);

      const sum4 = (c: MatrixCognitiveCounts) => c.biet + c.hieu + c.vandung + c.vandungCao;
      const mcCount = sum4(mc);
      const tfCommands = sum4(tf);
      const saCount = sum4(sa);
      const esCount = sum4(es);
      const totalCommands = mcCount + tfCommands + saCount + esCount;

      const scalePts = (c: MatrixCognitiveCounts, per: number): MatrixCognitiveCounts => ({
        biet: round2(c.biet * per),
        hieu: round2(c.hieu * per),
        vandung: round2(c.vandung * per),
        vandungCao: round2(c.vandungCao * per),
      });

      const mcPointsByLevel = scalePts(mc, mcPer);
      const tfPointsByLevel = scalePts(tf, tfPer);
      const saPointsByLevel = scalePts(sa, saPer);

      let esPointsByLevel: MatrixCognitiveCounts = zeroCounts();
      if (enabledFormats.es) {
        if (useExplicitEsPoints) {
          esPointsByLevel = {
            biet: nonNegNum(u.esPoints?.biet),
            hieu: nonNegNum(u.esPoints?.hieu),
            vandung: nonNegNum(u.esPoints?.vandung),
            vandungCao: includeVdc ? nonNegNum(u.esPoints?.vandungCao) : 0,
          };
        } else if (esCount > 0) {
          const alloc = (lvlCmds: number): number => {
            if (lvlCmds <= 0) return 0;
            seenEsCommands += lvlCmds;
            if (seenEsCommands >= totalEsCommands) {
              const p = Math.max(0, round2(remainingEsAutoPoints));
              remainingEsAutoPoints = 0;
              return p;
            }
            const raw = round2(Math.round(lvlCmds * perEsCommandAuto * 4) / 4);
            const bounded = Math.min(round2(remainingEsAutoPoints), Math.max(0, raw));
            remainingEsAutoPoints = round2(remainingEsAutoPoints - bounded);
            return bounded;
          };
          esPointsByLevel = {
            biet: alloc(es.biet),
            hieu: alloc(es.hieu),
            vandung: alloc(es.vandung),
            vandungCao: alloc(es.vandungCao),
          };
        }
      }

      const unitPointsByLevel: MatrixCognitiveCounts = {
        biet: round2(mcPointsByLevel.biet + tfPointsByLevel.biet + saPointsByLevel.biet + esPointsByLevel.biet),
        hieu: round2(mcPointsByLevel.hieu + tfPointsByLevel.hieu + saPointsByLevel.hieu + esPointsByLevel.hieu),
        vandung: round2(mcPointsByLevel.vandung + tfPointsByLevel.vandung + saPointsByLevel.vandung + esPointsByLevel.vandung),
        vandungCao: round2(mcPointsByLevel.vandungCao + tfPointsByLevel.vandungCao + saPointsByLevel.vandungCao + esPointsByLevel.vandungCao),
      };
      const unitTotalPoints = round2(
        unitPointsByLevel.biet +
          unitPointsByLevel.hieu +
          unitPointsByLevel.vandung +
          unitPointsByLevel.vandungCao
      );

      unitStatsById[u.id] = {
        mcCount,
        tfCommands,
        saCount,
        esCount,
        totalCommands,
        byLevelCommands: {
          biet: mc.biet + tf.biet + sa.biet + es.biet,
          hieu: mc.hieu + tf.hieu + sa.hieu + es.hieu,
          vandung: mc.vandung + tf.vandung + sa.vandung + es.vandung,
          vandungCao: mc.vandungCao + tf.vandungCao + sa.vandungCao + es.vandungCao,
        },
        mcPointsByLevel,
        tfPointsByLevel,
        saPointsByLevel,
        esPointsByLevel,
        unitTotalPoints,
        unitPointsByLevel,
      };

      chapterPoints = round2(chapterPoints + unitTotalPoints);
      chapterCommands += totalCommands;

      (['biet', 'hieu', 'vandung', 'vandungCao'] as const).forEach((lv) => {
        cmdTotals.mc[lv] += mc[lv];
        cmdTotals.tf[lv] += tf[lv];
        cmdTotals.sa[lv] += sa[lv];
        cmdTotals.es[lv] += es[lv];
        pointsByLevel[lv] = round2(pointsByLevel[lv] + unitPointsByLevel[lv]);
      });

      pointsByFormat.mc = round2(pointsByFormat.mc + sum4(mcPointsByLevel));
      pointsByFormat.tf = round2(pointsByFormat.tf + sum4(tfPointsByLevel));
      pointsByFormat.sa = round2(pointsByFormat.sa + sum4(saPointsByLevel));
      pointsByFormat.es = round2(pointsByFormat.es + sum4(esPointsByLevel));
    }

    chapterStatsById[ch.id] = {
      chapterTotalPoints: chapterPoints,
      chapterPercent: 0,
      chapterTotalCommands: chapterCommands,
    };
  }

  const grandTotalPoints = round2(
    pointsByFormat.mc + pointsByFormat.tf + pointsByFormat.sa + pointsByFormat.es
  );
  const denom = grandTotalPoints > 0 ? grandTotalPoints : 1;

  for (const chId of Object.keys(chapterStatsById)) {
    chapterStatsById[chId].chapterPercent =
      grandTotalPoints > 0 ? round2((chapterStatsById[chId].chapterTotalPoints / denom) * 100) : 0;
  }

  const commandsByLevel: MatrixCognitiveCounts = {
    biet: cmdTotals.mc.biet + cmdTotals.tf.biet + cmdTotals.sa.biet + cmdTotals.es.biet,
    hieu: cmdTotals.mc.hieu + cmdTotals.tf.hieu + cmdTotals.sa.hieu + cmdTotals.es.hieu,
    vandung: cmdTotals.mc.vandung + cmdTotals.tf.vandung + cmdTotals.sa.vandung + cmdTotals.es.vandung,
    vandungCao:
      cmdTotals.mc.vandungCao + cmdTotals.tf.vandungCao + cmdTotals.sa.vandungCao + cmdTotals.es.vandungCao,
  };
  const grandTotalCommands =
    commandsByLevel.biet +
    commandsByLevel.hieu +
    commandsByLevel.vandung +
    commandsByLevel.vandungCao;

  const mcTotalQs =
    cmdTotals.mc.biet + cmdTotals.mc.hieu + cmdTotals.mc.vandung + cmdTotals.mc.vandungCao;
  const tfTotalCmds =
    cmdTotals.tf.biet + cmdTotals.tf.hieu + cmdTotals.tf.vandung + cmdTotals.tf.vandungCao;
  const tfTotalQs = Math.round((tfTotalCmds / 4) * 100) / 100;
  const saTotalQs =
    cmdTotals.sa.biet + cmdTotals.sa.hieu + cmdTotals.sa.vandung + cmdTotals.sa.vandungCao;
  const esTotalQs =
    cmdTotals.es.biet + cmdTotals.es.hieu + cmdTotals.es.vandung + cmdTotals.es.vandungCao;

  return {
    unitStatsById,
    chapterStatsById,
    commandsByFormatAndLevel: cmdTotals,
    commandsByLevel,
    grandTotalCommands,
    questionsByFormat: {
      mc: mcTotalQs,
      tfQuestions: tfTotalQs,
      tfCommands: tfTotalCmds,
      sa: saTotalQs,
      es: esTotalQs,
      grandTotalQuestions: round2(mcTotalQs + tfTotalQs + saTotalQs + esTotalQs),
    },
    pointsByFormat,
    pointsByLevel,
    grandTotalPoints,
    percentByFormat: {
      mc: grandTotalPoints > 0 ? round2((pointsByFormat.mc / denom) * 100) : 0,
      tf: grandTotalPoints > 0 ? round2((pointsByFormat.tf / denom) * 100) : 0,
      sa: grandTotalPoints > 0 ? round2((pointsByFormat.sa / denom) * 100) : 0,
      es: grandTotalPoints > 0 ? round2((pointsByFormat.es / denom) * 100) : 0,
    },
    percentByLevel: {
      biet: grandTotalPoints > 0 ? round2((pointsByLevel.biet / denom) * 100) : 0,
      hieu: grandTotalPoints > 0 ? round2((pointsByLevel.hieu / denom) * 100) : 0,
      vandung: grandTotalPoints > 0 ? round2((pointsByLevel.vandung / denom) * 100) : 0,
      vandungCao: grandTotalPoints > 0 ? round2((pointsByLevel.vandungCao / denom) * 100) : 0,
    },
    grandTotalPercent: grandTotalPoints > 0 ? 100 : 0,
  };
}

export const PERIODIC_FORMAT_COGNITIVE_RULES = [
  '- Phần I — Trắc nghiệm nhiều lựa chọn (mc): Phân bổ số câu đúng theo mức độ Biết / Hiểu / Vận dụng / Vận dụng cao trong ma trận hoặc mô tả của người ra đề (KHÔNG tự ý ép 8 NB + 4 TH hay cấm VD/VDC).',
  '- Phần II — Trắc nghiệm Đúng – Sai (tf, 4 ý/câu): Phân bổ số lệnh hỏi theo từng mức độ đúng như ma trận hoặc mô tả của người ra đề (KHÔNG tự ý ép 1 NB + 2 TH + 1 VD khi ma trận/mô tả quy định khác).',
  '- Phần III — Trắc nghiệm Trả lời ngắn (sa): Phân bổ đầy đủ các mức độ Biết / Hiểu / Vận dụng / Vận dụng cao đúng theo ma trận hoặc mô tả (KHÔNG tự ý ép 3 VD + 1 VDC hay loại bỏ NB/TH).',
  '- Phần IV — Tự luận (es): Phân bổ số câu và điểm số từng mức độ đúng theo ma trận hoặc mô tả của người ra đề (KHÔNG tự ý ép 2 VD + 1 VDC).',
].join('\n');

export function buildUnitTfCommandSequence(
  tf: MatrixCognitiveCounts,
  includeVdc: boolean
): Array<{ level: CognitiveLevel; levelLabel: string }> {
  let b = Math.max(0, Math.round(Number(tf.biet) || 0));
  let h = Math.max(0, Math.round(Number(tf.hieu) || 0));
  let v = Math.max(0, Math.round(Number(tf.vandung) || 0));
  const vc = includeVdc ? Math.max(0, Math.round(Number(tf.vandungCao) || 0)) : 0;

  const seq: Array<{ level: CognitiveLevel; levelLabel: string }> = [];
  // Ưu tiên ghép trọn vẹn từng câu Đúng-Sai chuẩn 4 ý: (1 Biết, 2 Hiểu, 1 Vận dụng)
  while (b >= 1 && h >= 2 && v >= 1) {
    seq.push(
      { level: 'NB', levelLabel: 'Biết' },
      { level: 'TH', levelLabel: 'Hiểu' },
      { level: 'TH', levelLabel: 'Hiểu' },
      { level: 'VD', levelLabel: 'Vận dụng' }
    );
    b -= 1;
    h -= 2;
    v -= 1;
  }
  // Phần dư (khi giáo viên tự chỉnh tay số lệnh khác tỉ lệ 1-2-1) xếp tuần tự NB -> TH -> VD -> VDC
  for (let i = 0; i < b; i += 1) seq.push({ level: 'NB', levelLabel: 'Biết' });
  for (let i = 0; i < h; i += 1) seq.push({ level: 'TH', levelLabel: 'Hiểu' });
  for (let i = 0; i < v; i += 1) seq.push({ level: 'VD', levelLabel: 'Vận dụng' });
  for (let i = 0; i < vc; i += 1) seq.push({ level: 'VDC', levelLabel: 'Vận dụng cao' });
  return seq;
}

/**
 * Tự động đánh số thứ tự mã câu hỏi trong Bản đặc tả (TN1.., ĐS1a-d.., TLN1.., TL1..)
 * khớp 100% với số lượng ở từng ô Biết / Hiểu / Vận dụng trên Bảng 1 (Ma trận).
 */
export function syncMatrix7991QuestionCodes(doc: Matrix7991Document): Matrix7991Document {
  const defaultNlList = SUBJECT_COMPETENCY_CODES[doc.subject] || [];
  const includeVdc = isMatrixVandungCaoActive(doc);
  const nlBiet = defaultNlList[0]?.code || 'NL1';
  const nlHieu = defaultNlList[1]?.code || nlBiet;
  const nlVd = defaultNlList[2]?.code || nlHieu;
  const nlVdc = defaultNlList[3]?.code || nlVd;

  let mcCounter = 1;
  let tfCmdCounter = 0; // mỗi 4 lệnh là 1 câu ĐS1, ĐS2...
  let saCounter = 1;
  let esCounter = 1;

  const formatRange = (prefix: string, start: number, count: number): string => {
    if (count <= 0) return '';
    if (count === 1) return `${prefix}${start}`;
    if (count === 2) return `${prefix}${start}, ${prefix}${start + 1}`;
    return `${prefix}${start}–${prefix}${start + count - 1}`;
  };

  const formatTfIndices = (indices: number[]): string => {
    if (indices.length === 0) return '';
    const labels = ['a', 'b', 'c', 'd'];
    const byQ = new Map<number, string[]>();
    for (const idx of indices) {
      const qNum = Math.floor(idx / 4) + 1;
      const letter = labels[idx % 4];
      const arr = byQ.get(qNum) || [];
      arr.push(letter);
      byQ.set(qNum, arr);
    }
    return Array.from(byQ.entries())
      .map(([qNum, letters]) => `ĐS${qNum}${letters.join(',')}`)
      .join('; ');
  };

  const chapters = doc.chapters.map((ch, cIdx) => ({
    ...ch,
    orderNumber: cIdx + 1,
    units: ch.units.map((u) => {
      const { enabledFormats } = doc;
      const bietCodes: string[] = [];
      const hieuCodes: string[] = [];
      const vdCodes: string[] = [];
      const vdcCodes: string[] = [];

      if (enabledFormats.mc) {
        const b = nonNegInt(u.mc.biet);
        if (b > 0) {
          bietCodes.push(`${formatRange('TN', mcCounter, b)} (${nlBiet})`);
          mcCounter += b;
        }
        const h = nonNegInt(u.mc.hieu);
        if (h > 0) {
          hieuCodes.push(`${formatRange('TN', mcCounter, h)} (${nlHieu})`);
          mcCounter += h;
        }
        const v = nonNegInt(u.mc.vandung);
        if (v > 0) {
          vdCodes.push(`${formatRange('TN', mcCounter, v)} (${nlVd})`);
          mcCounter += v;
        }
        const vc = includeVdc ? nonNegInt(u.mc.vandungCao) : 0;
        if (vc > 0) {
          vdcCodes.push(`${formatRange('TN', mcCounter, vc)} (${nlVdc})`);
          mcCounter += vc;
        }
      }

      if (enabledFormats.tf) {
        const tfSeq = buildUnitTfCommandSequence(u.tf, includeVdc);
        const nbIdx: number[] = [];
        const thIdx: number[] = [];
        const vdIdx: number[] = [];
        const vdcIdx: number[] = [];
        tfSeq.forEach((item, offset) => {
          const absIdx = tfCmdCounter + offset;
          if (item.level === 'NB') nbIdx.push(absIdx);
          else if (item.level === 'TH') thIdx.push(absIdx);
          else if (item.level === 'VD') vdIdx.push(absIdx);
          else vdcIdx.push(absIdx);
        });
        tfCmdCounter += tfSeq.length;
        if (nbIdx.length > 0) bietCodes.push(`${formatTfIndices(nbIdx)} (${nlBiet})`);
        if (thIdx.length > 0) hieuCodes.push(`${formatTfIndices(thIdx)} (${nlHieu})`);
        if (vdIdx.length > 0) vdCodes.push(`${formatTfIndices(vdIdx)} (${nlVd})`);
        if (vdcIdx.length > 0) vdcCodes.push(`${formatTfIndices(vdcIdx)} (${nlVdc})`);
      }

      if (enabledFormats.sa) {
        const b = nonNegInt(u.sa.biet);
        if (b > 0) {
          bietCodes.push(`${formatRange('TLN', saCounter, b)} (${nlBiet})`);
          saCounter += b;
        }
        const h = nonNegInt(u.sa.hieu);
        if (h > 0) {
          hieuCodes.push(`${formatRange('TLN', saCounter, h)} (${nlHieu})`);
          saCounter += h;
        }
        const v = nonNegInt(u.sa.vandung);
        if (v > 0) {
          vdCodes.push(`${formatRange('TLN', saCounter, v)} (${nlVd})`);
          saCounter += v;
        }
        const vc = includeVdc ? nonNegInt(u.sa.vandungCao) : 0;
        if (vc > 0) {
          vdcCodes.push(`${formatRange('TLN', saCounter, vc)} (${nlVdc})`);
          saCounter += vc;
        }
      }

      if (enabledFormats.es) {
        const b = nonNegInt(u.es.biet);
        if (b > 0) {
          bietCodes.push(`${formatRange('TL', esCounter, b)} (${nlBiet})`);
          esCounter += b;
        }
        const h = nonNegInt(u.es.hieu);
        if (h > 0) {
          hieuCodes.push(`${formatRange('TL', esCounter, h)} (${nlHieu})`);
          esCounter += h;
        }
        const v = nonNegInt(u.es.vandung);
        if (v > 0) {
          vdCodes.push(`${formatRange('TL', esCounter, v)} (${nlVd})`);
          esCounter += v;
        }
        const vc = includeVdc ? nonNegInt(u.es.vandungCao) : 0;
        if (vc > 0) {
          vdcCodes.push(`${formatRange('TL', esCounter, vc)} (${nlVdc})`);
          esCounter += vc;
        }
      }

      const usedNls = Array.from(
        new Set(
          [
            bietCodes.length > 0 ? nlBiet : '',
            hieuCodes.length > 0 ? nlHieu : '',
            vdCodes.length > 0 ? nlVd : '',
            vdcCodes.length > 0 ? nlVdc : '',
          ].filter(Boolean)
        )
      );

      return {
        ...u,
        spec: {
          ...u.spec,
          bietQuestionCodes: bietCodes.join(' · '),
          hieuQuestionCodes: hieuCodes.join(' · '),
          vandungQuestionCodes: vdCodes.join(' · '),
          vandungCaoQuestionCodes: vdcCodes.join(' · '),
          competencyCodes: u.spec.competencyCodes?.trim() || usedNls.join(', ') || nlBiet,
        },
      };
    }),
  }));

  return {
    ...doc,
    chapters,
  };
}

export function formatVnNumber(value: number): string {
  const rounded = round2(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
}

const DEFAULT_BOOK_SERIES_KNTT = 'CT GDPT 2018 — SGK Kết nối tri thức với cuộc sống';

function allocateMarginals(
  unitTotals: number[],
  levelTotals: MatrixCognitiveCounts
): MatrixCognitiveCounts[] {
  const n = unitTotals.length;
  const result: MatrixCognitiveCounts[] = Array.from({ length: n }, () => ({
    biet: 0,
    hieu: 0,
    vandung: 0,
    vandungCao: 0,
  }));
  if (n === 0) return result;

  const remCap = unitTotals.map((v) => Math.max(0, Math.round(v)));
  let remTotal = remCap.reduce((a, b) => a + b, 0);
  if (remTotal <= 0) return result;

  const keys: MatrixCognitiveLevelKey[] = ['biet', 'hieu', 'vandung', 'vandungCao'];
  for (const key of keys) {
    const need = Math.max(0, Math.min(remTotal, Math.round(levelTotals[key] || 0)));
    if (need <= 0) continue;

    const quotas = remCap.map((cap, idx) => {
      const exact = remTotal > 0 ? (cap * need) / remTotal : 0;
      const floored = Math.min(cap, Math.floor(exact));
      return { idx, floored, rem: exact - floored, cap };
    });

    let allocated = 0;
    for (const q of quotas) {
      result[q.idx][key] = q.floored;
      remCap[q.idx] -= q.floored;
      allocated += q.floored;
    }

    let left = need - allocated;
    const preferLater = key === 'vandungCao';
    quotas.sort((a, b) => {
      if (Math.abs(b.rem - a.rem) > 1e-6) return b.rem - a.rem;
      return preferLater ? b.idx - a.idx : a.idx - b.idx;
    });

    while (left > 0) {
      let progressed = false;
      for (const q of quotas) {
        if (left <= 0) break;
        if (remCap[q.idx] > 0) {
          result[q.idx][key] += 1;
          remCap[q.idx] -= 1;
          left -= 1;
          progressed = true;
        }
      }
      if (!progressed) break;
    }

    remTotal = remCap.reduce((a, b) => a + b, 0);
  }

  return result;
}

function distributeTotalsAcrossUnits(
  unitCount: number,
  totals: MatrixCognitiveCounts,
  preferLater = false
): MatrixCognitiveCounts[] {
  if (unitCount <= 0) return [];
  const totalItems = totals.biet + totals.hieu + totals.vandung + totals.vandungCao;
  if (totalItems <= 0) {
    return Array.from({ length: unitCount }, () => ({
      biet: 0,
      hieu: 0,
      vandung: 0,
      vandungCao: 0,
    }));
  }
  const unitTotals = Array.from({ length: unitCount }, () => 0);
  for (let i = 0; i < totalItems; i += 1) {
    const slot = preferLater ? unitCount - 1 - (i % unitCount) : i % unitCount;
    unitTotals[slot] += 1;
  }
  return allocateMarginals(unitTotals, totals);
}

export function createStarterMatrix7991Template(params: {
  subject: ExamSubject;
  grade?: number;
  examType?: MatrixExamPeriodType;
  promptText?: string;
  targetRatios?: Partial<MatrixRatioTarget>;
  enabledFormats?: Partial<Matrix7991EnabledFormats>;
  pointsConfig?: Partial<Matrix7991PointsConfig>;
  requestedCounts?: ExtractedMatrixPromptCounts;
  matchTargetRatios?: boolean;
}): Matrix7991Document {
  const subject = normalizeExamSubject(params.subject);
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const examType = params.examType || 'Cuối HK1';
  const profile = getDefaultMatrix7991Profile(subject, examType);

  const enabledFormats: Matrix7991EnabledFormats = {
    mc:
      typeof params.enabledFormats?.mc === 'boolean'
        ? params.enabledFormats.mc
        : profile.enabledFormats.mc,
    tf:
      typeof params.enabledFormats?.tf === 'boolean'
        ? params.enabledFormats.tf
        : profile.enabledFormats.tf,
    sa:
      typeof params.enabledFormats?.sa === 'boolean'
        ? params.enabledFormats.sa
        : profile.enabledFormats.sa,
    es:
      typeof params.enabledFormats?.es === 'boolean'
        ? params.enabledFormats.es
        : profile.enabledFormats.es,
  };

  const pointsConfig: Matrix7991PointsConfig = {
    mcPerItem:
      params.pointsConfig?.mcPerItem !== undefined
        ? Math.max(0.05, round2(Number(params.pointsConfig.mcPerItem) || 0.25))
        : profile.pointsConfig.mcPerItem,
    tfPerCommand:
      params.pointsConfig?.tfPerCommand !== undefined
        ? Math.max(0.05, round2(Number(params.pointsConfig.tfPerCommand) || 0.25))
        : profile.pointsConfig.tfPerCommand,
    saPerItem:
      params.pointsConfig?.saPerItem !== undefined
        ? Math.max(0.05, round2(Number(params.pointsConfig.saPerItem) || 0.5))
        : profile.pointsConfig.saPerItem,
    esTotalTarget:
      params.pointsConfig?.esTotalTarget !== undefined
        ? nonNegNum(params.pointsConfig.esTotalTarget)
        : profile.pointsConfig.esTotalTarget,
  };

  const hasCustomRatios = params.targetRatios !== undefined;
  const rawRatios: MatrixRatioTarget = hasCustomRatios
    ? {
        biet:
          params.targetRatios?.biet !== undefined ? nonNegInt(params.targetRatios.biet) : 40,
        hieu:
          params.targetRatios?.hieu !== undefined ? nonNegInt(params.targetRatios.hieu) : 30,
        vandung:
          params.targetRatios?.vandung !== undefined
            ? nonNegInt(params.targetRatios.vandung)
            : 20,
        vandungCao:
          params.targetRatios?.vandungCao !== undefined
            ? nonNegInt(params.targetRatios.vandungCao)
            : 10,
      }
    : { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };
  const ratioSum = rawRatios.biet + rawRatios.hieu + rawRatios.vandung + rawRatios.vandungCao;
  const targetRatios: MatrixRatioTarget =
    ratioSum > 0 ? rawRatios : { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };
  const includeVdc = targetRatios.vandungCao > 0;
  const zeroRow = { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };

  const knttChapters = getKnttCurriculumChapters({
    subject,
    grade,
    examType,
    promptText: params.promptText,
  });

  let chapters: Matrix7991Chapter[];

  if (subject === 'Ngữ văn') {
    const knttThemeHint = knttChapters
      .slice(0, 2)
      .map((c) => c.chapterName)
      .filter(Boolean)
      .join(' · ');
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: 'I. ĐỌC HIỂU (Ngữ liệu ngoài SGK — chuẩn KNTT)',
        units: [
          {
            id: 'u-1-1',
            unitName: knttThemeHint
              ? `Đọc hiểu văn bản theo thể loại lớp ${grade} (${knttThemeHint})`
              : 'Đọc hiểu văn bản văn học / văn bản nghị luận',
            mc: { ...zeroRow },
            tf: { ...zeroRow },
            sa: { ...zeroRow },
            es: { biet: 2, hieu: 2, vandung: 1, vandungCao: 0 },
            esPoints: { biet: 1.0, hieu: 2.0, vandung: 1.0, vandungCao: 0 },
            spec: {
              bietYccd:
                'Nhận biết được thể loại, ngôi kể/nhân vật trữ tình, chi tiết tiêu biểu và biện pháp tu từ trong văn bản.',
              hieuYccd:
                'Phân tích, lí giải được tác dụng của biện pháp nghệ thuật và thông điệp, tư tưởng chủ đạo của văn bản.',
              vandungYccd:
                'Rút ra bài học ứng xử tích cực và trình bày suy nghĩ cá nhân thuyết phục từ ngữ liệu.',
              vandungCaoYccd: '',
              bietQuestionCodes: 'TL1, TL2 (ĐH)',
              hieuQuestionCodes: 'TL3, TL4 (ĐH)',
              vandungQuestionCodes: 'TL5 (ĐH)',
              vandungCaoQuestionCodes: '',
              competencyCodes: 'ĐH, NN',
            },
          },
        ],
      },
      {
        id: 'ch-2',
        orderNumber: 2,
        chapterName: 'II. VIẾT',
        units: [
          {
            id: 'u-2-1',
            unitName: 'Viết đoạn văn Nghị luận xã hội (~200 chữ)',
            mc: { ...zeroRow },
            tf: { ...zeroRow },
            sa: { ...zeroRow },
            es: { biet: 0, hieu: 1, vandung: 0, vandungCao: 0 },
            esPoints: { biet: 1.0, hieu: 0.5, vandung: 0.5, vandungCao: 0 },
            spec: {
              bietYccd: 'Xác định đúng yêu cầu về hình thức đoạn văn, dung lượng và vấn đề cần nghị luận.',
              hieuYccd: 'Triển khai hợp lí các lí lẽ và dẫn chứng xã hội tiêu biểu.',
              vandungYccd: 'Viết đoạn văn có lập luận sắc sảo, liên hệ bản thân và diễn đạt sáng tạo.',
              vandungCaoYccd: '',
              bietQuestionCodes: '',
              hieuQuestionCodes: 'TL6 (VT)',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: 'VT, NN',
            },
          },
          {
            id: 'u-2-2',
            unitName: 'Viết bài văn Nghị luận văn học (~600 chữ)',
            mc: { ...zeroRow },
            tf: { ...zeroRow },
            sa: { ...zeroRow },
            es: includeVdc
              ? { biet: 0, hieu: 0, vandung: 0, vandungCao: 1 }
              : { biet: 0, hieu: 0, vandung: 1, vandungCao: 0 },
            esPoints: includeVdc
              ? { biet: 2.0, hieu: 0.5, vandung: 0.5, vandungCao: 1.0 }
              : { biet: 2.0, hieu: 0.5, vandung: 1.5, vandungCao: 0 },
            spec: {
              bietYccd: 'Đảm bảo bố cục bài văn nghị luận hoàn chỉnh, giới thiệu đúng tác phẩm/vấn đề.',
              hieuYccd: 'Phân tích được giá trị nội dung và đặc sắc nghệ thuật qua hệ thống luận điểm.',
              vandungYccd: 'Đánh giá khái quát giá trị tác phẩm và thông điệp tư tưởng.',
              vandungCaoYccd: includeVdc
                ? 'So sánh mở rộng liên văn bản, lí giải sâu sắc nét mới trong phong cách nghệ thuật tác giả.'
                : '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: 'VT, VH',
            },
          },
        ],
      },
    ];
  } else if (subject === 'Tiếng Anh') {
    const isMock = examType === 'Ôn tập / Thi thử';
    const unitScope = knttChapters
      .flatMap((c) => c.units.map((x) => x.unitName))
      .slice(0, 4)
      .join('; ');
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: `1. Kiến thức ngôn ngữ (Global Success ${grade} — KNTT)`,
        units: [
          {
            id: 'u-1-1',
            unitName: unitScope
              ? `Ngữ âm, Từ vựng & Ngữ pháp (${unitScope})`
              : 'Phát âm, Trọng âm & Ngữ pháp - Từ vựng theo chủ điểm',
            mc: isMock
              ? { biet: 10, hieu: 4, vandung: 0, vandungCao: 0 }
              : { biet: 8, hieu: 4, vandung: 0, vandungCao: 0 },
            tf: { ...zeroRow },
            sa: { ...zeroRow },
            es: { ...zeroRow },
            spec: {
              bietYccd: 'Nhận diện quy tắc phát âm nguyên/phụ âm, trọng âm 2-3 âm tiết và cấu trúc câu cơ bản.',
              hieuYccd: 'Chọn đúng thì, mệnh đề quan hệ, từ loại và cụm từ cố định phù hợp ngữ cảnh.',
              vandungYccd: 'Vận dụng kết hợp từ (collocation) và cấu trúc nâng cao trong ngữ cảnh tự nhiên.',
              vandungCaoYccd: '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: 'NN',
            },
          },
        ],
      },
      {
        id: 'ch-2',
        orderNumber: 2,
        chapterName: '2. Đọc hiểu (Reading & Cloze Test)',
        units: [
          {
            id: 'u-2-1',
            unitName: 'Đọc điền khuyết (Cloze) & Đọc hiểu đoạn văn (Reading Comprehension)',
            mc: isMock
              ? { biet: 16, hieu: 10, vandung: 0, vandungCao: 0 }
              : { biet: 10, hieu: 6, vandung: 0, vandungCao: 0 },
            tf: { ...zeroRow },
            sa: { ...zeroRow },
            es: { ...zeroRow },
            spec: {
              bietYccd: 'Tìm thông tin chi tiết hiển ngôn (scanning) và từ nối cơ bản trong bài đọc.',
              hieuYccd: 'Hiểu ý chính đoạn văn, suy đoán nghĩa từ theo ngữ cảnh và đại từ quy chiếu.',
              vandungYccd: 'Suy luận quan điểm tác giả và sắp xếp mạch lạc hội thoại/đoạn văn.',
              vandungCaoYccd: includeVdc && isMock
                ? 'Tổng hợp lập luận hàm ý toàn văn bản học thuật và rút ra tiêu đề/thông điệp chính xác nhất.'
                : '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: 'Đ, NN',
            },
          },
        ],
      },
      ...(isMock
        ? []
        : [
            {
              id: 'ch-3',
              orderNumber: 3,
              chapterName: '3. Viết (Writing)',
              units: [
                {
                  id: 'u-3-1',
                  unitName: 'Viết lại câu đồng nghĩa & Viết đoạn văn theo chủ điểm',
                  mc: { ...zeroRow },
                  tf: { ...zeroRow },
                  sa: { ...zeroRow },
                  es: includeVdc
                    ? { biet: 0, hieu: 0, vandung: 2, vandungCao: 1 }
                    : { biet: 0, hieu: 0, vandung: 3, vandungCao: 0 },
                  esPoints: includeVdc
                    ? { biet: 0, hieu: 0, vandung: 2.0, vandungCao: 1.0 }
                    : { biet: 0, hieu: 0, vandung: 3.0, vandungCao: 0 },
                  spec: {
                    bietYccd: 'Sử dụng cấu trúc câu tương đương chính xác về thì và trật tự từ.',
                    hieuYccd: 'Biết kết nối câu bằng từ nối mạch lạc và từ vựng đúng chủ đề.',
                    vandungYccd: 'Viết đoạn văn 120-150 từ mạch lạc, đúng ngữ pháp.',
                    vandungCaoYccd: includeVdc
                      ? 'Viết đoạn văn luận điểm sắc nét, vận dụng từ vựng học thuật C1 và cấu trúc đảo ngữ/phân từ linh hoạt.'
                      : '',
                    bietQuestionCodes: '',
                    hieuQuestionCodes: '',
                    vandungQuestionCodes: '',
                    vandungCaoQuestionCodes: '',
                    competencyCodes: 'V',
                  },
                },
              ],
            },
          ]),
    ];
  } else {
    const isMock = examType === 'Ôn tập / Thi thử';
    const isSocialOrTech =
      subject === 'Lịch sử' || subject === 'GDKT & PL' || subject === 'Công nghệ';

    const mcPool: MatrixCognitiveCounts = enabledFormats.mc
      ? isSocialOrTech || (subject === 'Tin học' && isMock)
        ? isMock
          ? { biet: 16, hieu: 8, vandung: 0, vandungCao: 0 }
          : { biet: 11, hieu: 5, vandung: 0, vandungCao: 0 }
        : isMock
        ? subject === 'Toán học'
          ? { biet: 8, hieu: 4, vandung: 0, vandungCao: 0 }
          : { biet: 12, hieu: 6, vandung: 0, vandungCao: 0 }
        : { biet: 8, hieu: 4, vandung: 0, vandungCao: 0 }
      : { ...zeroRow };

    const tfQuestionsTotal = enabledFormats.tf
      ? isMock
        ? 4
        : isSocialOrTech
        ? 3
        : 2
      : 0;

    const saPool: MatrixCognitiveCounts = enabledFormats.sa
      ? isMock
        ? includeVdc
          ? { biet: 0, hieu: 0, vandung: 4, vandungCao: 2 }
          : { biet: 0, hieu: 0, vandung: 6, vandungCao: 0 }
        : includeVdc
        ? { biet: 0, hieu: 0, vandung: 3, vandungCao: 1 }
        : { biet: 0, hieu: 0, vandung: 4, vandungCao: 0 }
      : { ...zeroRow };

    const esPool: MatrixCognitiveCounts = enabledFormats.es
      ? includeVdc
        ? { biet: 0, hieu: 0, vandung: 2, vandungCao: 1 }
        : { biet: 0, hieu: 0, vandung: 3, vandungCao: 0 }
      : { ...zeroRow };

    const activeChapters =
      knttChapters.length > 0
        ? knttChapters.slice(0, 6)
        : [
            {
              chapterName: `Chủ đề 1. Kiến thức cốt lõi phần 1 (${subject} ${grade} — KNTT)`,
              semester: 1 as const,
              units: [
                {
                  unitName: `Đơn vị kiến thức trọng tâm 1 (${examType})`,
                  bietYccd: `Nhận biết khái niệm, định nghĩa, tính chất cơ bản (${subject} ${grade}).`,
                  hieuYccd: 'Giải thích, biến đổi và tính toán trực tiếp từ dữ kiện cho trước.',
                  vandungYccd: 'Vận dụng giải quyết bài toán tổng hợp gắn với thực tiễn.',
                  vandungCaoYccd: '',
                },
              ],
            },
            {
              chapterName: `Chủ đề 2. Kiến thức cốt lõi phần 2 (${subject} ${grade} — KNTT)`,
              semester: 1 as const,
              units: [
                {
                  unitName: `Đơn vị kiến thức trọng tâm 2 (${examType})`,
                  bietYccd: `Nhận dạng quy luật, công thức đặc trưng (${subject} ${grade}).`,
                  hieuYccd: 'Phân tích nhận định Đúng/Sai từ dữ liệu, đồ thị hoặc mô tả tình huống.',
                  vandungYccd: 'Mô hình hóa và giải quyết vấn đề thực tiễn nhiều bước.',
                  vandungCaoYccd: includeVdc
                    ? 'Bài toán phân hóa cao: tối ưu hóa thực tế hoặc tổng hợp đa chuyên đề.'
                    : '',
                },
              ],
            },
          ];

    const flatUnits = activeChapters.flatMap((ch, chIdx) =>
      (ch.units.length > 0
        ? ch.units.slice(0, activeChapters.length >= 4 ? 1 : 2)
        : []
      ).map((u, uIdx) => ({ chIdx, chName: ch.chapterName, u, uIdx }))
    );
    const totalU = Math.max(1, flatUnits.length);

    const mcByUnit = distributeTotalsAcrossUnits(totalU, mcPool, false);
    const saByUnit = distributeTotalsAcrossUnits(totalU, saPool, true);
    const esByUnit = distributeTotalsAcrossUnits(totalU, esPool, true);

    const tfByUnit: MatrixCognitiveCounts[] = Array.from({ length: totalU }, () => ({
      ...zeroRow,
    }));
    for (let q = 0; q < tfQuestionsTotal; q += 1) {
      const targetUnitIdx =
        tfQuestionsTotal <= totalU
          ? Math.min(totalU - 1, Math.floor((q * totalU) / tfQuestionsTotal))
          : q % totalU;
      tfByUnit[targetUnitIdx].biet += 1;
      tfByUnit[targetUnitIdx].hieu += 2;
      tfByUnit[targetUnitIdx].vandung += 1;
    }

    const defaultComp = SUBJECT_COMPETENCY_CODES[subject].map((c) => c.code);
    const chapterMap = new Map<number, Matrix7991Chapter>();

    flatUnits.forEach((item, flatIdx) => {
      let chObj = chapterMap.get(item.chIdx);
      if (!chObj) {
        chObj = {
          id: `ch-${chapterMap.size + 1}`,
          orderNumber: chapterMap.size + 1,
          chapterName: item.chName,
          units: [],
        };
        chapterMap.set(item.chIdx, chObj);
      }

      const unitNumber = chObj.units.length + 1;
      chObj.units.push({
        id: `u-${chObj.orderNumber}-${unitNumber}`,
        unitName: item.u.unitName,
        mc: mcByUnit[flatIdx] || { ...zeroRow },
        tf: tfByUnit[flatIdx] || { ...zeroRow },
        sa: saByUnit[flatIdx] || { ...zeroRow },
        es: esByUnit[flatIdx] || { ...zeroRow },
        spec: {
          bietYccd: item.u.bietYccd,
          hieuYccd: item.u.hieuYccd,
          vandungYccd: item.u.vandungYccd,
          vandungCaoYccd: includeVdc ? item.u.vandungCaoYccd || '' : '',
          bietQuestionCodes: '',
          hieuQuestionCodes: '',
          vandungQuestionCodes: '',
          vandungCaoQuestionCodes: '',
          competencyCodes:
            item.u.competencyCodes || defaultComp.slice(0, 2).join(', '),
        },
      });
    });

    chapters = Array.from(chapterMap.values());
  }

  let doc: Matrix7991Document = {
    title: `Khung ma trận & Bản đặc tả ${examType} môn ${subject} ${grade}`,
    subject,
    grade,
    examType,
    durationMinutes: profile.defaultDurationMinutes,
    bookSeries: DEFAULT_BOOK_SERIES_KNTT,
    promptText:
      params.promptText ||
      `Làm cho tôi khung ma trận và bản đặc tả đề kiểm tra ${examType} môn ${subject} lớp ${grade} bộ Kết nối tri thức (${
        includeVdc
          ? `tỉ lệ Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}% - Vận dụng cao ${targetRatios.vandungCao}%`
          : 'theo Công văn 7991/BGDĐT-GDTrH'
      }).`,
    targetRatios,
    enabledFormats,
    pointsConfig,
    chapters,
    notes: includeVdc
      ? `Chuẩn CT GDPT 2018 (SGK Kết nối tri thức) · Tỉ lệ mục tiêu Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}% - Vận dụng cao ${targetRatios.vandungCao}% · Ghi chú CV 7991: Đúng-Sai 4 ý (1 ý 0,1đ; 2 ý 0,25đ; 3 ý 0,50đ; 4 ý 1,00đ).`
      : 'Ghi chú theo CV 7991/BGDĐT-GDTrH: Thí sinh trả lời đúng 1 ý trong câu Đúng-Sai được 0,1 điểm; 2 ý được 0,25 điểm; 3 ý được 0,50 điểm; 4 ý được 1,00 điểm (mỗi câu Đúng-Sai gồm 4 lệnh hỏi, quy đổi ma trận 0,25đ/lệnh).',
  };

  if (
    params.requestedCounts &&
    Object.values(params.requestedCounts).some((v) => typeof v === 'number' && !Number.isNaN(v))
  ) {
    doc = reconcileMatrixRequestedCounts(doc, params.requestedCounts, enabledFormats, pointsConfig);
  }

  if (params.matchTargetRatios) {
    doc = rebalanceMatrixToTargetRatios(doc, targetRatios);
  }

  return syncMatrix7991QuestionCodes(doc);
}

/**
 * Chuẩn hóa đối tượng Ma trận 7991 nhận từ AI / Client / Database.
 */
export function normalizeMatrix7991Document(raw: Partial<Matrix7991Document>): Matrix7991Document {
  const subject = normalizeExamSubject(raw.subject, raw.title || raw.promptText || '');
  const examType: MatrixExamPeriodType = MATRIX_EXAM_PERIOD_TYPES.includes(
    raw.examType as MatrixExamPeriodType
  )
    ? (raw.examType as MatrixExamPeriodType)
    : 'Cuối HK1';
  const gradeRaw = Number(raw.grade);
  const grade = Number.isFinite(gradeRaw) && gradeRaw >= 6 && gradeRaw <= 12 ? Math.round(gradeRaw) : 12;
  const fallbackProfile = getDefaultMatrix7991Profile(subject, examType);

  const enabledFormats: Matrix7991EnabledFormats = {
    mc:
      typeof raw.enabledFormats?.mc === 'boolean'
        ? raw.enabledFormats.mc
        : fallbackProfile.enabledFormats.mc,
    tf:
      typeof raw.enabledFormats?.tf === 'boolean'
        ? raw.enabledFormats.tf
        : fallbackProfile.enabledFormats.tf,
    sa:
      typeof raw.enabledFormats?.sa === 'boolean'
        ? raw.enabledFormats.sa
        : fallbackProfile.enabledFormats.sa,
    es:
      typeof raw.enabledFormats?.es === 'boolean'
        ? raw.enabledFormats.es
        : fallbackProfile.enabledFormats.es,
  };

  const pointsConfig: Matrix7991PointsConfig = {
    mcPerItem: nonNegNum(raw.pointsConfig?.mcPerItem) || fallbackProfile.pointsConfig.mcPerItem,
    tfPerCommand: nonNegNum(raw.pointsConfig?.tfPerCommand) || fallbackProfile.pointsConfig.tfPerCommand,
    saPerItem: nonNegNum(raw.pointsConfig?.saPerItem) || fallbackProfile.pointsConfig.saPerItem,
    esTotalTarget:
      raw.pointsConfig?.esTotalTarget !== undefined
        ? nonNegNum(raw.pointsConfig.esTotalTarget)
        : fallbackProfile.pointsConfig.esTotalTarget,
  };

  const hasRawRatios = raw.targetRatios && typeof raw.targetRatios === 'object';
  const targetRatios: MatrixRatioTarget = hasRawRatios
    ? {
        biet: nonNegInt(raw.targetRatios?.biet) || 40,
        hieu: nonNegInt(raw.targetRatios?.hieu) || 30,
        vandung: nonNegInt(raw.targetRatios?.vandung),
        vandungCao: nonNegInt(raw.targetRatios?.vandungCao),
      }
    : { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };

  const normalizeCog = (c: Partial<MatrixCognitiveCounts> | undefined): MatrixCognitiveCounts => ({
    biet: nonNegInt(c?.biet),
    hieu: nonNegInt(c?.hieu),
    vandung: nonNegInt(c?.vandung),
    vandungCao: nonNegInt(c?.vandungCao),
  });

  const rawChapters = Array.isArray(raw.chapters) ? raw.chapters : [];
  const chapters: Matrix7991Chapter[] =
    rawChapters.length > 0
      ? rawChapters.map((ch, cIdx) => {
          const chId = typeof ch?.id === 'string' && ch.id.trim() ? ch.id.trim() : `ch-${cIdx + 1}`;
          const rawUnits = Array.isArray(ch?.units) && ch.units.length > 0 ? ch.units : [];
          const units: Matrix7991UnitRow[] = rawUnits.map((u, uIdx) => ({
            id: typeof u?.id === 'string' && u.id.trim() ? u.id.trim() : `${chId}-u-${uIdx + 1}`,
            unitName: String(u?.unitName || `Đơn vị kiến thức ${uIdx + 1}`).trim(),
            mc: normalizeCog(u?.mc),
            tf: normalizeCog(u?.tf),
            sa: normalizeCog(u?.sa),
            es: normalizeCog(u?.es),
            ...(u?.esPoints
              ? {
                  esPoints: {
                    biet: nonNegNum(u.esPoints.biet),
                    hieu: nonNegNum(u.esPoints.hieu),
                    vandung: nonNegNum(u.esPoints.vandung),
                    vandungCao: nonNegNum(u.esPoints.vandungCao),
                  },
                }
              : {}),
            spec: {
              bietYccd: String(u?.spec?.bietYccd || '').trim(),
              hieuYccd: String(u?.spec?.hieuYccd || '').trim(),
              vandungYccd: String(u?.spec?.vandungYccd || '').trim(),
              vandungCaoYccd: String(u?.spec?.vandungCaoYccd || '').trim(),
              bietQuestionCodes: String(u?.spec?.bietQuestionCodes || '').trim(),
              hieuQuestionCodes: String(u?.spec?.hieuQuestionCodes || '').trim(),
              vandungQuestionCodes: String(u?.spec?.vandungQuestionCodes || '').trim(),
              vandungCaoQuestionCodes: String(u?.spec?.vandungCaoQuestionCodes || '').trim(),
              competencyCodes: String(u?.spec?.competencyCodes || '').trim(),
            },
          }));
          return {
            id: chId,
            orderNumber: cIdx + 1,
            chapterName: String(ch?.chapterName || `Chủ đề ${cIdx + 1}`).trim(),
            units,
          };
        })
      : createStarterMatrix7991Template({
          subject,
          grade,
          examType,
          promptText: raw.promptText,
          targetRatios,
        }).chapters;

  const doc: Matrix7991Document = {
    ...(raw.id ? { id: String(raw.id) } : {}),
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : `Khung ma trận & Bản đặc tả ${examType} môn ${subject} ${grade}`,
    subject,
    grade,
    examType,
    durationMinutes: nonNegInt(raw.durationMinutes) || fallbackProfile.defaultDurationMinutes,
    bookSeries:
      typeof raw.bookSeries === 'string' && raw.bookSeries.trim()
        ? raw.bookSeries.trim()
        : DEFAULT_BOOK_SERIES_KNTT,
    promptText: typeof raw.promptText === 'string' ? raw.promptText : '',
    targetRatios,
    enabledFormats,
    pointsConfig,
    chapters,
    notes:
      typeof raw.notes === 'string' && raw.notes.trim()
        ? raw.notes.trim()
        : targetRatios.vandungCao > 0
        ? 'Ma trận 4 mức độ nhận thức (Biết – Hiểu – Vận dụng – Vận dụng cao) · CT GDPT 2018 (SGK Kết nối tri thức).'
        : 'Theo Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024: Tỉ lệ nhận thức Biết - Hiểu - Vận dụng.',
    ...(raw.modelUsed ? { modelUsed: raw.modelUsed } : {}),
    ...(raw.createdAt ? { createdAt: raw.createdAt } : {}),
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };

  return syncMatrix7991QuestionCodes(doc);
}

function sumCognitive4(c: MatrixCognitiveCounts): number {
  return (
    Math.max(0, Math.round(c.biet || 0)) +
    Math.max(0, Math.round(c.hieu || 0)) +
    Math.max(0, Math.round(c.vandung || 0)) +
    Math.max(0, Math.round(c.vandungCao || 0))
  );
}

/**
 * Cân chỉnh lại số câu từng dạng thức (TN, ĐS, TLN, TL) trong Ma trận để khớp 100%
 * yêu cầu cụ thể do giáo viên mô tả hoặc thiết lập trên thanh công cụ.
 */
export function reconcileMatrixRequestedCounts(
  rawDoc: Matrix7991Document,
  requestedCounts: ExtractedMatrixPromptCounts,
  overrideEnabledFormats?: Partial<Matrix7991EnabledFormats>,
  overridePointsConfig?: Partial<Matrix7991PointsConfig>
): Matrix7991Document {
  const doc: Matrix7991Document = {
    ...rawDoc,
    enabledFormats: {
      mc:
        typeof overrideEnabledFormats?.mc === 'boolean'
          ? overrideEnabledFormats.mc
          : rawDoc.enabledFormats.mc,
      tf:
        typeof overrideEnabledFormats?.tf === 'boolean'
          ? overrideEnabledFormats.tf
          : rawDoc.enabledFormats.tf,
      sa:
        typeof overrideEnabledFormats?.sa === 'boolean'
          ? overrideEnabledFormats.sa
          : rawDoc.enabledFormats.sa,
      es:
        typeof overrideEnabledFormats?.es === 'boolean'
          ? overrideEnabledFormats.es
          : rawDoc.enabledFormats.es,
    },
    pointsConfig: {
      mcPerItem:
        overridePointsConfig?.mcPerItem ?? rawDoc.pointsConfig.mcPerItem,
      tfPerCommand:
        overridePointsConfig?.tfPerCommand ?? rawDoc.pointsConfig.tfPerCommand,
      saPerItem:
        overridePointsConfig?.saPerItem ?? rawDoc.pointsConfig.saPerItem,
      esTotalTarget:
        overridePointsConfig?.esTotalTarget ?? rawDoc.pointsConfig.esTotalTarget,
    },
    chapters: rawDoc.chapters.map((ch) => ({
      ...ch,
      units: ch.units.map((u) => ({
        ...u,
        mc: { ...u.mc },
        tf: { ...u.tf },
        sa: { ...u.sa },
        es: { ...u.es },
        ...(u.esPoints ? { esPoints: { ...u.esPoints } } : {}),
        spec: { ...u.spec },
      })),
    })),
  };

  if (requestedCounts.mc !== undefined) {
    doc.enabledFormats.mc = Math.max(0, Math.round(requestedCounts.mc)) > 0;
  }
  if (requestedCounts.tf !== undefined) {
    doc.enabledFormats.tf = Math.max(0, Math.round(requestedCounts.tf)) > 0;
  }
  if (requestedCounts.sa !== undefined) {
    doc.enabledFormats.sa = Math.max(0, Math.round(requestedCounts.sa)) > 0;
  }
  if (requestedCounts.es !== undefined) {
    doc.enabledFormats.es = Math.max(0, Math.round(requestedCounts.es)) > 0;
  }

  const units = doc.chapters.flatMap((ch) => ch.units);
  if (units.length === 0) return syncMatrix7991QuestionCodes(doc);

  const includeVdc = doc.targetRatios.vandungCao > 0;
  const zeroRow = (): MatrixCognitiveCounts => ({
    biet: 0,
    hieu: 0,
    vandung: 0,
    vandungCao: 0,
  });

  if (!doc.enabledFormats.mc) units.forEach((u) => (u.mc = zeroRow()));
  if (!doc.enabledFormats.tf) units.forEach((u) => (u.tf = zeroRow()));
  if (!doc.enabledFormats.sa) units.forEach((u) => (u.sa = zeroRow()));
  if (!doc.enabledFormats.es) {
    units.forEach((u) => {
      u.es = zeroRow();
      delete u.esPoints;
    });
  }

  const ratioWeights: MatrixCognitiveCounts = {
    biet: Math.max(0, Number(doc.targetRatios?.biet) || 0),
    hieu: Math.max(0, Number(doc.targetRatios?.hieu) || 0),
    vandung: Math.max(0, Number(doc.targetRatios?.vandung) || 0),
    vandungCao: includeVdc ? Math.max(0, Number(doc.targetRatios?.vandungCao) || 0) : 0,
  };
  const ratioSum =
    ratioWeights.biet + ratioWeights.hieu + ratioWeights.vandung + ratioWeights.vandungCao;
  const activeRatioWeights: MatrixCognitiveCounts =
    ratioSum > 0
      ? ratioWeights
      : { biet: 40, hieu: 30, vandung: 20, vandungCao: includeVdc ? 10 : 0 };
  const activeRatioSum =
    activeRatioWeights.biet +
    activeRatioWeights.hieu +
    activeRatioWeights.vandung +
    activeRatioWeights.vandungCao || 100;
  const activeLevelOrder: MatrixCognitiveLevelKey[] = includeVdc
    ? ['biet', 'hieu', 'vandung', 'vandungCao']
    : ['biet', 'hieu', 'vandung'];

  const pickLevelByRatioDeficit = (
    fmt: 'mc' | 'tf' | 'sa' | 'es'
  ): MatrixCognitiveLevelKey => {
    const totals = units.reduce(
      (acc, u) => ({
        biet: acc.biet + u[fmt].biet,
        hieu: acc.hieu + u[fmt].hieu,
        vandung: acc.vandung + u[fmt].vandung,
        vandungCao: acc.vandungCao + u[fmt].vandungCao,
      }),
      { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 }
    );
    const totalAfter =
      totals.biet + totals.hieu + totals.vandung + totals.vandungCao + 1;
    let bestLv: MatrixCognitiveLevelKey = activeLevelOrder[0];
    let bestDeficit = -Infinity;
    for (const lv of activeLevelOrder) {
      if (activeRatioWeights[lv] <= 0) continue;
      const targetCnt = (totalAfter * activeRatioWeights[lv]) / activeRatioSum;
      const deficit = targetCnt - totals[lv];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestLv = lv;
      }
    }
    return bestLv;
  };

  const pickShrinkLevelForRow = (
    fmt: 'mc' | 'tf' | 'sa' | 'es',
    row: MatrixCognitiveCounts
  ): MatrixCognitiveLevelKey | null => {
    const totals = units.reduce(
      (acc, u) => ({
        biet: acc.biet + u[fmt].biet,
        hieu: acc.hieu + u[fmt].hieu,
        vandung: acc.vandung + u[fmt].vandung,
        vandungCao: acc.vandungCao + u[fmt].vandungCao,
      }),
      { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 }
    );
    const totalCur = totals.biet + totals.hieu + totals.vandung + totals.vandungCao;
    let bestLv: MatrixCognitiveLevelKey | null = null;
    let bestSurplus = -Infinity;
    const shrinkCandidateOrder: MatrixCognitiveLevelKey[] = [
      'vandungCao',
      'vandung',
      'hieu',
      'biet',
    ];
    for (const lv of shrinkCandidateOrder) {
      if (row[lv] <= 0) continue;
      const targetCnt = (totalCur * activeRatioWeights[lv]) / activeRatioSum;
      const surplus = totals[lv] - targetCnt;
      if (surplus > bestSurplus) {
        bestSurplus = surplus;
        bestLv = lv;
      }
    }
    return bestLv;
  };

  const adjustSimpleFormat = (
    fmt: 'mc' | 'sa' | 'es',
    targetTotal: number
  ) => {
    const cleanTarget = Math.max(0, Math.round(targetTotal));
    let current = units.reduce((sum, u) => sum + sumCognitive4(u[fmt]), 0);
    if (current === cleanTarget) return;

    if (fmt === 'es' && doc.subject !== 'Ngữ văn') {
      units.forEach((u) => delete u.esPoints);
    }

    if (current > cleanTarget) {
      while (current > cleanTarget) {
        let bestIdx = -1;
        let maxCnt = 0;
        for (let i = units.length - 1; i >= 0; i -= 1) {
          const c = sumCognitive4(units[i][fmt]);
          if (c > maxCnt) {
            maxCnt = c;
            bestIdx = i;
          }
        }
        if (bestIdx < 0 || maxCnt <= 0) break;
        const row = units[bestIdx][fmt];
        const lv = pickShrinkLevelForRow(fmt, row);
        if (!lv) break;
        row[lv] -= 1;
        current -= 1;
      }
      return;
    }

    let idxCursor = 0;
    while (current < cleanTarget) {
      const unitIdx =
        fmt === 'mc'
          ? idxCursor % units.length
          : units.length - 1 - (idxCursor % units.length);
      const row = units[unitIdx][fmt];
      const nextLv = pickLevelByRatioDeficit(fmt);
      row[nextLv] += 1;
      idxCursor += 1;
      current += 1;
    }
  };

  if (requestedCounts.mc !== undefined && doc.enabledFormats.mc) {
    adjustSimpleFormat('mc', requestedCounts.mc);
  }
  if (requestedCounts.tf !== undefined && doc.enabledFormats.tf) {
    const targetCmds = Math.max(0, Math.round(requestedCounts.tf)) * 4;
    let currentCmds = units.reduce((s, u) => s + sumCognitive4(u.tf), 0);
    while (currentCmds > targetCmds) {
      let bestIdx = -1;
      let maxCnt = 0;
      for (let i = units.length - 1; i >= 0; i -= 1) {
        const c = sumCognitive4(units[i].tf);
        if (c > maxCnt) {
          maxCnt = c;
          bestIdx = i;
        }
      }
      if (bestIdx < 0 || maxCnt <= 0) break;
      const t = units[bestIdx].tf;
      const lv = pickShrinkLevelForRow('tf', t);
      if (!lv) break;
      t[lv] -= 1;
      currentCmds -= 1;
    }

    while (currentCmds < targetCmds) {
      let bestIdx = 0;
      let minCnt = Infinity;
      for (let i = 0; i < units.length; i += 1) {
        const c = sumCognitive4(units[i].tf);
        if (c < minCnt) {
          minCnt = c;
          bestIdx = i;
        }
      }
      const addCount = Math.min(4, targetCmds - currentCmds);
      for (let k = 0; k < addCount; k += 1) {
        const lv = pickLevelByRatioDeficit('tf');
        units[bestIdx].tf[lv] += 1;
        currentCmds += 1;
      }
    }
  }
  if (requestedCounts.sa !== undefined && doc.enabledFormats.sa) {
    adjustSimpleFormat('sa', requestedCounts.sa);
  }
  if (requestedCounts.es !== undefined && doc.enabledFormats.es) {
    adjustSimpleFormat('es', requestedCounts.es);
  }

  if (!overridePointsConfig) {
    const curMc = doc.enabledFormats.mc
      ? units.reduce((s, u) => s + sumCognitive4(u.mc), 0)
      : 0;
    const curTfQ = doc.enabledFormats.tf
      ? Math.round(units.reduce((s, u) => s + sumCognitive4(u.tf), 0) / 4)
      : 0;
    const curSa = doc.enabledFormats.sa
      ? units.reduce((s, u) => s + sumCognitive4(u.sa), 0)
      : 0;
    const curEs = doc.enabledFormats.es
      ? units.reduce((s, u) => s + sumCognitive4(u.es), 0)
      : 0;
    const hasRequestedCounts =
      requestedCounts.mc !== undefined ||
      requestedCounts.tf !== undefined ||
      requestedCounts.sa !== undefined ||
      requestedCounts.es !== undefined;
    if (hasRequestedCounts) {
      doc.pointsConfig = inferPointsConfigForRequestedCounts(
        { mc: curMc, tf: curTfQ, sa: curSa, es: curEs },
        doc.pointsConfig
      );
    }
  }

  return syncMatrix7991QuestionCodes(doc);
}

/**
 * Tự động cân chỉnh lại phân bố mức độ nhận thức (Biết – Hiểu – Vận dụng – Vận dụng cao)
 * theo thứ tự độ khó tăng dần (TNKQ -> Đúng/Sai -> Trả lời ngắn -> Tự luận)
 * để tổng số câu và tổng điểm khớp sát nhất với tỷ lệ % giáo viên đã chọn (VD: 40-30-20-10).
 */
export function rebalanceMatrixToTargetRatios(
  rawDoc: Matrix7991Document,
  overrideRatios?: Partial<MatrixRatioTarget>
): Matrix7991Document {
  const ratioDraft: MatrixRatioTarget = {
    biet:
      overrideRatios?.biet !== undefined
        ? nonNegInt(overrideRatios.biet)
        : nonNegInt(rawDoc.targetRatios?.biet),
    hieu:
      overrideRatios?.hieu !== undefined
        ? nonNegInt(overrideRatios.hieu)
        : nonNegInt(rawDoc.targetRatios?.hieu),
    vandung:
      overrideRatios?.vandung !== undefined
        ? nonNegInt(overrideRatios.vandung)
        : nonNegInt(rawDoc.targetRatios?.vandung),
    vandungCao:
      overrideRatios?.vandungCao !== undefined
        ? nonNegInt(overrideRatios.vandungCao)
        : nonNegInt(rawDoc.targetRatios?.vandungCao),
  };
  const ratioSum =
    ratioDraft.biet + ratioDraft.hieu + ratioDraft.vandung + ratioDraft.vandungCao;
  if (ratioSum <= 0) return syncMatrix7991QuestionCodes(rawDoc);

  const doc: Matrix7991Document = {
    ...rawDoc,
    targetRatios: ratioDraft,
    chapters: rawDoc.chapters.map((ch) => ({
      ...ch,
      units: ch.units.map((u) => ({
        ...u,
        mc: { ...u.mc },
        tf: { ...u.tf },
        sa: { ...u.sa },
        es: { ...u.es },
        ...(u.esPoints ? { esPoints: { ...u.esPoints } } : {}),
        spec: { ...u.spec },
      })),
    })),
  };

  const units = doc.chapters.flatMap((ch) => ch.units);
  if (units.length === 0) return syncMatrix7991QuestionCodes(doc);

  const zeroRow = (): MatrixCognitiveCounts => ({
    biet: 0,
    hieu: 0,
    vandung: 0,
    vandungCao: 0,
  });
  if (!doc.enabledFormats.mc) units.forEach((u) => (u.mc = zeroRow()));
  if (!doc.enabledFormats.tf) units.forEach((u) => (u.tf = zeroRow()));
  if (!doc.enabledFormats.sa) units.forEach((u) => (u.sa = zeroRow()));
  if (!doc.enabledFormats.es) {
    units.forEach((u) => {
      u.es = zeroRow();
      delete u.esPoints;
    });
  }

  const mcUnitCounts = units.map((u) => (doc.enabledFormats.mc ? sumCognitive4(u.mc) : 0));
  const tfUnitCounts = units.map((u) => (doc.enabledFormats.tf ? sumCognitive4(u.tf) : 0));
  const saUnitCounts = units.map((u) => (doc.enabledFormats.sa ? sumCognitive4(u.sa) : 0));
  const esUnitCounts = units.map((u) => (doc.enabledFormats.es ? sumCognitive4(u.es) : 0));

  const totalMc = mcUnitCounts.reduce((a, b) => a + b, 0);
  const totalTf = tfUnitCounts.reduce((a, b) => a + b, 0);
  const totalSa = saUnitCounts.reduce((a, b) => a + b, 0);
  const totalEs = esUnitCounts.reduce((a, b) => a + b, 0);

  const levelKeys: MatrixCognitiveLevelKey[] = ['biet', 'hieu', 'vandung', 'vandungCao'];
  const allocateQuarterPoints = (
    totalQuarterSteps: number,
    weights: MatrixRatioTarget
  ): MatrixCognitiveCounts => {
    const wSum = weights.biet + weights.hieu + weights.vandung + weights.vandungCao || 1;
    const raw = levelKeys.map((k) => {
      const exact = (totalQuarterSteps * weights[k]) / wSum;
      const floored = Math.floor(exact);
      return { k, floored, rem: exact - floored, active: weights[k] > 0 };
    });
    let rem = totalQuarterSteps - raw.reduce((s, r) => s + r.floored, 0);
    const out: MatrixCognitiveCounts = { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };
    raw.forEach((r) => {
      out[r.k] = r.floored;
    });
    raw.sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < raw.length && rem > 0; i += 1) {
      if (!raw[i].active) continue;
      out[raw[i].k] += 1;
      rem -= 1;
    }
    return out;
  };

  // Trường hợp 100% Tự luận (Ngữ văn / Tự luận riêng): phân bổ điểm 0.25đ trên esPoints giữ nguyên trọng số từng phần
  if (totalMc === 0 && totalTf === 0 && totalSa === 0 && totalEs > 0) {
    const currentTotals = computeMatrix7991Totals(doc);
    const targetEsTotal =
      currentTotals.grandTotalPoints > 0
        ? currentTotals.grandTotalPoints
        : doc.pointsConfig.esTotalTarget > 0
        ? doc.pointsConfig.esTotalTarget
        : totalEs;
    const totalQuarters = Math.max(1, Math.round(targetEsTotal * 4));
    const qLevels = allocateQuarterPoints(totalQuarters, ratioDraft);

    const existingUnitQuarters = units.map((u, idx) => {
      if (esUnitCounts[idx] <= 0) return 0;
      const stat = currentTotals.unitStatsById[u.id]?.unitTotalPoints || 0;
      return stat > 0 ? Math.max(1, Math.round(stat * 4)) : 0;
    });
    const sumUnitQ = existingUnitQuarters.reduce((a, b) => a + b, 0);
    const unitQuarterBudgets =
      sumUnitQ === totalQuarters
        ? existingUnitQuarters
        : (() => {
            const totalEsSafe = Math.max(1, totalEs);
            const rawQ = esUnitCounts.map((c) => {
              const exact = (c / totalEsSafe) * totalQuarters;
              return { c, f: Math.floor(exact), rem: exact - Math.floor(exact) };
            });
            let leftQ = totalQuarters - rawQ.reduce((s, r) => s + r.f, 0);
            const res = rawQ.map((r) => r.f);
            rawQ
              .map((r, idx) => ({ idx, rem: r.rem, active: r.c > 0 }))
              .sort((a, b) => b.rem - a.rem)
              .forEach((x) => {
                if (leftQ > 0 && x.active) {
                  res[x.idx] += 1;
                  leftQ -= 1;
                }
              });
            return res;
          })();

    const distributedQ = allocateMarginals(unitQuarterBudgets, qLevels);
    units.forEach((u, idx) => {
      if (esUnitCounts[idx] <= 0) {
        delete u.esPoints;
        return;
      }
      const q = distributedQ[idx];
      u.esPoints = {
        biet: round2(q.biet * 0.25),
        hieu: round2(q.hieu * 0.25),
        vandung: round2(q.vandung * 0.25),
        vandungCao: round2(q.vandungCao * 0.25),
      };
    });
    return syncMatrix7991QuestionCodes(doc);
  }

  // Trường hợp tổ hợp Trắc nghiệm / Tự luận
  units.forEach((u) => delete u.esPoints);

  const mcPer = doc.pointsConfig.mcPerItem > 0 ? doc.pointsConfig.mcPerItem : 0.25;
  const tfPer = doc.pointsConfig.tfPerCommand > 0 ? doc.pointsConfig.tfPerCommand : 0.25;
  const saPer = doc.pointsConfig.saPerItem > 0 ? doc.pointsConfig.saPerItem : 0.5;
  const esTotalPts =
    totalEs > 0
      ? doc.pointsConfig.esTotalTarget > 0
        ? doc.pointsConfig.esTotalTarget
        : totalEs
      : 0;
  const esPer = totalEs > 0 ? esTotalPts / totalEs : 0;

  type FmtKey = 'mc' | 'tf' | 'sa' | 'es';
  const atoms: Array<{ fmt: FmtKey; w: number }> = [];
  for (let i = 0; i < totalMc; i += 1) atoms.push({ fmt: 'mc', w: mcPer });
  for (let i = 0; i < totalTf; i += 1) atoms.push({ fmt: 'tf', w: tfPer });
  for (let i = 0; i < totalSa; i += 1) atoms.push({ fmt: 'sa', w: saPer });
  for (let i = 0; i < totalEs; i += 1) atoms.push({ fmt: 'es', w: esPer });

  const M = atoms.length;
  if (M === 0) return syncMatrix7991QuestionCodes(doc);

  const prefix = new Array<number>(M + 1).fill(0);
  for (let i = 0; i < M; i += 1) {
    prefix[i + 1] = prefix[i] + atoms[i].w;
  }
  const totalWeight = prefix[M];
  if (totalWeight <= 0) return syncMatrix7991QuestionCodes(doc);

  const targets = [
    (totalWeight * ratioDraft.biet) / ratioSum,
    (totalWeight * ratioDraft.hieu) / ratioSum,
    (totalWeight * ratioDraft.vandung) / ratioSum,
    (totalWeight * ratioDraft.vandungCao) / ratioSum,
  ];
  const activeCount = targets.filter((t) => t > 0).length;

  let bestScore = Infinity;
  let bestB1 = 0;
  let bestB2 = 0;
  let bestB3 = M;

  for (let b2 = 0; b2 <= M; b2 += 1) {
    // Tìm b1 tốt nhất trong [0..b2]
    let localBestLeftScore = Infinity;
    let localB1 = 0;
    const b1Start = targets[0] === 0 ? 0 : 0;
    const b1End = targets[0] === 0 ? 0 : targets[1] === 0 ? b2 : b2;
    for (let b1 = b1Start; b1 <= b1End; b1 += 1) {
      if (targets[1] === 0 && b1 !== b2) continue;
      const act0 = prefix[b1];
      const act1 = prefix[b2] - prefix[b1];
      let pen = 0;
      if (M >= activeCount) {
        if (targets[0] > 0 && b1 === 0) pen += 0.35;
        if (targets[1] > 0 && b1 === b2) pen += 0.35;
      }
      const s = Math.abs(act0 - targets[0]) + Math.abs(act1 - targets[1]) + pen;
      if (s < localBestLeftScore) {
        localBestLeftScore = s;
        localB1 = b1;
      }
    }

    // Tìm b3 tốt nhất trong [b2..M]
    let localBestRightScore = Infinity;
    let localB3 = b2;
    const b3Start = targets[2] === 0 ? b2 : b2;
    const b3End = targets[3] === 0 ? M : M;
    for (let b3 = b3Start; b3 <= b3End; b3 += 1) {
      if (targets[2] === 0 && b3 !== b2) continue;
      if (targets[3] === 0 && b3 !== M) continue;
      const act2 = prefix[b3] - prefix[b2];
      const act3 = prefix[M] - prefix[b3];
      let pen = 0;
      if (M >= activeCount) {
        if (targets[2] > 0 && b3 === b2) pen += 0.35;
        if (targets[3] > 0 && b3 === M) pen += 0.35;
      }
      const s = Math.abs(act2 - targets[2]) + Math.abs(act3 - targets[3]) + pen;
      if (s < localBestRightScore) {
        localBestRightScore = s;
        localB3 = b3;
      }
    }

    const totalScore = localBestLeftScore + localBestRightScore;
    if (totalScore < bestScore) {
      bestScore = totalScore;
      bestB1 = localB1;
      bestB2 = b2;
      bestB3 = localB3;
    }
  }

  const fmtLevelTotals: Record<FmtKey, MatrixCognitiveCounts> = {
    mc: zeroRow(),
    tf: zeroRow(),
    sa: zeroRow(),
    es: zeroRow(),
  };

  for (let i = 0; i < M; i += 1) {
    const lv: MatrixCognitiveLevelKey =
      i < bestB1
        ? 'biet'
        : i < bestB2
        ? 'hieu'
        : i < bestB3
        ? 'vandung'
        : 'vandungCao';
    fmtLevelTotals[atoms[i].fmt][lv] += 1;
  }

  // Nếu phần Tự luận có đơn vị điểm thô (VD 1.0đ hoặc 1.5đ) gây sai số lớn (VD tỷ lệ lẻ 5%), phân rã esPoints bước 0.25đ
  const actualPtsAfterCut = [
    prefix[bestB1],
    prefix[bestB2] - prefix[bestB1],
    prefix[bestB3] - prefix[bestB2],
    prefix[M] - prefix[bestB3],
  ];
  const rawAbsErr = actualPtsAfterCut.reduce(
    (s, p, idx) => s + Math.abs(p - targets[idx]),
    0
  );
  let useFineEsSplit = false;
  let fineEsQuarterLevels: MatrixCognitiveCounts | null = null;
  if (totalEs > 0 && esTotalPts > 0 && rawAbsErr > 0.35) {
    const objActPts = [0, 0, 0, 0];
    for (let i = 0; i < M - totalEs; i += 1) {
      const lvIdx = i < bestB1 ? 0 : i < bestB2 ? 1 : i < bestB3 ? 2 : 3;
      objActPts[lvIdx] += atoms[i].w;
    }
    const remEsDesired = [
      Math.max(0, targets[0] - objActPts[0]),
      Math.max(0, targets[1] - objActPts[1]),
      Math.max(0, targets[2] - objActPts[2]),
      Math.max(0, targets[3] - objActPts[3]),
    ];
    const esQuarters = Math.max(1, Math.round(esTotalPts * 4));
    fineEsQuarterLevels = allocateQuarterPoints(esQuarters, {
      biet: Math.round(remEsDesired[0] * 100),
      hieu: Math.round(remEsDesired[1] * 100),
      vandung: Math.round(remEsDesired[2] * 100),
      vandungCao: Math.round(remEsDesired[3] * 100),
    });
    useFineEsSplit = true;
  }

  const mcUnits = allocateMarginals(mcUnitCounts, fmtLevelTotals.mc);
  const tfUnits = allocateMarginals(tfUnitCounts, fmtLevelTotals.tf);
  const saUnits = allocateMarginals(saUnitCounts, fmtLevelTotals.sa);
  const esUnits = allocateMarginals(esUnitCounts, fmtLevelTotals.es);

  let esUnitQuarters: MatrixCognitiveCounts[] | null = null;
  if (useFineEsSplit && fineEsQuarterLevels) {
    const esTotalQ =
      fineEsQuarterLevels.biet +
      fineEsQuarterLevels.hieu +
      fineEsQuarterLevels.vandung +
      fineEsQuarterLevels.vandungCao;
    const perUnitQRaw = esUnitCounts.map((c) => {
      const exact = totalEs > 0 ? (c / totalEs) * esTotalQ : 0;
      return { c, f: Math.floor(exact), rem: exact - Math.floor(exact) };
    });
    let leftQ = esTotalQ - perUnitQRaw.reduce((s, r) => s + r.f, 0);
    const budgets = perUnitQRaw.map((r) => r.f);
    perUnitQRaw
      .map((r, idx) => ({ idx, rem: r.rem, active: r.c > 0 }))
      .sort((a, b) => b.rem - a.rem)
      .forEach((x) => {
        if (leftQ > 0 && x.active) {
          budgets[x.idx] += 1;
          leftQ -= 1;
        }
      });
    esUnitQuarters = allocateMarginals(budgets, fineEsQuarterLevels);
  }

  units.forEach((u, idx) => {
    u.mc = mcUnits[idx];
    u.tf = tfUnits[idx];
    u.sa = saUnits[idx];
    u.es = esUnits[idx];
    if (esUnitQuarters && esUnitCounts[idx] > 0) {
      const q = esUnitQuarters[idx];
      u.esPoints = {
        biet: round2(q.biet * 0.25),
        hieu: round2(q.hieu * 0.25),
        vandung: round2(q.vandung * 0.25),
        vandungCao: round2(q.vandungCao * 0.25),
      };
    } else {
      delete u.esPoints;
    }
  });

  return syncMatrix7991QuestionCodes(doc);
}

export const PREFILLED_MATRIX_7991_STORAGE_KEY = 'exam_system_prefilled_matrix_7991_v1';

export interface MatrixQuestionSpecSlot {
  code: string;
  questionNumber: number;
  cognitiveLevel: CognitiveLevel;
  points: number;
  chapterName: string;
  unitName: string;
  yccd: string;
  tfLevelBreakdown?: string;
}

export interface SerializedMatrix7991SectionPlan {
  part: QuestionPart;
  count: number;
  points_per_question: number;
  level_slots: CognitiveLevel[];
  section_instruction: string;
  question_slots?: MatrixQuestionSpecSlot[];
}

export interface SerializedMatrix7991BridgePayload {
  matrixId?: string;
  subject: ExamSubject;
  grade: number;
  examTitle: string;
  examDescription: string;
  promptText: string;
  extractedMatrixText: string;
  matrixSummary: string;
  exactPlan: {
    title: string;
    description: string;
    matrix_summary: string;
    sections: SerializedMatrix7991SectionPlan[];
  };
}

/**
 * Chuyển đổi Ma trận & Bản đặc tả (3 mức CV 7991 hoặc 4 mức có Vận dụng cao) sang dữ liệu tạo đề 1-1 cho /admin/exams/create.
 */
export function serializeMatrix7991ForExamCreation(
  rawDoc: Matrix7991Document
): SerializedMatrix7991BridgePayload {
  const doc = syncMatrix7991QuestionCodes(rawDoc);
  const includeVdc = isMatrixVandungCaoActive(doc);
  const totals = computeMatrix7991Totals(doc);
  const meta = getSubjectMetadata(doc.subject);

  const mcSlots: CognitiveLevel[] = [];
  const tfSlots: CognitiveLevel[] = [];
  const saSlots: CognitiveLevel[] = [];
  const esSlots: CognitiveLevel[] = [];

  const mcQuestionSlots: MatrixQuestionSpecSlot[] = [];
  const tfCommandItems: Array<{
    level: CognitiveLevel;
    levelLabel: string;
    chapterName: string;
    unitName: string;
    yccd: string;
  }> = [];
  const saQuestionSlots: MatrixQuestionSpecSlot[] = [];
  const esQuestionSlots: MatrixQuestionSpecSlot[] = [];

  const mcInstructions: string[] = [];
  const tfInstructions: string[] = [];
  const saInstructions: string[] = [];
  const esInstructions: string[] = [];
  const fullSpecLines: string[] = [];

  const splitEssayPoints = (totalPts: number, count: number): number[] => {
    if (count <= 0) return [];
    if (count === 1) return [round2(totalPts)];
    const step = 0.25;
    const rawUnit = Math.floor((totalPts / count) / step) * step;
    const out: number[] = [];
    let rem = round2(totalPts);
    for (let i = 0; i < count; i += 1) {
      if (i === count - 1) {
        out.push(Math.max(0, round2(rem)));
      } else {
        const val = Math.min(rem, Math.max(step, round2(rawUnit)));
        out.push(val);
        rem = round2(rem - val);
      }
    }
    return out;
  };

  const formatUnitSpecYccd = (u: Matrix7991UnitRow, c: MatrixCognitiveCounts): string =>
    [
      c.biet ? u.spec.bietYccd : '',
      c.hieu ? u.spec.hieuYccd : '',
      c.vandung ? u.spec.vandungYccd : '',
      includeVdc && c.vandungCao ? u.spec.vandungCaoYccd : '',
    ]
      .filter(Boolean)
      .join(' | ');

  const formatLevelCountsDesc = (c: MatrixCognitiveCounts): string =>
    includeVdc
      ? `Biết=${c.biet}, Hiểu=${c.hieu}, Vận dụng=${c.vandung}, Vận dụng cao=${c.vandungCao}`
      : `Biết=${c.biet}, Hiểu=${c.hieu}, Vận dụng=${c.vandung}`;

  for (const ch of doc.chapters) {
    fullSpecLines.push(`\n### ${ch.orderNumber}. ${ch.chapterName}`);
    for (const u of ch.units) {
      const uStat = totals.unitStatsById[u.id];
      fullSpecLines.push(`- Đơn vị KT: ${u.unitName} (${formatVnNumber(uStat?.unitTotalPoints || 0)} điểm)`);
      if (u.spec.bietYccd) fullSpecLines.push(`  + Biết: ${u.spec.bietYccd} [${u.spec.bietQuestionCodes}]`);
      if (u.spec.hieuYccd) fullSpecLines.push(`  + Hiểu: ${u.spec.hieuYccd} [${u.spec.hieuQuestionCodes}]`);
      if (u.spec.vandungYccd) fullSpecLines.push(`  + Vận dụng: ${u.spec.vandungYccd} [${u.spec.vandungQuestionCodes}]`);
      if (includeVdc && u.spec.vandungCaoYccd) {
        fullSpecLines.push(
          `  + Vận dụng cao: ${u.spec.vandungCaoYccd} [${u.spec.vandungCaoQuestionCodes}]`
        );
      }

      const pushStandardSlots = (
        targetArr: MatrixQuestionSpecSlot[],
        targetLevels: CognitiveLevel[],
        prefix: string,
        counts: MatrixCognitiveCounts,
        pts: number
      ) => {
        const pushLvl = (lvlCount: number, cog: CognitiveLevel, yccd: string) => {
          for (let i = 0; i < lvlCount; i += 1) {
            targetLevels.push(cog);
            const qNum = targetArr.length + 1;
            targetArr.push({
              code: `${prefix}${qNum}`,
              questionNumber: qNum,
              cognitiveLevel: cog,
              points: pts,
              chapterName: ch.chapterName,
              unitName: u.unitName,
              yccd: yccd || u.unitName,
            });
          }
        };
        pushLvl(counts.biet, 'NB', u.spec.bietYccd);
        pushLvl(counts.hieu, 'TH', u.spec.hieuYccd);
        pushLvl(counts.vandung, 'VD', u.spec.vandungYccd);
        if (includeVdc) {
          pushLvl(counts.vandungCao, 'VDC', u.spec.vandungCaoYccd || u.spec.vandungYccd);
        }
      };

      if (doc.enabledFormats.mc) {
        pushStandardSlots(mcQuestionSlots, mcSlots, 'TN', u.mc, doc.pointsConfig.mcPerItem);
        const tot =
          u.mc.biet + u.mc.hieu + u.mc.vandung + (includeVdc ? u.mc.vandungCao : 0);
        if (tot > 0) {
          mcInstructions.push(
            `- ${u.unitName}: ${tot} câu (${formatLevelCountsDesc(u.mc)}) · YCCĐ: ${formatUnitSpecYccd(u, u.mc)}`
          );
        }
      }

      if (doc.enabledFormats.tf) {
        const tfSeq = buildUnitTfCommandSequence(u.tf, includeVdc);
        const totCmds = tfSeq.length;
        if (totCmds > 0) {
          const vdcTf = includeVdc ? u.tf.vandungCao : 0;
          const avgWeight: CognitiveLevel =
            vdcTf >= 2 ? 'VDC' : u.tf.vandung >= 1 ? 'VD' : u.tf.hieu >= 2 ? 'TH' : 'NB';
          const approxQ = Math.max(1, Math.round(totCmds / 4));
          for (let i = 0; i < approxQ; i += 1) tfSlots.push(avgWeight);
          for (const cmd of tfSeq) {
            const yccd =
              cmd.level === 'NB'
                ? u.spec.bietYccd
                : cmd.level === 'TH'
                ? u.spec.hieuYccd
                : cmd.level === 'VD'
                ? u.spec.vandungYccd
                : u.spec.vandungCaoYccd || u.spec.vandungYccd;
            tfCommandItems.push({
              level: cmd.level,
              levelLabel: cmd.levelLabel,
              chapterName: ch.chapterName,
              unitName: u.unitName,
              yccd: yccd || u.unitName,
            });
          }
          tfInstructions.push(
            `- ${u.unitName}: phân bổ ${totCmds} ý/lệnh Đúng-Sai (${formatLevelCountsDesc(u.tf)}) · YCCĐ: ${formatUnitSpecYccd(u, u.tf)}`
          );
        }
      }

      if (doc.enabledFormats.sa) {
        pushStandardSlots(saQuestionSlots, saSlots, 'TLN', u.sa, doc.pointsConfig.saPerItem);
        const tot =
          u.sa.biet + u.sa.hieu + u.sa.vandung + (includeVdc ? u.sa.vandungCao : 0);
        if (tot > 0) {
          saInstructions.push(
            `- ${u.unitName}: ${tot} câu (${formatLevelCountsDesc(u.sa)}) · YCCĐ: ${formatUnitSpecYccd(u, u.sa)}`
          );
        }
      }

      if (doc.enabledFormats.es) {
        const lvlPts = uStat?.esPointsByLevel || { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };
        const tot =
          u.es.biet + u.es.hieu + u.es.vandung + (includeVdc ? u.es.vandungCao : 0);
        const unitEsPts = round2(
          lvlPts.biet +
            lvlPts.hieu +
            lvlPts.vandung +
            (includeVdc ? lvlPts.vandungCao : 0)
        );
        const surplusFromZeroCounts = round2(
          (u.es.biet === 0 ? lvlPts.biet : 0) +
            (u.es.hieu === 0 ? lvlPts.hieu : 0) +
            (u.es.vandung === 0 ? lvlPts.vandung : 0) +
            (!includeVdc || u.es.vandungCao === 0 ? lvlPts.vandungCao : 0)
        );
        const combinedUnitYccd = [
          lvlPts.biet > 0 || u.es.biet > 0 ? u.spec.bietYccd : '',
          lvlPts.hieu > 0 || u.es.hieu > 0 ? u.spec.hieuYccd : '',
          lvlPts.vandung > 0 || u.es.vandung > 0 ? u.spec.vandungYccd : '',
          includeVdc && (lvlPts.vandungCao > 0 || u.es.vandungCao > 0)
            ? u.spec.vandungCaoYccd || u.spec.vandungYccd
            : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const unitSlotsStartIdx = esQuestionSlots.length;
        const pushEsLvl = (lvlCount: number, cog: CognitiveLevel, yccd: string, totalLvlPts: number) => {
          if (lvlCount <= 0) return;
          const ptsArr = splitEssayPoints(totalLvlPts > 0 ? totalLvlPts : lvlCount, lvlCount);
          for (let i = 0; i < lvlCount; i += 1) {
            esSlots.push(cog);
            const qNum = esQuestionSlots.length + 1;
            esQuestionSlots.push({
              code: `TL${qNum}`,
              questionNumber: qNum,
              cognitiveLevel: cog,
              points: ptsArr[i] ?? 1.0,
              chapterName: ch.chapterName,
              unitName: u.unitName,
              yccd: (tot === 1 && surplusFromZeroCounts > 0 ? combinedUnitYccd : yccd) || u.unitName,
            });
          }
        };
        pushEsLvl(u.es.biet, 'NB', u.spec.bietYccd, lvlPts.biet);
        pushEsLvl(u.es.hieu, 'TH', u.spec.hieuYccd, lvlPts.hieu);
        pushEsLvl(u.es.vandung, 'VD', u.spec.vandungYccd, lvlPts.vandung);
        if (includeVdc) {
          pushEsLvl(
            u.es.vandungCao,
            'VDC',
            u.spec.vandungCaoYccd || u.spec.vandungYccd,
            lvlPts.vandungCao
          );
        }
        // Bảo toàn tổng điểm Tự luận trong đơn vị KT (VD Ngữ văn gộp điểm tiêu chí B/H/VD vào 1 câu Viết 2.0đ / 4.0đ)
        if (tot > 0 && unitEsPts > 0 && esQuestionSlots.length > unitSlotsStartIdx) {
          const curSum = round2(
            esQuestionSlots
              .slice(unitSlotsStartIdx)
              .reduce((acc, s) => acc + s.points, 0)
          );
          const diff = round2(unitEsPts - curSum);
          if (Math.abs(diff) > 0.001) {
            const lastSlot = esQuestionSlots[esQuestionSlots.length - 1];
            lastSlot.points = Math.max(0.25, round2(lastSlot.points + diff));
          }
        }
        if (tot > 0) {
          esInstructions.push(
            `- ${u.unitName}: ${tot} câu/ý Tự luận (tổng ${formatVnNumber(unitEsPts)} điểm · ${formatLevelCountsDesc(u.es)}) · YCCĐ: ${formatUnitSpecYccd(u, u.es)}`
          );
        }
      }
    }
  }

  const sections: SerializedMatrix7991SectionPlan[] = [];
  if (doc.enabledFormats.mc && mcSlots.length > 0) {
    sections.push({
      part: 'multiple_choice',
      count: mcSlots.length,
      points_per_question: doc.pointsConfig.mcPerItem,
      level_slots: mcSlots,
      section_instruction: mcInstructions.join('\n'),
      question_slots: mcQuestionSlots,
    });
  }
  const exactTfCount = Math.round(totals.questionsByFormat.tfQuestions);
  if (doc.enabledFormats.tf && exactTfCount > 0) {
    const tfPtsPerQ = round2(doc.pointsConfig.tfPerCommand * 4) || 1.0;
    const tfQuestionSlots: MatrixQuestionSpecSlot[] = [];
    const balancedTfSlots: CognitiveLevel[] = Array.from({ length: exactTfCount }, (_, idx) => {
      const cmdSlice = tfCommandItems.slice(idx * 4, (idx + 1) * 4);
      const lvl =
        cmdSlice.some((c) => c.level === 'VDC')
          ? 'VDC'
          : cmdSlice.some((c) => c.level === 'VD')
          ? 'VD'
          : cmdSlice.some((c) => c.level === 'TH')
          ? 'TH'
          : tfSlots[idx] || (idx >= exactTfCount - 1 ? 'VD' : 'TH');
      const uniqueUnits = Array.from(new Set(cmdSlice.map((c) => c.unitName))).filter(Boolean);
      const uniqueChapters = Array.from(new Set(cmdSlice.map((c) => c.chapterName))).filter(Boolean);
      const uniqueYccd = Array.from(new Set(cmdSlice.map((c) => c.yccd))).filter(Boolean);
      const stmtLabels = ['a', 'b', 'c', 'd'];
      const breakdown = cmdSlice
        .map((c, sIdx) => `ý ${stmtLabels[sIdx] || String(sIdx + 1)}: ${c.levelLabel} (${c.unitName})`)
        .join('; ');
      tfQuestionSlots.push({
        code: `ĐS${idx + 1}`,
        questionNumber: idx + 1,
        cognitiveLevel: lvl,
        points: tfPtsPerQ,
        chapterName: uniqueChapters.join(' / ') || doc.chapters[0]?.chapterName || '',
        unitName: uniqueUnits.join(' & ') || 'Đơn vị kiến thức trọng tâm',
        yccd: uniqueYccd.join(' | ') || '',
        ...(breakdown ? { tfLevelBreakdown: breakdown } : {}),
      });
      return lvl;
    });
    sections.push({
      part: 'true_false',
      count: exactTfCount,
      points_per_question: tfPtsPerQ,
      level_slots: balancedTfSlots,
      section_instruction: tfInstructions.join('\n'),
      question_slots: tfQuestionSlots,
    });
  }
  if (doc.enabledFormats.sa && saSlots.length > 0) {
    sections.push({
      part: 'short_answer',
      count: saSlots.length,
      points_per_question: doc.pointsConfig.saPerItem,
      level_slots: saSlots,
      section_instruction: saInstructions.join('\n'),
      question_slots: saQuestionSlots,
    });
  }
  if (doc.enabledFormats.es && esSlots.length > 0) {
    sections.push({
      part: 'essay',
      count: esSlots.length,
      points_per_question:
        esSlots.length > 0 ? round2(totals.pointsByFormat.es / esSlots.length) : 1.0,
      level_slots: esSlots,
      section_instruction: esInstructions.join('\n'),
      question_slots: esQuestionSlots,
    });
  }

  const ratioDesc = includeVdc
    ? `Biết ${totals.percentByLevel.biet}% - Hiểu ${totals.percentByLevel.hieu}% - Vận dụng ${totals.percentByLevel.vandung}% - Vận dụng cao ${totals.percentByLevel.vandungCao}%`
    : `Biết ${totals.percentByLevel.biet}% - Hiểu ${totals.percentByLevel.hieu}% - Vận dụng ${totals.percentByLevel.vandung}%`;

  const examTitle = `Đề ${doc.examType} môn ${doc.subject} ${doc.grade} (${doc.durationMinutes} phút)`;
  const examDescription = `${meta.defaultDescription} · Chuẩn Công văn 7991/BGDĐT-GDTrH · Thời gian ${doc.durationMinutes} phút`;
  const matrixSummary = `Môn ${doc.subject} lớp ${doc.grade} (${doc.examType}, ${doc.durationMinutes} phút) — Tỉ lệ ${ratioDesc} — Tổng ${formatVnNumber(totals.grandTotalPoints)} điểm.`;
  const extractedMatrixText = `KHUNG MA TRẬN & BẢN ĐẶC TẢ CHUẨN CV 7991/BGDĐT-GDTrH\n${matrixSummary}\n${fullSpecLines.join('\n')}`;

  return {
    ...(doc.id ? { matrixId: doc.id } : {}),
    subject: doc.subject,
    grade: doc.grade,
    examTitle,
    examDescription,
    promptText: `${doc.promptText || examTitle}\n\n[ĐỒNG BỘ TỪ MA TRẬN & BẢN ĐẶC TẢ CHUẨN CV 7991]\n${matrixSummary}`,
    extractedMatrixText,
    matrixSummary,
    exactPlan: {
      title: examTitle,
      description: examDescription,
      matrix_summary: matrixSummary,
      sections,
    },
  };
}
