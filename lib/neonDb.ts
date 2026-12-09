import { randomBytes, randomInt, randomUUID } from 'crypto';
import { getNeonSql } from './neon';
import {
  OPEN_CLASS_FILTER_ID,
  VIOLATION_COOLDOWN_SECONDS,
  formatVietnamesePersonName,
  normalizeOpenClassName,
  normalizeOpenStudentNameKey,
} from './scoring';
import {
  ROOT_TEACHER_FULLNAME,
  ROOT_TEACHER_ID,
  ROOT_TEACHER_USERNAME,
  getAdminPassword,
} from './adminAuth';
import { hashTeacherPassword } from './passwordHash';
import { normalizeExamSubject } from './subjects';
import {
  normalizeMatrix7991Document,
  type Matrix7991Document,
} from './matrix7991';
import {
  normalizeLessonPlan5512,
  type LessonPlan5512Document,
} from './lessonPlan5512';
import {
  generateGameShareCode,
  normalizeInteractiveGamePackage,
  type InteractiveGameAttempt,
  type InteractiveGameAttemptAnswer,
  type InteractiveGamePackage,
} from './interactiveGames';
import {
  MAX_TEACHER_GEMINI_KEYS,
  maskGeminiApiKey,
  normalizeGeminiApiKeysList,
  parseGeminiKeysFromDbFields,
} from './geminiKeyPool';
export { maskGeminiApiKey };
import type {
  AssignmentSolutionVisibility,
  AutoScoreBreakdown,
  ClassCenterData,
  ClassRecord,
  EssayIntegrityReviewSummary,
  ExamAssignmentRecord,
  ExamQuestionRecord,
  ExamRecord,
  InviteCodeRecord,
  ParsedExamData,
  StudentRecord,
  SubmissionRecord,
  TeacherAdminStats,
  TeacherRecord,
  TeacherRole,
} from './types';

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function normalizeTeacherRole(rawRole: unknown): TeacherRole {
  if (rawRole === 'super_admin' || rawRole === 'admin') {
    return rawRole;
  }
  return 'teacher';
}

function mapTeacherRow(row: Record<string, unknown>): TeacherRecord {
  const allKeys = parseGeminiKeysFromDbFields(row.gemini_api_keys, row.gemini_api_key);
  const maskedList = allKeys
    .map((k) => maskGeminiApiKey(k))
    .filter((m): m is string => Boolean(m));
  const primaryMasked = maskedList[0] || maskGeminiApiKey(row.gemini_api_key);
  return {
    id: String(row.id),
    username: String(row.username),
    email: typeof row.email === 'string' && row.email.trim() ? row.email.trim() : null,
    full_name: String(row.full_name || row.username),
    phone: typeof row.phone === 'string' && row.phone.trim() ? row.phone.trim() : null,
    role: normalizeTeacherRole(row.role),
    is_active: row.is_active !== false,
    has_gemini_key: maskedList.length > 0,
    gemini_api_key_masked: primaryMasked,
    gemini_keys_count: maskedList.length,
    gemini_keys_masked: maskedList,
    allow_system_key_fallback: Boolean(row.allow_system_key_fallback),
    invite_code_used:
      typeof row.invite_code_used === 'string' && row.invite_code_used.trim()
        ? row.invite_code_used.trim()
        : null,
    ...(row.exams_count !== undefined ? { exams_count: Number(row.exams_count) || 0 } : {}),
    ...(row.assignments_count !== undefined
      ? { assignments_count: Number(row.assignments_count) || 0 }
      : {}),
    ...(row.submissions_count !== undefined
      ? { submissions_count: Number(row.submissions_count) || 0 }
      : {}),
    created_at: toIso(row.created_at),
  };
}

function mapInviteCodeRow(row: Record<string, unknown>): InviteCodeRecord {
  const maxUsesRaw = row.max_uses;
  return {
    id: String(row.id),
    code: String(row.code),
    max_uses:
      maxUsesRaw === null || maxUsesRaw === undefined || Number(maxUsesRaw) <= 0
        ? null
        : Number(maxUsesRaw),
    used_count: Number(row.used_count ?? 0),
    is_active: row.is_active !== false,
    note: typeof row.note === 'string' && row.note.trim() ? row.note.trim() : null,
    created_by: typeof row.created_by === 'string' ? row.created_by : null,
    created_at: toIso(row.created_at),
  };
}

function mapClassRow(row: Record<string, unknown>): ClassRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    ...(row.school_year !== undefined
      ? {
          school_year:
            typeof row.school_year === 'string' && row.school_year.trim()
              ? row.school_year.trim()
              : null,
        }
      : {}),
    ...(row.teacher_id ? { teacher_id: String(row.teacher_id) } : {}),
    ...(row.students_count !== undefined
      ? { students_count: Number(row.students_count) || 0 }
      : {}),
    ...(row.assignments_count !== undefined
      ? { assignments_count: Number(row.assignments_count) || 0 }
      : {}),
    created_at: toIso(row.created_at),
  };
}

function mapStudentRow(row: Record<string, unknown>): StudentRecord {
  return {
    id: String(row.id),
    class_id: String(row.class_id),
    ...(row.teacher_id ? { teacher_id: String(row.teacher_id) } : {}),
    order_index: Number(row.order_index ?? 0),
    full_name: String(row.full_name),
    student_code: String(row.student_code),
    access_code: row.access_code ? String(row.access_code) : null,
    handwriting_sample_url: row.handwriting_sample_url ? String(row.handwriting_sample_url) : null,
    handwriting_sample_note: row.handwriting_sample_note ? String(row.handwriting_sample_note) : null,
    handwriting_sample_updated_at: row.handwriting_sample_updated_at
      ? toIso(row.handwriting_sample_updated_at)
      : null,
    created_at: toIso(row.created_at),
  };
}

function mapExamRow(row: Record<string, unknown>): ExamRecord {
  const title = String(row.title);
  const description = row.description ? String(row.description) : null;
  const sourceFilename = row.source_filename ? String(row.source_filename) : null;
  return {
    id: String(row.id),
    title,
    description,
    subject: normalizeExamSubject(
      row.subject ? String(row.subject) : undefined,
      `${title} ${description || ''} ${sourceFilename || ''}`
    ),
    total_points: Number(row.total_points ?? 10),
    source_filename: sourceFilename,
    ...(row.teacher_id ? { teacher_id: String(row.teacher_id) } : {}),
    created_at: toIso(row.created_at),
    ...(row.question_count !== undefined && row.question_count !== null
      ? { question_count: Number(row.question_count) }
      : {}),
  };
}

function mapQuestionRow(row: Record<string, unknown>): ExamQuestionRecord {
  return {
    id: String(row.id),
    exam_id: String(row.exam_id),
    part: row.part as ExamQuestionRecord['part'],
    question_number: Number(row.question_number ?? 1),
    points: Number(row.points ?? 0.25),
    content: (row.content || {}) as ExamQuestionRecord['content'],
    answer: (row.answer || {}) as ExamQuestionRecord['answer'],
    created_at: toIso(row.created_at),
  };
}

function normalizeExamPoolIds(raw: unknown, fallbackExamId?: string): string[] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }
  const list = Array.isArray(parsed)
    ? Array.from(
        new Set(
          parsed
            .map((item) => (typeof item === 'string' ? item.trim() : ''))
            .filter(Boolean)
        )
      )
    : [];
  if (list.length === 0 && fallbackExamId) {
    return [fallbackExamId];
  }
  if (fallbackExamId && !list.includes(fallbackExamId)) {
    return [fallbackExamId, ...list];
  }
  return list;
}

function pickRandomExamFromPool(
  poolIds: string[],
  excludeExamId?: string | null
): string | null {
  if (poolIds.length === 0) return null;
  if (poolIds.length === 1) return poolIds[0];
  const preferred =
    excludeExamId && poolIds.some((id) => id !== excludeExamId)
      ? poolIds.filter((id) => id !== excludeExamId)
      : poolIds;
  return preferred[randomInt(0, preferred.length)] || preferred[0];
}

function normalizeSolutionVisibilityNeon(raw: unknown): AssignmentSolutionVisibility {
  return raw === 'after_exam_end' ? 'after_exam_end' : 'on_submit';
}

function mapAssignmentRow(row: Record<string, unknown>): ExamAssignmentRecord {
  const examId = String(row.exam_id);
  const examPoolIds = normalizeExamPoolIds(row.exam_pool_ids, examId);
  const examObj =
    row.exams && typeof row.exams === 'object'
      ? mapExamRow(row.exams as Record<string, unknown>)
      : undefined;
  const classObj =
    row.classes && typeof row.classes === 'object'
      ? mapClassRow(row.classes as Record<string, unknown>)
      : undefined;
  const poolExamsRaw = Array.isArray(row.pool_exams)
    ? (row.pool_exams as Record<string, unknown>[])
        .filter((item) => item && typeof item === 'object')
        .map(mapExamRow)
    : undefined;

  return {
    id: String(row.id),
    exam_id: examId,
    exam_pool_ids: examPoolIds,
    ...(poolExamsRaw && poolExamsRaw.length > 0 ? { pool_exams: poolExamsRaw } : {}),
    class_id: row.class_id ? String(row.class_id) : null,
    ...(row.teacher_id ? { teacher_id: String(row.teacher_id) } : {}),
    is_open_class: Boolean(row.is_open_class),
    max_attempts: Math.max(
      1,
      Number(row.max_attempts ?? (row.is_open_class ? 2 : 1))
    ),
    start_time: toIso(row.start_time),
    end_time: toIso(row.end_time),
    duration_minutes: Number(row.duration_minutes ?? 45),
    shuffle_questions: Boolean(row.shuffle_questions),
    shuffle_options: Boolean(row.shuffle_options),
    require_access_code: Boolean(row.require_access_code),
    anti_cheat_enabled: row.anti_cheat_enabled !== false,
    solution_visibility: normalizeSolutionVisibilityNeon(row.solution_visibility),
    created_at: toIso(row.created_at),
    ...(examObj ? { exams: examObj } : {}),
    ...(classObj ? { classes: classObj } : {}),
  };
}

async function hydrateAssignmentPoolsNeon(
  sql: ReturnType<typeof getNeonSql>,
  assignments: ExamAssignmentRecord[]
): Promise<ExamAssignmentRecord[]> {
  const poolExamIds = Array.from(
    new Set(
      assignments.flatMap((a) =>
        Array.isArray(a.exam_pool_ids) && a.exam_pool_ids.length > 1
          ? a.exam_pool_ids
          : []
      )
    )
  );
  if (poolExamIds.length === 0) return assignments;

  const examRows = await sql.query(
    `SELECT * FROM exams WHERE id = ANY($1::uuid[])`,
    [poolExamIds]
  );
  const examMap = new Map<string, ExamRecord>();
  for (const row of examRows as Record<string, unknown>[]) {
    const mapped = mapExamRow(row);
    examMap.set(mapped.id, mapped);
  }

  return assignments.map((a) => {
    const ids = a.exam_pool_ids || [];
    if (ids.length <= 1) return a;
    const poolExams = ids
      .map((id) => examMap.get(id))
      .filter((e): e is ExamRecord => Boolean(e));
    return poolExams.length > 0 ? { ...a, pool_exams: poolExams } : a;
  });
}

let ensureAntiCheatColumnsPromise: Promise<void> | null = null;
let ensureTeacherSchemaPromise: Promise<void> | null = null;

