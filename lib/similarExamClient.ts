'use client';

import {
  appendPartQuestionsImmutable,
  collectExamTopicSnippets,
} from './generationCheckpoint';
import { serializeQuestionForAi } from './examMapper';
import { sanitizeFriendlyErrorMessage } from './geminiError';
import type {
  ExamSolveScope,
  ParsedExamData,
  QuestionPart,
} from './types';

export interface SimilarGenerationBatchPartConfig {
  part: QuestionPart;
  label: string;
  maxBatchSize: number;
}

export const SIMILAR_PART_BATCH_CONFIG: SimilarGenerationBatchPartConfig[] = [
  { part: 'multiple_choice', label: 'Phần Trắc nghiệm', maxBatchSize: 8 },
  { part: 'true_false', label: 'Phần Đúng/Sai', maxBatchSize: 2 },
  { part: 'short_answer', label: 'Phần Trả lời ngắn', maxBatchSize: 1 },
  { part: 'essay', label: 'Phần Tự luận', maxBatchSize: 1 },
];

export interface SimilarVariantGenerationResult {
  exam: ParsedExamData;
  modelUsed: string;
}

export async function generateSimilarExamVariantClient(params: {
  sourceExam: ParsedExamData;
  targetTitle: string;
  variantIndex: number;
  totalVariants: number;
  variationMode?: 'numbers_and_expressions' | 'equivalent_matrix';
  solveScope?: ExamSolveScope;
  customInstruction?: string;
  geminiApiKey?: string;
  avoidTopics?: string[];
  onProgress?: (info: {
    completedBatches: number;
    totalBatches: number;
    percent: number;
    message: string;
  }) => void;
}): Promise<SimilarVariantGenerationResult> {
  const variationMode = params.variationMode || 'numbers_and_expressions';
  const jobs: Array<{
    part: QuestionPart;
    partLabel: string;
    startQuestionNumber: number;
    totalInSection: number;
    questions: Record<string, unknown>[];
  }> = [];

  for (const cfg of SIMILAR_PART_BATCH_CONFIG) {
    const list = params.sourceExam[cfg.part] || [];
    if (list.length === 0) continue;
    for (let offset = 0; offset < list.length; offset += cfg.maxBatchSize) {
      const slice = list
        .slice(offset, offset + cfg.maxBatchSize)
        .map((q, idx) =>
          serializeQuestionForAi(q, offset + idx + 1) as unknown as Record<string, unknown>
        );
      jobs.push({
        part: cfg.part,
        partLabel: cfg.label,
        startQuestionNumber: offset + 1,
        totalInSection: list.length,
        questions: slice,
      });
    }
  }

  if (jobs.length === 0) {
    throw new Error('File đề gốc không có câu hỏi hợp lệ để sinh đề tương tự.');
  }

  const scopeNote =
    params.solveScope === 'essay_and_vdc'
      ? 'Yêu cầu phạm vi lời giải: Chỉ giải chi tiết phần Tự luận (kèm Rubric) và câu mức Vận dụng cao (VDC); các câu NB/TH/VD còn lại chỉ cần nêu đáp án đúng ngắn gọn.'
      : params.solveScope === 'all'
      ? 'Yêu cầu phạm vi lời giải: Giải chi tiết từng bước cho toàn bộ câu hỏi.'
      : '';
  const extraDescription = [
    params.sourceExam.description || '',
    scopeNote,
    params.customInstruction?.trim()
      ? `Yêu cầu bổ sung của giáo viên: ${params.customInstruction.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  let accumulated: ParsedExamData = {
    title: params.targetTitle,
    description: params.sourceExam.description || '',
    ...(params.sourceExam.subject ? { subject: params.sourceExam.subject } : {}),
    multiple_choice: [],
    true_false: [],
    short_answer: [],
    essay: [],
  };

  let lastModelUsed = 'gemini-2.5-flash';
  const avoidTopics = [...(params.avoidTopics || [])];

  for (let bIdx = 0; bIdx < jobs.length; bIdx += 1) {
    const job = jobs[bIdx];
    const startPct = Math.round((bIdx / jobs.length) * 100);
    params.onProgress?.({
      completedBatches: bIdx,
      totalBatches: jobs.length,
      percent: startPct,
      message: `Đề ${params.variantIndex}/${params.totalVariants} · ${job.partLabel} (câu ${job.startQuestionNumber}–${
        job.startQuestionNumber + job.questions.length - 1
      })`,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const trimmedKey = (params.geminiApiKey || '').trim();
    if (trimmedKey) {
      headers['x-gemini-api-key'] = trimmedKey;
    }

    const res = await fetch('/api/exams/generate-similar', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        part: job.part,
        variationMode,
        subject: params.sourceExam.subject || 'Toán học',
        examTitle: params.targetTitle,
        sourceTitle: params.sourceExam.title,
        examDescription: extraDescription,
        variantIndex: params.variantIndex,
        totalVariants: params.totalVariants,
        startQuestionNumber: job.startQuestionNumber,
        totalInSection: job.totalInSection,
        sourceQuestions: job.questions,
        avoidTopics: avoidTopics.slice(-24),
        variationSeed: `${Date.now()}_${params.variantIndex}_${bIdx}`,
        ...(trimmedKey ? { geminiApiKey: trimmedKey } : {}),
      }),
    });

    const rawText = await res.text();
    let payload: {
      error?: string;
      code?: string;
      modelUsed?: string;
      questions?: ParsedExamData[QuestionPart];
    } = {};
    try {
      payload = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new Error(
        res.status === 504 || /timeout|an error occurred/i.test(rawText)
          ? 'Quá trình sinh đề tương tự vượt quá thời gian chờ.'
          : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${res.status}).`
      );
    }

    if (!res.ok || !Array.isArray(payload.questions)) {
      throw new Error(
        sanitizeFriendlyErrorMessage(
          { message: payload.error, status: res.status, code: payload.code },
          `Không thể sinh đề tương tự (${job.partLabel}).`
        )
      );
    }

    if (payload.modelUsed) {
      lastModelUsed = payload.modelUsed;
    }

    accumulated = appendPartQuestionsImmutable(accumulated, job.part, payload.questions);
    const partialExamSnapshot: ParsedExamData = {
      title: params.targetTitle,
      description: '',
      multiple_choice: job.part === 'multiple_choice' ? (payload.questions as ParsedExamData['multiple_choice']) : [],
      true_false: job.part === 'true_false' ? (payload.questions as ParsedExamData['true_false']) : [],
      short_answer: job.part === 'short_answer' ? (payload.questions as ParsedExamData['short_answer']) : [],
      essay: job.part === 'essay' ? (payload.questions as ParsedExamData['essay']) : [],
    };
    const newTopics = collectExamTopicSnippets(partialExamSnapshot);
    newTopics.forEach((t) => {
      if (!avoidTopics.includes(t)) avoidTopics.push(t);
    });
  }

  params.onProgress?.({
    completedBatches: jobs.length,
    totalBatches: jobs.length,
    percent: 100,
    message: `Hoàn tất đề ${params.variantIndex}/${params.totalVariants}`,
  });

  return { exam: accumulated, modelUsed: lastModelUsed };
}
