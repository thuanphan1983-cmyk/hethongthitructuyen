import { NextRequest, NextResponse } from 'next/server';
import mammoth from 'mammoth';
import type { Part } from '@google/genai';
import { authenticateTeacherAiRequest } from '@/lib/aiRouteAuth';
import {
  ExamBundleSectionSpec,
  ExamMatrixPartKey,
  GeminiApiError,
  generateAndAuditMatrixBatchWithGemini,
  generateAndAuditSingleMatrixQuestionWithGemini,
  generateExamBundleFromMatrixWithGemini,
  generateExamFromMatrixWithGemini,
  generateExamSectionFromMatrixWithGemini,
  type MatrixBatchSlotInput,
  normalizeCognitiveLevel,
  planExamMatrixWithGemini,
  regenerateSingleQuestionFromMatrixWithGemini,
} from '@/lib/gemini';
import { buildGeminiErrorPayload } from '@/lib/geminiError';
import type { CognitiveLevel } from '@/lib/types';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const SUPPORTED_DOCX_MATRIX_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const VALID_PART_KEYS = new Set<ExamMatrixPartKey>([
  'multiple_choice',
  'true_false',
  'short_answer',
  'essay',
]);

function deriveFallbackTitle(promptText: string, matrixFileName: string): string {
  if (promptText.trim()) {
    const firstLine = promptText.trim().split(/\r?\n/)[0].trim();
    const cleaned = firstLine.replace(/^[-*#>\s]+/, '').slice(0, 90).trim();
    if (cleaned.length >= 6) {
      return cleaned;
    }
  }
  if (matrixFileName) {
    return matrixFileName.replace(/\.[^.]+$/, '');
  }
  return 'Đề kiểm tra Toán theo Ma trận BGD';
}

async function buildMatrixFileParts(params: {
  matrixFile: File | null;
  matrixPages: File[];
}): Promise<{ parts: Part[]; extractedMatrixText: string }> {
  const parts: Part[] = [];
  let extractedMatrixText = '';
  const { matrixFile, matrixPages } = params;
  const matrixFileName = matrixFile?.name || '';

  if (matrixPages.length > 0) {
    parts.push({
      text: `Đính kèm ${matrixPages.length} trang ảnh bảng Ma trận / Bản đặc tả (${matrixFileName || 'ma-tran.pdf'}): hãy đọc đầy đủ mọi hàng, cột, chủ đề, số câu và tỷ lệ NB–TH–VD–VDC.`,
    });
    for (let i = 0; i < matrixPages.length; i += 1) {
      const pageBuf = Buffer.from(await matrixPages[i].arrayBuffer());
      if (pageBuf.length === 0) continue;
      parts.push({ text: `[Trang Ma trận ${i + 1}]` });
      parts.push({
        inlineData: {
          data: pageBuf.toString('base64'),
          mimeType: matrixPages[i].type || 'image/jpeg',
        },
      });
    }
    return { parts, extractedMatrixText };
  }

  if (!matrixFile) {
    return { parts, extractedMatrixText };
  }

  const ext = matrixFile.name.split('.').pop()?.toLowerCase() || '';
  const buffer = Buffer.from(await matrixFile.arrayBuffer());
  if (buffer.length === 0) {
    throw new GeminiApiError('Tệp ma trận tải lên bị rỗng.', 400);
  }

  if (ext === 'docx') {
    const embeddedMatrixImages: Array<{ base64: string; mimeType: string; index: number }> = [];
    const htmlResult = await mammoth.convertToHtml(
      { buffer },
      {
        styleMap: ['u => u'],
        convertImage: mammoth.images.imgElement(async (image) => {
          const rawMime = (image.contentType || '').toLowerCase().trim();
          if (
            embeddedMatrixImages.length < 10 &&
            SUPPORTED_DOCX_MATRIX_IMAGE_MIME.has(rawMime)
          ) {
            const idx = embeddedMatrixImages.length + 1;
            const base64 = await image.readAsBase64String();
            embeddedMatrixImages.push({
              base64,
              mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
              index: idx,
            });
            return { src: `MATRIX_IMG_${idx}`, alt: `MATRIX_IMG_${idx}` };
          }
          return { src: '', alt: '' };
        }),
      }
    );

    const htmlContent = (htmlResult.value || '').trim();
    if (!htmlContent && embeddedMatrixImages.length === 0) {
      throw new GeminiApiError(
        'Không đọc được nội dung văn bản hoặc bảng ma trận từ tệp .docx.',
        400
      );
    }

    extractedMatrixText = htmlContent.slice(0, 24_000);
    parts.push({
      text: `--- NỘI DUNG FILE MA TRẬN WORD (${matrixFile.name}) — giữ nguyên thẻ <table>, colspan, rowspan ---\n${htmlContent}`,
    });
    for (const img of embeddedMatrixImages) {
      if (!img.base64 || !img.base64.trim()) continue;
      parts.push({ text: `[Ảnh đính kèm trong file Ma trận #${img.index}]` });
      parts.push({
        inlineData: {
          data: img.base64,
          mimeType: img.mimeType,
        },
      });
    }
    return { parts, extractedMatrixText };
  }

  if (ext === 'pdf' || matrixFile.type === 'application/pdf') {
    parts.push({
      text: `Đọc kỹ toàn bộ nội dung bảng Ma trận / Bản đặc tả trong tệp PDF "${matrixFile.name}" dưới đây để lấy chính xác số câu, chủ đề, mức độ tư duy và điểm số.`,
    });
    parts.push({
      inlineData: {
        data: buffer.toString('base64'),
        mimeType: 'application/pdf',
      },
    });
    return { parts, extractedMatrixText };
  }

  if (ext in IMAGE_MIME_BY_EXT || matrixFile.type.startsWith('image/')) {
    const mimeType = IMAGE_MIME_BY_EXT[ext] || matrixFile.type || 'image/jpeg';
    parts.push({
      text: `Đọc kỹ bảng Ma trận / Bản đặc tả trong hình ảnh "${matrixFile.name}" dưới đây.`,
    });
    parts.push({
      inlineData: {
        data: buffer.toString('base64'),
        mimeType,
      },
    });
    return { parts, extractedMatrixText };
  }

  if (['txt', 'md', 'csv'].includes(ext) || matrixFile.type.startsWith('text/')) {
    const plain = buffer.toString('utf8');
    extractedMatrixText = plain.slice(0, 24_000);
    parts.push({
      text: `--- NỘI DUNG TỆP MA TRẬN (${matrixFile.name}) ---\n${plain}`,
    });
    return { parts, extractedMatrixText };
  }

  throw new GeminiApiError(
    'Định dạng file ma trận chưa hỗ trợ. Vui lòng dùng .docx, .pdf, ảnh (.jpg/.png/.webp) hoặc .txt/.csv.',
    400
  );
}

export async function POST(request: NextRequest) {
  try {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    let mode = '';
    let promptText = '';
    let customTitle = '';
    let subject = '';
    let bodyApiKey = '';
    let matrixFile: File | null = null;
    let matrixPages: File[] = [];

    // Tham số cho mode === 'section' hoặc 'question_pipeline'
    let sectionPart: ExamMatrixPartKey = 'multiple_choice';
    let sectionCount = 0;
    let startQuestionNumber = 1;
    let totalInSection: number | undefined = undefined;
    let pointsPerQuestion = 0.25;
    let examTitle = '';
    let examDescription = '';
    let matrixSummary = '';
    let sectionInstruction = '';
    let extractedMatrixText = '';
    let avoidTopics: string[] = [];
    let levelSlots: CognitiveLevel[] | undefined = undefined;
    let bundleSections: ExamBundleSectionSpec[] = [];
    let currentQuestionPrompt = '';
    let matrixContext = '';
    let questionNumber = 1;
    let singlePoints = 0.25;
    let slotCode = '';
    let cognitiveLevel: CognitiveLevel = 'TH';
    let chapterName = '';
    let unitName = '';
    let yccd = '';
    let tfLevelBreakdown = '';
    let sharedPassageInstruction: 'create' | 'reuse' | undefined = undefined;
    let existingSharedPassage: { id: string; title?: string; text: string } | undefined = undefined;
    let batchSlots: MatrixBatchSlotInput[] = [];
    let resumeNow = false;
    let auditMode: 'code_fast' | 'blind_ai' = 'code_fast';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      mode = typeof formData.get('mode') === 'string' ? String(formData.get('mode')).trim() : '';
      promptText =
        typeof formData.get('promptText') === 'string'
          ? String(formData.get('promptText')).trim()
          : '';
      customTitle =
        typeof formData.get('title') === 'string'
          ? String(formData.get('title')).trim()
          : '';
      subject =
        typeof formData.get('subject') === 'string'
          ? String(formData.get('subject')).trim()
          : '';
      bodyApiKey =
        typeof formData.get('geminiApiKey') === 'string'
          ? String(formData.get('geminiApiKey')).trim()
          : '';
      const rawFile = formData.get('matrixFile');
      if (rawFile instanceof File && rawFile.size > 0) {
        matrixFile = rawFile;
      }
      matrixPages = formData
        .getAll('matrixPages')
        .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        mode?: string;
        promptText?: string;
        title?: string;
        subject?: string;
        geminiApiKey?: string;
        part?: ExamMatrixPartKey;
        count?: number;
        startQuestionNumber?: number;
        totalInSection?: number;
        pointsPerQuestion?: number;
        questionNumber?: number;
        points?: number;
        examTitle?: string;
        examDescription?: string;
        matrixSummary?: string;
        sectionInstruction?: string;
        extractedMatrixText?: string;
        currentQuestionPrompt?: string;
        matrixContext?: string;
        slotCode?: string;
        cognitiveLevel?: string;
        chapterName?: string;
        unitName?: string;
        yccd?: string;
        tfLevelBreakdown?: string;
        sharedPassageInstruction?: 'create' | 'reuse';
        existingSharedPassage?: { id?: string; title?: string; text?: string };
        resumeNow?: boolean;
        slots?: Array<{
          slotCode?: string;
          questionNumber?: number;
          points?: number;
          cognitiveLevel?: string;
          chapterName?: string;
          unitName?: string;
          yccd?: string;
          tfLevelBreakdown?: string;
          sharedPassageGroup?: string;
          sharedPassageRole?: 'create' | 'reuse';
        }>;
        auditMode?: 'code_fast' | 'blind_ai';
        avoidTopics?: string[];
        levelSlots?: string[];
        bundle?: Array<{
          part?: ExamMatrixPartKey;
          count?: number;
          startQuestionNumber?: number;
          totalInSection?: number;
          pointsPerQuestion?: number;
          sectionInstruction?: string;
          levelSlots?: string[];
        }>;
      };
      mode = typeof body.mode === 'string' ? body.mode.trim() : '';
      promptText = typeof body.promptText === 'string' ? body.promptText.trim() : '';
      customTitle = typeof body.title === 'string' ? body.title.trim() : '';
      subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      bodyApiKey = typeof body.geminiApiKey === 'string' ? body.geminiApiKey.trim() : '';

      if (body.part && VALID_PART_KEYS.has(body.part)) {
        sectionPart = body.part;
      }
      sectionCount = Math.max(1, Math.min(25, Math.round(Number(body.count) || 1)));
      startQuestionNumber = Math.max(1, Math.round(Number(body.startQuestionNumber) || 1));
      totalInSection =
        Number(body.totalInSection) > 0
          ? Math.max(1, Math.round(Number(body.totalInSection)))
          : undefined;
      pointsPerQuestion =
        Number(body.pointsPerQuestion) > 0 ? Number(body.pointsPerQuestion) : 0.25;
      questionNumber = Math.max(1, Math.round(Number(body.questionNumber) || 1));
      singlePoints = Number(body.points) > 0 ? Number(body.points) : pointsPerQuestion;
      examTitle = typeof body.examTitle === 'string' ? body.examTitle.trim() : '';
      examDescription =
        typeof body.examDescription === 'string' ? body.examDescription.trim() : '';
      matrixSummary =
        typeof body.matrixSummary === 'string' ? body.matrixSummary.trim() : '';
      sectionInstruction =
        typeof body.sectionInstruction === 'string' ? body.sectionInstruction.trim() : '';
      extractedMatrixText =
        typeof body.extractedMatrixText === 'string' ? body.extractedMatrixText.trim() : '';
      currentQuestionPrompt =
        typeof body.currentQuestionPrompt === 'string' ? body.currentQuestionPrompt.trim() : '';
      matrixContext =
        typeof body.matrixContext === 'string' ? body.matrixContext.trim() : '';
      slotCode = typeof body.slotCode === 'string' ? body.slotCode.trim() : '';
      cognitiveLevel = normalizeCognitiveLevel(body.cognitiveLevel) || 'TH';
      chapterName = typeof body.chapterName === 'string' ? body.chapterName.trim() : '';
      unitName = typeof body.unitName === 'string' ? body.unitName.trim() : '';
      yccd = typeof body.yccd === 'string' ? body.yccd.trim() : '';
      tfLevelBreakdown =
        typeof body.tfLevelBreakdown === 'string' ? body.tfLevelBreakdown.trim() : '';
      sharedPassageInstruction =
        body.sharedPassageInstruction === 'create' || body.sharedPassageInstruction === 'reuse'
          ? body.sharedPassageInstruction
          : undefined;
      if (
        body.existingSharedPassage &&
        typeof body.existingSharedPassage.text === 'string' &&
        body.existingSharedPassage.text.trim()
      ) {
        existingSharedPassage = {
          id:
            typeof body.existingSharedPassage.id === 'string' && body.existingSharedPassage.id.trim()
              ? body.existingSharedPassage.id.trim()
              : `passage-${questionNumber}`,
          ...(typeof body.existingSharedPassage.title === 'string' &&
          body.existingSharedPassage.title.trim()
            ? { title: body.existingSharedPassage.title.trim() }
            : {}),
          text: body.existingSharedPassage.text.trim(),
        };
      }
      avoidTopics = Array.isArray(body.avoidTopics)
        ? body.avoidTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 30)
        : [];
      resumeNow = Boolean(body.resumeNow);
      auditMode = body.auditMode === 'blind_ai' ? 'blind_ai' : 'code_fast';
      if (Array.isArray(body.slots)) {
        batchSlots = body.slots
          .filter((s) => s && typeof s === 'object')
          .slice(0, 6)
          .map((s, idx) => ({
            ...(typeof s.slotCode === 'string' && s.slotCode.trim()
              ? { slotCode: s.slotCode.trim() }
              : {}),
            questionNumber: Math.max(1, Math.round(Number(s.questionNumber) || idx + 1)),
            points: Number(s.points) > 0 ? Number(s.points) : pointsPerQuestion,
            cognitiveLevel: normalizeCognitiveLevel(s.cognitiveLevel) || 'TH',
            ...(typeof s.chapterName === 'string' && s.chapterName.trim()
              ? { chapterName: s.chapterName.trim() }
              : {}),
            ...(typeof s.unitName === 'string' && s.unitName.trim()
              ? { unitName: s.unitName.trim() }
              : {}),
            ...(typeof s.yccd === 'string' && s.yccd.trim() ? { yccd: s.yccd.trim() } : {}),
            ...(typeof s.tfLevelBreakdown === 'string' && s.tfLevelBreakdown.trim()
              ? { tfLevelBreakdown: s.tfLevelBreakdown.trim() }
              : {}),
            ...(typeof s.sharedPassageGroup === 'string' && s.sharedPassageGroup.trim()
              ? { sharedPassageGroup: s.sharedPassageGroup.trim() }
              : {}),
            ...(s.sharedPassageRole === 'create' || s.sharedPassageRole === 'reuse'
              ? { sharedPassageRole: s.sharedPassageRole }
              : {}),
          }));
      }
      if (Array.isArray(body.levelSlots)) {
        const parsedSlots = body.levelSlots
          .map((s) => normalizeCognitiveLevel(s))
          .filter((lv): lv is CognitiveLevel => Boolean(lv));
        if (parsedSlots.length > 0) {
          levelSlots = parsedSlots;
        }
      }
      if (Array.isArray(body.bundle)) {
        bundleSections = body.bundle
          .filter((b) => b && b.part && VALID_PART_KEYS.has(b.part))
          .map((b) => {
            const slots = Array.isArray(b.levelSlots)
              ? b.levelSlots
                  .map((s) => normalizeCognitiveLevel(s))
                  .filter((lv): lv is CognitiveLevel => Boolean(lv))
              : undefined;
            return {
              part: b.part as ExamMatrixPartKey,
              count: Math.max(1, Math.min(15, Math.round(Number(b.count) || 1))),
              startQuestionNumber: Math.max(1, Math.round(Number(b.startQuestionNumber) || 1)),
              totalInSection:
                Number(b.totalInSection) > 0
                  ? Math.max(1, Math.round(Number(b.totalInSection)))
                  : undefined,
              pointsPerQuestion:
                Number(b.pointsPerQuestion) > 0 ? Number(b.pointsPerQuestion) : 0.5,
              sectionInstruction:
                typeof b.sectionInstruction === 'string' ? b.sectionInstruction.trim() : '',
              ...(slots && slots.length > 0 ? { levelSlots: slots } : {}),
            };
          });
      }
    }

    const auth = await authenticateTeacherAiRequest(request, bodyApiKey);
    if (!auth.ok) {
      return auth.response;
    }

    // ==================== MODE 2C: TẠO TỪNG CÂU -> GIẢI CHI TIẾT -> TỰ KIỂM TRA (AUDIT) ====================
    if (mode === 'question_pipeline') {
      const result = await generateAndAuditSingleMatrixQuestionWithGemini({
        part: sectionPart,
        subject: subject || undefined,
        slotCode: slotCode || undefined,
        questionNumber,
        totalInSection,
        points: singlePoints,
        cognitiveLevel,
        chapterName: chapterName || undefined,
        unitName: unitName || undefined,
        yccd: yccd || undefined,
        tfLevelBreakdown: tfLevelBreakdown || undefined,
        examTitle: examTitle || customTitle || `Đề kiểm tra${subject ? ` ${subject}` : ''}`,
        examDescription,
        matrixSummary,
        sectionInstruction,
        promptText,
        extractedMatrixText,
        avoidTopics,
        sharedPassageInstruction,
        existingSharedPassage,
        bypassRateLimitCooldown: resumeNow,
        auditMode,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'question_pipeline',
        part: result.part,
        question: result.question,
        audit: result.audit,
        modelUsed: result.modelUsed,
        ...(result.auditModelUsed ? { auditModelUsed: result.auditModelUsed } : {}),
      });
    }

    // ==================== MODE 2D: TẠO THEO CỤM NHỎ (4–5 CÂU) -> GIẢI CHI TIẾT -> KIỂM CHỨNG NHANH ====================
    if (mode === 'batch_pipeline') {
      if (batchSlots.length === 0) {
        return NextResponse.json(
          { error: 'Thiếu danh sách câu hỏi (slots) cần tạo trong cụm.' },
          { status: 400 }
        );
      }

      const result = await generateAndAuditMatrixBatchWithGemini({
        part: sectionPart,
        subject: subject || undefined,
        slots: batchSlots,
        totalInSection,
        examTitle: examTitle || customTitle || `Đề kiểm tra${subject ? ` ${subject}` : ''}`,
        examDescription,
        matrixSummary,
        sectionInstruction,
        promptText,
        extractedMatrixText,
        avoidTopics,
        existingSharedPassage,
        bypassRateLimitCooldown: resumeNow,
        auditMode,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'batch_pipeline',
        part: result.part,
        questions: result.questions,
        audits: result.audits,
        modelUsed: result.modelUsed,
        ...(result.auditModelUsed ? { auditModelUsed: result.auditModelUsed } : {}),
      });
    }

    // ==================== MODE 3: ĐỔI 1 CÂU HỎI KHÁC TƯƠNG ĐƯƠNG (KÈM GIẢI + TỰ KIỂM TRA) ====================
    if (mode === 'regenerate_question') {
      if (!currentQuestionPrompt) {
        return NextResponse.json(
          { error: 'Thiếu nội dung câu hỏi hiện tại cần tạo lại.' },
          { status: 400 }
        );
      }

      const result = await regenerateSingleQuestionFromMatrixWithGemini({
        part: sectionPart,
        subject: subject || undefined,
        questionNumber,
        points: singlePoints,
        cognitiveLevel,
        specCode: slotCode || undefined,
        specUnit: unitName || undefined,
        specYccd: yccd || undefined,
        examTitle: examTitle || customTitle || `Đề kiểm tra${subject ? ` ${subject}` : ''}`,
        examDescription,
        currentQuestionPrompt,
        matrixContext: matrixContext || matrixSummary || promptText,
        avoidTopics,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'regenerate_question',
        part: result.part,
        question: result.question,
        ...(result.audit ? { audit: result.audit } : {}),
        modelUsed: result.modelUsed,
      });
    }

    // ==================== MODE 2B: SINH GỘP NHIỀU PHẦN NHỎ TRONG 1 ĐỢT (VD: ĐỢT 2 = PHẦN II & III) ====================
    if (mode === 'section_bundle') {
      if (bundleSections.length === 0) {
        return NextResponse.json(
          { error: 'Thiếu danh sách phần câu hỏi cần biên soạn.' },
          { status: 400 }
        );
      }
      const extraParts: Part[] = extractedMatrixText.trim()
        ? [{ text: `CHI TIẾT TỆP MA TRẬN GỐC:\n${extractedMatrixText}` }]
        : [];
      const result = await generateExamBundleFromMatrixWithGemini({
        sections: bundleSections,
        subject: subject || undefined,
        examTitle: examTitle || customTitle || `Đề kiểm tra${subject ? ` ${subject}` : ''}`,
        examDescription,
        matrixSummary,
        promptText,
        avoidTopics,
        extraParts,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'section_bundle',
        sections: result.sections,
        modelUsed: result.modelUsed,
      });
    }

    // ==================== MODE 2: SINH 1 PHẦN CỤ THỂ (NHANH 4-6 GIÂY) ====================
    if (mode === 'section') {
      const extraParts: Part[] = extractedMatrixText.trim()
        ? [{ text: `CHI TIẾT TỆP MA TRẬN GỐC:\n${extractedMatrixText}` }]
        : [];
      const result = await generateExamSectionFromMatrixWithGemini({
        part: sectionPart,
        subject: subject || undefined,
        count: sectionCount,
        startQuestionNumber,
        totalInSection,
        pointsPerQuestion,
        examTitle: examTitle || customTitle || `Đề kiểm tra${subject ? ` ${subject}` : ''}`,
        examDescription,
        matrixSummary,
        sectionInstruction,
        levelSlots,
        promptText,
        avoidTopics,
        extraParts,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'section',
        part: result.part,
        questions: result.questions,
        modelUsed: result.modelUsed,
      });
    }

    if (!promptText && !matrixFile && matrixPages.length === 0) {
      return NextResponse.json(
        {
          error:
            'Vui lòng nhập mô tả đề thi / dán bảng ma trận hoặc tải lên tệp Ma trận (.docx, .pdf, ảnh).',
        },
        { status: 400 }
      );
    }

    const matrixFileName = matrixFile?.name || '';
    const fallbackTitle = customTitle || deriveFallbackTitle(promptText, matrixFileName);
    const { parts: fileParts, extractedMatrixText: docMatrixText } =
      await buildMatrixFileParts({
        matrixFile,
        matrixPages,
      });

    // ==================== MODE 1: LẬP KẾ HOẠCH CÁC PHẦN (~1-2 GIÂY) ====================
    if (mode === 'plan') {
      const planParts: Part[] = [
        {
          text: [
            `Phân tích cấu trúc ma trận đề thi${subject ? ` môn ${subject}` : ''} từ yêu cầu dưới đây để chia thành danh sách các phần cần biên soạn.`,
            subject ? `MÔN HỌC BẮT BUỘC: ${subject}` : '',
            promptText ? `YÊU CẦU TỪ GIÁO VIÊN:\n${promptText}` : '',
            customTitle ? `TIÊU ĐỀ ĐỀ XUẤT: ${customTitle}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
        ...fileParts,
      ];

      const { plan, modelUsed } = await planExamMatrixWithGemini({
        parts: planParts,
        fallbackTitle,
        subject: subject || undefined,
        teacherId: auth.session.teacherId,
        apiKey: auth.clientApiKey,
        apiKeys: auth.clientApiKeys,
      });

      return NextResponse.json({
        success: true,
        mode: 'plan',
        plan,
        extractedMatrixText: docMatrixText,
        modelUsed,
      });
    }

    // ==================== FALLBACK LEGACY SINGLE-SHOT ====================
    const introLines = [
      `Hãy biên soạn MỘT ĐỀ THI HOÀN CHỈNH MỚI 100%${subject ? ` môn ${subject}` : ''} theo chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và cấu trúc chuẩn Bộ GD&ĐT dựa trên yêu cầu & ma trận dưới đây.`,
      'Tính nháp chính xác trước khi chốt đáp án, viết giải thích chuẩn mực, xuất LaTeX $...$ / $$...$$ (và $\\ce{...}$ cho Hóa học), bảng số liệu dạng Markdown |...| và lập Rubric chi tiết cho câu tự luận.',
    ];
    if (promptText) {
      introLines.push(`--- YÊU CẦU / MÔ TẢ / MA TRẬN TỪ GIÁO VIÊN ---\n${promptText}`);
    }

    const { exam, modelUsed } = await generateExamFromMatrixWithGemini({
      parts: [{ text: introLines.join('\n\n') }, ...fileParts],
      fallbackTitle,
      subject: subject || undefined,
      teacherId: auth.session.teacherId,
      apiKey: auth.clientApiKey,
      apiKeys: auth.clientApiKeys,
    });

    return NextResponse.json({
      success: true,
      exam,
      modelUsed,
    });
  } catch (err: unknown) {
    console.error('Lỗi /api/exams/generate-from-matrix:', err);
    const { status, body } = buildGeminiErrorPayload(
      err,
      'Lỗi AI khi biên soạn đề thi theo mô tả / ma trận.'
    );
    return NextResponse.json(body, { status });
  }
}
