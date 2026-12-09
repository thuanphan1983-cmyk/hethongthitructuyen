import type { SupabaseClient } from '@supabase/supabase-js';
import {
  OPEN_CLASS_FILTER_ID,
  formatVietnamesePersonName,
  normalizeOpenClassName,
  normalizeOpenStudentNameKey,
} from './scoring';
import { normalizeExamSubject } from './subjects';
import type {
  AssignmentSolutionVisibility,
  AutoScoreBreakdown,
  ClassCenterData,
  ClassRecord,
  EssayIntegrityReviewSummary,
  ExamAssignmentRecord,
  ExamQuestionRecord,
  ExamRecord,
  ParsedExamData,
  StudentRecord,
  SubmissionRecord,
} from './types';

function normalizeLocalSolutionVisibility(raw: unknown): AssignmentSolutionVisibility {
  return raw === 'after_exam_end' ? 'after_exam_end' : 'on_submit';
}

export type DatabaseHandle = SupabaseClient | 'neon' | null;

async function callNeonDbApi<T>(
  action: string,
  payload?: Record<string, unknown>
): Promise<T> {
  const response = await fetch('/api/db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, payload }),
  });

  const result = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      result.error || `Lỗi kết nối cơ sở dữ liệu Neon Postgres (HTTP ${response.status}).`
    );
  }

  return result.data as T;
}

const LOCAL_DB_KEY = 'thuanphan_local_db_v1';
const ROOT_TEACHER_ID = 'admin_thuan';

let activeTeacherId = ROOT_TEACHER_ID;

export function setActiveTeacherId(teacherId?: string | null): void {
  const cleaned = (teacherId || '').trim();
  activeTeacherId = cleaned || ROOT_TEACHER_ID;
}

export function getActiveTeacherId(): string {
  return activeTeacherId;
}

function getScopedLocalDbKey(): string {
  return activeTeacherId === ROOT_TEACHER_ID
    ? LOCAL_DB_KEY
    : `${LOCAL_DB_KEY}::${activeTeacherId}`;
}

interface LocalDatabaseState {
  classes: ClassRecord[];
  students: StudentRecord[];
  exams: ExamRecord[];
  exam_questions: ExamQuestionRecord[];
  exam_assignments: ExamAssignmentRecord[];
  submissions: SubmissionRecord[];
  essay_reviews?: Record<string, EssayIntegrityReviewSummary>;
}

function emptyLocalDb(): LocalDatabaseState {
  return {
    classes: [],
    students: [],
    exams: [],
    exam_questions: [],
    exam_assignments: [],
    submissions: [],
    essay_reviews: {},
  };
}

function readLocalDb(): LocalDatabaseState {
  if (typeof window === 'undefined') return emptyLocalDb();
  try {
    const raw = localStorage.getItem(getScopedLocalDbKey());
    if (!raw) return emptyLocalDb();
    const parsed = JSON.parse(raw) as Partial<LocalDatabaseState>;
    return {
      classes: Array.isArray(parsed.classes) ? parsed.classes : [],
      students: Array.isArray(parsed.students) ? parsed.students : [],
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
      exam_questions: Array.isArray(parsed.exam_questions) ? parsed.exam_questions : [],
      exam_assignments: Array.isArray(parsed.exam_assignments)
        ? parsed.exam_assignments
        : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      essay_reviews:
        parsed.essay_reviews && typeof parsed.essay_reviews === 'object'
          ? parsed.essay_reviews
          : {},
    };
  } catch {
    return emptyLocalDb();
  }
}

function writeLocalDb(db: LocalDatabaseState): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(getScopedLocalDbKey(), JSON.stringify(db));
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// Dashboard
// ============================================================================
export async function fetchDashboardData(supabase: DatabaseHandle): Promise<{
  classesCount: number;
  studentsCount: number;
  examsCount: number;
  submissionsCount: number;
  openAssignments: ExamAssignmentRecord[];
  schemaError: boolean;
}> {
  if (supabase === 'neon') {
    return callNeonDbApi('fetchDashboardData');
  }
  if (!supabase) {
    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    const openAssignments = db.exam_assignments
      .filter((a) => a.end_time >= nowIso)
      .map((a) => ({
        ...a,
        exams: db.exams.find((e) => e.id === a.exam_id),
        classes: db.classes.find((c) => c.id === a.class_id),
      }))
      .sort((a, b) => a.start_time.localeCompare(b.start_time));

    return {
      classesCount: db.classes.length,
      studentsCount: db.students.length,
      examsCount: db.exams.length,
      submissionsCount: db.submissions.length,
      openAssignments,
      schemaError: false,
    };
  }

  const tid = getActiveTeacherId();
  const [classesRes, studentsRes, examsRes, submissionsRes, assignmentsRes] =
    await Promise.all([
      supabase.from('classes').select('id', { count: 'exact', head: true }).eq('teacher_id', tid),
      supabase.from('students').select('id', { count: 'exact', head: true }).eq('teacher_id', tid),
      supabase.from('exams').select('id', { count: 'exact', head: true }).eq('teacher_id', tid),
      supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('teacher_id', tid),
      supabase
        .from('exam_assignments')
        .select('*, exams(*), classes(*)')
        .eq('teacher_id', tid)
        .gte('end_time', new Date().toISOString())
        .order('start_time', { ascending: true }),
    ]);

  let schemaError = false;
  if (classesRes.error) {
    const msg = classesRes.error.message.toLowerCase();
    if (
      msg.includes('relation') ||
      msg.includes('does not exist') ||
      msg.includes('schema cache')
    ) {
      schemaError = true;
    }
  }

  return {
    classesCount: classesRes.count || 0,
    studentsCount: studentsRes.count || 0,
    examsCount: examsRes.count || 0,
    submissionsCount: submissionsRes.count || 0,
    openAssignments: (assignmentsRes.data || []) as ExamAssignmentRecord[],
    schemaError,
  };
}

// ============================================================================
// Classes & Students
// ============================================================================
export async function listClasses(
  supabase: DatabaseHandle
): Promise<ClassRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('listClasses');
  }
  if (!supabase) {
    const db = readLocalDb();
    return [...db.classes]
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .map((c) => ({
        ...c,
        students_count: db.students.filter((s) => s.class_id === c.id).length,
        assignments_count: db.exam_assignments.filter((a) => a.class_id === c.id).length,
      }));
  }
  const tid = getActiveTeacherId();
  const [clsRes, stuRes, assignRes] = await Promise.all([
    supabase
      .from('classes')
      .select('*')
      .eq('teacher_id', tid)
      .order('name', { ascending: true }),
    supabase.from('students').select('class_id').eq('teacher_id', tid),
    supabase
      .from('exam_assignments')
      .select('class_id')
      .eq('teacher_id', tid)
      .not('class_id', 'is', null),
  ]);
  if (clsRes.error) throw new Error(clsRes.error.message);

  const studentCounts = new Map<string, number>();
  ((stuRes.data || []) as Array<{ class_id: string }>).forEach((r) => {
    studentCounts.set(r.class_id, (studentCounts.get(r.class_id) || 0) + 1);
  });
  const assignCounts = new Map<string, number>();
  ((assignRes.data || []) as Array<{ class_id: string }>).forEach((r) => {
    if (r.class_id) {
      assignCounts.set(r.class_id, (assignCounts.get(r.class_id) || 0) + 1);
    }
  });

  return ((clsRes.data || []) as ClassRecord[]).map((c) => ({
    ...c,
    students_count: studentCounts.get(c.id) || 0,
    assignments_count: assignCounts.get(c.id) || 0,
  }));
}

export async function createClass(
  supabase: DatabaseHandle,
  name: string,
  schoolYear?: string | null
): Promise<ClassRecord> {
  const trimmed = name.trim();
  const cleanYear = schoolYear?.trim() || null;
  if (supabase === 'neon') {
    return callNeonDbApi('createClass', {
      name: trimmed,
      ...(cleanYear ? { schoolYear: cleanYear } : {}),
    });
  }
  if (!supabase) {
    const db = readLocalDb();
    if (db.classes.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new Error(`Lớp "${trimmed}" đã tồn tại.`);
    }
    const created: ClassRecord = {
      id: makeUuid(),
      name: trimmed,
      school_year: cleanYear,
      teacher_id: getActiveTeacherId(),
      students_count: 0,
      assignments_count: 0,
      created_at: new Date().toISOString(),
    };
    db.classes.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await supabase
    .from('classes')
    .insert({ name: trimmed, school_year: cleanYear, teacher_id: getActiveTeacherId() })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(`Lớp "${trimmed}" đã tồn tại.`);
    }
    throw new Error(error.message);
  }
  return data as ClassRecord;
}

export async function updateClass(
  supabase: DatabaseHandle,
  classId: string,
  patch: { name?: string; school_year?: string | null }
): Promise<ClassRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('updateClass', { classId, ...patch });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.classes.findIndex((c) => c.id === classId);
    if (idx < 0) throw new Error('Không tìm thấy lớp học.');
    const nextName =
      patch.name !== undefined && patch.name.trim()
        ? patch.name.trim()
        : db.classes[idx].name;
    if (
      db.classes.some(
        (c, i) => i !== idx && c.name.toLowerCase() === nextName.toLowerCase()
      )
    ) {
      throw new Error(`Lớp "${nextName}" đã tồn tại.`);
    }
    const nextYear =
      patch.school_year !== undefined
        ? patch.school_year?.trim() || null
        : db.classes[idx].school_year ?? null;
    db.classes[idx] = {
      ...db.classes[idx],
      name: nextName,
      school_year: nextYear,
    };
    writeLocalDb(db);
    return db.classes[idx];
  }

  const updatePayload: Record<string, unknown> = {};
  if (patch.name !== undefined && patch.name.trim()) {
    updatePayload.name = patch.name.trim();
  }
  if (patch.school_year !== undefined) {
    updatePayload.school_year = patch.school_year?.trim() || null;
  }
  const { data, error } = await supabase
    .from('classes')
    .update(updatePayload)
    .eq('id', classId)
    .eq('teacher_id', getActiveTeacherId())
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Không thể cập nhật lớp học.');
  return data as ClassRecord;
}

