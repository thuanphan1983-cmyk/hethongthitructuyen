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

export function computeRawTotalScore(autoScore: AutoScoreBreakdown): number {
  const essayTotal = computeEssayTotal(autoScore.essay_grading);
  return round2(
    (Number(autoScore.mc_score) || 0) +
      (Number(autoScore.tf_score) || 0) +
      (Number(autoScore.short_score) || 0) +
      essayTotal
  );
}

export function computeFinalScore(autoScore: AutoScoreBreakdown): number {
  const rawTotal = computeRawTotalScore(autoScore);
  const penaltyPercent = Number(autoScore.penalty_percent) || 0;
  if (autoScore.violation_status === 'violated' || penaltyPercent >= 100) {
    return 0;
  }
  if (penaltyPercent > 0) {
    return round2(Math.max(0, rawTotal * (1 - penaltyPercent / 100)));
  }
  return rawTotal;
}

export const VIOLATION_COOLDOWN_SECONDS = 10 * 60;

export function getCooldownRemainingSeconds(
  disqualifiedAt?: string | null,
  referenceNowMs = Date.now()
): number {
  if (!disqualifiedAt) return 0;
  const disqualifiedMs = new Date(disqualifiedAt).getTime();
  if (Number.isNaN(disqualifiedMs)) return 0;
  const elapsedSec = Math.max(0, Math.floor((referenceNowMs - disqualifiedMs) / 1000));
  return Math.max(0, VIOLATION_COOLDOWN_SECONDS - elapsedSec);
}

export interface AntiCheatPenaltyInput {
  tabSwitchCount?: number;
  penaltyPercent?: number;
  violationStatus?: 'valid' | 'warning_20_percent' | 'violated';
  violationNote?: string;
  hasPreviousViolation?: boolean;
  violationHistoryCount?: number;
}

export function applyAntiCheatPenalty(
  autoScore: AutoScoreBreakdown,
  antiCheat?: AntiCheatPenaltyInput
): AutoScoreBreakdown {
  const rawTotal = computeRawTotalScore(autoScore);
  const prevSwitches = Number(autoScore.tab_switch_count) || 0;
  const tabSwitchCount = Math.max(
    0,
    Math.floor(antiCheat?.tabSwitchCount ?? prevSwitches)
  );

  let penaltyPercent =
    antiCheat?.penaltyPercent !== undefined
      ? Number(antiCheat.penaltyPercent) || 0
      : Number(autoScore.penalty_percent) || 0;

  if (tabSwitchCount >= 2 && penaltyPercent < 100) {
    penaltyPercent = 100;
  } else if (tabSwitchCount === 1 && penaltyPercent < 20) {
    penaltyPercent = 20;
  }

  const violationStatus =
    antiCheat?.violationStatus ||
    (tabSwitchCount >= 2 || penaltyPercent >= 100
      ? 'violated'
      : tabSwitchCount === 1 || penaltyPercent > 0
      ? 'warning_20_percent'
      : autoScore.violation_status || 'valid');

  const hasPreviousViolation =
    antiCheat?.hasPreviousViolation ?? Boolean(autoScore.has_previous_violation);
  const violationHistoryCount = Math.max(
    0,
    Number(antiCheat?.violationHistoryCount ?? autoScore.violation_history_count ?? 0)
  );

  const violationNote =
    antiCheat?.violationNote !== undefined
      ? antiCheat.violationNote
      : autoScore.violation_note ||
        (violationStatus === 'violated'
          ? 'VI PHẠM QUY CHẾ (Chuyển tab lần 2)'
          : violationStatus === 'warning_20_percent'
          ? hasPreviousViolation
            ? 'Trừ 20% điểm (Chuyển tab 1 lần - Từng vi phạm quy chế lần 1)'
            : 'Trừ 20% điểm (Chuyển tab lần 1)'
          : undefined);

  return {
    ...autoScore,
    raw_total_score: rawTotal,
    tab_switch_count: tabSwitchCount,
    penalty_percent: penaltyPercent,
    violation_status: violationStatus,
    ...(hasPreviousViolation ? { has_previous_violation: true } : {}),
    ...(violationHistoryCount > 0 ? { violation_history_count: violationHistoryCount } : {}),
    ...(violationNote ? { violation_note: violationNote } : {}),
  };
}

