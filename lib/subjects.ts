import type { HsgExamLevel, QuestionPart } from './types';

export type ExamSubject =
  | 'Toán học'
  | 'Vật lý'
  | 'Hóa học'
  | 'Sinh học'
  | 'Tin học'
  | 'Ngữ văn'
  | 'Tiếng Anh'
  | 'Lịch sử'
  | 'Địa lý'
  | 'GDKT & PL'
  | 'Công nghệ';

export type SubjectGradingGroup = 'stem' | 'literature' | 'english' | 'social';

export interface SubjectPresetPrompt {
  id: string;
  badge: string;
  label: string;
  titleSuggestion: string;
  prompt: string;
}

export interface SubjectHsgPreset {
  label: string;
  level: HsgExamLevel;
  totalPoints: 20 | 10;
  questionCount: number;
  title: string;
  prompt: string;
}

export interface SubjectMetadata {
  id: ExamSubject;
  label: string;
  shortLabel: string;
  group: SubjectGradingGroup;
  usesPythonCodeExecution: boolean;
  defaultStructureSummary: string;
  defaultTitle: string;
  defaultDescription: string;
  placeholderPrompt: string;
  maxEssayImages: number;
  badgeClassName: string;
  matrixPresets: SubjectPresetPrompt[];
  hsgPresets: SubjectHsgPreset[];
}

export const EXAM_SUBJECTS_LIST: readonly ExamSubject[] = [
  'Toán học',
  'Vật lý',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Tiếng Anh',
  'Lịch sử',
  'Địa lý',
  'GDKT & PL',
  'Công nghệ',
] as const;

export const MAX_ESSAY_IMAGES_PER_QUESTION = 5;

