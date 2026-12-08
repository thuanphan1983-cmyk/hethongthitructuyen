import { NextRequest, NextResponse } from 'next/server';
import type { Part } from '@google/genai';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import {
  attachDocxEmbeddedFigures,
  type DocxExtractedImage,
  extractDocxPartsFromBuffer,
} from '@/lib/docxParser';
import {
  parseExamWithGemini,
  solveMissingExamQuestionsBatchWithGemini,
  type MissingSolveTaskRef,
} from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import type {
  DocumentSourceHint,
  ExamParseMode,
  ExamSolveScope,
  ParsedExamData,
} from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

interface UploadManifestEntry {
  order: number;
  name: string;
  kind: 'image' | 'pdf' | 'docx';
  pageStart?: number;
  pageEnd?: number;
  docxIndex?: number;
}

function buildDocxLeadInstructions(
  fileName: string,
  subjectLabel: string,
  isFileAnswerPriority: boolean,
  solveScope: ExamSolveScope = 'essay_and_vdc',
  customInstruction = ''
): string[] {
  const isSelective = solveScope === 'essay_and_vdc';
  const hasCustom = Boolean(customInstruction.trim());
  return [
    isFileAnswerPriority
      ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ FILE GỐC] Phân tích đề thi ${subjectLabel} từ tài liệu Word (.docx) "${fileName}" và bảo toàn 100% nguyên văn câu hỏi, phương án, công thức LaTeX ($...$, $$...$$).`
      : hasCustom
      ? `[CHẾ ĐỘ 2 (THEO MÔ TẢ GIÁO VIÊN)] Phân tích đề thi ${subjectLabel} từ tài liệu Word (.docx) "${fileName}", giữ nguyên văn câu hỏi gốc và TUÂN THỦ 100% mô tả phạm vi giải bên dưới.`
      : isSelective
      ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC) - TN & ĐÚNG/SAI CHỈ CẦN ĐÁP ÁN, TLN & TỰ LUẬN GIẢI CHI TIẾT] Phân tích đề thi ${subjectLabel} từ tài liệu Word (.docx) "${fileName}", giữ nguyên văn câu hỏi gốc; Trắc nghiệm & Đúng/Sai CHỈ chốt đáp án đúng (để step_by_step_solution=""), Trả lời ngắn (TLN) & Tự luận giải chi tiết từng bước (lập Rubric Tự luận).`
      : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ] Phân tích đề thi ${subjectLabel} từ tài liệu Word (.docx) "${fileName}", giữ nguyên văn câu hỏi gốc và tự giải chi tiết toàn bộ đáp án.`,
    isFileAnswerPriority
      ? `Lưu ý 1 (Ưu tiên tuyệt đối đáp án sẵn trong file — KHÔNG tự giải lại câu đã có đáp án): Quét kỹ cuối đề xem có Bảng đáp án (1.A 2.B..., 1a-Đ 1b-S..., Trả lời ngắn, biểu điểm Tự luận) / Hướng dẫn giải chi tiết không, đồng thời kiểm tra dấu gạch chân <u>, in đậm <strong> và mục dấu hiệu màu/tô nền bên dưới. Khớp đúng question_number với từng câu hỏi, gán answer_source="file". Chỉ gán answer_source="missing" nếu câu hoàn toàn không có đáp án trong file.`
      : hasCustom
      ? `Lưu ý 1 (Theo yêu cầu mô tả riêng): "${customInstruction.trim()}". Các câu không yêu cầu giải chi tiết chỉ chốt đúng đáp án và để step_by_step_solution="".`
      : isSelective
      ? `Lưu ý 1 (Đáp án & Lời giải chuẩn): Trắc nghiệm nhiều lựa chọn & Đúng/Sai CHỈ cần chốt đúng đáp án và để step_by_step_solution=""; riêng Trả lời ngắn (short_answer) & Tự luận (essay) BẮT BUỘC giải chi tiết từng bước (TLN có step_by_step_solution, Tự luận có solution + rubric).`
      : `Lưu ý 1 (Tự giải & kiểm chứng): Giải chi tiết từng bước toàn bộ câu hỏi và lập Rubric tự luận (nếu đề có đánh dấu đáp án sẵn vẫn tham chiếu để đảm bảo khớp).`,
    `Lưu ý 2 (Bảo toàn 100% ảnh gốc & màu sắc từ XML/media Word): Trong HTML có các thẻ <img src="DOCX_IMG_k" /> nằm đúng vị trí từng câu hỏi. Nếu ảnh đó là công thức ngắn inline -> chuyển thành LaTeX $...$ và KHÔNG gán source_image_ref. Nếu ảnh đó là bảng biến thiên, bảng xét dấu, đồ thị hàm số, hình học, sơ đồ hoặc biểu đồ -> BẮT BUỘC điền source_image_ref="DOCX_IMG_k" cho câu đó (giữ nguyên màu sắc gốc, KHông vẽ lại SVG hay ASCII). Giữ nguyên HTML <table> có màu nền/màu chữ/colspan.`,
  ];
}

function buildPageTextHint(rawText: string | undefined): string {
  const cleaned = (rawText || '').trim();
  if (!cleaned) return '';
  const limited = cleaned.slice(0, 6000);
  return `\n[Lớp văn bản PDF trích xuất sẵn tại trang này — đối chiếu 100% cùng ảnh để KHÔNG BỎ SÓT chữ trước và SAU hình/biểu đồ (nhất là phần tiếp theo sau "như sau:"), số liệu và đáp án]:\n${limited}`;
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => null)) as {
        action?: string;
        geminiApiKey?: string;
        exam?: ParsedExamData;
        tasks?: MissingSolveTaskRef[];
        subject?: string;
        solveScope?: ExamSolveScope;
        customInstruction?: string;
      } | null;

      const formApiKey = typeof body?.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';
      const auth = await authenticateTeacherAiRequest(request, formApiKey);
      if (!auth.ok) {
        return auth.response;
      }

      if (body?.action === 'solve_missing_batch' && body.exam && Array.isArray(body.tasks)) {
        const solvedExam = await solveMissingExamQuestionsBatchWithGemini({
          exam: body.exam,
          tasks: body.tasks,
          subject: body.subject,
          solveScope: body.solveScope || 'essay_and_vdc',
          customInstruction: body.customInstruction,
          teacherId: auth.session.teacherId,
          apiKey: auth.clientApiKey,
          apiKeys: auth.clientApiKeys,
          allowSystemKeyFallback: true,
        });
        return NextResponse.json({ success: true, exam: solvedExam });
      }
      return NextResponse.json({ error: 'Yêu cầu JSON không hợp lệ.' }, { status: 400 });
    }

    const formData = await request.formData().catch(() => null);
    const rawKey = formData?.get('geminiApiKey');
    const formApiKey = typeof rawKey === 'string' ? rawKey.trim() : '';

    const auth = await authenticateTeacherAiRequest(request, formApiKey);
    if (!auth.ok) {
      return auth.response;
    }
    const clientApiKey = auth.clientApiKey;

    if (!formData) {
      return NextResponse.json(
        { error: 'Thiếu dữ liệu tải lên (multipart/form-data).' },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    const directFiles = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File);
    const pageFiles = formData
      .getAll('pages')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const docxFiles = formData
      .getAll('docxFiles')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const pageTexts = formData
      .getAll('pageTexts')
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''));
    const pageFigureHints = formData
      .getAll('pageFigureHints')
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''));
    const isTextOnlyMode =
      formData.get('textOnlyMode') === 'true' && pageTexts.some((t) => t.length > 0);
    const trailingAnswerKeyText =
      typeof formData.get('trailingAnswerKeyText') === 'string'
        ? String(formData.get('trailingAnswerKeyText')).trim()
        : '';
    const chunkLabel =
      typeof formData.get('chunkLabel') === 'string'
        ? String(formData.get('chunkLabel')).trim()
        : '';
    const examContextLabel =
      typeof formData.get('examContextLabel') === 'string'
        ? String(formData.get('examContextLabel')).trim().slice(0, 160)
        : '';
    const examHeadingHints =
      typeof formData.get('examHeadingHints') === 'string'
        ? String(formData.get('examHeadingHints')).trim().slice(0, 1200)
        : '';
    const knownExamLabels =
      typeof formData.get('knownExamLabels') === 'string'
        ? String(formData.get('knownExamLabels')).trim().slice(0, 600)
        : '';
    const isAnswerSectionPage = formData.get('isAnswerSectionPage') === 'true';
    const partContextHint =
      typeof formData.get('partContextHint') === 'string'
        ? String(formData.get('partContextHint')).trim().slice(0, 60)
        : '';
    const prevPageTailText =
      typeof formData.get('prevPageTailText') === 'string'
        ? String(formData.get('prevPageTailText')).trim().slice(0, 900)
        : '';
    const nextPageHeadText =
      typeof formData.get('nextPageHeadText') === 'string'
        ? String(formData.get('nextPageHeadText')).trim().slice(0, 900)
        : '';
    const preferredModelRaw =
      typeof formData.get('preferredModel') === 'string'
        ? String(formData.get('preferredModel')).trim().slice(0, 80)
        : '';
    const avoidModelsRaw = formData.get('avoidModels');
    let avoidModels: string[] = [];
    if (typeof avoidModelsRaw === 'string' && avoidModelsRaw.trim()) {
      try {
        const parsed = JSON.parse(avoidModelsRaw);
        if (Array.isArray(parsed)) {
          avoidModels = parsed
            .map((m) => String(m || '').trim())
            .filter(Boolean)
            .slice(0, 12);
        }
      } catch {
        avoidModels = avoidModelsRaw
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean)
          .slice(0, 12);
      }
    }
    const skipModelDiscovery = formData.get('skipModelDiscovery') === 'true';
    const rawKeyOffset = formData.get('keyOffset');
    const parsedKeyOffset =
      typeof rawKeyOffset === 'string' && rawKeyOffset.trim() !== ''
        ? Math.max(0, Math.floor(Number(rawKeyOffset) || 0))
        : 0;
    const rawManifest = formData.get('manifest');
    let manifestItems: UploadManifestEntry[] = [];
    if (typeof rawManifest === 'string' && rawManifest.trim()) {
      try {
        const parsed = JSON.parse(rawManifest) as UploadManifestEntry[];
        if (Array.isArray(parsed)) {
          manifestItems = parsed.filter(
            (m) => m && typeof m.name === 'string' && ['image', 'pdf', 'docx'].includes(m.kind)
          );
        }
      } catch {
        manifestItems = [];
      }
    }

    const customTitle = formData.get('title');
    const subject =
      typeof formData.get('subject') === 'string' ? String(formData.get('subject')).trim() : '';
    const subjectLabel = subject || 'THPT';
    const rawOriginalName =
      typeof formData.get('fileName') === 'string'
        ? String(formData.get('fileName')).trim()
        : '';
    const rawParseMode =
      typeof formData.get('parseMode') === 'string'
        ? String(formData.get('parseMode')).trim()
        : '';
    const parseMode: ExamParseMode =
      rawParseMode === 'extract_and_solve' ? 'extract_and_solve' : 'extract_with_answers';
    const rawSolveScope =
      typeof formData.get('solveScope') === 'string'
        ? String(formData.get('solveScope')).trim()
        : 'essay_and_vdc';
    const solveScope: ExamSolveScope =
      rawSolveScope === 'all' ? 'all' : 'essay_and_vdc';
    const isSelectiveSolve = solveScope === 'essay_and_vdc';
    const isFileAnswerPriority = parseMode === 'extract_with_answers';
    const rawDocHint =
      typeof formData.get('documentSourceHint') === 'string'
        ? String(formData.get('documentSourceHint')).trim()
        : 'auto';
    const documentSourceHint: DocumentSourceHint =
      rawDocHint === 'printed' || rawDocHint === 'handwritten' ? rawDocHint : 'auto';
    const skipMissingSolve = formData.get('skipMissingSolve') === 'true';
    const pureConvert = formData.get('pureConvert') === 'true';
    const customInstruction =
      typeof formData.get('customInstruction') === 'string'
        ? String(formData.get('customInstruction')).trim().slice(0, 1500)
        : '';

    if (
      manifestItems.length === 0 &&
      directFiles.length === 0 &&
      pageFiles.length === 0 &&
      !isTextOnlyMode &&
      !(file instanceof File)
    ) {
      return NextResponse.json(
        { error: 'Vui lòng tải lên tệp đề thi (.pdf, .jpg, .png hoặc .docx).' },
        { status: 400 }
      );
    }

    const fileName =
      (file instanceof File ? file.name : '') ||
      directFiles[0]?.name ||
      rawOriginalName ||
      manifestItems[0]?.name ||
      'de-thi';
    const ext = fileName.split('.').pop()?.toLowerCase() || '';

    const parts: Part[] = [];
    const titleHint =
      typeof customTitle === 'string' && customTitle.trim()
        ? customTitle.trim()
        : fileName.replace(/\.[^.]+$/, '');

    const docxImageMap = new Map<string, DocxExtractedImage>();
    let nextDocxImageIndex = 1;
    const processedFiles: string[] = [];
    const warnings: string[] = [];

    if (manifestItems.length > 0) {
      const chunkNote = chunkLabel ? ` — Đợt ${chunkLabel}` : '';
      parts.push({
        text: pureConvert
          ? `[CHUYỂN ĐỔI NGUYÊN BẢN SANG WORD — KHÔNG GIẢI${chunkNote}] Xử lý ${manifestItems.length} tệp/ảnh đính kèm của "${rawOriginalName || fileName}" theo đúng thứ tự từ Tệp #1 đến Tệp #${manifestItems.length}. BẮT BUỘC giữ nguyên 100% cấu trúc & bố cục đề gốc (đủ mọi phần multiple_choice, true_false, short_answer, essay, giữ nguyên tiêu đề từng phần vào part_headings và số thứ tự câu gốc), nếu file có nhiều mã đề / nhiều đề phải điền đúng "exam_label" và "exam_title" cho MỌI câu (kể cả từ Trang 1) theo đúng thứ tự xuất hiện của từng mã đề trong file gốc, bảo toàn nguyên văn câu hỏi, phương án A/B/C/D, ý a/b/c/d, bảng số liệu (Markdown |...| hoặc <table>) và công thức LaTeX ($...$, $$...$$). KHÔNG tự giải đề khi file gốc không có lời giải; TUYỆT ĐỐI NẾU file gốc ĐÃ CÓ phần đáp án hoặc lời giải chi tiết từng câu (đi kèm câu hỏi hoặc ở các trang cuối), PHẢI trích xuất NGUYÊN VĂN 100% toàn bộ lời giải chi tiết vào step_by_step_solution / solution và rubric (nếu có) với answer_source="file", tuyệt đối không cắt bỏ. Với tài liệu/đề in sẵn: đặt figure_handwritten=false để giữ 100% ảnh gốc qua figure_page (1..${Math.max(1, pageFiles.length)}) và khoanh figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) THẬT CHUẨN XÁC ôm trọn hình vẽ, đường nét, trục và chữ chú thích của chính câu đó.`
          : isFileAnswerPriority
          ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ NHIỀU TỆP/ẢNH GỐC THEO ĐÚNG THỨ TỰ${chunkNote}] Xử lý tổng hợp ${manifestItems.length} tệp/ảnh đính kèm của đề thi ${subjectLabel} ("${rawOriginalName || fileName}") theo đúng thứ tự từ Tệp #1 đến Tệp #${manifestItems.length}. Xuất ĐẦY ĐỦ 100% mọi câu hỏi xuất hiện trong các trang được gửi ở lượt này (đủ cả 4 phần nếu có), nếu tài liệu có nhiều mã đề / đề số thì giữ đúng "exam_label" và "exam_title" từng mã đề theo đúng thứ tự gốc, bảo toàn 100% nguyên văn câu hỏi, phương án A/B/C/D, ý a/b/c/d và công thức LaTeX ($...$, $$...$$). Quét kỹ bảng đáp án / hướng dẫn giải (kể cả trong mục tham chiếu trang cuối nếu được đính kèm) để khớp vào correct_answer / statements / step_by_step_solution với answer_source="file" (KHÔNG giải lại câu đã có đáp án sẵn; chỉ đặt "missing" nếu hoàn toàn khuyết đáp án). Với đề in sẵn (PDF/ảnh in/Word): đặt figure_handwritten=false để giữ 100% ảnh gốc qua figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) hoặc source_image_ref="DOCX_IMG_k". CHỈ khi là hình vẽ tay (nét bút tay/sketch): đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại hình chuẩn SGK (bảng số liệu trích Markdown với figure_page=0).`
          : isSelectiveSolve
          ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC) TỪ NHIỀU TỆP/ẢNH${chunkNote}] Đọc tổng hợp ${manifestItems.length} tệp/ảnh đính kèm của đề thi ${subjectLabel} ("${rawOriginalName || fileName}") theo đúng thứ tự. Xuất ĐẦY ĐỦ 100% mọi câu hỏi thuộc các trang lượt này (đủ mọi phần; nếu có nhiều mã đề phải tách đúng "exam_label" & "exam_title" từng mã đề theo đúng thứ tự gốc), bảo toàn nguyên văn & LaTeX; Trắc nghiệm & Đúng/Sai CHỈ chốt đáp án đúng (để step_by_step_solution=""); Trả lời ngắn (TLN) & Tự luận ("essay") BẮT BUỘC giải chi tiết từng bước (TLN có step_by_step_solution, Tự luận có solution + rubric). Với đề in sẵn: đặt figure_handwritten=false để giữ 100% ảnh gốc & màu sắc gốc (hình vẽ, đồ thị, BBT, bảng xét dấu, bảng có màu nền) qua figure_page (1..${Math.max(1, pageFiles.length)}) & figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) hoặc source_image_ref="DOCX_IMG_k". CHỈ khi là hình vẽ tay: đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại chuẩn SGK. Bảng trắng đen đơn thuần trích Markdown, bảng màu giữ nguyên ảnh cắt, cấm SVG/ASCII.`
          : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ TỪ NHIỀU TỆP/ẢNH THEO ĐÚNG THỨ TỰ${chunkNote}] Đọc tổng hợp ${manifestItems.length} tệp/ảnh đính kèm của đề thi ${subjectLabel} ("${rawOriginalName || fileName}") theo đúng thứ tự từ Tệp #1 đến Tệp #${manifestItems.length}. Xuất ĐẦY ĐỦ 100% mọi câu hỏi xuất hiện trong các trang được gửi ở lượt này (nếu tài liệu có nhiều mã đề / đề số phải điền đúng "exam_label" & "exam_title" theo đúng thứ tự gốc), bảo toàn nguyên văn đề bài & công thức LaTeX, tự giải chi tiết và kiểm chứng đáp án (lập Rubric Tự luận). Với đề in sẵn: đặt figure_handwritten=false để giữ 100% ảnh gốc qua figure_page (1..${Math.max(1, pageFiles.length)}) & figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) hoặc source_image_ref="DOCX_IMG_k". CHỈ khi là hình vẽ tay (nét bút tay/sketch): đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại thành hình chuẩn SGK. Bảng số liệu trích Markdown, cấm tự vẽ SVG/ASCII trong lượt này.`,
      });

      if (
        examContextLabel ||
        examHeadingHints ||
        isAnswerSectionPage ||
        knownExamLabels ||
        partContextHint ||
        prevPageTailText ||
        nextPageHeadText
      ) {
        parts.push({
          text: [
            examContextLabel
              ? `[NHÃN ĐỀ ĐANG DỞ — đề gần nhất ở trang trước là "${examContextLabel}". Nếu đầu trang này tiếp nối giữa chừng mà KHÔNG xuất hiện Mã đề / Đề số mới thì thuộc đề này; NẾU trên trang có in Mã đề / Đề số mới (hoặc bắt đầu Câu 1 mới), BẮT BUỘC ưu tiên dùng đúng Mã đề mới đó và KHÔNG giữ nhãn cũ.]`
              : '',
            partContextHint
              ? `[PHẦN MỤC ĐANG DỞ TỪ TRANG TRƯỚC]: Các câu ở đầu trang này (trước khi gặp tiêu đề PHẦN I/II/III/IV mới) đang thuộc mảng "${partContextHint}". BẮT BUỘC phân đúng chúng vào "${partContextHint}". Nếu trên trang này có các câu không ghi A/B/C/D hoặc không ghi a/b/c/d và đang nối tiếp sau "${partContextHint}", tuyệt đối không bỏ sót.`
              : '',
            prevPageTailText
              ? `[NGỮ CẢNH CUỐI TRANG TRƯỚC — CHỈ dùng để hiểu/nối phần đầu câu bị vắt từ trang trước sang đầu trang này, KHÔNG lặp lại câu đã trọn vẹn ở trang trước]:\n"""${prevPageTailText}"""`
              : '',
            nextPageHeadText
              ? `[NGỮ CẢNH ĐẦU TRANG SAU — dùng để biết câu cuối trang này có ý nối sang trang sau hay không]:\n"""${nextPageHeadText}"""`
              : '',
            knownExamLabels
              ? `[DANH SÁCH CÁC ĐỀ ĐÃ NHẬN DIỆN TỪ ĐẦU FILE]: ${knownExamLabels}`
              : '',
            examHeadingHints
              ? `[TIÊU ĐỀ TỪNG ĐỀ PHÁT HIỆN TỪ LỚP VĂN BẢN PDF — dùng để xác định ranh giới đề; y là vị trí dọc 0..1000 trên trang, câu nằm dưới tiêu đề nào (theo y) thì thuộc đề đó]:\n${examHeadingHints}`
              : '',
            isAnswerSectionPage
              ? `[CHÚ Ý — TRANG BẢNG ĐÁP ÁN / HƯỚNG DẪN GIẢI CHI TIẾT]: Nếu trang này CHỈ in đáp án hoặc lời giải (không in lại đề gốc đầy đủ 4 phương án A/B/C/D): điền đúng "exam_label" của đề được giải (VD: "ĐỀ SỐ 1"), đúng "question_number" và phần (multiple_choice / true_false / short_answer / essay), điền "answer_source"="file" cùng correct_answer / statements[].is_true, đặt prompt ngắn dạng "[ĐÁP ÁN] Câu <số>" (tuyệt đối KHÔNG bịa thêm câu hỏi mới). ĐẶC BIỆT: nếu trang có LỜI GIẢI CHI TIẾT từng câu (Ta có, bước biến đổi, công thức, giải Tự luận...), BẮT BUỘC chép NGUYÊN VĂN 100% toàn bộ lời giải chi tiết đó vào "step_by_step_solution" (TN/ĐS/TLN) hoặc "solution" + "rubric" nếu có (Tự luận) — KHÔNG được rút gọn hay bỏ qua.`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }

      for (const item of manifestItems) {
        if (item.kind === 'docx') {
          const docxFile =
            typeof item.docxIndex === 'number' ? docxFiles[item.docxIndex] : undefined;
          if (!docxFile) {
            warnings.push(`${item.name}: không tìm thấy dữ liệu tệp Word khi tải lên.`);
            continue;
          }
          try {
            const buffer = Buffer.from(await docxFile.arrayBuffer());
            if (buffer.length === 0) {
              warnings.push(`${item.name}: tệp Word bị rỗng.`);
              continue;
            }
            const extracted = await extractDocxPartsFromBuffer({
              buffer,
              fileName: item.name,
              startImageIndex: nextDocxImageIndex,
              leadInstructions: [
                `[Tệp #${item.order}: Tài liệu Word (.docx) "${item.name}"]`,
                ...buildDocxLeadInstructions(
                  item.name,
                  subjectLabel,
                  isFileAnswerPriority,
                  solveScope,
                  customInstruction
                ),
              ],
            });
            nextDocxImageIndex = extracted.nextImageIndex;
            extracted.docxImageMap.forEach((v, k) => docxImageMap.set(k, v));
            parts.push(...extracted.parts);
            processedFiles.push(item.name);
          } catch (docxErr) {
            warnings.push(
              `${item.name}: ${docxErr instanceof Error ? docxErr.message : 'không thể đọc tệp .docx.'}`
            );
          }
        } else if (isTextOnlyMode && pageFiles.length === 0) {
          const startIdx = Math.max(1, Number(item.pageStart) || 1);
          const endIdx = Math.max(startIdx, Number(item.pageEnd) || startIdx);
          const textSlice = pageTexts.slice(startIdx - 1, endIdx);
          if (textSlice.every((t) => !t)) {
            warnings.push(`${item.name}: không có nội dung văn bản hợp lệ.`);
            continue;
          }
          parts.push({
            text: `[Tệp #${item.order}: Văn bản PDF sạch "${item.name}" — Trang ${startIdx}..${startIdx + textSlice.length - 1} (KHÔNG có hình ảnh minh họa, giữ figure_page=0 và figure_bbox=[])]`,
          });
          for (let j = 0; j < textSlice.length; j += 1) {
            const globalPage = startIdx + j;
            const txt = textSlice[j];
            if (!txt) continue;
            parts.push({
              text: `[Trang ${globalPage} (từ "${item.name}") — Bóc tách trực tiếp từ văn bản PDF sạch]:\n${txt.slice(0, 7500)}`,
            });
          }
          processedFiles.push(item.name);
        } else {
          const startIdx = Math.max(1, Number(item.pageStart) || 1);
          const endIdx = Math.max(startIdx, Number(item.pageEnd) || startIdx);
          const slice = pageFiles.slice(startIdx - 1, endIdx);
          if (slice.length === 0) {
            warnings.push(`${item.name}: không có trang ảnh hợp lệ nào được nạp.`);
            continue;
          }
          parts.push({
            text: `[Tệp #${item.order}: ${item.kind === 'pdf' ? 'PDF' : 'Ảnh đề thi'} "${item.name}" — gồm Trang ${startIdx}..${startIdx + slice.length - 1}]`,
          });
          for (let j = 0; j < slice.length; j += 1) {
            const globalPage = startIdx + j;
            const pageFile = slice[j];
            const pageBuf = Buffer.from(await pageFile.arrayBuffer());
            const mimeType = pageFile.type || 'image/jpeg';
            const textHint = buildPageTextHint(pageTexts[globalPage - 1]);
            const figHint = pageFigureHints[globalPage - 1] || '';
            parts.push({
              text: `[Trang ${globalPage} (từ "${item.name}") — Hệ quy chiếu tọa độ riêng của trang ${globalPage}: 0..1000]${textHint}${figHint}`,
            });
            parts.push({
              inlineData: {
                data: pageBuf.toString('base64'),
                mimeType,
              },
            });
          }
          processedFiles.push(item.name);
        }
      }

      if (trailingAnswerKeyText && isFileAnswerPriority) {
        parts.push({
          text: `[THAM CHIẾU BẢNG ĐÁP ÁN / HƯỚNG DẪN CHẤM Ở TRANG CUỐI TÀI LIỆU — Nếu các câu hỏi trong đợt trang này có đáp án ở dưới đây, khớp thẳng vào correct_answer/statements với answer_source="file"]:\n${trailingAnswerKeyText.slice(0, 5200)}`,
        });
      }
    } else if (directFiles.length > 0) {
      parts.push({
        text: isFileAnswerPriority
          ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ NHIỀU TỆP] Đọc tổng hợp ${directFiles.length} tệp đề thi ${subjectLabel} theo đúng thứ tự từ Tệp #1 đến Tệp #${directFiles.length}, bảo toàn 100% nguyên văn câu hỏi & khớp đáp án sẵn (answer_source="file", chỉ đặt "missing" nếu hoàn toàn không có đáp án).`
          : isSelectiveSolve
          ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC) TỪ NHIỀU TỆP] Đọc tổng hợp ${directFiles.length} tệp đề thi ${subjectLabel} theo đúng thứ tự; Trắc nghiệm & Đúng/Sai CHỈ chốt đáp án đúng (để step_by_step_solution=""); Trả lời ngắn (TLN) & Tự luận ("essay") BẮT BUỘC giải chi tiết từng bước (kèm Rubric Tự luận).`
          : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ TỪ NHIỀU TỆP] Đọc tổng hợp ${directFiles.length} tệp đề thi ${subjectLabel} theo đúng thứ tự từ Tệp #1 đến Tệp #${directFiles.length}, bảo toàn nguyên văn câu hỏi và tự giải chi tiết toàn bộ.`,
      });
      let directPageSeq = 1;
      for (let idx = 0; idx < directFiles.length; idx += 1) {
        const dFile = directFiles[idx];
        const dName = dFile.name || `tep-${idx + 1}`;
        const dExt = dName.split('.').pop()?.toLowerCase() || '';
        const buf = Buffer.from(await dFile.arrayBuffer());
        if (buf.length === 0) {
          warnings.push(`${dName}: tệp bị rỗng.`);
          continue;
        }
        if (dExt === 'docx') {
          try {
            const extracted = await extractDocxPartsFromBuffer({
              buffer: buf,
              fileName: dName,
              startImageIndex: nextDocxImageIndex,
              leadInstructions: [
                `[Tệp #${idx + 1}: Tài liệu Word (.docx) "${dName}"]`,
                ...buildDocxLeadInstructions(
                  dName,
                  subjectLabel,
                  isFileAnswerPriority,
                  solveScope,
                  customInstruction
                ),
              ],
            });
            nextDocxImageIndex = extracted.nextImageIndex;
            extracted.docxImageMap.forEach((v, k) => docxImageMap.set(k, v));
            parts.push(...extracted.parts);
            processedFiles.push(dName);
          } catch (docxErr) {
            warnings.push(
              `${dName}: ${docxErr instanceof Error ? docxErr.message : 'lỗi đọc tệp Word.'}`
            );
          }
        } else if (dExt === 'pdf' || dFile.type === 'application/pdf') {
          parts.push({
            text: `[Tệp #${idx + 1}: PDF "${dName}" — Trang ${directPageSeq} trở đi]`,
          });
          parts.push({
            inlineData: {
              data: buf.toString('base64'),
              mimeType: 'application/pdf',
            },
          });
          directPageSeq += 1;
          processedFiles.push(dName);
        } else if (dExt in ALLOWED_IMAGE_MIME || dFile.type.startsWith('image/')) {
          const mimeType = ALLOWED_IMAGE_MIME[dExt] || dFile.type || 'image/jpeg';
          parts.push({
            text: `[Tệp #${idx + 1}: Ảnh "${dName}" — Trang ${directPageSeq} (hệ quy chiếu 0..1000)]`,
          });
          parts.push({
            inlineData: {
              data: buf.toString('base64'),
              mimeType,
            },
          });
          directPageSeq += 1;
          processedFiles.push(dName);
        } else {
          warnings.push(`${dName}: định dạng không được hỗ trợ.`);
        }
      }
    } else if (pageFiles.length > 0) {
      parts.push({
        text: pureConvert
          ? `[CHUYỂN ĐỔI NGUYÊN BẢN SANG WORD — KHÔNG GIẢI] Đọc toàn bộ ${pageFiles.length} trang tài liệu "${fileName}" theo thứ tự Trang 1..Trang ${pageFiles.length}. Bảo toàn 100% nguyên văn câu hỏi, phương án A/B/C/D, ý a/b/c/d, bảng số liệu (Markdown |...|) và công thức LaTeX ($...$, $$...$$). TUYỆT ĐỐI KHÔNG tự giải bài tập. Nếu câu hỏi có hình minh họa/đồ thị/bảng biến thiên gốc: đối chiếu gợi ý [VÙNG HÌNH PHÁT HIỆN SẴN...] và trả về figure_handwritten=false cùng figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) cắt chuẩn xác trọn vẹn hình gốc (bao gồm nhãn đỉnh, nhãn trục, mũi tên), tuyệt đối không dính chữ đề bài hay câu lân cận.`
          : isFileAnswerPriority
          ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ FILE GỐC] Đọc toàn bộ ${pageFiles.length} trang đề thi ${subjectLabel} "${fileName}" theo thứ tự Trang 1..Trang ${pageFiles.length}. Bảo toàn 100% nguyên văn câu hỏi, phương án A/B/C/D, ý a/b/c/d và công thức LaTeX ($...$, $$...$$). Quét toàn bộ bảng đáp án cuối đề (1.A 2.B..., 1a-Đ 1b-S..., Trả lời ngắn, Tự luận), hướng dẫn giải sẵn hoặc đáp án đánh dấu trực tiếp để khớp thẳng vào correct_answer / statements / step_by_step_solution với answer_source="file" (KHÔNG tự giải lại câu đã có đáp án; chỉ đặt answer_source="missing" nếu câu hoàn toàn không có đáp án trong file). Bảng số liệu trích thành bảng Markdown chuẩn (|...| xuống dòng từng hàng) trong prompt với figure_page=0, figure_bbox=[], figure_handwritten=false. Với đề in sẵn: đặt figure_handwritten=false và trả figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0..1000) giữ nguyên 100% ảnh gốc. CHỈ khi là hình vẽ tay (nét bút tay/sketch): đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại thành hình chuẩn SGK; cấm tự vẽ SVG/ASCII.`
          : isSelectiveSolve
          ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC)] Đọc toàn bộ ${pageFiles.length} trang đề thi ${subjectLabel} "${fileName}" theo thứ tự Trang 1..Trang ${pageFiles.length}. Bảo toàn 100% nguyên văn câu hỏi, số liệu và công thức LaTeX ($...$, $$...$$). Trắc nghiệm & Đúng/Sai CHỈ chốt đáp án đúng (để step_by_step_solution=""); Trả lời ngắn (TLN) & Tự luận ("essay") BẮT BUỘC giải chi tiết từng bước (TLN có step_by_step_solution, Tự luận có solution + rubric). Bảng số liệu trắng đen đơn giản trích Markdown với figure_page=0; bảng số liệu CÓ MÀU SẮC, bảng biến thiên, bảng xét dấu, đồ thị, hình minh họa in sẵn BẮT BUỘC đặt figure_handwritten=false cùng figure_page + figure_bbox=[ymin, xmin, ymax, xmax] giữ nguyên ảnh gốc và màu sắc gốc. CHỈ khi là hình vẽ tay: đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại hình chuẩn SGK. TUYỆT ĐỐI KHÔNG vẽ SVG hay ASCII trong lượt này.`
          : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ] Đọc toàn bộ ${pageFiles.length} trang đề thi ${subjectLabel} "${fileName}" theo thứ tự Trang 1..Trang ${pageFiles.length}. Bảo toàn 100% nguyên văn câu hỏi, số liệu và công thức LaTeX ($...$, $$...$$); tự giải chi tiết từng bước và kiểm chứng đáp án cho toàn bộ các câu (lập Rubric cho Tự luận). Nếu câu hỏi chỉ có BẢNG SỐ LIỆU, trích xuất đầy đủ thành bảng Markdown chuẩn trong prompt và đặt figure_page = 0, figure_bbox = [], figure_handwritten = false. Với hình in sẵn: đặt figure_handwritten=false cùng figure_page + figure_bbox=[ymin, xmin, ymax, xmax] giữ nguyên ảnh gốc. CHỈ khi là hình vẽ tay: đặt figure_handwritten=true kèm figure_page + figure_bbox để dựng lại hình chuẩn SGK. TUYỆT ĐỐI KHÔNG vẽ SVG hay ASCII trong lượt này.`,
      });

      for (let i = 0; i < pageFiles.length; i += 1) {
        const pageFile = pageFiles[i];
        const pageBuf = Buffer.from(await pageFile.arrayBuffer());
        const mimeType = pageFile.type || 'image/jpeg';
        const textHint = buildPageTextHint(pageTexts[i]);
        parts.push({
          text: `[Trang ${i + 1} — Hệ quy chiếu tọa độ riêng của trang ${i + 1}: 0..1000]${textHint}`,
        });
        parts.push({
          inlineData: {
            data: pageBuf.toString('base64'),
            mimeType,
          },
        });
      }
      if (trailingAnswerKeyText && isFileAnswerPriority) {
        parts.push({
          text: `[THAM CHIẾU BẢNG ĐÁP ÁN / HƯỚNG DẪN CHẤM Ở TRANG CUỐI TÀI LIỆU]:\n${trailingAnswerKeyText.slice(0, 3200)}`,
        });
      }
      processedFiles.push(fileName);
    } else if (ext === 'docx' && file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
      }

      const extracted = await extractDocxPartsFromBuffer({
        buffer,
        fileName,
        leadInstructions: buildDocxLeadInstructions(
          fileName,
          subjectLabel,
          isFileAnswerPriority,
          solveScope,
          customInstruction
        ),
      });
      extracted.docxImageMap.forEach((v, k) => docxImageMap.set(k, v));
      parts.push(...extracted.parts);
      processedFiles.push(fileName);
    } else if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.length === 0) {
        return NextResponse.json({ error: 'Tệp tải lên bị rỗng.' }, { status: 400 });
      }

      if (ext === 'pdf' || file.type === 'application/pdf') {
        parts.push({
          text: pureConvert
            ? `[CHUYỂN ĐỔI NGUYÊN BẢN SANG WORD — KHÔNG GIẢI] Đọc toàn bộ các trang file PDF "${fileName}", bảo toàn 100% nguyên văn câu hỏi, công thức LaTeX ($...$, $$...$$) và bảng số liệu (Markdown |...| với figure_page=0). KHÔNG tự giải đề. Giữ nguyên 100% hình ảnh minh họa gốc bằng figure_handwritten=false cùng figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0–1000) chuẩn xác, trọn vẹn hình và không dính chữ ngoài hình.`
            : isFileAnswerPriority
            ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ FILE GỐC] Đọc toàn bộ các trang file PDF "${fileName}", bảo toàn 100% nguyên văn câu hỏi & bảng số liệu (Markdown |...| với figure_page=0, figure_bbox=[]), quét bảng đáp án / hướng dẫn giải cuối file để khớp thẳng answer_source="file" mà KHÔNG tự giải lại (chỉ gán "missing" cho câu khuyết đáp án). Đề in sẵn đặt figure_handwritten=false để giữ 100% ảnh gốc qua figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0–1000); chỉ đặt figure_handwritten=true nếu gặp hình vẽ tay (sketch) cần dựng lại chuẩn SGK; cấm tự vẽ SVG/ASCII.`
            : isSelectiveSolve
            ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC)] Đọc toàn bộ các trang file PDF đề thi ${subjectLabel} "${fileName}", bảo toàn nguyên văn từng câu hỏi theo 4 phần; Trắc nghiệm & Đúng/Sai CHỈ chốt đúng đáp án và để step_by_step_solution=""; Trả lời ngắn (TLN) & Tự luận ("essay") BẮT BUỘC giải chi tiết từng bước (kèm Rubric Tự luận). Bảng số liệu trắng đen đơn giản trích Markdown với figure_page=0, figure_bbox=[]; bảng số liệu CÓ MÀU SẮC, bảng biến thiên, bảng xét dấu, đồ thị, hình vẽ in sẵn đặt figure_handwritten=false giữ nguyên ảnh & màu sắc gốc qua figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0–1000); chỉ đặt figure_handwritten=true nếu gặp hình vẽ tay để dựng lại chuẩn SGK.`
            : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ] Hãy đọc toàn bộ các trang của file PDF đề thi ${subjectLabel} "${fileName}", bảo toàn nguyên văn từng câu hỏi theo 4 phần, tự giải đáp án và lập Rubric cho phần tự luận. Nếu câu hỏi chỉ có bảng số liệu thống kê/tần số/giá trị, trích xuất thành bảng Markdown chuẩn (mỗi hàng 1 dòng |...|) trong prompt và ĐẶT figure_page=0, figure_bbox=[], figure_handwritten=false. Đề in sẵn đặt figure_handwritten=false giữ nguyên ảnh gốc qua figure_page + figure_bbox=[ymin, xmin, ymax, xmax] (0–1000); chỉ đặt figure_handwritten=true nếu gặp hình vẽ tay để dựng lại chuẩn SGK.`,
        });
        parts.push({
          inlineData: {
            data: buffer.toString('base64'),
            mimeType: 'application/pdf',
          },
        });
        processedFiles.push(fileName);
      } else if (ext in ALLOWED_IMAGE_MIME || file.type.startsWith('image/')) {
        const mimeType = ALLOWED_IMAGE_MIME[ext] || file.type || 'image/jpeg';
        parts.push({
          text: pureConvert
            ? `[CHUYỂN ĐỔI NGUYÊN BẢN SANG WORD — KHÔNG GIẢI] Đọc toàn bộ nội dung từ hình ảnh "${fileName}" (Trang 1), bảo toàn 100% nguyên văn câu hỏi, bảng số liệu (Markdown |...| với figure_page=0) và công thức LaTeX ($...$, $$...$$). KHÔNG tự giải đề. Nếu có hình minh họa/đồ thị/BBT gốc: đặt figure_handwritten=false kèm figure_page=1, figure_bbox=[ymin, xmin, ymax, xmax] (0–1000) cắt chuẩn xác trọn vẹn hình gốc.`
            : isFileAnswerPriority
            ? `[CHẾ ĐỘ 1 - LẤY ĐÁP ÁN TỪ FILE GỐC] Đọc đề thi ${subjectLabel} từ hình ảnh "${fileName}" (Trang 1), bảo toàn 100% nguyên văn câu hỏi, lấy đúng đáp án có sẵn trong ảnh nếu có (answer_source="file") mà không tự giải lại (chỉ gán "missing" nếu không có đáp án). Bảng số liệu trích sang Markdown với figure_page=0, figure_bbox=[]. Nếu hình in sẵn: đặt figure_handwritten=false và trả figure_page=1, figure_bbox=[ymin, xmin, ymax, xmax] (0–1000) giữ nguyên ảnh gốc. Nếu là hình vẽ tay (nét bút tay/sketch): đặt figure_handwritten=true kèm figure_page=1, figure_bbox để dựng lại thành hình chuẩn SGK; cấm SVG/ASCII.`
            : isSelectiveSolve
            ? `[CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC)] Đọc nội dung đề thi ${subjectLabel} từ hình ảnh "${fileName}" (Trang 1), bảo toàn nguyên văn các câu hỏi; Trắc nghiệm & Đúng/Sai CHỈ chốt đúng đáp án và để step_by_step_solution=""; Trả lời ngắn (TLN) & Tự luận ("essay") BẮT BUỘC giải chi tiết từng bước (kèm Rubric Tự luận). Bảng trắng đen đơn giản trích Markdown với figure_page=0, figure_bbox=[]; bảng có màu sắc, BBT, bảng xét dấu, đồ thị, hình in sẵn đặt figure_handwritten=false cùng figure_page=1, figure_bbox=[ymin, xmin, ymax, xmax] giữ nguyên ảnh & màu sắc gốc; với hình vẽ tay: đặt figure_handwritten=true cùng figure_page=1, figure_bbox để dựng lại hình chuẩn SGK.`
            : `[CHẾ ĐỘ 2 - TỰ GIẢI TOÀN BỘ] Hãy đọc nội dung đề thi ${subjectLabel} từ hình ảnh "${fileName}" (Trang 1), bảo toàn nguyên văn các câu hỏi theo 4 phần, tự giải đáp án đúng và lập Rubric cho phần tự luận. Nếu câu hỏi chỉ có bảng số liệu thống kê/tần số/giá trị, trích xuất thành bảng Markdown chuẩn (mỗi hàng 1 dòng |...|) trong prompt và ĐẶT figure_page=0, figure_bbox=[] (không cắt ảnh bảng). Với hình in sẵn: đặt figure_handwritten=false cùng figure_page=1, figure_bbox=[ymin, xmin, ymax, xmax] giữ nguyên ảnh gốc; với hình vẽ tay: đặt figure_handwritten=true cùng figure_page=1, figure_bbox để dựng lại hình chuẩn SGK.`,
        });
        parts.push({
          inlineData: {
            data: buffer.toString('base64'),
            mimeType,
          },
        });
        processedFiles.push(fileName);
      } else {
        return NextResponse.json(
          {
            error:
              'Định dạng file chưa hỗ trợ. Vui lòng dùng .pdf, .jpg, .jpeg, .png, .webp hoặc .docx.',
          },
          { status: 400 }
        );
      }
    }

    if (processedFiles.length === 0) {
      return NextResponse.json(
        {
          error:
            warnings.length > 0
              ? `Không có tệp hợp lệ nào để phân tích (${warnings.join('; ')}).`
              : 'Không có nội dung tệp hợp lệ để phân tích.',
        },
        { status: 400 }
      );
    }

    if (customInstruction && processedFiles.length > 0) {
      parts.push({
        text: `[YÊU CẦU MÔ TẢ RIÊNG TỪ GIÁO VIÊN KHI TẢI FILE — BẮT BUỘC TUÂN THỦ 100%]: ${customInstruction}`,
      });
    }

    const modelFailureKinds = new Map<string, string>();
    const rawParsedExam = await parseExamWithGemini({
      parts,
      fallbackTitle: titleHint,
      subject: subject || undefined,
      teacherId: auth.session.teacherId,
      apiKey: clientApiKey,
      apiKeys: auth.clientApiKeys,
      parseMode,
      solveScope,
      documentSourceHint,
      skipMissingSolve: pureConvert || skipMissingSolve,
      pureConvert,
      customInstruction: customInstruction || undefined,
      preferredModel: preferredModelRaw || undefined,
      avoidModels,
      skipAutoDiscovery: skipModelDiscovery,
      keyOffset: parsedKeyOffset,
      onModelFailures: (failures) => {
        for (const f of failures) {
          if (f?.model) {
            modelFailureKinds.set(f.model, f.kind || 'rate_limit');
          }
        }
      },
    });

    const parsedExam = await attachDocxEmbeddedFigures(
      rawParsedExam,
      docxImageMap,
      titleHint
    );

    const usedModel = rawParsedExam.model_used || 'gemini-2.5-flash';
    const rateLimitedModels = Array.from(modelFailureKinds.keys()).filter(
      (m) => m && m !== usedModel
    );
    const rateLimitedModelDetails = Array.from(modelFailureKinds.entries())
      .filter(([m]) => m && m !== usedModel)
      .map(([model, kind]) => ({ model, kind }));

    return NextResponse.json({
      success: true,
      exam: parsedExam,
      parseMode,
      modelUsed: usedModel,
      ...(rateLimitedModels.length > 0 ? { rateLimitedModels } : {}),
      ...(rateLimitedModelDetails.length > 0 ? { rateLimitedModelDetails } : {}),
      skippedDeepSolve: Boolean(parsedExam.skipped_deep_solve),
      processedFiles,
      ...(warnings.length > 0 ? { warnings } : {}),
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/parse-exam:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi xử lý AI khi phân tích đề thi.'
    );
    return NextResponse.json(body, { status });
  }
}
