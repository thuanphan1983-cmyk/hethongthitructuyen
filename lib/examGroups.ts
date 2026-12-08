import type { ParsedExamData } from './types';

export const EXAM_PART_KEYS = [
  'multiple_choice',
  'true_false',
  'short_answer',
  'essay',
] as const;

type PartKey = (typeof EXAM_PART_KEYS)[number];

type LabeledQuestion = {
  question_number: number;
  exam_label?: string;
  exam_title?: string;
};

const ROMAN_MAP: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };

function parseExamOrdinalToken(rawToken?: string): number | null {
  const token = (rawToken || '').trim().toUpperCase();
  if (!token) return null;
  if (/^\d{1,3}$/.test(token)) {
    const n = parseInt(token, 10);
    return n > 0 ? n : null;
  }
  if (/^[IVXL]{1,5}$/.test(token)) {
    let total = 0;
    for (let i = 0; i < token.length; i += 1) {
      const cur = ROMAN_MAP[token[i]] || 0;
      const next = ROMAN_MAP[token[i + 1]] || 0;
      if (!cur) return null;
      total += cur < next ? -cur : cur;
    }
    return total > 0 && total <= 50 ? total : null;
  }
  return null;
}

function normalizeExamCodeToken(rawToken?: string): string | null {
  const token = (rawToken || '').replace(/\s+/g, '').trim().toUpperCase();
  if (!token) return null;
  if (/^(?:\d{1,4}[A-Z]?|[A-Z]\d{1,4}|[A-H])$/.test(token)) {
    if (/^20[2-3]\d$/.test(token)) return null;
    return token;
  }
  const roman = parseExamOrdinalToken(token);
  return roman !== null ? String(roman) : null;
}

export function isAnswerSectionHeadingText(text?: string): boolean {
  const norm = (text || '').replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  return /^(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN(?:\s*(?:VÀ|&|CHI\s*TIẾT))?|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM)|LỜI\s*GIẢI(?:\s*CHI\s*TIẾT)?)\b/i.test(
    norm
  );
}

/**
 * Chuẩn hóa nhãn đề về khóa so sánh ổn định:
 * "ĐỀ SỐ 03 - TOÁN 12 - NĂM HỌC 2026 - 2027" -> "ĐỀ 3", "Mã đề 101" -> "MÃ ĐỀ 101", "Mã đề 0101" -> "MÃ ĐỀ 0101".
 * Tuyệt đối không để số năm ("2027"), số lớp ("12"), học kì ("1") ở cuối chuỗi làm sai lệch số đề.
 */