export function preserveSubmissionAntiCheat(
  newAutoScore: AutoScoreBreakdown,
  existingSubmission?: {
    status?: string;
    tab_switch_count?: number;
    penalty_percent?: number;
    violation_note?: string | null;
    has_previous_violation?: boolean;
    violation_history_count?: number;
    auto_score?: Partial<AutoScoreBreakdown> | null;
  } | null
): AutoScoreBreakdown {
  const existingAuto = existingSubmission?.auto_score;
  const tabSwitchCount = Math.max(
    Number(existingSubmission?.tab_switch_count) || 0,
    Number(existingAuto?.tab_switch_count) || 0,
    Number(newAutoScore.tab_switch_count) || 0
  );
  const penaltyPercent = Math.max(
    Number(existingSubmission?.penalty_percent) || 0,
    Number(existingAuto?.penalty_percent) || 0,
    Number(newAutoScore.penalty_percent) || 0
  );
  const hasPreviousViolation = Boolean(
    existingSubmission?.has_previous_violation ||
      existingAuto?.has_previous_violation ||
      newAutoScore.has_previous_violation
  );
  const violationHistoryCount = Math.max(
    0,
    Number(existingSubmission?.violation_history_count) || 0,
    Number(existingAuto?.violation_history_count) || 0,
    Number(newAutoScore.violation_history_count) || 0
  );
  const violationStatus =
    tabSwitchCount >= 2 ||
    penaltyPercent >= 100 ||
    existingAuto?.violation_status === 'violated' ||
    existingSubmission?.status === 'disqualified_cooldown' ||
    existingSubmission?.status === 'permanently_disqualified'
      ? 'violated'
      : tabSwitchCount === 1 ||
        penaltyPercent > 0 ||
        existingAuto?.violation_status === 'warning_20_percent'
      ? 'warning_20_percent'
      : 'valid';
  const violationNote =
    existingSubmission?.violation_note ||
    existingAuto?.violation_note ||
    newAutoScore.violation_note;

  return applyAntiCheatPenalty(newAutoScore, {
    tabSwitchCount,
    penaltyPercent,
    violationStatus,
    hasPreviousViolation,
    violationHistoryCount,
    ...(violationNote ? { violationNote } : {}),
  });
}

export const OPEN_CLASS_FILTER_ID = '__OPEN_CLASS__';

/**
 * Chuẩn hóa viết hoa chữ cái đầu mỗi từ cho Họ tên tiếng Việt (VD: "  nguyễn  văn an " -> "Nguyễn Văn An").
 */
export function formatVietnamesePersonName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => {
      const chars = Array.from(word);
      if (chars.length === 0) return '';
      return (
        chars[0].toLocaleUpperCase('vi-VN') +
        chars.slice(1).join('').toLocaleLowerCase('vi-VN')
      );
    })
    .join(' ');
}

export function normalizeOpenStudentNameKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeOpenClassName(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  return cleaned || 'Thí sinh tự do';
}

export function getSubmissionDisplayStudent(sub: {
  student_id?: string | null;
  custom_student_name?: string | null;
  custom_class_name?: string | null;
  attempt_number?: number;
  students?: {
    full_name?: string;
    student_code?: string;
    classes?: { name?: string };
  } | null;
  exam_assignments?: { is_open_class?: boolean } | null;
}): {
  fullName: string;
  studentCode: string;
  className: string;
  isOpenStudent: boolean;
} {
  const isOpenStudent = Boolean(
    !sub.student_id || sub.custom_student_name || sub.exam_assignments?.is_open_class
  );
  const fullName =
    (sub.custom_student_name && sub.custom_student_name.trim()) ||
    sub.students?.full_name ||
    (isOpenStudent ? 'Thí sinh tự do' : 'Học sinh');
  const attemptNum = Math.max(1, Number(sub.attempt_number) || 1);
  const studentCode =
    sub.students?.student_code ||
    (isOpenStudent ? (attemptNum >= 2 ? `TD-L${attemptNum}` : 'TỰ DO') : '—');
  const className =
    (sub.custom_class_name && sub.custom_class_name.trim()) ||
    sub.students?.classes?.name ||
    (isOpenStudent ? 'Thí sinh tự do' : '—');

  return { fullName, studentCode, className, isOpenStudent };
}

export type ViolationDisplayCategory =
  | 'valid'
  | 'retake_valid'
  | 'warning_20'
  | 'cooldown_locked'
  | 'permanently_locked'
  | 'violated';

export interface SubmissionViolationSummary {
  tabSwitchCount: number;
  penaltyPercent: number;
  violationStatus: 'valid' | 'warning_20_percent' | 'violated';
  displayCategory: ViolationDisplayCategory;
  hasPreviousViolation: boolean;
  violationHistoryCount: number;
  cooldownRemainingSeconds: number;
  rawScore: number;
  finalScore: number;
  attemptNumber: number;
  isSecondOpenAttempt: boolean;
  statusLabel: string;
  violationNote: string;
}

