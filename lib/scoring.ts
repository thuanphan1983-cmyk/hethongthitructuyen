import { AutoScoreBreakdown, EssayQuestionGrade, ExamQuestionRecord } from './types';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Chuẩn hóa đáp án trả lời ngắn:
 * - Bỏ dấu $ bao quanh nếu có
 * - Đổi dấu phẩy thập phân kiểu Việt Nam (1,5 -> 1.5)
 * - Bỏ khoảng trắng thừa và so sánh số học nếu hợp lệ
 */
export function normalizeShortAnswer(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, '')
    .replace(/,/g, '.')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function isShortAnswerMatch(
  studentInput: string,
  correctAnswer: string,
  acceptedVariants: string[] = []
): boolean {
  const normalizedInput = normalizeShortAnswer(studentInput);
  if (!normalizedInput) return false;

  const candidates = [correctAnswer, ...acceptedVariants]
    .map((item) => normalizeShortAnswer(String(item || '')))
    .filter(Boolean);

  for (const candidate of candidates) {
    if (normalizedInput === candidate) {
      return true;
    }

    const numInput = Number(normalizedInput);
    const numCandidate = Number(candidate);
    if (
      Number.isFinite(numInput) &&
      Number.isFinite(numCandidate) &&
      Math.abs(numInput - numCandidate) <= 1e-4
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Thang điểm Đúng/Sai chuẩn Bộ GD&ĐT (chương trình 2025):
 * - Đúng 1 ý: 10% số điểm câu
 * - Đúng 2 ý: 25% số điểm câu
 * - Đúng 3 ý: 50% số điểm câu
 * - Đúng 4 ý: 100% số điểm câu
 */
export function computeTrueFalsePoints(correctCount: number, maxPoints: number): number {
  switch (correctCount) {
    case 1:
      return round2(maxPoints * 0.1);
    case 2:
      return round2(maxPoints * 0.25);
    case 3:
      return round2(maxPoints * 0.5);
    case 4:
      return round2(maxPoints);
    default:
      return 0;
  }
}

export function gradeObjectiveQuestions(
  questions: ExamQuestionRecord[],
  mcAnswers: Record<string, string>,
  tfAnswers: Record<string, Record<string, boolean | null>>,
  shortAnswers: Record<string, string>,
  existingEssayGrading: Record<string, EssayQuestionGrade> = {}
): AutoScoreBreakdown {
  let mcScore = 0;
  let mcMax = 0;
  const mcDetail: AutoScoreBreakdown['mc_detail'] = {};

  let tfScore = 0;
  let tfMax = 0;
  const tfDetail: AutoScoreBreakdown['tf_detail'] = {};

  let shortScore = 0;
  let shortMax = 0;
  const shortDetail: AutoScoreBreakdown['short_detail'] = {};

  let essayMax = 0;

  for (const q of questions) {
    const qPoints = Number(q.points) || 0;

    if (q.part === 'multiple_choice') {
      mcMax = round2(mcMax + qPoints);
      const selected = mcAnswers[q.id] ? String(mcAnswers[q.id]).trim().toUpperCase() : null;
      const correct = String(q.answer?.correct || '').trim().toUpperCase();
      const earned = selected && selected === correct ? qPoints : 0;
      mcScore = round2(mcScore + earned);
      mcDetail[q.id] = {
        selected,
        correct,
        earned,
        max: qPoints,
      };
    } else if (q.part === 'true_false') {
      tfMax = round2(tfMax + qPoints);
      const selectedMap = tfAnswers[q.id] || {};
      const correctMap = (q.answer?.statements || {}) as Record<string, boolean>;
      let correctCount = 0;
      const labels: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];

      for (const label of labels) {
        const studentChoice = selectedMap[label];
        if (typeof studentChoice === 'boolean' && studentChoice === Boolean(correctMap[label])) {
          correctCount += 1;
        }
      }

      const earned = computeTrueFalsePoints(correctCount, qPoints);
      tfScore = round2(tfScore + earned);
      tfDetail[q.id] = {
        selected: {
          a: typeof selectedMap.a === 'boolean' ? selectedMap.a : null,
          b: typeof selectedMap.b === 'boolean' ? selectedMap.b : null,
          c: typeof selectedMap.c === 'boolean' ? selectedMap.c : null,
          d: typeof selectedMap.d === 'boolean' ? selectedMap.d : null,
        },
        correct: {
          a: Boolean(correctMap.a),
          b: Boolean(correctMap.b),
          c: Boolean(correctMap.c),
          d: Boolean(correctMap.d),
        },
        correct_count: correctCount,
        earned,
        max: qPoints,
      };
    } else if (q.part === 'short_answer') {
      shortMax = round2(shortMax + qPoints);
      const studentInput = String(shortAnswers[q.id] || '');
      const correct = String(q.answer?.correct || '');
      const variants = Array.isArray(q.answer?.accepted_variants)
        ? q.answer.accepted_variants
        : [];
      const matched = isShortAnswerMatch(studentInput, correct, variants);
      const earned = matched ? qPoints : 0;
      shortScore = round2(shortScore + earned);
      shortDetail[q.id] = {
        answer: studentInput,
        correct,
        is_correct: matched,
        earned,
        max: qPoints,
      };
    } else if (q.part === 'essay') {
      const rubricPoints = Array.isArray(q.answer?.rubric)
        ? q.answer.rubric.reduce((acc, item) => acc + (Number(item.points) || 0), 0)
        : 0;
      const effectiveMax = rubricPoints > 0 ? rubricPoints : qPoints;
      essayMax = round2(essayMax + effectiveMax);
    }
  }

  const essayScore = computeEssayTotal(existingEssayGrading);

  return {
    mc_score: round2(mcScore),
    mc_max: round2(mcMax),
    mc_detail: mcDetail,
    tf_score: round2(tfScore),
    tf_max: round2(tfMax),
    tf_detail: tfDetail,
    short_score: round2(shortScore),
    short_max: round2(shortMax),
    short_detail: shortDetail,
    essay_score: round2(essayScore),
    essay_max: round2(essayMax),
    essay_grading: existingEssayGrading,
  };
}

export function computeEssayTotal(
  essayGrading: Record<string, EssayQuestionGrade> | undefined | null
): number {
  if (!essayGrading) return 0;
  let total = 0;
  for (const grade of Object.values(essayGrading)) {
    const score =
      typeof grade.teacher_adjusted_score === 'number'
        ? grade.teacher_adjusted_score
        : Number(grade.score) || 0;
    total += score;
  }
  return round2(total);
}

export function computeFinalScore(autoScore: AutoScoreBreakdown): number {
  const essayTotal = computeEssayTotal(autoScore.essay_grading);
  return round2(
    (Number(autoScore.mc_score) || 0) +
      (Number(autoScore.tf_score) || 0) +
      (Number(autoScore.short_score) || 0) +
      essayTotal
  );
}
