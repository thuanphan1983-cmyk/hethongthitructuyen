# Hệ thống Kiểm tra & Chấm tự luận AI - Thầy Thuấn Phan

Ứng dụng web kiểm tra trực tuyến môn Toán xây dựng trên **Next.js App Router**, **Tailwind CSS**, **Lucide Icons**, **KaTeX**, kết nối **Supabase (Database + Storage)** và **Google Gemini API Free Tier (`@google/genai`, chuỗi fallback tự động `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`)**.

## Chức năng chính

1. **Quản lý lớp học & học sinh (`/admin/classes`)**:
   - Tạo lớp học (`11A2`, `12A10`, `12A14`, ...).
   - Nhập nhanh danh sách học sinh bằng cách dán trực tiếp từ Excel/Word hoặc tải file `.xlsx`/`.csv`.
   - Hỗ trợ mã truy cập nhanh hoặc dùng trực tiếp Lớp + Họ tên / Số báo danh.

2. **Tạo đề thi tự động từ PDF / Ảnh / Word (`/admin/exams/create`)**:
   - Đọc `.docx` (bằng `mammoth`), `.pdf`, `.jpg`, `.png`.
   - Gọi chuỗi Gemini Free Tier (`gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`) với `responseSchema` chuẩn JSON để bóc tách 4 phần (Trắc nghiệm 4 lựa chọn, Đúng/Sai, Trả lời ngắn, Tự luận), tự giải đáp án và chia thang điểm Rubric từng bước cho câu tự luận.
   - Xem trước & chỉnh sửa toàn bộ nội dung, công thức KaTeX, đáp án và Rubric trước khi lưu.

3. **Giao đề & cấu hình phòng thi (`/admin/exams/assign`)**:
   - Giao đề cho 1 hoặc nhiều lớp cùng lúc.
   - Cài đặt thời lượng thi, thời gian mở/đóng đề, đảo câu hỏi và đảo đáp án A, B, C, D.

4. **Phòng thi học sinh & nộp ảnh tự luận (`/exam/[examId]`)**:
   - Học sinh chọn Lớp -> chọn Tên/SBD để vào thi nhanh.
   - Đồng hồ đếm ngược, lưu nháp tự động và tự động thu bài khi hết giờ.
   - Chụp ảnh trực tiếp từ camera hoặc tải nhiều ảnh bài làm tự luận viết tay (nén ảnh phía client bằng Canvas trước khi upload lên Supabase Storage).

5. **Chấm tự động & xuất bảng điểm (`/admin/results/[examId]`)**:
   - Chấm tức thì Phần I, Phần II (thang Bộ GD&ĐT), Phần III.
   - Gửi ảnh tự luận + đề bài + Rubric sang Gemini Vision để chấm chi tiết từng bước và nhận xét lỗi sai.
   - Xem đối chiếu ảnh viết tay với nhận xét AI, cho phép giáo viên điều chỉnh lại điểm và xuất file Excel (`.xlsx`).

## Hướng dẫn cài đặt

1. Tạo project Supabase mới, mở **SQL Editor** và chạy toàn bộ nội dung file `schema.sql`.
2. Sao chép `.env.local.example` thành `.env.local` và điền 3 khóa:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
GEMINI_API_KEY=your-gemini-api-key
```

3. Cài đặt thư viện và khởi chạy:

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.
