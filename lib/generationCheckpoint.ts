import type { ParsedExamData, QuestionPart } from './types';

export const MATRIX_CHECKPOINT_STORAGE_KEY = 'thuanphan_checkpoint_matrix_v1';
export const HSG_CHECKPOINT_STORAGE_KEY = 'thuanphan_checkpoint_hsg_v1';

export function similarCheckpointStorageKey(sourceExamId: string): string {
  return `thuanphan_checkpoint_similar_v1::${sourceExamId}`;
}

export function countParsedExamQuestions(exam?: ParsedExamData | null): number {
  if (!exam) return 0;
  return (
    (exam.multiple_choice?.length || 0) +
    (exam.true_false?.length || 0) +
    (exam.short_answer?.length || 0) +
    (exam.essay?.length || 0)
  );
}

export function collectExamTopicSnippets(
  exam?: ParsedExamData | null,
  limit = 28
): string[] {
  if (!exam) return [];
  const snippets: string[] = [];
  const collectFrom = (items?: Array<{ prompt?: string }>) => {
    if (!Array.isArray(items)) return;
    for (const q of items) {
      const s = String(q?.prompt || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 95);
      if (s) snippets.push(s);
    }
  };
  collectFrom(exam.multiple_choice);
  collectFrom(exam.true_false);
  collectFrom(exam.short_answer);
  collectFrom(exam.essay);
  return snippets.slice(-limit);
}

export function appendPartQuestionsImmutable(
  exam: ParsedExamData,
  part: QuestionPart,
  rawQs: unknown[]
): ParsedExamData {
  if (part === 'multiple_choice') {
    return {
      ...exam,
      multiple_choice: [
        ...(exam.multiple_choice || []),
        ...(rawQs as ParsedExamData['multiple_choice']),
      ].map((q, idx) => ({ ...q, question_number: idx + 1 })),
    };
  }
  if (part === 'true_false') {
    return {
      ...exam,
      true_false: [
        ...(exam.true_false || []),
        ...(rawQs as ParsedExamData['true_false']),
      ].map((q, idx) => ({ ...q, question_number: idx + 1 })),
    };
  }
  if (part === 'short_answer') {
    return {
      ...exam,
      short_answer: [
        ...(exam.short_answer || []),
        ...(rawQs as ParsedExamData['short_answer']),
      ].map((q, idx) => ({ ...q, question_number: idx + 1 })),
    };
  }
  return {
    ...exam,
    essay: [
      ...(exam.essay || []),
      ...(rawQs as ParsedExamData['essay']),
    ].map((q, idx) => ({ ...q, question_number: idx + 1 })),
  };
}

export function saveSessionCheckpoint<T>(storageKey: string, payload: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Bỏ qua nếu sessionStorage đầy (chứa ảnh base64 lớn) nhưng vẫn giữ state RAM
  }
}

export function loadSessionCheckpoint<T>(storageKey: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearSessionCheckpoint(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage error
  }
}

export function shouldActivateCheckpoint(
  completedCount: number,
  totalCount: number,
  completedUnits: number
): boolean {
  if (completedCount <= 0 || totalCount <= completedCount) return false;
  return completedUnits >= 1 || completedCount >= Math.ceil(totalCount * 0.5);
}