async function ensureSubmissionsAntiCheatColumnsNeon(
  sql: ReturnType<typeof getNeonSql>
): Promise<void> {
  if (!ensureAntiCheatColumnsPromise) {
    ensureAntiCheatColumnsPromise = (async () => {
      await sql.query(`ALTER TABLE exam_assignments ALTER COLUMN class_id DROP NOT NULL`);
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS is_open_class boolean NOT NULL DEFAULT false`
      );
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 1`
      );
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS anti_cheat_enabled boolean NOT NULL DEFAULT true`
      );
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS solution_visibility text NOT NULL DEFAULT 'on_submit'`
      );
      await sql.query(`ALTER TABLE submissions ALTER COLUMN student_id DROP NOT NULL`);
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS custom_student_name text`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS custom_class_name text`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS tab_switch_count integer DEFAULT 0`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS penalty_percent numeric DEFAULT 0`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS violation_note text`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS disqualified_at timestamp with time zone`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS violation_history_count integer NOT NULL DEFAULT 0`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS has_previous_violation boolean NOT NULL DEFAULT false`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS shuffle_nonce text`
      );
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS exam_pool_ids jsonb NOT NULL DEFAULT '[]'::jsonb`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS assigned_exam_id uuid`
      );
      await sql.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_assignments_open_unique
          ON exam_assignments(exam_id, teacher_id)
          WHERE is_open_class = true
      `);
      await sql.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_open_attempt
          ON submissions (assignment_id, LOWER(REGEXP_REPLACE(BTRIM(custom_student_name), '\\s+', ' ', 'g')), attempt_number)
          WHERE student_id IS NULL AND custom_student_name IS NOT NULL
      `);
      await sql.query(`
        DO $$
        DECLARE
          c_name text;
        BEGIN
          FOR c_name IN
            SELECT con.conname
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
            WHERE rel.relname = 'submissions'
              AND con.contype = 'c'
              AND pg_get_constraintdef(con.oid) ILIKE '%status%'
          LOOP
            EXECUTE format('ALTER TABLE submissions DROP CONSTRAINT IF EXISTS %I', c_name);
          END LOOP;
          ALTER TABLE submissions ADD CONSTRAINT submissions_status_check
            CHECK (status IN ('in_progress', 'submitted', 'grading_essay', 'graded', 'disqualified_cooldown', 'permanently_disqualified'));
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$;
      `);
    })().catch((err) => {
      ensureAntiCheatColumnsPromise = null;
      throw err;
    });
  }
  await ensureAntiCheatColumnsPromise;
}

export async function ensureTeacherIsolationSchemaNeon(
  sqlOverride?: ReturnType<typeof getNeonSql>
): Promise<void> {
  const sql = sqlOverride || getNeonSql();
  if (!ensureTeacherSchemaPromise) {
    ensureTeacherSchemaPromise = (async () => {
      await sql.query(`
        CREATE TABLE IF NOT EXISTS teachers (
          id text PRIMARY KEY DEFAULT ('teacher_' || replace(gen_random_uuid()::text, '-', '')),
          username text NOT NULL UNIQUE,
          email text,
          password text NOT NULL,
          full_name text NOT NULL,
          phone text,
          role text NOT NULL DEFAULT 'teacher' CHECK (role IN ('super_admin', 'admin', 'teacher')),
          is_active boolean NOT NULL DEFAULT true,
          gemini_api_key text,
          gemini_api_keys text,
          allow_system_key_fallback boolean NOT NULL DEFAULT false,
          invite_code_used text,
          created_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(`ALTER TABLE teachers ADD COLUMN IF NOT EXISTS email text`);
      await sql.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_email_lower ON teachers (lower(email)) WHERE email IS NOT NULL AND btrim(email) <> ''`
      );
      await sql.query(`ALTER TABLE teachers ADD COLUMN IF NOT EXISTS phone text`);
      await sql.query(
        `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true`
      );
      await sql.query(`
        DO $$
        DECLARE
          c_name text;
        BEGIN
          FOR c_name IN
            SELECT con.conname
            FROM pg_constraint con
            INNER JOIN pg_class rel ON rel.oid = con.conrelid
            WHERE rel.relname = 'teachers'
              AND con.contype = 'c'
              AND pg_get_constraintdef(con.oid) ILIKE '%role%'
          LOOP
            EXECUTE format('ALTER TABLE teachers DROP CONSTRAINT IF EXISTS %I', c_name);
          END LOOP;
          ALTER TABLE teachers ADD CONSTRAINT teachers_role_check CHECK (role IN ('super_admin', 'admin', 'teacher'));
        END $$;
      `);
      await sql.query(
        `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS gemini_api_key text`
      );
      await sql.query(
        `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS gemini_api_keys text`
      );
      await sql.query(
        `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS allow_system_key_fallback boolean NOT NULL DEFAULT false`
      );
      await sql.query(
        `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS invite_code_used text`
      );
      await sql.query(`
        CREATE TABLE IF NOT EXISTS invite_codes (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          code text NOT NULL UNIQUE,
          max_uses integer,
          used_count integer NOT NULL DEFAULT 0,
          is_active boolean NOT NULL DEFAULT true,
          note text,
          created_by text DEFAULT '${ROOT_TEACHER_ID}',
          created_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_invite_codes_code_upper ON invite_codes (UPPER(BTRIM(code)))`
      );
      await sql.query(
        `ALTER TABLE classes ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}'`
      );
      await sql.query(`ALTER TABLE classes ADD COLUMN IF NOT EXISTS school_year text`);
      await sql.query(
        `ALTER TABLE students ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}'`
      );
      await sql.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_url text`);
      await sql.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_note text`);
      await sql.query(
        `ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_updated_at timestamp with time zone`
      );
      await sql.query(`
        CREATE TABLE IF NOT EXISTS exam_essay_reviews (
          exam_id uuid PRIMARY KEY REFERENCES exams(id) ON DELETE CASCADE,
          teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}',
          review_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          updated_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `ALTER TABLE exams ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}'`
      );
      await sql.query(`ALTER TABLE exams ADD COLUMN IF NOT EXISTS subject text`);
      await sql.query(
        `ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}'`
      );
      await sql.query(
        `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}'`
      );

      // Cho phép mỗi giáo viên có cùng tên lớp (VD: 12A10) mà không xung đột toàn cục
      await sql.query(`ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_name_key`);
      await sql.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_teacher_name ON classes(teacher_id, name)`
      );
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id)`);
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_students_teacher ON students(teacher_id)`);
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_exams_teacher ON exams(teacher_id, created_at DESC)`);
      await sql.query(`
        CREATE TABLE IF NOT EXISTS exam_matrices (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}',
          title text NOT NULL,
          subject text NOT NULL,
          grade integer NOT NULL DEFAULT 12,
          exam_type text NOT NULL DEFAULT 'Cuối HK1',
          duration_minutes integer NOT NULL DEFAULT 90,
          matrix_data jsonb NOT NULL,
          created_at timestamp with time zone DEFAULT now(),
          updated_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `CREATE INDEX IF NOT EXISTS idx_exam_matrices_teacher ON exam_matrices(teacher_id, updated_at DESC)`
      );
      await sql.query(`
        CREATE TABLE IF NOT EXISTS lesson_plans (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}',
          title text NOT NULL,
          education_level text NOT NULL DEFAULT 'THPT',
          subject text NOT NULL,
          grade integer NOT NULL DEFAULT 12,
          periods integer NOT NULL DEFAULT 2,
          digital_level text NOT NULL DEFAULT 'co_ban',
          plan_data jsonb NOT NULL,
          created_at timestamp with time zone DEFAULT now(),
          updated_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `CREATE INDEX IF NOT EXISTS idx_lesson_plans_teacher ON lesson_plans(teacher_id, updated_at DESC)`
      );
      await sql.query(`
        CREATE TABLE IF NOT EXISTS interactive_games (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          share_code text NOT NULL UNIQUE,
          teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}',
          title text NOT NULL,
          subject text NOT NULL DEFAULT 'Toán học',
          grade integer NOT NULL DEFAULT 12,
          mode text NOT NULL DEFAULT 'golden_bell',
          homework_enabled boolean NOT NULL DEFAULT true,
          game_data jsonb NOT NULL,
          created_at timestamp with time zone DEFAULT now(),
          updated_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `CREATE INDEX IF NOT EXISTS idx_interactive_games_teacher ON interactive_games(teacher_id, updated_at DESC)`
      );
      await sql.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_interactive_games_share_code_upper ON interactive_games(UPPER(BTRIM(share_code)))`
      );
      await sql.query(`
        CREATE TABLE IF NOT EXISTS interactive_game_attempts (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          game_id uuid NOT NULL REFERENCES interactive_games(id) ON DELETE CASCADE,
          share_code text NOT NULL,
          teacher_id text NOT NULL DEFAULT '${ROOT_TEACHER_ID}',
          student_name text NOT NULL,
          class_name text NOT NULL DEFAULT '',
          mode_played text NOT NULL DEFAULT 'golden_bell',
          score integer NOT NULL DEFAULT 0,
          max_score integer NOT NULL DEFAULT 0,
          correct_count integer NOT NULL DEFAULT 0,
          total_questions integer NOT NULL DEFAULT 0,
          duration_seconds integer NOT NULL DEFAULT 0,
          answers jsonb NOT NULL DEFAULT '{}'::jsonb,
          submitted_at timestamp with time zone DEFAULT now()
        )
      `);
      await sql.query(
        `CREATE INDEX IF NOT EXISTS idx_interactive_game_attempts_game ON interactive_game_attempts(game_id, submitted_at DESC)`
      );
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS pass_code text NOT NULL DEFAULT ''`);
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS eliminated_at_question integer`);
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS is_champion boolean NOT NULL DEFAULT false`);
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS puzzle_answer text NOT NULL DEFAULT ''`);
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS puzzle_is_correct boolean`);
      await sql.query(`ALTER TABLE interactive_game_attempts ADD COLUMN IF NOT EXISTS puzzle_points_earned integer NOT NULL DEFAULT 0`);
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_exam_assignments_teacher ON exam_assignments(teacher_id)`);
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_submissions_teacher ON submissions(teacher_id)`);

      // Đồng bộ teacher_id cho dữ liệu con nếu tồn tại trước khi phân quyền
      await sql.query(`
        UPDATE students s
        SET teacher_id = c.teacher_id
        FROM classes c
        WHERE s.class_id = c.id AND s.teacher_id IS DISTINCT FROM c.teacher_id
      `);
      await sql.query(`
        UPDATE exam_assignments ea
        SET teacher_id = e.teacher_id
        FROM exams e
        WHERE ea.exam_id = e.id AND ea.teacher_id IS DISTINCT FROM e.teacher_id
      `);
      await sql.query(`
        UPDATE submissions s
        SET teacher_id = ea.teacher_id
        FROM exam_assignments ea
        WHERE s.assignment_id = ea.id AND s.teacher_id IS DISTINCT FROM ea.teacher_id
      `);

      const rootPasswordHash = await hashTeacherPassword(getAdminPassword());
      await sql.query(
        `
        INSERT INTO teachers (id, username, password, full_name, role, is_active)
        VALUES ($1, $2, $3, $4, 'admin', true)
        ON CONFLICT (id) DO NOTHING
        `,
        [ROOT_TEACHER_ID, ROOT_TEACHER_USERNAME, rootPasswordHash, ROOT_TEACHER_FULLNAME]
      );
    })().catch((err) => {
      ensureTeacherSchemaPromise = null;
      throw err;
    });
  }
  await ensureTeacherSchemaPromise;
}

export async function getTeacherByUsernameNeon(
  usernameOrEmail: string
): Promise<(TeacherRecord & { password: string }) | null> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const identifier = usernameOrEmail.trim();
  const rows = await sql.query(
    `SELECT * FROM teachers WHERE lower(username) = lower($1) OR lower(COALESCE(email, '')) = lower($1) LIMIT 1`,
    [identifier]
  );
  if (rows.length === 0) return null;
  const row = rows[0] as Record<string, unknown>;
  return {
    ...mapTeacherRow(row),
    password: String(row.password || ''),
  };
}

export async function getTeacherByIdNeon(teacherId: string): Promise<TeacherRecord | null> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(`SELECT * FROM teachers WHERE id = $1 LIMIT 1`, [teacherId]);
  if (rows.length === 0) return null;
  return mapTeacherRow(rows[0] as Record<string, unknown>);
}

export async function listTeachersWithStatsNeon(): Promise<{
  teachers: TeacherRecord[];
  stats: TeacherAdminStats;
}> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const [rows, totalsRows] = await Promise.all([
    sql.query(`
      SELECT
        t.id,
        t.username,
        t.email,
        t.full_name,
        t.phone,
        t.role,
        t.is_active,
        t.gemini_api_key,
        t.gemini_api_keys,
        t.allow_system_key_fallback,
        t.invite_code_used,
        t.created_at,
        COALESCE(ex.cnt, 0)::int AS exams_count,
        COALESCE(ea.cnt, 0)::int AS assignments_count,
        COALESCE(sub.cnt, 0)::int AS submissions_count
      FROM teachers t
      LEFT JOIN (SELECT teacher_id, COUNT(*)::int AS cnt FROM exams GROUP BY teacher_id) ex
        ON ex.teacher_id = t.id
      LEFT JOIN (SELECT teacher_id, COUNT(*)::int AS cnt FROM exam_assignments GROUP BY teacher_id) ea
        ON ea.teacher_id = t.id
      LEFT JOIN (SELECT teacher_id, COUNT(*)::int AS cnt FROM submissions GROUP BY teacher_id) sub
        ON sub.teacher_id = t.id
      ORDER BY (t.role IN ('super_admin', 'admin')) DESC, t.created_at DESC
    `),
    sql.query(`
      SELECT
        (SELECT COUNT(*)::int FROM exams) AS total_exams,
        (SELECT COUNT(*)::int FROM exam_assignments) AS total_assignments,
        (SELECT COUNT(*)::int FROM submissions) AS total_submissions
    `),
  ]);

  const teachers = (rows as Record<string, unknown>[]).map(mapTeacherRow);
  const totals = (totalsRows[0] || {}) as Record<string, unknown>;
  return {
    teachers,
    stats: {
      totalTeachers: teachers.length,
      totalExams: Number(totals.total_exams ?? 0),
      totalAssignments: Number(totals.total_assignments ?? 0),
      totalSubmissions: Number(totals.total_submissions ?? 0),
    },
  };
}

export async function listTeachersNeon(): Promise<TeacherRecord[]> {
  const { teachers } = await listTeachersWithStatsNeon();
  return teachers;
}

export async function getTeacherGeminiKeyNeon(teacherId: string): Promise<{
  apiKey: string | null;
  apiKeys: string[];
  allowSystemKeyFallback: boolean;
  isActive: boolean;
}> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `SELECT gemini_api_key, gemini_api_keys, allow_system_key_fallback, is_active FROM teachers WHERE id = $1 LIMIT 1`,
    [teacherId]
  );
  if (rows.length === 0) {
    return { apiKey: null, apiKeys: [], allowSystemKeyFallback: false, isActive: true };
  }
  const row = rows[0] as Record<string, unknown>;
  const apiKeys = parseGeminiKeysFromDbFields(row.gemini_api_keys, row.gemini_api_key);
  return {
    apiKey: apiKeys[0] || null,
    apiKeys,
    allowSystemKeyFallback: Boolean(row.allow_system_key_fallback),
    isActive: row.is_active !== false,
  };
}

export async function getTeacherGeminiKeysNeon(teacherId: string): Promise<{
  apiKeys: string[];
  allowSystemKeyFallback: boolean;
  isActive: boolean;
}> {
  const info = await getTeacherGeminiKeyNeon(teacherId);
  return {
    apiKeys: info.apiKeys,
    allowSystemKeyFallback: info.allowSystemKeyFallback,
    isActive: info.isActive,
  };
}

export async function updateTeacherGeminiKeysNeon(
  teacherId: string,
  rawKeys: string[]
): Promise<{
  hasGeminiKey: boolean;
  maskedKey: string | null;
  apiKeys: string[];
  maskedKeys: string[];
}> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const cleanedKeys = normalizeGeminiApiKeysList(rawKeys, MAX_TEACHER_GEMINI_KEYS);
  const primaryKey = cleanedKeys[0] || null;
  const serializedKeys = JSON.stringify(cleanedKeys);

  const rows = await sql.query(
    `
    UPDATE teachers
    SET gemini_api_key = $1,
        gemini_api_keys = $2
    WHERE id = $3
    RETURNING gemini_api_key, gemini_api_keys
    `,
    [primaryKey, serializedKeys, teacherId]
  );
  if (rows.length === 0) {
    throw new Error('Không tìm thấy tài khoản giáo viên trong cơ sở dữ liệu.');
  }
  const storedKeys = parseGeminiKeysFromDbFields(
    (rows[0] as Record<string, unknown>).gemini_api_keys,
    (rows[0] as Record<string, unknown>).gemini_api_key
  );
  const maskedKeys = storedKeys
    .map((k) => maskGeminiApiKey(k))
    .filter((m): m is string => Boolean(m));
  return {
    hasGeminiKey: maskedKeys.length > 0,
    maskedKey: maskedKeys[0] || null,
    apiKeys: storedKeys,
    maskedKeys,
  };
}

export async function updateTeacherGeminiKeyNeon(
  teacherId: string,
  apiKey: string | null
): Promise<{ hasGeminiKey: boolean; maskedKey: string | null }> {
  const cleaned = typeof apiKey === 'string' && apiKey.trim() ? [apiKey.trim()] : [];
  const res = await updateTeacherGeminiKeysNeon(teacherId, cleaned);
  return {
    hasGeminiKey: res.hasGeminiKey,
    maskedKey: res.maskedKey,
  };
}

export async function createTeacherNeon(params: {
  username: string;
  email?: string | null;
  password: string;
  full_name: string;
  phone?: string | null;
  gemini_api_key?: string | null;
  invite_code_used?: string | null;
  allow_system_key_fallback?: boolean;
  role?: TeacherRole;
}): Promise<TeacherRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const username = params.username.trim().toLowerCase();
  const email =
    typeof params.email === 'string' && params.email.trim()
      ? params.email.trim().toLowerCase()
      : username.includes('@')
      ? username
      : null;
  const fullName = params.full_name.trim();
  const phone = typeof params.phone === 'string' && params.phone.trim() ? params.phone.trim() : null;
  const geminiApiKey =
    typeof params.gemini_api_key === 'string' && params.gemini_api_key.trim()
      ? params.gemini_api_key.trim()
      : null;
  const inviteCodeUsed =
    typeof params.invite_code_used === 'string' && params.invite_code_used.trim()
      ? params.invite_code_used.trim().toUpperCase()
      : null;
  const allowFallback = Boolean(params.allow_system_key_fallback);
  const rawPassword = params.password;

  if (!/^[a-z0-9_.@+-]{3,80}$/.test(username)) {
    throw new Error(
      'Email / Tên đăng nhập dài 3–80 ký tự, không chứa khoảng trắng hoặc ký tự đặc biệt.'
    );
  }
  if (!fullName) {
    throw new Error('Vui lòng nhập họ tên giáo viên.');
  }
  if (!rawPassword || rawPassword.length < 4) {
    throw new Error('Mật khẩu phải có ít nhất 4 ký tự.');
  }

  const passwordHash = await hashTeacherPassword(rawPassword);
  const role: TeacherRole = normalizeTeacherRole(params.role);

  const initialKeysJson = geminiApiKey ? JSON.stringify([geminiApiKey]) : JSON.stringify([]);

  try {
    const rows = await sql.query(
      `
      INSERT INTO teachers (
        username, email, password, full_name, phone, role, is_active,
        gemini_api_key, gemini_api_keys, allow_system_key_fallback, invite_code_used
      )
      VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $9, $10)
      RETURNING id, username, email, full_name, phone, role, is_active, gemini_api_key, gemini_api_keys, allow_system_key_fallback, invite_code_used, created_at
      `,
      [
        username,
        email,
        passwordHash,
        fullName,
        phone,
        role,
        geminiApiKey,
        initialKeysJson,
        allowFallback,
        inviteCodeUsed,
      ]
    );
    return mapTeacherRow(rows[0] as Record<string, unknown>);
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error(`Email / Tên đăng nhập "${username}" đã tồn tại.`);
    }
    throw err;
  }
}

export async function updateTeacherNeon(
  teacherId: string,
  patch: {
    full_name?: string;
    phone?: string | null;
    password?: string;
    is_active?: boolean;
    allow_system_key_fallback?: boolean;
  }
): Promise<TeacherRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  if (teacherId === ROOT_TEACHER_ID && patch.is_active === false) {
    throw new Error('Không thể khóa tài khoản quản trị gốc.');
  }

  const existingRows = await sql.query(`SELECT * FROM teachers WHERE id = $1 LIMIT 1`, [
    teacherId,
  ]);
  if (existingRows.length === 0) {
    throw new Error('Không tìm thấy tài khoản giáo viên.');
  }
  const existing = existingRows[0] as Record<string, unknown>;

  const nextFullName =
    typeof patch.full_name === 'string' && patch.full_name.trim()
      ? patch.full_name.trim()
      : String(existing.full_name);
  const nextPhone =
    patch.phone !== undefined
      ? typeof patch.phone === 'string' && patch.phone.trim()
        ? patch.phone.trim()
        : null
      : typeof existing.phone === 'string' && existing.phone.trim()
      ? existing.phone.trim()
      : null;
  const nextActive =
    typeof patch.is_active === 'boolean' ? patch.is_active : Boolean(existing.is_active);
  const nextAllowFallback =
    typeof patch.allow_system_key_fallback === 'boolean'
      ? patch.allow_system_key_fallback
      : Boolean(existing.allow_system_key_fallback);
  const nextPasswordHash =
    typeof patch.password === 'string' && patch.password.trim().length > 0
      ? await hashTeacherPassword(patch.password.trim())
      : String(existing.password);

  const rows = await sql.query(
    `
    UPDATE teachers
    SET full_name = $1, phone = $2, password = $3, is_active = $4, allow_system_key_fallback = $5
    WHERE id = $6
    RETURNING id, username, full_name, phone, role, is_active, gemini_api_key, gemini_api_keys, allow_system_key_fallback, invite_code_used, created_at
    `,
    [nextFullName, nextPhone, nextPasswordHash, nextActive, nextAllowFallback, teacherId]
  );
  return mapTeacherRow(rows[0] as Record<string, unknown>);
}

export async function deleteTeacherNeon(teacherId: string): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  if (teacherId === ROOT_TEACHER_ID) {
    throw new Error('Không thể xóa tài khoản quản trị gốc.');
  }
  await sql.query(`DELETE FROM teachers WHERE id = $1`, [teacherId]);
}

// ============================================================================
// Invite Codes & Self Registration
// ============================================================================

export async function listInviteCodesNeon(): Promise<InviteCodeRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(`
    SELECT id, code, max_uses, used_count, is_active, note, created_by, created_at
    FROM invite_codes
    ORDER BY created_at DESC
  `);
  return (rows as Record<string, unknown>[]).map(mapInviteCodeRow);
}

export async function createInviteCodeNeon(params: {
  code?: string;
  max_uses?: number | null;
  note?: string | null;
  created_by?: string;
}): Promise<InviteCodeRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rawCode = typeof params.code === 'string' ? params.code.trim().toUpperCase() : '';
  const code = rawCode || `GV${randomBytes(3).toString('hex').toUpperCase()}`;

  if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
    throw new Error(
      'Mã mời dài 4–32 ký tự, chỉ gồm chữ in hoa, số, dấu gạch ngang (-) hoặc gạch dưới (_).'
    );
  }

  const maxUses =
    params.max_uses === null || params.max_uses === undefined || Number(params.max_uses) <= 0
      ? null
      : Math.max(1, Math.trunc(Number(params.max_uses)));
  const note = typeof params.note === 'string' && params.note.trim() ? params.note.trim() : null;
  const createdBy = params.created_by || ROOT_TEACHER_ID;

  try {
    const rows = await sql.query(
      `
      INSERT INTO invite_codes (code, max_uses, used_count, is_active, note, created_by)
      VALUES ($1, $2, 0, true, $3, $4)
      RETURNING id, code, max_uses, used_count, is_active, note, created_by, created_at
      `,
      [code, maxUses, note, createdBy]
    );
    return mapInviteCodeRow(rows[0] as Record<string, unknown>);
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error(`Mã mời "${code}" đã tồn tại. Vui lòng chọn mã khác.`);
    }
    throw err;
  }
}

export async function updateInviteCodeNeon(
  id: string,
  patch: { is_active?: boolean; max_uses?: number | null; note?: string | null }
): Promise<InviteCodeRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const existingRows = await sql.query(`SELECT * FROM invite_codes WHERE id = $1::uuid LIMIT 1`, [
    id,
  ]);
  if (existingRows.length === 0) {
    throw new Error('Không tìm thấy mã mời.');
  }
  const existing = existingRows[0] as Record<string, unknown>;
  const nextActive =
    typeof patch.is_active === 'boolean' ? patch.is_active : existing.is_active !== false;
  const nextMaxUses =
    patch.max_uses !== undefined
      ? patch.max_uses === null || Number(patch.max_uses) <= 0
        ? null
        : Math.max(1, Math.trunc(Number(patch.max_uses)))
      : (existing.max_uses as number | null);
  const nextNote =
    patch.note !== undefined
      ? typeof patch.note === 'string' && patch.note.trim()
        ? patch.note.trim()
        : null
      : (existing.note as string | null);

  const rows = await sql.query(
    `
    UPDATE invite_codes
    SET is_active = $1, max_uses = $2, note = $3
    WHERE id = $4::uuid
    RETURNING id, code, max_uses, used_count, is_active, note, created_by, created_at
    `,
    [nextActive, nextMaxUses, nextNote, id]
  );
  return mapInviteCodeRow(rows[0] as Record<string, unknown>);
}

export async function deleteInviteCodeNeon(id: string): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(`DELETE FROM invite_codes WHERE id = $1::uuid`, [id]);
}

export async function precheckInviteRegistrationNeon(params: {
  inviteCode: string;
  username: string;
}): Promise<InviteCodeRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const cleanCode = params.inviteCode.trim().toUpperCase();
  const cleanUsername = params.username.trim().toLowerCase();

  if (!cleanCode) {
    throw new Error('Vui lòng nhập Mã mời từ Quản trị viên.');
  }
  if (!/^[a-z0-9_.@+-]{3,80}$/.test(cleanUsername)) {
    throw new Error(
      'Email / Tên đăng nhập dài 3–80 ký tự, viết liền không dấu và không có khoảng trắng.'
    );
  }
  if (cleanUsername === ROOT_TEACHER_USERNAME || cleanUsername === ROOT_TEACHER_ID) {
    throw new Error('Tên đăng nhập này đã được sử dụng.');
  }

  const inviteRows = await sql.query(
    `SELECT * FROM invite_codes WHERE UPPER(BTRIM(code)) = UPPER(BTRIM($1)) LIMIT 1`,
    [cleanCode]
  );
  if (inviteRows.length === 0) {
    throw new Error('Mã mời không tồn tại. Vui lòng kiểm tra lại với Quản trị viên.');
  }
  const invite = mapInviteCodeRow(inviteRows[0] as Record<string, unknown>);
  if (!invite.is_active) {
    throw new Error('Mã mời này hiện đang tạm tắt.');
  }
  if (invite.max_uses !== null && invite.used_count >= invite.max_uses) {
    throw new Error('Mã mời này đã hết số lượt sử dụng.');
  }

  const existingUser = await sql.query(
    `SELECT id FROM teachers WHERE lower(username) = lower($1) OR lower(COALESCE(email, '')) = lower($1) LIMIT 1`,
    [cleanUsername]
  );
  if (existingUser.length > 0) {
    throw new Error(`Email / Tên đăng nhập "${cleanUsername}" đã được đăng ký.`);
  }

  return invite;
}

export async function registerTeacherWithInviteNeon(params: {
  inviteCode: string;
  fullName: string;
  phone: string;
  username: string;
  password: string;
  geminiApiKey: string;
}): Promise<TeacherRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);

  const cleanCode = params.inviteCode.trim().toUpperCase();
  const cleanName = params.fullName.trim();
  const cleanPhone = params.phone.trim();
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanApiKey = params.geminiApiKey.trim();

  if (!cleanName || cleanName.length < 2) {
    throw new Error('Vui lòng nhập đầy đủ Họ và tên giáo viên.');
  }
  if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 8) {
    throw new Error('Vui lòng nhập Số điện thoại / Zalo hợp lệ.');
  }
  if (!/^[a-z0-9_.@+-]{3,80}$/.test(cleanUsername)) {
    throw new Error('Email / Tên đăng nhập không hợp lệ.');
  }
  if (!params.password || params.password.length < 4) {
    throw new Error('Mật khẩu phải có ít nhất 4 ký tự.');
  }
  if (!cleanApiKey) {
    throw new Error('Vui lòng nhập Google Gemini API Key cá nhân.');
  }

  const claimRows = await sql.query(
    `
    UPDATE invite_codes
    SET used_count = used_count + 1
    WHERE UPPER(BTRIM(code)) = UPPER(BTRIM($1))
      AND is_active = true
      AND (max_uses IS NULL OR used_count < max_uses)
    RETURNING id, code
    `,
    [cleanCode]
  );

  if (claimRows.length === 0) {
    throw new Error('Mã mời không hợp lệ, đã tạm tắt hoặc đã hết lượt sử dụng.');
  }

  const claimed = claimRows[0] as { id: string; code: string };
  try {
    return await createTeacherNeon({
      username: cleanUsername,
      password: params.password,
      full_name: cleanName,
      phone: cleanPhone,
      gemini_api_key: cleanApiKey,
      invite_code_used: claimed.code,
      allow_system_key_fallback: false,
      role: 'teacher',
    });
  } catch (err) {
    await sql
      .query(
        `UPDATE invite_codes SET used_count = GREATEST(0, used_count - 1) WHERE id = $1::uuid`,
        [claimed.id]
      )
      .catch(() => {});
    throw err;
  }
}

function mapSubmissionRow(row: Record<string, unknown>): SubmissionRecord {
  const studentRaw =
    row.students && typeof row.students === 'object'
      ? (row.students as Record<string, unknown>)
      : null;
  const assignRaw =
    row.exam_assignments && typeof row.exam_assignments === 'object'
      ? (row.exam_assignments as Record<string, unknown>)
      : null;

  let studentMapped: StudentRecord | undefined;
  if (studentRaw) {
    const nestedClass =
      studentRaw.classes && typeof studentRaw.classes === 'object'
        ? mapClassRow(studentRaw.classes as Record<string, unknown>)
        : undefined;
    studentMapped = {
      ...mapStudentRow(studentRaw),
      ...(nestedClass ? { classes: nestedClass } : {}),
    };
  }

  return {
    id: String(row.id),
    assignment_id: String(row.assignment_id),
    assigned_exam_id:
      typeof row.assigned_exam_id === 'string' && row.assigned_exam_id.trim()
        ? row.assigned_exam_id.trim()
        : null,
    student_id: row.student_id ? String(row.student_id) : null,
    ...(row.teacher_id ? { teacher_id: String(row.teacher_id) } : {}),
    custom_student_name:
      typeof row.custom_student_name === 'string' ? row.custom_student_name : null,
    custom_class_name:
      typeof row.custom_class_name === 'string' ? row.custom_class_name : null,
    started_at: row.started_at ? toIso(row.started_at) : null,
    submitted_at: row.submitted_at ? toIso(row.submitted_at) : null,
    status: row.status as SubmissionRecord['status'],
    mc_answers: (row.mc_answers || {}) as Record<string, string>,
    tf_answers: (row.tf_answers || {}) as Record<string, Record<string, boolean | null>>,
    short_answers: (row.short_answers || {}) as Record<string, string>,
    essay_images: (row.essay_images || {}) as Record<string, string[]>,
    auto_score: (row.auto_score || {}) as AutoScoreBreakdown,
    final_score: Number(row.final_score ?? 0),
    tab_switch_count: Number(
      row.tab_switch_count ??
        (row.auto_score as Record<string, unknown> | undefined)?.tab_switch_count ??
        0
    ),
    penalty_percent: Number(
      row.penalty_percent ??
        (row.auto_score as Record<string, unknown> | undefined)?.penalty_percent ??
        0
    ),
    violation_note:
      typeof row.violation_note === 'string'
        ? row.violation_note
        : typeof (row.auto_score as Record<string, unknown> | undefined)?.violation_note === 'string'
        ? String((row.auto_score as Record<string, unknown>).violation_note)
        : null,
    disqualified_at: row.disqualified_at ? toIso(row.disqualified_at) : null,
    violation_history_count: Number(
      row.violation_history_count ??
        (row.auto_score as Record<string, unknown> | undefined)?.violation_history_count ??
        0
    ),
    has_previous_violation: Boolean(
      row.has_previous_violation ||
        (row.auto_score as Record<string, unknown> | undefined)?.has_previous_violation
    ),
    attempt_number: Math.max(1, Number(row.attempt_number ?? 1)),
    shuffle_nonce: typeof row.shuffle_nonce === 'string' ? row.shuffle_nonce : null,
    ...(row.server_now ? { server_now: toIso(row.server_now) } : {}),
    created_at: toIso(row.created_at),
    ...(studentMapped ? { students: studentMapped } : {}),
    ...(assignRaw ? { exam_assignments: mapAssignmentRow(assignRaw) } : {}),
  };
}

export async function fetchDashboardDataNeon(teacherId = ROOT_TEACHER_ID): Promise<{
  classesCount: number;
  studentsCount: number;
  examsCount: number;
  submissionsCount: number;
  openAssignments: ExamAssignmentRecord[];
  schemaError: boolean;
}> {
  const sql = getNeonSql();
  try {
    await ensureTeacherIsolationSchemaNeon(sql);
    await ensureSubmissionsAntiCheatColumnsNeon(sql);
    const [countsRows, assignRows] = await Promise.all([
      sql.query(
        `
        SELECT
          (SELECT COUNT(*)::int FROM classes WHERE teacher_id = $1) AS classes_count,
          (SELECT COUNT(*)::int FROM students WHERE teacher_id = $1) AS students_count,
          (SELECT COUNT(*)::int FROM exams WHERE teacher_id = $1) AS exams_count,
          (
            SELECT COUNT(*)::int
            FROM submissions s
            JOIN exam_assignments ea ON ea.id = s.assignment_id
            WHERE ea.teacher_id = $1
          ) AS submissions_count
        `,
        [teacherId]
      ),
      sql.query(
        `
        SELECT
          a.*,
          row_to_json(e.*) AS exams,
          row_to_json(c.*) AS classes
        FROM exam_assignments a
        LEFT JOIN exams e ON e.id = a.exam_id
        LEFT JOIN classes c ON c.id = a.class_id
        WHERE a.teacher_id = $1 AND a.end_time >= $2::timestamptz
        ORDER BY a.start_time ASC
        `,
        [teacherId, new Date().toISOString()]
      ),
    ]);

    const cRow = (countsRows[0] || {}) as Record<string, unknown>;
    const openAssignments = await hydrateAssignmentPoolsNeon(
      sql,
      (assignRows as Record<string, unknown>[]).map(mapAssignmentRow)
    );
    return {
      classesCount: Number(cRow.classes_count ?? 0),
      studentsCount: Number(cRow.students_count ?? 0),
      examsCount: Number(cRow.exams_count ?? 0),
      submissionsCount: Number(cRow.submissions_count ?? 0),
      openAssignments,
      schemaError: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('relation') || msg.includes('does not exist')) {
      return {
        classesCount: 0,
        studentsCount: 0,
        examsCount: 0,
        submissionsCount: 0,
        openAssignments: [],
        schemaError: true,
      };
    }
    throw err;
  }
}

export async function listClassesNeon(teacherId = ROOT_TEACHER_ID): Promise<ClassRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT
      c.*,
      COALESCE(sc.students_count, 0)::int AS students_count,
      COALESCE(ac.assignments_count, 0)::int AS assignments_count
    FROM classes c
    LEFT JOIN (
      SELECT class_id, COUNT(*)::int AS students_count
      FROM students
      GROUP BY class_id
    ) sc ON sc.class_id = c.id
    LEFT JOIN (
      SELECT class_id, COUNT(*)::int AS assignments_count
      FROM exam_assignments
      WHERE class_id IS NOT NULL AND teacher_id = $1
      GROUP BY class_id
    ) ac ON ac.class_id = c.id
    WHERE c.teacher_id = $1
    ORDER BY c.name ASC
    `,
    [teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapClassRow);
}