export async function upsertClassByName(
  supabase: DatabaseHandle,
  name: string
): Promise<ClassRecord> {
  const trimmed = name.trim();
  if (supabase === 'neon') {
    return callNeonDbApi('upsertClassByName', { name: trimmed });
  }
  if (!supabase) {
    const db = readLocalDb();
    const existing = db.classes.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return existing;
    return createClass(null, trimmed);
  }
  const { data, error } = await supabase
    .from('classes')
    .upsert(
      { name: trimmed, teacher_id: getActiveTeacherId() },
      { onConflict: 'teacher_id,name' }
    )
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Không thể tạo lớp.');
  return data as ClassRecord;
}

export async function deleteClass(
  supabase: DatabaseHandle,
  classId: string
): Promise<void> {
  if (supabase === 'neon') {
    return callNeonDbApi('deleteClass', { classId });
  }
  if (!supabase) {
    const db = readLocalDb();
    const deletedAssignIds = new Set(
      db.exam_assignments.filter((a) => a.class_id === classId).map((a) => a.id)
    );
    db.classes = db.classes.filter((c) => c.id !== classId);
    db.students = db.students.filter((s) => s.class_id !== classId);
    db.exam_assignments = db.exam_assignments.filter((a) => a.class_id !== classId);
    db.submissions = db.submissions.filter(
      (s) => !deletedAssignIds.has(s.assignment_id)
    );
    writeLocalDb(db);
    return;
  }
  const { error } = await supabase
    .from('classes')
    .delete()
    .eq('id', classId)
    .eq('teacher_id', getActiveTeacherId());
  if (error) throw new Error(error.message);
}

export async function listStudentsByClass(
  supabase: DatabaseHandle,
  classId: string,
  assignmentId?: string
): Promise<StudentRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('listStudentsByClass', {
      classId,
      ...(assignmentId ? { assignmentId } : {}),
    });
  }
  if (!supabase) {
    return readLocalDb()
      .students.filter((s) => s.class_id === classId)
      .sort(
        (a, b) =>
          (a.order_index || 0) - (b.order_index || 0) ||
          a.full_name.localeCompare(b.full_name, 'vi')
      );
  }
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .eq('class_id', classId)
    .order('order_index', { ascending: true })
    .order('full_name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as StudentRecord[];
}

export async function upsertStudents(
  supabase: DatabaseHandle,
  rows: Array<{
    id?: string;
    class_id: string;
    order_index: number;
    full_name: string;
    student_code: string;
    access_code: string | null;
  }>
): Promise<void> {
  const dedupedMap = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const normalizedCode = String(row.student_code || '').trim().toUpperCase();
    const normalizedName = String(row.full_name || '').trim();
    if (!row.class_id || !normalizedCode || !normalizedName) continue;
    dedupedMap.set(`${row.class_id}::${normalizedCode}`, {
      ...row,
      full_name: normalizedName,
      student_code: normalizedCode,
      access_code: row.access_code ? String(row.access_code).trim() : null,
    });
  }
  const uniqueRows = Array.from(dedupedMap.values());
  if (uniqueRows.length === 0) return;

  if (supabase === 'neon') {
    return callNeonDbApi('upsertStudents', { rows: uniqueRows });
  }
  if (!supabase) {
    const db = readLocalDb();
    const now = new Date().toISOString();
    for (const row of uniqueRows) {
      const idx = db.students.findIndex(
        (s) =>
          s.class_id === row.class_id &&
          s.student_code.toUpperCase() === row.student_code.toUpperCase()
      );
      if (idx >= 0) {
        db.students[idx] = {
          ...db.students[idx],
          order_index: row.order_index,
          full_name: row.full_name,
          student_code: row.student_code.toUpperCase(),
          access_code: row.access_code,
        };
      } else {
        db.students.push({
          id: row.id || makeUuid(),
          class_id: row.class_id,
          order_index: row.order_index,
          full_name: row.full_name,
          student_code: row.student_code.toUpperCase(),
          access_code: row.access_code,
          created_at: now,
        });
      }
    }
    writeLocalDb(db);
    return;
  }

  const tid = getActiveTeacherId();
  const rowsWithTeacher = uniqueRows.map((r) => ({ ...r, teacher_id: tid }));
  const { error } = await supabase
    .from('students')
    .upsert(rowsWithTeacher, { onConflict: 'class_id,student_code' });
  if (error) throw new Error(error.message);
}

export async function updateStudent(
  supabase: DatabaseHandle,
  studentId: string,
  patch: {
    full_name?: string;
    student_code?: string;
    access_code?: string | null;
    order_index?: number;
    handwriting_sample_url?: string | null;
    handwriting_sample_note?: string | null;
    handwriting_sample_updated_at?: string | null;
  }
): Promise<StudentRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('updateStudent', { studentId, ...patch });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.students.findIndex((s) => s.id === studentId);
    if (idx < 0) throw new Error('Không tìm thấy học sinh.');
    const cur = db.students[idx];
    const nextCode =
      patch.student_code !== undefined && patch.student_code.trim()
        ? patch.student_code.trim().toUpperCase()
        : cur.student_code;
    if (
      db.students.some(
        (s, i) =>
          i !== idx &&
          s.class_id === cur.class_id &&
          s.student_code.toUpperCase() === nextCode
      )
    ) {
      throw new Error(`Số báo danh "${nextCode}" đã tồn tại trong lớp.`);
    }
    const nextSampleUrl =
      patch.handwriting_sample_url !== undefined
        ? patch.handwriting_sample_url?.trim() || null
        : cur.handwriting_sample_url ?? null;
    db.students[idx] = {
      ...cur,
      full_name:
        patch.full_name !== undefined && patch.full_name.trim()
          ? patch.full_name.trim()
          : cur.full_name,
      student_code: nextCode,
      access_code:
        patch.access_code !== undefined
          ? patch.access_code?.trim() || null
          : cur.access_code,
      order_index:
        patch.order_index !== undefined
          ? Math.max(0, Number(patch.order_index) || 0)
          : cur.order_index,
      handwriting_sample_url: nextSampleUrl,
      handwriting_sample_note:
        patch.handwriting_sample_note !== undefined
          ? patch.handwriting_sample_note?.trim() || null
          : cur.handwriting_sample_note ?? null,
      handwriting_sample_updated_at:
        patch.handwriting_sample_updated_at !== undefined
          ? patch.handwriting_sample_updated_at
          : patch.handwriting_sample_url !== undefined
          ? nextSampleUrl
            ? new Date().toISOString()
            : null
          : cur.handwriting_sample_updated_at ?? null,
    };
    writeLocalDb(db);
    return db.students[idx];
  }

  const updatePayload: Record<string, unknown> = {};
  if (patch.full_name !== undefined && patch.full_name.trim()) {
    updatePayload.full_name = patch.full_name.trim();
  }
  if (patch.student_code !== undefined && patch.student_code.trim()) {
    updatePayload.student_code = patch.student_code.trim().toUpperCase();
  }
  if (patch.access_code !== undefined) {
    updatePayload.access_code = patch.access_code?.trim() || null;
  }
  if (patch.order_index !== undefined) {
    updatePayload.order_index = Math.max(0, Number(patch.order_index) || 0);
  }
  if (patch.handwriting_sample_url !== undefined) {
    const trimmedSample = patch.handwriting_sample_url?.trim() || null;
    updatePayload.handwriting_sample_url = trimmedSample;
    updatePayload.handwriting_sample_updated_at =
      patch.handwriting_sample_updated_at !== undefined
        ? patch.handwriting_sample_updated_at
        : trimmedSample
        ? new Date().toISOString()
        : null;
  }
  if (patch.handwriting_sample_note !== undefined) {
    updatePayload.handwriting_sample_note = patch.handwriting_sample_note?.trim() || null;
  }
  const { data, error } = await supabase
    .from('students')
    .update(updatePayload)
    .eq('id', studentId)
    .eq('teacher_id', getActiveTeacherId())
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Không thể cập nhật học sinh.');
  return data as StudentRecord;
}

export async function deleteStudent(
  supabase: DatabaseHandle,
  studentId: string
): Promise<void> {
  if (supabase === 'neon') {
    return callNeonDbApi('deleteStudent', { studentId });
  }
  if (!supabase) {
    const db = readLocalDb();
    db.students = db.students.filter((s) => s.id !== studentId);
    db.submissions = db.submissions.filter((sub) => sub.student_id !== studentId);
    writeLocalDb(db);
    return;
  }
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
    .eq('teacher_id', getActiveTeacherId());
  if (error) throw new Error(error.message);
}

// ============================================================================
// Exams & Questions
// ============================================================================
export async function listExams(
  supabase: DatabaseHandle
): Promise<ExamRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('listExams');
  }
  if (!supabase) {
    const localDb = readLocalDb();
    const counts = new Map<string, number>();
    for (const q of localDb.exam_questions) {
      counts.set(q.exam_id, (counts.get(q.exam_id) || 0) + 1);
    }
    return [...localDb.exams]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((ex) => ({
        ...ex,
        question_count: counts.get(ex.id) ?? 0,
      }));
  }
  const { data, error } = await supabase
    .from('exams')
    .select('*, exam_questions(count)')
    .eq('teacher_id', getActiveTeacherId())
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data || []) as Array<ExamRecord & { exam_questions?: Array<{ count?: number }> }>).map(
    (row) => {
      const countVal = Array.isArray(row.exam_questions)
        ? Number(row.exam_questions[0]?.count ?? 0)
        : undefined;
      const { exam_questions: _ignored, ...rest } = row;
      void _ignored;
      return {
        ...rest,
        ...(countVal !== undefined && Number.isFinite(countVal)
          ? { question_count: countVal }
          : {}),
      };
    }
  );
}

