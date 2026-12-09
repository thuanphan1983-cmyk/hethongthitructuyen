import { createHash } from 'node:crypto';
import { Schema, Type, type Part } from '@google/genai';
import {
  GEMINI_FREE_MODEL_CHAIN,
  generateStructuredJsonWithFallback,
} from './gemini';
import { sanitizeFriendlyErrorMessage } from './geminiError';
import { fetchSafeImageBuffer } from './imageParts';
import {
  getSubmissionDisplayStudent,
  normalizeOpenClassName,
  normalizeOpenStudentNameKey,
} from './scoring';
import type {
  EssayIntegrityFinding,
  EssayIntegrityReviewSummary,
  ExamQuestionRecord,
  SubmissionRecord,
} from './types';

export interface SubmissionEssayImageEntry {
  submission: SubmissionRecord;
  studentIdentityKey: string;
  studentName: string;
  studentCode: string;
  className: string;
  questionId: string;
  questionNumber: number;
  imageUrl: string;
  allQuestionImages: string[];
}

interface CachedImageData {
  buffer: Buffer;
  mimeType: string;
  sha256: string;
}

const SIMILAR_PAIR_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['similar_pairs'],
  properties: {
    similar_pairs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code_a', 'code_b', 'confidence', 'reason'],
        properties: {
          code_a: { type: Type.STRING },
          code_b: { type: Type.STRING },
          confidence: { type: Type.STRING, enum: ['high', 'medium'] },
          reason: { type: Type.STRING },
        },
      },
    },
  },
};

const HANDWRITING_MISMATCH_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['checks'],
  properties: {
    checks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'mismatch', 'confidence', 'reason'],
        properties: {
          code: { type: Type.STRING },
          mismatch: { type: Type.BOOLEAN },
          confidence: { type: Type.STRING, enum: ['high', 'medium'] },
          reason: { type: Type.STRING },
        },
      },
    },
  },
};

export function getSubmissionStudentIdentityKey(sub: SubmissionRecord): string {
  if (sub.student_id) {
    return `stu:${sub.student_id}`;
  }
  const nameKey = normalizeOpenStudentNameKey(sub.custom_student_name || '');
  const classKey = normalizeOpenClassName(sub.custom_class_name || '');
  return `open:${nameKey || sub.id}::${classKey}`;
}

export function collectAllSubmissionEssayImages(sub: SubmissionRecord): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const map = sub.essay_images || {};
  for (const list of Object.values(map)) {
    if (!Array.isArray(list)) continue;
    for (const rawUrl of list) {
      const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

function normalizeUrlForExactCompare(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  return trimmed.split('#')[0];
}

/**
 * Phát hiện nhanh các cặp bài nộp của hai học sinh khác nhau bị trùng tệp ảnh gốc
 * (trùng SHA-256 nội dung ảnh hoặc trùng nguyên URL tệp ảnh). Pure deterministic, không cần AI.
 */
export function findExactDuplicateEssayFindings(params: {
  entries: SubmissionEssayImageEntry[];
  imageCache: Map<string, CachedImageData | null>;
}): {
  findings: EssayIntegrityFinding[];
  matchedPairKeys: Set<string>;
} {
  const { entries, imageCache } = params;
  const bySignature = new Map<string, SubmissionEssayImageEntry[]>();

  for (const entry of entries) {
    const cached = imageCache.get(entry.imageUrl);
    const urlNorm = normalizeUrlForExactCompare(entry.imageUrl);
    const sig = cached ? `sha256:${cached.sha256}` : urlNorm ? `url:${urlNorm}` : '';
    if (!sig) continue;
    const list = bySignature.get(sig) || [];
    list.push(entry);
    bySignature.set(sig, list);
  }

  const findings: EssayIntegrityFinding[] = [];
  const matchedPairKeys = new Set<string>();

  for (const group of Array.from(bySignature.values())) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const a = group[i];
        const b = group[j];
        if (a.studentIdentityKey === b.studentIdentityKey) continue;
        const pairKey = [a.submission.id, b.submission.id].sort().join('::');
        if (matchedPairKeys.has(pairKey)) continue;
        matchedPairKeys.add(pairKey);

        const peerImgs = collectAllSubmissionEssayImages(b.submission);
        const subImgs = collectAllSubmissionEssayImages(a.submission);

        findings.push({
          id: `sim-exact-${a.submission.id}-${b.submission.id}`,
          category: 'similar_submission',
          category_label: 'Giống nhau',
          submission_id: a.submission.id,
          student_id: a.submission.student_id,
          student_name: a.studentName,
          student_code: a.studentCode,
          class_name: a.className,
          peer_submission_id: b.submission.id,
          peer_student_id: b.submission.student_id,
          peer_student_name: b.studentName,
          peer_student_code: b.studentCode,
          peer_class_name: b.className,
          question_id: a.questionId,
          question_number: a.questionNumber,
          confidence: 'high',
          reason: `Trùng nguyên bản ảnh bài làm với em ${b.studentName} (${b.studentCode}) ở Câu tự luận ${a.questionNumber}.`,
          submission_image_url: a.imageUrl,
          comparison_image_url: b.imageUrl,
          submission_images: subImgs.length > 0 ? subImgs : [a.imageUrl],
          comparison_images: peerImgs.length > 0 ? peerImgs : [b.imageUrl],
        });
      }
    }
  }

  return { findings, matchedPairKeys };
}

