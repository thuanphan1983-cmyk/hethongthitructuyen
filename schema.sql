-- =============================================================================
-- Schema: Tạo đề - Kiểm tra - Chấm tự luận
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 0. Tài khoản Giáo viên & Phân quyền
CREATE TABLE IF NOT EXISTS teachers (
    id text PRIMARY KEY DEFAULT ('teacher_' || replace(gen_random_uuid()::text, '-', '')),
    username text NOT NULL UNIQUE,
    password text NOT NULL,
    full_name text NOT NULL,
    phone text,
    role text NOT NULL DEFAULT 'teacher' CHECK (role IN ('super_admin', 'teacher')),
    is_active boolean NOT NULL DEFAULT true,
    gemini_api_key text,
    allow_system_key_fallback boolean NOT NULL DEFAULT false,
    invite_code_used text,
    created_at timestamp with time zone DEFAULT now()
);

-- 0b. Mã mời đăng ký Giáo viên (không giới hạn ngày hết hạn)
CREATE TABLE IF NOT EXISTS invite_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    max_uses integer,
    used_count integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    note text,
    created_by text DEFAULT 'admin_thuan',
    created_at timestamp with time zone DEFAULT now()
);

INSERT INTO teachers (id, username, password, full_name, role, is_active)
VALUES ('admin_thuan', 'thuanphan', 'thuanphan1983', 'Quản trị viên', 'super_admin', true)
ON CONFLICT (id) DO NOTHING;

-- 1. Lớp học (mỗi giáo viên sở hữu danh sách lớp riêng)
CREATE TABLE IF NOT EXISTS classes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    school_year text,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    created_at timestamp with time zone DEFAULT now(),
    UNIQUE (teacher_id, name)
);

-- 2. Học sinh
CREATE TABLE IF NOT EXISTS students (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    order_index integer DEFAULT 0,
    full_name text NOT NULL,
    student_code text NOT NULL,
    access_code text,
    created_at timestamp with time zone DEFAULT now(),
    UNIQUE (class_id, student_code)
);

-- 3. Đề thi
CREATE TABLE IF NOT EXISTS exams (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    description text,
    total_points numeric DEFAULT 10,
    source_filename text,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    created_by uuid,
    created_at timestamp with time zone DEFAULT now()
);

-- 4. Câu hỏi đề thi (4 phần chuẩn Bộ GD&ĐT)
CREATE TABLE IF NOT EXISTS exam_questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    part text NOT NULL CHECK (part IN ('multiple_choice', 'true_false', 'short_answer', 'essay')),
    question_number integer NOT NULL DEFAULT 1,
    points numeric NOT NULL DEFAULT 0.25,
    content jsonb NOT NULL,
    answer jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);

-- 5. Giao đề & Cấu hình phòng thi theo lớp (hỗ trợ cả Lớp tự do)
CREATE TABLE IF NOT EXISTS exam_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    class_id uuid REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    is_open_class boolean NOT NULL DEFAULT false,
    max_attempts integer NOT NULL DEFAULT 1,
    start_time timestamp with time zone NOT NULL,
    end_time timestamp with time zone NOT NULL,
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    shuffle_questions boolean DEFAULT false,
    shuffle_options boolean DEFAULT false,
    require_access_code boolean DEFAULT false,
    anti_cheat_enabled boolean NOT NULL DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    UNIQUE (exam_id, class_id)
);

-- 6. Bài làm học sinh & Kết quả chấm điểm
CREATE TABLE IF NOT EXISTS submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id uuid NOT NULL REFERENCES exam_assignments(id) ON DELETE CASCADE,
    student_id uuid REFERENCES students(id) ON DELETE CASCADE,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    custom_student_name text,
    custom_class_name text,
    started_at timestamp with time zone DEFAULT now(),
    submitted_at timestamp with time zone DEFAULT now(),
    status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('in_progress', 'submitted', 'grading_essay', 'graded', 'disqualified_cooldown', 'permanently_disqualified')),
    mc_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
    tf_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
    short_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
    essay_images jsonb NOT NULL DEFAULT '{}'::jsonb,
    auto_score jsonb NOT NULL DEFAULT '{}'::jsonb,
    final_score numeric DEFAULT 0,
    tab_switch_count integer DEFAULT 0,
    penalty_percent numeric DEFAULT 0,
    violation_note text,
    disqualified_at timestamp with time zone,
    violation_history_count integer NOT NULL DEFAULT 0,
    has_previous_violation boolean NOT NULL DEFAULT false,
    attempt_number integer NOT NULL DEFAULT 1,
    shuffle_nonce text,
    created_at timestamp with time zone DEFAULT now(),
    UNIQUE (assignment_id, student_id)
);