export async function listExamQuestions(
  supabase: DatabaseHandle,
  examId: string
): Promise<ExamQuestionRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('listExamQuestions', { examId });
  }
  if (!supabase) {
    return readLocalDb()
      .exam_questions.filter((q) => q.exam_id === examId)
      .sort((a, b) => a.question_number - b.question_number);
  }
  const { data, error } = await supabase
    .from('exam_questions')
    .select('*')
    .eq('exam_id', examId)
    .order('question_number', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as ExamQuestionRecord[];
}

export async function saveExamWithQuestions(
  supabase: DatabaseHandle,
  params: {
    editingExamId: string | null;
    examData: ParsedExamData;
    sourceFilename: string | null;
  }
): Promise<{ examId: string; questionCount: number }> {
  if (supabase === 'neon') {
    return callNeonDbApi('saveExamWithQuestions', params);
  }
  const { editingExamId, examData, sourceFilename } = params;
  const totalPoints =
    Math.round(
      (examData.multiple_choice.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.true_false.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.short_answer.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.essay.reduce((s, q) => s + (Number(q.points) || 0), 0)) *
        100
    ) / 100;

  const buildQuestions = (examId: string): ExamQuestionRecord[] => {
    const now = new Date().toISOString();
    const list: ExamQuestionRecord[] = [];
    const figureFields = (q: {
      figure_svg?: string;
      figure_url?: string;
      cognitive_level?: 'NB' | 'TH' | 'VD' | 'VDC';
      variation_table?: ExamQuestionRecord['content']['variation_table'];
      function_graph?: ExamQuestionRecord['content']['function_graph'];
      shared_passage_id?: string;
      shared_passage_title?: string;
      shared_passage?: string;
      audit?: ExamQuestionRecord['content']['audit'];
      spec_code?: string;
      spec_unit?: string;
      spec_yccd?: string;
    }) => ({
      ...(q.figure_svg ? { figure_svg: q.figure_svg } : {}),
      ...(q.figure_url ? { figure_url: q.figure_url } : {}),
      ...(q.cognitive_level ? { cognitive_level: q.cognitive_level } : {}),
      ...(q.variation_table ? { variation_table: q.variation_table } : {}),
      ...(q.function_graph ? { function_graph: q.function_graph } : {}),
      ...(q.shared_passage_id ? { shared_passage_id: q.shared_passage_id } : {}),
      ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
      ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
      ...(q.audit ? { audit: q.audit } : {}),
      ...(q.spec_code ? { spec_code: q.spec_code } : {}),
      ...(q.spec_unit ? { spec_unit: q.spec_unit } : {}),
      ...(q.spec_yccd ? { spec_yccd: q.spec_yccd } : {}),
    });

    examData.multiple_choice.forEach((q, idx) => {
      list.push({
        id: makeUuid(),
        exam_id: examId,
        part: 'multiple_choice',
        question_number: idx + 1,
        points: Number(q.points) || 0.25,
        content: { prompt: q.prompt, ...figureFields(q), options: q.options },
        answer: {
          correct: q.correct_answer,
          explanation: q.explanation,
          ...(q.answer_source ? { answer_source: q.answer_source } : {}),
        },
        created_at: now,
      });
    });

    examData.true_false.forEach((q, idx) => {
      const statementAnswers: Record<'a' | 'b' | 'c' | 'd', boolean> = {
        a: false,
        b: false,
        c: false,
        d: false,
      };
      q.statements.forEach((st) => {
        statementAnswers[st.label] = Boolean(st.is_true);
      });
      list.push({
        id: makeUuid(),
        exam_id: examId,
        part: 'true_false',
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        content: {
          prompt: q.prompt,
          ...figureFields(q),
          statements: q.statements.map((st) => ({
            label: st.label,
            text: st.text,
          })),
        },
        answer: {
          statements: statementAnswers,
          explanation: q.explanation,
          ...(q.answer_source ? { answer_source: q.answer_source } : {}),
        },
        created_at: now,
      });
    });

    examData.short_answer.forEach((q, idx) => {
      list.push({
        id: makeUuid(),
        exam_id: examId,
        part: 'short_answer',
        question_number: idx + 1,
        points: Number(q.points) || 0.5,
        content: { prompt: q.prompt, ...figureFields(q) },
        answer: {
          correct: q.correct_answer,
          accepted_variants: q.accepted_variants,
          explanation: q.explanation,
          ...(q.answer_source ? { answer_source: q.answer_source } : {}),
        },
        created_at: now,
      });
    });

    examData.essay.forEach((q, idx) => {
      list.push({
        id: makeUuid(),
        exam_id: examId,
        part: 'essay',
        question_number: idx + 1,
        points: Number(q.points) || 1.0,
        content: { prompt: q.prompt, ...figureFields(q) },
        answer: {
          solution: q.solution,
          rubric: q.rubric,
          ...(q.answer_source ? { answer_source: q.answer_source } : {}),
        },
        created_at: now,
      });
    });

    return list;
  };

  const resolvedSubject = normalizeExamSubject(
    examData.subject,
    `${examData.title || ''} ${examData.description || ''}`
  );
  const resolvedTitle = examData.title.trim() || `Đề kiểm tra môn ${resolvedSubject}`;
  const resolvedDescription = examData.description.trim() || null;

  if (!supabase) {
    const db = readLocalDb();
    let targetExamId = editingExamId;

    if (targetExamId) {
      const idx = db.exams.findIndex((e) => e.id === targetExamId);
      if (idx >= 0) {
        db.exams[idx] = {
          ...db.exams[idx],
          title: resolvedTitle,
          description: resolvedDescription,
          subject: resolvedSubject,
          total_points: totalPoints,
        };
      }
      db.exam_questions = db.exam_questions.filter(
        (q) => q.exam_id !== targetExamId
      );
    } else {
      targetExamId = makeUuid();
      db.exams.unshift({
        id: targetExamId,
        title: resolvedTitle,
        description: resolvedDescription,
        subject: resolvedSubject,
        total_points: totalPoints,
        source_filename: sourceFilename,
        created_at: new Date().toISOString(),
      });
    }

    const questionRows = buildQuestions(targetExamId);
    db.exam_questions.push(...questionRows);
    writeLocalDb(db);
    return { examId: targetExamId, questionCount: questionRows.length };
  }

  let targetExamId = editingExamId;
  const tid = getActiveTeacherId();
  if (targetExamId) {
    let { error: updateErr } = await supabase
      .from('exams')
      .update({
        title: resolvedTitle,
        description: resolvedDescription,
        subject: resolvedSubject,
        total_points: totalPoints,
      })
      .eq('id', targetExamId)
      .eq('teacher_id', tid);
    if (updateErr && /subject/i.test(updateErr.message || '')) {
      const retry = await supabase
        .from('exams')
        .update({
          title: resolvedTitle,
          description: resolvedDescription,
          total_points: totalPoints,
        })
        .eq('id', targetExamId)
        .eq('teacher_id', tid);
      updateErr = retry.error;
    }
    if (updateErr) throw new Error(updateErr.message);

    await supabase.from('exam_questions').delete().eq('exam_id', targetExamId);
  } else {
    let { data: insertedExam, error: examErr } = await supabase
      .from('exams')
      .insert({
        title: resolvedTitle,
        description: resolvedDescription,
        subject: resolvedSubject,
        total_points: totalPoints,
        source_filename: sourceFilename,
        teacher_id: tid,
      })
      .select('*')
      .single();

    if (examErr && /subject/i.test(examErr.message || '')) {
      const retry = await supabase
        .from('exams')
        .insert({
          title: resolvedTitle,
          description: resolvedDescription,
          total_points: totalPoints,
          source_filename: sourceFilename,
          teacher_id: tid,
        })
        .select('*')
        .single();
      insertedExam = retry.data;
      examErr = retry.error;
    }

    if (examErr || !insertedExam) {
      throw new Error(examErr?.message || 'Không thể lưu thông tin đề thi.');
    }
    targetExamId = insertedExam.id as string;
  }

  const questionRows = buildQuestions(targetExamId).map(
    ({ id: _omit, created_at: _c, ...rest }) => rest
  );

  const { error: qErr } = await supabase
    .from('exam_questions')
    .insert(questionRows);
  if (qErr) throw new Error(qErr.message);

  return { examId: targetExamId, questionCount: questionRows.length };
}

export async function deleteExam(
  supabase: DatabaseHandle,
  examId: string
): Promise<void> {
  if (supabase === 'neon') {
    return callNeonDbApi('deleteExam', { examId });
  }
  if (!supabase) {
    const db = readLocalDb();
    const removedAssignIds = new Set(
      db.exam_assignments.filter((a) => a.exam_id === examId).map((a) => a.id)
    );
    db.exams = db.exams.filter((e) => e.id !== examId);
    db.exam_questions = db.exam_questions.filter((q) => q.exam_id !== examId);
    db.exam_assignments = db.exam_assignments.filter((a) => a.exam_id !== examId);
    db.submissions = db.submissions.filter(
      (s) => !removedAssignIds.has(s.assignment_id)
    );
    writeLocalDb(db);
    return;
  }
  const { error } = await supabase
    .from('exams')
    .delete()
    .eq('id', examId)
    .eq('teacher_id', getActiveTeacherId());
  if (error) throw new Error(error.message);
}