export function getSubmissionViolationSummary(
  sub: {
    status?: string;
    student_id?: string | null;
    custom_student_name?: string | null;
    attempt_number?: number;
    final_score?: number;
    tab_switch_count?: number;
    penalty_percent?: number;
    violation_note?: string | null;
    disqualified_at?: string | null;
    violation_history_count?: number;
    has_previous_violation?: boolean;
    server_now?: string;
    auto_score?: Partial<AutoScoreBreakdown> | null;
    exam_assignments?: { is_open_class?: boolean } | null;
  },
  referenceNowMs?: number
): SubmissionViolationSummary {
  const auto = sub.auto_score || {};
  const serverNowMs =
    referenceNowMs ??
    (sub.server_now && !Number.isNaN(new Date(sub.server_now).getTime())
      ? new Date(sub.server_now).getTime()
      : Date.now());
  const tabSwitchCount = Math.max(
    0,
    Number(sub.tab_switch_count) || 0,
    Number(auto.tab_switch_count) || 0
  );
  const hasPreviousViolation = Boolean(
    sub.has_previous_violation || auto.has_previous_violation
  );
  const violationHistoryCount = Math.max(
    0,
    Number(sub.violation_history_count) || 0,
    Number(auto.violation_history_count) || 0
  );
  const attemptNumber = Math.max(1, Number(sub.attempt_number) || 1);
  const isOpenStudent = Boolean(
    !sub.student_id || sub.custom_student_name || sub.exam_assignments?.is_open_class
  );
  const isSecondOpenAttempt = isOpenStudent && attemptNumber >= 2;
  const isCooldownLocked = sub.status === 'disqualified_cooldown';
  const isPermanentlyLocked = sub.status === 'permanently_disqualified';
  const cooldownRemainingSeconds = isCooldownLocked
    ? getCooldownRemainingSeconds(sub.disqualified_at, serverNowMs)
    : 0;

  let penaltyPercent = Math.max(
    0,
    Number(sub.penalty_percent) || 0,
    Number(auto.penalty_percent) || 0
  );
  const violationStatus: 'valid' | 'warning_20_percent' | 'violated' =
    isCooldownLocked ||
    isPermanentlyLocked ||
    tabSwitchCount >= 2 ||
    penaltyPercent >= 100 ||
    auto.violation_status === 'violated'
      ? 'violated'
      : tabSwitchCount === 1 || penaltyPercent > 0 || auto.violation_status === 'warning_20_percent'
      ? 'warning_20_percent'
      : 'valid';

  if (violationStatus === 'violated' && penaltyPercent < 100) {
    penaltyPercent = 100;
  } else if (violationStatus === 'warning_20_percent' && penaltyPercent === 0) {
    penaltyPercent = 20;
  }

  const computedRaw = round2(
    (Number(auto.mc_score) || 0) +
      (Number(auto.tf_score) || 0) +
      (Number(auto.short_score) || 0) +
      computeEssayTotal(auto.essay_grading || {})
  );
  const rawScore =
    typeof auto.raw_total_score === 'number' && Number.isFinite(auto.raw_total_score)
      ? round2(auto.raw_total_score)
      : computedRaw;

  const finalScore =
    isCooldownLocked || isPermanentlyLocked
      ? 0
      : typeof sub.final_score === 'number' && Number.isFinite(sub.final_score)
      ? round2(sub.final_score)
      : violationStatus === 'violated'
      ? 0
      : penaltyPercent > 0
      ? round2(Math.max(0, rawScore * (1 - penaltyPercent / 100)))
      : rawScore;

  let displayCategory: ViolationDisplayCategory = 'valid';
  let statusLabel = 'Hợp lệ';

  if (isPermanentlyLocked) {
    displayCategory = 'permanently_locked';
    statusLabel = 'Khóa vĩnh viễn (Vi phạm lần 2)';
  } else if (isCooldownLocked) {
    displayCategory = 'cooldown_locked';
    statusLabel = 'Đang bị khóa 10p (Vi phạm quy chế)';
  } else if (violationStatus === 'violated') {
    displayCategory = 'violated';
    statusLabel =
      violationHistoryCount >= 2
        ? 'Khóa vĩnh viễn (Vi phạm lần 2)'
        : 'Vi phạm quy chế (Chuyển tab 2 lần)';
  } else if (violationStatus === 'warning_20_percent') {
    displayCategory = 'warning_20';
    statusLabel =
      hasPreviousViolation || violationHistoryCount >= 1
        ? 'Trừ 20% điểm - Chuyển tab 1 lần (Từng vi phạm)'
        : 'Trừ 20% điểm - Chuyển tab 1 lần';
  } else if (hasPreviousViolation || violationHistoryCount >= 1) {
    displayCategory = 'retake_valid';
    statusLabel = 'Hợp lệ (Làm lại sau khi vi phạm quy chế lần 1)';
  }

  if (isSecondOpenAttempt) {
    if (displayCategory === 'valid') {
      statusLabel = 'Làm lần 2';
    } else {
      statusLabel = `Làm lần 2 | ${statusLabel}`;
    }
  }

  const violationNote =
    sub.violation_note ||
    auto.violation_note ||
    (isSecondOpenAttempt ||
    isPermanentlyLocked ||
    isCooldownLocked ||
    violationStatus === 'violated' ||
    violationStatus === 'warning_20_percent'
      ? statusLabel
      : '');

  return {
    tabSwitchCount,
    penaltyPercent,
    violationStatus,
    displayCategory,
    hasPreviousViolation: hasPreviousViolation || violationHistoryCount >= 1,
    violationHistoryCount,
    cooldownRemainingSeconds,
    rawScore,
    finalScore,
    attemptNumber,
    isSecondOpenAttempt,
    statusLabel,
    violationNote,
  };
}