-- Migration an toàn cho database đã có dữ liệu sẵn
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS gemini_api_key text;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS allow_system_key_fallback boolean NOT NULL DEFAULT false;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS invite_code_used text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invite_codes_code_upper ON invite_codes (UPPER(BTRIM(code)));
ALTER TABLE classes ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT 'admin_thuan';
ALTER TABLE classes ADD COLUMN IF NOT EXISTS school_year text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT 'admin_thuan';
ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_url text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_note text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS handwriting_sample_updated_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS exam_essay_reviews (
    exam_id uuid PRIMARY KEY REFERENCES exams(id) ON DELETE CASCADE,
    teacher_id text NOT NULL DEFAULT 'admin_thuan',
    review_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now()
);
ALTER TABLE exams ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT 'admin_thuan';
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT 'admin_thuan';
ALTER TABLE exam_assignments ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS is_open_class boolean NOT NULL DEFAULT false;
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 1;
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS anti_cheat_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS solution_visibility text NOT NULL DEFAULT 'on_submit';
ALTER TABLE exam_assignments ADD COLUMN IF NOT EXISTS exam_pool_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS teacher_id text NOT NULL DEFAULT 'admin_thuan';
ALTER TABLE submissions ALTER COLUMN student_id DROP NOT NULL;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS custom_student_name text;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS custom_class_name text;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS tab_switch_count integer DEFAULT 0;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS penalty_percent numeric DEFAULT 0;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS violation_note text;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS disqualified_at timestamp with time zone;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS violation_history_count integer NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS has_previous_violation boolean NOT NULL DEFAULT false;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS assigned_exam_id uuid REFERENCES exams(id) ON DELETE SET NULL;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS shuffle_nonce text;
ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_status_check;
ALTER TABLE submissions ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('in_progress', 'submitted', 'grading_essay', 'graded', 'disqualified_cooldown', 'permanently_disqualified'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_assignments_open_unique
    ON exam_assignments(exam_id, teacher_id)
    WHERE is_open_class = true;
CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_open_attempt
    ON submissions (assignment_id, LOWER(REGEXP_REPLACE(BTRIM(custom_student_name), '\s+', ' ', 'g')), attempt_number)
    WHERE student_id IS NULL AND custom_student_name IS NOT NULL;

ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_teacher_name ON classes(teacher_id, name);

-- =============================================================================
-- Indexes tối ưu truy vấn
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id);
CREATE INDEX IF NOT EXISTS idx_students_teacher ON students(teacher_id);
CREATE INDEX IF NOT EXISTS idx_exams_teacher ON exams(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_teacher ON exam_assignments(teacher_id);
CREATE INDEX IF NOT EXISTS idx_submissions_teacher ON submissions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id, order_index);
CREATE INDEX IF NOT EXISTS idx_exam_questions_exam ON exam_questions(exam_id, part, question_number);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_exam ON exam_assignments(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_assignments_class ON exam_assignments(class_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_id);

-- =============================================================================
-- Row Level Security (Cho phép ứng dụng dùng NEXT_PUBLIC_SUPABASE_ANON_KEY hoạt động ngay)
-- Nếu triển khai có Supabase Auth cho giáo viên, bạn có thể siết chặt policy sau.
-- =============================================================================
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_essay_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all access on classes" ON classes;
CREATE POLICY "Allow all access on classes" ON classes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on students" ON students;
CREATE POLICY "Allow all access on students" ON students FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on exams" ON exams;
CREATE POLICY "Allow all access on exams" ON exams FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on exam_questions" ON exam_questions;
CREATE POLICY "Allow all access on exam_questions" ON exam_questions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on exam_assignments" ON exam_assignments;
CREATE POLICY "Allow all access on exam_assignments" ON exam_assignments FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on submissions" ON submissions;
CREATE POLICY "Allow all access on submissions" ON submissions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access on exam_essay_reviews" ON exam_essay_reviews;
CREATE POLICY "Allow all access on exam_essay_reviews" ON exam_essay_reviews FOR ALL USING (true) WITH CHECK (true);

-- =============================================================================
-- Supabase Storage Bucket cho ảnh bài làm tự luận
-- =============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('essay-images', 'essay-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read essay-images" ON storage.objects;
CREATE POLICY "Public read essay-images"
ON storage.objects FOR SELECT
USING (bucket_id = 'essay-images');

DROP POLICY IF EXISTS "Public upload essay-images" ON storage.objects;
CREATE POLICY "Public upload essay-images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'essay-images');

DROP POLICY IF EXISTS "Public update essay-images" ON storage.objects;
CREATE POLICY "Public update essay-images"
ON storage.objects FOR UPDATE
USING (bucket_id = 'essay-images');

DROP POLICY IF EXISTS "Public delete essay-images" ON storage.objects;
CREATE POLICY "Public delete essay-images"
ON storage.objects FOR DELETE
USING (bucket_id = 'essay-images');