// ============================================================================
// Exam Assignments
// ============================================================================
function normalizeLocalPoolIds(raw: unknown, fallbackExamId?: string): string[] {
  const arr = Array.isArray(raw)
    ? Array.from(
        new Set(
          raw
            .map((item) => (typeof item === 'string' ? item.trim() : ''))
            .filter(Boolean)
        )
      )
    : [];
  if (arr.length === 0 && fallbackExamId) return [fallbackExamId];
  if (fallbackExamId && !arr.includes(fallbackExamId)) return [fallbackExamId, ...arr];
  return arr;
}

function pickRandomPoolExamId(poolIds: string[], excludeId?: string | null): string | null {
  if (poolIds.length === 0) return null;
  if (poolIds.length === 1) return poolIds[0];
  const preferred =
    excludeId && poolIds.some((id) => id !== excludeId)
      ? poolIds.filter((id) => id !== excludeId)
      : poolIds;
  return preferred[Math.floor(Math.random() * preferred.length)] || preferred[0];
}

export async function listAssignmentsWithDetails(
  supabase: DatabaseHandle
): Promise<ExamAssignmentRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('listAssignmentsWithDetails');
  }
  if (!supabase) {
    const db = readLocalDb();
    return [...db.exam_assignments]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => {
        const poolIds = normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id);
        const poolExams =
          poolIds.length > 1
            ? poolIds
                .map((id) => db.exams.find((e) => e.id === id))
                .filter((e): e is ExamRecord => Boolean(e))
            : undefined;
        return {
          ...a,
          exam_pool_ids: poolIds,
          solution_visibility: normalizeLocalSolutionVisibility(a.solution_visibility),
          ...(poolExams && poolExams.length > 0 ? { pool_exams: poolExams } : {}),
          exams: db.exams.find((e) => e.id === a.exam_id),
          classes: db.classes.find((c) => c.id === a.class_id),
        };
      });
  }

  const { data, error } = await supabase
    .from('exam_assignments')
    .select('*, exams(*), classes(*)')
    .eq('teacher_id', getActiveTeacherId())
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as ExamAssignmentRecord[];
}

export async function upsertAssignments(
  supabase: DatabaseHandle,
  rows: Array<{
    exam_id: string;
    exam_pool_ids?: string[];
    class_id: string | null;
    is_open_class?: boolean;
    max_attempts?: number;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    require_access_code: boolean;
    anti_cheat_enabled?: boolean;
    solution_visibility?: AssignmentSolutionVisibility;
  }>
): Promise<ExamAssignmentRecord[]> {
  const dedupedMap = new Map<string, (typeof rows)[number] & { exam_pool_ids: string[]; solution_visibility: AssignmentSolutionVisibility }>();
  for (const row of rows) {
    const isOpen = Boolean(row.is_open_class);
    const poolIds = normalizeLocalPoolIds(row.exam_pool_ids, row.exam_id);
    const primaryExamId = poolIds[0] || row.exam_id;
    if (!primaryExamId || (!isOpen && !row.class_id)) continue;
    const key = isOpen ? `${primaryExamId}::__OPEN__` : `${primaryExamId}::${row.class_id}`;
    dedupedMap.set(key, {
      ...row,
      exam_id: primaryExamId,
      exam_pool_ids: poolIds,
      class_id: isOpen ? null : row.class_id,
      is_open_class: isOpen,
      max_attempts: isOpen ? Math.max(1, Number(row.max_attempts ?? 2)) : 1,
      require_access_code: isOpen ? false : Boolean(row.require_access_code),
      anti_cheat_enabled: row.anti_cheat_enabled !== false,
      solution_visibility: normalizeLocalSolutionVisibility(row.solution_visibility),
    });
  }
  const uniqueRows = Array.from(dedupedMap.values());
  if (uniqueRows.length === 0) return [];

  if (supabase === 'neon') {
    return callNeonDbApi('upsertAssignments', { rows: uniqueRows });
  }
  if (!supabase) {
    const db = readLocalDb();
    const now = new Date().toISOString();
    const saved: ExamAssignmentRecord[] = [];
    for (const row of uniqueRows) {
      const idx = row.is_open_class
        ? db.exam_assignments.findIndex((a) => a.exam_id === row.exam_id && Boolean(a.is_open_class))
        : db.exam_assignments.findIndex((a) => a.exam_id === row.exam_id && a.class_id === row.class_id);
      let record: ExamAssignmentRecord;
      if (idx >= 0) {
        record = {
          ...db.exam_assignments[idx],
          ...row,
          created_at: now,
        };
        db.exam_assignments.splice(idx, 1);
        db.exam_assignments.unshift(record);
      } else {
        record = {
          id: makeUuid(),
          ...row,
          created_at: now,
        };
        db.exam_assignments.unshift(record);
      }
      const poolIds = normalizeLocalPoolIds(record.exam_pool_ids, record.exam_id);
      const poolExams =
        poolIds.length > 1
          ? poolIds
              .map((id) => db.exams.find((e) => e.id === id))
              .filter((e): e is ExamRecord => Boolean(e))
          : undefined;
      saved.push({
        ...record,
        exam_pool_ids: poolIds,
        ...(poolExams && poolExams.length > 0 ? { pool_exams: poolExams } : {}),
        exams: db.exams.find((e) => e.id === record.exam_id),
        classes: record.class_id ? db.classes.find((c) => c.id === record.class_id) : undefined,
      });
    }
    writeLocalDb(db);
    return saved;
  }

  const tid = getActiveTeacherId();
  const nowIso = new Date().toISOString();
  const regularRows = uniqueRows
    .filter((r) => !r.is_open_class && r.class_id)
    .map((r) => ({ ...r, teacher_id: tid, created_at: nowIso }));
  const openRows = uniqueRows.filter((r) => r.is_open_class);
  const saved: ExamAssignmentRecord[] = [];

  if (regularRows.length > 0) {
    const { data, error } = await supabase
      .from('exam_assignments')
      .upsert(regularRows, { onConflict: 'exam_id,class_id' })
      .select('*, exams(*), classes(*)');
    if (error) throw new Error(error.message);
    saved.push(...((data || []) as ExamAssignmentRecord[]));
  }

  for (const r of openRows) {
    const { data: existing } = await supabase
      .from('exam_assignments')
      .select('id')
      .eq('exam_id', r.exam_id)
      .eq('teacher_id', tid)
      .eq('is_open_class', true)
      .maybeSingle();

    if (existing?.id) {
      const { data, error } = await supabase
        .from('exam_assignments')
        .update({
          start_time: r.start_time,
          end_time: r.end_time,
          duration_minutes: r.duration_minutes,
          shuffle_questions: r.shuffle_questions,
          shuffle_options: r.shuffle_options,
          require_access_code: false,
          max_attempts: r.max_attempts ?? 2,
          anti_cheat_enabled: r.anti_cheat_enabled !== false,
          solution_visibility: normalizeLocalSolutionVisibility(r.solution_visibility),
          exam_pool_ids: r.exam_pool_ids,
        })
        .eq('id', existing.id)
        .select('*, exams(*), classes(*)')
        .single();
      if (error || !data) throw new Error(error?.message || 'Không thể cập nhật phòng thi lớp tự do.');
      saved.push(data as ExamAssignmentRecord);
    } else {
      const { data, error } = await supabase
        .from('exam_assignments')
        .insert({ ...r, class_id: null, teacher_id: tid })
        .select('*, exams(*), classes(*)')
        .single();
      if (error || !data) throw new Error(error?.message || 'Không thể tạo phòng thi lớp tự do.');
      saved.push(data as ExamAssignmentRecord);
    }
  }

  return saved;
}

export async function updateAssignmentAntiCheat(
  supabase: DatabaseHandle,
  id: string,
  antiCheatEnabled: boolean
): Promise<ExamAssignmentRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('updateAssignmentAntiCheat', {
      id,
      anti_cheat_enabled: antiCheatEnabled,
    });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.exam_assignments.findIndex((a) => a.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy cấu hình phòng thi.');
    }
    const updated: ExamAssignmentRecord = {
      ...db.exam_assignments[idx],
      anti_cheat_enabled: antiCheatEnabled,
    };
    db.exam_assignments[idx] = updated;
    writeLocalDb(db);
    return {
      ...updated,
      exams: db.exams.find((e) => e.id === updated.exam_id),
      classes: updated.class_id ? db.classes.find((c) => c.id === updated.class_id) : undefined,
    };
  }
  const { data, error } = await supabase
    .from('exam_assignments')
    .update({ anti_cheat_enabled: antiCheatEnabled })
    .eq('id', id)
    .eq('teacher_id', getActiveTeacherId())
    .select('*, exams(*), classes(*)')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Không thể cập nhật trạng thái chống gian lận.');
  }
  return data as ExamAssignmentRecord;
}

export async function updateAssignmentSolutionVisibility(
  supabase: DatabaseHandle,
  id: string,
  solutionVisibility: AssignmentSolutionVisibility
): Promise<ExamAssignmentRecord> {
  const cleanVis = normalizeLocalSolutionVisibility(solutionVisibility);
  if (supabase === 'neon') {
    return callNeonDbApi('updateAssignmentSolutionVisibility', {
      id,
      solution_visibility: cleanVis,
    });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.exam_assignments.findIndex((a) => a.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy cấu hình phòng thi.');
    }
    const updated: ExamAssignmentRecord = {
      ...db.exam_assignments[idx],
      solution_visibility: cleanVis,
    };
    db.exam_assignments[idx] = updated;
    writeLocalDb(db);
    return {
      ...updated,
      exams: db.exams.find((e) => e.id === updated.exam_id),
      classes: updated.class_id ? db.classes.find((c) => c.id === updated.class_id) : undefined,
    };
  }
  const { data, error } = await supabase
    .from('exam_assignments')
    .update({ solution_visibility: cleanVis })
    .eq('id', id)
    .eq('teacher_id', getActiveTeacherId())
    .select('*, exams(*), classes(*)')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Không thể cập nhật chế độ xem lời giải.');
  }
  return data as ExamAssignmentRecord;
}

