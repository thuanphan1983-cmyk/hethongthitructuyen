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

  if (subject === 'Lịch sử' || subject === 'GDKT & PL') {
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
    structureLabel: 'Chuẩn định kì 7/3: 12 Nhiều lựa chọn (8 NB + 4 TH = 3,0đ) + 2 Đúng-Sai (mỗi câu 1 NB-2 TH-1 VD = 2,0đ) + 4 Trả lời ngắn (3 VD + 1 VDC = 2,0đ) + 3 Tự luận (2 VD + 1 VDC = 3,0đ)',
  };
}

export interface ExtractedMatrixPromptHints {
  subject: ExamSubject;
  grade: number;
  examType: MatrixExamPeriodType;
  durationMinutes: number;
  targetRatios: MatrixRatioTarget;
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
    fallbackSubject && !/(?:toán|vật\s*l[ýí]|h[óo]a|sinh|tin|văn|tiếng\s*anh|lịch\s*sử|địa\s*l[ýí]|gdkt)/i.test(raw)
      ? fallbackSubject
      : inferredSubject;

  let grade = 12;
  const gradeMatch = raw.match(/(?:lớp|khối|môn\s+[^\d,\n]{2,20})\s*(6|7|8|9|10|11|12)\b/i);
  if (gradeMatch) {
    grade = Number(gradeMatch[1]);
  } else {
    const standaloneGrade = raw.match(/\b(6|7|8|9|10|11|12)\b/);
    if (standaloneGrade && !raw.includes(`${standaloneGrade[1]} phút`)) {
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
  const fourRatioMatch = raw.match(
    /(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?/
  );
  if (fourRatioMatch) {
    const a = Number(fourRatioMatch[1]);
    const b = Number(fourRatioMatch[2]);
    const c = Number(fourRatioMatch[3]);
    const d = Number(fourRatioMatch[4]);
    if (a + b + c + d === 100 && a > 0) {
      targetRatios = { biet: a, hieu: b, vandung: c, vandungCao: d };
    }
  } else {
    const threeRatioMatch = raw.match(/(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?\s*[-/:]\s*(\d{1,2})\s*%?/);
    if (threeRatioMatch) {
      const a = Number(threeRatioMatch[1]);
      const b = Number(threeRatioMatch[2]);
      const c = Number(threeRatioMatch[3]);
      if (a + b + c === 100 && a > 0) {
        targetRatios = { biet: a, hieu: b, vandung: c, vandungCao: 0 };
      }
    } else if (/3\s*m[ứu]c|chu[ẩa]n\s*(?:cv\s*)?7991\s*3/i.test(lower)) {
      targetRatios = { biet: 40, hieu: 30, vandung: 30, vandungCao: 0 };
    } else if (/v[ậa]n\s*d[ụu]ng\s*cao|4\s*m[ứu]c/i.test(lower)) {
      targetRatios = { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };
    }
  }

  return {
    subject,
    grade,
    examType,
    durationMinutes,
    targetRatios,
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
  '- Phần I — Trắc nghiệm nhiều lựa chọn (mc): 100% câu hỏi chỉ thuộc mức Biết (NB) và Hiểu (TH), KHÔNG xếp Vận dụng / Vận dụng cao. Với đề 12 câu: mặc định 8 Biết + 4 Hiểu (tỉ lệ ~2:1).',
  '- Phần II — Trắc nghiệm Đúng – Sai (tf, 4 ý/câu): BẮT BUỘC mỗi câu Đúng – Sai gồm đúng 1 ý Biết + 2 ý Hiểu + 1 ý Vận dụng (tức ĐS_a: Biết; ĐS_b,c: Hiểu; ĐS_d: Vận dụng; 0 ý Vận dụng cao). VD: 2 câu = 2 Biết – 4 Hiểu – 2 Vận dụng; 4 câu = 4 Biết – 8 Hiểu – 4 Vận dụng.',
  '- Phần III — Trắc nghiệm Trả lời ngắn (sa): Chỉ gồm mức Vận dụng (VD) và Vận dụng cao (VDC), KHÔNG xếp Biết hay Hiểu. Với đề 4 câu: 3 Vận dụng + 1 Vận dụng cao (nếu tắt Vận dụng cao thì 4 Vận dụng).',
  '- Phần IV — Tự luận (es, trừ môn Ngữ văn): Chỉ gồm mức Vận dụng (VD) và Vận dụng cao (VDC), KHÔNG xếp Biết hay Hiểu. Với đề 3 câu (3,0đ): 2 Vận dụng + 1 Vận dụng cao (nếu tắt Vận dụng cao thì 3 Vận dụng).',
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

export function createStarterMatrix7991Template(params: {
  subject: ExamSubject;
  grade?: number;
  examType?: MatrixExamPeriodType;
  promptText?: string;
  targetRatios?: Partial<MatrixRatioTarget>;
}): Matrix7991Document {
  const subject = normalizeExamSubject(params.subject);
  const grade = params.grade && params.grade >= 6 && params.grade <= 12 ? params.grade : 12;
  const examType = params.examType || 'Cuối HK1';
  const profile = getDefaultMatrix7991Profile(subject, examType);

  const hasCustomRatios = params.targetRatios !== undefined;
  const targetRatios: MatrixRatioTarget = hasCustomRatios
    ? {
        biet: nonNegInt(params.targetRatios?.biet) || 40,
        hieu: nonNegInt(params.targetRatios?.hieu) || 30,
        vandung: nonNegInt(params.targetRatios?.vandung),
        vandungCao: nonNegInt(params.targetRatios?.vandungCao),
      }
    : { biet: 40, hieu: 30, vandung: 20, vandungCao: 10 };
  const includeVdc = targetRatios.vandungCao > 0;
  const zeroRow = { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };

  let chapters: Matrix7991Chapter[];

  if (subject === 'Ngữ văn') {
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: 'I. ĐỌC HIỂU (Ngữ liệu ngoài SGK)',
        units: [
          {
            id: 'u-1-1',
            unitName: 'Đọc hiểu văn bản văn học / văn bản nghị luận',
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
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: '1. Kiến thức ngôn ngữ (Ngữ âm - Từ vựng - Ngữ pháp)',
        units: [
          {
            id: 'u-1-1',
            unitName: 'Phát âm, Trọng âm & Ngữ pháp - Từ vựng theo chủ điểm',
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
  } else if (
    subject === 'Lịch sử' ||
    subject === 'GDKT & PL' ||
    (subject === 'Tin học' && examType === 'Ôn tập / Thi thử')
  ) {
    const isMock = examType === 'Ôn tập / Thi thử';
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: `Chủ đề 1. Kiến thức nền tảng trọng tâm (${subject} ${grade})`,
        units: [
          {
            id: 'u-1-1',
            unitName: 'Đơn vị kiến thức trọng tâm 1 theo chương trình GDPT 2018',
            mc: isMock
              ? { biet: 8, hieu: 4, vandung: 0, vandungCao: 0 }
              : { biet: 6, hieu: 2, vandung: 0, vandungCao: 0 },
            tf: isMock
              ? { biet: 2, hieu: 4, vandung: 2, vandungCao: 0 }
              : { biet: 1, hieu: 2, vandung: 1, vandungCao: 0 },
            sa: { ...zeroRow },
            es: isMock ? { ...zeroRow } : { biet: 0, hieu: 0, vandung: 1, vandungCao: 0 },
            esPoints: isMock ? undefined : { biet: 0, hieu: 0, vandung: 1.0, vandungCao: 0 },
            spec: {
              bietYccd: 'Nhận biết chính xác khái niệm, sự kiện, văn kiện / quy định cơ bản.',
              hieuYccd: 'Giải thích được nguyên nhân, ý nghĩa hoặc bản chất từ đoạn tư liệu / tình huống.',
              vandungYccd: 'Đánh giá, rút ra bài học hoặc giải quyết tình huống thực tiễn gắn với đời sống.',
              vandungCaoYccd: '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: SUBJECT_COMPETENCY_CODES[subject].map((c) => c.code).slice(0, 2).join(', '),
            },
          },
        ],
      },
      {
        id: 'ch-2',
        orderNumber: 2,
        chapterName: `Chủ đề 2. Chuyên đề tổng hợp & Vận dụng thực tiễn (${subject} ${grade})`,
        units: [
          {
            id: 'u-2-1',
            unitName: 'Phân tích tư liệu / Xử lý tình huống liên hệ thực tiễn',
            mc: isMock
              ? { biet: 8, hieu: 4, vandung: 0, vandungCao: 0 }
              : { biet: 5, hieu: 3, vandung: 0, vandungCao: 0 },
            tf: isMock
              ? { biet: 2, hieu: 4, vandung: 2, vandungCao: 0 }
              : { biet: 2, hieu: 4, vandung: 2, vandungCao: 0 },
            sa: { ...zeroRow },
            es: isMock
              ? { ...zeroRow }
              : includeVdc
              ? { biet: 0, hieu: 0, vandung: 1, vandungCao: 1 }
              : { biet: 0, hieu: 0, vandung: 2, vandungCao: 0 },
            esPoints: isMock
              ? undefined
              : includeVdc
              ? { biet: 0, hieu: 0, vandung: 1.0, vandungCao: 1.0 }
              : { biet: 0, hieu: 0, vandung: 2.0, vandungCao: 0 },
            spec: {
              bietYccd: 'Nêu được các mốc sự kiện, nguyên tắc hoặc quyền và nghĩa vụ cơ bản.',
              hieuYccd: 'So sánh, đối chiếu nhận định Đúng/Sai từ đoạn trích tư liệu hoặc tình huống.',
              vandungYccd: 'Vận dụng kiến thức phân tích, giải quyết vấn đề thực tiễn.',
              vandungCaoYccd: includeVdc
                ? 'Đánh giá phản biện đa chiều các vấn đề thời sự/lịch sử và đề xuất giải pháp thực tiễn sáng tạo.'
                : '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: SUBJECT_COMPETENCY_CODES[subject].map((c) => c.code).join(', '),
            },
          },
        ],
      },
    ];
  } else {
    // Nhóm Toán, KHTN (Vật lý, Hóa học, Sinh học), Tin học, Địa lý
    const isMock = examType === 'Ôn tập / Thi thử';
    chapters = [
      {
        id: 'ch-1',
        orderNumber: 1,
        chapterName: `Chương 1. Kiến thức cốt lõi phần 1 (${subject} ${grade})`,
        units: [
          {
            id: 'u-1-1',
            unitName: `Đơn vị kiến thức 1.1 (${examType})`,
            mc: isMock
              ? subject === 'Toán học'
                ? { biet: 5, hieu: 2, vandung: 0, vandungCao: 0 }
                : { biet: 6, hieu: 3, vandung: 0, vandungCao: 0 }
              : { biet: 5, hieu: 2, vandung: 0, vandungCao: 0 },
            tf: isMock
              ? { biet: 2, hieu: 4, vandung: 2, vandungCao: 0 }
              : { biet: 1, hieu: 2, vandung: 1, vandungCao: 0 },
            sa: isMock
              ? { biet: 0, hieu: 0, vandung: 2, vandungCao: 0 }
              : { biet: 0, hieu: 0, vandung: 2, vandungCao: 0 },
            es: isMock ? { ...zeroRow } : { biet: 0, hieu: 0, vandung: 1, vandungCao: 0 },
            esPoints: isMock ? undefined : { biet: 0, hieu: 0, vandung: 1.0, vandungCao: 0 },
            spec: {
              bietYccd: `Nhận biết được khái niệm, định nghĩa, công thức cơ bản thuộc phần 1 (${subject} ${grade}).`,
              hieuYccd: 'Giải thích, biến đổi và tính toán trực tiếp các đại lượng từ dữ kiện cho trước.',
              vandungYccd: 'Vận dụng giải quyết bài toán tổng hợp thuộc phần 1.',
              vandungCaoYccd: '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: SUBJECT_COMPETENCY_CODES[subject].map((c) => c.code).slice(0, 2).join(', '),
            },
          },
        ],
      },
      {
        id: 'ch-2',
        orderNumber: 2,
        chapterName: `Chương 2. Kiến thức cốt lõi phần 2 (${subject} ${grade})`,
        units: [
          {
            id: 'u-2-1',
            unitName: `Đơn vị kiến thức 2.1 (${examType})`,
            mc: isMock
              ? subject === 'Toán học'
                ? { biet: 3, hieu: 2, vandung: 0, vandungCao: 0 }
                : { biet: 6, hieu: 3, vandung: 0, vandungCao: 0 }
              : { biet: 3, hieu: 2, vandung: 0, vandungCao: 0 },
            tf: isMock
              ? { biet: 2, hieu: 4, vandung: 2, vandungCao: 0 }
              : { biet: 1, hieu: 2, vandung: 1, vandungCao: 0 },
            sa: isMock
              ? includeVdc
                ? { biet: 0, hieu: 0, vandung: 2, vandungCao: 2 }
                : { biet: 0, hieu: 0, vandung: 4, vandungCao: 0 }
              : includeVdc
              ? { biet: 0, hieu: 0, vandung: 1, vandungCao: 1 }
              : { biet: 0, hieu: 0, vandung: 2, vandungCao: 0 },
            es: isMock
              ? { ...zeroRow }
              : includeVdc
              ? { biet: 0, hieu: 0, vandung: 1, vandungCao: 1 }
              : { biet: 0, hieu: 0, vandung: 2, vandungCao: 0 },
            esPoints: isMock
              ? undefined
              : includeVdc
              ? { biet: 0, hieu: 0, vandung: 1.0, vandungCao: 1.0 }
              : { biet: 0, hieu: 0, vandung: 2.0, vandungCao: 0 },
            spec: {
              bietYccd: `Nhận dạng đúng biểu thức, quy luật hoặc tính chất đặc trưng phần 2 (${subject} ${grade}).`,
              hieuYccd: 'Đánh giá đúng/sai các nhận định từ bảng số liệu, đồ thị hoặc mô tả bài toán.',
              vandungYccd: 'Mô hình hóa và giải bài toán thực tiễn / liên chương 2 bước.',
              vandungCaoYccd: includeVdc
                ? 'Bài toán phân hóa cao: tối ưu hóa thực tế, biện luận tham số hoặc tổng hợp kiến thức đa chuyên đề.'
                : '',
              bietQuestionCodes: '',
              hieuQuestionCodes: '',
              vandungQuestionCodes: '',
              vandungCaoQuestionCodes: '',
              competencyCodes: SUBJECT_COMPETENCY_CODES[subject].map((c) => c.code).join(', '),
            },
          },
        ],
      },
    ];
  }

  const doc: Matrix7991Document = {
    title: `Khung ma trận & Bản đặc tả ${examType} môn ${subject} ${grade}`,
    subject,
    grade,
    examType,
    durationMinutes: profile.defaultDurationMinutes,
    bookSeries: 'Chương trình GDPT 2018 (Bộ SGK thống nhất 2026)',
    promptText:
      params.promptText ||
      `Làm cho tôi khung ma trận và bản đặc tả đề kiểm tra ${examType} môn ${subject} lớp ${grade}${
        includeVdc ? ' (4 mức: Biết 40% - Hiểu 30% - Vận dụng 20% - Vận dụng cao 10%)' : ' theo Công văn 7991/BGDĐT-GDTrH'
      }.`,
    targetRatios,
    enabledFormats: profile.enabledFormats,
    pointsConfig: profile.pointsConfig,
    chapters,
    notes:
      'Ghi chú theo CV 7991/BGDĐT-GDTrH: Thí sinh trả lời đúng 1 ý trong câu Đúng-Sai được 0,1 điểm; 2 ý được 0,25 điểm; 3 ý được 0,50 điểm; 4 ý được 1,00 điểm (mỗi câu Đúng-Sai gồm 4 lệnh hỏi, quy đổi ma trận 0,25đ/lệnh).',
  };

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
        : 'Chương trình GDPT 2018 (Bộ SGK thống nhất 2026)',
    promptText: typeof raw.promptText === 'string' ? raw.promptText : '',
    targetRatios,
    enabledFormats,
    pointsConfig,
    chapters,
    notes:
      typeof raw.notes === 'string' && raw.notes.trim()
        ? raw.notes.trim()
        : targetRatios.vandungCao > 0
        ? 'Ma trận 4 mức độ nhận thức (Biết – Hiểu – Vận dụng – Vận dụng cao) kết hợp cấu trúc dạng thức CV 7991/BGDĐT-GDTrH.'
        : 'Theo Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024: Tỉ lệ nhận thức Biết - Hiểu - Vận dụng.',
    ...(raw.modelUsed ? { modelUsed: raw.modelUsed } : {}),
    ...(raw.createdAt ? { createdAt: raw.createdAt } : {}),
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };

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
