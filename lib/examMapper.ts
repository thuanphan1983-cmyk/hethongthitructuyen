import type {
  ExamQuestionRecord,
  ExamRecord,
  ParsedExamData,
} from './types';

/**
 * Chuyển đổi một ExamRecord và danh sách ExamQuestionRecord từ database
 * sang cấu trúc ParsedExamData chuẩn để xem trước, chỉnh sửa hoặc nhân bản.
 */
export function examQuestionsToParsedData(
  examRecord: Pick<ExamRecord, 'title' | 'description'>,
  rows: ExamQuestionRecord[]
): ParsedExamData {
  return {
    title: examRecord.title,
    description: examRecord.description || '',
    multiple_choice: rows
      .filter((q) => q.part === 'multiple_choice')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 0.25,
        prompt: q.content?.prompt || '',
        ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
        ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
        options: q.content?.options || [
          { label: 'A', text: '' },
          { label: 'B', text: '' },
          { label: 'C', text: '' },
          { label: 'D', text: '' },
        ],
        correct_answer: (q.answer?.correct || 'A') as 'A' | 'B' | 'C' | 'D',
        explanation: q.answer?.explanation || '',
      })),
    true_false: rows
      .filter((q) => q.part === 'true_false')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        prompt: q.content?.prompt || '',
        ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
        ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
        statements: (q.content?.statements || []).map((st) => ({
          label: st.label,
          text: st.text,
          is_true: Boolean(q.answer?.statements?.[st.label]),
        })),
        explanation: q.answer?.explanation || '',
      })),
    short_answer: rows
      .filter((q) => q.part === 'short_answer')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 0.5,
        prompt: q.content?.prompt || '',
        ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
        ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
        correct_answer: q.answer?.correct || '',
        accepted_variants: q.answer?.accepted_variants || [],
        explanation: q.answer?.explanation || '',
      })),
    essay: rows
      .filter((q) => q.part === 'essay')
      .map((q, idx) => ({
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        prompt: q.content?.prompt || '',
        ...(q.content?.figure_svg ? { figure_svg: q.content.figure_svg } : {}),
        ...(q.content?.figure_url ? { figure_url: q.content.figure_url } : {}),
        solution: q.answer?.solution || '',
        rubric: q.answer?.rubric || [],
      })),
  };
}

/**
 * Sinh tên đề bản sao duy nhất không trùng lặp trong kho đề.
 */
export function buildClonedExamTitle(
  sourceTitle: string,
  existingTitles: string[]
): string {
  const baseTitle = sourceTitle.replace(/\s*\(Bản sao(?:\s+\d+)?\)\s*$/i, '').trim();
  const normalizedExisting = new Set(existingTitles.map((t) => t.trim().toLowerCase()));

  const firstCandidate = `${baseTitle} (Bản sao)`;
  if (!normalizedExisting.has(firstCandidate.toLowerCase())) {
    return firstCandidate;
  }

  let seq = 2;
  while (normalizedExisting.has(`${baseTitle} (Bản sao ${seq})`.toLowerCase())) {
    seq += 1;
  }
  return `${baseTitle} (Bản sao ${seq})`;
}

export type ExamGradeFilter = '12' | '11' | '10' | 'other';

/**
 * Tự động nhận diện khối lớp (12 / 11 / 10 / Khác) từ tiêu đề và mô tả đề thi.
 */
export function inferExamGradeLevel(
  exam: Pick<ExamRecord, 'title' | 'description' | 'source_filename'>
): ExamGradeFilter {
  const text = `${exam.title} ${exam.description || ''} ${exam.source_filename || ''}`.toLowerCase();
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*12\b|\b12[a-z]\d*\b|thpt quốc gia|tốt nghiệp thpt/i.test(text)) {
    return '12';
  }
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*11\b|\b11[a-z]\d*\b/i.test(text)) {
    return '11';
  }
  if (/(?:lớp|khối|toán|lý|hóa|anh|văn|môn|hk\d?|ck\d?|gk\d?|ôn tập|đề)?\s*10\b|\b10[a-z]\d*\b/i.test(text)) {
    return '10';
  }
  return 'other';
}

export function inferExamSubject(
  exam: Pick<ExamRecord, 'title' | 'description' | 'source_filename'>
): string {
  const text = `${exam.title} ${exam.description || ''}`.toLowerCase();
  if (/(?:toán|giải tích|hình học|đại số|nguyên hàm|tích phân|lượng giác)/i.test(text)) {
    return 'Toán học';
  }
  if (/(?:vật l[ýíy]|vật ly|điện xoay chiều|dao động)/i.test(text)) {
    return 'Vật lý';
  }
  if (/(?:hóa học|hoá học|môn hóa)/i.test(text)) {
    return 'Hóa học';
  }
  if (/(?:sinh học|môn sinh)/i.test(text)) {
    return 'Sinh học';
  }
  if (/(?:tiếng anh|anh văn|english)/i.test(text)) {
    return 'Tiếng Anh';
  }
  if (/(?:tin học)/i.test(text)) {
    return 'Tin học';
  }
  // Hệ thống ưu tiên môn Toán học làm mặc định khi không ghi tên môn khác
  return 'Toán học';
}