export async function deleteAssignment(
  supabase: DatabaseHandle,
  id: string
): Promise<void> {
  if (supabase === 'neon') {
    return callNeonDbApi('deleteAssignment', { id });
  }
  if (!supabase) {
    const db = readLocalDb();
    db.exam_assignments = db.exam_assignments.filter((a) => a.id !== id);
    db.submissions = db.submissions.filter((s) => s.assignment_id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await supabase
    .from('exam_assignments')
    .delete()
    .eq('id', id)
    .eq('teacher_id', getActiveTeacherId());
  if (error) throw new Error(error.message);
}

// ============================================================================
// Exam Room & Submissions
// ============================================================================
export async function loadExamRoomBundle(
  supabase: DatabaseHandle,
  examIdOrAssignId: string
): Promise<{
  exam: ExamRecord;
  questions: ExamQuestionRecord[];
  assignments: ExamAssignmentRecord[];
  lockedAssignmentId?: string;
  poolExams?: Array<{ exam: ExamRecord; questions: ExamQuestionRecord[] }>;
  serverNow?: string;
}> {
  if (supabase === 'neon') {
    return callNeonDbApi('loadExamRoomBundle', { examIdOrAssignId });
  }
  if (!supabase) {
    const db = readLocalDb();
    let exam = db.exams.find((e) => e.id === examIdOrAssignId);
    let lockedAssignmentId: string | undefined;
    if (!exam) {
      const assign = db.exam_assignments.find((a) => a.id === examIdOrAssignId);
      if (assign) {
        lockedAssignmentId = assign.id;
        exam = db.exams.find((e) => e.id === assign.exam_id);
      }
    }
    if (!exam) {
      throw new Error('Không tìm thấy phòng thi hoặc đề thi theo đường dẫn này.');
    }
    const questions = db.exam_questions
      .filter((q) => q.exam_id === exam!.id)
      .sort((a, b) => a.question_number - b.question_number);
    const assignments = db.exam_assignments
      .filter((a) =>
        lockedAssignmentId ? a.id === lockedAssignmentId : a.exam_id === exam!.id
      )
      .map((a) => {
        const poolIds = normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id);
        return {
          ...a,
          exam_pool_ids: poolIds,
          classes: db.classes.find((c) => c.id === a.class_id),
        };
      });
    const lockedAssign = lockedAssignmentId ? assignments[0] : undefined;
    const poolIds = lockedAssign
      ? normalizeLocalPoolIds(lockedAssign.exam_pool_ids, exam.id)
      : [exam.id];
    const poolExams =
      poolIds.length > 1
        ? poolIds
            .map((id) => {
              const ex = db.exams.find((e) => e.id === id);
              if (!ex) return null;
              return {
                exam: ex,
                questions: db.exam_questions
                  .filter((q) => q.exam_id === id)
                  .sort((a, b) => a.question_number - b.question_number),
              };
            })
            .filter((item): item is { exam: ExamRecord; questions: ExamQuestionRecord[] } => Boolean(item))
        : undefined;
    return {
      exam,
      questions,
      assignments,
      ...(lockedAssignmentId ? { lockedAssignmentId } : {}),
      ...(poolExams && poolExams.length > 1 ? { poolExams } : {}),
      serverNow: new Date().toISOString(),
    };
  }

  let resolvedExamId = examIdOrAssignId;
  let lockedAssignmentId: string | undefined;
  let { data: examData, error: examErr } = await supabase
    .from('exams')
    .select('*')
    .eq('id', examIdOrAssignId)
    .maybeSingle();

  if (!examData) {
    const { data: assignFallback } = await supabase
      .from('exam_assignments')
      .select('id, exam_id')
      .eq('id', examIdOrAssignId)
      .maybeSingle();

    if (assignFallback?.exam_id) {
      lockedAssignmentId = assignFallback.id;
      resolvedExamId = assignFallback.exam_id;
      const retryExam = await supabase
        .from('exams')
        .select('*')
        .eq('id', resolvedExamId)
        .single();
      examData = retryExam.data;
      examErr = retryExam.error;
    }
  }

  if (examErr || !examData) {
    throw new Error('Không tìm thấy phòng thi hoặc đề thi theo đường dẫn này.');
  }

  const assignQuery = lockedAssignmentId
    ? supabase
        .from('exam_assignments')
        .select('*, classes(*)')
        .eq('id', lockedAssignmentId)
    : supabase
        .from('exam_assignments')
        .select('*, classes(*)')
        .eq('exam_id', resolvedExamId)
        .order('created_at', { ascending: true });

  const [questionsRes, assignRes] = await Promise.all([
    supabase
      .from('exam_questions')
      .select('*')
      .eq('exam_id', resolvedExamId)
      .order('question_number', { ascending: true }),
    assignQuery,
  ]);

  if (questionsRes.error) throw new Error(questionsRes.error.message);
  if (assignRes.error) throw new Error(assignRes.error.message);

  const assignments = (assignRes.data || []) as ExamAssignmentRecord[];
  const lockedAssign = lockedAssignmentId ? assignments[0] : undefined;
  const poolIds = lockedAssign
    ? normalizeLocalPoolIds(lockedAssign.exam_pool_ids, resolvedExamId)
    : [resolvedExamId];
  let poolExams: Array<{ exam: ExamRecord; questions: ExamQuestionRecord[] }> | undefined;
  if (poolIds.length > 1) {
    const [poolExamRes, poolQRes] = await Promise.all([
      supabase.from('exams').select('*').in('id', poolIds),
      supabase
        .from('exam_questions')
        .select('*')
        .in('exam_id', poolIds)
        .order('question_number', { ascending: true }),
    ]);
    if (!poolExamRes.error && !poolQRes.error) {
      const eMap = new Map<string, ExamRecord>();
      for (const row of (poolExamRes.data || []) as ExamRecord[]) {
        eMap.set(row.id, row);
      }
      const qMap = new Map<string, ExamQuestionRecord[]>();
      for (const q of (poolQRes.data || []) as ExamQuestionRecord[]) {
        const list = qMap.get(q.exam_id) || [];
        list.push(q);
        qMap.set(q.exam_id, list);
      }
      poolExams = poolIds
        .map((id) => {
          const ex = eMap.get(id);
          return ex ? { exam: ex, questions: qMap.get(id) || [] } : null;
        })
        .filter((item): item is { exam: ExamRecord; questions: ExamQuestionRecord[] } => Boolean(item));
    }
  }

  return {
    exam: examData as ExamRecord,
    questions: (questionsRes.data || []) as ExamQuestionRecord[],
    assignments,
    ...(lockedAssignmentId ? { lockedAssignmentId } : {}),
    ...(poolExams && poolExams.length > 1 ? { poolExams } : {}),
    serverNow: new Date().toISOString(),
  };
}

export async function getStudentSubmission(
  supabase: DatabaseHandle,
  assignmentId: string,
  studentId: string
): Promise<SubmissionRecord | null> {
  if (supabase === 'neon') {
    return callNeonDbApi('getStudentSubmission', { assignmentId, studentId });
  }
  if (!supabase) {
    const db = readLocalDb();
    return (
      db.submissions.find(
        (s) => s.assignment_id === assignmentId && s.student_id === studentId
      ) || null
    );
  }
  const { data } = await supabase
    .from('submissions')
    .select('*')
    .eq('assignment_id', assignmentId)
    .eq('student_id', studentId)
    .maybeSingle();
  return (data as SubmissionRecord | null) || null;
}

export async function getOpenClassSubmissions(
  supabase: DatabaseHandle,
  assignmentId: string,
  customStudentName: string
): Promise<SubmissionRecord[]> {
  if (supabase === 'neon') {
    return callNeonDbApi('getOpenClassSubmissions', { assignmentId, customStudentName });
  }
  const nameKey = normalizeOpenStudentNameKey(customStudentName);
  if (!nameKey) return [];

  if (!supabase) {
    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    return db.submissions
      .filter(
        (s) =>
          s.assignment_id === assignmentId &&
          !s.student_id &&
          normalizeOpenStudentNameKey(s.custom_student_name || '') === nameKey
      )
      .sort((a, b) => (a.attempt_number || 1) - (b.attempt_number || 1))
      .map((s) => ({ ...s, server_now: nowIso }));
  }

  const { data, error } = await supabase
    .from('submissions')
    .select('*')
    .eq('assignment_id', assignmentId)
    .is('student_id', null)
    .order('attempt_number', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return ((data || []) as SubmissionRecord[]).filter(
    (s) => normalizeOpenStudentNameKey(s.custom_student_name || '') === nameKey
  );
}

export async function startOpenClassAttempt(
  supabase: DatabaseHandle,
  params: {
    assignmentId: string;
    customStudentName: string;
    customClassName?: string | null;
    attemptNumber?: number;
  }
): Promise<SubmissionRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('startOpenClassAttempt', params);
  }

  const formattedName = formatVietnamesePersonName(params.customStudentName);
  const nameKey = normalizeOpenStudentNameKey(formattedName);
  if (!nameKey) throw new Error('Vui lòng nhập Họ và tên thí sinh.');
  const formattedClass = normalizeOpenClassName(params.customClassName);
  const requestedAttempt = Math.max(1, Math.min(2, Number(params.attemptNumber || 1)));

  const existing = await getOpenClassSubmissions(supabase, params.assignmentId, formattedName);
  const locked = existing.find(
    (s) => s.status === 'disqualified_cooldown' || s.status === 'permanently_disqualified'
  );
  if (locked) return locked;
  const inProgress = existing.find((s) => s.status === 'in_progress');
  if (inProgress) return inProgress;
  const matchedAttempt = existing.find((s) => (s.attempt_number || 1) === requestedAttempt);
  if (matchedAttempt) return matchedAttempt;

  const nowIso = new Date().toISOString();
  const shuffleNonce = makeUuid();
  const note = requestedAttempt >= 2 ? 'Làm lần 2' : null;
  const previousExamId =
    requestedAttempt >= 2
      ? existing.find((s) => (s.attempt_number || 1) === 1)?.assigned_exam_id || null
      : null;

  if (!supabase) {
    const db = readLocalDb();
    const assign = db.exam_assignments.find((a) => a.id === params.assignmentId);
    const poolIds = assign ? normalizeLocalPoolIds(assign.exam_pool_ids, assign.exam_id) : [];
    const drawnExamId = pickRandomPoolExamId(poolIds, previousExamId);
    const newRow: SubmissionRecord = {
      id: makeUuid(),
      assignment_id: params.assignmentId,
      assigned_exam_id: drawnExamId,
      student_id: null,
      custom_student_name: formattedName,
      custom_class_name: formattedClass,
      started_at: nowIso,
      submitted_at: nowIso,
      status: 'in_progress',
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: {} as AutoScoreBreakdown,
      final_score: 0,
      tab_switch_count: 0,
      penalty_percent: 0,
      violation_note: note,
      disqualified_at: null,
      violation_history_count: 0,
      has_previous_violation: false,
      attempt_number: requestedAttempt,
      shuffle_nonce: shuffleNonce,
      server_now: nowIso,
      created_at: nowIso,
    };
    db.submissions.unshift(newRow);
    writeLocalDb(db);
    return newRow;
  }

  const { data: assignMeta } = await supabase
    .from('exam_assignments')
    .select('exam_id, exam_pool_ids')
    .eq('id', params.assignmentId)
    .maybeSingle();
  const poolIds = assignMeta
    ? normalizeLocalPoolIds(
        (assignMeta as { exam_pool_ids?: unknown }).exam_pool_ids,
        (assignMeta as { exam_id?: string }).exam_id
      )
    : [];
  const drawnExamId = pickRandomPoolExamId(poolIds, previousExamId);

  const { data, error } = await supabase
    .from('submissions')
    .insert({
      assignment_id: params.assignmentId,
      assigned_exam_id: drawnExamId,
      student_id: null,
      custom_student_name: formattedName,
      custom_class_name: formattedClass,
      started_at: nowIso,
      submitted_at: nowIso,
      status: 'in_progress',
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: {},
      final_score: 0,
      violation_note: note,
      attempt_number: requestedAttempt,
      shuffle_nonce: shuffleNonce,
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Không thể khởi tạo lượt làm bài lớp tự do.');
  }
  return data as SubmissionRecord;
}

export async function uploadEssayImage(
  supabase: DatabaseHandle,
  params: {
    examId: string;
    studentId: string;
    questionId: string;
    index: number;
    file: File;
  }
): Promise<string> {
  if (supabase === 'neon') {
    const formData = new FormData();
    formData.append('file', params.file);
    formData.append('examId', params.examId);
    formData.append('studentId', params.studentId);
    formData.append('questionId', params.questionId);
    formData.append('index', String(params.index));

    const res = await fetch('/api/upload-essay-image', {
      method: 'POST',
      body: formData,
    });
    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: string;
    };
    if (!res.ok || !json.url) {
      throw new Error(json.error || 'Không thể tải ảnh bài làm lên máy chủ.');
    }
    return json.url;
  }
  if (!supabase) {
    return fileToDataUrl(params.file);
  }

  const storagePath = `${params.examId}/${params.studentId}/${params.questionId}/${Date.now()}-${params.index}.jpg`;
  const { error: uploadErr } = await supabase.storage
    .from('essay-images')
    .upload(storagePath, params.file, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(
      `Không thể tải ảnh lên Supabase Storage (${uploadErr.message}). Hãy kiểm tra đã chạy schema.sql tạo bucket "essay-images" chưa.`
    );
  }

  const { data: publicUrlData } = supabase.storage
    .from('essay-images')
    .getPublicUrl(storagePath);

  return publicUrlData.publicUrl;
}

