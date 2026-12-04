import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
  getSubjectExpertPersona,
} from './gemini';
import {
  SUBJECT_COMPETENCY_CODES,
  computeMatrix7991Totals,
  extractMatrix7991HintsFromPrompt,
  getDefaultMatrix7991Profile,
  normalizeMatrix7991Document,
  syncMatrix7991QuestionCodes,
  type Matrix7991Document,
  type Matrix7991EnabledFormats,
  type Matrix7991PointsConfig,
  type MatrixExamPeriodType,
  type MatrixRatioTarget,
} from './matrix7991';
import { normalizeExamSubject, type ExamSubject } from './subjects';

const COGNITIVE_COUNT_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['biet', 'hieu', 'vandung'],
  properties: {
    biet: { type: Type.INTEGER },
    hieu: { type: Type.INTEGER },
    vandung: { type: Type.INTEGER },
    vandungCao: { type: Type.INTEGER },
  },
};

const MATRIX_7991_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['title', 'subject', 'grade', 'examType', 'durationMinutes', 'chapters'],
  properties: {
    title: { type: Type.STRING },
    subject: { type: Type.STRING },
    grade: { type: Type.INTEGER },
    examType: { type: Type.STRING },
    durationMinutes: { type: Type.INTEGER },
    chapters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['orderNumber', 'chapterName', 'units'],
        properties: {
          orderNumber: { type: Type.INTEGER },
          chapterName: { type: Type.STRING },
          units: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['unitName', 'mc', 'tf', 'sa', 'es', 'spec'],
              properties: {
                unitName: { type: Type.STRING },
                mc: COGNITIVE_COUNT_SCHEMA,
                tf: COGNITIVE_COUNT_SCHEMA,
                sa: COGNITIVE_COUNT_SCHEMA,
                es: COGNITIVE_COUNT_SCHEMA,
                esPoints: {
                  type: Type.OBJECT,
                  properties: {
                    biet: { type: Type.NUMBER },
                    hieu: { type: Type.NUMBER },
                    vandung: { type: Type.NUMBER },
                    vandungCao: { type: Type.NUMBER },
                  },
                },
                spec: {
                  type: Type.OBJECT,
                  required: ['bietYccd', 'hieuYccd', 'vandungYccd', 'competencyCodes'],
                  properties: {
                    bietYccd: { type: Type.STRING },
                    hieuYccd: { type: Type.STRING },
                    vandungYccd: { type: Type.STRING },
                    vandungCaoYccd: { type: Type.STRING },
                    competencyCodes: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

export interface GenerateMatrix7991Input {
  promptText: string;
  subject?: string;
  grade?: number;
  examType?: MatrixExamPeriodType;
  durationMinutes?: number;
  targetRatios?: Partial<MatrixRatioTarget>;
  enabledFormats?: Partial<Matrix7991EnabledFormats>;
  pointsConfig?: Partial<Matrix7991PointsConfig>;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}

function balanceMatrixCountsIfNeeded(doc: Matrix7991Document): Matrix7991Document {
  // Nếu tổng điểm bị lệch quá xa 10đ (VD do AI phân bổ Tự luận hoặc số lệnh hỏi thiếu chuẩn),
  // tự động cân chỉnh lại esPoints để đảm bảo tổng điểm toàn đề đạt chuẩn 10.0 điểm nếu bật Tự luận,
  // hoặc điều chỉnh nhẹ để ma trận luôn nhất quán.
  const totals = computeMatrix7991Totals(doc);
  if (!doc.enabledFormats.es) {
    return syncMatrix7991QuestionCodes(doc);
  }

  const includeVdc = doc.targetRatios.vandungCao > 0;
  const activeLevels = includeVdc
    ? (['biet', 'hieu', 'vandung', 'vandungCao'] as const)
    : (['biet', 'hieu', 'vandung'] as const);

  const objPoints = totals.pointsByFormat.mc + totals.pointsByFormat.tf + totals.pointsByFormat.sa;
  const targetEssayPoints = Math.max(0, Math.round((10 - objPoints) * 4) / 4);
  if (targetEssayPoints > 0 && Math.abs(totals.pointsByFormat.es - targetEssayPoints) > 0.05) {
    const essaySlots: Array<{
      cIdx: number;
      uIdx: number;
      lvl: 'biet' | 'hieu' | 'vandung' | 'vandungCao';
      cnt: number;
    }> = [];
    doc.chapters.forEach((ch, cIdx) => {
      ch.units.forEach((u, uIdx) => {
        activeLevels.forEach((lvl) => {
          if (u.es[lvl] > 0) {
            essaySlots.push({ cIdx, uIdx, lvl, cnt: u.es[lvl] });
          }
        });
      });
    });

    if (essaySlots.length > 0) {
      const totalCmds = essaySlots.reduce((s, x) => s + x.cnt, 0);
      let remQuarter = Math.round(targetEssayPoints * 4);
      const nextChapters = doc.chapters.map((ch) => ({
        ...ch,
        units: ch.units.map((u) => ({
          ...u,
          esPoints: { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 },
        })),
      }));

      essaySlots.forEach((slot, idx) => {
        const unitsLeft = essaySlots.length - 1 - idx;
        let qShare = 0;
        if (idx === essaySlots.length - 1) {
          qShare = Math.max(0, remQuarter);
        } else {
          const ideal = Math.round(((slot.cnt / Math.max(1, totalCmds)) * targetEssayPoints) * 4);
          qShare = Math.max(1, Math.min(remQuarter - unitsLeft, ideal));
          remQuarter -= qShare;
        }
        nextChapters[slot.cIdx].units[slot.uIdx].esPoints![slot.lvl] = Math.round((qShare / 4) * 100) / 100;
      });

      const updated: Matrix7991Document = {
        ...doc,
        pointsConfig: {
          ...doc.pointsConfig,
          esTotalTarget: targetEssayPoints,
        },
        chapters: nextChapters,
      };
      return syncMatrix7991QuestionCodes(updated);
    }
  }

  return syncMatrix7991QuestionCodes(doc);
}

/**
 * Dùng Gemini AI phân tích câu mô tả tự nhiên -> Khung Ma Trận & Bản Đặc Tả chuẩn Công văn 7991/BGDĐT-GDTrH.
 */
export async function generateMatrix7991WithGemini(
  params: GenerateMatrix7991Input
): Promise<{ matrix: Matrix7991Document; modelUsed: string }> {
  const hints = extractMatrix7991HintsFromPrompt(
    params.promptText,
    params.subject ? normalizeExamSubject(params.subject) : undefined
  );
  const subject: ExamSubject = params.subject
    ? normalizeExamSubject(params.subject, params.promptText)
    : hints.subject;
  const grade =
    params.grade && params.grade >= 6 && params.grade <= 12 ? Math.round(params.grade) : hints.grade;
  const examType = params.examType || hints.examType;
  const profile = getDefaultMatrix7991Profile(subject, examType);

  const durationMinutes =
    params.durationMinutes && params.durationMinutes >= 15
      ? Math.round(params.durationMinutes)
      : hints.durationMinutes || profile.defaultDurationMinutes;

  const targetRatios: MatrixRatioTarget = params.targetRatios
    ? {
        biet: Number(params.targetRatios.biet) || 40,
        hieu: Number(params.targetRatios.hieu) || 30,
        vandung: Number(params.targetRatios.vandung) ?? 20,
        vandungCao: Number(params.targetRatios.vandungCao) || 0,
      }
    : hints.targetRatios;
  const includeVdc = targetRatios.vandungCao > 0;

  const enabledFormats: Matrix7991EnabledFormats = {
    mc:
      typeof params.enabledFormats?.mc === 'boolean'
        ? params.enabledFormats.mc
        : profile.enabledFormats.mc,
    tf:
      typeof params.enabledFormats?.tf === 'boolean'
        ? params.enabledFormats.tf
        : profile.enabledFormats.tf,
    sa:
      typeof params.enabledFormats?.sa === 'boolean'
        ? params.enabledFormats.sa
        : profile.enabledFormats.sa,
    es:
      typeof params.enabledFormats?.es === 'boolean'
        ? params.enabledFormats.es
        : profile.enabledFormats.es,
  };

  const pointsConfig: Matrix7991PointsConfig = {
    mcPerItem: Number(params.pointsConfig?.mcPerItem) > 0 ? Number(params.pointsConfig?.mcPerItem) : profile.pointsConfig.mcPerItem,
    tfPerCommand:
      Number(params.pointsConfig?.tfPerCommand) > 0
        ? Number(params.pointsConfig?.tfPerCommand)
        : profile.pointsConfig.tfPerCommand,
    saPerItem: Number(params.pointsConfig?.saPerItem) > 0 ? Number(params.pointsConfig?.saPerItem) : profile.pointsConfig.saPerItem,
    esTotalTarget:
      params.pointsConfig?.esTotalTarget !== undefined
        ? Number(params.pointsConfig.esTotalTarget)
        : profile.pointsConfig.esTotalTarget,
  };

  const nlList = SUBJECT_COMPETENCY_CODES[subject]
    .map((c) => `${c.code} (${c.name})`)
    .join(', ');

  const formatConstraintLines: string[] = [];
  if (enabledFormats.mc) {
    formatConstraintLines.push(
      `- "mc" (TNKQ Nhiều lựa chọn, ${pointsConfig.mcPerItem}đ/câu): ĐIỀN SỐ CÂU vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "mc" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0.');
  }

  if (enabledFormats.tf) {
    formatConstraintLines.push(
      `- "tf" (TNKQ Đúng - Sai, 4 ý/câu, quy đổi ${pointsConfig.tfPerCommand}đ/lệnh hỏi, tổng số lệnh phải là BỘI SỐ CỦA 4 — VD 8 lệnh = 2 câu, 12 lệnh = 3 câu, 16 lệnh = 4 câu): ĐIỀN SỐ LỆNH HỎI (SỐ Ý) vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "tf" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0.');
  }

  if (enabledFormats.sa) {
    formatConstraintLines.push(
      `- "sa" (TNKQ Trả lời ngắn, ${pointsConfig.saPerItem}đ/câu): ĐIỀN SỐ CÂU vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "sa" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0.');
  }

  if (enabledFormats.es) {
    formatConstraintLines.push(
      `- "es" (Tự luận, tổng điểm tự luận mục tiêu khoảng ${enabledFormats.mc || enabledFormats.tf || enabledFormats.sa ? pointsConfig.esTotalTarget : 10}đ): ĐIỀN SỐ CÂU/Ý Tự luận vào biet/hieu/vandung VÀ ghi rõ điểm từng mức trong "esPoints" ({ "biet": ..., "hieu": ..., "vandung": ... }) sao cho TỔNG ĐIỂM TOÀN BÀI ĐẠT CHÍNH XÁC 10,00 ĐIỂM!`
    );
  } else {
    formatConstraintLines.push('- "es" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0.');
  }

  const subjectSpecificGuidance =
    subject === 'Ngữ văn'
      ? `ĐẶC THÙ MÔN NGỮ VĂN THEO CV 7991:
- BẮT BUỘC chia đúng 2 Chủ đề lớn trong "chapters":
  + Chương 1: "I. ĐỌC HIỂU (Ngữ liệu ngoài SGK)" — thường gồm 4,0 điểm (VD: 4–5 câu Đọc hiểu với các mức Biết, Hiểu, Vận dụng).
  + Chương 2: "II. VIẾT" — thường gồm 6,0 điểm (gồm Viết đoạn văn NLXH 2,0đ và Viết bài văn NLVH 4,0đ, phân bổ "esPoints" vào các mức Biết / Hiểu / Vận dụng sao cho tổng cả đề đạt Biết ~${targetRatios.biet}%, Hiểu ~${targetRatios.hieu}%, Vận dụng ~${targetRatios.vandung}%!).
- Chỉ dùng cột Tự luận ("es"), các dạng "mc", "tf", "sa" đều bằng 0.`
      : subject === 'Tiếng Anh'
      ? `ĐẶC THÙ MÔN TIẾNG ANH THEO CV 7991:
- Tuyệt đối KHÔNG dùng Đúng-Sai 4 ý ("tf") hay Trả lời ngắn ("sa").
- Chia các Chủ đề / Mạch kỹ năng chuẩn Tiếng Anh GDPT 2018 (VD: 1. Kiến thức ngôn ngữ: Phát âm, Trọng âm, Ngữ pháp & Từ vựng; 2. Đọc hiểu: Đọc điền khuyết Cloze Test & Đọc hiểu đoạn văn; 3. Giao tiếp & Sắp xếp đoạn hội thoại/lá thư; ${enabledFormats.es ? '4. Viết (Writing): Viết lại câu / Viết đoạn văn' : ''}).`
      : subject === 'Lịch sử' || subject === 'GDKT & PL'
      ? `ĐẶC THÙ MÔN ${subject.toUpperCase()} THEO CV 7991:
- Mặc định không sử dụng Trả lời ngắn ("sa" = 0). Dạng Đúng - Sai ("tf") gắn với đoạn trích tư liệu lịch sử hoặc tình huống pháp lý/kinh tế thực tiễn.`
      : `ĐẶC THÙ MÔN ${subject.toUpperCase()} THEO CV 7991:
- Chia rõ các Chủ đề / Chương và Đơn vị kiến thức chuẩn Chương trình GDPT 2018 (bộ sách giáo khoa thống nhất năm 2026) đúng lớp ${grade} và đúng kỳ "${examType}".`;

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(subject, 'matrix')} am hiểu tường tận Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 của Bộ GD&ĐT và Chương trình GDPT 2018 (bộ SGK thống nhất từ năm 2026).

NHIỆM VỤ: Xây dựng đồng thời KHUNG MA TRẬN & BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ cho:
- Môn học: ${subject} · Khối lớp: ${grade}
- Kỳ kiểm tra / Loại đề: ${examType} · Thời gian làm bài: ${durationMinutes} phút
- Tỉ lệ mức độ nhận thức mục tiêu: ${
    includeVdc
      ? `Biết ${targetRatios.biet}% – Hiểu ${targetRatios.hieu}% – Vận dụng ${targetRatios.vandung}% – Vận dụng cao ${targetRatios.vandungCao}% (CHIA ĐỦ 4 MỨC: biet, hieu, vandung, vandungCao; các câu Vận dụng cao tập trung vào câu hỏi phân hóa ở cuối phần Trả lời ngắn / Tự luận và ghi rõ YCCĐ vào "vandungCaoYccd").`
      : `Biết ${targetRatios.biet}% – Hiểu ${targetRatios.hieu}% – Vận dụng ${targetRatios.vandung}% (THEO CV 7991 CHỈ CÓ ĐÚNG 3 MỨC: Biết, Hiểu, Vận dụng -> ĐẶT TẤT CẢ vandungCao = 0 và vandungCaoYccd = "").`
  }
- Mã năng lực đặc thù môn ${subject} hợp lệ để điền vào Bản đặc tả: ${nlList}.

RÀNG BUỘC CẤU TRÚC DẠNG THỨC & TỔNG ĐIỂM 10,00:
${formatConstraintLines.join('\n')}

${subjectSpecificGuidance}

QUY TẮC NỘI DUNG BẢN ĐẶC TẢ (CỘT "spec" TRONG MỖI ĐƠN VỊ KIẾN THỨC):
- Phải bám sát ĐÚNG phạm vi kiến thức lớp ${grade} kỳ "${examType}" (tuyệt đối không đưa kiến thức học kì II vào đề học kì I!).
- Trường "bietYccd", "hieuYccd", "vandungYccd"${includeVdc ? ', "vandungCaoYccd"' : ''}: viết bằng tiếng Việt chuẩn mực theo động từ đo lường được trong Chương trình GDPT 2018 (nếu một mức có số lượng câu/lệnh > 0 thì BẮT BUỘC phải có Yêu cầu cần đạt cụ thể tương ứng; nếu bằng 0 có thể mô tả ngắn hoặc để trống "").
- Trường "competencyCodes": liệt kê mã năng lực đặc thù tương ứng (VD: "TD, GQ").

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO SCHEMA (không bọc markdown).`;

  const userPrompt = [
    `MÔ TẢ / YÊU CẦU TỪ GIÁO VIÊN:\n${params.promptText.trim() || `Lập khung ma trận và bản đặc tả đề ${examType} môn ${subject} lớp ${grade} (${durationMinutes} phút) theo Công văn 7991/BGDĐT-GDTrH.`}`,
    `THÔNG SỐ CỐ ĐỊNH BẮT BUỘC:\n- Môn: ${subject}\n- Lớp: ${grade}\n- Kỳ: ${examType}\n- Thời gian: ${durationMinutes} phút\n- Tỉ lệ mục tiêu: ${
      includeVdc
        ? `Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}% - Vận dụng cao ${targetRatios.vandungCao}%`
        : `Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}%`
    }\n- Dạng thức bật: mc=${enabledFormats.mc}, tf=${enabledFormats.tf}, sa=${enabledFormats.sa}, es=${enabledFormats.es}.`,
  ].join('\n\n');

  const { data: rawData, modelUsed } = await generateStructuredJsonWithFallback<Partial<Matrix7991Document>>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: MATRIX_7991_SCHEMA,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.15,
    maxOutputTokens: 8192,
    firstChunkTimeoutMs: 18_000,
    totalBudgetMs: 42_000,
  });

  const merged = normalizeMatrix7991Document({
    ...rawData,
    subject,
    grade,
    examType,
    durationMinutes,
    promptText: params.promptText,
    targetRatios,
    enabledFormats,
    pointsConfig,
    modelUsed,
  });

  const balanced = balanceMatrixCountsIfNeeded(merged);
  return {
    matrix: balanced,
    modelUsed,
  };
}
