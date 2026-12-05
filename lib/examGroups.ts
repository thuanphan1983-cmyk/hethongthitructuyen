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

/**
 * Chuẩn hóa nhãn đề về khóa so sánh ổn định: "ĐỀ SỐ 03", "Đề số 3", "Đề 3" -> "ĐỀ 3".
 */
export function normalizeExamLabelKey(label?: string): string {
  const raw = (label || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const tail = raw.match(/(\d{1,3})\s*$/);
  const mid = raw.match(/(?:ĐỀ|MÃ\s*ĐỀ|PHIẾU)\D{0,10}(\d{1,3})/i);
  const num = tail?.[1] ?? mid?.[1];
  return num ? `ĐỀ ${parseInt(num, 10)}` : raw.toUpperCase();
}

export interface ExamGroupSummary {
  key: string;
  label: string;
  title: string;
  counts: Record<PartKey, number>;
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
      if (!labels.has(key) && q.exam_label) labels.set(key, q.exam_label.trim());
      if (!titles.has(key) && q.exam_title?.trim()) titles.set(key, q.exam_title.trim());
    }
  }
  return { order, labels, titles };
}

/**
 * Tách một `ParsedExamData` phẳng thành nhiều đề độc lập theo `exam_label` của từng câu
 * (theo đúng thứ tự xuất hiện lần đầu). Mỗi đề đánh lại số câu độc lập theo từng phần.
 * Nếu tài liệu chỉ có 0–1 đề thì trả về đúng đề gốc (không thay đổi).
 */
export function splitExamByLabel(exam: ParsedExamData): ParsedExamData[] {
  const { order, labels, titles } = collectGroupOrder(exam);
  if (order.length < 2) return [exam];

  const buckets = new Map<string, ParsedExamData>();
  for (const key of order) {
    buckets.set(key, {
      ...exam,
      title: titles.get(key) || labels.get(key) || key,
      description: exam.description || '',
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
      list.push({ ...q, question_number: list.length + 1 });
    }
  }

  return order
    .map((key) => buckets.get(key)!)
    .filter(
      (b) =>
        b.multiple_choice.length +
          b.true_false.length +
          b.short_answer.length +
          b.essay.length >
        0
    );
}

export function summarizeExamGroups(exam: ParsedExamData): ExamGroupSummary[] {
  const groups = splitExamByLabel(exam);
  if (groups.length < 2) return [];
  const { order, labels } = collectGroupOrder(exam);
  return groups.map((g, idx) => ({
    key: order[idx] || `ĐỀ ${idx + 1}`,
    label: labels.get(order[idx]) || order[idx] || `ĐỀ ${idx + 1}`,
    title: g.title,
    counts: {
      multiple_choice: g.multiple_choice.length,
      true_false: g.true_false.length,
      short_answer: g.short_answer.length,
      essay: g.essay.length,
    },
  }));
}