export async function upsertSubmission(
  supabase: DatabaseHandle,
  payload: {
    submission_id?: string | null;
    assignment_id: string;
    assigned_exam_id?: string | null;
    student_id: string | null;
    custom_student_name?: string | null;
    custom_class_name?: string | null;
    attempt_number?: number;
    shuffle_nonce?: string | null;
    started_at?: string | null;
    submitted_at?: string | null;
    status: SubmissionRecord['status'];
    mc_answers: Record<string, string>;
    tf_answers: Record<string, Record<string, boolean | null>>;
    short_answers: Record<string, string>;
    essay_images: Record<string, string[]>;
    auto_score: AutoScoreBreakdown;
    final_score: number;
    tab_switch_count?: number;
    penalty_percent?: number;
    violation_note?: string | null;
    disqualified_at?: string | null;
    violation_history_count?: number;
    has_previous_violation?: boolean;
  }
): Promise<SubmissionRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('upsertSubmission', { payload });
  }
  if (!supabase) {
    const db = readLocalDb();
    const nameKey = normalizeOpenStudentNameKey(payload.custom_student_name || '');
    const targetAttempt = Math.max(1, Number(payload.attempt_number ?? 1));
    const idx = payload.submission_id
      ? db.submissions.findIndex((s) => s.id === payload.submission_id)
      : payload.student_id
      ? db.submissions.findIndex(
          (s) =>
            s.assignment_id === payload.assignment_id &&
            s.student_id === payload.student_id
        )
      : db.submissions.findIndex(
          (s) =>
            s.assignment_id === payload.assignment_id &&
            !s.student_id &&
            normalizeOpenStudentNameKey(s.custom_student_name || '') === nameKey &&
            (s.attempt_number || 1) === targetAttempt
        );
    const prev = idx >= 0 ? db.submissions[idx] : undefined;
    const nowIso = new Date().toISOString();
    const isDisqualified =
      payload.status === 'disqualified_cooldown' ||
      payload.status === 'permanently_disqualified';
    const nextHistoryCount = isDisqualified
      ? Math.max(1, (prev?.violation_history_count || 0) + 1)
      : prev?.violation_history_count ?? payload.violation_history_count ?? 0;
    const nextPrevFlag = Boolean(prev?.has_previous_violation);
    const effectiveStatus = isDisqualified
      ? nextPrevFlag || (prev?.violation_history_count || 0) >= 1
        ? 'permanently_disqualified'
        : 'disqualified_cooldown'
      : payload.status;
    const effectiveAttempt = prev?.attempt_number ?? targetAttempt;
    const isOpenAttempt2 = !payload.student_id && effectiveAttempt >= 2;
    const computedNote = isDisqualified
      ? isOpenAttempt2
        ? effectiveStatus === 'permanently_disqualified'
          ? 'Làm lần 2 | Khóa vĩnh viễn (Vi phạm lần 2)'
          : 'Làm lần 2 | Đang bị khóa 10p (Vi phạm quy chế)'
        : payload.violation_note
      : isOpenAttempt2 && (payload.penalty_percent || 0) > 0
      ? 'Làm lần 2 | Trừ 20% điểm - Chuyển tab 1 lần'
      : isOpenAttempt2
      ? payload.violation_note || 'Làm lần 2'
      : payload.violation_note;

    const assignMeta = db.exam_assignments.find((a) => a.id === payload.assignment_id);
    const poolIds = assignMeta
      ? normalizeLocalPoolIds(assignMeta.exam_pool_ids, assignMeta.exam_id)
      : [];
    const fallbackPoolId =
      payload.assigned_exam_id && poolIds.includes(payload.assigned_exam_id)
        ? payload.assigned_exam_id
        : assignMeta?.exam_id || null;

    const record: SubmissionRecord = {
      id: prev ? prev.id : makeUuid(),
      ...payload,
      assigned_exam_id: prev?.assigned_exam_id ?? fallbackPoolId,
      custom_student_name: payload.custom_student_name
        ? formatVietnamesePersonName(payload.custom_student_name)
        : prev?.custom_student_name ?? null,
      custom_class_name: payload.custom_class_name
        ? normalizeOpenClassName(payload.custom_class_name)
        : prev?.custom_class_name ?? null,
      started_at: payload.started_at || prev?.started_at || nowIso,
      submitted_at: payload.submitted_at || nowIso,
      status: effectiveStatus,
      final_score: isDisqualified ? 0 : payload.final_score,
      violation_note: computedNote ?? null,
      disqualified_at: isDisqualified ? nowIso : null,
      violation_history_count: nextHistoryCount,
      has_previous_violation: isDisqualified
        ? effectiveStatus === 'permanently_disqualified'
        : nextPrevFlag,
      attempt_number: effectiveAttempt,
      shuffle_nonce: prev?.shuffle_nonce ?? payload.shuffle_nonce ?? null,
      server_now: nowIso,
      created_at: prev ? prev.created_at : nowIso,
    };
    if (idx >= 0) {
      db.submissions[idx] = record;
    } else {
      db.submissions.unshift(record);
    }
    writeLocalDb(db);
    return record;
  }

  const supabasePayload = {
    assignment_id: payload.assignment_id,
    ...(payload.assigned_exam_id ? { assigned_exam_id: payload.assigned_exam_id } : {}),
    student_id: payload.student_id,
    ...(payload.custom_student_name ? { custom_student_name: formatVietnamesePersonName(payload.custom_student_name) } : {}),
    ...(payload.custom_class_name ? { custom_class_name: normalizeOpenClassName(payload.custom_class_name) } : {}),
    ...(payload.attempt_number !== undefined ? { attempt_number: payload.attempt_number } : {}),
    ...(payload.shuffle_nonce !== undefined ? { shuffle_nonce: payload.shuffle_nonce } : {}),
    started_at: payload.started_at || new Date().toISOString(),
    submitted_at: payload.submitted_at || new Date().toISOString(),
    status: payload.status,
    mc_answers: payload.mc_answers,
    tf_answers: payload.tf_answers,
    short_answers: payload.short_answers,
    essay_images: payload.essay_images,
    auto_score: payload.auto_score,
    final_score: payload.final_score,
    ...(payload.violation_note !== undefined ? { violation_note: payload.violation_note } : {}),
    ...(payload.disqualified_at !== undefined ? { disqualified_at: payload.disqualified_at } : {}),
    ...(payload.violation_history_count !== undefined
      ? { violation_history_count: payload.violation_history_count }
      : {}),
    ...(payload.has_previous_violation !== undefined
      ? { has_previous_violation: payload.has_previous_violation }
      : {}),
  };

  if (payload.submission_id || !payload.student_id) {
    if (payload.submission_id) {
      const { data, error } = await supabase
        .from('submissions')
        .update(supabasePayload)
        .eq('id', payload.submission_id)
        .select('*')
        .single();
      if (error || !data) throw new Error(error?.message || 'Không thể lưu bài làm vào Supabase.');
      return data as SubmissionRecord;
    }
    const { data, error } = await supabase
      .from('submissions')
      .insert(supabasePayload)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Không thể lưu bài làm vào Supabase.');
    return data as SubmissionRecord;
  }

  const { data, error } = await supabase
    .from('submissions')
    .upsert(supabasePayload, { onConflict: 'assignment_id,student_id' })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Không thể lưu bài làm vào Supabase.');
  }
  return data as SubmissionRecord;
}