export async function createClassNeon(
  name: string,
  teacherId = ROOT_TEACHER_ID,
  schoolYear?: string | null
): Promise<ClassRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const trimmed = name.trim();
  const cleanYear = schoolYear?.trim() || null;
  try {
    const rows = await sql.query(
      `INSERT INTO classes (name, school_year, teacher_id) VALUES ($1, $2, $3) RETURNING *`,
      [trimmed, cleanYear, teacherId]
    );
    return mapClassRow(rows[0] as Record<string, unknown>);
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error(`Lớp "${trimmed}" đã tồn tại.`);
    }
    throw err;
  }
}

export async function updateClassNeon(
  classId: string,
  patch: { name?: string; school_year?: string | null },
  teacherId = ROOT_TEACHER_ID
): Promise<ClassRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const existing = await sql.query(
    `SELECT * FROM classes WHERE id = $1::uuid AND teacher_id = $2 LIMIT 1`,
    [classId, teacherId]
  );
  if (existing.length === 0) {
    throw new Error('Không tìm thấy lớp học hoặc bạn không có quyền chỉnh sửa.');
  }
  const cur = existing[0] as Record<string, unknown>;
  const nextName =
    patch.name !== undefined && patch.name.trim() ? patch.name.trim() : String(cur.name);
  const nextYear =
    patch.school_year !== undefined
      ? patch.school_year?.trim() || null
      : (cur.school_year as string | null) ?? null;

  try {
    const rows = await sql.query(
      `
      UPDATE classes
      SET name = $3, school_year = $4
      WHERE id = $1::uuid AND teacher_id = $2
      RETURNING *
      `,
      [classId, teacherId, nextName, nextYear]
    );
    return mapClassRow(rows[0] as Record<string, unknown>);
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error(`Lớp "${nextName}" đã tồn tại.`);
    }
    throw err;
  }
}

export async function upsertClassByNameNeon(
  name: string,
  teacherId = ROOT_TEACHER_ID
): Promise<ClassRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const trimmed = name.trim();
  const rows = await sql.query(
    `
    INSERT INTO classes (name, teacher_id)
    VALUES ($1, $2)
    ON CONFLICT (teacher_id, name) DO UPDATE SET name = EXCLUDED.name
    RETURNING *
    `,
    [trimmed, teacherId]
  );
  return mapClassRow(rows[0] as Record<string, unknown>);
}

export async function deleteClassNeon(
  classId: string,
  teacherId = ROOT_TEACHER_ID
): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(`DELETE FROM classes WHERE id = $1::uuid AND teacher_id = $2`, [
    classId,
    teacherId,
  ]);
}

export async function listStudentsByClassNeon(
  classId: string,
  options?: { teacherId?: string; assignmentId?: string }
): Promise<StudentRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);

  if (options?.assignmentId) {
    const rows = await sql.query(
      `
      SELECT st.*
      FROM students st
      INNER JOIN exam_assignments ea ON ea.class_id = st.class_id
      WHERE st.class_id = $1::uuid AND ea.id = $2::uuid
      ORDER BY st.order_index ASC, st.full_name ASC
      `,
      [classId, options.assignmentId]
    );
    return (rows as Record<string, unknown>[]).map(mapStudentRow);
  }

  if (options?.teacherId) {
    const rows = await sql.query(
      `
      SELECT st.*
      FROM students st
      INNER JOIN classes c ON c.id = st.class_id
      WHERE st.class_id = $1::uuid AND c.teacher_id = $2
      ORDER BY st.order_index ASC, st.full_name ASC
      `,
      [classId, options.teacherId]
    );
    return (rows as Record<string, unknown>[]).map(mapStudentRow);
  }

  throw new Error('Không có quyền truy vấn danh sách học sinh của lớp này.');
}

export async function upsertStudentsNeon(
  rows: Array<{
    id?: string;
    class_id: string;
    order_index: number;
    full_name: string;
    student_code: string;
    access_code: string | null;
  }>,
  teacherId = ROOT_TEACHER_ID
): Promise<void> {
  if (rows.length === 0) return;

  // Lọc trùng theo khóa xung đột UNIQUE (class_id, student_code) để tránh lỗi PostgreSQL 21000
  const dedupedMap = new Map<
    string,
    {
      class_id: string;
      order_index: number;
      full_name: string;
      student_code: string;
      access_code: string | null;
    }
  >();

  for (const r of rows) {
    const normalizedCode = String(r.student_code || '').trim().toUpperCase();
    const normalizedName = String(r.full_name || '').trim();
    if (!r.class_id || !normalizedCode || !normalizedName) continue;

    dedupedMap.set(`${r.class_id}::${normalizedCode}`, {
      class_id: r.class_id,
      order_index: Number(r.order_index) || 0,
      full_name: normalizedName,
      student_code: normalizedCode,
      access_code: r.access_code ? String(r.access_code).trim() : null,
    });
  }

  const uniqueRows = Array.from(dedupedMap.values());
  if (uniqueRows.length === 0) return;

  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);

  const classIds = Array.from(new Set(uniqueRows.map((r) => r.class_id)));
  const ownedClasses = await sql.query(
    `SELECT id FROM classes WHERE id = ANY($1::uuid[]) AND teacher_id = $2`,
    [classIds, teacherId]
  );
  if (ownedClasses.length !== classIds.length) {
    throw new Error('Bạn không có quyền thêm học sinh vào lớp không thuộc tài khoản của mình.');
  }

  const values: unknown[] = [];
  const tuples: string[] = [];
  uniqueRows.forEach((r, idx) => {
    const base = idx * 6;
    tuples.push(
      `($${base + 1}::uuid, $${base + 2}, $${base + 3}::int, $${base + 4}, $${base + 5}, $${base + 6})`
    );
    values.push(
      r.class_id,
      teacherId,
      r.order_index,
      r.full_name,
      r.student_code,
      r.access_code
    );
  });

  await sql.query(
    `
    INSERT INTO students (class_id, teacher_id, order_index, full_name, student_code, access_code)
    VALUES ${tuples.join(', ')}
    ON CONFLICT (class_id, student_code)
    DO UPDATE SET
      teacher_id = EXCLUDED.teacher_id,
      order_index = EXCLUDED.order_index,
      full_name = EXCLUDED.full_name,
      access_code = EXCLUDED.access_code
    `,
    values
  );
}