export const SUBJECT_CONFIG: Record<ExamSubject, SubjectMetadata> = {
  'Toán học': {
    id: 'Toán học',
    label: 'Toán học',
    shortLabel: 'Toán',
    group: 'stem',
    usesPythonCodeExecution: true,
    defaultStructureSummary:
      'Chuẩn 2018 (3–4 phần): 12 TNKQ (3đ) + 2–4 Đúng/Sai (2–4đ) + 4–6 Trả lời ngắn (2–3đ) + Tự luận nếu có.',
    defaultTitle: 'Đề kiểm tra môn Toán',
    defaultDescription: 'Chương trình GDPT 2018 - Cấu trúc chuẩn Bộ GD&ĐT',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Toán 12 (Kết nối tri thức), phạm vi Chương Ứng dụng đạo hàm & Nguyên hàm - Tích phân.\n- Cấu trúc 4 phần: 12 câu TNKQ (3đ) + 2 câu Đúng/Sai (2đ) + 4 câu Trả lời ngắn (2đ) + 2 câu Tự luận (3đ).\n- Tỷ lệ: 40% Nhận biết, 30% Thông hiểu, 20% Vận dụng, 10% Vận dụng cao.',
    maxEssayImages: 5,
    badgeClassName: 'bg-blue-50 text-blue-700 border-blue-200',
    matrixPresets: [
      {
        id: 'toan-10-ck1',
        badge: 'Toán 10 • Cuối kỳ 1',
        label: 'Cuối kỳ 1 Toán 10 (KNTT - 4 phần BGD)',
        titleSuggestion: 'Đề kiểm tra cuối kỳ 1 môn Toán 10',
        prompt:
          'Đề kiểm tra cuối kỳ 1 môn Toán 10 (Chương trình Kết nối tri thức) theo cấu trúc chuẩn mới của Bộ GD&ĐT (4 phần: 12 câu TNKQ + 2 câu Đúng/Sai + 4 câu Trả lời ngắn + 3 Tự luận). Thời gian 90 phút, thang điểm 10 (40% NB - 30% TH - 20% VD - 10% VDC).',
      },
      {
        id: 'toan-11-gk1',
        badge: 'Toán 11 • Giữa kỳ 1',
        label: 'Giữa kỳ 1 Toán 11 (Lượng giác & Dãy số) - 45p',
        titleSuggestion: 'Đề kiểm tra giữa kỳ 1 môn Toán 11',
        prompt:
          'Đề kiểm tra giữa kỳ 1 môn Toán 11 (Lượng giác & Dãy số) - 45 phút, bám sát sách Kết nối tri thức, cấu trúc 4 phần chuẩn BGD (8 câu TNKQ + 2 câu Đúng/Sai + 2 câu Trả lời ngắn + 2 Tự luận), tổng 10 điểm.',
      },
      {
        id: 'toan-12-thpt',
        badge: 'Toán 12 • THPT',
        label: 'Ôn thi Tốt nghiệp THPT Toán 12 (Chuẩn BGD 2025)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Toán 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Toán 12 theo cấu trúc mới BGD (Kết nối tri thức): gồm 12 câu Trắc nghiệm nhiều lựa chọn (3.0 điểm) + 4 câu Đúng/Sai (4.0 điểm) + 6 câu Trả lời ngắn (3.0 điểm), tổng 10 điểm, thời gian 90 phút, phân hóa đầy đủ NB - TH - VD - VDC.',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Cấp Tỉnh (Toán 12 · 5 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 5,
        title: 'Đề luyện thi Học sinh giỏi Toán 12 Cấp Tỉnh',
        prompt:
          'Đề HSG Toán Cấp Tỉnh gồm 5 câu Tự luận (20 điểm): Câu 1 Hàm số & cực trị tham số; Câu 2 Phương trình - Hệ phương trình hoặc BĐT; Câu 3 Dãy số - Giới hạn - Phương trình hàm; Câu 4 Hình học không gian/giải tích; Câu 5 Tổ hợp - Xác suất hoặc Số học nâng cao.',
      },
      {
        label: 'Ôn thi Chuyên Toán (5 câu · 10đ)',
        level: 'Ôn thi Chuyên',
        totalPoints: 10,
        questionCount: 5,
        title: 'Đề luyện thi Chuyên Toán',
        prompt:
          'Đề Ôn thi Chuyên Toán thang 10 điểm gồm 5 câu Tự luận: Biến đổi đại số, Phương trình & Bất đẳng thức, Số học nghiệm nguyên, Hình học phẳng đường tròn (vẽ SVG), Tổ hợp suy luận.',
      },
    ],
  },

  'Vật lý': {
    id: 'Vật lý',
    label: 'Vật lý',
    shortLabel: 'Lý',
    group: 'stem',
    usesPythonCodeExecution: true,
    defaultStructureSummary:
      'Chuẩn 2018 (3 phần BGD 2025 hoặc 4 phần): 18 TNKQ (4.5đ) + 4 Đúng/Sai gắn thí nghiệm/đồ thị (4đ) + 6 Trả lời ngắn (1.5đ).',
    defaultTitle: 'Đề kiểm tra môn Vật lý',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Thí nghiệm & Đồ thị Vật lý)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Vật lý 12 (Kết nối tri thức), phạm vi Vật lý nhiệt & Khí lý tưởng / Từ trường.\n- Cấu trúc chuẩn BGD: 18 câu TNKQ (4.5đ) + 4 câu Đúng/Sai gắn thí nghiệm/đồ thị (4.0đ) + 6 câu Trả lời ngắn (1.5đ), 50 phút.\n- Chuẩn đơn vị SI, công thức LaTeX, cho dữ kiện thí nghiệm rõ ràng.',
    maxEssayImages: 5,
    badgeClassName: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    matrixPresets: [
      {
        id: 'ly-12-thpt',
        badge: 'Vật lý 12 • THPT',
        label: 'Ôn thi Tốt nghiệp THPT Vật lý 12 (18 TN + 4 Đ/S + 6 TLN)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Vật lý 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Vật lý 12 theo cấu trúc mới BGD (Kết nối tri thức, 50 phút, 10 điểm): gồm 18 câu TNKQ nhiều lựa chọn (4.5 điểm) + 4 câu Đúng/Sai gắn mô hình thí nghiệm/đồ thị thực tế (4.0 điểm) + 6 câu Trả lời ngắn tính toán số liệu SI (1.5 điểm). Nội dung: Vật lý nhiệt, Khí lý tưởng, Từ trường, Vật lý hạt nhân.',
      },
      {
        id: 'ly-11-ck1',
        badge: 'Vật lý 11 • Định kỳ',
        label: 'Đề kiểm tra định kỳ Vật lý 11 (Dao động & Sóng - 4 phần)',
        titleSuggestion: 'Đề kiểm tra cuối kỳ 1 môn Vật lý 11',
        prompt:
          'Đề kiểm tra định kỳ môn Vật lý 11 (Dao động điều hòa, Sóng cơ & Sóng âm, Giao thoa sóng), 45 phút, 10 điểm: 12 câu TNKQ (3.0 điểm) + 2 câu Đúng/Sai gắn đồ thị/thí nghiệm (2.0 điểm) + 4 câu Trả lời ngắn (2.0 điểm) + 2 câu Tự luận tính toán & giải thích hiện tượng (3.0 điểm).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Cấp Tỉnh Vật lý (5 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 5,
        title: 'Đề thi Học sinh giỏi Vật lý Cấp Tỉnh',
        prompt:
          'Đề HSG Vật lý Cấp Tỉnh gồm 5 câu Tự luận (20 điểm): Cơ học vật rắn/chuyển động ném, Nhiệt động lực học khí lý tưởng, Điện trường & Mạch điện không đổi, Cảm ứng điện từ, Quang hình / Dao động cơ.',
      },
    ],
  },

  'Hóa học': {
    id: 'Hóa học',
    label: 'Hóa học',
    shortLabel: 'Hóa',
    group: 'stem',
    usesPythonCodeExecution: true,
    defaultStructureSummary:
      'Chuẩn 2018: 18 TNKQ (4.5đ) + 4 Đúng/Sai gắn thí nghiệm/bảng số liệu/phản ứng (4đ) + 6 Trả lời ngắn (1.5đ); dùng chuẩn \\ce{...}.',
    defaultTitle: 'Đề kiểm tra môn Hóa học',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn danh pháp IUPAC & Phương trình \\ce{...}',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Hóa học 12 (Kết nối tri thức), Ester – Lipid – Carbohydrate – Amine.\n- Cấu trúc chuẩn BGD: 18 TNKQ (4.5đ) + 4 Đúng/Sai thí nghiệm thực hành (4.0đ) + 6 Trả lời ngắn tính mol/hiệu suất (1.5đ).\n- Dùng danh pháp IUPAC mới và phương trình hóa học chuẩn \\ce{...}.',
    maxEssayImages: 5,
    badgeClassName: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    matrixPresets: [
      {
        id: 'hoa-12-thpt',
        badge: 'Hóa học 12 • THPT',
        label: 'Ôn thi Tốt nghiệp THPT Hóa học 12 (18 TN + 4 Đ/S + 6 TLN)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Hóa học 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Hóa học 12 theo cấu trúc mới BGD (Kết nối tri thức, danh pháp IUPAC mới, 50 phút, 10 điểm): gồm 18 câu TNKQ (4.5 điểm) + 4 câu Đúng/Sai gắn thí nghiệm thực nghiệm/bảng số liệu (4.0 điểm) + 6 câu Trả lời ngắn tính toán khối lượng/hiệu suất/nồng độ/pH (1.5 điểm). Viết công thức hóa học bằng \\ce{...}.',
      },
      {
        id: 'hoa-11-dk',
        badge: 'Hóa học 11 • Định kỳ',
        label: 'Đề kiểm tra định kỳ Hóa học 11 (Cân bằng hóa học - 4 phần)',
        titleSuggestion: 'Đề kiểm tra cuối kỳ 1 môn Hóa học 11',
        prompt:
          'Đề kiểm tra định kỳ môn Hóa học 11 (Cân bằng hóa học, Nitrogen - Sulfur, Đại cương hóa hữu cơ), 45 phút, 10 điểm: 12 TNKQ (3.0đ) + 2 Đúng/Sai thực nghiệm (2.0đ) + 4 Trả lời ngắn (2.0đ) + 2 Tự luận viết & cân bằng phản ứng \\ce{...} kèm bài toán bảo toàn e/khối lượng (3.0đ).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Cấp Tỉnh Hóa học (5 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 5,
        title: 'Đề thi Học sinh giỏi Hóa học Cấp Tỉnh',
        prompt:
          'Đề HSG Hóa học Cấp Tỉnh gồm 5 câu Tự luận (20 điểm): Tốc độ phản ứng & Cân bằng hóa học nhiệt động, Điện hóa & Pin điện, Hóa vô cơ phức chất/kim loại chuyển tiếp, Tổng hợp hữu cơ & Cơ chế phản ứng, Thí nghiệm chuẩn độ & Xác định công thức phân tử.',
      },
    ],
  },

  'Sinh học': {
    id: 'Sinh học',
    label: 'Sinh học',
    shortLabel: 'Sinh',
    group: 'stem',
    usesPythonCodeExecution: true,
    defaultStructureSummary:
      'Chuẩn 2018: 18 TNKQ (4.5đ) + 4 Đúng/Sai thí nghiệm/di truyền/sinh thái (4đ) + 6 Trả lời ngắn tính xác suất/tần số alen (1.5đ).',
    defaultTitle: 'Đề kiểm tra môn Sinh học',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Thí nghiệm & Di truyền học)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Sinh học 12 (Kết nối tri thức), Cơ chế di truyền phân tử & Quy luật Mendel, Hoán vị gen.\n- Cấu trúc chuẩn BGD: 18 TNKQ + 4 Đúng/Sai phân tích thí nghiệm/phả hệ + 6 Trả lời ngắn tính tần số alen/tỷ lệ kiểu hình.',
    maxEssayImages: 5,
    badgeClassName: 'bg-green-50 text-green-700 border-green-200',
    matrixPresets: [
      {
        id: 'sinh-12-thpt',
        badge: 'Sinh học 12 • THPT',
        label: 'Ôn thi Tốt nghiệp THPT Sinh học 12 (18 TN + 4 Đ/S + 6 TLN)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Sinh học 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Sinh học 12 theo cấu trúc mới BGD (Kết nối tri thức, 50 phút, 10 điểm): gồm 18 câu TNKQ (4.5 điểm) + 4 câu Đúng/Sai gắn thí nghiệm sinh học/sơ đồ phả hệ/bảng số liệu quần thể (4.0 điểm) + 6 câu Trả lời ngắn tính số nucleotit/tần số hoán vị/xác suất di truyền (1.5 điểm).',
      },
      {
        id: 'sinh-10-dk',
        badge: 'Sinh học 10 • Định kỳ',
        label: 'Đề kiểm tra định kỳ Sinh học 10 (Tế bào & Vi sinh vật)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Sinh học 10',
        prompt:
          'Đề kiểm tra định kỳ Sinh học 10 (Cấu trúc tế bào, Chuyển hóa vật chất và năng lượng, Chu kỳ tế bào & Nguyên phân - Giảm phân), 45 phút: 12 TNKQ (3đ) + 2 Đúng/Sai (2đ) + 4 Trả lời ngắn (2đ) + 2 Tự luận (3đ).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Cấp Tỉnh Sinh học (6 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 6,
        title: 'Đề thi Học sinh giỏi Sinh học Cấp Tỉnh',
        prompt:
          'Đề HSG Sinh học Cấp Tỉnh gồm 6 câu Tự luận (20 điểm): Sinh học tế bào & Chuyển hóa năng lượng, Sinh lý thực vật/động vật, Di truyền phân tử & Điều hòa biểu hiện gen, Quy luật di truyền & Phả hệ, Di truyền quần thể & Tiến hóa, Sinh thái học.',
      },
    ],
  },

  'Tin học': {
    id: 'Tin học',
    label: 'Tin học',
    shortLabel: 'Tin',
    group: 'stem',
    usesPythonCodeExecution: true,
    defaultStructureSummary:
      'Chuẩn 2018: 24 TNKQ (6.0đ) + 4 Đúng/Sai phân tích mã Python/SQL/Mạng/Web (4.0đ) hoặc định kỳ có Tự luận thuật toán.',
    defaultTitle: 'Đề kiểm tra môn Tin học',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Python, SQL, CSDL, Mạng & AI)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Tin học 12 (Kết nối tri thức), Mạng máy tính, HTML/CSS và Cơ sở dữ liệu quan hệ SQL.\n- Cấu trúc chuẩn BGD: 24 TNKQ (6.0đ) + 4 Đúng/Sai đọc hiểu đoạn mã Python/HTML/SQL (4.0đ).',
    maxEssayImages: 5,
    badgeClassName: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    matrixPresets: [
      {
        id: 'tin-12-thpt',
        badge: 'Tin học 12 • THPT',
        label: 'Ôn thi Tốt nghiệp THPT Tin học 12 (24 TN + 4 Đ/S)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Tin học 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Tin học 12 theo cấu trúc mới BGD (Kết nối tri thức, 50 phút, 10 điểm): gồm 24 câu TNKQ (6.0 điểm) về Trí tuệ nhân tạo, Mạng máy tính, Đạo đức số, HTML/CSS và 4 câu Đúng/Sai (4.0 điểm) gắn đoạn mã HTML/CSS, truy vấn SQL, thuật toán Python.',
      },
      {
        id: 'tin-11-dk',
        badge: 'Tin học 11 • Định kỳ',
        label: 'Đề kiểm tra định kỳ Tin học 11 (Python & Thuật toán - có Tự luận)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Tin học 11',
        prompt:
          'Đề kiểm tra định kỳ Tin học 11 (Lập trình Python, Đệ quy, Sắp xếp & Tìm kiếm, CSDL quan hệ), 45 phút, 10 điểm: 14 TNKQ (3.5đ) + 2 Đúng/Sai đọc đoạn chương trình Python (2.0đ) + 2 Trả lời ngắn tìm kết quả output/độ phức tạp (1.5đ) + 1 Tự luận viết thuật toán Python/SQL (3.0đ).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Tin học (Lập trình thuật toán · 4 bài · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 4,
        title: 'Đề thi Học sinh giỏi Tin học Cấp Tỉnh',
        prompt:
          'Đề HSG Tin học Cấp Tỉnh gồm 4 bài toán lập trình thuật toán (20 điểm): Bài 1 Số học & Xử lý chuỗi (5đ); Bài 2 Tham lam / Hai con trỏ (5đ); Bài 3 Quy hoạch động (5đ); Bài 4 Đồ thị BFS/Dijkstra (5đ), kèm test mẫu và lời giải thuật toán chi tiết bằng Python/C++.',
      },
    ],
  },

  'Ngữ văn': {
    id: 'Ngữ văn',
    label: 'Ngữ văn',
    shortLabel: 'Văn',
    group: 'literature',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn 2018 (100% Tự luận 2 phần): Phần I Đọc hiểu ngữ liệu (4.0đ, câu 1–4) + Phần II Viết NLXH & NLVH (6.0đ) kèm Rubric chi tiết 0.25–0.5đ.',
    defaultTitle: 'Đề kiểm tra môn Ngữ văn',
    defaultDescription: 'Chương trình GDPT 2018 - Đọc hiểu ngữ liệu & Viết (Nghị luận XH/VH)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Ngữ văn 12 (Kết nối tri thức), cấu trúc 2 phần Tự luận 120 phút (10 điểm).\n- Phần I. Đọc hiểu (4.0 điểm): Tự chọn hoặc biên soạn 1 đoạn văn bản/bài thơ hay kèm 4–5 câu hỏi theo mức độ Nhận biết -> Thông hiểu -> Vận dụng.\n- Phần II. Viết (6.0 điểm): Câu 1 viết đoạn văn Nghị luận xã hội (2.0đ), Câu 2 viết bài văn Nghị luận văn học (4.0đ) kèm Hướng dẫn chấm từng ý 0.25đ - 0.5đ.',
    maxEssayImages: 5,
    badgeClassName: 'bg-rose-50 text-rose-700 border-rose-200',
    matrixPresets: [
      {
        id: 'van-12-thpt',
        badge: 'Ngữ văn 12 • THPT',
        label: 'Chuẩn BGD 2025 Ngữ văn 12 (Đọc hiểu 4đ + Viết NLXH 2đ & NLVH 4đ)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Ngữ văn 12',
        prompt:
          'Đề thi Tốt nghiệp THPT môn Ngữ văn 12 chuẩn mới BGD 2025 (100% Tự luận, 120 phút, 10 điểm):\n- Phần I. Đọc hiểu (4.0 điểm): Gồm 5 câu hỏi (Câu 1: 0.5đ NB, Câu 2: 0.5đ NB, Câu 3: 1.0đ TH, Câu 4: 1.0đ TH, Câu 5: 1.0đ VD) gắn chung MỘT ngữ liệu văn bản/đoạn thơ ngoài SGK giàu giá trị nhân văn (dùng shared_passage để chỉ hiển thị 1 lần phía trên).\n- Phần II. Viết (6.0 điểm): Câu 6 (2.0đ) Viết đoạn văn NLXH khoảng 200 chữ; Câu 7 (4.0đ) Viết bài văn NLVH phân tích/đánh giá tác phẩm văn học khoảng 600 chữ. Mỗi câu kèm Rubric biểu điểm chi tiết từng ý 0.25đ - 0.5đ.',
      },
      {
        id: 'van-10-11-dk',
        badge: 'Ngữ văn 10–11 • Định kỳ',
        label: 'Kiểm tra định kỳ Ngữ văn 90 phút (Đọc hiểu 4đ + Bài viết 6đ)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Ngữ văn',
        prompt:
          'Đề kiểm tra cuối kỳ môn Ngữ văn THPT (90 phút, 10 điểm, 100% Tự luận):\n- Phần I. Đọc hiểu (4.0 điểm): 4 câu hỏi (0.5đ + 1.0đ + 1.0đ + 1.5đ) gắn chung 1 đoạn ngữ liệu thơ/văn bản nghị luận.\n- Phần II. Viết (6.0 điểm): 1 bài văn nghị luận phân tích giá trị nội dung và nghệ thuật tác phẩm (6.0đ) kèm Hướng dẫn chấm chi tiết từng tiêu chí (Hình thức, Mở bài, Các luận điểm, Kết bài, Sáng tạo, Chính tả/Diễn đạt) chia nhỏ 0.25đ - 0.5đ.',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Ngữ văn Cấp Tỉnh (2 câu · 20đ: NLXH 8đ + NLVH 12đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 2,
        title: 'Đề thi Học sinh giỏi Ngữ văn Cấp Tỉnh',
        prompt:
          'Đề HSG Ngữ văn Cấp Tỉnh (180 phút, 20 điểm) gồm 2 câu Tự luận chuyên sâu: Câu 1 Nghị luận xã hội (8.0 điểm) về tư tưởng/lối sống thế hệ trẻ; Câu 2 Nghị luận văn học (12.0 điểm) bàn luận vấn đề lý luận văn học qua nhận định sâu sắc, kèm Hướng dẫn chấm Rubric chi tiết theo bố cục & từng luận điểm.',
      },
    ],
  },

  'Tiếng Anh': {
    id: 'Tiếng Anh',
    label: 'Tiếng Anh',
    shortLabel: 'Anh',
    group: 'english',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn BGD 2018: Phát âm/Trọng âm, Hoàn thành câu/đoạn văn, Sắp xếp hội thoại/lá thư, Đọc hiểu gắn ngữ liệu chung (shared_passage), Viết (nếu có).',
    defaultTitle: 'Đề kiểm tra môn Tiếng Anh',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Reading, Cloze, Arrangement & Writing)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Tiếng Anh 12 (Global Success), 50 phút.\n- Cấu trúc BGD 2025: 40 câu TNKQ gồm Hoàn thành thông báo/quảng cáo (Cloze shared_passage), Sắp xếp hội thoại/lá thư, Hoàn thành đoạn văn và 2 bài Đọc hiểu (mỗi bài 1 đoạn văn shared_passage chung cho 5–8 câu). Có thể thêm 1-2 câu Tự luận Viết đoạn văn.',
    maxEssayImages: 5,
    badgeClassName: 'bg-violet-50 text-violet-700 border-violet-200',
    matrixPresets: [
      {
        id: 'anh-12-thpt',
        badge: 'Tiếng Anh 12 • THPT',
        label: 'Chuẩn BGD 2025 Tiếng Anh 12 (40 TNKQ: Cloze, Sắp xếp, Đọc hiểu)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Tiếng Anh 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Tiếng Anh 12 chuẩn cấu trúc BGD 2025 (Global Success, 50 phút, 10 điểm = 40 câu TNKQ × 0.25đ): gồm Phát âm/Trọng âm & Ngữ pháp từ vựng cơ bản, Bài điền từ thông báo/tờ rơi (6 câu dùng chung 1 shared_passage), Sắp xếp đoạn hội thoại/lá thư (5 câu), Đọc điền khuyết đoạn văn (5 câu dùng chung 1 shared_passage), Bài Đọc hiểu 1 (8 câu dùng chung 1 shared_passage), Bài Đọc hiểu 2 (10 câu dùng chung 1 shared_passage).',
      },
      {
        id: 'anh-10-11-dk',
        badge: 'Tiếng Anh • Định kỳ',
        label: 'Kiểm tra định kỳ Tiếng Anh (32 TNKQ 8đ + 2 Tự luận Writing 2đ)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Tiếng Anh',
        prompt:
          'Đề kiểm tra định kỳ môn Tiếng Anh THPT (60 phút, 10 điểm): Phần Trắc nghiệm 32 câu (8.0 điểm: Phát âm với thẻ <u>...</u>, Trọng âm, Từ vựng-Ngữ pháp, 1 bài Cloze test 5 câu có shared_passage, 1 bài Đọc hiểu 5 câu có shared_passage, Sắp xếp câu/hội thoại) + Phần Tự luận Writing 2 câu (2.0 điểm: Viết lại câu & Viết đoạn văn 120–150 từ kèm Rubric 4 tiêu chí Task Achievement, Coherence, Lexical Resource, Grammar).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Tiếng Anh Cấp Tỉnh (Reading + Writing · 10đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 10,
        questionCount: 3,
        title: 'Đề thi Học sinh giỏi Tiếng Anh Cấp Tỉnh (Phần Viết)',
        prompt:
          'Đề HSG Tiếng Anh phần Tự luận (10 điểm, 3 câu): Sentence Transformation / Key Word Transformation, Graph/Table Description (150 words), Academic Discursive Essay (250 words), chấm chi tiết theo 4 tiêu chí Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.',
      },
    ],
  },

  'Lịch sử': {
    id: 'Lịch sử',
    label: 'Lịch sử',
    shortLabel: 'Sử',
    group: 'social',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn 2018: 24 TNKQ (6.0đ) + 4 Đúng/Sai gắn đoạn tư liệu lịch sử (4.0đ), hoặc kiểm tra định kỳ có thêm Tự luận phân tích sự kiện.',
    defaultTitle: 'Đề kiểm tra môn Lịch sử',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Tư liệu & Sự kiện lịch sử)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Lịch sử 12 (Kết nối tri thức), Thế giới trong và sau Chiến tranh lạnh & Công cuộc Đổi mới ở Việt Nam.\n- Cấu trúc BGD 2025: 24 câu TNKQ (6.0đ) + 4 câu Đúng/Sai gắn đoạn trích tư liệu lịch sử gốc (4.0đ). Có thể thêm câu Tự luận nêu ý nghĩa/bài học lịch sử.',
    maxEssayImages: 5,
    badgeClassName: 'bg-amber-50 text-amber-800 border-amber-200',
    matrixPresets: [
      {
        id: 'su-12-thpt',
        badge: 'Lịch sử 12 • THPT',
        label: 'Chuẩn BGD 2025 Lịch sử 12 (24 TNKQ + 4 Đ/S gắn tư liệu)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Lịch sử 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Lịch sử 12 chuẩn cấu trúc BGD 2025 (Kết nối tri thức, 50 phút, 10 điểm): gồm 24 câu TNKQ nhiều lựa chọn (6.0 điểm) và 4 câu Đúng/Sai (4.0 điểm) mỗi câu gắn một đoạn trích tư liệu lịch sử xác thực (sự kiện, hiệp định, nhân vật lịch sử) đánh giá đủ 4 mức độ NB-TH-VD-VDC.',
      },
      {
        id: 'su-11-dk',
        badge: 'Lịch sử • Định kỳ',
        label: 'Kiểm tra định kỳ Lịch sử (16 TNKQ + 2 Đ/S + 2 Tự luận 3đ)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Lịch sử',
        prompt:
          'Đề kiểm tra định kỳ môn Lịch sử THPT (45 phút, 10 điểm): 16 câu TNKQ (4.0 điểm) + 2 câu Đúng/Sai gắn tư liệu (2.0 điểm) + 2 câu Tự luận phân tích nguyên nhân, ý nghĩa lịch sử (4.0 điểm) kèm Rubric các ý chính/từ khóa cốt lõi.',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Lịch sử Cấp Tỉnh (5 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 5,
        title: 'Đề thi Học sinh giỏi Lịch sử Cấp Tỉnh',
        prompt:
          'Đề HSG Lịch sử Cấp Tỉnh gồm 5 câu Tự luận (20 điểm): So sánh/đánh giá các cuộc cách mạng cận đại, Tiến trình lịch sử Việt Nam, Vai trò lãnh đạo & bước ngoặt chiến lược, Ngoại giao Việt Nam, Bài học lịch sử vận dụng thực tiễn.',
      },
    ],
  },

  'Địa lý': {
    id: 'Địa lý',
    label: 'Địa lý',
    shortLabel: 'Địa',
    group: 'social',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn 2018: 18 TNKQ (4.5đ) + 4 Đúng/Sai bảng số liệu/biểu đồ (4.0đ) + 6 Trả lời ngắn tính toán địa lý (1.5đ), hoặc có Tự luận.',
    defaultTitle: 'Đề kiểm tra môn Địa lý',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Bảng số liệu & Tính toán Địa lý)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Địa lý 12 (Kết nối tri thức), Địa lý tự nhiên, Dân cư, Chuyển dịch cơ cấu kinh tế & Vùng kinh tế.\n- Cấu trúc BGD 2025: 18 TNKQ (4.5đ) + 4 Đúng/Sai gắn bảng số liệu thống kê ngang (4.0đ) + 6 Trả lời ngắn tính toán mật độ dân số/GDP/cân bằng ẩm/tốc độ tăng trưởng (1.5đ).',
    maxEssayImages: 5,
    badgeClassName: 'bg-teal-50 text-teal-800 border-teal-200',
    matrixPresets: [
      {
        id: 'dia-12-thpt',
        badge: 'Địa lý 12 • THPT',
        label: 'Chuẩn BGD 2025 Địa lý 12 (18 TN + 4 Đ/S số liệu + 6 TLN tính toán)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Địa lý 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Địa lý 12 chuẩn cấu trúc BGD 2025 (Kết nối tri thức, 50 phút, 10 điểm): gồm 18 câu TNKQ (4.5 điểm) + 4 câu Đúng/Sai (4.0 điểm) kèm bảng số liệu thống kê Markdown thực tế + 6 câu Trả lời ngắn (1.5 điểm) yêu cầu tính toán chỉ số địa lý (cân bằng ẩm, biên độ nhiệt, mật độ dân số, năng suất, tốc độ tăng trưởng, GDP bình quân) ghi rõ quy tắc làm tròn.',
      },
      {
        id: 'dia-11-dk',
        badge: 'Địa lý • Định kỳ',
        label: 'Kiểm tra định kỳ Địa lý (12 TN + 2 Đ/S + 4 TLN + 1 Tự luận)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Địa lý',
        prompt:
          'Đề kiểm tra định kỳ Địa lý THPT (45 phút, 10 điểm): 12 TNKQ (3.0đ) + 2 Đúng/Sai bảng số liệu (2.0đ) + 4 Trả lời ngắn tính toán địa lý (2.0đ) + 1 Tự luận nhận xét bảng số liệu và giải thích nguyên nhân (3.0đ).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Địa lý Cấp Tỉnh (5 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 5,
        title: 'Đề thi Học sinh giỏi Địa lý Cấp Tỉnh',
        prompt:
          'Đề HSG Địa lý Cấp Tỉnh gồm 5 câu Tự luận (20 điểm): Địa lý tự nhiên đại cương/khí hậu-địa hình Việt Nam, Dân cư & Lao động, Chuyển dịch cơ cấu ngành kinh tế, Phát triển bền vững các vùng kinh tế trọng điểm, Xử lý và nhận xét bảng số liệu.',
      },
    ],
  },

  'GDKT & PL': {
    id: 'GDKT & PL',
    label: 'GDKT & PL',
    shortLabel: 'GDKT&PL',
    group: 'social',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn 2018: 24 TNKQ (6.0đ) + 4 Đúng/Sai gắn tình huống kinh tế - pháp luật thực tiễn (4.0đ), hoặc định kỳ có Tự luận xử lý tình huống.',
    defaultTitle: 'Đề kiểm tra môn GDKT & PL',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (Tình huống Kinh tế & Pháp luật)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Giáo dục Kinh tế và Pháp luật 12 (Kết nối tri thức), Tăng trưởng kinh tế, Hội nhập, Quyền và nghĩa vụ công dân, Pháp luật lao động - dân sự.\n- Cấu trúc BGD 2025: 24 TNKQ (6.0đ) + 4 Đúng/Sai gắn tình huống thực tiễn (4.0đ). Có thể thêm Tự luận xử lý tình huống.',
    maxEssayImages: 5,
    badgeClassName: 'bg-orange-50 text-orange-800 border-orange-200',
    matrixPresets: [
      {
        id: 'gdktpl-12-thpt',
        badge: 'GDKT & PL 12 • THPT',
        label: 'Chuẩn BGD 2025 GDKT & PL 12 (24 TNKQ + 4 Đ/S tình huống)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn GDKT & PL 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Giáo dục Kinh tế và Pháp luật 12 chuẩn cấu trúc BGD 2025 (Kết nối tri thức, 50 phút, 10 điểm): gồm 24 câu TNKQ nhiều lựa chọn (6.0 điểm) + 4 câu Đúng/Sai (4.0 điểm) mỗi câu là một tình huống thực tiễn về tăng trưởng/phát triển kinh tế, bảo hiểm, an sinh, lập kế hoạch kinh doanh, quyền bình đẳng & pháp luật lao động - dân sự.',
      },
      {
        id: 'gdktpl-10-11-dk',
        badge: 'GDKT & PL • Định kỳ',
        label: 'Kiểm tra định kỳ GDKT & PL (16 TNKQ + 2 Đ/S + 2 Tự luận tình huống)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn GDKT & PL',
        prompt:
          'Đề kiểm tra định kỳ môn Giáo dục Kinh tế và Pháp luật (45 phút, 10 điểm): 16 câu TNKQ (4.0đ) + 2 câu Đúng/Sai tình huống (2.0đ) + 2 câu Tự luận xử lý tình huống kinh tế - pháp luật (4.0đ) kèm Rubric rõ ý chính & căn cứ pháp lý.',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG GDKT & PL Cấp Tỉnh (4 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 4,
        title: 'Đề thi Học sinh giỏi GDKT & PL Cấp Tỉnh',
        prompt:
          'Đề HSG môn GDKT & PL Cấp Tỉnh gồm 4 câu Tự luận tình huống phân hóa cao (20 điểm): Phân tích chính sách tài khóa/tiền tệ & thị trường, Xử lý tình huống quyền công dân & Hiến pháp, Pháp luật dân sự - hợp đồng lao động, Khởi nghiệp & Đạo đức kinh doanh.',
      },
    ],
  },

  'Công nghệ': {
    id: 'Công nghệ',
    label: 'Công nghệ',
    shortLabel: 'CN',
    group: 'stem',
    usesPythonCodeExecution: false,
    defaultStructureSummary:
      'Chuẩn 2018: 24 TNKQ (6.0đ) + 4 Đúng/Sai tình huống kĩ thuật – quy trình (4.0đ), hoặc định kỳ gồm TNKQ + Đúng/Sai + Tự luận.',
    defaultTitle: 'Đề kiểm tra môn Công nghệ',
    defaultDescription: 'Chương trình GDPT 2018 - Chuẩn Bộ GD&ĐT (SGK Kết nối tri thức)',
    placeholderPrompt:
      'Ví dụ:\n- Môn & lớp: Công nghệ 12 (Kết nối tri thức — Công nghệ Điện-Điện tử hoặc Lâm-Thủy sản).\n- Cấu trúc chuẩn BGD: 24 TNKQ (6.0đ) + 4 Đúng/Sai (4.0đ), hoặc kiểm tra định kỳ gồm 16 TNKQ + 2 Đúng/Sai + 2 Tự luận.',
    maxEssayImages: 5,
    badgeClassName: 'bg-sky-50 text-sky-800 border-sky-200',
    matrixPresets: [
      {
        id: 'cn-12-thpt',
        badge: 'Công nghệ 12 • THPT',
        label: 'Chuẩn BGD 2025 Công nghệ 12 (24 TNKQ + 4 Đ/S)',
        titleSuggestion: 'Đề thi thử Tốt nghiệp THPT môn Công nghệ 12',
        prompt:
          'Đề ôn thi Tốt nghiệp THPT môn Công nghệ 12 theo cấu trúc mới BGD (Kết nối tri thức, 50 phút, 10 điểm): gồm 24 câu TNKQ nhiều lựa chọn (6.0 điểm) + 4 câu Đúng/Sai gắn tình huống mạch điện, thiết kế kĩ thuật hoặc quy trình công nghệ (4.0 điểm).',
      },
      {
        id: 'cn-11-dk',
        badge: 'Công nghệ • Định kỳ',
        label: 'Kiểm tra định kỳ Công nghệ (16 TNKQ + 2 Đ/S + 2 Tự luận)',
        titleSuggestion: 'Đề kiểm tra định kỳ môn Công nghệ',
        prompt:
          'Đề kiểm tra định kỳ môn Công nghệ (Kết nối tri thức, 45 phút, 10 điểm): 16 câu TNKQ (4.0đ) + 2 câu Đúng/Sai (2.0đ) + 2 câu Tự luận thiết kế & phân tích quy trình kĩ thuật (4.0đ).',
      },
    ],
    hsgPresets: [
      {
        label: 'HSG Công nghệ Cấp Tỉnh (4 câu · 20đ)',
        level: 'HSG Cấp Tỉnh',
        totalPoints: 20,
        questionCount: 4,
        title: 'Đề thi Học sinh giỏi Công nghệ Cấp Tỉnh',
        prompt:
          'Đề HSG Công nghệ Cấp Tỉnh gồm 4 câu Tự luận (20 điểm): Bản vẽ & Thiết kế kĩ thuật, Mạch điện / Điện tử ứng dụng, Tự động hóa & Cảm biến, Quy trình sản xuất nông-lâm-ngư hoặc cơ khí chế tạo.',
      },
    ],
  },
};

