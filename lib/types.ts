export type QuestionPart = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export type CognitiveLevel = 'NB' | 'TH' | 'VD' | 'VDC';

export type ExamParseMode = 'extract_with_answers' | 'extract_and_solve';
export type DocumentSourceHint = 'auto' | 'printed' | 'handwritten';
export type ExamSolveScope = 'essay_and_vdc' | 'all';

export type AnswerSource = 'file' | 'ai';

export interface QuestionAuditMeta {
  status: 'verified' | 'adjusted' | 'warning';
  cognitive_level_expected?: CognitiveLevel;
  cognitive_level_actual?: CognitiveLevel;
  matches_level: boolean;
  matches_spec: boolean;
  accuracy_ok: boolean;
  realism_ok?: boolean;
  independent_match?: boolean;
  summary: string;
  note?: string;
  checked_at?: string;
}

export type HsgExamLevel = 'HSG Cấp Trường/Huyện' | 'HSG Cấp Tỉnh' | 'Ôn thi Chuyên';

export interface HsgBlueprintSlot {
  question_number: number;
  points: number;
  topic: string;
  difficulty_note: string;
  needs_figure?: boolean;
}

export interface HsgExamPlan {
  title: string;
  description: string;
  total_points: number;
  level: HsgExamLevel;
  slots: HsgBlueprintSlot[];
}

export interface VariationTableData {
  x_values: string[];
  y_prime_signs: string[];
  y_values: string[];
  asymptotes?: string[];
  y_prime_label?: string;
  y_label?: string;
}

export interface FunctionGraphKeyPoint {
  x: number;
  y: number;
  label?: string;
  dashed_to_axes?: boolean;
}

export interface FunctionGraphData {
  expression: string;
  x_min?: number;
  x_max?: number;
  y_min?: number;
  y_max?: number;
  asymptotes_x?: number[];
  asymptotes_y?: number[];
  oblique_asymptote?: string;
  key_points?: FunctionGraphKeyPoint[];
}

/**
 * Mô hình hình vẽ hình học (phẳng / không gian) dựng lại chuẩn SGK từ hình vẽ tay.
 * Tọa độ (x, y) là tọa độ phẳng của bản vẽ (x sang phải, y hướng lên); hình không gian dùng phép chiếu song song.
 */
export type GeometryLabelDir = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface GeometryFigurePoint {
  name: string;
  x: number;
  y: number;
  dot?: boolean;
  label_dir?: GeometryLabelDir;
  hide_label?: boolean;
}

export interface GeometryFigureSegment {
  from: string;
  to: string;
  dashed?: boolean;
  tick?: number;
  arrow?: boolean;
}

export interface GeometryFigureCircle {
  center: string;
  rx: number;
  ry?: number;
  arc?: 'full' | 'upper' | 'lower' | 'left' | 'right';
  dashed?: boolean;
}

export interface GeometryFigureRightAngle {
  vertex: string;
  from: string;
  to: string;
}

export interface GeometryFigureAngleArc {
  vertex: string;
  from: string;
  to: string;
  label?: string;
  arcs?: number;
}

export interface GeometryFigureTextLabel {
  text: string;
  x: number;
  y: number;
}

export interface GeometryFigurePolygonFill {
  points: string[];
  fill?: string;
  opacity?: number;
}

export interface GeometryFigureData {
  /** true nếu tọa độ y đo từ trên xuống dưới như tọa độ ảnh (y lớn hơn = thấp hơn trên hình). Mặc định false (y hướng lên). */
  y_down?: boolean;
  points: GeometryFigurePoint[];
  segments: GeometryFigureSegment[];
  circles?: GeometryFigureCircle[];
  right_angles?: GeometryFigureRightAngle[];
  angle_arcs?: GeometryFigureAngleArc[];
  text_labels?: GeometryFigureTextLabel[];
  fills?: GeometryFigurePolygonFill[];
}