export async function updateStudentNeon(
  studentId: string,
  patch: {
    full_name?: string;
    student_code?: string;
    access_code?: string | null;
    order_index?: number;
    handwriting_sample_url?: string | null;
    handwriting_sample_note?: string | null;
    handwriting_sample_updated_at?: string | null;
  },
  teacherId = ROOT_TEACHER_ID
): Promise<StudentRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const existing = await sql.query(
    `SELECT * FROM students WHERE id = $1::uuid AND teacher_id = $2 LIMIT 1`,
    [studentId, teacherId]
  );
  if (existing.length === 0) {
    throw new Error('Không tìm thấy học sinh hoặc bạn không có quyền chỉnh sửa.');
  }
  const cur = existing[0] as Record<string, unknown>;
  const nextName =
    patch.full_name !== undefined && patch.full_name.trim()
      ? patch.full_name.trim()
      : String(cur.full_name);
  const nextCode =
    patch.student_code !== undefined && patch.student_code.trim()
      ? patch.student_code.trim().toUpperCase()
      : String(cur.student_code);
  const nextAccess =
    patch.access_code !== undefined
      ? patch.access_code?.trim() || null
      : (cur.access_code as string | null) ?? null;
  const nextOrder =
    patch.order_index !== undefined
      ? Math.max(0, Number(patch.order_index) || 0)
      : Number(cur.order_index ?? 0);
  const nextSampleUrl =
    patch.handwriting_sample_url !== undefined
      ? patch.handwriting_sample_url?.trim() || null
      : (cur.handwriting_sample_url as string | null) ?? null;
  const nextSampleNote =
    patch.handwriting_sample_note !== undefined
      ? patch.handwriting_sample_note?.trim() || null
      : (cur.handwriting_sample_note as string | null) ?? null;
  const nextSampleUpdatedAt =
    patch.handwriting_sample_updated_at !== undefined
      ? patch.handwriting_sample_updated_at
      : patch.handwriting_sample_url !== undefined
      ? nextSampleUrl
        ? new Date().toISOString()
        : null
      : cur.handwriting_sample_updated_at
      ? toIso(cur.handwriting_sample_updated_at)
      : null;

  try {
    const rows = await sql.query(
      `
      UPDATE students
      SET
        full_name = $3,
        student_code = $4,
        access_code = $5,
        order_index = $6,
        handwriting_sample_url = $7,
        handwriting_sample_note = $8,
        handwriting_sample_updated_at = $9::timestamp with time zone
      WHERE id = $1::uuid AND teacher_id = $2
      RETURNING *
      `,
      [
        studentId,
        teacherId,
        nextName,
        nextCode,
        nextAccess,
        nextOrder,
        nextSampleUrl,
        nextSampleNote,
        nextSampleUpdatedAt,
      ]
    );
    return mapStudentRow(rows[0] as Record<string, unknown>);
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error(`Số báo danh / Mã học sinh "${nextCode}" đã tồn tại trong lớp.`);
    }
    throw err;
  }
}

export async function deleteStudentNeon(
  studentId: string,
  teacherId = ROOT_TEACHER_ID
): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(`DELETE FROM students WHERE id = $1::uuid AND teacher_id = $2`, [
    studentId,
    teacherId,
  ]);
}

export async function listExamsNeon(teacherId = ROOT_TEACHER_ID): Promise<ExamRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT
      e.*,
      COALESCE(qc.question_count, 0)::int AS question_count
    FROM exams e
    LEFT JOIN (
      SELECT exam_id, COUNT(*)::int AS question_count
      FROM exam_questions
      GROUP BY exam_id
    ) qc ON qc.exam_id = e.id
    WHERE e.teacher_id = $1
    ORDER BY e.created_at DESC
    `,
    [teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapExamRow);
}

export async function getExamByIdNeon(
  examId: string,
  teacherId?: string,
  isAdmin = false
): Promise<ExamRecord | null> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows =
    teacherId && !isAdmin
      ? await sql.query(
          `
          SELECT e.*, COALESCE(qc.question_count, 0)::int AS question_count
          FROM exams e
          LEFT JOIN (SELECT exam_id, COUNT(*)::int AS question_count FROM exam_questions GROUP BY exam_id) qc
            ON qc.exam_id = e.id
          WHERE e.id = $1::uuid AND e.teacher_id = $2
          LIMIT 1
          `,
          [examId, teacherId]
        )
      : await sql.query(
          `
          SELECT e.*, COALESCE(qc.question_count, 0)::int AS question_count
          FROM exams e
          LEFT JOIN (SELECT exam_id, COUNT(*)::int AS question_count FROM exam_questions GROUP BY exam_id) qc
            ON qc.exam_id = e.id
          WHERE e.id = $1::uuid
          LIMIT 1
          `,
          [examId]
        );
  if (rows.length === 0) return null;
  return mapExamRow(rows[0] as Record<string, unknown>);
}

export async function listExamQuestionsNeon(
  examId: string,
  teacherId?: string,
  isAdmin = false
): Promise<ExamQuestionRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows =
    teacherId && !isAdmin
      ? await sql.query(
          `
          SELECT eq.*
          FROM exam_questions eq
          INNER JOIN exams e ON e.id = eq.exam_id
          WHERE eq.exam_id = $1::uuid AND e.teacher_id = $2
          ORDER BY eq.question_number ASC
          `,
          [examId, teacherId]
        )
      : await sql.query(
          `SELECT * FROM exam_questions WHERE exam_id = $1::uuid ORDER BY question_number ASC`,
          [examId]
        );
  return (rows as Record<string, unknown>[]).map(mapQuestionRow);
}

export async function saveExamWithQuestionsNeon(
  params: {
    editingExamId: string | null;
    examData: ParsedExamData;
    sourceFilename: string | null;
  },
  teacherId = ROOT_TEACHER_ID,
  isAdmin = false
): Promise<{ examId: string; questionCount: number }> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const { editingExamId, examData, sourceFilename } = params;
  const totalPoints =
    Math.round(
      (examData.multiple_choice.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.true_false.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.short_answer.reduce((s, q) => s + (Number(q.points) || 0), 0) +
        examData.essay.reduce((s, q) => s + (Number(q.points) || 0), 0)) *
        100
    ) / 100;

  let targetExamId = editingExamId;
  const subject = normalizeExamSubject(
    examData.subject,
    `${examData.title || ''} ${examData.description || ''}`
  );
  const title = examData.title.trim() || `Đề kiểm tra môn ${subject}`;
  const description = examData.description.trim() || null;

  if (targetExamId) {
    const updatedExamRows = isAdmin
      ? await sql.query(
          `UPDATE exams SET title = $1, description = $2, subject = $3, total_points = $4 WHERE id = $5::uuid RETURNING id`,
          [title, description, subject, totalPoints, targetExamId]
        )
      : await sql.query(
          `UPDATE exams SET title = $1, description = $2, subject = $3, total_points = $4 WHERE id = $5::uuid AND teacher_id = $6 RETURNING id`,
          [title, description, subject, totalPoints, targetExamId, teacherId]
        );
    if (updatedExamRows.length === 0) {
      throw new Error('Không tìm thấy đề thi hoặc bạn không có quyền chỉnh sửa đề này.');
    }
    await sql.query(`DELETE FROM exam_questions WHERE exam_id = $1::uuid`, [targetExamId]);
  } else {
    const rows = await sql.query(
      `INSERT INTO exams (title, description, subject, total_points, source_filename, teacher_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [title, description, subject, totalPoints, sourceFilename, teacherId]
    );
    if (!rows[0]) {
      throw new Error('Không thể lưu thông tin đề thi vào Neon Postgres.');
    }
    targetExamId = String((rows[0] as Record<string, unknown>).id);
  }

  type QuestionInsert = {
    exam_id: string;
    part: ExamQuestionRecord['part'];
    question_number: number;
    points: number;
    content: ExamQuestionRecord['content'];
    answer: ExamQuestionRecord['answer'];
  };

  const questionRows: QuestionInsert[] = [];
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
    questionRows.push({
      exam_id: targetExamId!,
      part: 'multiple_choice',
      question_number: idx + 1,
      points: Number(q.points) || 0.25,
      content: { prompt: q.prompt, ...figureFields(q), options: q.options },
      answer: {
        correct: q.correct_answer,
        explanation: q.explanation,
        ...(q.answer_source ? { answer_source: q.answer_source } : {}),
      },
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
    questionRows.push({
      exam_id: targetExamId!,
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
    });
  });

  examData.short_answer.forEach((q, idx) => {
    questionRows.push({
      exam_id: targetExamId!,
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
    });
  });

  examData.essay.forEach((q, idx) => {
    questionRows.push({
      exam_id: targetExamId!,
      part: 'essay',
      question_number: idx + 1,
      points: Number(q.points) || 1.0,
      content: { prompt: q.prompt, ...figureFields(q) },
      answer: {
        solution: q.solution,
        rubric: q.rubric,
        ...(q.answer_source ? { answer_source: q.answer_source } : {}),
      },
    });
  });

  if (questionRows.length > 0) {
    const values: unknown[] = [];
    const tuples: string[] = [];
    questionRows.forEach((q, idx) => {
      const base = idx * 6;
      tuples.push(
        `($${base + 1}::uuid, $${base + 2}, $${base + 3}::int, $${base + 4}::numeric, $${base + 5}::jsonb, $${base + 6}::jsonb)`
      );
      values.push(
        q.exam_id,
        q.part,
        q.question_number,
        q.points,
        JSON.stringify(q.content),
        JSON.stringify(q.answer)
      );
    });

    await sql.query(
      `
      INSERT INTO exam_questions (exam_id, part, question_number, points, content, answer)
      VALUES ${tuples.join(', ')}
      `,
      values
    );
  }

  return { examId: targetExamId, questionCount: questionRows.length };
}

export async function deleteExamNeon(
  examId: string,
  teacherId = ROOT_TEACHER_ID,
  isAdmin = false
): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  if (isAdmin) {
    await sql.query(`DELETE FROM exams WHERE id = $1::uuid`, [examId]);
    return;
  }
  await sql.query(`DELETE FROM exams WHERE id = $1::uuid AND teacher_id = $2`, [
    examId,
    teacherId,
  ]);
}

export async function listAssignmentsWithDetailsNeon(
  teacherId = ROOT_TEACHER_ID
): Promise<ExamAssignmentRecord[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const rows = await sql.query(
    `
    SELECT
      a.*,
      row_to_json(e.*) AS exams,
      row_to_json(c.*) AS classes
    FROM exam_assignments a
    LEFT JOIN exams e ON e.id = a.exam_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.teacher_id = $1
    ORDER BY a.created_at DESC
    `,
    [teacherId]
  );
  const mapped = (rows as Record<string, unknown>[]).map(mapAssignmentRow);
  return hydrateAssignmentPoolsNeon(sql, mapped);
}

export async function upsertAssignmentsNeon(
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
  }>,
  teacherId = ROOT_TEACHER_ID,
  isAdmin = false
): Promise<ExamAssignmentRecord[]> {
  if (rows.length === 0) return [];

  const dedupedMap = new Map<
    string,
    (typeof rows)[number] & {
      exam_pool_ids: string[];
      solution_visibility: AssignmentSolutionVisibility;
    }
  >();
  for (const r of rows) {
    const isOpen = Boolean(r.is_open_class);
    const poolIds = normalizeExamPoolIds(r.exam_pool_ids, r.exam_id);
    const primaryExamId = poolIds[0] || r.exam_id;
    if (!primaryExamId || (!isOpen && !r.class_id)) continue;
    const key = isOpen ? `${primaryExamId}::__OPEN__` : `${primaryExamId}::${r.class_id}`;
    dedupedMap.set(key, {
      ...r,
      exam_id: primaryExamId,
      exam_pool_ids: poolIds,
      class_id: isOpen ? null : r.class_id,
      is_open_class: isOpen,
      max_attempts: isOpen ? Math.max(1, Number(r.max_attempts ?? 2)) : 1,
      require_access_code: isOpen ? false : Boolean(r.require_access_code),
      anti_cheat_enabled: r.anti_cheat_enabled !== false,
      solution_visibility: normalizeSolutionVisibilityNeon(r.solution_visibility),
    });
  }
  const uniqueRows = Array.from(dedupedMap.values());
  if (uniqueRows.length === 0) return [];

  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const regularRows = uniqueRows.filter((r) => !r.is_open_class && r.class_id);
  const openRows = uniqueRows.filter((r) => r.is_open_class);

  const examIds = Array.from(
    new Set(uniqueRows.flatMap((r) => [r.exam_id, ...(r.exam_pool_ids || [])]).filter(Boolean))
  );
  const classIds = Array.from(
    new Set(regularRows.map((r) => r.class_id).filter((id): id is string => Boolean(id)))
  );
  const [ownedExams, ownedClasses] = await Promise.all([
    isAdmin
      ? sql.query(`SELECT id FROM exams WHERE id = ANY($1::uuid[])`, [examIds])
      : sql.query(`SELECT id FROM exams WHERE id = ANY($1::uuid[]) AND teacher_id = $2`, [
          examIds,
          teacherId,
        ]),
    classIds.length > 0
      ? isAdmin
        ? sql.query(`SELECT id FROM classes WHERE id = ANY($1::uuid[])`, [classIds])
        : sql.query(`SELECT id FROM classes WHERE id = ANY($1::uuid[]) AND teacher_id = $2`, [
            classIds,
            teacherId,
          ])
      : Promise.resolve([]),
  ]);
  if (ownedExams.length !== examIds.length || ownedClasses.length !== classIds.length) {
    throw new Error('Bạn không có quyền giao đề hoặc lớp học không thuộc tài khoản của mình.');
  }

  const savedIds: string[] = [];

  if (regularRows.length > 0) {
    const values: unknown[] = [];
    const tuples: string[] = [];
    regularRows.forEach((r, idx) => {
      const base = idx * 12;
      tuples.push(
        `($${base + 1}::uuid, $${base + 2}::uuid, $${base + 3}, false, 1, $${base + 4}::timestamptz, $${base + 5}::timestamptz, $${base + 6}::int, $${base + 7}::boolean, $${base + 8}::boolean, $${base + 9}::boolean, $${base + 10}::boolean, $${base + 11}::jsonb, $${base + 12}::text)`
      );
      values.push(
        r.exam_id,
        r.class_id,
        teacherId,
        r.start_time,
        r.end_time,
        Number(r.duration_minutes) || 45,
        Boolean(r.shuffle_questions),
        Boolean(r.shuffle_options),
        Boolean(r.require_access_code),
        r.anti_cheat_enabled !== false,
        JSON.stringify(r.exam_pool_ids),
        r.solution_visibility
      );
    });

    const regularSaved = await sql.query(
      `
      INSERT INTO exam_assignments (
        exam_id, class_id, teacher_id, is_open_class, max_attempts,
        start_time, end_time, duration_minutes,
        shuffle_questions, shuffle_options, require_access_code, anti_cheat_enabled, exam_pool_ids, solution_visibility
      )
      VALUES ${tuples.join(', ')}
      ON CONFLICT (exam_id, class_id)
      DO UPDATE SET
        teacher_id = EXCLUDED.teacher_id,
        is_open_class = false,
        max_attempts = 1,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        duration_minutes = EXCLUDED.duration_minutes,
        shuffle_questions = EXCLUDED.shuffle_questions,
        shuffle_options = EXCLUDED.shuffle_options,
        require_access_code = EXCLUDED.require_access_code,
        anti_cheat_enabled = EXCLUDED.anti_cheat_enabled,
        exam_pool_ids = EXCLUDED.exam_pool_ids,
        solution_visibility = EXCLUDED.solution_visibility,
        created_at = NOW()
      RETURNING id
      `,
      values
    );
    (regularSaved as Record<string, unknown>[]).forEach((row) => {
      if (row.id) savedIds.push(String(row.id));
    });
  }

  for (const r of openRows) {
    const existingOpen = await sql.query(
      `
      SELECT id FROM exam_assignments
      WHERE exam_id = $1::uuid AND teacher_id = $2 AND is_open_class = true
      LIMIT 1
      `,
      [r.exam_id, teacherId]
    );
    const maxAttempts = Math.max(1, Number(r.max_attempts ?? 2));
    const antiCheatEnabled = r.anti_cheat_enabled !== false;
    const poolJson = JSON.stringify(r.exam_pool_ids);
    if (existingOpen[0]?.id) {
      const updated = await sql.query(
        `
        UPDATE exam_assignments
        SET
          start_time = $2::timestamptz,
          end_time = $3::timestamptz,
          duration_minutes = $4::int,
          shuffle_questions = $5::boolean,
          shuffle_options = $6::boolean,
          require_access_code = false,
          max_attempts = $7::int,
          anti_cheat_enabled = $8::boolean,
          exam_pool_ids = $9::jsonb,
          solution_visibility = $10::text
        WHERE id = $1::uuid
        RETURNING id
        `,
        [
          String(existingOpen[0].id),
          r.start_time,
          r.end_time,
          Number(r.duration_minutes) || 45,
          Boolean(r.shuffle_questions),
          Boolean(r.shuffle_options),
          maxAttempts,
          antiCheatEnabled,
          poolJson,
          r.solution_visibility,
        ]
      );
      if (updated[0]?.id) savedIds.push(String(updated[0].id));
    } else {
      const inserted = await sql.query(
        `
        INSERT INTO exam_assignments (
          exam_id, class_id, teacher_id, is_open_class, max_attempts,
          start_time, end_time, duration_minutes,
          shuffle_questions, shuffle_options, require_access_code, anti_cheat_enabled, exam_pool_ids, solution_visibility
        )
        VALUES ($1::uuid, NULL, $2, true, $3::int, $4::timestamptz, $5::timestamptz, $6::int, $7::boolean, $8::boolean, false, $9::boolean, $10::jsonb, $11::text)
        RETURNING id
        `,
        [
          r.exam_id,
          teacherId,
          maxAttempts,
          r.start_time,
          r.end_time,
          Number(r.duration_minutes) || 45,
          Boolean(r.shuffle_questions),
          Boolean(r.shuffle_options),
          antiCheatEnabled,
          poolJson,
          r.solution_visibility,
        ]
      );
      if (inserted[0]?.id) savedIds.push(String(inserted[0].id));
    }
  }

  if (savedIds.length === 0) return [];

  const savedRows = await sql.query(
    `
    SELECT
      a.*,
      row_to_json(e.*) AS exams,
      row_to_json(c.*) AS classes
    FROM exam_assignments a
    LEFT JOIN exams e ON e.id = a.exam_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.id = ANY($1::uuid[])
    ORDER BY a.created_at DESC
    `,
    [savedIds]
  );

  return hydrateAssignmentPoolsNeon(
    sql,
    (savedRows as Record<string, unknown>[]).map(mapAssignmentRow)
  );
}

