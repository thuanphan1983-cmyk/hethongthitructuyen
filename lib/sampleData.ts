import type { SupabaseClient } from '@supabase/supabase-js';
import {
  saveExamWithQuestions,
  upsertAssignments,
  upsertClassByName,
  upsertStudents,
} from './db';
import type { ParsedExamData } from './types';

export const SAMPLE_MATH_12_EXAM: ParsedExamData = {
  title: 'Đề kiểm tra Minh họa Toán 12 (4 phần chuẩn Bộ GD&ĐT)',
  description: 'Khảo sát hàm số, Nguyên hàm - Tích phân và Hình học không gian Oxyz',
  multiple_choice: [
    {
      question_number: 1,
      points: 0.25,
      prompt: 'Cho hàm số $y = x^3 - 3x^2 + 2$. Số điểm cực trị của hàm số đã cho là:',
      options: [
        { label: 'A', text: '$2$' },
        { label: 'B', text: '$1$' },
        { label: 'C', text: '$0$' },
        { label: 'D', text: '$3$' },
      ],
      correct_answer: 'A',
      explanation:
        "Ta có $y' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$, nên hàm số có 2 điểm cực trị.",
    },
    {
      question_number: 2,
      points: 0.25,
      prompt: 'Tập nghiệm của bất phương trình $\\log_2(x - 1) < 3$ là:',
      options: [
        { label: 'A', text: '$(1; 9)$' },
        { label: 'B', text: '$(-\\infty; 9)$' },
        { label: 'C', text: '$(1; 7)$' },
        { label: 'D', text: '$(9; +\\infty)$' },
      ],
      correct_answer: 'A',
      explanation: 'Điều kiện $x > 1$ và $x - 1 < 2^3 = 8 \\Leftrightarrow 1 < x < 9$.',
    },
  ],
  true_false: [
    {
      question_number: 1,
      points: 1.0,
      prompt:
        'Cho hàm số $f(x) = \\frac{x^2 - 3x + 3}{x - 1}$. Xét tính đúng sai của các mệnh đề sau:',
      statements: [
        {
          label: 'a',
          text: 'Tập xác định của hàm số là $D = \\mathbb{R} \\setminus \\{1\\}$.',
          is_true: true,
        },
        {
          label: 'b',
          text: "Đạo hàm của hàm số là $f'(x) = \\frac{x^2 - 2x}{(x - 1)^2}$.",
          is_true: true,
        },
        {
          label: 'c',
          text: 'Hàm số đạt cực đại tại $x = 2$.',
          is_true: false,
        },
        {
          label: 'd',
          text: 'Đồ thị hàm số có đường tiệm cận xiên là $y = x - 2$.',
          is_true: true,
        },
      ],
      explanation:
        'Biến đổi $f(x) = x - 2 + \\frac{1}{x - 1}$, suy ra tiệm cận xiên $y = x - 2$ và $x = 0$ là cực đại, $x = 2$ là cực tiểu.',
    },
  ],
  short_answer: [
    {
      question_number: 1,
      points: 0.5,
      prompt: 'Tính giá trị của tích phân $I = \\int_1^2 \\left(3x^2 + 2x\\right)\\,dx$.',
      correct_answer: '10',
      accepted_variants: ['10.0'],
      explanation: '$I = \\left.(x^3 + x^2)\\right|_1^2 = (8 + 4) - (1 + 1) = 10$.',
    },
  ],
  essay: [
    {
      question_number: 1,
      points: 2.0,
      prompt:
        'Tìm giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = x^3 - 3x + 4$ trên đoạn $[0; 2]$.',
      solution:
        "Hàm số liên tục trên $[0; 2]$. Ta có $y' = 3x^2 - 3 = 0 \\Leftrightarrow x = 1 \\in [0; 2]$ (loại $x = -1$). Tính $y(0) = 4$, $y(1) = 2$, $y(2) = 6$. Vậy $\\max_{[0;2]} y = 6$ tại $x = 2$ và $\\min_{[0;2]} y = 2$ tại $x = 1$.",
      rubric: [
        {
          step: 'Bước 1',
          description: "Tính đúng đạo hàm $y' = 3x^2 - 3$ và tìm nghiệm $x = 1 \\in [0; 2]$.",
          points: 0.75,
        },
        {
          step: 'Bước 2',
          description: 'Tính đúng các giá trị $y(0) = 4$, $y(1) = 2$, $y(2) = 6$.',
          points: 0.75,
        },
        {
          step: 'Bước 3',
          description: 'Kết luận chính xác $\\max = 6$ và $\\min = 2$.',
          points: 0.5,
        },
      ],
    },
  ],
};

export const SAMPLE_CLASS_12A10_STUDENTS = [
  { order_index: 1, full_name: 'Nguyễn Minh Anh', student_code: '12A10_01', access_code: 'AN1001' },
  { order_index: 2, full_name: 'Trần Hoàng Bảo', student_code: '12A10_02', access_code: 'BA1002' },
  { order_index: 3, full_name: 'Lê Thảo Chi', student_code: '12A10_03', access_code: 'CH1003' },
  { order_index: 4, full_name: 'Phạm Quốc Dũng', student_code: '12A10_04', access_code: 'DU1004' },
  { order_index: 5, full_name: 'Võ Khánh Linh', student_code: '12A10_05', access_code: 'LI1005' },
];

export async function seedSampleClassAndStudents(
  supabase: SupabaseClient | null
): Promise<string> {
  const cls = await upsertClassByName(supabase, '12A10');
  await upsertStudents(
    supabase,
    SAMPLE_CLASS_12A10_STUDENTS.map((s) => ({
      ...s,
      class_id: cls.id,
    }))
  );
  return cls.id;
}

export async function seedFullDemoWorkspace(
  supabase: SupabaseClient | null
): Promise<{ classId: string; examId: string }> {
  const classId = await seedSampleClassAndStudents(supabase);
  const { examId } = await saveExamWithQuestions(supabase, {
    editingExamId: null,
    examData: SAMPLE_MATH_12_EXAM,
    sourceFilename: 'de-mau-toan-12.json',
  });

  const now = new Date();
  const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  await upsertAssignments(supabase, [
    {
      exam_id: examId,
      class_id: classId,
      start_time: now.toISOString(),
      end_time: end.toISOString(),
      duration_minutes: 45,
      shuffle_questions: false,
      shuffle_options: false,
      require_access_code: false,
    },
  ]);

  return { classId, examId };
}