export async function startRetakeSubmission(
  supabase: DatabaseHandle,
  assignmentId: string,
  studentId: string | null,
  submissionId?: string
): Promise<SubmissionRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('startRetakeSubmission', {
      assignmentId,
      studentId,
      ...(submissionId ? { submissionId } : {}),
    });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = submissionId
      ? db.submissions.findIndex((s) => s.id === submissionId && s.assignment_id === assignmentId)
      : db.submissions.findIndex(
          (s) => s.assignment_id === assignmentId && s.student_id === studentId
        );
    if (idx < 0) throw new Error('Không tìm thấy bài thi bị khóa.');
    const cur = db.submissions[idx];
    if (cur.status !== 'disqualified_cooldown') {
      throw new Error('Bài thi không ở trạng thái tạm khóa.');
    }
    const disqMs = cur.disqualified_at ? new Date(cur.disqualified_at).getTime() : 0;
    const elapsed = Math.floor((Date.now() - disqMs) / 1000);
    if (elapsed < 600) {
      throw new Error('Chưa đủ 10 phút khóa phòng thi.');
    }
    const nowIso = new Date().toISOString();
    const isOpen = !cur.student_id;
    const curAttempt = cur.attempt_number || 1;
    const updated: SubmissionRecord = {
      ...cur,
      status: 'in_progress',
      started_at: nowIso,
      submitted_at: nowIso,
      disqualified_at: null,
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: {
        has_previous_violation: true,
        violation_history_count: Math.max(1, cur.violation_history_count || 1),
      } as AutoScoreBreakdown,
      final_score: 0,
      tab_switch_count: 0,
      penalty_percent: 0,
      has_previous_violation: true,
      violation_history_count: Math.max(1, cur.violation_history_count || 1),
      attempt_number: isOpen ? curAttempt : curAttempt + 1,
      shuffle_nonce: makeUuid(),
      violation_note:
        isOpen && curAttempt >= 2
          ? 'Làm lần 2 | Đang làm lại sau khi vi phạm quy chế lần 1'
          : 'Đang làm lại sau khi vi phạm quy chế lần 1',
      server_now: nowIso,
    };
    db.submissions[idx] = updated;
    writeLocalDb(db);
    return updated;
  }

  const nowIso = new Date().toISOString();
  const query = supabase
    .from('submissions')
    .update({
      status: 'in_progress',
      started_at: nowIso,
      submitted_at: nowIso,
      disqualified_at: null,
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: { has_previous_violation: true },
      final_score: 0,
      tab_switch_count: 0,
      penalty_percent: 0,
      has_previous_violation: true,
      shuffle_nonce: makeUuid(),
      violation_note: 'Đang làm lại sau khi vi phạm quy chế lần 1',
    });
  const scoped = submissionId
    ? query.eq('id', submissionId)
    : query.eq('assignment_id', assignmentId).eq('student_id', studentId);
  const { data, error } = await scoped.select('*').single();
  if (error || !data) throw new Error(error?.message || 'Không thể mở lại bài thi.');
  return data as SubmissionRecord;
}

export async function unlockSubmissionForRetake(
  supabase: DatabaseHandle,
  submissionId: string
): Promise<SubmissionRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('unlockSubmissionForRetake', { submissionId });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.submissions.findIndex((s) => s.id === submissionId);
    if (idx < 0) throw new Error('Không tìm thấy bài nộp.');
    const cur = db.submissions[idx];
    const nowIso = new Date().toISOString();
    const updated: SubmissionRecord = {
      ...cur,
      status: 'in_progress',
      started_at: null,
      submitted_at: nowIso,
      disqualified_at: null,
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: { has_previous_violation: true } as AutoScoreBreakdown,
      final_score: 0,
      tab_switch_count: 0,
      penalty_percent: 0,
      has_previous_violation: true,
      violation_history_count: Math.max(1, cur.violation_history_count || 1),
      attempt_number: (cur.attempt_number || 1) + 1,
      shuffle_nonce: makeUuid(),
      violation_note: 'Giáo viên đã mở khóa thủ công cho làm lại',
      server_now: nowIso,
    };
    db.submissions[idx] = updated;
    writeLocalDb(db);
    return updated;
  }
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('submissions')
    .update({
      status: 'in_progress',
      started_at: null,
      submitted_at: nowIso,
      disqualified_at: null,
      mc_answers: {},
      tf_answers: {},
      short_answers: {},
      essay_images: {},
      auto_score: { has_previous_violation: true },
      final_score: 0,
      tab_switch_count: 0,
      penalty_percent: 0,
      has_previous_violation: true,
      shuffle_nonce: makeUuid(),
      violation_note: 'Giáo viên đã mở khóa thủ công cho làm lại',
    })
    .eq('id', submissionId)
    .select('*, students(*, classes(*)), exam_assignments(*)')
    .single();
  if (error || !data) throw new Error(error?.message || 'Không thể mở khóa bài thi.');
  return data as SubmissionRecord;
}

export async function updateSubmissionScore(
  supabase: DatabaseHandle,
  submissionId: string,
  patch: {
    auto_score: AutoScoreBreakdown;
    final_score: number;
    status: SubmissionRecord['status'];
    tab_switch_count?: number;
    penalty_percent?: number;
    violation_note?: string | null;
  }
): Promise<SubmissionRecord> {
  if (supabase === 'neon') {
    return callNeonDbApi('updateSubmissionScore', { submissionId, patch });
  }
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.submissions.findIndex((s) => s.id === submissionId);
    if (idx < 0) throw new Error('Không tìm thấy bài nộp.');
    db.submissions[idx] = {
      ...db.submissions[idx],
      ...patch,
    };
    writeLocalDb(db);
    const sub = db.submissions[idx];
    const student = db.students.find((st) => st.id === sub.student_id);
    const cls = student
      ? db.classes.find((c) => c.id === student.class_id)
      : undefined;
    const assign = db.exam_assignments.find((a) => a.id === sub.assignment_id);
    return {
      ...sub,
      students: student ? { ...student, classes: cls } : undefined,
      exam_assignments: assign,
    };
  }

  const supabasePatch = {
    auto_score: patch.auto_score,
    final_score: patch.final_score,
    status: patch.status,
  };

  const { data, error } = await supabase
    .from('submissions')
    .update(supabasePatch)
    .eq('id', submissionId)
    .select('*, students(*, classes(*)), exam_assignments(*)')
    .single();
  if (error || !data) throw new Error(error?.message || 'Không thể cập nhật điểm.');
  return data as SubmissionRecord;
}