export async function updateAssignmentAntiCheatNeon(
  id: string,
  antiCheatEnabled: boolean,
  teacherId = ROOT_TEACHER_ID
): Promise<ExamAssignmentRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const updated = await sql.query(
    `
    UPDATE exam_assignments
    SET anti_cheat_enabled = $2::boolean
    WHERE id = $1::uuid AND teacher_id = $3
    RETURNING id
    `,
    [id, antiCheatEnabled, teacherId]
  );
  if (updated.length === 0) {
    throw new Error('Không tìm thấy phòng thi thuộc quyền quản lý của bạn.');
  }

  const savedRows = await sql.query(
    `
    SELECT
      a.*,
      row_to_json(e.*) AS exams,
      row_to_json(c.*) AS classes
    FROM exam_assignments a
    LEFT JOIN exams e ON e.id = a.exam_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.id = $1::uuid
    LIMIT 1
    `,
    [id]
  );
  return mapAssignmentRow(savedRows[0] as Record<string, unknown>);
}

export async function updateAssignmentSolutionVisibilityNeon(
  id: string,
  solutionVisibility: AssignmentSolutionVisibility,
  teacherId = ROOT_TEACHER_ID
): Promise<ExamAssignmentRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const cleanVis = normalizeSolutionVisibilityNeon(solutionVisibility);
  const updated = await sql.query(
    `
    UPDATE exam_assignments
    SET solution_visibility = $2::text
    WHERE id = $1::uuid AND teacher_id = $3
    RETURNING id
    `,
    [id, cleanVis, teacherId]
  );
  if (updated.length === 0) {
    throw new Error('Không tìm thấy phòng thi thuộc quyền quản lý của bạn.');
  }

  const savedRows = await sql.query(
    `
    SELECT
      a.*,
      row_to_json(e.*) AS exams,
      row_to_json(c.*) AS classes
    FROM exam_assignments a
    LEFT JOIN exams e ON e.id = a.exam_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.id = $1::uuid
    LIMIT 1
    `,
    [id]
  );
  return hydrateAssignmentPoolsNeon(sql, [mapAssignmentRow(savedRows[0] as Record<string, unknown>)]).then(
    (list) => list[0]
  );
}

export async function deleteAssignmentNeon(
  id: string,
  teacherId = ROOT_TEACHER_ID
): Promise<void> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(`DELETE FROM exam_assignments WHERE id = $1::uuid AND teacher_id = $2`, [
    id,
    teacherId,
  ]);
}

export async function loadExamRoomBundleNeon(examIdOrAssignId: string): Promise<{
  exam: ExamRecord;
  questions: ExamQuestionRecord[];
  assignments: ExamAssignmentRecord[];
  lockedAssignmentId?: string;
  poolExams?: Array<{ exam: ExamRecord; questions: ExamQuestionRecord[] }>;
  serverNow: string;
}> {
  const sql = getNeonSql();
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  let resolvedExamId = examIdOrAssignId;
  let lockedAssignmentId: string | undefined;

  let examRows = await sql.query(`SELECT * FROM exams WHERE id = $1::uuid LIMIT 1`, [
    examIdOrAssignId,
  ]);

  if (examRows.length === 0) {
    const assignFallback = await sql.query(
      `SELECT id, exam_id FROM exam_assignments WHERE id = $1::uuid LIMIT 1`,
      [examIdOrAssignId]
    );
    if (assignFallback[0]?.exam_id) {
      lockedAssignmentId = String((assignFallback[0] as Record<string, unknown>).id);
      resolvedExamId = String((assignFallback[0] as Record<string, unknown>).exam_id);
      examRows = await sql.query(`SELECT * FROM exams WHERE id = $1::uuid LIMIT 1`, [
        resolvedExamId,
      ]);
    }
  }

  if (examRows.length === 0) {
    throw new Error('Không tìm thấy phòng thi hoặc đề thi theo đường dẫn này.');
  }

  const [questionRows, assignRows] = await Promise.all([
    sql.query(
      `SELECT * FROM exam_questions WHERE exam_id = $1::uuid ORDER BY question_number ASC`,
      [resolvedExamId]
    ),
    lockedAssignmentId
      ? sql.query(
          `
          SELECT a.*, row_to_json(c.*) AS classes
          FROM exam_assignments a
          LEFT JOIN classes c ON c.id = a.class_id
          WHERE a.id = $1::uuid
          LIMIT 1
          `,
          [lockedAssignmentId]
        )
      : sql.query(
          `
          SELECT a.*, row_to_json(c.*) AS classes
          FROM exam_assignments a
          LEFT JOIN classes c ON c.id = a.class_id
          WHERE a.exam_id = $1::uuid
          ORDER BY a.created_at ASC
          `,
          [resolvedExamId]
        ),
  ]);

  const mappedAssignments = await hydrateAssignmentPoolsNeon(
    sql,
    (assignRows as Record<string, unknown>[]).map(mapAssignmentRow)
  );
  const primaryExam = mapExamRow(examRows[0] as Record<string, unknown>);
  const primaryQuestions = (questionRows as Record<string, unknown>[]).map(mapQuestionRow);

  const lockedAssign = lockedAssignmentId ? mappedAssignments[0] : undefined;
  const poolIds =
    lockedAssign && Array.isArray(lockedAssign.exam_pool_ids)
      ? lockedAssign.exam_pool_ids
      : [resolvedExamId];

  let poolExams: Array<{ exam: ExamRecord; questions: ExamQuestionRecord[] }> | undefined;
  if (poolIds.length > 1) {
    const [poolExamRows, poolQuestionRows] = await Promise.all([
      sql.query(`SELECT * FROM exams WHERE id = ANY($1::uuid[])`, [poolIds]),
      sql.query(
        `SELECT * FROM exam_questions WHERE exam_id = ANY($1::uuid[]) ORDER BY question_number ASC`,
        [poolIds]
      ),
    ]);
    const poolExamMap = new Map<string, ExamRecord>();
    for (const row of poolExamRows as Record<string, unknown>[]) {
      const ex = mapExamRow(row);
      poolExamMap.set(ex.id, ex);
    }
    const poolQuestionMap = new Map<string, ExamQuestionRecord[]>();
    for (const row of poolQuestionRows as Record<string, unknown>[]) {
      const q = mapQuestionRow(row);
      const list = poolQuestionMap.get(q.exam_id) || [];
      list.push(q);
      poolQuestionMap.set(q.exam_id, list);
    }
    poolExams = poolIds
      .map((id) => {
        const ex = poolExamMap.get(id);
        if (!ex) return null;
        return {
          exam: ex,
          questions: poolQuestionMap.get(id) || [],
        };
      })
      .filter((item): item is { exam: ExamRecord; questions: ExamQuestionRecord[] } => Boolean(item));
  }

  return {
    exam: primaryExam,
    questions: primaryQuestions,
    assignments: mappedAssignments,
    ...(lockedAssignmentId ? { lockedAssignmentId } : {}),
    ...(poolExams && poolExams.length > 1 ? { poolExams } : {}),
    serverNow: new Date().toISOString(),
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getExamRoomMetadataNeon(
  examIdOrAssignId: string
): Promise<{ title: string } | null> {
  const cleaned = (examIdOrAssignId || '').trim();
  if (!UUID_PATTERN.test(cleaned)) return null;

  const sql = getNeonSql();
  const assignRows = await sql.query(
    `
    SELECT e.title
    FROM exam_assignments a
    INNER JOIN exams e ON e.id = a.exam_id
    WHERE a.id = $1::uuid
    LIMIT 1
    `,
    [cleaned]
  );
  if (assignRows[0]?.title) {
    return { title: String(assignRows[0].title) };
  }

  const examRows = await sql.query(
    `SELECT title FROM exams WHERE id = $1::uuid LIMIT 1`,
    [cleaned]
  );
  if (examRows[0]?.title) {
    return { title: String(examRows[0].title) };
  }

  return null;
}

export async function getStudentSubmissionNeon(
  assignmentId: string,
  studentId: string
): Promise<SubmissionRecord | null> {
  const sql = getNeonSql();
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const rows = await sql.query(
    `SELECT *, NOW() AS server_now FROM submissions WHERE assignment_id = $1::uuid AND student_id = $2::uuid LIMIT 1`,
    [assignmentId, studentId]
  );
  if (rows.length === 0) return null;
  return mapSubmissionRow(rows[0] as Record<string, unknown>);
}

export async function getOpenClassSubmissionsNeon(
  assignmentId: string,
  customStudentName: string
): Promise<SubmissionRecord[]> {
  const sql = getNeonSql();
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const nameKey = normalizeOpenStudentNameKey(customStudentName);
  if (!nameKey) return [];
  const rows = await sql.query(
    `
    SELECT *, NOW() AS server_now
    FROM submissions
    WHERE assignment_id = $1::uuid
      AND student_id IS NULL
      AND LOWER(REGEXP_REPLACE(BTRIM(COALESCE(custom_student_name, '')), '\\s+', ' ', 'g')) = $2
    ORDER BY attempt_number ASC, created_at ASC
    `,
    [assignmentId, nameKey]
  );
  return (rows as Record<string, unknown>[]).map(mapSubmissionRow);
}

export async function startOpenClassAttemptNeon(params: {
  assignmentId: string;
  customStudentName: string;
  customClassName?: string | null;
  attemptNumber?: number;
}): Promise<SubmissionRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const assignRows = await sql.query(
    `
    SELECT id, exam_id, exam_pool_ids, start_time, end_time, teacher_id, is_open_class, max_attempts
    FROM exam_assignments
    WHERE id = $1::uuid
    LIMIT 1
    `,
    [params.assignmentId]
  );
  if (assignRows.length === 0) {
    throw new Error('Phòng thi không tồn tại hoặc đã bị hủy.');
  }
  const assignRow = assignRows[0] as Record<string, unknown>;
  if (!assignRow.is_open_class) {
    throw new Error('Phòng thi này không bật chế độ Lớp tự do.');
  }

  const nowMs = Date.now();
  const startMs = new Date(toIso(assignRow.start_time)).getTime();
  const endMs = new Date(toIso(assignRow.end_time)).getTime();
  if (nowMs < startMs - 30_000) {
    throw new Error('Phòng thi chưa tới giờ mở đề.');
  }
  if (nowMs > endMs) {
    throw new Error('Phòng thi đã đóng, không thể bắt đầu lượt làm bài mới.');
  }

  const formattedName = formatVietnamesePersonName(params.customStudentName);
  const nameKey = normalizeOpenStudentNameKey(formattedName);
  if (!nameKey) {
    throw new Error('Vui lòng nhập Họ và tên thí sinh.');
  }
  const formattedClass = normalizeOpenClassName(params.customClassName);
  const ownerTeacherId = String(assignRow.teacher_id || ROOT_TEACHER_ID);
  const poolIds = normalizeExamPoolIds(
    assignRow.exam_pool_ids,
    assignRow.exam_id ? String(assignRow.exam_id) : undefined
  );
  const maxAttempts = Math.max(1, Number(assignRow.max_attempts ?? 2));
  const requestedAttempt = Math.max(1, Math.min(2, Number(params.attemptNumber || 1)));

  const existing = await getOpenClassSubmissionsNeon(params.assignmentId, formattedName);

  // Chống lách khóa vi phạm bằng cách vào lại cùng tên
  const lockedRow = existing.find(
    (s) =>
      s.status === 'disqualified_cooldown' || s.status === 'permanently_disqualified'
  );
  if (lockedRow) {
    return lockedRow;
  }

  // Nếu có lượt đang làm dở (`in_progress`), khôi phục đúng lượt đó
  const inProgressRow = existing.find((s) => s.status === 'in_progress');
  if (inProgressRow) {
    return inProgressRow;
  }

  const existingForAttempt = existing.find(
    (s) => (s.attempt_number || 1) === requestedAttempt
  );
  if (existingForAttempt) {
    return existingForAttempt;
  }

  if (requestedAttempt > maxAttempts) {
    throw new Error(
      `Bạn đã hoàn thành tối đa ${maxAttempts} lượt làm bài cho đề thi này.`
    );
  }

  if (requestedAttempt === 2) {
    const attempt1Done = existing.some((s) => (s.attempt_number || 1) === 1);
    if (!attempt1Done) {
      throw new Error('Chưa ghi nhận lượt làm lần 1 để bắt đầu làm lại lần 2.');
    }
  }

  const serverNowIso = new Date(nowMs).toISOString();
  const shuffleNonce = randomUUID();
  const violationNote = requestedAttempt >= 2 ? 'Làm lần 2' : null;
  const previousExamId =
    requestedAttempt >= 2
      ? existing.find((s) => (s.attempt_number || 1) === 1)?.assigned_exam_id || null
      : null;
  const drawnExamId = pickRandomExamFromPool(poolIds, previousExamId);

  const inserted = await sql.query(
    `
    INSERT INTO submissions (
      assignment_id, assigned_exam_id, student_id, teacher_id, custom_student_name, custom_class_name,
      started_at, submitted_at, status,
      mc_answers, tf_answers, short_answers, essay_images, auto_score, final_score,
      tab_switch_count, penalty_percent, violation_note,
      disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce
    )
    VALUES (
      $1::uuid, $2::uuid, NULL, $3, $4, $5,
      $6::timestamptz, $6::timestamptz, 'in_progress',
      '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, 0,
      0, 0, $7,
      NULL, 0, false, $8::integer, $9
    )
    RETURNING *, NOW() AS server_now
    `,
    [
      params.assignmentId,
      drawnExamId,
      ownerTeacherId,
      formattedName,
      formattedClass,
      serverNowIso,
      violationNote,
      requestedAttempt,
      shuffleNonce,
    ]
  );

  if (!inserted[0]) {
    throw new Error('Không thể khởi tạo lượt làm bài cho thí sinh tự do.');
  }
  return mapSubmissionRow(inserted[0] as Record<string, unknown>);
}

export async function upsertSubmissionNeon(payload: {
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
}): Promise<SubmissionRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const assignRows = await sql.query(
    `SELECT exam_id, exam_pool_ids, start_time, end_time, teacher_id, class_id, is_open_class, max_attempts FROM exam_assignments WHERE id = $1::uuid LIMIT 1`,
    [payload.assignment_id]
  );
  if (assignRows.length === 0) {
    throw new Error('Phòng thi không tồn tại hoặc đã bị hủy.');
  }

  const nowMs = Date.now();
  const assignRow = assignRows[0] as Record<string, unknown>;
  const ownerTeacherId = String(assignRow.teacher_id || ROOT_TEACHER_ID);
  const assignClassId = assignRow.class_id ? String(assignRow.class_id) : null;
  const isOpenClass = Boolean(assignRow.is_open_class);
  const primaryExamId = assignRow.exam_id ? String(assignRow.exam_id) : null;
  const assignPoolIds = normalizeExamPoolIds(
    assignRow.exam_pool_ids,
    primaryExamId || undefined
  );
  const validPayloadAssignedExamId =
    payload.assigned_exam_id && assignPoolIds.includes(payload.assigned_exam_id)
      ? payload.assigned_exam_id
      : null;

  let formattedOpenName = '';
  let formattedOpenClass = 'Thí sinh tự do';

  if (isOpenClass) {
    formattedOpenName = formatVietnamesePersonName(payload.custom_student_name || '');
    formattedOpenClass = normalizeOpenClassName(payload.custom_class_name);
    if (!formattedOpenName && !payload.submission_id) {
      throw new Error('Thiếu họ và tên thí sinh cho phòng thi lớp tự do.');
    }
  } else {
    if (!payload.student_id || !assignClassId) {
      throw new Error('Thiếu thông tin học sinh hoặc lớp học.');
    }
    const studentCheck = await sql.query(
      `SELECT id FROM students WHERE id = $1::uuid AND class_id = $2::uuid LIMIT 1`,
      [payload.student_id, assignClassId]
    );
    if (studentCheck.length === 0) {
      throw new Error('Học sinh không thuộc danh sách lớp được giao bài thi này.');
    }
  }

  const startMs = new Date(toIso(assignRow.start_time)).getTime();
  const endMs = new Date(toIso(assignRow.end_time)).getTime();
  if (nowMs < startMs - 30_000) {
    throw new Error('Phòng thi chưa tới giờ mở đề.');
  }
  if (nowMs > endMs + 180_000) {
    throw new Error('Phòng thi đã đóng, không thể nộp bài sau giờ kết thúc.');
  }

  const requestedAttemptNum = Math.max(1, Number(payload.attempt_number ?? 1));

  // Kiểm tra trạng thái hiện tại trên DB để chống lách khóa từ phía client
  const existingRows = isOpenClass
    ? payload.submission_id
      ? await sql.query(
          `SELECT id, assigned_exam_id, status, disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce, custom_student_name, custom_class_name
           FROM submissions
           WHERE id = $1::uuid AND assignment_id = $2::uuid
           LIMIT 1`,
          [payload.submission_id, payload.assignment_id]
        )
      : await sql.query(
          `SELECT id, assigned_exam_id, status, disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce, custom_student_name, custom_class_name
           FROM submissions
           WHERE assignment_id = $1::uuid
             AND student_id IS NULL
             AND LOWER(REGEXP_REPLACE(BTRIM(COALESCE(custom_student_name, '')), '\\s+', ' ', 'g')) = $2
             AND attempt_number = $3::integer
           LIMIT 1`,
          [payload.assignment_id, normalizeOpenStudentNameKey(formattedOpenName), requestedAttemptNum]
        )
    : await sql.query(
        `SELECT id, assigned_exam_id, status, disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce
         FROM submissions
         WHERE assignment_id = $1::uuid AND student_id = $2::uuid
         LIMIT 1`,
        [payload.assignment_id, payload.student_id]
      );
  const existing = existingRows[0] as Record<string, unknown> | undefined;

  if (existing?.status === 'permanently_disqualified') {
    throw new Error(
      'Bài thi đã bị khóa vĩnh viễn do tái phạm quy chế. Liên hệ giáo viên để được xem xét mở khóa thủ công.'
    );
  }
  if (existing?.status === 'disqualified_cooldown') {
    throw new Error(
      'Bài thi đang bị tạm khóa 10 phút do vi phạm quy chế. Vui lòng đợi hết thời gian đếm ngược để bấm làm lại.'
    );
  }

  const effectiveAttemptNum = existing
    ? Math.max(1, Number(existing.attempt_number ?? requestedAttemptNum))
    : requestedAttemptNum;
  const effectiveShuffleNonce =
    (typeof existing?.shuffle_nonce === 'string' && existing.shuffle_nonce) ||
    payload.shuffle_nonce ||
    null;
  const effectiveAssignedExamId =
    (typeof existing?.assigned_exam_id === 'string' && existing.assigned_exam_id) ||
    validPayloadAssignedExamId ||
    pickRandomExamFromPool(assignPoolIds) ||
    primaryExamId ||
    null;

  const serverNowIso = new Date(nowMs).toISOString();
  const effectiveStartedAt = payload.started_at || serverNowIso;
  let tabSwitchCount = Math.max(
    0,
    Number(payload.tab_switch_count ?? payload.auto_score?.tab_switch_count ?? 0)
  );
  let penaltyPercent = Math.max(
    0,
    Number(payload.penalty_percent ?? payload.auto_score?.penalty_percent ?? 0)
  );
  let finalScore = Number(payload.final_score) || 0;
  let effectiveStatus = payload.status;
  let violationNote =
    payload.violation_note ?? payload.auto_score?.violation_note ?? null;
  const existingHasPrevViolation = Boolean(existing?.has_previous_violation);
  const existingViolationHistoryCount = Number(existing?.violation_history_count ?? 0);

  let nextDisqualifiedAt: string | null = null;
  let nextViolationHistoryCount = Math.max(
    existingViolationHistoryCount,
    Number(payload.violation_history_count ?? 0)
  );
  let nextHasPreviousViolation = existingHasPrevViolation;

  const isDisqualificationSubmit =
    payload.status === 'disqualified_cooldown' ||
    payload.status === 'permanently_disqualified';

  if (isDisqualificationSubmit) {
    nextDisqualifiedAt = serverNowIso;
    tabSwitchCount = Math.max(2, tabSwitchCount);
    penaltyPercent = 100;
    finalScore = 0;

    if (existingHasPrevViolation || existingViolationHistoryCount >= 1) {
      effectiveStatus = 'permanently_disqualified';
      nextHasPreviousViolation = true;
      nextViolationHistoryCount = Math.max(2, existingViolationHistoryCount + 1);
      violationNote =
        isOpenClass && effectiveAttemptNum >= 2
          ? 'Làm lần 2 | Khóa vĩnh viễn (Vi phạm lần 2)'
          : 'Khóa vĩnh viễn (Vi phạm lần 2)';
    } else {
      effectiveStatus = 'disqualified_cooldown';
      nextHasPreviousViolation = false;
      nextViolationHistoryCount = Math.max(1, existingViolationHistoryCount + 1);
      violationNote =
        isOpenClass && effectiveAttemptNum >= 2
          ? 'Làm lần 2 | Đang bị khóa 10p (Vi phạm quy chế)'
          : 'Đang bị khóa 10p (Vi phạm quy chế)';
    }
  } else if (isOpenClass && effectiveAttemptNum >= 2) {
    if (penaltyPercent > 0 || tabSwitchCount === 1) {
      violationNote = 'Làm lần 2 | Trừ 20% điểm - Chuyển tab 1 lần';
    } else if (!violationNote) {
      violationNote = 'Làm lần 2';
    }
  }

  const enrichedAutoScore: AutoScoreBreakdown = {
    ...(payload.auto_score || ({} as AutoScoreBreakdown)),
    tab_switch_count: tabSwitchCount,
    penalty_percent: penaltyPercent,
    ...(effectiveStatus === 'disqualified_cooldown' ||
    effectiveStatus === 'permanently_disqualified'
      ? { violation_status: 'violated' as const }
      : {}),
    ...(nextHasPreviousViolation ? { has_previous_violation: true } : {}),
    ...(nextViolationHistoryCount > 0
      ? { violation_history_count: nextViolationHistoryCount }
      : {}),
    ...(violationNote ? { violation_note: violationNote } : {}),
  };

  let rows: unknown[];
  if (isOpenClass) {
    const finalName =
      formattedOpenName ||
      (typeof existing?.custom_student_name === 'string' ? existing.custom_student_name : 'Thí sinh tự do');
    const finalClass =
      formattedOpenClass ||
      (typeof existing?.custom_class_name === 'string' ? existing.custom_class_name : 'Thí sinh tự do');

    if (existing?.id) {
      rows = await sql.query(
        `
        UPDATE submissions
        SET
          teacher_id = $2,
          custom_student_name = COALESCE(NULLIF($3, ''), custom_student_name),
          custom_class_name = COALESCE(NULLIF($4, ''), custom_class_name),
          started_at = COALESCE(submissions.started_at, $5::timestamptz),
          submitted_at = $6::timestamptz,
          status = $7,
          mc_answers = $8::jsonb,
          tf_answers = $9::jsonb,
          short_answers = $10::jsonb,
          essay_images = $11::jsonb,
          auto_score = $12::jsonb,
          final_score = $13::numeric,
          tab_switch_count = GREATEST(COALESCE(submissions.tab_switch_count, 0), $14::integer),
          penalty_percent = GREATEST(COALESCE(submissions.penalty_percent, 0), $15::numeric),
          violation_note = COALESCE($16, submissions.violation_note),
          disqualified_at = COALESCE($17::timestamptz, submissions.disqualified_at),
          violation_history_count = GREATEST(COALESCE(submissions.violation_history_count, 0), $18::integer),
          has_previous_violation = (COALESCE(submissions.has_previous_violation, false) OR $19::boolean),
          shuffle_nonce = COALESCE(submissions.shuffle_nonce, $20),
          assigned_exam_id = COALESCE(submissions.assigned_exam_id, $21::uuid)
        WHERE id = $1::uuid
        RETURNING *, NOW() AS server_now
        `,
        [
          String(existing.id),
          ownerTeacherId,
          finalName,
          finalClass,
          effectiveStartedAt,
          serverNowIso,
          effectiveStatus,
          JSON.stringify(payload.mc_answers || {}),
          JSON.stringify(payload.tf_answers || {}),
          JSON.stringify(payload.short_answers || {}),
          JSON.stringify(payload.essay_images || {}),
          JSON.stringify(enrichedAutoScore),
          finalScore,
          tabSwitchCount,
          penaltyPercent,
          violationNote,
          nextDisqualifiedAt,
          nextViolationHistoryCount,
          nextHasPreviousViolation,
          effectiveShuffleNonce,
          effectiveAssignedExamId,
        ]
      );
    } else {
      rows = await sql.query(
        `
        INSERT INTO submissions (
          assignment_id, student_id, teacher_id, custom_student_name, custom_class_name,
          started_at, submitted_at, status,
          mc_answers, tf_answers, short_answers, essay_images, auto_score, final_score,
          tab_switch_count, penalty_percent, violation_note,
          disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce, assigned_exam_id
        )
        VALUES (
          $1::uuid, NULL, $2, $3, $4,
          $5::timestamptz, $6::timestamptz, $7,
          $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13::numeric,
          $14::integer, $15::numeric, $16,
          $17::timestamptz, $18::integer, $19::boolean, $20::integer, $21, $22::uuid
        )
        RETURNING *, NOW() AS server_now
        `,
        [
          payload.assignment_id,
          ownerTeacherId,
          finalName,
          finalClass,
          effectiveStartedAt,
          serverNowIso,
          effectiveStatus,
          JSON.stringify(payload.mc_answers || {}),
          JSON.stringify(payload.tf_answers || {}),
          JSON.stringify(payload.short_answers || {}),
          JSON.stringify(payload.essay_images || {}),
          JSON.stringify(enrichedAutoScore),
          finalScore,
          tabSwitchCount,
          penaltyPercent,
          violationNote,
          nextDisqualifiedAt,
          nextViolationHistoryCount,
          nextHasPreviousViolation,
          effectiveAttemptNum,
          effectiveShuffleNonce,
          effectiveAssignedExamId,
        ]
      );
    }
  } else {
    rows = await sql.query(
      `
      INSERT INTO submissions (
        assignment_id, student_id, teacher_id, started_at, submitted_at, status,
        mc_answers, tf_answers, short_answers, essay_images, auto_score, final_score,
        tab_switch_count, penalty_percent, violation_note,
        disqualified_at, violation_history_count, has_previous_violation, attempt_number, shuffle_nonce, assigned_exam_id
      )
      VALUES (
        $1::uuid, $2::uuid, $3, $4::timestamptz, $5::timestamptz, $6,
        $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::numeric,
        $13::integer, $14::numeric, $15,
        $16::timestamptz, $17::integer, $18::boolean, 1, NULL, $19::uuid
      )
      ON CONFLICT (assignment_id, student_id)
      DO UPDATE SET
        teacher_id = EXCLUDED.teacher_id,
        started_at = COALESCE(submissions.started_at, EXCLUDED.started_at),
        submitted_at = EXCLUDED.submitted_at,
        status = EXCLUDED.status,
        mc_answers = EXCLUDED.mc_answers,
        tf_answers = EXCLUDED.tf_answers,
        short_answers = EXCLUDED.short_answers,
        essay_images = EXCLUDED.essay_images,
        auto_score = EXCLUDED.auto_score,
        final_score = EXCLUDED.final_score,
        tab_switch_count = GREATEST(COALESCE(submissions.tab_switch_count, 0), EXCLUDED.tab_switch_count),
        penalty_percent = GREATEST(COALESCE(submissions.penalty_percent, 0), EXCLUDED.penalty_percent),
        violation_note = COALESCE(EXCLUDED.violation_note, submissions.violation_note),
        disqualified_at = COALESCE(EXCLUDED.disqualified_at, submissions.disqualified_at),
        violation_history_count = GREATEST(COALESCE(submissions.violation_history_count, 0), EXCLUDED.violation_history_count),
        has_previous_violation = (COALESCE(submissions.has_previous_violation, false) OR EXCLUDED.has_previous_violation),
        assigned_exam_id = COALESCE(submissions.assigned_exam_id, EXCLUDED.assigned_exam_id)
      RETURNING *, NOW() AS server_now
      `,
      [
        payload.assignment_id,
        payload.student_id,
        ownerTeacherId,
        effectiveStartedAt,
        serverNowIso,
        effectiveStatus,
        JSON.stringify(payload.mc_answers || {}),
        JSON.stringify(payload.tf_answers || {}),
        JSON.stringify(payload.short_answers || {}),
        JSON.stringify(payload.essay_images || {}),
        JSON.stringify(enrichedAutoScore),
        finalScore,
        tabSwitchCount,
        penaltyPercent,
        violationNote,
        nextDisqualifiedAt,
        nextViolationHistoryCount,
        nextHasPreviousViolation,
        effectiveAssignedExamId,
      ]
    );
  }

  if (!rows[0]) {
    throw new Error('Không thể lưu bài làm vào Neon Postgres.');
  }
  return mapSubmissionRow(rows[0] as Record<string, unknown>);
}

