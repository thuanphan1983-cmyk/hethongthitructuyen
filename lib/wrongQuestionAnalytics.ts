import {
  OPEN_CLASS_FILTER_ID,
  getSubmissionDisplayStudent,
  isShortAnswerMatch,
  computeTrueFalsePoints,
} from './scoring';
import type {
  ClassRecord,
  EssayQuestionInput,
  ExamQuestionRecord,
  MultipleChoiceQuestionInput,
  ParsedExamData,
  QuestionPart,
  ShortAnswerQuestionInput,
  SubmissionRecord,
  TrueFalseQuestionInput,
} from './types';

export interface QuestionMistakeStat {
  question: ExamQuestionRecord;
  part: QuestionPart;
  questionNumber: number;
  attemptedCount: number;
  wrongCount: number;
  wrongRate: number;
  avgScoreRatio: number;
  wrongStudents: string[];
  mostCommonWrongChoice: string;
}

export interface ClassMistakeReport {
  classId: string;
  className: string;
  submittedCount: number;
  stats: QuestionMistakeStat[];
}

export const QUESTION_PART_LABEL: Record<QuestionPart, string> = {
  multiple_choice: 'Phần I (TNKQ)',
  true_false: 'Phần II (Đúng/Sai)',
  short_answer: 'Phần III (Trả lời ngắn)',
  essay: 'Phần IV (Tự luận)',
};

