import { getSubmissionViolationSummary } from './scoring';
import type {
  ClassRecord,
  ExamAssignmentRecord,
  StudentRecord,
  SubmissionRecord,
} from './types';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function pct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 1000) / 10;
}

/**
 * Hiển thị năm học chuẩn Việt Nam (ưu tiên school_year đã lưu; nếu trống, suy ra từ created_at).
 */
export function resolveClassSchoolYear(
  cls?: Pick<ClassRecord, 'school_year' | 'created_at'> | null
): string {
  const saved = cls?.school_year?.trim();
  if (saved) return saved;
  const created = cls?.created_at ? new Date(cls.created_at) : new Date();
  const validDate = Number.isNaN(created.getTime()) ? new Date() : created;
  const year = validDate.getFullYear();
  const month = validDate.getMonth() + 1;
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/**
 * Sắp xếp họ tên tiếng Việt theo thứ tự ABC của Tên riêng trước, sau đó mới tới Họ đệm.
 */
export function compareVietnamesePersonNames(a: string, b: string): number {
  const cleanA = String(a || '').trim().replace(/\s+/g, ' ');
  const cleanB = String(b || '').trim().replace(/\s+/g, ' ');
  const partsA = cleanA.split(' ');
  const partsB = cleanB.split(' ');
  const givenA = partsA[partsA.length - 1] || '';
  const givenB = partsB[partsB.length - 1] || '';
  const byGiven = givenA.localeCompare(givenB, 'vi');
  if (byGiven !== 0) return byGiven;
  return cleanA.localeCompare(cleanB, 'vi');
}

export type SubmittedGradingStatus =
  | 'graded'
  | 'pending_essay'
  | 'cooldown'
  | 'disqualified';

export interface SubmittedStudentRow {
  studentId: string | null;
  orderIndex: number;
  fullName: string;
  studentCode: string;
  submission: SubmissionRecord;
  gradingStatus: SubmittedGradingStatus;
  gradingStatusLabel: string;
  mcScore: number;
  essayScore: number;
  hasEssay: boolean;
  finalScore: number;
  submittedAt: string | null;
}

export interface NotSubmittedStudentRow {
  student: StudentRecord;
  orderIndex: number;
  hasInProgress: boolean;
}

export interface AssignmentClassStats {
  assignmentId: string;
  examId: string;
  examTitle: string;
  totalPoints: number;
  createdAt: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  antiCheatEnabled: boolean;
  totalStudents: number;
  submittedCount: number;
  notSubmittedCount: number;
  passCount: number;
  passRate: number;
  excellentCount: number;
  excellentRate: number;
  goodCount: number;
  goodRate: number;
  averageCount: number;
  averageRate: number;
  weakCount: number;
  weakRate: number;
  avgScore: number;
  maxScore: number | null;
  minScore: number | null;
  submittedStudents: SubmittedStudentRow[];
  notSubmittedStudents: NotSubmittedStudentRow[];
}

export interface MultiExamStudentSummaryRow {
  student: StudentRecord;
  orderIndex: number;
  scoresByAssignmentId: Record<
    string,
    {
      score: number | null;
      statusLabel: string;
      submissionId?: string;
    }
  >;
  completedCount: number;
  averageScore: number | null;
}

export interface ClassAnalyticsSummary {
  classInfo: ClassRecord;
  schoolYear: string;
  totalStudents: number;
  totalAssignments: number;
  assignmentsStats: AssignmentClassStats[];
  multiExamMatrix: MultiExamStudentSummaryRow[];
}

function classifySubmittedStatus(sub: SubmissionRecord): {
  status: SubmittedGradingStatus;
  label: string;
} {
  const auto = sub.auto_score;
  const hasEssay =
    Number(auto?.essay_max || 0) > 0 ||
    Object.keys(auto?.essay_grading || {}).length > 0 ||
    Object.keys(sub.essay_images || {}).length > 0;

  if (sub.status === 'disqualified_cooldown') {
    const vio = getSubmissionViolationSummary(sub);
    return { status: 'cooldown', label: vio.statusLabel };
  }
  if (sub.status === 'permanently_disqualified') {
    return { status: 'disqualified', label: 'Đình chỉ thi' };
  }
  if (sub.status === 'grading_essay' || (sub.status === 'submitted' && hasEssay)) {
    return { status: 'pending_essay', label: 'Chờ chấm tự luận' };
  }
  return { status: 'graded', label: 'Đã chấm xong' };
}

export function buildAssignmentClassStats(
  students: StudentRecord[],
  assignment: ExamAssignmentRecord,
  allSubmissions: SubmissionRecord[]
): AssignmentClassStats {
  const assignSubs = allSubmissions.filter((s) => s.assignment_id === assignment.id);

  // Ánh xạ mỗi học sinh với bài nộp mới nhất / hợp lệ trong phòng thi này
  const subByStudentId = new Map<string, SubmissionRecord>();
  for (const sub of assignSubs) {
    if (!sub.student_id) continue;
    const prev = subByStudentId.get(sub.student_id);
    if (!prev) {
      subByStudentId.set(sub.student_id, sub);
    } else if (prev.status === 'in_progress' && sub.status !== 'in_progress') {
      subByStudentId.set(sub.student_id, sub);
    }
  }

  const submittedStudents: SubmittedStudentRow[] = [];
  const notSubmittedStudents: NotSubmittedStudentRow[] = [];

  students.forEach((student, idx) => {
    const sub = subByStudentId.get(student.id);
    const orderIdx = student.order_index || idx + 1;
    if (sub && sub.status !== 'in_progress') {
      const auto = sub.auto_score;
      const mcScore = round2(
        (Number(auto?.mc_score) || 0) +
          (Number(auto?.tf_score) || 0) +
          (Number(auto?.short_score) || 0)
      );
      const hasEssay =
        Number(auto?.essay_max || 0) > 0 ||
        Object.keys(auto?.essay_grading || {}).length > 0 ||
        Object.keys(sub.essay_images || {}).length > 0;
      const essayScore = round2(Number(auto?.essay_score) || 0);
      const finalScore = round2(Number(sub.final_score ?? 0));
      const { status, label } = classifySubmittedStatus(sub);

      submittedStudents.push({
        studentId: student.id,
        orderIndex: orderIdx,
        fullName: student.full_name,
        studentCode: student.student_code,
        submission: sub,
        gradingStatus: status,
        gradingStatusLabel: label,
        mcScore,
        essayScore,
        hasEssay,
        finalScore,
        submittedAt: sub.submitted_at,
      });
    } else {
      notSubmittedStudents.push({
        student,
        orderIndex: orderIdx,
        hasInProgress: Boolean(sub && sub.status === 'in_progress'),
      });
    }
  });

  // Phòng trường hợp có bài nộp gắn assignment nhưng học sinh không còn trong danh sách lớp
  const classStudentIdSet = new Set(students.map((st) => st.id));
  assignSubs.forEach((sub) => {
    if (sub.status === 'in_progress') return;
    if (sub.student_id && classStudentIdSet.has(sub.student_id)) return;
    if (!sub.student_id && !sub.custom_student_name) return;

    const auto = sub.auto_score;
    const mcScore = round2(
      (Number(auto?.mc_score) || 0) +
        (Number(auto?.tf_score) || 0) +
        (Number(auto?.short_score) || 0)
    );
    const hasEssay =
      Number(auto?.essay_max || 0) > 0 ||
      Object.keys(auto?.essay_grading || {}).length > 0 ||
      Object.keys(sub.essay_images || {}).length > 0;
    const essayScore = round2(Number(auto?.essay_score) || 0);
    const finalScore = round2(Number(sub.final_score ?? 0));
    const { status, label } = classifySubmittedStatus(sub);

    submittedStudents.push({
      studentId: sub.student_id,
      orderIndex: submittedStudents.length + 1,
      fullName: sub.custom_student_name?.trim() || sub.students?.full_name || 'Học sinh',
      studentCode: sub.students?.student_code || '—',
      submission: sub,
      gradingStatus: status,
      gradingStatusLabel: label,
      mcScore,
      essayScore,
      hasEssay,
      finalScore,
      submittedAt: sub.submitted_at,
    });
  });

  const submittedCount = submittedStudents.length;
  const totalStudents = students.length;
  const notSubmittedCount = notSubmittedStudents.length;

  const scores = submittedStudents.map((s) => s.finalScore);
  const excellentCount = scores.filter((sc) => sc >= 8.0).length;
  const goodCount = scores.filter((sc) => sc >= 6.5 && sc < 8.0).length;
  const averageCount = scores.filter((sc) => sc >= 5.0 && sc < 6.5).length;
  const weakCount = scores.filter((sc) => sc < 5.0).length;
  const passCount = excellentCount + goodCount + averageCount;

  const avgScore =
    submittedCount > 0
      ? round2(scores.reduce((acc, v) => acc + v, 0) / submittedCount)
      : 0;
  const maxScore = submittedCount > 0 ? Math.max(...scores) : null;
  const minScore = submittedCount > 0 ? Math.min(...scores) : null;

  return {
    assignmentId: assignment.id,
    examId: assignment.exam_id,
    examTitle: assignment.exams?.title || 'Đề kiểm tra',
    totalPoints: Number(assignment.exams?.total_points ?? 10) || 10,
    createdAt: assignment.created_at,
    startTime: assignment.start_time,
    endTime: assignment.end_time,
    durationMinutes: assignment.duration_minutes,
    antiCheatEnabled: assignment.anti_cheat_enabled !== false,
    totalStudents,
    submittedCount,
    notSubmittedCount,
    passCount,
    passRate: pct(passCount, submittedCount),
    excellentCount,
    excellentRate: pct(excellentCount, submittedCount),
    goodCount,
    goodRate: pct(goodCount, submittedCount),
    averageCount,
    averageRate: pct(averageCount, submittedCount),
    weakCount,
    weakRate: pct(weakCount, submittedCount),
    avgScore,
    maxScore,
    minScore,
    submittedStudents,
    notSubmittedStudents,
  };
}

export function buildClassAnalyticsSummary(
  classInfo: ClassRecord,
  students: StudentRecord[],
  assignments: ExamAssignmentRecord[],
  submissions: SubmissionRecord[]
): ClassAnalyticsSummary {
  const sortedAssignments = [...assignments].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );

  const assignmentsStats = sortedAssignments.map((assign) =>
    buildAssignmentClassStats(students, assign, submissions)
  );

  const statsMapByAssignAndStudent = new Map<string, SubmittedStudentRow>();
  assignmentsStats.forEach((aStat) => {
    aStat.submittedStudents.forEach((row) => {
      if (row.studentId) {
        statsMapByAssignAndStudent.set(`${aStat.assignmentId}::${row.studentId}`, row);
      }
    });
  });

  const multiExamMatrix: MultiExamStudentSummaryRow[] = students.map((student, idx) => {
    const scoresByAssignmentId: MultiExamStudentSummaryRow['scoresByAssignmentId'] = {};
    const validScores: number[] = [];

    sortedAssignments.forEach((assign) => {
      const match = statsMapByAssignAndStudent.get(`${assign.id}::${student.id}`);
      if (match) {
        validScores.push(match.finalScore);
        scoresByAssignmentId[assign.id] = {
          score: match.finalScore,
          statusLabel: match.gradingStatusLabel,
          submissionId: match.submission.id,
        };
      } else {
        scoresByAssignmentId[assign.id] = {
          score: null,
          statusLabel: 'Chưa thi',
        };
      }
    });

    const averageScore =
      validScores.length > 0
        ? round2(validScores.reduce((acc, s) => acc + s, 0) / validScores.length)
        : null;

    return {
      student,
      orderIndex: student.order_index || idx + 1,
      scoresByAssignmentId,
      completedCount: validScores.length,
      averageScore,
    };
  });

  return {
    classInfo,
    schoolYear: resolveClassSchoolYear(classInfo),
    totalStudents: students.length,
    totalAssignments: sortedAssignments.length,
    assignmentsStats,
    multiExamMatrix,
  };
}