export async function startRetakeSubmissionNeon(
  assignmentId: string,
  studentId: string | null,
  submissionId?: string
): Promise<SubmissionRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const assignRows = await sql.query(
    `SELECT end_time FROM exam_assignments WHERE id = $1::uuid LIMIT 1`,
    [assignmentId]
  );
  if (assignRows.length === 0) {
    throw new Error('Phòng thi không tồn tại hoặc đã bị hủy.');
  }
  const endMs = new Date(toIso((assignRows[0] as Record<string, unknown>).end_time)).getTime();
  if (Date.now() > endMs) {
    throw new Error('Phòng thi đã đóng theo lịch quy định, vui lòng liên hệ giáo viên để được gia hạn.');
  }

  const subRows = submissionId
    ? await sql.query(
        `
        SELECT *,
          NOW() AS server_now,
          EXTRACT(EPOCH FROM (NOW() - disqualified_at)) AS elapsed_seconds
        FROM submissions
        WHERE id = $1::uuid AND assignment_id = $2::uuid
        LIMIT 1
        `,
        [submissionId, assignmentId]
      )
    : await sql.query(
        `
        SELECT *,
          NOW() AS server_now,
          EXTRACT(EPOCH FROM (NOW() - disqualified_at)) AS elapsed_seconds
        FROM submissions
        WHERE assignment_id = $1::uuid AND student_id = $2::uuid
        LIMIT 1
        `,
        [assignmentId, studentId]
      );

  if (subRows.length === 0) {
    throw new Error('Không tìm thấy hồ sơ bài thi bị khóa của thí sinh.');
  }
  const sub = subRows[0] as Record<string, unknown>;

  if (sub.status === 'permanently_disqualified') {
    throw new Error(
      'Bài thi đã bị khóa vĩnh viễn do tái phạm quy chế, chỉ giáo viên mới có thể mở khóa thủ công.'
    );
  }
  if (sub.status !== 'disqualified_cooldown') {
    throw new Error('Trạng thái bài thi hiện tại không ở chế độ tạm khóa chờ làm lại.');
  }

  const elapsedSec = Math.max(0, Math.floor(Number(sub.elapsed_seconds ?? 0)));
  if (elapsedSec < VIOLATION_COOLDOWN_SECONDS) {
    const remaining = VIOLATION_COOLDOWN_SECONDS - elapsedSec;
    const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
    const ss = String(remaining % 60).padStart(2, '0');
    throw new Error(
      `Chưa đủ 10 phút khóa phòng thi theo giờ máy chủ. Vui lòng chờ thêm ${mm}:${ss}.`
    );
  }

  const nextShuffleNonce = randomUUID();
  const nextHistoryCount = Math.max(1, Number(sub.violation_history_count ?? 1));
  const resetAutoScore = {
    has_previous_violation: true,
    violation_history_count: nextHistoryCount,
  };
  const isOpenRow = !sub.student_id;
  const currentAttempt = Math.max(1, Number(sub.attempt_number ?? 1));
  const nextAttemptNumber = isOpenRow ? currentAttempt : currentAttempt + 1;
  const note =
    isOpenRow && currentAttempt >= 2
      ? 'Làm lần 2 | Đang làm lại sau khi vi phạm quy chế lần 1'
      : 'Đang làm lại sau khi vi phạm quy chế lần 1';

  const updated = await sql.query(
    `
    UPDATE submissions
    SET
      status = 'in_progress',
      started_at = NOW(),
      submitted_at = NOW(),
      disqualified_at = NULL,
      mc_answers = '{}'::jsonb,
      tf_answers = '{}'::jsonb,
      short_answers = '{}'::jsonb,
      essay_images = '{}'::jsonb,
      auto_score = $2::jsonb,
      final_score = 0,
      tab_switch_count = 0,
      penalty_percent = 0,
      has_previous_violation = true,
      violation_history_count = $3::integer,
      attempt_number = $4::integer,
      shuffle_nonce = $5,
      violation_note = $6
    WHERE id = $1::uuid
    RETURNING *, NOW() AS server_now
    `,
    [
      String(sub.id),
      JSON.stringify(resetAutoScore),
      nextHistoryCount,
      nextAttemptNumber,
      nextShuffleNonce,
      note,
    ]
  );

  if (!updated[0]) {
    throw new Error('Không thể khởi tạo lượt làm lại bài thi.');
  }
  return mapSubmissionRow(updated[0] as Record<string, unknown>);
}

export async function unlockSubmissionForRetakeNeon(
  submissionId: string,
  teacherId?: string
): Promise<SubmissionRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const nextShuffleNonce = randomUUID();
  const resetAutoScore = {
    has_previous_violation: true,
  };

  const updated = teacherId
    ? await sql.query(
        `
        UPDATE submissions
        SET
          status = 'in_progress',
          started_at = NULL,
          submitted_at = NOW(),
          disqualified_at = NULL,
          mc_answers = '{}'::jsonb,
          tf_answers = '{}'::jsonb,
          short_answers = '{}'::jsonb,
          essay_images = '{}'::jsonb,
          auto_score = $1::jsonb,
          final_score = 0,
          tab_switch_count = 0,
          penalty_percent = 0,
          has_previous_violation = true,
          violation_history_count = GREATEST(1, COALESCE(violation_history_count, 1)),
          attempt_number = COALESCE(attempt_number, 1) + 1,
          shuffle_nonce = $2,
          violation_note = 'Giáo viên đã mở khóa thủ công cho làm lại'
        WHERE id = $3::uuid
          AND EXISTS (
            SELECT 1 FROM exam_assignments ea
            WHERE ea.id = submissions.assignment_id AND ea.teacher_id = $4
          )
        RETURNING id
        `,
        [JSON.stringify(resetAutoScore), nextShuffleNonce, submissionId, teacherId]
      )
    : await sql.query(
        `
        UPDATE submissions
        SET
          status = 'in_progress',
          started_at = NULL,
          submitted_at = NOW(),
          disqualified_at = NULL,
          mc_answers = '{}'::jsonb,
          tf_answers = '{}'::jsonb,
          short_answers = '{}'::jsonb,
          essay_images = '{}'::jsonb,
          auto_score = $1::jsonb,
          final_score = 0,
          tab_switch_count = 0,
          penalty_percent = 0,
          has_previous_violation = true,
          violation_history_count = GREATEST(1, COALESCE(violation_history_count, 1)),
          attempt_number = COALESCE(attempt_number, 1) + 1,
          shuffle_nonce = $2,
          violation_note = 'Giáo viên đã mở khóa thủ công cho làm lại'
        WHERE id = $3::uuid
        RETURNING id
        `,
        [JSON.stringify(resetAutoScore), nextShuffleNonce, submissionId]
      );

  if (updated.length === 0) {
    throw new Error('Không tìm thấy bài nộp hoặc bạn không có quyền mở khóa bài thi này.');
  }

  const full = await getSubmissionWithDetailsNeon(submissionId);
  if (!full) {
    throw new Error('Không tải lại được hồ sơ bài nộp sau khi mở khóa.');
  }
  return full;
}

export async function getSubmissionWithDetailsNeon(
  submissionId: string
): Promise<SubmissionRecord | null> {
  const sql = getNeonSql();
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const rows = await sql.query(
    `
    SELECT
      s.*,
      NOW() AS server_now,
      CASE
        WHEN ea.id IS NOT NULL THEN row_to_json(ea.*)::jsonb || jsonb_build_object('exams', row_to_json(ex.*))
        ELSE NULL
      END AS exam_assignments,
      (
        SELECT json_build_object(
          'id', st.id,
          'class_id', st.class_id,
          'order_index', st.order_index,
          'full_name', st.full_name,
          'student_code', st.student_code,
          'access_code', st.access_code,
          'handwriting_sample_url', st.handwriting_sample_url,
          'handwriting_sample_note', st.handwriting_sample_note,
          'handwriting_sample_updated_at', st.handwriting_sample_updated_at,
          'created_at', st.created_at,
          'classes', row_to_json(cl.*)
        )
        FROM students st
        LEFT JOIN classes cl ON cl.id = st.class_id
        WHERE st.id = s.student_id
      ) AS students
    FROM submissions s
    LEFT JOIN exam_assignments ea ON ea.id = s.assignment_id
    LEFT JOIN exams ex ON ex.id = COALESCE(s.assigned_exam_id, ea.exam_id)
    WHERE s.id = $1::uuid
    LIMIT 1
    `,
    [submissionId]
  );

  if (rows.length === 0) return null;
  return mapSubmissionRow(rows[0] as Record<string, unknown>);
}