export async function runPostGradingEssayIntegrityReview(params: {
  examId: string;
  examTitle?: string;
  submissions: SubmissionRecord[];
  essayQuestions: ExamQuestionRecord[];
  requestOrigin?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
}): Promise<{
  summary: EssayIntegrityReviewSummary;
  warning?: string;
}> {
  const startMs = Date.now();
  const totalBudgetMs = Math.max(15_000, params.totalBudgetMs ?? 44_000);
  const deadlineAt = startMs + totalBudgetMs;

  const eligibleSubmissions = (params.submissions || []).filter((sub) => {
    if (sub.status === 'in_progress') return false;
    return collectAllSubmissionEssayImages(sub).length > 0;
  });

  const essayQuestions = [...(params.essayQuestions || [])].sort(
    (a, b) => a.question_number - b.question_number
  );

  // Gom toàn bộ URL ảnh cần tải (ảnh bài nộp + ảnh mẫu chữ đăng ký)
  const urlsToFetch = new Set<string>();
  const sampleUrlByStudentId = new Map<string, string>();
  const allEntries: SubmissionEssayImageEntry[] = [];

  for (const sub of eligibleSubmissions) {
    const disp = getSubmissionDisplayStudent(sub);
    const idKey = getSubmissionStudentIdentityKey(sub);

    const sampleUrl =
      typeof sub.students?.handwriting_sample_url === 'string'
        ? sub.students.handwriting_sample_url.trim()
        : '';
    if (sub.student_id && sampleUrl) {
      sampleUrlByStudentId.set(sub.student_id, sampleUrl);
      urlsToFetch.add(sampleUrl);
    }

    const eqIds = Object.keys(sub.essay_images || {});
    const orderedQIds = [
      ...essayQuestions.map((eq) => eq.id).filter((id) => Boolean(sub.essay_images?.[id])),
      ...eqIds.filter((id) => !essayQuestions.some((eq) => eq.id === id)),
    ];

    for (const qId of orderedQIds) {
      const imgs = (sub.essay_images?.[qId] || [])
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter(Boolean);
      if (imgs.length === 0) continue;
      const eqMeta = essayQuestions.find((eq) => eq.id === qId);
      const qNum = eqMeta?.question_number || 1;
      for (const imgUrl of imgs) {
        urlsToFetch.add(imgUrl);
        allEntries.push({
          submission: sub,
          studentIdentityKey: idKey,
          studentName: disp.fullName,
          studentCode: disp.studentCode,
          className: disp.className,
          questionId: qId,
          questionNumber: qNum,
          imageUrl: imgUrl,
          allQuestionImages: imgs,
        });
      }
    }
  }

  // Tải & băm SHA-256 ảnh theo luồng song song giới hạn 8 ảnh/lượt
  const imageCache = new Map<string, CachedImageData | null>();
  const urlList = Array.from(urlsToFetch);
  const FETCH_CONCURRENCY = 8;
  for (let i = 0; i < urlList.length; i += FETCH_CONCURRENCY) {
    if (Date.now() > deadlineAt - 8_000) break;
    const batch = urlList.slice(i, i + FETCH_CONCURRENCY);
    await Promise.all(
      batch.map(async (u) => {
        const fetched = await fetchSafeImageBuffer(u, {
          requestOrigin: params.requestOrigin,
          timeoutMs: 5_000,
          maxBytes: 4 * 1024 * 1024,
        });
        if (!fetched) {
          imageCache.set(u, null);
          return;
        }
        const sha256 = createHash('sha256').update(fetched.buffer).digest('hex');
        imageCache.set(u, { ...fetched, sha256 });
      })
    );
  }

  // Tầng 1: Trùng khớp tệp ảnh / URL tuyệt đối (không cần AI)
  const { findings: exactFindings, matchedPairKeys } = findExactDuplicateEssayFindings({
    entries: allEntries,
    imageCache,
  });

  const findings: EssayIntegrityFinding[] = [...exactFindings];
  const modelsUsed = new Set<string>();
  const aiWarnings: string[] = [];

  // Tầng 2A: So sánh trực quan bằng Gemini Vision (bài chụp lại cùng tờ giấy hoặc nét chữ & bố cục giống nhau bất thường)
  if (eligibleSubmissions.length >= 2 && essayQuestions.length > 0) {
    // Chọn 1 câu tự luận đại diện ưu tiên (hoặc tối đa 2 câu đầu để đảm bảo tốc độ trong 44s)
    const questionIdsToScan = essayQuestions.slice(0, 2);

    for (const eq of questionIdsToScan) {
      if (deadlineAt - Date.now() < 10_000) break;

      // Mỗi học sinh lấy 1 ảnh đầu tiên rõ nhất của câu tự luận này
      const perStudentEntry = new Map<string, SubmissionEssayImageEntry>();
      for (const entry of allEntries) {
        if (entry.questionId !== eq.id) continue;
        if (!imageCache.get(entry.imageUrl)) continue;
        if (!perStudentEntry.has(entry.studentIdentityKey)) {
          perStudentEntry.set(entry.studentIdentityKey, entry);
        }
      }
      const candidates = Array.from(perStudentEntry.values());
      if (candidates.length < 2) continue;

      // Chia cửa sổ tối đa 10 học sinh / request (trùng lặp nhẹ 2 bài đầu giữa các cửa sổ để bắt chéo)
      const WINDOW_SIZE = 10;
      const windows: SubmissionEssayImageEntry[][] = [];
      if (candidates.length <= WINDOW_SIZE) {
        windows.push(candidates);
      } else {
        for (let start = 0; start < candidates.length; start += WINDOW_SIZE - 2) {
          const slice = candidates.slice(start, start + WINDOW_SIZE);
          if (slice.length >= 2) windows.push(slice);
          if (start + WINDOW_SIZE >= candidates.length) break;
        }
      }

      for (const win of windows.slice(0, 3)) {
        const leftMs = deadlineAt - Date.now();
        if (leftMs < 8_000) break;

        const codeMap = new Map<string, SubmissionEssayImageEntry>();
        const parts: Part[] = [
          {
            text: `ĐỐI CHIẾU BÀI LÀM TỰ LUẬN CÂU ${eq.question_number}${
              params.examTitle ? ` (${params.examTitle})` : ''
            }.
Quan sát các ảnh bài viết tay được gắn mã S1..S${win.length} dưới đây của các học sinh khác nhau.
NHIỆM VỤ: Chỉ ra các cặp (code_a, code_b) thực sự ĐÁNG NGỜ thuộc một trong hai trường hợp:
1. Chụp lại cùng một tờ bài viết tay (góc chụp, ánh sáng, độ nghiêng hoặc cắt viền hơi khác nhưng là CÙNG MỘT TỜ GIẤY / NÉT TẨY XÓA / VỊ TRÍ ĐẶT BÚT).
2. Nét chữ viết tay (độ nghiêng, cách viết số, chữ cái) VÀ cách trình bày, bố cục dòng chữ, lời văn giống hệt nhau bất thường dấu hiệu sao chép / nhờ viết hộ.

QUY TẮC CHỐNG BÁO NHẦM:
- TUYỆT ĐỐI KHÔNG báo giống nhau chỉ vì hai học sinh giải đúng cùng công thức toán/vật lý hoặc cùng đáp số khi nét chữ, cỡ chữ, lề vở và bố cục viết hoàn toàn khác nhau.
- Nếu không có cặp nào giống nhau bất thường, trả về { "similar_pairs": [] }.`,
          },
        ];

        win.forEach((entry, idx) => {
          const img = imageCache.get(entry.imageUrl);
          if (!img) return;
          const code = `S${idx + 1}`;
          codeMap.set(code, entry);
          parts.push({ text: `[${code}] Câu ${eq.question_number}` });
          parts.push({
            inlineData: {
              data: img.buffer.toString('base64'),
              mimeType: img.mimeType,
            },
          });
        });

        try {
          const budget = Math.min(18_000, Math.max(7_000, leftMs - 1_500));
          const res = await generateStructuredJsonWithFallback<{
            similar_pairs?: Array<{
              code_a?: string;
              code_b?: string;
              confidence?: string;
              reason?: string;
            }>;
          }>({
            teacherId: params.teacherId,
            apiKey: params.apiKey,
            apiKeys: params.apiKeys,
            allowSystemKeyFallback: params.allowSystemKeyFallback,
            parts,
            systemInstruction:
              'Bạn là chuyên viên khảo thí kiểm tra tính độc lập bài làm tự luận viết tay. So sánh khách quan chữ viết, bố cục và tờ giấy làm bài; trả về DUY NHẤT JSON theo schema.',
            responseSchema: SIMILAR_PAIR_SCHEMA,
            modelChain: GEMINI_FREE_MODEL_CHAIN,
            temperature: 0.1,
            firstChunkTimeoutMs: 9_000,
            totalBudgetMs: budget,
          });
          if (res.modelUsed) modelsUsed.add(res.modelUsed);

          for (const pair of res.data?.similar_pairs || []) {
            const codeA = String(pair?.code_a || '').trim().toUpperCase();
            const codeB = String(pair?.code_b || '').trim().toUpperCase();
            const entryA = codeMap.get(codeA);
            const entryB = codeMap.get(codeB);
            if (!entryA || !entryB) continue;
            if (entryA.studentIdentityKey === entryB.studentIdentityKey) continue;

            const pairKey = [entryA.submission.id, entryB.submission.id].sort().join('::');
            if (matchedPairKeys.has(pairKey)) continue;
            matchedPairKeys.add(pairKey);

            const reason =
              String(pair?.reason || '').trim() ||
              `Nét chữ/bố cục hoặc tờ bài làm giống nhau bất thường với em ${entryB.studentName} (${entryB.studentCode}).`;
            const imgsA = collectAllSubmissionEssayImages(entryA.submission);
            const imgsB = collectAllSubmissionEssayImages(entryB.submission);

            findings.push({
              id: `sim-ai-${entryA.submission.id}-${entryB.submission.id}`,
              category: 'similar_submission',
              category_label: 'Giống nhau',
              submission_id: entryA.submission.id,
              student_id: entryA.submission.student_id,
              student_name: entryA.studentName,
              student_code: entryA.studentCode,
              class_name: entryA.className,
              peer_submission_id: entryB.submission.id,
              peer_student_id: entryB.submission.student_id,
              peer_student_name: entryB.studentName,
              peer_student_code: entryB.studentCode,
              peer_class_name: entryB.className,
              question_id: eq.id,
              question_number: eq.question_number,
              confidence: pair?.confidence === 'high' ? 'high' : 'medium',
              reason,
              submission_image_url: entryA.imageUrl,
              comparison_image_url: entryB.imageUrl,
              submission_images: imgsA.length > 0 ? imgsA : [entryA.imageUrl],
              comparison_images: imgsB.length > 0 ? imgsB : [entryB.imageUrl],
            });
          }
        } catch (err) {
          aiWarnings.push(
            sanitizeFriendlyErrorMessage(err, 'Không thể đối chiếu bài giống nhau qua AI Vision.')
          );
          break;
        }
      }
    }
  }

  // Tầng 2B: Đối chiếu bài nộp với MẪU CHỮ ĐÃ ĐĂNG KÝ của từng học sinh
  const registeredTargets: Array<{
    submission: SubmissionRecord;
    studentName: string;
    studentCode: string;
    className: string;
    sampleUrl: string;
    sampleImg: CachedImageData;
    submittedEntry: SubmissionEssayImageEntry;
    submittedImg: CachedImageData;
    allSubmittedImgs: string[];
  }> = [];

  const seenStudentSampleCheck = new Set<string>();
  for (const sub of eligibleSubmissions) {
    if (!sub.student_id) continue;
    const sampleUrl = sampleUrlByStudentId.get(sub.student_id);
    if (!sampleUrl) continue;
    const sampleImg = imageCache.get(sampleUrl);
    if (!sampleImg) continue;
    if (seenStudentSampleCheck.has(sub.id)) continue;

    const firstValidEntry = allEntries.find(
      (e) => e.submission.id === sub.id && Boolean(imageCache.get(e.imageUrl))
    );
    if (!firstValidEntry) continue;
    const submittedImg = imageCache.get(firstValidEntry.imageUrl);
    if (!submittedImg) continue;

    seenStudentSampleCheck.add(sub.id);
    const disp = getSubmissionDisplayStudent(sub);
    registeredTargets.push({
      submission: sub,
      studentName: disp.fullName,
      studentCode: disp.studentCode,
      className: disp.className,
      sampleUrl,
      sampleImg,
      submittedEntry: firstValidEntry,
      submittedImg,
      allSubmittedImgs: collectAllSubmissionEssayImages(sub),
    });
  }

  const SAMPLE_BATCH_SIZE = 3;
  for (let i = 0; i < registeredTargets.length; i += SAMPLE_BATCH_SIZE) {
    const leftMs = deadlineAt - Date.now();
    if (leftMs < 7_000) break;

    const batch = registeredTargets.slice(i, i + SAMPLE_BATCH_SIZE);
    const targetByCode = new Map<string, (typeof batch)[number]>();
    const parts: Part[] = [
      {
        text: `ĐỐI CHIẾU CHỮ VIẾT TAY VỚI MẪU ĐĂNG KÝ CỦA HỌC SINH.
Dưới đây gồm ${batch.length} học sinh (mã H1..H${batch.length}). Với mỗi học sinh, có đúng 2 ảnh:
- Ảnh A: [MẪU CHỮ ĐĂNG KÝ của mã Hi]
- Ảnh B: [BÀI NỘP TỰ LUẬN của mã Hi]

NHIỆM VỤ: Đánh giá xem Ảnh B (bài nộp) có dấu hiệu rõ rệt KHÔNG PHẢI CÙNG MỘT NGƯỜI VIẾT so với Ảnh A (mẫu chữ đã đăng ký) hay không.
HƯỚNG DẪN ĐÁNH GIÁ CHÍNH XÁC (TRÁNH KẾT LUẬN OAN):
- Tính đến yếu tố xoay ảnh 90°/180°, ánh sáng, độ dày ngòi bút, giấy ô ly vs giấy kẻ ngang và tốc độ viết vội khi thi.
- So sánh đặc trưng kết cấu nét chữ: độ nghiêng chủ đạo (nghiêng trái/đứng/nghiêng phải), cấu trúc chữ số (2, 4, 7, 9), nét móc khuyết (g, y, h, l), cách nối nét chữ cái, tỷ lệ chữ hoa/thường và thói quen ký hiệu toán học.
- Chỉ đặt "mismatch": true khi có sự khác biệt RÕ RỆT nhiều đặc điểm cốt lõi cho thấy khả năng cao do người khác viết hộ. Ghi "reason" ngắn gọn (1 câu) nêu rõ dấu hiệu khác biệt.`,
      },
    ];

    batch.forEach((item, idx) => {
      const code = `H${idx + 1}`;
      targetByCode.set(code, item);
      parts.push({ text: `[MẪU CHỮ ĐĂNG KÝ của ${code}]` });
      parts.push({
        inlineData: {
          data: item.sampleImg.buffer.toString('base64'),
          mimeType: item.sampleImg.mimeType,
        },
      });
      parts.push({ text: `[BÀI NỘP TỰ LUẬN của ${code}]` });
      parts.push({
        inlineData: {
          data: item.submittedImg.buffer.toString('base64'),
          mimeType: item.submittedImg.mimeType,
        },
      });
    });

    try {
      const budget = Math.min(18_000, Math.max(6_500, leftMs - 1_000));
      const res = await generateStructuredJsonWithFallback<{
        checks?: Array<{
          code?: string;
          mismatch?: boolean;
          confidence?: string;
          reason?: string;
        }>;
      }>({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        parts,
        systemInstruction:
          'Bạn là chuyên gia đối chiếu tự dạng chữ viết tay cho giáo viên xem xét. Khách quan, thận trọng, tránh báo sai oan do ánh sáng hay loại giấy; trả DUY NHẤT JSON theo schema.',
        responseSchema: HANDWRITING_MISMATCH_SCHEMA,
        modelChain: GEMINI_FREE_MODEL_CHAIN,
        temperature: 0.1,
        firstChunkTimeoutMs: 9_000,
        totalBudgetMs: budget,
      });
      if (res.modelUsed) modelsUsed.add(res.modelUsed);

      for (const chk of res.data?.checks || []) {
        if (!chk?.mismatch) continue;
        const code = String(chk.code || '').trim().toUpperCase();
        const target = targetByCode.get(code);
        if (!target) continue;

        findings.push({
          id: `hw-mismatch-${target.submission.id}`,
          category: 'handwriting_mismatch',
          category_label: 'Chữ viết không đúng đăng ký',
          submission_id: target.submission.id,
          student_id: target.submission.student_id,
          student_name: target.studentName,
          student_code: target.studentCode,
          class_name: target.className,
          question_id: target.submittedEntry.questionId,
          question_number: target.submittedEntry.questionNumber,
          confidence: chk.confidence === 'high' ? 'high' : 'medium',
          reason:
            String(chk.reason || '').trim() ||
            'Đặc điểm nét chữ và cách viết số trên bài nộp khác biệt rõ rệt so với mẫu chữ đã đăng ký.',
          submission_image_url: target.submittedEntry.imageUrl,
          comparison_image_url: target.sampleUrl,
          submission_images:
            target.allSubmittedImgs.length > 0
              ? target.allSubmittedImgs
              : [target.submittedEntry.imageUrl],
          comparison_images: [target.sampleUrl],
        });
      }
    } catch (err) {
      aiWarnings.push(
        sanitizeFriendlyErrorMessage(err, 'Không thể đối chiếu mẫu chữ đăng ký qua AI Vision.')
      );
      break;
    }
  }

  const similarCount = findings.filter((f) => f.category === 'similar_submission').length;
  const mismatchCount = findings.filter((f) => f.category === 'handwriting_mismatch').length;

  const summary: EssayIntegrityReviewSummary = {
    exam_id: params.examId,
    reviewed_at: new Date().toISOString(),
    total_essay_submissions: eligibleSubmissions.length,
    registered_samples_checked: registeredTargets.length,
    similar_count: similarCount,
    mismatch_count: mismatchCount,
    model_used:
      modelsUsed.size > 0
        ? Array.from(modelsUsed).join(', ')
        : exactFindings.length > 0
        ? 'exact-image-hash'
        : 'gemini-2.5-flash',
    findings,
  };

  return {
    summary,
    ...(aiWarnings.length > 0 ? { warning: aiWarnings[0] } : {}),
  };
}
