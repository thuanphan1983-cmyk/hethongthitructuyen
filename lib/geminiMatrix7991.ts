import { Schema, Type } from '@google/genai';
import {
  GEMINI_CONVERT_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
  getSubjectExpertPersona,
} from './gemini';
import { formatKnttCurriculumPromptReference } from './knttCurriculum';
import {
  PERIODIC_FORMAT_COGNITIVE_RULES,
  SUBJECT_COMPETENCY_CODES,
  computeMatrix7991Totals,
  extractMatrix7991HintsFromPrompt,
  getDefaultMatrix7991Profile,
  normalizeMatrix7991Document,
  rebalanceMatrixToTargetRatios,
  reconcileMatrixRequestedCounts,
  syncMatrix7991QuestionCodes,
  type ExtractedMatrixPromptCounts,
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
  matchTargetRatios?: boolean;
  requestedCounts?: ExtractedMatrixPromptCounts;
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
    params.grade && params.grade >= 6 && params.grade <= 12
      ? Math.round(params.grade)
      : hints.grade;
  const examType = params.examType || hints.examType;
  const profile = getDefaultMatrix7991Profile(subject, examType);

  const durationMinutes =
    params.durationMinutes && params.durationMinutes >= 15
      ? Math.round(params.durationMinutes)
      : hints.durationMinutes || profile.defaultDurationMinutes;

  const targetRatios: MatrixRatioTarget = params.targetRatios
    ? {
        biet:
          params.targetRatios.biet !== undefined
            ? Math.max(0, Math.round(Number(params.targetRatios.biet) || 0))
            : 40,
        hieu:
          params.targetRatios.hieu !== undefined
            ? Math.max(0, Math.round(Number(params.targetRatios.hieu) || 0))
            : 30,
        vandung:
          params.targetRatios.vandung !== undefined
            ? Math.max(0, Math.round(Number(params.targetRatios.vandung) || 0))
            : 20,
        vandungCao:
          params.targetRatios.vandungCao !== undefined
            ? Math.max(0, Math.round(Number(params.targetRatios.vandungCao) || 0))
            : 10,
      }
    : hints.targetRatios;
  const includeVdc = targetRatios.vandungCao > 0;

  const requestedCounts: ExtractedMatrixPromptCounts = {
    ...(hints.requestedCounts || {}),
    ...(params.requestedCounts || {}),
  };
  const hasRequestedCounts = Object.values(requestedCounts).some(
    (v) => typeof v === 'number' && !Number.isNaN(v)
  );

  const baseFormats = params.enabledFormats || hints.enabledFormats || profile.enabledFormats;
  const enabledFormats: Matrix7991EnabledFormats = {
    mc:
      requestedCounts.mc !== undefined
        ? requestedCounts.mc > 0
        : typeof baseFormats.mc === 'boolean'
        ? baseFormats.mc
        : profile.enabledFormats.mc,
    tf:
      requestedCounts.tf !== undefined
        ? requestedCounts.tf > 0
        : typeof baseFormats.tf === 'boolean'
        ? baseFormats.tf
        : profile.enabledFormats.tf,
    sa:
      requestedCounts.sa !== undefined
        ? requestedCounts.sa > 0
        : typeof baseFormats.sa === 'boolean'
        ? baseFormats.sa
        : profile.enabledFormats.sa,
    es:
      requestedCounts.es !== undefined
        ? requestedCounts.es > 0
        : typeof baseFormats.es === 'boolean'
        ? baseFormats.es
        : profile.enabledFormats.es,
  };

  const basePoints =
    params.pointsConfig || hints.pointsConfig || profile.pointsConfig;
  const pointsConfig: Matrix7991PointsConfig = {
    mcPerItem:
      Number(basePoints.mcPerItem) > 0
        ? Number(basePoints.mcPerItem)
        : profile.pointsConfig.mcPerItem,
    tfPerCommand:
      Number(basePoints.tfPerCommand) > 0
        ? Number(basePoints.tfPerCommand)
        : profile.pointsConfig.tfPerCommand,
    saPerItem:
      Number(basePoints.saPerItem) > 0
        ? Number(basePoints.saPerItem)
        : profile.pointsConfig.saPerItem,
    esTotalTarget:
      basePoints.esTotalTarget !== undefined
        ? Number(basePoints.esTotalTarget)
        : profile.pointsConfig.esTotalTarget,
  };

  const isCustomUserRatio =
    params.targetRatios !== undefined &&
    !(
      (targetRatios.biet === 40 &&
        targetRatios.hieu === 30 &&
        targetRatios.vandung === 30 &&
        targetRatios.vandungCao === 0) ||
      (targetRatios.biet === 40 &&
        targetRatios.hieu === 30 &&
        targetRatios.vandung === 20 &&
        targetRatios.vandungCao === 10)
    );
  const shouldRebalanceToRatios =
    params.matchTargetRatios === true ||
    (params.matchTargetRatios !== false &&
      (Boolean(hints.hasExplicitRatiosInPrompt) || isCustomUserRatio));

  const nlList = SUBJECT_COMPETENCY_CODES[subject]
    .map((c) => `${c.code} (${c.name})`)
    .join(', ');

  const promptLowerForLevel = (params.promptText || '').toLowerCase();
  const hasExplicitLevelSpecInPrompt =
    /\b\d+\s*(câu|ý|lệnh)?\s*(nb|nhận\s*biết|biết|th|thông\s*hiểu|hiểu|vd|vận\s*dụng(\s*cao)?|vdc)\b/i.test(
      promptLowerForLevel
    ) ||
    /(trắc\s*nghiệm|nhiều\s*lựa\s*chọn|đúng[\s\/-]*sai|trả\s*lời\s*ngắn|tự\s*luận|phần\s*(i|1|ii|2|iii|3|iv|4))[^\n.;]{0,100}\b(nb|nhận\s*biết|th|thông\s*hiểu|vd|vận\s*dụng|vdc)\b/i.test(
      promptLowerForLevel
    );

  const formatConstraintLines: string[] = [];
  if (enabledFormats.mc) {
    const reqMcNote =
      requestedCounts.mc !== undefined
        ? ` — YÊU CẦU BẮT BUỘC ĐÚNG ${requestedCounts.mc} CÂU TN`
        : '';
    formatConstraintLines.push(
      `- "mc" (TNKQ Nhiều lựa chọn, ${pointsConfig.mcPerItem}đ/câu${reqMcNote}): TUÂN THỦ 100% mô tả của giáo viên về số câu ở từng mức (cho phép cả Vận dụng / Vận dụng cao nếu mô tả có yêu cầu); nếu mô tả không chỉ định riêng thì phân bổ hợp lý các mức để tổng toàn bài đạt tỉ lệ ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}-${targetRatios.vandungCao}. KHÔNG tự ý ép 8 NB + 4 TH.`
    );
  } else {
    formatConstraintLines.push('- "mc" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.tf) {
    const reqTfNote =
      requestedCounts.tf !== undefined
        ? ` — YÊU CẦU BẮT BUỘC ĐÚNG ${requestedCounts.tf} CÂU ĐÚNG-SAI = ${requestedCounts.tf * 4} LỆNH HỎI`
        : '';
    formatConstraintLines.push(
      `- "tf" (TNKQ Đúng - Sai, 4 ý/câu, quy đổi ${pointsConfig.tfPerCommand}đ/lệnh hỏi, tổng số lệnh là BỘI SỐ CỦA 4${reqTfNote}): ĐIỀN CHÍNH XÁC số lệnh theo từng mức nếu mô tả của giáo viên có chỉ định (KHÔNG tự ý ép 1 NB + 2 TH + 1 VD); nếu mô tả không chỉ định riêng thì phân bổ để tổng % toàn bài khớp mục tiêu ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}-${targetRatios.vandungCao}.`
    );
  } else {
    formatConstraintLines.push('- "tf" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.sa) {
    const reqSaNote =
      requestedCounts.sa !== undefined
        ? ` — YÊU CẦU BẮT BUỘC ĐÚNG ${requestedCounts.sa} CÂU TLN`
        : '';
    formatConstraintLines.push(
      `- "sa" (TNKQ Trả lời ngắn, ${pointsConfig.saPerItem}đ/câu${reqSaNote}): ĐIỀN CHÍNH XÁC số câu ở từng mức (kể cả Biết / Hiểu / Vận dụng / Vận dụng cao) đúng theo mô tả của giáo viên; nếu mô tả không chỉ định riêng thì phân bổ để góp phần đạt tỉ lệ ${targetRatios.biet}-${targetRatios.hieu}-${targetRatios.vandung}-${targetRatios.vandungCao}. KHÔNG tự ý ép 3 VD + 1 VDC.`
    );
  } else {
    formatConstraintLines.push('- "sa" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  if (enabledFormats.es) {
    const reqEsNote =
      requestedCounts.es !== undefined
        ? ` — YÊU CẦU BẮT BUỘC ĐÚNG ${requestedCounts.es} CÂU TỰ LUẬN`
        : '';
    const targetEsPts =
      enabledFormats.mc || enabledFormats.tf || enabledFormats.sa
        ? pointsConfig.esTotalTarget
        : 10;
    formatConstraintLines.push(
      `- "es" (Tự luận, tổng điểm mục tiêu ${targetEsPts}đ${reqEsNote}): ĐIỀN ĐÚNG SỐ CÂU vào biet/hieu/vandung/vandungCao (kể cả Biết / Hiểu nếu mô tả yêu cầu) và "esPoints" đúng theo mô tả của giáo viên sao cho tổng điểm tự luận đạt ${targetEsPts}đ và tổng điểm toàn bài đạt 10,00đ! KHÔNG tự ý ép 2 VD + 1 VDC.`
    );
  } else {
    formatConstraintLines.push('- "es" ĐANG TẮT -> đặt TẤT CẢ biet=0, hieu=0, vandung=0, vandungCao=0.');
  }

  const subjectSpecificGuidance =
    subject === 'Ngữ văn'
      ? `ĐẶC THÙ MÔN NGỮ VĂN THEO CV 7991 (SGK KẾT NỐI TRI THỨC):
- BẮT BUỘC chia đúng 2 Chủ đề lớn trong "chapters":
  + Chương 1: "I. ĐỌC HIỂU (Ngữ liệu ngoài SGK)" — thường gồm 4,0 điểm (VD: 4–5 câu Đọc hiểu với các mức Biết, Hiểu, Vận dụng).
  + Chương 2: "II. VIẾT" — thường gồm 6,0 điểm (gồm Viết đoạn văn NLXH 2,0đ và Viết bài văn NLVH 4,0đ, phân bổ "esPoints" sao cho tổng cả đề đạt Biết ~${targetRatios.biet}%, Hiểu ~${targetRatios.hieu}%, Vận dụng ~${targetRatios.vandung}%${includeVdc ? `, Vận dụng cao ~${targetRatios.vandungCao}%` : ''}).
- Chỉ dùng cột Tự luận ("es"), các dạng "mc", "tf", "sa" đều bằng 0.`
      : subject === 'Tiếng Anh'
      ? `ĐẶC THÙ MÔN TIẾNG ANH THEO CV 7991 (GLOBAL SUCCESS — KẾT NỐI TRI THỨC):
- Tuyệt đối KHÔNG dùng Đúng-Sai 4 ý ("tf") hay Trả lời ngắn ("sa") trừ khi giáo viên yêu cầu rõ.
- Chia các Chủ đề / Mạch kỹ năng chuẩn Tiếng Anh GDPT 2018 gắn với chủ điểm Units SGK Global Success lớp ${grade} (${enabledFormats.es ? 'bao gồm phần Viết Writing' : '100% TNKQ Nhiều lựa chọn'}).`
      : subject === 'Lịch sử' || subject === 'GDKT & PL' || subject === 'Công nghệ'
      ? `ĐẶC THÙ MÔN ${subject.toUpperCase()} THEO CV 7991 (SGK KẾT NỐI TRI THỨC):
- Chia rõ các Chủ đề / Chương và Bài học đúng sách giáo khoa Kết nối tri thức với cuộc sống lớp ${grade} kỳ "${examType}". Dạng Đúng - Sai ("tf") gắn với đoạn trích tư liệu hoặc tình huống thực tiễn.`
      : `ĐẶC THÙ MÔN ${subject.toUpperCase()} THEO CV 7991 (SGK KẾT NỐI TRI THỨC):
- Chia rõ các Chương / Chủ đề và Bài học chuẩn Chương trình GDPT 2018 — Bộ SGK Kết nối tri thức với cuộc sống đúng lớp ${grade} và đúng kỳ "${examType}".`;

  const periodicAllocationRuleBlock = `\nNGUYÊN TẮC PHÂN BỔ MỨC ĐỘ NHẬN THỨC (TUÂN THỦ MÔ TẢ 100%):\n${PERIODIC_FORMAT_COGNITIVE_RULES}\n- Tỉ lệ tham chiếu khi mô tả không ghi rõ số câu theo từng phần: Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}% - Vận dụng cao ${targetRatios.vandungCao}% (Tổng = 100%). TUYỆT ĐỐI KHÔNG tự ý áp khuôn cố định (8 NB + 4 TH, 1 NB + 2 TH + 1 VD, 3 VD + 1 VDC, 2 VD + 1 VDC) trái với mô tả của người ra đề.`;

  const knttCurriculumRef = formatKnttCurriculumPromptReference({
    subject,
    grade,
    examType,
    promptText: params.promptText,
  });

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(subject, 'matrix')} am hiểu tường tận Công văn số 7991/BGDĐT-GDTrH ngày 17/12/2024 của Bộ GD&ĐT và Chương trình GDPT 2018 — bộ SGK Kết nối tri thức với cuộc sống.

NHIỆM VỤ: Xây dựng đồng thời KHUNG MA TRẬN & BẢN ĐẶC TẢ ĐỀ KIỂM TRA ĐỊNH KÌ cho:
- Môn học: ${subject} · Khối lớp: ${grade} · Bộ sách: CT GDPT 2018 — SGK Kết nối tri thức với cuộc sống
- Kỳ kiểm tra / Loại đề: ${examType} · Thời gian làm bài: ${durationMinutes} phút
- Chế độ mức độ nhận thức: ${
    includeVdc
      ? `4 mức (Biết – Hiểu – Vận dụng – Vận dụng cao, tỷ lệ mục tiêu BẮT BUỘC: Biết ${targetRatios.biet}% - Hiểu ${targetRatios.hieu}% - Vận dụng ${targetRatios.vandung}% - Vận dụng cao ${targetRatios.vandungCao}%; câu Vận dụng cao ghi rõ YCCĐ vào "vandungCaoYccd").`
      : `3 mức chuẩn CV 7991 (Biết ${targetRatios.biet}% – Hiểu ${targetRatios.hieu}% – Vận dụng ${targetRatios.vandung}% -> ĐẶT TẤT CẢ vandungCao = 0 và vandungCaoYccd = "").`
  }${periodicAllocationRuleBlock}
- Mã năng lực đặc thù môn ${subject} hợp lệ để điền vào Bản đặc tả: ${nlList}.

${knttCurriculumRef ? `${knttCurriculumRef}\n` : ''}
RÀNG BUỘC CẤU TRÚC DẠNG THỨC & TỔNG ĐIỂM 10,00:
${formatConstraintLines.join('\n')}

${subjectSpecificGuidance}

QUY TẮC NỘI DUNG BẢN ĐẶC TẢ (CỘT "spec" TRONG MỖI ĐƠN VỊ KIẾN THỨC):
- Phải bám sát ĐÚNG phạm vi kiến thức bộ Kết nối tri thức lớp ${grade} kỳ "${examType}" (tuyệt đối không đưa chương/bài của lớp khác hay môn khác!).
- Trường "bietYccd", "hieuYccd", "vandungYccd"${includeVdc ? ', "vandungCaoYccd"' : ''}: viết bằng tiếng Việt chuẩn mực theo động từ đo lường được trong Chương trình GDPT 2018 (nếu một mức có số lượng câu/lệnh > 0 thì BẮT BUỘC phải có Yêu cầu cần đạt cụ thể tương ứng; nếu bằng 0 có thể mô tả ngắn hoặc để trống "").
- Trường "competencyCodes": liệt kê mã năng lực đặc thù tương ứng (VD: "TD, GQ").

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO SCHEMA (không bọc markdown).`;

  const requestedSummaryParts = [
    requestedCounts.mc !== undefined ? `${requestedCounts.mc} câu TN` : null,
    requestedCounts.tf !== undefined ? `${requestedCounts.tf} câu Đúng/Sai (${requestedCounts.tf * 4} lệnh)` : null,
    requestedCounts.sa !== undefined ? `${requestedCounts.sa} câu TLN` : null,
    requestedCounts.es !== undefined ? `${requestedCounts.es} câu Tự luận` : null,
  ].filter(Boolean);

  const userPrompt = [
    `MÔ TẢ / YÊU CẦU TỪ GIÁO VIÊN:\n${params.promptText.trim() || `Lập khung ma trận và bản đặc tả đề ${examType} môn ${subject} lớp ${grade} bộ Kết nối tri thức (${durationMinutes} phút).`}`,
    `THÔNG SỐ CỐ ĐỊNH BẮT BUỘC:\n- Môn: ${subject}\n- Lớp: ${grade}\n- Bộ SGK: Kết nối tri thức với cuộc sống (CT GDPT 2018)\n- Kỳ: ${examType}\n- Thời gian: ${durationMinutes} phút\n- Tỷ lệ mục tiêu (NB-TH-VD-VDC): ${targetRatios.biet}% - ${targetRatios.hieu}% - ${targetRatios.vandung}% - ${targetRatios.vandungCao}%\n- Dạng thức bật: mc=${enabledFormats.mc}, tf=${enabledFormats.tf}, sa=${enabledFormats.sa}, es=${enabledFormats.es}${
      requestedSummaryParts.length > 0
        ? `\n- Số câu chính xác theo mô tả: ${requestedSummaryParts.join('; ')}`
        : ''
    }.`,
  ].join('\n\n');

  const { data: rawData, modelUsed } = await generateStructuredJsonWithFallback<Partial<Matrix7991Document>>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    responseSchema: MATRIX_7991_SCHEMA,
    modelChain: GEMINI_CONVERT_MODEL_CHAIN,
    strictChainOnly: true,
    overloadRetryDelayMs: 0,
    temperature: 0.15,
    maxOutputTokens: 8192,
    firstChunkTimeoutMs: 9_500,
    attemptTimeoutMs: 16_000,
    totalBudgetMs: 42_000,
  });

  const merged = normalizeMatrix7991Document({
    ...rawData,
    subject,
    grade,
    examType,
    durationMinutes,
    bookSeries: 'CT GDPT 2018 — SGK Kết nối tri thức với cuộc sống',
    promptText: params.promptText,
    targetRatios,
    enabledFormats,
    pointsConfig,
    modelUsed,
  });

  const withExactCounts = hasRequestedCounts
    ? reconcileMatrixRequestedCounts(merged, requestedCounts, enabledFormats, pointsConfig)
    : merged;

  const shouldSkipRatioRebalance =
    hasExplicitLevelSpecInPrompt && params.matchTargetRatios !== true;
  const finalDoc =
    shouldRebalanceToRatios && !shouldSkipRatioRebalance
      ? rebalanceMatrixToTargetRatios(withExactCounts, targetRatios)
      : balanceMatrixCountsIfNeeded(withExactCounts);

  return {
    matrix: finalDoc,
    modelUsed,
  };
}