export async function updateSubmissionScoreNeon(
  submissionId: string,
  patch: {
    auto_score: AutoScoreBreakdown;
    final_score: number;
    status: SubmissionRecord['status'];
    tab_switch_count?: number;
    penalty_percent?: number;
    violation_note?: string | null;
  },
  teacherId?: string
): Promise<SubmissionRecord> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const tabSwitchCount = Math.max(
    0,
    Number(patch.tab_switch_count ?? patch.auto_score?.tab_switch_count ?? 0)
  );
  const penaltyPercent = Math.max(
    0,
    Number(patch.penalty_percent ?? patch.auto_score?.penalty_percent ?? 0)
  );
  const violationNote =
    patch.violation_note !== undefined
      ? patch.violation_note
      : patch.auto_score?.violation_note ?? null;

  const updated = teacherId
    ? await sql.query(
        `
        UPDATE submissions
        SET
          auto_score = $1::jsonb,
          final_score = $2::numeric,
          status = $3,
          tab_switch_count = GREATEST(COALESCE(tab_switch_count, 0), $4::integer),
          penalty_percent = GREATEST(COALESCE(penalty_percent, 0), $5::numeric),
          violation_note = COALESCE($6, violation_note)
        WHERE id = $7::uuid
          AND EXISTS (
            SELECT 1 FROM exam_assignments ea
            WHERE ea.id = submissions.assignment_id AND ea.teacher_id = $8
          )
        RETURNING id
        `,
        [
          JSON.stringify(patch.auto_score || {}),
          Number(patch.final_score) || 0,
          patch.status,
          tabSwitchCount,
          penaltyPercent,
          violationNote,
          submissionId,
          teacherId,
        ]
      )
    : await sql.query(
        `
        UPDATE submissions
        SET
          auto_score = $1::jsonb,
          final_score = $2::numeric,
          status = $3,
          tab_switch_count = GREATEST(COALESCE(tab_switch_count, 0), $4::integer),
          penalty_percent = GREATEST(COALESCE(penalty_percent, 0), $5::numeric),
          violation_note = COALESCE($6, violation_note)
        WHERE id = $7::uuid
        RETURNING id
        `,
        [
          JSON.stringify(patch.auto_score || {}),
          Number(patch.final_score) || 0,
          patch.status,
          tabSwitchCount,
          penaltyPercent,
          violationNote,
          submissionId,
        ]
      );

  if (updated.length === 0) {
    throw new Error('Không tìm thấy bài nộp hoặc bạn không có quyền chấm bài nộp này.');
  }

  const full = await getSubmissionWithDetailsNeon(submissionId);
  if (!full) {
    throw new Error('Không tải lại được bài nộp sau khi cập nhật.');
  }
  return full;
}

export async function listExamResultsDataNeon(
  examId: string,
  teacherId = ROOT_TEACHER_ID
): Promise<{
  exam: ExamRecord;
  questions: ExamQuestionRecord[];
  classes: ClassRecord[];
  submissions: SubmissionRecord[];
  examsById?: Record<string, ExamRecord>;
  questionsByExamId?: Record<string, ExamQuestionRecord[]>;
  essay_review?: EssayIntegrityReviewSummary | null;
}> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);
  const [examRows, questionRows, assignRows, reviewRows] = await Promise.all([
    sql.query(`SELECT * FROM exams WHERE id = $1::uuid AND teacher_id = $2 LIMIT 1`, [
      examId,
      teacherId,
    ]),
    sql.query(
      `
      SELECT eq.*
      FROM exam_questions eq
      INNER JOIN exams e ON e.id = eq.exam_id
      WHERE eq.exam_id = $1::uuid AND e.teacher_id = $2
      ORDER BY eq.question_number ASC
      `,
      [examId, teacherId]
    ),
    sql.query(
      `
      SELECT a.*, row_to_json(c.*) AS classes
      FROM exam_assignments a
      LEFT JOIN classes c ON c.id = a.class_id
      WHERE a.teacher_id = $2
        AND (
          a.exam_id = $1::uuid
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(COALESCE(a.exam_pool_ids, '[]'::jsonb)) elem
            WHERE elem = ($1::uuid)::text
          )
        )
      `,
      [examId, teacherId]
    ),
    sql.query(
      `
      SELECT review_data
      FROM exam_essay_reviews
      WHERE exam_id = $1::uuid AND teacher_id = $2
      LIMIT 1
      `,
      [examId, teacherId]
    ).catch(() => []),
  ]);

  if (examRows.length === 0) {
    throw new Error('Không tìm thấy dữ liệu đề thi.');
  }

  const assignments = await hydrateAssignmentPoolsNeon(
    sql,
    (assignRows as Record<string, unknown>[]).map(mapAssignmentRow)
  );
  const assignIds = assignments.map((a) => a.id);
  const classMap = new Map<string, ClassRecord>();
  for (const a of assignments) {
    if (a.classes) classMap.set(a.classes.id, a.classes);
  }
  const classes = Array.from(classMap.values());
  if (assignments.some((a) => a.is_open_class)) {
    classes.push({
      id: OPEN_CLASS_FILTER_ID,
      name: 'Lớp tự do (Không cần danh sách sẵn)',
      created_at: new Date().toISOString(),
    });
  }

  let submissions: SubmissionRecord[] = [];
  if (assignIds.length > 0) {
    const subRows = await sql.query(
      `
      SELECT
        s.*,
        NOW() AS server_now,
        row_to_json(ea.*) AS exam_assignments,
        (
          SELECT json_build_object(
            'id', st.id,
            'class_id', st.class_id,
            'order_index', st.order_index,
            'full_name', st.full_name,
            'student_code', st.student_code,
            'access_code', st.access_code,
            'handwriting_sample_url', st.handwriting_sample_url,
            'handwriting_sample_note', st.handwriting_sample_note,
            'handwriting_sample_updated_at', st.handwriting_sample_updated_at,
            'created_at', st.created_at,
            'classes', row_to_json(cl.*)
          )
          FROM students st
          LEFT JOIN classes cl ON cl.id = st.class_id
          WHERE st.id = s.student_id
        ) AS students
      FROM submissions s
      LEFT JOIN exam_assignments ea ON ea.id = s.assignment_id
      WHERE s.assignment_id = ANY($1::uuid[])
      ORDER BY s.submitted_at DESC
      `,
      [assignIds]
    );
    submissions = (subRows as Record<string, unknown>[]).map(mapSubmissionRow);
  }

  const primaryExam = mapExamRow(examRows[0] as Record<string, unknown>);
  const primaryQuestions = (questionRows as Record<string, unknown>[]).map(mapQuestionRow);
  const examsById: Record<string, ExamRecord> = { [primaryExam.id]: primaryExam };
  const questionsByExamId: Record<string, ExamQuestionRecord[]> = {
    [primaryExam.id]: primaryQuestions,
  };

  const extraExamIds = Array.from(
    new Set(
      [
        ...assignments.flatMap((a) => a.exam_pool_ids || []),
        ...submissions
          .map((s) => s.assigned_exam_id)
          .filter((id): id is string => Boolean(id)),
      ].filter((id) => id !== primaryExam.id)
    )
  );

  if (extraExamIds.length > 0) {
    const [extraExamRows, extraQuestionRows] = await Promise.all([
      sql.query(`SELECT * FROM exams WHERE id = ANY($1::uuid[]) AND teacher_id = $2`, [
        extraExamIds,
        teacherId,
      ]),
      sql.query(
        `
        SELECT eq.*
        FROM exam_questions eq
        INNER JOIN exams e ON e.id = eq.exam_id
        WHERE eq.exam_id = ANY($1::uuid[]) AND e.teacher_id = $2
        ORDER BY eq.question_number ASC
        `,
        [extraExamIds, teacherId]
      ),
    ]);

    for (const row of extraExamRows as Record<string, unknown>[]) {
      const mapped = mapExamRow(row);
      examsById[mapped.id] = mapped;
      questionsByExamId[mapped.id] = [];
    }
    for (const row of extraQuestionRows as Record<string, unknown>[]) {
      const q = mapQuestionRow(row);
      if (!questionsByExamId[q.exam_id]) {
        questionsByExamId[q.exam_id] = [];
      }
      questionsByExamId[q.exam_id].push(q);
    }
  }

  const savedReviewRaw = (reviewRows?.[0] as Record<string, unknown> | undefined)?.review_data;
  const savedReview =
    savedReviewRaw && typeof savedReviewRaw === 'object' && 'exam_id' in savedReviewRaw
      ? (savedReviewRaw as EssayIntegrityReviewSummary)
      : null;

  return {
    exam: primaryExam,
    questions: primaryQuestions,
    classes,
    submissions,
    examsById,
    questionsByExamId,
    essay_review: savedReview,
  };
}

export async function getClassCenterDataNeon(
  classId: string,
  teacherId = ROOT_TEACHER_ID
): Promise<ClassCenterData> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await ensureSubmissionsAntiCheatColumnsNeon(sql);

  const [classRows, studentRows, assignRows] = await Promise.all([
    sql.query(
      `SELECT * FROM classes WHERE id = $1::uuid AND teacher_id = $2 LIMIT 1`,
      [classId, teacherId]
    ),
    sql.query(
      `
      SELECT st.*
      FROM students st
      INNER JOIN classes c ON c.id = st.class_id
      WHERE st.class_id = $1::uuid AND c.teacher_id = $2
      ORDER BY st.order_index ASC, st.full_name ASC
      `,
      [classId, teacherId]
    ),
    sql.query(
      `
      SELECT
        a.*,
        row_to_json(e.*) AS exams,
        row_to_json(c.*) AS classes
      FROM exam_assignments a
      LEFT JOIN exams e ON e.id = a.exam_id
      LEFT JOIN classes c ON c.id = a.class_id
      WHERE a.class_id = $1::uuid AND a.teacher_id = $2
      ORDER BY a.created_at DESC
      `,
      [classId, teacherId]
    ),
  ]);

  if (classRows.length === 0) {
    throw new Error('Không tìm thấy lớp học hoặc bạn không có quyền xem.');
  }

  const classInfo = mapClassRow(classRows[0] as Record<string, unknown>);
  const students = (studentRows as Record<string, unknown>[]).map(mapStudentRow);
  const assignments = await hydrateAssignmentPoolsNeon(
    sql,
    (assignRows as Record<string, unknown>[]).map(mapAssignmentRow)
  );
  const assignIds = assignments.map((a) => a.id);

  let submissions: SubmissionRecord[] = [];
  if (assignIds.length > 0) {
    const subRows = await sql.query(
      `
      SELECT
        s.*,
        NOW() AS server_now,
        row_to_json(ea.*) AS exam_assignments,
        (
          SELECT json_build_object(
            'id', st.id,
            'class_id', st.class_id,
            'order_index', st.order_index,
            'full_name', st.full_name,
            'student_code', st.student_code,
            'access_code', st.access_code,
            'handwriting_sample_url', st.handwriting_sample_url,
            'handwriting_sample_note', st.handwriting_sample_note,
            'handwriting_sample_updated_at', st.handwriting_sample_updated_at,
            'created_at', st.created_at
          )
          FROM students st
          WHERE st.id = s.student_id
        ) AS students
      FROM submissions s
      LEFT JOIN exam_assignments ea ON ea.id = s.assignment_id
      WHERE s.assignment_id = ANY($1::uuid[])
      ORDER BY s.submitted_at DESC
      `,
      [assignIds]
    );
    submissions = (subRows as Record<string, unknown>[]).map(mapSubmissionRow);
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapMatrixRow(row: Record<string, unknown>): Matrix7991Document {
  const payload =
    row.matrix_data && typeof row.matrix_data === 'object'
      ? (row.matrix_data as Partial<Matrix7991Document>)
      : {};
  return normalizeMatrix7991Document({
    ...payload,
    id: String(row.id),
    title: typeof row.title === 'string' && row.title.trim() ? row.title : payload.title,
    subject: typeof row.subject === 'string' && row.subject.trim() ? (row.subject as Matrix7991Document['subject']) : payload.subject,
    grade: Number(row.grade) || payload.grade || 12,
    examType: (typeof row.exam_type === 'string' && row.exam_type.trim() ? row.exam_type : payload.examType) as Matrix7991Document['examType'],
    durationMinutes: Number(row.duration_minutes) || payload.durationMinutes || 90,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  });
}

export async function listExamMatricesNeon(
  teacherId: string = ROOT_TEACHER_ID
): Promise<Matrix7991Document[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT id, teacher_id, title, subject, grade, exam_type, duration_minutes, matrix_data, created_at, updated_at
    FROM exam_matrices
    WHERE teacher_id = $1
    ORDER BY updated_at DESC
    LIMIT 60
    `,
    [teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapMatrixRow);
}

export async function getExamMatrixByIdNeon(
  matrixId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<Matrix7991Document | null> {
  if (!UUID_RE.test(matrixId)) return null;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT id, teacher_id, title, subject, grade, exam_type, duration_minutes, matrix_data, created_at, updated_at
    FROM exam_matrices
    WHERE id = $1::uuid AND teacher_id = $2
    LIMIT 1
    `,
    [matrixId, teacherId]
  );
  if (rows.length === 0) return null;
  return mapMatrixRow(rows[0] as Record<string, unknown>);
}

export async function saveExamMatrixNeon(
  doc: Matrix7991Document,
  teacherId: string = ROOT_TEACHER_ID
): Promise<Matrix7991Document> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const normalized = normalizeMatrix7991Document(doc);
  const matrixJson = JSON.stringify(normalized);

  if (normalized.id && UUID_RE.test(normalized.id)) {
    const updated = await sql.query(
      `
      UPDATE exam_matrices
      SET
        title = $1,
        subject = $2,
        grade = $3,
        exam_type = $4,
        duration_minutes = $5,
        matrix_data = $6::jsonb,
        updated_at = NOW()
      WHERE id = $7::uuid AND teacher_id = $8
      RETURNING id, teacher_id, title, subject, grade, exam_type, duration_minutes, matrix_data, created_at, updated_at
      `,
      [
        normalized.title,
        normalized.subject,
        normalized.grade,
        normalized.examType,
        normalized.durationMinutes,
        matrixJson,
        normalized.id,
        teacherId,
      ]
    );
    if (updated.length > 0) {
      return mapMatrixRow(updated[0] as Record<string, unknown>);
    }
  }

  const inserted = await sql.query(
    `
    INSERT INTO exam_matrices (
      teacher_id, title, subject, grade, exam_type, duration_minutes, matrix_data, created_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW(), NOW())
    RETURNING id, teacher_id, title, subject, grade, exam_type, duration_minutes, matrix_data, created_at, updated_at
    `,
    [
      teacherId,
      normalized.title,
      normalized.subject,
      normalized.grade,
      normalized.examType,
      normalized.durationMinutes,
      matrixJson,
    ]
  );
  if (!inserted[0]) {
    throw new Error('Không thể lưu khung ma trận vào Neon Postgres.');
  }
  return mapMatrixRow(inserted[0] as Record<string, unknown>);
}

export async function deleteExamMatrixNeon(
  matrixId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<void> {
  if (!UUID_RE.test(matrixId)) return;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(
    `DELETE FROM exam_matrices WHERE id = $1::uuid AND teacher_id = $2`,
    [matrixId, teacherId]
  );
}

function mapLessonPlanRow(row: Record<string, unknown>): LessonPlan5512Document {
  let payload: Partial<LessonPlan5512Document> = {};
  if (row.plan_data && typeof row.plan_data === 'object') {
    payload = row.plan_data as Partial<LessonPlan5512Document>;
  } else if (typeof row.plan_data === 'string') {
    try {
      payload = JSON.parse(row.plan_data) as Partial<LessonPlan5512Document>;
    } catch {
      payload = {};
    }
  }
  return normalizeLessonPlan5512({
    ...payload,
    id: String(row.id),
    teacherId: String(row.teacher_id || ROOT_TEACHER_ID),
    title: (typeof row.title === 'string' && row.title.trim() ? row.title : payload.title) || 'Kế hoạch bài dạy CV 5512',
    educationLevel:
      row.education_level === 'THCS' || row.education_level === 'THPT'
        ? row.education_level
        : payload.educationLevel,
    subject: typeof row.subject === 'string' && row.subject.trim() ? row.subject : payload.subject,
    grade: Number(row.grade) || payload.grade || 12,
    periods: Number(row.periods) || payload.periods || 2,
    digitalLevel:
      row.digital_level === 'chuyen_sau' || row.digital_level === 'co_ban'
        ? row.digital_level
        : payload.digitalLevel,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  });
}

export async function listLessonPlansNeon(
  teacherId: string = ROOT_TEACHER_ID
): Promise<LessonPlan5512Document[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT id, teacher_id, title, education_level, subject, grade, periods, digital_level, plan_data, created_at, updated_at
    FROM lesson_plans
    WHERE teacher_id = $1
    ORDER BY updated_at DESC
    LIMIT 60
    `,
    [teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapLessonPlanRow);
}

export async function getLessonPlanByIdNeon(
  planId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<LessonPlan5512Document | null> {
  if (!UUID_RE.test(planId)) return null;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT id, teacher_id, title, education_level, subject, grade, periods, digital_level, plan_data, created_at, updated_at
    FROM lesson_plans
    WHERE id = $1::uuid AND teacher_id = $2
    LIMIT 1
    `,
    [planId, teacherId]
  );
  if (rows.length === 0) return null;
  return mapLessonPlanRow(rows[0] as Record<string, unknown>);
}