export function normalizeExamLabelKey(label?: string): string {
  const raw = (label || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';

  // 1a. Ưu tiên tuyệt đối MÃ ĐỀ (1-4 chữ số giữ nguyên số 0 đầu như 0101, mã chữ+số 101A, hoặc A..H)
  const maDeRe =
    /\bMÃ\s*ĐỀ(?:\s*THI)?\s*[:#\-]?\s*([0-9]{1,4}[A-Z]?|[A-Z]\d{1,4}|[IVX]{1,4}|[A-H])(?=\s*(?:$|[\s\-–—:.,)\]/]))/gi;
  const maDeMatches = Array.from(raw.matchAll(maDeRe));
  if (maDeMatches.length > 0) {
    for (let i = maDeMatches.length - 1; i >= 0; i -= 1) {
      const code = normalizeExamCodeToken(maDeMatches[i][1]);
      if (code) return `MÃ ĐỀ ${code}`;
    }
  }

  // 1b. Mẫu tường minh: ĐỀ SỐ k, ĐỀ ÔN TẬP SỐ k, MÃ ĐỀ k, PHIẾU SỐ k, BÀI THI SỐ k...
  const explicitRe =
    /(?:(MÃ\s*ĐỀ(?:\s*THI)?)|ĐỀ(?:\s+(?:ÔN\s*TẬP|LUYỆN\s*TẬP|THI(?:\s*THỬ)?|MINH\s*HỌA|KIỂM\s*TRA(?:\s*(?:GIỮA|CUỐI)\s*(?:HỌC\s*)?K[ÌI]\s*(?:I{1,3}|1|2))?|THAM\s*KHẢO|CHÍNH\s*THỨC))?\s*(?:SỐ|SO|NO\.?)|PHIẾU(?:\s*BÀI\s*TẬP)?\s*(?:SỐ)?|BÀI\s*(?:THI|KIỂM\s*TRA)\s*(?:SỐ)?)\s*[:#\-]?\s*(\d{1,4}|[IVX]{1,4})\b/gi;
  const explicitMatches = Array.from(raw.matchAll(explicitRe));
  if (explicitMatches.length > 0) {
    const chosen = explicitMatches[explicitMatches.length - 1];
    const isCode = Boolean(chosen[1]);
    if (isCode) {
      const code = normalizeExamCodeToken(chosen[2]);
      if (code) return `MÃ ĐỀ ${code}`;
    }
    const ord = parseExamOrdinalToken(chosen[2]);
    if (ord !== null) {
      return `ĐỀ ${ord}`;
    }
  }

  // 2. Mẫu ngắn "ĐỀ 03", "ĐỀ - 3", "ĐỀ: III" (chữ ĐỀ đứng trước số, tránh "10 ĐỀ")
  const shortDeRe =
    /(?:^|[\s\-–—:|(\[])(?:ĐỀ|PHIẾU)\s*[:#\-]?\s*(\d{1,3}|[IVX]{1,4})(?=\s*(?:$|[\s\-–—:.,)\]]))/gi;
  const shortMatches = Array.from(raw.matchAll(shortDeRe));
  if (shortMatches.length > 0) {
    const chosen = shortMatches[shortMatches.length - 1];
    const ord = parseExamOrdinalToken(chosen[1]);
    if (ord !== null) {
      return `ĐỀ ${ord}`;
    }
  }

  // 3. Fallback chỉ dành cho nhãn ngắn không phải năm học / số lớp / học kì
  if (
    raw.length <= 24 &&
    !/(?:năm\s*học|toán|lý|hóa|sinh|văn|anh|lớp|k[ìi]|hk)\s*\d+\s*$/i.test(raw) &&
    !/(?:19|20)\d{2}\s*$/i.test(raw)
  ) {
    const cleanTail = raw.match(/(?:^|[\s#:\-])0*(\d{1,3})$/);
    if (cleanTail?.[1]) {
      const n = parseInt(cleanTail[1], 10);
      if (n > 0 && n < 1000) return `ĐỀ ${n}`;
    }
  }

  return raw.toUpperCase();
}

export interface ExamGroupSummary {
  key: string;
  label: string;
  title: string;
  counts: Record<PartKey, number>;
}

function resolveExamDisplayTitle(
  key: string,
  label: string | undefined,
  title: string | undefined
): string {
  const cleanLabel = (label || '').replace(/\s+/g, ' ').trim();
  const cleanTitle = (title || '').replace(/\s+/g, ' ').trim();
  if (cleanTitle && !isAnswerSectionHeadingText(cleanTitle)) {
    const titleKey = normalizeExamLabelKey(cleanTitle);
    if (titleKey === key || !cleanLabel) {
      return cleanTitle;
    }
    return `${cleanLabel} — ${cleanTitle}`;
  }
  return cleanLabel || key;
}

function collectGroupOrder(exam: ParsedExamData): {
  order: string[];
  labels: Map<string, string>;
  titles: Map<string, string>;
} {
  const order: string[] = [];
  const labels = new Map<string, string>();
  const titles = new Map<string, string>();
  for (const part of EXAM_PART_KEYS) {
    for (const q of (exam[part] || []) as LabeledQuestion[]) {
      const key = normalizeExamLabelKey(q.exam_label);
      if (!key) continue;
      if (!order.includes(key)) order.push(key);
      if (q.exam_label?.trim() && (!labels.has(key) || !isAnswerSectionHeadingText(q.exam_label))) {
        if (!labels.has(key)) labels.set(key, q.exam_label.trim());
      }
      const candTitle = q.exam_title?.trim();
      if (candTitle && !isAnswerSectionHeadingText(candTitle)) {
        const prevTitle = titles.get(key) || '';
        const prevKey = prevTitle ? normalizeExamLabelKey(prevTitle) : '';
        const candKey = normalizeExamLabelKey(candTitle);
        if (
          !prevTitle ||
          (candKey === key && prevKey !== key) ||
          (candKey === key && candTitle.length > prevTitle.length && candTitle.length <= 160)
        ) {
          titles.set(key, candTitle);
        }
      }
    }
  }
  return { order, labels, titles };
}

export function splitExamEntriesByLabel(exam: ParsedExamData): Array<{
  key: string;
  label: string;
  exam: ParsedExamData;
}> {
  const { order, labels, titles } = collectGroupOrder(exam);
  if (order.length < 2) {
    return [{ key: order[0] || 'ĐỀ 1', label: exam.title || 'Đề thi', exam }];
  }

  const descKey = exam.description ? normalizeExamLabelKey(exam.description) : '';
  const buckets = new Map<string, ParsedExamData>();
  for (const key of order) {
    const lbl = labels.get(key) || key;
    const resolvedTitle = resolveExamDisplayTitle(key, lbl, titles.get(key));
    const keepDesc = !descKey || descKey === key || descKey === (exam.description || '').toUpperCase();
    buckets.set(key, {
      ...exam,
      title: resolvedTitle,
      description: keepDesc ? exam.description || '' : '',
      multiple_choice: [],
      true_false: [],
      short_answer: [],
      essay: [],
    });
  }

  for (const part of EXAM_PART_KEYS) {
    let currentKey = order[0];
    for (const q of (exam[part] || []) as LabeledQuestion[]) {
      const key = normalizeExamLabelKey(q.exam_label) || currentKey;
      currentKey = key;
      const bucket = buckets.get(key) || buckets.get(order[0])!;
      const list = bucket[part] as unknown as LabeledQuestion[];
      list.push({ ...q });
    }
    for (const key of order) {
      const bucket = buckets.get(key)!;
      const list = bucket[part] as unknown as LabeledQuestion[];
      let hasUniquePositive = true;
      const seen = new Set<number>();
      let prev = 0;
      for (const item of list) {
        const n = Number(item.question_number);
        if (!Number.isInteger(n) || n <= 0 || seen.has(n) || n < prev) {
          hasUniquePositive = false;
          break;
        }
        seen.add(n);
        prev = n;
      }
      if (!hasUniquePositive) {
        bucket[part] = list.map((item, idx) => ({
          ...item,
          question_number: idx + 1,
        })) as never;
      }
    }
  }

  return order
    .map((key) => ({
      key,
      label: labels.get(key) || key,
      exam: buckets.get(key)!,
    }))
    .filter(
      (entry) =>
        entry.exam.multiple_choice.length +
          entry.exam.true_false.length +
          entry.exam.short_answer.length +
          entry.exam.essay.length >
        0
    );
}

/**
 * Tách một `ParsedExamData` phẳng thành nhiều đề độc lập theo `exam_label` của từng câu
 * (theo đúng thứ tự xuất hiện lần đầu). Mỗi đề đánh lại số câu độc lập theo từng phần.
 * Nếu tài liệu chỉ có 0–1 đề thì trả về đúng đề gốc (không thay đổi).
 */
export function splitExamByLabel(exam: ParsedExamData): ParsedExamData[] {
  return splitExamEntriesByLabel(exam).map((e) => e.exam);
}

export function summarizeExamGroups(exam: ParsedExamData): ExamGroupSummary[] {
  const entries = splitExamEntriesByLabel(exam);
  if (entries.length < 2) return [];
  return entries.map((entry) => ({
    key: entry.key,
    label: entry.label,
    title: entry.exam.title,
    counts: {
      multiple_choice: entry.exam.multiple_choice.length,
      true_false: entry.exam.true_false.length,
      short_answer: entry.exam.short_answer.length,
      essay: entry.exam.essay.length,
    },
  }));
}