export async function listExamResultsData(
  supabase: DatabaseHandle,
  examId: string
): Promise<{
  exam: ExamRecord;
  questions: ExamQuestionRecord[];
  classes: ClassRecord[];
  submissions: SubmissionRecord[];
  examsById?: Record<string, ExamRecord>;
  questionsByExamId?: Record<string, ExamQuestionRecord[]>;
  essay_review?: EssayIntegrityReviewSummary | null;
}> {
  if (supabase === 'neon') {
    return callNeonDbApi('listExamResultsData', { examId });
  }
  if (!supabase) {
    const db = readLocalDb();
    const exam = db.exams.find((e) => e.id === examId);
    if (!exam) throw new Error('Không tìm thấy dữ liệu đề thi.');

    const questions = db.exam_questions
      .filter((q) => q.exam_id === examId)
      .sort((a, b) => a.question_number - b.question_number);

    const assignRows = db.exam_assignments.filter(
      (a) =>
        a.exam_id === examId ||
        normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id).includes(examId)
    );
    const assignIds = new Set(assignRows.map((a) => a.id));
    const classMap = new Map<string, ClassRecord>();
    for (const a of assignRows) {
      if (a.class_id) {
        const cls = db.classes.find((c) => c.id === a.class_id);
        if (cls) classMap.set(cls.id, cls);
      }
    }
    const classes = Array.from(classMap.values());
    if (assignRows.some((a) => a.is_open_class)) {
      classes.push({
        id: OPEN_CLASS_FILTER_ID,
        name: 'Lớp tự do (Không cần danh sách sẵn)',
        created_at: new Date().toISOString(),
      });
    }

    const submissions: SubmissionRecord[] = db.submissions
      .filter((s) => assignIds.has(s.assignment_id))
      .sort((a, b) =>
        (b.submitted_at || '').localeCompare(a.submitted_at || '')
      )
      .map((sub) => {
        const student = db.students.find((st) => st.id === sub.student_id);
        const cls = student
          ? db.classes.find((c) => c.id === student.class_id)
          : undefined;
        const assign = assignRows.find((a) => a.id === sub.assignment_id);
        return {
          ...sub,
          students: student ? { ...student, classes: cls } : undefined,
          exam_assignments: assign,
        };
      });

    const examsById: Record<string, ExamRecord> = { [exam.id]: exam };
    const questionsByExamId: Record<string, ExamQuestionRecord[]> = {
      [exam.id]: questions,
    };
    const extraExamIds = Array.from(
      new Set(
        [
          ...assignRows.flatMap((a) => normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id)),
          ...submissions
            .map((s) => s.assigned_exam_id)
            .filter((id): id is string => Boolean(id)),
        ].filter((id) => id !== exam.id)
      )
    );
    for (const eid of extraExamIds) {
      const ex = db.exams.find((e) => e.id === eid);
      if (ex) {
        examsById[ex.id] = ex;
        questionsByExamId[ex.id] = db.exam_questions
          .filter((q) => q.exam_id === eid)
          .sort((a, b) => a.question_number - b.question_number);
      }
    }

    return {
      exam,
      questions,
      classes,
      submissions,
      examsById,
      questionsByExamId,
      essay_review: db.essay_reviews?.[examId] || null,
    };
  }

  const tid = getActiveTeacherId();
  const [examRes, questionsRes, allAssignRes] = await Promise.all([
    supabase.from('exams').select('*').eq('id', examId).eq('teacher_id', tid).single(),
    supabase
      .from('exam_questions')
      .select('*')
      .eq('exam_id', examId)
      .order('question_number', { ascending: true }),
    supabase
      .from('exam_assignments')
      .select('*, classes(*)')
      .eq('teacher_id', tid),
  ]);

  if (examRes.error || !examRes.data) {
    throw new Error(examRes.error?.message || 'Không tìm thấy đề thi.');
  }

  const assignRows = ((allAssignRes.data || []) as ExamAssignmentRecord[]).filter(
    (a) =>
      a.exam_id === examId ||
      normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id).includes(examId)
  );
  const assignIds = assignRows.map((a) => a.id);
  const classMap = new Map<string, ClassRecord>();
  for (const a of assignRows) {
    const cls = a.classes as ClassRecord | undefined;
    if (cls) classMap.set(cls.id, cls);
  }
  const classes = Array.from(classMap.values());
  if (assignRows.some((a) => a.is_open_class)) {
    classes.push({
      id: OPEN_CLASS_FILTER_ID,
      name: 'Lớp tự do (Không cần danh sách sẵn)',
      created_at: new Date().toISOString(),
    });
  }

  let submissions: SubmissionRecord[] = [];
  if (assignIds.length > 0) {
    const { data: subData, error: subErr } = await supabase
      .from('submissions')
      .select('*, students(*, classes(*)), exam_assignments(*)')
      .in('assignment_id', assignIds)
      .order('submitted_at', { ascending: false });

    if (subErr) throw new Error(subErr.message);
    submissions = (subData || []) as SubmissionRecord[];
  }

  const primaryExam = examRes.data as ExamRecord;
  const primaryQuestions = (questionsRes.data || []) as ExamQuestionRecord[];
  const examsById: Record<string, ExamRecord> = { [primaryExam.id]: primaryExam };
  const questionsByExamId: Record<string, ExamQuestionRecord[]> = {
    [primaryExam.id]: primaryQuestions,
  };
  const extraExamIds = Array.from(
    new Set(
      [
        ...assignRows.flatMap((a) => normalizeLocalPoolIds(a.exam_pool_ids, a.exam_id)),
        ...submissions
          .map((s) => s.assigned_exam_id)
          .filter((id): id is string => Boolean(id)),
      ].filter((id) => id !== primaryExam.id)
    )
  );
  if (extraExamIds.length > 0) {
    const [extraE, extraQ] = await Promise.all([
      supabase.from('exams').select('*').in('id', extraExamIds).eq('teacher_id', tid),
      supabase
        .from('exam_questions')
        .select('*')
        .in('exam_id', extraExamIds)
        .order('question_number', { ascending: true }),
    ]);
    for (const ex of (extraE.data || []) as ExamRecord[]) {
      examsById[ex.id] = ex;
      questionsByExamId[ex.id] = [];
    }
    for (const q of (extraQ.data || []) as ExamQuestionRecord[]) {
      if (!questionsByExamId[q.exam_id]) questionsByExamId[q.exam_id] = [];
      questionsByExamId[q.exam_id].push(q);
    }
  }

  let essayReview: EssayIntegrityReviewSummary | null = null;
  try {
    const { data: revRow } = await supabase
      .from('exam_essay_reviews')
      .select('review_data')
      .eq('exam_id', examId)
      .eq('teacher_id', tid)
      .single();
    if (revRow?.review_data && typeof revRow.review_data === 'object') {
      essayReview = revRow.review_data as EssayIntegrityReviewSummary;
    }
  } catch {
    // Bỏ qua nếu bảng chưa tạo trên Supabase
  }

  return {
    exam: primaryExam,
    questions: primaryQuestions,
    classes,
    submissions,
    examsById,
    questionsByExamId,
    essay_review: essayReview,
  };
}

export async function getClassCenterData(
  supabase: DatabaseHandle,
  classId: string
): Promise<ClassCenterData> {
  if (supabase === 'neon') {
    return callNeonDbApi('getClassCenterData', { classId });
  }
  if (!supabase) {
    const db = readLocalDb();
    const classInfo = db.classes.find((c) => c.id === classId);
    if (!classInfo) {
      throw new Error('Không tìm thấy lớp học.');
    }
    const students = db.students
      .filter((s) => s.class_id === classId)
      .sort(
        (a, b) =>
          (a.order_index || 0) - (b.order_index || 0) ||
          a.full_name.localeCompare(b.full_name, 'vi')
      );
    const assignments = db.exam_assignments
      .filter((a) => a.class_id === classId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => ({
        ...a,
        exams: db.exams.find((e) => e.id === a.exam_id),
        classes: classInfo,
      }));
    const assignIds = new Set(assignments.map((a) => a.id));
    const submissions = db.submissions
      .filter((s) => assignIds.has(s.assignment_id))
      .sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''))
      .map((sub) => {
        const student = db.students.find((st) => st.id === sub.student_id);
        const assign = assignments.find((a) => a.id === sub.assignment_id);
        return {
          ...sub,
          students: student ? { ...student, classes: classInfo } : undefined,
          exam_assignments: assign,
        };
      });
    return {
      classInfo: {
        ...classInfo,
        students_count: students.length,
        assignments_count: assignments.length,
      },
      students,
      assignments,
      submissions,
    };
  }

  const tid = getActiveTeacherId();
  const [clsRes, stuRes, assignRes] = await Promise.all([
    supabase
      .from('classes')
      .select('*')
      .eq('id', classId)
      .eq('teacher_id', tid)
      .single(),
    supabase
      .from('students')
      .select('*')
      .eq('class_id', classId)
      .eq('teacher_id', tid)
      .order('order_index', { ascending: true })
      .order('full_name', { ascending: true }),
    supabase
      .from('exam_assignments')
      .select('*, exams(*), classes(*)')
      .eq('class_id', classId)
      .eq('teacher_id', tid)
      .order('created_at', { ascending: false }),
  ]);

  if (clsRes.error || !clsRes.data) {
    throw new Error(clsRes.error?.message || 'Không tìm thấy lớp học.');
  }

  const classInfo = clsRes.data as ClassRecord;
  const students = (stuRes.data || []) as StudentRecord[];
  const assignments = (assignRes.data || []) as ExamAssignmentRecord[];
  const assignIds = assignments.map((a) => a.id);

  let submissions: SubmissionRecord[] = [];
  if (assignIds.length > 0) {
    const { data: subData, error: subErr } = await supabase
      .from('submissions')
      .select('*, students(*), exam_assignments(*)')
      .in('assignment_id', assignIds)
      .order('submitted_at', { ascending: false });
    if (subErr) throw new Error(subErr.message);
    submissions = (subData || []) as SubmissionRecord[];
  }

  return {
    classInfo: {
      ...classInfo,
      students_count: students.length,
      assignments_count: assignments.length,
    },
    students,
    assignments,
    submissions,
  };
}

export async function saveExamEssayReview(
  supabase: DatabaseHandle,
  examId: string,
  reviewData: EssayIntegrityReviewSummary
): Promise<EssayIntegrityReviewSummary> {
  if (supabase === 'neon') {
    return callNeonDbApi('saveExamEssayReview', { examId, reviewData });
  }
  if (!supabase) {
    const db = readLocalDb();
    db.essay_reviews = {
      ...(db.essay_reviews || {}),
      [examId]: reviewData,
    };
    writeLocalDb(db);
    return reviewData;
  }

  const tid = getActiveTeacherId();
  await supabase.from('exam_essay_reviews').upsert({
    exam_id: examId,
    teacher_id: tid,
    review_data: reviewData,
    updated_at: new Date().toISOString(),
  });
  return reviewData;
}
