import { Schema, Type } from '@google/genai';
import {
  GEMINI_MATRIX_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
  getSubjectExpertPersona,
} from './gemini';
import {
  PERIODIC_FORMAT_COGNITIVE_RULES,
  SUBJECT_COMPETENCY_CODES,
  computeMatrix7991Totals,
  extractMatrix7991HintsFromPrompt,
  getDefaultMatrix7991Profile,
  normalizeMatrix7991Document,
  syncMatrix7991QuestionCodes,
  type Matrix7991Document,
  type Matrix7991EnabledFormats,
  type Matrix7991PointsConfig,
  type MatrixCognitiveCounts,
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

/**
 * Đảm bảo ma trận do AI sinh tuân thủ quy chuẩn phân bổ mức độ nhận thức theo từng dạng thức
 * đối với đề kiểm tra định kì / thi thử (vẫn giữ nguyên khả năng chỉnh tay từng ô sau khi sinh).
 */
export function enforceAiFormatCognitiveRules(doc: Matrix7991Document): Matrix7991Document {
  if (doc.subject === 'Ngữ văn' || doc.durationMinutes < 35) {
    return doc;
  }
  const promptLower = (doc.promptText || '').toLowerCase();
  if (/phần\s*(1|i)\b[^\n.]*vận\s*dụng|mc[^\n.]*vận\s*dụng/.test(promptLower)) {
    return doc;
  }

  const includeVdc = doc.targetRatios.vandungCao > 0;
  const sumCount = (c: MatrixCognitiveCounts) =>
    Math.max(0, c.biet) + Math.max(0, c.hieu) + Math.max(0, c.vandung) + Math.max(0, c.vandungCao);

  const chapters = doc.chapters.map((ch) => ({
    ...ch,
    units: ch.units.map((u) => ({
      ...u,
      mc: { ...u.mc },
      tf: { ...u.tf },
      sa: { ...u.sa },
      es: { ...u.es },
      esPoints: u.esPoints ? { ...u.esPoints } : undefined,
      spec: { ...u.spec },
    })),
  }));

  const units = chapters.flatMap((ch) => ch.units);
  if (units.length === 0) return doc;

  // 1. MC: 100% Biết + Hiểu (0 VD, 0 VDC), tỉ lệ ~2:1 (8 Biết + 4 Hiểu với 12 câu)
  if (doc.enabledFormats.mc) {
    let totalMc = 0;
    for (const u of units) {
      const tot = sumCount(u.mc);
      totalMc += tot;
      if (u.mc.vandung > 0 || u.mc.vandungCao > 0) {
        const nb = Math.min(tot, Math.max(u.mc.biet, Math.round((tot * 2) / 3)));
        u.mc = { biet: nb, hieu: Math.max(0, tot - nb), vandung: 0, vandungCao: 0 };
      } else {
        u.mc = { biet: Math.max(0, u.mc.biet), hieu: Math.max(0, u.mc.hieu), vandung: 0, vandungCao: 0 };
      }
    }
    if (totalMc > 0) {
      const targetBiet = Math.round((totalMc * 2) / 3);
      let curBiet = units.reduce((acc, u) => acc + u.mc.biet, 0);
      while (curBiet < targetBiet) {
        const candidate = units.find((u) => u.mc.hieu > 0);
        if (!candidate) break;
        candidate.mc.hieu -= 1;
        candidate.mc.biet += 1;
        curBiet += 1;
      }
      while (curBiet > targetBiet) {
        const candidate = [...units].reverse().find((u) => u.mc.biet > 0);
        if (!candidate) break;
        candidate.mc.biet -= 1;
        candidate.mc.hieu += 1;
        curBiet -= 1;
      }
    }
  }

  // 2. TF: Mỗi câu 4 ý = 1 Biết + 2 Hiểu + 1 Vận dụng (0 VDC)
  if (doc.enabledFormats.tf) {
    let totalTfCmds = 0;
    for (const u of units) {
      const tot = sumCount(u.tf);
      totalTfCmds += tot;
      u.tf.vandungCao = 0;
      if (tot > 0 && tot % 4 === 0) {
        const q = tot / 4;
        u.tf = { biet: q, hieu: 2 * q, vandung: q, vandungCao: 0 };
      }
    }
    if (totalTfCmds > 0 && totalTfCmds % 4 === 0) {
      const qTotal = totalTfCmds / 4;
      const remainderUnits = units.filter((u) => {
        const tot = sumCount(u.tf);
        return tot > 0 && tot % 4 !== 0;
      });
      if (remainderUnits.length > 0) {
        let remB = qTotal - units.filter((u) => sumCount(u.tf) % 4 === 0).reduce((s, u) => s + u.tf.biet, 0);
        let remH = 2 * qTotal - units.filter((u) => sumCount(u.tf) % 4 === 0).reduce((s, u) => s + u.tf.hieu, 0);
        for (const ru of remainderUnits) {
          const tot = sumCount(ru.tf);
          const b = Math.max(0, Math.min(tot, remB));
          const h = Math.max(0, Math.min(tot - b, remH));
          const v = Math.max(0, tot - b - h);
          ru.tf = { biet: b, hieu: h, vandung: v, vandungCao: 0 };
          remB -= b;
          remH -= h;
        }
      }
    }
  }

  // 3. SA: Chỉ Vận dụng & Vận dụng cao (0 NB, 0 TH); 4 câu -> 3 VD + 1 VDC (nếu bật VDC)
  if (doc.enabledFormats.sa) {
    let totalSa = 0;
    for (const u of units) {
      const tot = sumCount(u.sa);
      totalSa += tot;
      const vdc = includeVdc ? Math.min(tot, Math.max(0, u.sa.vandungCao)) : 0;
      u.sa = { biet: 0, hieu: 0, vandung: tot - vdc, vandungCao: vdc };
    }
    if (totalSa > 0) {
      const targetVdc = includeVdc
        ? totalSa <= 4
          ? 1
          : Math.max(1, Math.round(totalSa / 4))
        : 0;
      let curVdc = units.reduce((s, u) => s + u.sa.vandungCao, 0);
      while (curVdc < targetVdc) {
        const candidate = [...units].reverse().find((u) => u.sa.vandung > 0);
        if (!candidate) break;
        candidate.sa.vandung -= 1;
        candidate.sa.vandungCao += 1;
        curVdc += 1;
      }
      while (curVdc > targetVdc) {
        const candidate = units.find((u) => u.sa.vandungCao > 0);
        if (!candidate) break;
        candidate.sa.vandungCao -= 1;
        candidate.sa.vandung += 1;
        curVdc -= 1;
      }
    }
  }

  // 4. ES (ngoài Ngữ văn): Chỉ Vận dụng & Vận dụng cao (0 NB, 0 TH); 3 câu -> 2 VD + 1 VDC (nếu bật VDC)
  if (doc.enabledFormats.es) {
    let totalEs = 0;
    for (const u of units) {
      const tot = sumCount(u.es);
      totalEs += tot;
      if (tot > 0) {
        const vdcCount = includeVdc ? Math.min(tot, Math.max(0, u.es.vandungCao)) : 0;
        const vdCount = tot - vdcCount;
        const prevPts = u.esPoints;
        const prevVdcPts = Number(prevPts?.vandungCao ?? 0) || 0;
        const totalPts = prevPts
          ? prevPts.biet + prevPts.hieu + prevPts.vandung + (includeVdc ? prevVdcPts : 0)
          : tot;
        const vdcPts: number =
          vdcCount > 0 && prevVdcPts > 0
            ? prevVdcPts
            : vdcCount > 0
            ? Math.round(((totalPts * vdcCount) / tot) * 4) / 4
            : 0;
        u.es = { biet: 0, hieu: 0, vandung: vdCount, vandungCao: vdcCount };
        u.esPoints = {
          biet: 0,
          hieu: 0,
          vandung: Math.max(0, Math.round((totalPts - vdcPts) * 100) / 100),
          vandungCao: Math.round(vdcPts * 100) / 100,
        };
      } else {
        u.es = { biet: 0, hieu: 0, vandung: 0, vandungCao: 0 };
        u.esPoints = undefined;
      }
    }
    if (totalEs > 0) {
      const targetEsVdc =
        includeVdc && totalEs >= 2
          ? totalEs <= 4
            ? 1
            : Math.max(1, Math.round(totalEs / 3))
          : 0;
      let curEsVdc = units.reduce((s, u) => s + u.es.vandungCao, 0);
      while (curEsVdc < targetEsVdc) {
        const candidate = [...units].reverse().find((u) => u.es.vandung > 0);
        if (!candidate) break;
        const tot = sumCount(candidate.es);
        const curTotalPts = candidate.esPoints
          ? candidate.esPoints.vandung + Number(candidate.esPoints.vandungCao ?? 0)
          : tot;
        candidate.es.vandung -= 1;
        candidate.es.vandungCao += 1;
        curEsVdc += 1;
        const vdcPts = Math.min(
          curTotalPts,
          Math.max(0.25, Math.round(((curTotalPts * candidate.es.vandungCao) / tot) * 4) / 4)
        );
        candidate.esPoints = {
          biet: 0,
          hieu: 0,
          vandung: Math.max(0, Math.round((curTotalPts - vdcPts) * 100) / 100),
          vandungCao: vdcPts,
        };
      }
      while (curEsVdc > targetEsVdc) {
        const candidate = units.find((u) => u.es.vandungCao > 0);
        if (!candidate) break;
        const tot = sumCount(candidate.es);
        const curTotalPts = candidate.esPoints
          ? candidate.esPoints.vandung + Number(candidate.esPoints.vandungCao ?? 0)
          : tot;
        candidate.es.vandungCao -= 1;
        candidate.es.vandung += 1;
        curEsVdc -= 1;
        const vdcPts =
          candidate.es.vandungCao > 0
            ? Math.min(curTotalPts, Math.round(((curTotalPts * candidate.es.vandungCao) / tot) * 4) / 4)
            : 0;
        candidate.esPoints = {
          biet: 0,
          hieu: 0,
          vandung: Math.max(0, Math.round((curTotalPts - vdcPts) * 100) / 100),
          vandungCao: vdcPts,
        };
      }
    }
  }

  return {
    ...doc,
    chapters,
  };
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

  const isPeriodicStandard = subject !== 'Ngữ văn' && durationMinutes >= 35;

  const formatConstraintLines: string[] = [];
  if (enabledFormats.mc) {
    formatConstraintLines.push(
      isPeriodicStandard
        ? `- "mc" (TNKQ Nhiều lựa chọn, ${pointsConfig.mcPerItem}đ/câu): 100% câu hỏi CHỈ điền vào biet và hieu (ĐẶT vandung=0, vandungCao=0). Với 12 câu: mặc định 8 Biết + 4 Hiểu (tỉ lệ ~2:1).`
        : `- "mc" (TNKQ Nhiều lựa chọn, ${pointsConfig.mcPerItem}đ/câu): ĐIỀN SỐ CÂU vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "mc" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.tf) {
    formatConstraintLines.push(
      isPeriodicStandard
        ? `- "tf" (TNKQ Đúng - Sai, 4 ý/câu, quy đổi ${pointsConfig.tfPerCommand}đ/lệnh hỏi, tổng số lệnh là BỘI SỐ CỦA 4): BẮT BUỘC MỖI CÂU gồm đúng 1 ý Biết + 2 ý Hiểu + 1 ý Vận dụng (đặt vandungCao=0). VD: 2 câu = 2 Biết, 4 Hiểu, 2 Vận dụng (mỗi đơn vị có 1 câu ghi biet=1, hieu=2, vandung=1); 3 câu = 3 Biết, 6 Hiểu, 3 Vận dụng; 4 câu = 4 Biết, 8 Hiểu, 4 Vận dụng.`
        : `- "tf" (TNKQ Đúng - Sai, 4 ý/câu, quy đổi ${pointsConfig.tfPerCommand}đ/lệnh hỏi, tổng số lệnh phải là BỘI SỐ CỦA 4 — VD 8 lệnh = 2 câu, 12 lệnh = 3 câu, 16 lệnh = 4 câu): ĐIỀN SỐ LỆNH HỎI (SỐ Ý) vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "tf" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.sa) {
    formatConstraintLines.push(
      isPeriodicStandard
        ? `- "sa" (TNKQ Trả lời ngắn, ${pointsConfig.saPerItem}đ/câu): CHỈ điền vào ${includeVdc ? 'vandung và vandungCao (mặc định 4 câu = 3 Vận dụng + 1 Vận dụng cao ở câu cuối)' : 'vandung (tất cả Vận dụng)'}; ĐẶT biet=0, hieu=0.`
        : `- "sa" (TNKQ Trả lời ngắn, ${pointsConfig.saPerItem}đ/câu): ĐIỀN SỐ CÂU vào biet/hieu/vandung.`
    );
  } else {
    formatConstraintLines.push('- "sa" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.es) {
    formatConstraintLines.push(
      isPeriodicStandard
        ? `- "es" (Tự luận, tổng điểm mục tiêu khoảng ${enabledFormats.mc || enabledFormats.tf || enabledFormats.sa ? pointsConfig.esTotalTarget : 10}đ — khuyến nghị 3 câu): CHỈ điền vào ${includeVdc ? 'vandung và vandungCao (mặc định 3 câu = 2 Vận dụng + 1 Vận dụng cao ở cuối đề)' : 'vandung (tất cả Vận dụng)'}; ĐẶT biet=0, hieu=0. Ghi rõ điểm từng mức trong "esPoints" sao cho TỔNG ĐIỂM TOÀN BÀI ĐẠT CHÍNH XÁC 10,00 ĐIỂM!`
        : `- "es" (Tự luận, tổng điểm tự luận mục tiêu khoảng ${enabledFormats.mc || enabledFormats.tf || enabledFormats.sa ? pointsConfig.esTotalTarget : 10}đ): ĐIỀN SỐ CÂU/Ý Tự luận vào biet/hieu/vandung VÀ ghi rõ điểm từng mức trong "esPoints" ({ "biet": ..., "hieu": ..., "vandung": ... }) sao cho TỔNG ĐIỂM TOÀN BÀI ĐẠT CHÍNH XÁC 10,00 ĐIỂM!`
    );
  } else {
    formatConstraintLines.push('- "es" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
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

  const periodicAllocationRuleBlock = isPeriodicStandard
    ? `\nQUY TẮC PHÂN BỔ MỨC ĐỘ NHẬN THỨC CHUẨN THEO TỪNG DẠNG THỨC CÂU HỎI (BẮT BUỘC):\n${PERIODIC_FORMAT_COGNITIVE_RULES}`
    : '';

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(subject, 'matrix')} am hiểu tường tận Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 của Bộ GD&ĐT và Chương trình GDPT 2018 (bộ SGK thống nhất từ năm 2026).

NHIỆM VỤ: Xây dựng đồng thời KHUNG MA TRẬN & BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ cho:
- Môn học: ${subject} · Khối lớp: ${grade}
- Kỳ kiểm tra / Loại đề: ${examType} · Thời gian làm bài: ${durationMinutes} phút
- Chế độ mức độ nhận thức: ${
    includeVdc
      ? `4 mức (Biết – Hiểu – Vận dụng – Vận dụng cao, mục tiêu tham khảo ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}-${targetRatios.vandungCao}; câu Vận dụng cao tập trung ở cuối phần Trả lời ngắn / Tự luận và ghi rõ YCCĐ vào "vandungCaoYccd").`
      : `3 mức chuẩn CV 7991 (Biết – Hiểu – Vận dụng -> ĐẶT TẤT CẢ vandungCao = 0 và vandungCaoYccd = "").`
  }${periodicAllocationRuleBlock}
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
    `THÔNG SỐ CỐ ĐỊNH BẮT BUỘC:\n- Môn: ${subject}\n- Lớp: ${grade}\n- Kỳ: ${examType}\n- Thời gian: ${durationMinutes} phút\n- Mức độ bật: ${
      includeVdc
        ? `4 mức có Vận dụng cao (Biết - Hiểu - Vận dụng - Vận dụng cao)`
        : `3 mức chuẩn CV 7991 (Biết - Hiểu - Vận dụng, KHÔNG dùng Vận dụng cao)`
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

  const normalizedByFormat = enforceAiFormatCognitiveRules(merged);
  const balanced = balanceMatrixCountsIfNeeded(normalizedByFormat);
  return {
    matrix: balanced,
    modelUsed,
  };
}