export interface MultipleChoiceOption {
  label: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface TrueFalseStatement {
  label: 'a' | 'b' | 'c' | 'd';
  text: string;
  is_true: boolean;
}

export interface EssayRubricStep {
  step: string;
  description: string;
  points: number;
}

export interface MultipleChoiceQuestionInput {
  id?: string;
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  prompt: string;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  source_image_ref?: string;
  figure_page?: number;
  figure_bbox?: number[];
  /** Nhãn đề trong file nhiều đề (VD "ĐỀ SỐ 3"); rỗng nếu file chỉ có 1 đề. */
  exam_label?: string;
  /** Tiêu đề đầy đủ của đề chứa câu này (file nhiều đề). */
  exam_title?: string;
  /** Hình vẽ tay đã được AI nhận diện (true = đã/đang dựng lại thành hình chuẩn SGK; ảnh gốc giữ ở figure_original_url). */
  figure_handwritten?: boolean;
  /** Ảnh cắt từ nét vẽ tay gốc (chỉ để đối chiếu / chuyển sang dùng ảnh gốc khi xem trước). */
  figure_original_url?: string;
  options: MultipleChoiceOption[];
  scratchpad_calculation?: string;
  correct_answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  answer_source?: AnswerSource;
  audit?: QuestionAuditMeta;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
}

export interface TrueFalseQuestionInput {
  id?: string;
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  prompt: string;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  source_image_ref?: string;
  figure_page?: number;
  figure_bbox?: number[];
  /** Nhãn đề trong file nhiều đề (VD "ĐỀ SỐ 3"); rỗng nếu file chỉ có 1 đề. */
  exam_label?: string;
  /** Tiêu đề đầy đủ của đề chứa câu này (file nhiều đề). */
  exam_title?: string;
  /** Hình vẽ tay đã được AI nhận diện (true = đã/đang dựng lại thành hình chuẩn SGK; ảnh gốc giữ ở figure_original_url). */
  figure_handwritten?: boolean;
  /** Ảnh cắt từ nét vẽ tay gốc (chỉ để đối chiếu / chuyển sang dùng ảnh gốc khi xem trước). */
  figure_original_url?: string;
  scratchpad_calculation?: string;
  statements: TrueFalseStatement[];
  explanation: string;
  answer_source?: AnswerSource;
  audit?: QuestionAuditMeta;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
}

export interface ShortAnswerQuestionInput {
  id?: string;
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  prompt: string;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  source_image_ref?: string;
  figure_page?: number;
  figure_bbox?: number[];
  /** Nhãn đề trong file nhiều đề (VD "ĐỀ SỐ 3"); rỗng nếu file chỉ có 1 đề. */
  exam_label?: string;
  /** Tiêu đề đầy đủ của đề chứa câu này (file nhiều đề). */
  exam_title?: string;
  /** Hình vẽ tay đã được AI nhận diện (true = đã/đang dựng lại thành hình chuẩn SGK; ảnh gốc giữ ở figure_original_url). */
  figure_handwritten?: boolean;
  /** Ảnh cắt từ nét vẽ tay gốc (chỉ để đối chiếu / chuyển sang dùng ảnh gốc khi xem trước). */
  figure_original_url?: string;
  scratchpad_calculation?: string;
  correct_answer: string;
  accepted_variants: string[];
  explanation: string;
  answer_source?: AnswerSource;
  audit?: QuestionAuditMeta;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
}

export interface EssayQuestionInput {
  id?: string;
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  prompt: string;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  source_image_ref?: string;
  figure_page?: number;
  figure_bbox?: number[];
  /** Nhãn đề trong file nhiều đề (VD "ĐỀ SỐ 3"); rỗng nếu file chỉ có 1 đề. */
  exam_label?: string;
  /** Tiêu đề đầy đủ của đề chứa câu này (file nhiều đề). */
  exam_title?: string;
  /** Hình vẽ tay đã được AI nhận diện (true = đã/đang dựng lại thành hình chuẩn SGK; ảnh gốc giữ ở figure_original_url). */
  figure_handwritten?: boolean;
  /** Ảnh cắt từ nét vẽ tay gốc (chỉ để đối chiếu / chuyển sang dùng ảnh gốc khi xem trước). */
  figure_original_url?: string;
  scratchpad_calculation?: string;
  solution: string;
  rubric: EssayRubricStep[];
  answer_source?: AnswerSource;
  audit?: QuestionAuditMeta;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
}

export interface ParsedExamData {
  title: string;
  description: string;
  subject?: string;
  multiple_choice: MultipleChoiceQuestionInput[];
  true_false: TrueFalseQuestionInput[];
  short_answer: ShortAnswerQuestionInput[];
  essay: EssayQuestionInput[];
  part_headings?: {
    multiple_choice?: string;
    true_false?: string;
    short_answer?: string;
    essay?: string;
  };
  parse_mode?: ExamParseMode;
  pure_convert?: boolean;
  model_used?: string;
  skipped_deep_solve?: boolean;
}

export type TeacherRole = 'super_admin' | 'admin' | 'teacher';

export function isAdminRole(role?: string | null): boolean {
  return role === 'super_admin' || role === 'admin';
}

export type TeacherGeminiKeyStatus = 'active' | 'cooldown_day' | 'cooldown_minute' | 'auth';

export interface TeacherGeminiKeySummary {
  index: number;
  id: string;
  maskedKey: string;
  status: TeacherGeminiKeyStatus;
  statusLabel: string;
  cooldownRemainingSec: number;
  lastErrorDetail?: string;
}

export interface TeacherRecord {
  id: string;
  username: string;
  email?: string | null;
  full_name: string;
  phone?: string | null;
  role: TeacherRole;
  is_active: boolean;
  has_gemini_key?: boolean;
  gemini_api_key_masked?: string | null;
  gemini_keys_count?: number;
  gemini_keys_masked?: string[];
  allow_system_key_fallback?: boolean;
  invite_code_used?: string | null;
  exams_count?: number;
  assignments_count?: number;
  submissions_count?: number;
  created_at: string;
}

export interface InviteCodeRecord {
  id: string;
  code: string;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  note?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface TeacherAdminStats {
  totalTeachers: number;
  totalExams: number;
  totalAssignments: number;
  totalSubmissions: number;
}

export interface TeacherSession {
  teacherId: string;
  username: string;
  fullName: string;
  role: TeacherRole;
  exp: number;
  hasGeminiKey?: boolean;
  geminiKeyMasked?: string | null;
  geminiKeysCount?: number;
  geminiKeysMasked?: string[];
  allowSystemKeyFallback?: boolean;
  serverGeminiConfigured?: boolean;
}

export interface ClassRecord {
  id: string;
  name: string;
  school_year?: string | null;
  teacher_id?: string;
  students_count?: number;
  assignments_count?: number;
  created_at: string;
}

export interface ClassCenterData {
  classInfo: ClassRecord;
  students: StudentRecord[];
  assignments: ExamAssignmentRecord[];
  submissions: SubmissionRecord[];
}

export interface StudentRecord {
  id: string;
  class_id: string;
  teacher_id?: string;
  order_index: number;
  full_name: string;
  student_code: string;
  access_code: string | null;
  handwriting_sample_url?: string | null;
  handwriting_sample_note?: string | null;
  handwriting_sample_updated_at?: string | null;
  created_at: string;
}

export type EssayIntegrityCategory = 'similar_submission' | 'handwriting_mismatch';

export interface EssayIntegrityFinding {
  id: string;
  category: EssayIntegrityCategory;
  category_label: 'Giống nhau' | 'Chữ viết không đúng đăng ký';
  submission_id: string;
  student_id: string | null;
  student_name: string;
  student_code: string;
  class_name: string;
  peer_submission_id?: string | null;
  peer_student_id?: string | null;
  peer_student_name?: string | null;
  peer_student_code?: string | null;
  peer_class_name?: string | null;
  question_id?: string | null;
  question_number?: number | null;
  confidence?: 'high' | 'medium';
  reason: string;
  submission_image_url?: string | null;
  comparison_image_url?: string | null;
  submission_images?: string[];
  comparison_images?: string[];
}

export interface EssayIntegrityReviewSummary {
  exam_id: string;
  reviewed_at: string;
  total_essay_submissions: number;
  registered_samples_checked: number;
  similar_count: number;
  mismatch_count: number;
  model_used?: string;
  findings: EssayIntegrityFinding[];
}

export interface ExamRecord {
  id: string;
  title: string;
  description: string | null;
  subject?: string | null;
  total_points: number;
  source_filename: string | null;
  teacher_id?: string;
  created_by?: string | null;
  created_at: string;
  question_count?: number;
}

export interface ExamQuestionContent {
  prompt: string;
  cognitive_level?: CognitiveLevel;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
  options?: MultipleChoiceOption[];
  statements?: Array<{ label: 'a' | 'b' | 'c' | 'd'; text: string }>;
  audit?: QuestionAuditMeta;
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
}

export interface ExamQuestionAnswer {
  correct?: string;
  statements?: Record<'a' | 'b' | 'c' | 'd', boolean>;
  accepted_variants?: string[];
  explanation?: string;
  solution?: string;
  rubric?: EssayRubricStep[];
  answer_source?: AnswerSource;
}

export interface ExamQuestionRecord {
  id: string;
  exam_id: string;
  part: QuestionPart;
  question_number: number;
  points: number;
  content: ExamQuestionContent;
  answer: ExamQuestionAnswer;
  created_at: string;
}

export type AssignmentSolutionVisibility = 'on_submit' | 'after_exam_end';

export interface ExamAssignmentRecord {
  id: string;
  exam_id: string;
  exam_pool_ids?: string[];
  pool_exams?: ExamRecord[];
  class_id: string | null;
  teacher_id?: string;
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
  created_at: string;
  classes?: ClassRecord;
  exams?: ExamRecord;
}

export interface EssayStepGrade {
  step: string;
  description: string;
  max_points: number;
  earned_points: number;
  status: 'correct' | 'partial' | 'incorrect' | 'missing';
  feedback: string;
}

export interface EssayQuestionGrade {
  question_id: string;
  question_number: number;
  score: number;
  max_score: number;
  overall_comment: string;
  steps: EssayStepGrade[];
  teacher_adjusted_score?: number;
  teacher_note?: string;
  graded_at?: string;
  graded_model?: string;
  used_python_tool?: boolean;
  fallback_badge?: string;
}

export type SubmissionStatus =
  | 'in_progress'
  | 'submitted'
  | 'grading_essay'
  | 'graded'
  | 'disqualified_cooldown'
  | 'permanently_disqualified';

export type ViolationStatus = 'valid' | 'warning_20_percent' | 'violated';

export interface AutoScoreBreakdown {
  mc_score: number;
  mc_max: number;
  mc_detail: Record<
    string,
    {
      selected: string | null;
      correct: string;
      earned: number;
      max: number;
    }
  >;
  tf_score: number;
  tf_max: number;
  tf_detail: Record<
    string,
    {
      selected: Record<string, boolean | null>;
      correct: Record<string, boolean>;
      correct_count: number;
      earned: number;
      max: number;
    }
  >;
  short_score: number;
  short_max: number;
  short_detail: Record<
    string,
    {
      answer: string;
      correct: string;
      is_correct: boolean;
      earned: number;
      max: number;
    }
  >;
  essay_score: number;
  essay_max: number;
  essay_grading: Record<string, EssayQuestionGrade>;
  raw_total_score?: number;
  tab_switch_count?: number;
  penalty_percent?: number;
  violation_status?: ViolationStatus;
  violation_note?: string;
  has_previous_violation?: boolean;
  violation_history_count?: number;
}

export interface SubmissionRecord {
  id: string;
  assignment_id: string;
  assigned_exam_id?: string | null;
  student_id: string | null;
  teacher_id?: string;
  custom_student_name?: string | null;
  custom_class_name?: string | null;
  started_at: string | null;
  submitted_at: string | null;
  status: SubmissionStatus;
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
  attempt_number?: number;
  shuffle_nonce?: string | null;
  server_now?: string;
  created_at: string;
  students?: StudentRecord & { classes?: ClassRecord };
  exam_assignments?: ExamAssignmentRecord;
}