export function normalizeExamSubject(
  rawSubject?: string | null,
  fallbackText?: string | null
): ExamSubject {
  const combinedRaw = `${rawSubject || ''}`.trim();
  if (combinedRaw) {
    const exact = EXAM_SUBJECTS_LIST.find(
      (s) => s.toLowerCase() === combinedRaw.toLowerCase()
    );
    if (exact) return exact;
  }

  const probe = `${rawSubject || ''} ${fallbackText || ''}`.toLowerCase();
  if (/(?:ngữ\s*văn|văn\s*học|môn\s*văn|nghị\s*luận|đọc\s*hiểu)/i.test(probe)) {
    return 'Ngữ văn';
  }
  if (/(?:tiếng\s*anh|anh\s*văn|english|global\s*success|ielts)/i.test(probe)) {
    return 'Tiếng Anh';
  }
  if (/(?:vật\s*l[ýíy]|dao\s*động|điện\s*xoay\s*chiều|nhiệt\s*động|từ\s*trường)/i.test(probe)) {
    return 'Vật lý';
  }
  if (/(?:h[óo]a\s*học|môn\s*h[óo]a|ester|amin|phản\s*ứng\s*o[x]i|hidrocacbon|\\ce\{)/i.test(probe)) {
    return 'Hóa học';
  }
  if (/(?:sinh\s*học|môn\s*sinh|di\s*truyền|alen|quần\s*thể|nucleotit)/i.test(probe)) {
    return 'Sinh học';
  }
  if (/(?:tin\s*học|môn\s*tin|python|sql|html|css|thuật\s*toán|cơ\s*sở\s*dữ\s*liệu)/i.test(probe)) {
    return 'Tin học';
  }
  if (/(?:lịch\s*sử|môn\s*sử|chiến\s*tranh\s*lạnh|kháng\s*chiến|cách\s*mạng)/i.test(probe)) {
    return 'Lịch sử';
  }
  if (/(?:địa\s*l[ýíy]|môn\s*địa|mật\s*độ\s*dân\s*số|vùng\s*kinh\s*tế|atlat)/i.test(probe)) {
    return 'Địa lý';
  }
  if (
    /(?:gdkt\s*&?\s*pl|kinh\s*tế\s*(?:và|&)\s*pháp\s*luật|giáo\s*dục\s*kinh\s*tế|pháp\s*luật)/i.test(
      probe
    )
  ) {
    return 'GDKT & PL';
  }
  if (
    /(?:công\s*nghệ|vẽ\s*k[ĩỹ]\s*thuật|thiết\s*kế\s*k[ĩỹ]\s*thuật|cơ\s*khí\s*động\s*lực|điện\s*-\s*điện\s*tử|mạch\s*điện\s*xoay\s*chiều|trồng\s*trọt|chăn\s*nuôi|lâm\s*nghiệp|thủy\s*sản)/i.test(
      probe
    )
  ) {
    return 'Công nghệ';
  }
  return 'Toán học';
}

export function getSubjectMetadata(
  subject?: string | null,
  fallbackText?: string | null
): SubjectMetadata {
  return SUBJECT_CONFIG[normalizeExamSubject(subject, fallbackText)];
}

export function subjectUsesPythonCodeExecution(
  subject?: string | null,
  fallbackText?: string | null
): boolean {
  return getSubjectMetadata(subject, fallbackText).usesPythonCodeExecution;
}

export function getDocxSectionHeadingForSubject(params: {
  subject?: string | null;
  part: QuestionPart;
  isPureEssay?: boolean;
}): string {
  const subj = normalizeExamSubject(params.subject);
  if (subj === 'Ngữ văn') {
    if (params.part === 'essay' && params.isPureEssay) {
      return 'ĐỀ BÀI (PHẦN I. ĐỌC HIỂU & PHẦN II. VIẾT)';
    }
  }
  if (params.part === 'multiple_choice') {
    return 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.';
  }
  if (params.part === 'true_false') {
    return 'PHẦN II. Câu trắc nghiệm đúng sai.';
  }
  if (params.part === 'short_answer') {
    return 'PHẦN III. Câu trắc nghiệm trả lời ngắn.';
  }
  return params.isPureEssay ? 'ĐỀ BÀI CHI TIẾT' : 'PHẦN IV. Tự luận.';
}