export async function saveLessonPlanNeon(
  doc: LessonPlan5512Document,
  teacherId: string = ROOT_TEACHER_ID
): Promise<LessonPlan5512Document> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const normalized = normalizeLessonPlan5512(doc);
  const planJson = JSON.stringify(normalized);

  if (normalized.id && UUID_RE.test(normalized.id)) {
    const updated = await sql.query(
      `
      UPDATE lesson_plans
      SET
        title = $1,
        education_level = $2,
        subject = $3,
        grade = $4,
        periods = $5,
        digital_level = $6,
        plan_data = $7::jsonb,
        updated_at = NOW()
      WHERE id = $8::uuid AND teacher_id = $9
      RETURNING id, teacher_id, title, education_level, subject, grade, periods, digital_level, plan_data, created_at, updated_at
      `,
      [
        normalized.title,
        normalized.educationLevel,
        normalized.subject,
        normalized.grade,
        normalized.periods,
        normalized.digitalLevel,
        planJson,
        normalized.id,
        teacherId,
      ]
    );
    if (updated.length > 0) {
      return mapLessonPlanRow(updated[0] as Record<string, unknown>);
    }
  }

  const inserted = await sql.query(
    `
    INSERT INTO lesson_plans (
      teacher_id, title, education_level, subject, grade, periods, digital_level, plan_data, created_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW(), NOW())
    RETURNING id, teacher_id, title, education_level, subject, grade, periods, digital_level, plan_data, created_at, updated_at
    `,
    [
      teacherId,
      normalized.title,
      normalized.educationLevel,
      normalized.subject,
      normalized.grade,
      normalized.periods,
      normalized.digitalLevel,
      planJson,
    ]
  );
  if (!inserted[0]) {
    throw new Error('Không thể lưu giáo án vào Neon Postgres.');
  }
  return mapLessonPlanRow(inserted[0] as Record<string, unknown>);
}

export async function deleteLessonPlanNeon(
  planId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<void> {
  if (!UUID_RE.test(planId)) return;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(
    `DELETE FROM lesson_plans WHERE id = $1::uuid AND teacher_id = $2`,
    [planId, teacherId]
  );
}

function mapInteractiveGameRow(row: Record<string, unknown>): InteractiveGamePackage {
  let payload: Partial<InteractiveGamePackage> = {};
  if (row.game_data && typeof row.game_data === 'object') {
    payload = row.game_data as Partial<InteractiveGamePackage>;
  } else if (typeof row.game_data === 'string') {
    try {
      payload = JSON.parse(row.game_data) as Partial<InteractiveGamePackage>;
    } catch {
      payload = {};
    }
  }
  return normalizeInteractiveGamePackage({
    ...payload,
    id: String(row.id || payload.id || ''),
    share_code: typeof row.share_code === 'string' && row.share_code.trim() ? row.share_code : payload.share_code,
    teacher_id: typeof row.teacher_id === 'string' ? row.teacher_id : payload.teacher_id,
    title: typeof row.title === 'string' && row.title.trim() ? row.title : payload.title,
    subject:
      typeof row.subject === 'string' && row.subject.trim()
        ? (row.subject as InteractiveGamePackage['subject'])
        : payload.subject,
    grade: typeof row.grade === 'number' ? row.grade : payload.grade,
    mode:
      typeof row.mode === 'string' && row.mode.trim()
        ? (row.mode as InteractiveGamePackage['mode'])
        : payload.mode,
    homework_enabled:
      typeof row.homework_enabled === 'boolean' ? row.homework_enabled : payload.homework_enabled,
    created_at: row.created_at ? String(row.created_at) : payload.created_at,
    updated_at: row.updated_at ? String(row.updated_at) : payload.updated_at,
    ...(row.attempt_count !== undefined ? { attempt_count: Number(row.attempt_count) || 0 } : {}),
    ...(row.avg_score !== undefined && row.avg_score !== null
      ? { avg_score: Math.round(Number(row.avg_score) * 10) / 10 }
      : {}),
  });
}

function mapInteractiveGameAttemptRow(row: Record<string, unknown>): InteractiveGameAttempt {
  let answers: Record<string, InteractiveGameAttemptAnswer> = {};
  if (row.answers && typeof row.answers === 'object') {
    answers = row.answers as Record<string, InteractiveGameAttemptAnswer>;
  } else if (typeof row.answers === 'string') {
    try {
      answers = JSON.parse(row.answers) as Record<string, InteractiveGameAttemptAnswer>;
    } catch {
      answers = {};
    }
  }
  return {
    id: String(row.id || ''),
    game_id: String(row.game_id || ''),
    share_code: String(row.share_code || ''),
    teacher_id: typeof row.teacher_id === 'string' ? row.teacher_id : undefined,
    student_name: String(row.student_name || 'Học sinh'),
    class_name: String(row.class_name || ''),
    ...(typeof row.pass_code === 'string' && row.pass_code.trim()
      ? { pass_code: row.pass_code.trim() }
      : {}),
    mode_played: (row.mode_played as InteractiveGameAttempt['mode_played']) || 'golden_bell',
    score: Number(row.score) || 0,
    max_score: Number(row.max_score) || 0,
    correct_count: Number(row.correct_count) || 0,
    total_questions: Number(row.total_questions) || 0,
    ...(row.eliminated_at_question !== undefined && row.eliminated_at_question !== null
      ? { eliminated_at_question: Number(row.eliminated_at_question) }
      : { eliminated_at_question: null }),
    ...(row.is_champion !== undefined ? { is_champion: Boolean(row.is_champion) } : {}),
    ...(typeof row.puzzle_answer === 'string' && row.puzzle_answer.trim()
      ? { puzzle_answer: row.puzzle_answer.trim() }
      : {}),
    ...(row.puzzle_is_correct !== undefined && row.puzzle_is_correct !== null
      ? { puzzle_is_correct: Boolean(row.puzzle_is_correct) }
      : {}),
    ...(row.puzzle_points_earned !== undefined && row.puzzle_points_earned !== null
      ? { puzzle_points_earned: Number(row.puzzle_points_earned) || 0 }
      : {}),
    duration_seconds: Number(row.duration_seconds) || 0,
    answers,
    submitted_at: row.submitted_at ? String(row.submitted_at) : new Date().toISOString(),
  };
}

export async function listInteractiveGamesNeon(
  teacherId: string = ROOT_TEACHER_ID
): Promise<InteractiveGamePackage[]> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT g.id, g.share_code, g.teacher_id, g.title, g.subject, g.grade, g.mode,
           g.homework_enabled, g.game_data, g.created_at, g.updated_at,
           COUNT(a.id)::integer AS attempt_count,
           AVG(a.score) AS avg_score
    FROM interactive_games g
    LEFT JOIN interactive_game_attempts a ON a.game_id = g.id
    WHERE g.teacher_id = $1
    GROUP BY g.id
    ORDER BY g.updated_at DESC
    `,
    [teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapInteractiveGameRow);
}

export async function getInteractiveGameByIdNeon(
  idOrCode: string,
  teacherId?: string
): Promise<InteractiveGamePackage | null> {
  const clean = (idOrCode || '').trim();
  if (!clean) return null;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);

  const isUuid = UUID_RE.test(clean);
  let rows: Record<string, unknown>[];
  if (teacherId) {
    rows = (await sql.query(
      isUuid
        ? `SELECT id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
           FROM interactive_games WHERE id = $1::uuid AND teacher_id = $2 LIMIT 1`
        : `SELECT id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
           FROM interactive_games WHERE UPPER(BTRIM(share_code)) = UPPER($1) AND teacher_id = $2 LIMIT 1`,
      [clean, teacherId]
    )) as Record<string, unknown>[];
  } else {
    rows = (await sql.query(
      isUuid
        ? `SELECT id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
           FROM interactive_games WHERE id = $1::uuid LIMIT 1`
        : `SELECT id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
           FROM interactive_games WHERE UPPER(BTRIM(share_code)) = UPPER($1) LIMIT 1`,
      [clean]
    )) as Record<string, unknown>[];
  }

  if (!rows[0]) return null;
  return mapInteractiveGameRow(rows[0]);
}

export async function saveInteractiveGameNeon(
  game: InteractiveGamePackage,
  teacherId: string = ROOT_TEACHER_ID
): Promise<InteractiveGamePackage> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const normalized = normalizeInteractiveGamePackage({ ...game, teacher_id: teacherId });
  const jsonStr = JSON.stringify(normalized);

  if (normalized.id && UUID_RE.test(normalized.id)) {
    const updated = await sql.query(
      `
      UPDATE interactive_games
      SET title = $1,
          subject = $2,
          grade = $3,
          mode = $4,
          homework_enabled = $5,
          game_data = $6::jsonb,
          updated_at = NOW()
      WHERE id = $7::uuid AND teacher_id = $8
      RETURNING id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
      `,
      [
        normalized.title,
        normalized.subject,
        normalized.grade,
        normalized.mode,
        normalized.homework_enabled,
        jsonStr,
        normalized.id,
        teacherId,
      ]
    );
    if (updated[0]) {
      return mapInteractiveGameRow(updated[0] as Record<string, unknown>);
    }
  }

  let candidateCode = normalized.share_code || generateGameShareCode(normalized.subject);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const dup = await sql.query(
      `SELECT 1 FROM interactive_games WHERE UPPER(BTRIM(share_code)) = UPPER($1) LIMIT 1`,
      [candidateCode]
    );
    if (dup.length === 0) break;
    candidateCode = generateGameShareCode(normalized.subject);
  }

  const finalPayload = { ...normalized, share_code: candidateCode };
  const inserted = await sql.query(
    `
    INSERT INTO interactive_games (
      share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW(), NOW())
    RETURNING id, share_code, teacher_id, title, subject, grade, mode, homework_enabled, game_data, created_at, updated_at
    `,
    [
      candidateCode,
      teacherId,
      finalPayload.title,
      finalPayload.subject,
      finalPayload.grade,
      finalPayload.mode,
      finalPayload.homework_enabled,
      JSON.stringify(finalPayload),
    ]
  );
  if (!inserted[0]) {
    throw new Error('Không thể lưu trò chơi vào cơ sở dữ liệu.');
  }
  return mapInteractiveGameRow(inserted[0] as Record<string, unknown>);
}

export async function deleteInteractiveGameNeon(
  gameId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<void> {
  if (!UUID_RE.test(gameId)) return;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(
    `DELETE FROM interactive_games WHERE id = $1::uuid AND teacher_id = $2`,
    [gameId, teacherId]
  );
}

export async function submitInteractiveGameAttemptNeon(params: {
  gameId: string;
  shareCode: string;
  teacherId: string;
  studentName: string;
  className: string;
  passCode?: string;
  modePlayed: InteractiveGamePackage['mode'];
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
  eliminatedAtQuestion?: number | null;
  isChampion?: boolean;
  puzzleAnswer?: string;
  puzzleIsCorrect?: boolean;
  puzzlePointsEarned?: number;
  durationSeconds: number;
  answers: Record<string, InteractiveGameAttemptAnswer>;
}): Promise<InteractiveGameAttempt> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const inserted = await sql.query(
    `
    INSERT INTO interactive_game_attempts (
      game_id, share_code, teacher_id, student_name, class_name, pass_code, mode_played,
      score, max_score, correct_count, total_questions,
      eliminated_at_question, is_champion, puzzle_answer, puzzle_is_correct, puzzle_points_earned,
      duration_seconds, answers, submitted_at
    )
    VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, NOW())
    RETURNING id, game_id, share_code, teacher_id, student_name, class_name, pass_code, mode_played,
              score, max_score, correct_count, total_questions,
              eliminated_at_question, is_champion, puzzle_answer, puzzle_is_correct, puzzle_points_earned,
              duration_seconds, answers, submitted_at
    `,
    [
      params.gameId,
      params.shareCode,
      params.teacherId,
      params.studentName.trim() || 'Học sinh',
      params.className.trim(),
      (params.passCode || '').trim().toUpperCase(),
      params.modePlayed,
      params.score,
      params.maxScore,
      params.correctCount,
      params.totalQuestions,
      params.eliminatedAtQuestion ?? null,
      Boolean(params.isChampion),
      (params.puzzleAnswer || '').trim().toUpperCase(),
      params.puzzleIsCorrect ?? null,
      Math.max(0, Math.round(params.puzzlePointsEarned || 0)),
      Math.max(0, Math.round(params.durationSeconds || 0)),
      JSON.stringify(params.answers || {}),
    ]
  );
  if (!inserted[0]) {
    throw new Error('Không thể ghi nhận kết quả trò chơi.');
  }
  return mapInteractiveGameAttemptRow(inserted[0] as Record<string, unknown>);
}

export async function listInteractiveGameAttemptsNeon(
  gameId: string,
  teacherId: string = ROOT_TEACHER_ID
): Promise<InteractiveGameAttempt[]> {
  if (!UUID_RE.test(gameId)) return [];
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = await sql.query(
    `
    SELECT a.id, a.game_id, a.share_code, a.teacher_id, a.student_name, a.class_name, a.pass_code,
           a.mode_played, a.score, a.max_score, a.correct_count, a.total_questions,
           a.eliminated_at_question, a.is_champion, a.puzzle_answer, a.puzzle_is_correct, a.puzzle_points_earned,
           a.duration_seconds, a.answers, a.submitted_at
    FROM interactive_game_attempts a
    JOIN interactive_games g ON g.id = a.game_id
    WHERE a.game_id = $1::uuid AND g.teacher_id = $2
    ORDER BY a.is_champion DESC, a.score DESC, a.correct_count DESC, a.duration_seconds ASC, a.submitted_at DESC
    `,
    [gameId, teacherId]
  );
  return (rows as Record<string, unknown>[]).map(mapInteractiveGameAttemptRow);
}

export interface PublicGameHallOfFameEntry {
  id: string;
  student_name: string;
  class_name: string;
  score: number;
  max_score: number;
  correct_count: number;
  total_questions: number;
  eliminated_at_question: number | null;
  is_champion: boolean;
  puzzle_is_correct?: boolean;
  duration_seconds: number;
  submitted_at: string;
}

export async function listPublicGameHallOfFameNeon(
  gameId: string,
  limit = 60
): Promise<PublicGameHallOfFameEntry[]> {
  if (!UUID_RE.test(gameId)) return [];
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
  const rows = (await sql.query(
    `
    SELECT id, student_name, class_name, score, max_score, correct_count, total_questions,
           eliminated_at_question, is_champion, puzzle_is_correct, duration_seconds, submitted_at
    FROM interactive_game_attempts
    WHERE game_id = $1::uuid
    ORDER BY is_champion DESC, correct_count DESC, score DESC, duration_seconds ASC, submitted_at ASC
    LIMIT $2
    `,
    [gameId, safeLimit]
  )) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: String(row.id || ''),
    student_name: String(row.student_name || 'Học sinh'),
    class_name: String(row.class_name || ''),
    score: Number(row.score) || 0,
    max_score: Number(row.max_score) || 0,
    correct_count: Number(row.correct_count) || 0,
    total_questions: Number(row.total_questions) || 0,
    eliminated_at_question:
      row.eliminated_at_question !== undefined && row.eliminated_at_question !== null
        ? Number(row.eliminated_at_question)
        : null,
    is_champion: Boolean(row.is_champion),
    ...(row.puzzle_is_correct !== undefined && row.puzzle_is_correct !== null
      ? { puzzle_is_correct: Boolean(row.puzzle_is_correct) }
      : {}),
    duration_seconds: Number(row.duration_seconds) || 0,
    submitted_at: row.submitted_at ? String(row.submitted_at) : new Date().toISOString(),
  }));
}

export async function findInteractiveGameAttemptByPassCodeNeon(
  gameId: string,
  passCode: string
): Promise<PublicGameHallOfFameEntry | null> {
  const cleanPass = (passCode || '').trim().toUpperCase();
  if (!UUID_RE.test(gameId) || !cleanPass) return null;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = (await sql.query(
    `
    SELECT id, student_name, class_name, score, max_score, correct_count, total_questions,
           eliminated_at_question, is_champion, puzzle_is_correct, duration_seconds, submitted_at
    FROM interactive_game_attempts
    WHERE game_id = $1::uuid AND UPPER(BTRIM(pass_code)) = $2
    ORDER BY submitted_at DESC
    LIMIT 1
    `,
    [gameId, cleanPass]
  )) as Record<string, unknown>[];
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id || ''),
    student_name: String(row.student_name || 'Học sinh'),
    class_name: String(row.class_name || ''),
    score: Number(row.score) || 0,
    max_score: Number(row.max_score) || 0,
    correct_count: Number(row.correct_count) || 0,
    total_questions: Number(row.total_questions) || 0,
    eliminated_at_question:
      row.eliminated_at_question !== undefined && row.eliminated_at_question !== null
        ? Number(row.eliminated_at_question)
        : null,
    is_champion: Boolean(row.is_champion),
    ...(row.puzzle_is_correct !== undefined && row.puzzle_is_correct !== null
      ? { puzzle_is_correct: Boolean(row.puzzle_is_correct) }
      : {}),
    duration_seconds: Number(row.duration_seconds) || 0,
    submitted_at: row.submitted_at ? String(row.submitted_at) : new Date().toISOString(),
  };
}

export async function getExamEssayReviewNeon(
  examId: string,
  teacherId = ROOT_TEACHER_ID
): Promise<EssayIntegrityReviewSummary | null> {
  if (!UUID_RE.test(examId)) return null;
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  const rows = (await sql.query(
    `
    SELECT review_data
    FROM exam_essay_reviews
    WHERE exam_id = $1::uuid AND teacher_id = $2
    LIMIT 1
    `,
    [examId, teacherId]
  )) as Record<string, unknown>[];
  const raw = rows[0]?.review_data;
  if (!raw || typeof raw !== 'object' || !('exam_id' in raw)) return null;
  return raw as EssayIntegrityReviewSummary;
}

export async function upsertExamEssayReviewNeon(
  examId: string,
  reviewData: EssayIntegrityReviewSummary,
  teacherId = ROOT_TEACHER_ID
): Promise<EssayIntegrityReviewSummary> {
  const sql = getNeonSql();
  await ensureTeacherIsolationSchemaNeon(sql);
  await sql.query(
    `
    INSERT INTO exam_essay_reviews (exam_id, teacher_id, review_data, updated_at)
    VALUES ($1::uuid, $2, $3::jsonb, now())
    ON CONFLICT (exam_id)
    DO UPDATE SET
      teacher_id = EXCLUDED.teacher_id,
      review_data = EXCLUDED.review_data,
      updated_at = now()
    `,
    [examId, teacherId, JSON.stringify(reviewData)]
  );
  return reviewData;
}