function round1(v: number): number {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export function resolveSubmissionClassIdentity(
  sub: SubmissionRecord,
  classes: ClassRecord[]
): { classId: string; className: string } {
  const clsId =
    sub.students?.class_id ||
    sub.exam_assignments?.class_id ||
    (sub.exam_assignments?.is_open_class || !sub.student_id ? OPEN_CLASS_FILTER_ID : 'unknown');

  if (clsId === OPEN_CLASS_FILTER_ID) {
    const custom = sub.custom_class_name?.trim();
    return {
      classId: OPEN_CLASS_FILTER_ID,
      className: custom ? `Lớp tự do (${custom})` : 'Lớp tự do',
    };
  }

  const matched = classes.find((c) => c.id === clsId);
  if (matched) {
    return { classId: matched.id, className: matched.name };
  }
  if (sub.students?.classes?.name) {
    return { classId: clsId, className: sub.students.classes.name };
  }
  if (sub.exam_assignments?.classes?.name) {
    return { classId: clsId, className: sub.exam_assignments.classes.name };
  }
  if (sub.custom_class_name?.trim()) {
    return { classId: clsId, className: sub.custom_class_name.trim() };
  }
  return { classId: clsId, className: 'Chưa phân lớp' };
}

export function computePerQuestionMistakeStats(
  questions: ExamQuestionRecord[],
  submissions: SubmissionRecord[]
): QuestionMistakeStat[] {
  const completedSubs = submissions.filter((s) => s.status !== 'in_progress');
  const results: QuestionMistakeStat[] = [];

  for (const q of questions) {
    let attemptedCount = 0;
    let wrongCount = 0;
    let ratioSum = 0;
    const wrongStudents: string[] = [];
    const wrongChoiceCounts = new Map<string, number>();
    const tfMissedLabelCounts = new Map<'a' | 'b' | 'c' | 'd', number>();

    for (const sub of completedSubs) {
      const disp = getSubmissionDisplayStudent(sub);
      const studentName = disp.fullName;

      if (q.part === 'multiple_choice') {
        attemptedCount += 1;
        const maxPts = Math.max(0.01, Number(q.points) || 0.25);
        const detail = sub.auto_score?.mc_detail?.[q.id];
        const selected = detail
          ? (detail.selected || '').trim().toUpperCase()
          : String(sub.mc_answers?.[q.id] || '').trim().toUpperCase();
        const correct = String(detail?.correct || q.answer?.correct || '').trim().toUpperCase();
        const isCorrect = Boolean(selected && correct && selected === correct);
        const ratio = detail ? Math.min(1, Math.max(0, Number(detail.earned || 0) / maxPts)) : isCorrect ? 1 : 0;
        ratioSum += ratio;

        if (!isCorrect) {
          wrongCount += 1;
          wrongStudents.push(studentName);
          const token = selected ? `Chọn ${selected}` : 'Bỏ trống';
          wrongChoiceCounts.set(token, (wrongChoiceCounts.get(token) || 0) + 1);
        }
      } else if (q.part === 'true_false') {
        attemptedCount += 1;
        const maxPts = Math.max(0.01, Number(q.points) || 1);
        const detail = sub.auto_score?.tf_detail?.[q.id];
        const selectedMap = (detail?.selected || sub.tf_answers?.[q.id] || {}) as Record<
          string,
          boolean | null
        >;
        const correctMap = (detail?.correct || q.answer?.statements || {}) as Record<string, boolean>;
        let rightCount = 0;
        for (const lbl of ['a', 'b', 'c', 'd'] as const) {
          const val = selectedMap[lbl];
          if (typeof val === 'boolean' && val === Boolean(correctMap[lbl])) {
            rightCount += 1;
          } else {
            tfMissedLabelCounts.set(lbl, (tfMissedLabelCounts.get(lbl) || 0) + 1);
          }
        }
        const earned = detail ? Number(detail.earned || 0) : computeTrueFalsePoints(rightCount, maxPts);
        ratioSum += Math.min(1, Math.max(0, earned / maxPts));
        if (rightCount < 4) {
          wrongCount += 1;
          wrongStudents.push(`${studentName} (${rightCount}/4 ý)`);
        }
      } else if (q.part === 'short_answer') {
        attemptedCount += 1;
        const maxPts = Math.max(0.01, Number(q.points) || 0.5);
        const detail = sub.auto_score?.short_detail?.[q.id];
        const rawAns = detail ? String(detail.answer || '') : String(sub.short_answers?.[q.id] || '');
        const expected = String(detail?.correct || q.answer?.correct || '');
        const isOk = detail
          ? Boolean(detail.is_correct)
          : isShortAnswerMatch(rawAns, expected, q.answer?.accepted_variants || []);
        ratioSum += isOk ? 1 : 0;
        if (!isOk) {
          wrongCount += 1;
          wrongStudents.push(studentName);
          const token = rawAns.trim() ? `Điền "${rawAns.trim()}"` : 'Bỏ trống';
          wrongChoiceCounts.set(token, (wrongChoiceCounts.get(token) || 0) + 1);
        }
      } else if (q.part === 'essay') {
        const grade = sub.auto_score?.essay_grading?.[q.id];
        if (!grade) continue;
        attemptedCount += 1;
        const maxPts = Math.max(0.01, Number(grade.max_score || q.points) || 1);
        const earned =
          typeof grade.teacher_adjusted_score === 'number'
            ? grade.teacher_adjusted_score
            : Number(grade.score) || 0;
        const ratio = Math.min(1, Math.max(0, earned / maxPts));
        ratioSum += ratio;
        if (ratio < 0.7) {
          wrongCount += 1;
          wrongStudents.push(`${studentName} (${earned}/${maxPts}đ)`);
        }
      }
    }

    let mostCommonWrongChoice = '';
    if (q.part === 'true_false' && tfMissedLabelCounts.size > 0) {
      const topLabels = Array.from(tfMissedLabelCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([lbl, cnt]) => `ý ${lbl}) (${cnt} HS)`);
      mostCommonWrongChoice = `Hay sai ${topLabels.join(', ')}`;
    } else if (wrongChoiceCounts.size > 0) {
      const topChoice = Array.from(wrongChoiceCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      mostCommonWrongChoice = `${topChoice[0]} (${topChoice[1]} HS)`;
    } else if (q.part === 'essay' && wrongCount > 0) {
      mostCommonWrongChoice = `Điểm < 70% (${wrongCount} HS)`;
    }

    const wrongRate = attemptedCount > 0 ? round1((wrongCount / attemptedCount) * 100) : 0;
    const avgScoreRatio = attemptedCount > 0 ? Math.round((ratioSum / attemptedCount) * 1000) / 1000 : 1;

    results.push({
      question: q,
      part: q.part,
      questionNumber: q.question_number,
      attemptedCount,
      wrongCount,
      wrongRate,
      avgScoreRatio,
      wrongStudents,
      mostCommonWrongChoice,
    });
  }

  return results.sort(
    (a, b) =>
      b.wrongCount - a.wrongCount ||
      b.wrongRate - a.wrongRate ||
      a.avgScoreRatio - b.avgScoreRatio ||
      a.questionNumber - b.questionNumber
  );
}

export function buildClassMistakeReports(params: {
  questions: ExamQuestionRecord[];
  submissions: SubmissionRecord[];
  classes: ClassRecord[];
}): {
  overallReport: ClassMistakeReport;
  classReports: ClassMistakeReport[];
} {
  const completed = params.submissions.filter((s) => s.status !== 'in_progress');
  const byClass = new Map<string, { className: string; subs: SubmissionRecord[] }>();

  for (const sub of completed) {
    const iden = resolveSubmissionClassIdentity(sub, params.classes);
    const bucket = byClass.get(iden.classId);
    if (bucket) {
      bucket.subs.push(sub);
    } else {
      byClass.set(iden.classId, { className: iden.className, subs: [sub] });
    }
  }

  const classReports: ClassMistakeReport[] = Array.from(byClass.entries())
    .map(([classId, info]) => ({
      classId,
      className: info.className,
      submittedCount: info.subs.length,
      stats: computePerQuestionMistakeStats(params.questions, info.subs),
    }))
    .sort((a, b) => a.className.localeCompare(b.className, 'vi'));

  const overallReport: ClassMistakeReport = {
    classId: 'ALL',
    className: 'Tất cả các lớp',
    submittedCount: completed.length,
    stats: computePerQuestionMistakeStats(params.questions, completed),
  };

  return { overallReport, classReports };
}

export function pickDefaultWeakQuestions(
  stats: QuestionMistakeStat[],
  maxSelect = 4
): QuestionMistakeStat[] {
  const missed = stats.filter((s) => s.wrongCount > 0);
  if (missed.length > 0) {
    return missed.slice(0, maxSelect);
  }
  return stats.slice(0, Math.min(maxSelect, stats.length));
}

export function formatClassMistakeReportText(params: {
  examTitle: string;
  report: ClassMistakeReport;
  topLimit?: number;
  remedialTitle?: string;
  remedialExamLink?: string;
}): string {
  const limit = params.topLimit ?? 6;
  const topMissed = params.report.stats.filter((s) => s.wrongCount > 0).slice(0, limit);
  const displayScope =
    params.report.classId === 'ALL'
      ? 'Toàn bộ các lớp'
      : params.report.className.startsWith('Lớp')
      ? params.report.className
      : `Lớp ${params.report.className}`;

  const lines: string[] = [
    `📊 TỔNG HỢP CÁC CÂU HAY SAI — ${displayScope.toUpperCase()}`,
    `📝 Đề kiểm tra: ${params.examTitle} (${params.report.submittedCount} học sinh đã nộp)`,
    '',
  ];

  if (topMissed.length === 0) {
    lines.push('✅ Không có câu nào bị sai nhiều trong phạm vi thống kê.');
  } else {
    lines.push(`⚠️ Top ${topMissed.length} câu có nhiều học sinh sai nhất cần ôn tập lại:`);
    topMissed.forEach((st, idx) => {
      const cleanPrompt = String(st.question.content?.prompt || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 95);
      lines.push(
        `${idx + 1}. Câu ${st.questionNumber} (${QUESTION_PART_LABEL[st.part]}): ${st.wrongCount}/${st.attemptedCount} HS sai (${st.wrongRate}%)${st.mostCommonWrongChoice ? ` — ${st.mostCommonWrongChoice}` : ''}`
      );
      if (cleanPrompt) {
        lines.push(`   Nội dung: ${cleanPrompt}${cleanPrompt.length >= 95 ? '...' : ''}`);
      }
    });
  }

  if (params.remedialExamLink) {
    lines.push('');
    lines.push(
      `🎯 BÀI TẬP ÔN TẬP CỦNG CỐ (${params.remedialTitle || 'Mỗi dạng hay sai 4 câu'}):`
    );
    lines.push(`👉 Học sinh vào làm lại tại đây: ${params.remedialExamLink}`);
  }

  return lines.join('\n');
}

export function mergeRemedialBatchesIntoSingleExam(params: {
  sourceExamTitle: string;
  className: string;
  subject: string;
  variantsPerWeakType: number;
  sourceSummaries: Array<{
    questionNumber: number;
    part: QuestionPart;
    wrongCount: number;
    wrongRate: number;
  }>;
  batches: Array<{
    part: QuestionPart;
    questions:
      | MultipleChoiceQuestionInput[]
      | TrueFalseQuestionInput[]
      | ShortAnswerQuestionInput[]
      | EssayQuestionInput[];
  }>;
}): ParsedExamData {
  const mc: MultipleChoiceQuestionInput[] = [];
  const tf: TrueFalseQuestionInput[] = [];
  const sa: ShortAnswerQuestionInput[] = [];
  const es: EssayQuestionInput[] = [];

  for (const batch of params.batches) {
    if (batch.part === 'multiple_choice') {
      for (const q of batch.questions as MultipleChoiceQuestionInput[]) {
        mc.push({
          ...q,
          question_number: mc.length + 1,
          points: Number(q.points) > 0 ? Number(q.points) : 0.25,
        });
      }
    } else if (batch.part === 'true_false') {
      for (const q of batch.questions as TrueFalseQuestionInput[]) {
        tf.push({
          ...q,
          question_number: tf.length + 1,
          points: Number(q.points) > 0 ? Number(q.points) : 1,
        });
      }
    } else if (batch.part === 'short_answer') {
      for (const q of batch.questions as ShortAnswerQuestionInput[]) {
        sa.push({
          ...q,
          question_number: sa.length + 1,
          points: Number(q.points) > 0 ? Number(q.points) : 0.5,
        });
      }
    } else if (batch.part === 'essay') {
      for (const q of batch.questions as EssayQuestionInput[]) {
        es.push({
          ...q,
          question_number: es.length + 1,
          points: Number(q.points) > 0 ? Number(q.points) : 1,
        });
      }
    }
  }

  const totalCount = mc.length + tf.length + sa.length + es.length;
  // Quy đổi thang điểm đều về 10 điểm chuẩn nếu có nhiều câu
  if (totalCount > 0) {
    const rawTotal =
      mc.reduce((s, q) => s + q.points, 0) +
      tf.reduce((s, q) => s + q.points, 0) +
      sa.reduce((s, q) => s + q.points, 0) +
      es.reduce((s, q) => s + q.points, 0);
    if (rawTotal > 0 && Math.abs(rawTotal - 10) > 0.05) {
      const scale = 10 / rawTotal;
      const roundQuarter = (v: number) => Math.max(0.25, Math.round(v * 4) / 4);
      mc.forEach((q) => {
        q.points = roundQuarter(q.points * scale);
      });
      tf.forEach((q) => {
        q.points = roundQuarter(q.points * scale);
      });
      sa.forEach((q) => {
        q.points = roundQuarter(q.points * scale);
      });
      es.forEach((q) => {
        q.points = roundQuarter(q.points * scale);
      });
    }
  }

  const classTag =
    params.className && params.className !== 'Tất cả các lớp'
      ? params.className.startsWith('Lớp')
        ? params.className
        : `Lớp ${params.className}`
      : 'Củng cố chung';
  const sourceDesc = params.sourceSummaries
    .map((s) => `Câu ${s.questionNumber} (${QUESTION_PART_LABEL[s.part]}, ${s.wrongRate}% sai)`)
    .join('; ');

  return {
    title: `Đề ôn tập củng cố (${classTag}) — ${params.sourceExamTitle}`,
    description: `Tổng hợp ${params.variantsPerWeakType} câu/loại từ các câu hay sai nhất: ${sourceDesc}`,
    subject: params.subject as ParsedExamData['subject'],
    parse_mode: 'extract_with_answers',
    multiple_choice: mc,
    true_false: tf,
    short_answer: sa,
    essay: es,
  };
}