export function buildZaloMissingStudentsMessage(
  className: string,
  examTitle: string,
  missing: NotSubmittedStudentRow[]
): string {
  const listText = missing
    .map((item, idx) => `${idx + 1}. ${item.student.full_name}`)
    .join(', ');
  return `Danh sách học sinh lớp ${className} chưa làm đề ${examTitle}: ${listText}`;
}

export function buildAssignmentClassExcelRows(
  className: string,
  students: StudentRecord[],
  stat: AssignmentClassStats
): Array<Record<string, string | number>> {
  const submittedByStudentId = new Map<string, SubmittedStudentRow>();
  stat.submittedStudents.forEach((row) => {
    if (row.studentId) {
      submittedByStudentId.set(row.studentId, row);
    }
  });

  const rows: Array<Record<string, string | number>> = students.map((st, idx) => {
    const subRow = submittedByStudentId.get(st.id);
    if (subRow) {
      return {
        STT: st.order_index || idx + 1,
        'Số báo danh': st.student_code,
        'Họ và tên': st.full_name,
        Lớp: className,
        'Trạng thái': subRow.gradingStatusLabel,
        'Điểm TN': subRow.mcScore,
        'Điểm TL': subRow.hasEssay ? subRow.essayScore : '—',
        'Tổng điểm': subRow.finalScore,
        'Thời gian nộp': subRow.submittedAt
          ? new Date(subRow.submittedAt).toLocaleString('vi-VN')
          : '',
      };
    }

    return {
      STT: st.order_index || idx + 1,
      'Số báo danh': st.student_code,
      'Họ và tên': st.full_name,
      Lớp: className,
      'Trạng thái': 'Chưa tham gia',
      'Điểm TN': 'Chưa tham gia',
      'Điểm TL': 'Chưa tham gia',
      'Tổng điểm': 'Chưa tham gia',
      'Thời gian nộp': '',
    };
  });

  // Thêm thí sinh ngoài danh sách (nếu có)
  const classIds = new Set(students.map((st) => st.id));
  stat.submittedStudents.forEach((subRow) => {
    if (subRow.studentId && classIds.has(subRow.studentId)) return;
    rows.push({
      STT: rows.length + 1,
      'Số báo danh': subRow.studentCode,
      'Họ và tên': subRow.fullName,
      Lớp: className,
      'Trạng thái': subRow.gradingStatusLabel,
      'Điểm TN': subRow.mcScore,
      'Điểm TL': subRow.hasEssay ? subRow.essayScore : '—',
      'Tổng điểm': subRow.finalScore,
      'Thời gian nộp': subRow.submittedAt
        ? new Date(subRow.submittedAt).toLocaleString('vi-VN')
        : '',
    });
  });

  return rows;
}
