import {
  GoogleGenAI,
  type GenerateContentResponse,
  Part,
  Schema,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
  extractGeminiRawErrorText,
  formatUserFriendlyGeminiError,
  getHttpStatusFromError,
  isAuthErrorMessage,
  isModelNotFoundOrDeprecatedError,
  isPerDayQuotaErrorMessage,
  isPerMinuteQuotaErrorMessage,
  isRateLimitOrOverloadMessage,
  isTimeoutErrorMessage,
} from './geminiError';
import {
  MAX_TEACHER_GEMINI_KEYS,
  buildAllKeysExhaustedMessage,
  clearKeyCooldown,
  cooldownKeys,
  markKeyCooldown,
  normalizeGeminiApiKeysList,
  selectOrderedKeysRoundRobin,
} from './geminiKeyPool';
import {
  type GeminiTaskMode,
  clearDiscoveredModelsCache,
  getAvailableGeminiModels,
  mergeDiscoveredWithConfiguredChain,
} from './geminiModels';
import { ROOT_TEACHER_ID } from './adminAuth';
import { isNeonConfigured } from './neon';
import { getTeacherGeminiKeysNeon } from './neonDb';
import {
  hasQuestionTable,
  mentionsStandaloneVisualFigure,
  normalizeQuestionContent,
  stripVariationMarkdownTablesFromText,
  transposeVerticalStatsMarkdownInText,
} from './questionContent';
import {
  extractAutoFallbackFunctionGraph,
  renderFunctionGraphSvg,
  renderVariationTableSvg,
  sanitizeVariationTableData,
  stripAccidentalSvgOuterBorderFrame,
} from './mathSvgRenderer';
import type {
  AnswerSource,
  CognitiveLevel,
  EssayQuestionGrade,
  EssayRubricStep,
  ExamParseMode,
  FunctionGraphData,
  ParsedExamData,
  VariationTableData,
} from './types';

export interface GeminiModelAttempt {
  model: string;
  thinkingBudget?: number;
  thinkingLevel?: ThinkingLevel;
  useCodeExecution?: boolean;
  label?: string;
  allowPerMinuteRetry?: boolean;
}

export type GeminiModelCandidate = string | GeminiModelAttempt;

// Chuỗi Model thực tế hạn mức cao nhất của Google AI Studio Free Tier
export const GEMINI_FREE_MODEL_CHAIN = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

export const GEMINI_MATRIX_MODEL_CHAIN = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

export const GEMINI_DEEP_REASONING_CHAIN: readonly GeminiModelAttempt[] = [
  { model: 'gemini-2.5-pro', thinkingBudget: 8192 },
  { model: 'gemini-2.5-flash', thinkingBudget: 8192 },
  { model: 'gemini-2.5-flash-lite' },
] as const;

export const GEMINI_ESSAY_MODEL_CHAIN = [
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

export const GEMINI_ESSAY_PRO_MODEL = 'gemini-2.5-pro';
export const GEMINI_ESSAY_FLASH_FALLBACK_MODEL = 'gemini-2.5-flash';
export const GEMINI_ESSAY_LITE_FALLBACK_MODEL = 'gemini-2.5-flash-lite';

export const GEMINI_MODEL = GEMINI_FREE_MODEL_CHAIN[0];

export {
  GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
  buildAllKeysExhaustedMessage,
  clearDiscoveredModelsCache,
  clearKeyCooldown,
  cooldownKeys,
  extractGeminiRawErrorText,
  formatUserFriendlyGeminiError,
  getAvailableGeminiModels,
  isAuthErrorMessage,
  isModelNotFoundOrDeprecatedError,
  isPerDayQuotaErrorMessage,
  isPerMinuteQuotaErrorMessage,
  isRateLimitOrOverloadMessage,
};

export class GeminiApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
    this.code = code;
  }
}

export function shouldFallbackModel(error: unknown): boolean {
  const msg = extractGeminiRawErrorText(error);
  if (isAuthErrorMessage(msg, error)) {
    return false;
  }
  const status =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  const lower = msg.toLowerCase();
  return (
    isRateLimitOrOverloadMessage(msg) ||
    isTimeoutErrorMessage(msg) ||
    isModelNotFoundOrDeprecatedError(msg, error) ||
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 400 ||
    /\b(?:500|400)\b/.test(msg) ||
    lower.includes('invalid_argument') ||
    lower.includes('invalid argument') ||
    lower.includes('not supported') ||
    lower.includes('empty') ||
    lower.includes('syntaxerror') ||
    lower.includes('json')
  );
}

export function sanitizeParts(rawParts: Part[]): Part[] {
  return (rawParts || []).filter((part) => {
    if (!part || typeof part !== 'object') return false;
    if ('text' in part) {
      return typeof part.text === 'string' && part.text.trim().length > 0;
    }
    if ('inlineData' in part) {
      const data = part.inlineData?.data;
      const mimeType = part.inlineData?.mimeType;
      return (
        typeof data === 'string' &&
        data.trim().length > 0 &&
        typeof mimeType === 'string' &&
        mimeType.trim().length > 0
      );
    }
    return false;
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const DIRECT_AI_CLIENT_SENTINEL = '__direct_ai_client__';

export interface TeacherKeyPoolResolution {
  keys: string[];
  allowSystemKeyFallback: boolean;
}

export async function resolveTeacherApiKeyPool(params: {
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<TeacherKeyPoolResolution> {
  const explicitKeys = normalizeGeminiApiKeysList(
    [...(params.apiKeys || []), params.apiKey || ''],
    MAX_TEACHER_GEMINI_KEYS
  );

  let dbKeys: string[] = [];
  let dbAllowFallback = Boolean(params.allowSystemKeyFallback);

  if (params.teacherId && isNeonConfigured()) {
    const dbInfo = await getTeacherGeminiKeysNeon(params.teacherId).catch(() => null);
    if (dbInfo) {
      dbKeys = dbInfo.apiKeys || [];
      dbAllowFallback = dbAllowFallback || dbInfo.allowSystemKeyFallback;
    }
  }

  let merged = normalizeGeminiApiKeysList([...dbKeys, ...explicitKeys], MAX_TEACHER_GEMINI_KEYS);

  const canFallbackEnv =
    merged.length === 0 &&
    (dbAllowFallback || !params.teacherId || params.teacherId === ROOT_TEACHER_ID);

  if (canFallbackEnv) {
    const envKey = (process.env.GEMINI_API_KEY || '').trim();
    if (envKey && !envKey.includes('your-gemini-api-key')) {
      merged = [envKey];
    }
  }

  return {
    keys: merged,
    allowSystemKeyFallback: dbAllowFallback,
  };
}

function selectActiveKeysForRequest(teacherId: string | undefined, allKeys: string[]): string[] {
  if (allKeys.length === 0) {
    throw new GeminiApiError(
      'Tài khoản giáo viên chưa lưu Google Gemini API Key cá nhân. Vui lòng bấm "Cài đặt API Key" để dán mã AIzaSy... hoặc AQ.... miễn phí.',
      400,
      'MISSING_TEACHER_GEMINI_KEY'
    );
  }
  const { orderedActiveKeys, cooldownEntries } = selectOrderedKeysRoundRobin(
    teacherId || ROOT_TEACHER_ID,
    allKeys
  );
  if (orderedActiveKeys.length === 0) {
    const perMinuteOnly =
      cooldownEntries.length > 0 &&
      cooldownEntries.every(
        (c) => c.entry.reason === 'per_minute' || c.entry.reason === 'overload'
      );
    throw new GeminiApiError(
      buildAllKeysExhaustedMessage(allKeys.length, perMinuteOnly),
      429,
      perMinuteOnly ? 'GEMINI_RATE_LIMIT' : 'GEMINI_DAILY_QUOTA_EXHAUSTED'
    );
  }
  return orderedActiveKeys;
}

export async function generateStructuredJsonWithFallback<T>(params: {
  ai?: GoogleGenAI;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  parts: Part[];
  systemInstruction: string;
  responseSchema?: Schema;
  temperature?: number;
  maxOutputTokens?: number;
  modelChain?: readonly GeminiModelCandidate[];
  firstChunkTimeoutMs?: number;
  totalBudgetMs?: number;
  overloadRetryDelayMs?: number;
}): Promise<{ data: T; modelUsed: string }> {
  const cleanParts = sanitizeParts(params.parts);
  if (cleanParts.length === 0) {
    throw new GeminiApiError('Nội dung gửi lên Gemini AI bị rỗng hoặc thiếu dữ liệu.', 400);
  }

  const hasExplicitPool =
    Boolean(params.teacherId) ||
    Boolean(params.apiKeys && params.apiKeys.length > 0) ||
    Boolean(params.apiKey && params.apiKey.trim());

  let allKeys: string[] = [];
  let orderedActiveKeys: string[] = [];
  if (hasExplicitPool) {
    const resolved = await resolveTeacherApiKeyPool({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
    });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(params.teacherId, allKeys);
  } else if (params.ai) {
    orderedActiveKeys = [DIRECT_AI_CLIENT_SENTINEL];
    allKeys = [DIRECT_AI_CLIENT_SENTINEL];
  } else {
    const resolved = await resolveTeacherApiKeyPool({ allowSystemKeyFallback: true });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(undefined, allKeys);
  }

  let lastError: unknown = null;
  let sawPerDayQuota = false;
  let stopModelChain = false;
  const authFailedKeys = new Set<string>();
  const baseModels: readonly GeminiModelCandidate[] = params.modelChain?.length
    ? params.modelChain
    : GEMINI_FREE_MODEL_CHAIN;
  const inferredTaskMode: GeminiTaskMode = baseModels.some((m) =>
    (typeof m === 'string' ? m : m.model).toLowerCase().includes('pro')
  )
    ? 'deep'
    : 'fast';

  let models: GeminiModelCandidate[] = Array.from(baseModels);
  if (orderedActiveKeys[0] && orderedActiveKeys[0] !== DIRECT_AI_CLIENT_SENTINEL) {
    const discovered = await getAvailableGeminiModels(
      orderedActiveKeys[0],
      inferredTaskMode
    ).catch(() => []);
    if (discovered.length > 0) {
      models = mergeDiscoveredWithConfiguredChain(
        discovered,
        baseModels
      ) as GeminiModelCandidate[];
    }
  }

  const deadlineAt = Date.now() + (params.totalBudgetMs ?? 52_000);
  const perMinuteDelayMs = params.overloadRetryDelayMs ?? 4_000;
  const firstChunkLimit = params.firstChunkTimeoutMs ?? 20_000;

  for (let i = 0; i < models.length; i += 1) {
    const candidate = models[i];
    const model = typeof candidate === 'string' ? candidate : candidate.model;
    const thinkingBudget =
      typeof candidate === 'string' ? undefined : candidate.thinkingBudget;
    const thinkingLevel =
      typeof candidate === 'string' ? undefined : candidate.thinkingLevel;
    const isFlashLite = model.toLowerCase().includes('flash-lite');
    const thinkingConfig = !isFlashLite
      ? thinkingLevel
        ? { thinkingLevel }
        : typeof thinkingBudget === 'number' && thinkingBudget > 0
        ? { thinkingBudget }
        : undefined
      : undefined;
    const isLastModel = i === models.length - 1;

    const candidateKeys = orderedActiveKeys.filter((k) => !authFailedKeys.has(k));
    if (candidateKeys.length === 0) break;

    for (let kIdx = 0; kIdx < candidateKeys.length; kIdx += 1) {
      const currentKey = candidateKeys[kIdx];
      const isRealKey = currentKey !== DIRECT_AI_CLIENT_SENTINEL;
      const aiClient =
        isRealKey || !params.ai
          ? new GoogleGenAI({ apiKey: currentKey })
          : params.ai;
      const isLastKey = kIdx === candidateKeys.length - 1;
      const remainingMs = deadlineAt - Date.now();

      if (remainingMs <= 2500) {
        lastError =
          lastError ||
          new GeminiApiError(
            'Hết thời gian chờ phản hồi từ Gemini AI (timeout). Vui lòng thử lại hoặc tách nhỏ đề thi.',
            504,
            'GEMINI_TIMEOUT'
          );
        break;
      }

      const overallMs = Math.max(remainingMs, 2500);
      const controller = new AbortController();
      const overallTimer = setTimeout(
        () => controller.abort(new Error(`Timeout after ${overallMs}ms`)),
        overallMs
      );
      let firstChunkTimer: ReturnType<typeof setTimeout> | null = !isLastModel
        ? setTimeout(
            () => controller.abort(new Error(`First chunk timeout on ${model}`)),
            Math.min(overallMs, firstChunkLimit)
          )
        : null;

      const clearTimers = () => {
        clearTimeout(overallTimer);
        if (firstChunkTimer) {
          clearTimeout(firstChunkTimer);
          firstChunkTimer = null;
        }
      };

      try {
        const requestConfig = {
          systemInstruction: params.systemInstruction,
          temperature: params.temperature ?? 0.1,
          maxOutputTokens: params.maxOutputTokens ?? 16_384,
          responseMimeType: 'application/json' as const,
          ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
          ...(thinkingConfig ? { thinkingConfig } : {}),
          abortSignal: controller.signal,
          httpOptions: {
            timeout: overallMs,
            retryOptions: { attempts: 1 },
          },
        };

        let rawText = '';
        const streamedChunks: string[] = [];

        if (typeof aiClient.models.generateContentStream === 'function') {
          try {
            const stream = await aiClient.models.generateContentStream({
              model,
              contents: [{ role: 'user', parts: cleanParts }],
              config: requestConfig,
            });
            for await (const chunk of stream) {
              if (firstChunkTimer) {
                clearTimeout(firstChunkTimer);
                firstChunkTimer = null;
              }
              if (chunk?.text) {
                streamedChunks.push(chunk.text);
              }
            }
            rawText = streamedChunks.join('');
          } catch (streamErr) {
            if (firstChunkTimer) {
              clearTimeout(firstChunkTimer);
              firstChunkTimer = null;
            }
            const streamErrMsg =
              streamErr instanceof Error ? streamErr.message : String(streamErr || '');
            const partialStreamText = streamedChunks.join('');

            const isStreamTruncated =
              !controller.signal.aborted &&
              !isAuthErrorMessage(streamErrMsg, streamErr) &&
              /incomplete json segment|response body is empty|terminated|premature close|unexpected end/i.test(
                streamErrMsg
              );

            if (isStreamTruncated) {
              let recovered = false;
              if (
                deadlineAt - Date.now() > 4_000 &&
                typeof aiClient.models.generateContent === 'function'
              ) {
                try {
                  const unaryResp = await aiClient.models.generateContent({
                    model,
                    contents: [{ role: 'user', parts: cleanParts }],
                    config: requestConfig,
                  });
                  rawText = unaryResp.text || '';
                  recovered = Boolean(rawText);
                } catch {
                  // Tiếp tục cứu phần stream đã nhận nếu có
                }
              }

              if (!recovered && partialStreamText.trim().length > 40) {
                rawText = partialStreamText;
                recovered = true;
              }

              if (!recovered) {
                throw streamErr;
              }
            } else {
              throw streamErr;
            }
          }
        } else {
          const response = await aiClient.models.generateContent({
            model,
            contents: [{ role: 'user', parts: cleanParts }],
            config: requestConfig,
          });
          rawText = response.text || '';
        }

        if (!rawText) {
          throw new Error(`Model ${model} returned empty response text.`);
        }

        const data = safeParseJson<T>(rawText);
        if (isRealKey) {
          clearKeyCooldown(currentKey);
        }
        const usedLabel = thinkingConfig
          ? thinkingLevel
            ? `${model} (thinking ${String(thinkingLevel).toLowerCase()})`
            : `${model} (thinking ${thinkingBudget})`
          : model;
        return { data, modelUsed: usedLabel };
      } catch (error) {
        lastError = error;
        const errMsg = extractGeminiRawErrorText(error);
        console.warn(`[Gemini AI] Lỗi model ${model} (Key ${kIdx + 1}/${candidateKeys.length}):`, errMsg.slice(0, 220));

        if (isAuthErrorMessage(errMsg, error)) {
          authFailedKeys.add(currentKey);
          if (isRealKey) markKeyCooldown(currentKey, 'auth');
          if (!isLastKey) continue; // Nhảy ngay sang key kế tiếp (< 0.5s)
          break;
        }

        if (isPerDayQuotaErrorMessage(errMsg)) {
          sawPerDayQuota = true;
          if (isRealKey) markKeyCooldown(currentKey, 'per_day');
          if (!isLastKey) continue; // Nhảy ngay sang key kế tiếp (< 0.5s)
          break;
        }

        if (
          isRateLimitOrOverloadMessage(errMsg) &&
          !isModelNotFoundOrDeprecatedError(errMsg, error)
        ) {
          const is503 =
            errMsg.includes('503') || /unavailable|overloaded|high demand/i.test(errMsg);
          if (isRealKey) markKeyCooldown(currentKey, is503 ? 'overload' : 'per_minute');
          if (!isLastKey) {
            // Có key dự phòng -> nhảy ngay sang key kế tiếp (< 0.5s), không chờ vô ích
            continue;
          }
          const msLeft = deadlineAt - Date.now();
          if (
            !isLastModel &&
            candidateKeys.length === 1 &&
            perMinuteDelayMs > 0 &&
            msLeft > perMinuteDelayMs + 4_000
          ) {
            await sleep(Math.min(perMinuteDelayMs, msLeft - 4_000));
          }
          break;
        }

        if (!shouldFallbackModel(error)) {
          stopModelChain = true;
          break;
        }
        break;
      } finally {
        clearTimers();
      }
    }

    if (stopModelChain || deadlineAt - Date.now() <= 3000) {
      break;
    }
  }

  if (lastError instanceof GeminiApiError) {
    throw lastError;
  }

  const finalRawMsg = extractGeminiRawErrorText(lastError);
  if (
    orderedActiveKeys.length > 0 &&
    authFailedKeys.size >= orderedActiveKeys.length
  ) {
    const authErr = formatUserFriendlyGeminiError(lastError);
    throw new GeminiApiError(authErr.message, 401, authErr.code);
  }
  const allDailyExhausted =
    sawPerDayQuota &&
    (isPerDayQuotaErrorMessage(finalRawMsg) || isRateLimitOrOverloadMessage(finalRawMsg));
  if (allDailyExhausted) {
    const realCount = allKeys.filter((k) => k !== DIRECT_AI_CLIENT_SENTINEL).length || 1;
    throw new GeminiApiError(
      buildAllKeysExhaustedMessage(realCount, false),
      429,
      'GEMINI_DAILY_QUOTA_EXHAUSTED'
    );
  }
  const friendly = formatUserFriendlyGeminiError(lastError, {
    allDailyExhausted: false,
    fallbackMessage: 'Không thể nhận phản hồi từ Gemini AI. Vui lòng thử lại sau ít giây.',
  });
  throw new GeminiApiError(friendly.message, friendly.status, friendly.code);
}

export interface GeminiModelFallbackPayload<TTransformed = GenerateContentResponse> {
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
  config?: Omit<
    NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>,
    'abortSignal'
  >;
  totalBudgetMs?: number;
  perAttemptTimeoutMs?:
    | number
    | ((model: string, remainingMs: number, candidate: GeminiModelCandidate) => number);
  perMinuteDelayMs?: number;
  allowSameModelPerMinuteRetry?: boolean;
  aiClient?: GoogleGenAI;
  transformResponse?: (
    response: GenerateContentResponse,
    model: string,
    candidate: GeminiModelCandidate
  ) => TTransformed;
}

export interface GeminiModelFallbackResult<TTransformed = GenerateContentResponse> {
  response: GenerateContentResponse;
  transformed: TTransformed;
  modelUsed: string;
  rawModel: string;
  attemptIndex: number;
  fallbackFromDailyQuota: boolean;
  keyIndexUsed?: number;
}

/**
 * Cơ chế xoay vòng nhiều Key (Round-Robin) + Tự động chuyển Key & Model tức thì (`< 0.5s`):
 * - Lấy danh sách key hoạt động của giáo viên (bỏ qua key đang trong `cooldownKeys`).
 * - Luân phiên đều Key 1 -> Key 2 -> Key 3... qua mỗi lượt gọi để tránh chạm RPM.
 * - Khi gặp 429 ("PerDay" -> nghỉ 1 giờ, "PerMinute" -> nghỉ 60s), 403 hoặc 503:
 *   đánh dấu vào `cooldownKeys` và nhảy ngay sang key kế tiếp trong `< 0.5s`.
 * - Khi mọi key đều hết hạn mức trên model đầu, dự phòng qua chuỗi model kế tiếp (`gemini-2.5-pro` -> `gemini-2.5-flash` -> `gemini-2.5-flash-lite`).
 * - Tuyệt đối không rò rỉ JSON lỗi thô của Google ra giao diện.
 */
export async function callGeminiSmart<TTransformed = GenerateContentResponse>(
  teacherId: string | undefined,
  payload: GeminiModelFallbackPayload<TTransformed>,
  modelChain: readonly GeminiModelCandidate[] = GEMINI_FREE_MODEL_CHAIN,
  options?: {
    apiKey?: string;
    apiKeys?: string[];
    allowSystemKeyFallback?: boolean;
    taskMode?: GeminiTaskMode;
    skipAutoDiscovery?: boolean;
  }
): Promise<GeminiModelFallbackResult<TTransformed>> {
  const hasExplicitPool =
    Boolean(teacherId) ||
    Boolean(options?.apiKeys && options.apiKeys.length > 0) ||
    Boolean(options?.apiKey && options.apiKey.trim());

  let allKeys: string[] = [];
  let orderedActiveKeys: string[] = [];

  if (hasExplicitPool) {
    const resolved = await resolveTeacherApiKeyPool({
      teacherId,
      apiKey: options?.apiKey,
      apiKeys: options?.apiKeys,
      allowSystemKeyFallback: options?.allowSystemKeyFallback,
    });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(teacherId, allKeys);
  } else if (payload.aiClient) {
    orderedActiveKeys = [DIRECT_AI_CLIENT_SENTINEL];
    allKeys = [DIRECT_AI_CLIENT_SENTINEL];
  } else {
    const resolved = await resolveTeacherApiKeyPool({ allowSystemKeyFallback: true });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(undefined, allKeys);
  }

  const baseChain: readonly GeminiModelCandidate[] =
    modelChain && modelChain.length > 0 ? modelChain : GEMINI_FREE_MODEL_CHAIN;

  const hasToolsInPayload =
    Array.isArray((payload.config as Record<string, unknown> | undefined)?.tools) &&
    ((payload.config as Record<string, unknown>).tools as unknown[]).length > 0;
  const resolvedTaskMode: GeminiTaskMode =
    options?.taskMode ||
    (hasToolsInPayload ||
    baseChain.some((c) =>
      (typeof c === 'string' ? c : c.model).toLowerCase().includes('pro')
    )
      ? 'deep'
      : 'fast');

  // Tự động dò model khả dụng thật trên Google Gemini v1beta/models (cache 10 phút)
  const discoveredByKey = new Map<string, string[]>();
  let models: GeminiModelCandidate[] = Array.from(baseChain);

  if (!options?.skipAutoDiscovery) {
    const realKeysToDiscover = orderedActiveKeys.filter(
      (k) => k !== DIRECT_AI_CLIENT_SENTINEL
    );
    if (realKeysToDiscover.length > 0) {
      const discoveredLists = await Promise.all(
        realKeysToDiscover.map((k) =>
          getAvailableGeminiModels(k, resolvedTaskMode).catch(() => [] as string[])
        )
      );
      const unionDiscovered: string[] = [];
      realKeysToDiscover.forEach((k, idx) => {
        const list = discoveredLists[idx] || [];
        if (list.length > 0) {
          discoveredByKey.set(k, list);
          list.forEach((m) => {
            if (!unionDiscovered.includes(m)) unionDiscovered.push(m);
          });
        }
      });
      if (unionDiscovered.length > 0) {
        models = mergeDiscoveredWithConfiguredChain(
          unionDiscovered,
          baseChain
        ) as GeminiModelCandidate[];
      }
    }
  }

  const deadlineAt = Date.now() + (payload.totalBudgetMs ?? 55_000);
  const perMinuteDelayMs = payload.perMinuteDelayMs ?? 4_000;

  let sawPerDay = false;
  let stopSmartModelChain = false;
  let lastError: unknown = null;
  let retriedSingleKeyPerMinute = false;
  const authFailedKeys = new Set<string>();

  for (let i = 0; i < models.length; i += 1) {
    const candidate = models[i];
    const candidateObj = typeof candidate === 'string' ? null : candidate;
    const model = candidateObj ? candidateObj.model : (candidate as string);
    const isLastModel = i === models.length - 1;

    const candidateKeys = orderedActiveKeys.filter((k) => {
      if (authFailedKeys.has(k)) return false;
      const keyDiscovered = discoveredByKey.get(k);
      if (keyDiscovered && keyDiscovered.length > 0 && !keyDiscovered.includes(model)) {
        return false;
      }
      return true;
    });
    if (candidateKeys.length === 0) continue;

    for (let kIdx = 0; kIdx < candidateKeys.length; kIdx += 1) {
      const currentKey = candidateKeys[kIdx];
      const isRealKey = currentKey !== DIRECT_AI_CLIENT_SENTINEL;
      const ai =
        isRealKey || !payload.aiClient
          ? new GoogleGenAI({ apiKey: currentKey })
          : payload.aiClient;
      const isLastKey = kIdx === candidateKeys.length - 1;
      const remainingMs = deadlineAt - Date.now();

      if (remainingMs <= 2_500) {
        lastError =
          lastError ||
          new GeminiApiError(
            'Hết thời gian chờ phản hồi từ Gemini AI (timeout).',
            504,
            'GEMINI_TIMEOUT'
          );
        break;
      }

      const computeTimeoutMs = (budgetLeft: number): number => {
        if (typeof payload.perAttemptTimeoutMs === 'function') {
          return Math.min(budgetLeft, payload.perAttemptTimeoutMs(model, budgetLeft, candidate));
        }
        if (typeof payload.perAttemptTimeoutMs === 'number' && payload.perAttemptTimeoutMs > 0) {
          return Math.min(budgetLeft, payload.perAttemptTimeoutMs);
        }
        return Math.min(budgetLeft, model === 'gemini-2.5-pro' ? 22_000 : 18_000);
      };

      const runSingleAttempt = async (
        timeoutMs: number
      ): Promise<GeminiModelFallbackResult<TTransformed>> => {
        const invokeWithConfig = async (
          stripCodeExecution: boolean,
          budgetForCall: number
        ): Promise<GeminiModelFallbackResult<TTransformed>> => {
          const controller = new AbortController();
          const timer = setTimeout(
            () => controller.abort(new Error(`Timeout after ${budgetForCall}ms`)),
            budgetForCall
          );
          try {
            const baseConfig = { ...(payload.config || {}) } as Record<string, unknown>;
            if (stripCodeExecution || candidateObj?.useCodeExecution === false) {
              delete baseConfig.tools;
            } else if (candidateObj?.useCodeExecution === true) {
              delete baseConfig.responseMimeType;
              delete baseConfig.responseSchema;
              baseConfig.tools = [{ codeExecution: {} }];
            }

            if (candidateObj?.useCodeExecution === false && !stripCodeExecution) {
              baseConfig.responseMimeType = 'application/json';
            }

            const isFlashLite = model.toLowerCase().includes('flash-lite');
            if (
              !isFlashLite &&
              candidateObj?.thinkingBudget &&
              candidateObj.thinkingBudget > 0
            ) {
              baseConfig.thinkingConfig = { thinkingBudget: candidateObj.thinkingBudget };
            } else if (!isFlashLite && candidateObj?.thinkingLevel) {
              baseConfig.thinkingConfig = { thinkingLevel: candidateObj.thinkingLevel };
            }

            const response = await ai.models.generateContent({
              model,
              contents: payload.contents,
              config: {
                ...baseConfig,
                abortSignal: controller.signal,
                httpOptions: {
                  timeout: budgetForCall,
                  retryOptions: { attempts: 1 },
                },
              } as NonNullable<Parameters<GoogleGenAI['models']['generateContent']>[0]['config']>,
            });

            const transformed = payload.transformResponse
              ? payload.transformResponse(response, model, candidate)
              : (response as unknown as TTransformed);

            if (isRealKey) {
              clearKeyCooldown(currentKey);
            }

            return {
              response,
              transformed,
              modelUsed: candidateObj?.label || model,
              rawModel: model,
              attemptIndex: i,
              fallbackFromDailyQuota: sawPerDay,
              keyIndexUsed: kIdx,
            };
          } finally {
            clearTimeout(timer);
          }
        };

        const usesCodeExecTool =
          candidateObj?.useCodeExecution !== false &&
          (candidateObj?.useCodeExecution === true ||
            (Array.isArray((payload.config as Record<string, unknown> | undefined)?.tools) &&
              ((payload.config as Record<string, unknown>).tools as Array<Record<string, unknown>>).some(
                (t) => Boolean(t && typeof t === 'object' && 'codeExecution' in t)
              )));

        try {
          return await invokeWithConfig(false, timeoutMs);
        } catch (attemptErr) {
          const msg = extractGeminiRawErrorText(attemptErr);
          const status = getHttpStatusFromError(attemptErr);
          const isUnsupportedToolOr400or404 =
            status === 400 ||
            status === 404 ||
            isModelNotFoundOrDeprecatedError(msg, attemptErr) ||
            /\b(?:400|404)\b|invalid_argument|invalid argument|not supported|codeexecution|tool/i.test(
              msg
            );

          // Xử lý an toàn khi bật codeExecution: nếu gặp 400/404 do model không hỗ trợ tool -> gọi lại NGAY không kèm codeExecution (Vision + suy luận chuẩn)
          if (
            usesCodeExecTool &&
            !isAuthErrorMessage(msg, attemptErr) &&
            !isRateLimitOrOverloadMessage(msg) &&
            isUnsupportedToolOr400or404
          ) {
            const leftForVision = Math.max(4_000, deadlineAt - Date.now());
            if (leftForVision > 3_500) {
              console.warn(
                `[Gemini Smart] Model ${model} không hỗ trợ codeExecution (${status || '400/404'}), tự động gọi lại chế độ Vision chuẩn...`
              );
              return await invokeWithConfig(true, Math.min(timeoutMs, leftForVision));
            }
          }
          throw attemptErr;
        }
      };

      try {
        return await runSingleAttempt(computeTimeoutMs(remainingMs));
      } catch (err) {
        lastError = err;
        const rawMsg = extractGeminiRawErrorText(err);
        console.warn(
          `[Gemini Smart] Lỗi ${model} (Key ${kIdx + 1}/${candidateKeys.length}):`,
          rawMsg.slice(0, 240)
        );

        // 1. Lỗi xác thực / 403 -> đưa vào cooldown 1 giờ và nhảy ngay sang key kế tiếp (< 0.5s)
        if (isAuthErrorMessage(rawMsg, err)) {
          authFailedKeys.add(currentKey);
          if (isRealKey) markKeyCooldown(currentKey, 'auth');
          if (!isLastKey) continue;
          break;
        }

        // 2. Lỗi 429 "PerDay" -> đưa key vào cooldown 1 giờ và nhảy ngay sang key kế tiếp (hoặc model kế tiếp) trong < 0.5s
        if (isPerDayQuotaErrorMessage(rawMsg)) {
          sawPerDay = true;
          if (isRealKey) markKeyCooldown(currentKey, 'per_day');
          if (!isLastKey) continue;
          break;
        }

        // 3. Lỗi 429 "PerMinute" hoặc 503 overload -> đưa key vào cooldown 60s
        if (
          isRateLimitOrOverloadMessage(rawMsg) &&
          !isModelNotFoundOrDeprecatedError(rawMsg, err)
        ) {
          const is503 =
            rawMsg.includes('503') || /unavailable|overloaded|high demand/i.test(rawMsg);
          if (isRealKey) markKeyCooldown(currentKey, is503 ? 'overload' : 'per_minute');

          // Nếu còn key hoạt động khác -> nhảy ngay sang key kế tiếp (< 0.5s), không cần chờ 4s!
          if (!isLastKey) {
            continue;
          }

          // Nếu chỉ có 1 key duy nhất trên model đầu -> chờ 4s thử lại 1 lần trước khi hạ model
          const msLeft = deadlineAt - Date.now();
          const allowSameRetry =
            candidateKeys.length === 1 &&
            !retriedSingleKeyPerMinute &&
            (candidateObj?.allowPerMinuteRetry ??
              (payload.allowSameModelPerMinuteRetry !== false && i === 0));
          if (allowSameRetry && msLeft > perMinuteDelayMs + 6_000) {
            retriedSingleKeyPerMinute = true;
            await sleep(perMinuteDelayMs);
            const retryBudget = Math.max(
              4_000,
              deadlineAt - Date.now() - (isLastModel ? 1_000 : 6_000)
            );
            try {
              return await runSingleAttempt(Math.min(retryBudget, 18_000));
            } catch (retryErr) {
              lastError = retryErr;
              const retryMsg = extractGeminiRawErrorText(retryErr);
              console.warn(`[Gemini Smart] Retry ${model} thất bại:`, retryMsg.slice(0, 220));
              if (isAuthErrorMessage(retryMsg, retryErr)) {
                authFailedKeys.add(currentKey);
                if (isRealKey) markKeyCooldown(currentKey, 'auth');
                break;
              }
              if (isPerDayQuotaErrorMessage(retryMsg)) {
                sawPerDay = true;
                if (isRealKey) markKeyCooldown(currentKey, 'per_day');
              }
            }
          }
          break;
        }

        if (!shouldFallbackModel(err)) {
          stopSmartModelChain = true;
          break;
        }
        break;
      }
    }

    if (stopSmartModelChain || deadlineAt - Date.now() <= 2_500) {
      break;
    }
  }

  if (lastError instanceof GeminiApiError) {
    const friendly = formatUserFriendlyGeminiError(lastError, {
      allDailyExhausted: sawPerDay && lastError.status === 429,
    });
    throw new GeminiApiError(friendly.message, friendly.status, friendly.code);
  }

  if (
    orderedActiveKeys.length > 0 &&
    authFailedKeys.size >= orderedActiveKeys.length
  ) {
    const authErr = formatUserFriendlyGeminiError(lastError);
    throw new GeminiApiError(authErr.message, 401, authErr.code);
  }

  const finalRawMsg = extractGeminiRawErrorText(lastError);
  const allDailyExhausted =
    sawPerDay &&
    (isPerDayQuotaErrorMessage(finalRawMsg) || isRateLimitOrOverloadMessage(finalRawMsg));
  const realKeyCount = allKeys.filter((k) => k !== DIRECT_AI_CLIENT_SENTINEL).length || 1;

  if (allDailyExhausted) {
    throw new GeminiApiError(
      buildAllKeysExhaustedMessage(realKeyCount, false),
      429,
      'GEMINI_DAILY_QUOTA_EXHAUSTED'
    );
  }

  if (isRateLimitOrOverloadMessage(finalRawMsg) && realKeyCount > 1) {
    throw new GeminiApiError(
      buildAllKeysExhaustedMessage(realKeyCount, true),
      429,
      'GEMINI_RATE_LIMIT'
    );
  }

  const friendly = formatUserFriendlyGeminiError(lastError, { allDailyExhausted: false });
  throw new GeminiApiError(friendly.message, friendly.status, friendly.code);
}

/**
 * Helper chuyển đổi model tương thích ngược — ủy quyền trực tiếp cho callGeminiSmart.
 */
export async function callGeminiWithModelFallback<TTransformed = GenerateContentResponse>(
  apiKey: string | undefined,
  payload: GeminiModelFallbackPayload<TTransformed>,
  modelChain: readonly GeminiModelCandidate[] = GEMINI_FREE_MODEL_CHAIN
): Promise<GeminiModelFallbackResult<TTransformed>> {
  return callGeminiSmart<TTransformed>(undefined, payload, modelChain, {
    apiKey,
    apiKeys: apiKey ? [apiKey] : undefined,
    allowSystemKeyFallback: !apiKey,
  });
}

export function getGeminiClient(overrideApiKey?: string): GoogleGenAI {
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  const effectiveEnvKey =
    envKey && !envKey.includes('your-gemini-api-key') ? envKey : '';
  // Ưu tiên API key giáo viên truyền từ header x-gemini-api-key / trình duyệt trước, sau đó mới dùng env server
  const apiKey = (overrideApiKey || '').trim() || effectiveEnvKey;

  if (!apiKey) {
    throw new GeminiApiError(
      'Chưa cấu hình GEMINI_API_KEY. Hãy thêm biến môi trường trên Vercel hoặc nhập khóa tại mục Cài đặt Gemini Key.',
      401
    );
  }
  return new GoogleGenAI({ apiKey });
}

const FIGURE_SCHEMA_FIELDS: Record<string, Schema> = {
  source_image_ref: {
    type: Type.STRING,
    description:
      'CHỈ DÙNG cho file Word (.docx): mã ảnh đính kèm dạng DOCX_IMG_k khớp đúng bảng biến thiên, bảng xét dấu, đồ thị hàm số hoặc hình vẽ minh họa của câu này (VD: "DOCX_IMG_3"). Tuyệt đối KHÔNG điền nếu đó chỉ là ảnh công thức toán ngắn inline. Để rỗng "" nếu không có.',
  },
  figure_page: {
    type: Type.INTEGER,
    description:
      'CHỈ DÙNG cho PDF hoặc Ảnh: số thứ tự trang (bắt đầu từ 1 ứng với Trang 1, Trang 2...) chứa hình minh họa của câu này. Đặt 0 nếu câu hỏi thuần chữ không có hình.',
  },
  figure_bbox: {
    type: Type.ARRAY,
    items: { type: Type.INTEGER },
    description:
      'CHỈ DÙNG cho PDF hoặc Ảnh khi câu hỏi có hình minh họa (bảng biến thiên, bảng xét dấu, đồ thị, hình học, biểu đồ): mảng đúng 4 số nguyên [ymin, xmin, ymax, xmax] theo thang 0–1000 của chính trang đó. KHOANH VÙNG ÔM SÁT (TIGHT BOUNDING BOX) CHỈ ĐÚNG PHẦN HÌNH VẼ: đường biên ngoài cùng của hình, trục tọa độ Ox/Oy, nhãn đỉnh (S, A, B, C, H, O...), giá trị ±∞ và khung bảng biến thiên của chính câu đó. TUYỆT ĐỐI KHÔNG bao gồm các dòng văn bản đề bài phía trên/phía dưới hay các chữ cái chạy dọc sát lề trái/lề phải của hình (bố cục Wrap Text). Trả [] nếu không có hình.',
  },
};

function buildExamSchema(includeFigures: boolean): Schema {
  const withFigures = <T extends Record<string, Schema>>(props: T) =>
    includeFigures ? { ...props, ...FIGURE_SCHEMA_FIELDS } : props;
  const orderWithFigures = (before: string[], after: string[]) =>
    includeFigures
      ? [...before, 'source_image_ref', 'figure_page', 'figure_bbox', ...after]
      : [...before, ...after];

  return {
    type: Type.OBJECT,
    required: [
      'title',
      'description',
      'multiple_choice',
      'true_false',
      'short_answer',
      'essay',
    ],
    properties: {
      title: {
        type: Type.STRING,
        description: 'Tiêu đề đề thi trích xuất hoặc đặt chuẩn theo đề/ma trận.',
      },
      description: {
        type: Type.STRING,
        description: 'Mô tả ngắn gọn về đề thi (môn học, khối lớp, bộ sách, thời gian làm bài).',
      },
      multiple_choice: {
        type: Type.ARRAY,
        description: 'Phần I: Danh sách câu hỏi trắc nghiệm 4 lựa chọn A, B, C, D.',
        items: {
          type: Type.OBJECT,
          required: [
            'question_number',
            'points',
            'prompt',
            'options',
            'scratchpad_calculation',
            'correct_answer',
            'explanation',
          ],
          propertyOrdering: orderWithFigures(
            ['question_number', 'points', 'prompt'],
            ['options', 'scratchpad_calculation', 'verification_check', 'correct_answer', 'explanation']
          ),
          properties: withFigures({
            question_number: { type: Type.INTEGER },
            points: {
              type: Type.NUMBER,
              description: 'Điểm của câu hỏi (mặc định 0.25 nếu đề không ghi khác).',
            },
            prompt: {
              type: Type.STRING,
              description:
                'Nội dung câu hỏi (không kèm tiền tố Câu X:). Mọi công thức Toán bọc trong $...$ hoặc $$...$$, escape backslash chuẩn JSON.',
            },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['label', 'text'],
                properties: {
                  label: { type: Type.STRING, enum: ['A', 'B', 'C', 'D'] },
                  text: { type: Type.STRING },
                },
              },
            },
            scratchpad_calculation: {
              type: Type.STRING,
              description:
                'BẮT BUỘC viết trước correct_answer. Nếu tài liệu gốc có sẵn đáp án (bảng đáp án cuối đề, chữ gạch chân/in đậm/tô đỏ/tô vàng, lời giải sẵn) ghi rõ "Theo đáp án gốc: ..." và giữ nguyên đáp án đó. Khi tự giải hoặc tự sinh câu hỏi: giải chi tiết TỪNG BƯỚC (đặt điều kiện xác định, từng bước biến đổi đại số/đạo hàm/tích phân/hình học, tuyệt đối không viết chung chung bỏ bước) rồi mới chốt.',
            },
            verification_check: {
              type: Type.STRING,
              description:
                'Kiểm tra ngược bằng thay số (Back-Substitution Check): thay trực tiếp nghiệm/giá trị vừa tìm được vào giả thiết ban đầu của đề bài để kiểm chứng 100%, xác nhận khớp đúng duy nhất 1 phương án A/B/C/D.',
            },
            correct_answer: {
              type: Type.STRING,
              enum: ['A', 'B', 'C', 'D'],
              description: 'Chốt đúng 1 ký tự A, B, C hoặc D khớp tuyệt đối với kết quả vừa tính.',
            },
            explanation: {
              type: Type.STRING,
              description:
                'Lời giải chi tiết từng bước từ đầu đến cuối (cấm giải chung chung) và chốt phương án đúng ở cuối.',
            },
          }),
        },
      },
      true_false: {
        type: Type.ARRAY,
        description: 'Phần II: Danh sách câu hỏi trắc nghiệm Đúng/Sai gồm 4 ý a, b, c, d.',
        items: {
          type: Type.OBJECT,
          required: [
            'question_number',
            'points',
            'prompt',
            'scratchpad_calculation',
            'statements',
            'explanation',
          ],
          propertyOrdering: orderWithFigures(
            ['question_number', 'points', 'prompt'],
            ['scratchpad_calculation', 'verification_check', 'statements', 'explanation']
          ),
          properties: withFigures({
            question_number: { type: Type.INTEGER },
            points: {
              type: Type.NUMBER,
              description: 'Điểm tối đa của cả câu Đúng/Sai (mặc định 1.0).',
            },
            prompt: { type: Type.STRING },
            scratchpad_calculation: {
              type: Type.STRING,
              description:
                'BẮT BUỘC viết trước statements. Giải tường minh từng ý a, b, c, d, tính ra giá trị cụ thể, kiểm tra điều kiện biên và dấu bất đẳng thức.',
            },
            verification_check: {
              type: Type.STRING,
              description:
                'Kiểm tra ngược từng mệnh đề a, b, c, d bằng thay số/kiểm chứng phản ví dụ trước khi chốt is_true.',
            },
            statements: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['label', 'text', 'is_true'],
                properties: {
                  label: { type: Type.STRING, enum: ['a', 'b', 'c', 'd'] },
                  text: { type: Type.STRING },
                  is_true: { type: Type.BOOLEAN },
                },
              },
            },
            explanation: {
              type: Type.STRING,
              description:
                'Chốt rõ từng ý a) Đúng/Sai, b) Đúng/Sai, c) Đúng/Sai, d) Đúng/Sai kèm giá trị tính được cụ thể của từng ý.',
            },
          }),
        },
      },
      short_answer: {
        type: Type.ARRAY,
        description: 'Phần III: Danh sách câu hỏi trả lời ngắn.',
        items: {
          type: Type.OBJECT,
          required: [
            'question_number',
            'points',
            'prompt',
            'scratchpad_calculation',
            'correct_answer',
            'accepted_variants',
            'explanation',
          ],
          propertyOrdering: orderWithFigures(
            ['question_number', 'points', 'prompt'],
            ['scratchpad_calculation', 'verification_check', 'correct_answer', 'accepted_variants', 'explanation']
          ),
          properties: withFigures({
            question_number: { type: Type.INTEGER },
            points: {
              type: Type.NUMBER,
              description: 'Điểm của câu trả lời ngắn (mặc định 0.5).',
            },
            prompt: {
              type: Type.STRING,
              description:
                'Nội dung câu hỏi. Không chèn dòng Đáp số: .... vào đề bài.',
            },
            scratchpad_calculation: {
              type: Type.STRING,
              description:
                'BẮT BUỘC viết trước correct_answer. Giải chi tiết từng bước (không bỏ bước), kiểm tra ĐKXĐ và quy tắc làm tròn số theo đúng yêu cầu đề bài.',
            },
            verification_check: {
              type: Type.STRING,
              description:
                'Kiểm tra ngược bằng thay số vào giả thiết ban đầu của đề bài và xác nhận đáp số là con số duy nhất không kèm đơn vị.',
            },
            correct_answer: {
              type: Type.STRING,
              description:
                'CHỈ xuất ra con số cụ thể duy nhất (VD: "12,5" hoặc "-3"), tuyệt đối KHÔNG kèm đơn vị hay lời giải thích.',
            },
            accepted_variants: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Các cách viết số tương đương chấp nhận được (ví dụ: ["12.5", "25/2"]).',
            },
            explanation: {
              type: Type.STRING,
              description: 'Lời giải chi tiết từng bước dẫn tới đáp số cuối cùng.',
            },
          }),
        },
      },
      essay: {
        type: Type.ARRAY,
        description: 'Phần IV: Danh sách câu hỏi Tự luận kèm lời giải chi tiết và Rubric chấm từng bước.',
        items: {
          type: Type.OBJECT,
          required: ['question_number', 'points', 'prompt', 'scratchpad_calculation', 'solution', 'rubric'],
          propertyOrdering: orderWithFigures(
            ['question_number', 'points', 'prompt'],
            ['scratchpad_calculation', 'verification_check', 'solution', 'rubric']
          ),
          properties: withFigures({
            question_number: { type: Type.INTEGER },
            points: {
              type: Type.NUMBER,
              description: 'Tổng điểm câu tự luận (phải bằng tổng điểm các bước trong rubric).',
            },
            prompt: { type: Type.STRING },
            scratchpad_calculation: {
              type: Type.STRING,
              description:
                'Giải nháp tường minh từng phép biến đổi, dấu bằng xảy ra khi nào và đáp số cuối trước khi viết lời giải chuẩn.',
            },
            verification_check: {
              type: Type.STRING,
              description:
                'Thay ngược nghiệm/giá trị vừa tìm được vào giả thiết ban đầu để kiểm chứng 100% tính đúng đắn.',
            },
            solution: {
              type: Type.STRING,
              description:
                'Lời giải tự luận chi tiết từng bước (không viết chung chung), kèm dòng kết luận **Vậy ...** in đậm ở cuối.',
            },
            rubric: {
              type: Type.ARRAY,
              description: 'Thang điểm chấm chi tiết tới 0.25 điểm cho từng bước giải.',
              items: {
                type: Type.OBJECT,
                required: ['step', 'description', 'points'],
                properties: {
                  step: { type: Type.STRING },
                  description: { type: Type.STRING },
                  points: { type: Type.NUMBER },
                },
              },
            },
          }),
        },
      },
    },
  };
}

/**
 * Schema JSON chuẩn để Gemini bóc tách đề thi Toán 4 phần theo cấu trúc Bộ GD&ĐT
 */
export const EXAM_EXTRACTION_SCHEMA: Schema = buildExamSchema(true);

/**
 * Schema JSON gọn nhẹ chuyên dụng cho Chế độ 1 (bóc tách nguyên văn & lấy đáp án sẵn từ file gốc),
 * lược bỏ scratchpad_calculation và verification_check để trả về nhanh trong 3–5 giây.
 */
export const EXAM_LITERAL_EXTRACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'title',
    'description',
    'multiple_choice',
    'true_false',
    'short_answer',
    'essay',
  ],
  properties: {
    title: {
      type: Type.STRING,
      description: 'Tiêu đề đề thi trích xuất chính xác từ file gốc.',
    },
    description: {
      type: Type.STRING,
      description: 'Mô tả ngắn gọn về đề thi (môn học, khối lớp, thời gian làm bài).',
    },
    multiple_choice: {
      type: Type.ARRAY,
      description: 'Phần I: Danh sách câu hỏi trắc nghiệm 4 lựa chọn A, B, C, D.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'options',
          'answer_source',
          'correct_answer',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'options',
          'answer_source',
          'correct_answer',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: {
            type: Type.STRING,
            description:
              'Trích xuất nguyên văn 100% đề gốc (không thêm tiền tố Câu X:), công thức bọc trong $...$ hoặc $$...$$.',
          },
          ...FIGURE_SCHEMA_FIELDS,
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text'],
              properties: {
                label: { type: Type.STRING, enum: ['A', 'B', 'C', 'D'] },
                text: { type: Type.STRING },
              },
            },
          },
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
            description:
              '"file" nếu tìm thấy đáp án trong bảng đáp án cuối đề, lời giải trong file hoặc đánh dấu sẵn; "missing" nếu câu hoàn toàn chưa có đáp án trong file.',
          },
          correct_answer: {
            type: Type.STRING,
            enum: ['A', 'B', 'C', 'D', 'MISSING'],
            description:
              'Đáp án đúng A/B/C/D lấy nguyên từ file gốc; chỉ ghi "MISSING" nếu câu bị khuyết đáp án trong file.',
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'Giữ nguyên lời giải trong file nếu có; nếu file chỉ có bảng đáp án ngắn gọn thì để chuỗi rỗng "" (KHÔNG tự giải lại).',
          },
        },
      },
    },
    true_false: {
      type: Type.ARRAY,
      description: 'Phần II: Danh sách câu hỏi trắc nghiệm Đúng/Sai gồm 4 ý a, b, c, d.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'statements',
          'answer_source',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'statements',
          'answer_source',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          ...FIGURE_SCHEMA_FIELDS,
          statements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text', 'is_true'],
              properties: {
                label: { type: Type.STRING, enum: ['a', 'b', 'c', 'd'] },
                text: { type: Type.STRING },
                is_true: { type: Type.BOOLEAN },
              },
            },
          },
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
            description:
              '"file" nếu tất cả các ý a, b, c, d đã khớp với bảng đáp án hoặc hướng dẫn giải trong file; "missing" nếu bị khuyết.',
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'Giữ nguyên lời giải trong file nếu có; nếu file chỉ có bảng Đúng/Sai thì để chuỗi rỗng "".',
          },
        },
      },
    },
    short_answer: {
      type: Type.ARRAY,
      description: 'Phần III: Danh sách câu hỏi trả lời ngắn.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'answer_source',
          'correct_answer',
          'accepted_variants',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'answer_source',
          'correct_answer',
          'accepted_variants',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          ...FIGURE_SCHEMA_FIELDS,
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
          },
          correct_answer: {
            type: Type.STRING,
            description:
              'Đáp số lấy từ file gốc (VD: "12,5" hoặc "-3"). Để chuỗi rỗng "" nếu câu bị khuyết đáp án trong file.',
          },
          accepted_variants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'Giữ nguyên lời giải trong file nếu có; để chuỗi rỗng "" nếu file chỉ có bảng đáp số.',
          },
        },
      },
    },
    essay: {
      type: Type.ARRAY,
      description: 'Phần IV: Danh sách câu hỏi Tự luận.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'answer_source',
          'solution',
          'rubric',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'answer_source',
          'solution',
          'rubric',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          ...FIGURE_SCHEMA_FIELDS,
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
          },
          solution: {
            type: Type.STRING,
            description:
              'Giữ nguyên hướng dẫn giải tự luận từ file gốc nếu có; để "" nếu file không có lời giải.',
          },
          rubric: {
            type: Type.ARRAY,
            description: 'Biểu điểm chấm từng bước trích xuất từ file gốc nếu có; để [] nếu không có.',
            items: {
              type: Type.OBJECT,
              required: ['step', 'description', 'points'],
              properties: {
                step: { type: Type.STRING },
                description: { type: Type.STRING },
                points: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  },
};

/**
 * Schema JSON chuẩn để Gemini sinh đề thi mới từ Mô tả / Ma trận (không chứa tọa độ cắt ảnh)
 */
export const EXAM_GENERATION_SCHEMA: Schema = buildExamSchema(false);

/**
 * Schema JSON để Gemini Vision chấm bài tự luận viết tay theo Rubric từng bước
 */
export const ESSAY_GRADING_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['score', 'overall_comment', 'steps'],
  properties: {
    score: {
      type: Type.NUMBER,
      description: 'Tổng điểm học sinh đạt được cho câu tự luận này (bằng tổng earned_points các bước).',
    },
    overall_comment: {
      type: Type.STRING,
      description:
        'Nhận xét tổng quan rõ ràng cho học sinh & giáo viên: chỉ rõ phần làm đúng, vị trí sai sót hoặc thiếu bước.',
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'step',
          'description',
          'max_points',
          'earned_points',
          'status',
          'feedback',
        ],
        properties: {
          step: { type: Type.STRING },
          description: { type: Type.STRING },
          max_points: { type: Type.NUMBER },
          earned_points: { type: Type.NUMBER },
          status: {
            type: Type.STRING,
            enum: ['correct', 'partial', 'incorrect', 'missing'],
          },
          feedback: {
            type: Type.STRING,
            description:
              'Giải thích cụ thể bước này trong ảnh bài làm đúng ở đâu, sai công thức/tính toán ở dòng nào.',
          },
        },
      },
    },
  },
};

/**
 * Sửa chuỗi JSON thô nếu mô hình xuất ký tự backslash LaTeX chưa escape đúng chuẩn JSON
 * (VD: \frac, \text, \sin, \alpha, \le, \ge, \sqrt, ...).
 */
export function repairJsonBackslashes(raw: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];

    if (!inString) {
      out += ch;
      if (ch === '"') {
        inString = true;
      }
      continue;
    }

    if (ch === '"') {
      out += ch;
      inString = false;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      continue;
    }

    if (ch === '\r') {
      continue;
    }

    if (ch === '\t') {
      out += '\\t';
      continue;
    }

    if (ch !== '\\') {
      out += ch;
      continue;
    }

    // Đang gặp dấu '\' bên trong string literal
    if (i + 1 >= raw.length) {
      out += '\\\\';
      continue;
    }

    const next = raw[i + 1];

    // Giữ nguyên escape hợp lệ chắc chắn: \", \\, \/ và \uXXXX
    if (next === '"' || next === '\\' || next === '/') {
      out += ch + next;
      i += 1;
      continue;
    }

    if (next === 'u') {
      const hex = raw.slice(i + 2, i + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += raw.slice(i, i + 6);
        i += 5;
        continue;
      }
      out += '\\\\u';
      i += 1;
      continue;
    }

    // Các escape dễ bị trùng với lệnh LaTeX: \f (frac, forall), \t (text, times, tan, theta, to),
    // \b (beta, begin, binom, bar), \r (right, rho, rangle), \n (neq, nabla, not)
    const rest = raw.slice(i + 1);
    const isLatexFormFeed = next === 'f' && /^f(rac|orall|loor)\b/i.test(rest);
    const isLatexTab = next === 't' && /^t(ext|imes|an|heta|o|riangle|au|op)\b/.test(rest);
    const isLatexBackspace = next === 'b' && /^b(eta|egin|inom|ar|ig|mod|ullet)\b/.test(rest);
    const isLatexCarriage = next === 'r' && /^r(ight|ho|angle|ceil|floor|m)\b/.test(rest);
    const isLatexNewline = next === 'n' && /^n(eq|abla|ot|exists|in|parallel|u)\b/.test(rest);

    if (
      isLatexFormFeed ||
      isLatexTab ||
      isLatexBackspace ||
      isLatexCarriage ||
      isLatexNewline
    ) {
      out += '\\\\' + next;
      i += 1;
      continue;
    }

    // Các escape JSON hợp lệ còn lại: \n, \r, \t, \b, \f
    if (next === 'n' || next === 'r' || next === 't' || next === 'b' || next === 'f') {
      out += ch + next;
      i += 1;
      continue;
    }

    // Mọi ký tự khác sau '\' (VD: \s, \l, \c, \a, \d, \p, \m, \v, \{, \}, ...) đều không hợp lệ trong JSON
    out += '\\\\' + next;
    i += 1;
  }

  return out;
}

/**
 * Khôi phục nếu JSON.parse đã lỡ chuyển \frac -> \x0crac, \text -> \x09ext, \beta -> \x08eta...
 */
function restoreAccidentalControlChars(text: string): string {
  if (/^\s*<svg[\s>]/i.test(text)) {
    return text;
  }
  return text
    .replace(/\x0c/g, '\\f')
    .replace(/\x08/g, '\\b')
    .replace(/\t(?=(ext|imes|an|heta|o|riangle|au|op)\b)/g, '\\t')
    .replace(/\r(?=(ight|ho|angle|ceil|floor|m)\b)/g, '\\r');
}

function sanitizeDeepStrings<T>(input: T): T {
  if (typeof input === 'string') {
    return restoreAccidentalControlChars(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeDeepStrings(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const record = input as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      next[k] = sanitizeDeepStrings(v);
    }
    return next as T;
  }
  return input;
}

function tryParseJsonCandidate<T>(candidate: string): T | null {
  try {
    return JSON.parse(candidate) as T;
  } catch {
    try {
      return JSON.parse(repairJsonBackslashes(candidate)) as T;
    } catch {
      return null;
    }
  }
}

/**
 * Tự động vá chuỗi JSON bị cắt ngang ở phần tử cuối cùng do vượt token hoặc ngắt kết nối:
 * tìm dấu đóng ngoặc `}` hoàn chỉnh gần nhất của câu hỏi trước đó, cắt bỏ phần tử dở dang
 * và đóng đủ ngoặc `]` / `}` hợp lệ để cứu toàn bộ câu hỏi đã sinh thành công.
 */
export function repairTruncatedJson(rawText: string): string {
  const stripped = (rawText || '')
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstObj = stripped.indexOf('{');
  const firstArr = stripped.indexOf('[');
  const startIdx =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)
      ? firstObj
      : firstArr;
  if (startIdx === -1) return stripped;

  const text = stripped.slice(startIdx);
  const stack: Array<'{' | '['> = [];
  let inString = false;
  let escaped = false;

  const shallowArrayItemCloses: Array<{ endIdx: number; openStack: Array<'{' | '['> }> = [];
  const allClosePoints: Array<{ endIdx: number; openStack: Array<'{' | '['> }> = [];

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{' || ch === '[') {
      stack.push(ch);
      continue;
    }

    if (ch === '}') {
      if (stack.length > 0 && stack[stack.length - 1] === '{') {
        stack.pop();
        if (stack.length === 0) {
          return text.slice(0, i + 1);
        }
        const snap = [...stack];
        if (snap[snap.length - 1] === '[' && snap.length <= 2) {
          shallowArrayItemCloses.push({ endIdx: i, openStack: snap });
        }
        allClosePoints.push({ endIdx: i, openStack: snap });
      }
      continue;
    }

    if (ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === '[') {
        stack.pop();
        if (stack.length === 0) {
          return text.slice(0, i + 1);
        }
        allClosePoints.push({ endIdx: i, openStack: [...stack] });
      }
    }
  }

  const closeWithStack = (prefix: string, openStack: Array<'{' | '['>): string | null => {
    const cleanPrefix = prefix.replace(/,\s*$/, '').trimEnd();
    const closing = [...openStack]
      .reverse()
      .map((br) => (br === '{' ? '}' : ']'))
      .join('');
    const candidate = `${cleanPrefix}${closing}`;
    if (tryParseJsonCandidate(candidate) !== null) {
      return candidate;
    }
    return null;
  };

  for (let idx = shallowArrayItemCloses.length - 1; idx >= 0; idx -= 1) {
    const point = shallowArrayItemCloses[idx];
    const repaired = closeWithStack(text.slice(0, point.endIdx + 1), point.openStack);
    if (repaired) return repaired;
  }

  for (let idx = allClosePoints.length - 1; idx >= 0; idx -= 1) {
    const point = allClosePoints[idx];
    const repaired = closeWithStack(text.slice(0, point.endIdx + 1), point.openStack);
    if (repaired) return repaired;
  }

  // Dự phòng cuối: đóng chuỗi đang mở nếu có và đóng ngoặc còn lại
  let fallback = text;
  if (inString) {
    fallback += escaped ? '\\"' : '"';
  }
  const simpleClosing = [...stack]
    .reverse()
    .map((br) => (br === '{' ? '}' : ']'))
    .join('');
  return `${fallback.replace(/,\s*$/, '')}${simpleClosing}`;
}

export function safeParseJson<T>(rawText: string): T {
  const stripped = (rawText || '')
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstObj = stripped.indexOf('{');
  const firstArr = stripped.indexOf('[');
  const startIdx =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)
      ? firstObj
      : firstArr;

  const fromStart = startIdx !== -1 ? stripped.slice(startIdx) : stripped;

  const lastObj = fromStart.lastIndexOf('}');
  const lastArr = fromStart.lastIndexOf(']');
  const endIdx = Math.max(lastObj, lastArr);
  const clipped = endIdx > 0 ? fromStart.slice(0, endIdx + 1) : fromStart;

  const direct = tryParseJsonCandidate<T>(clipped) ?? tryParseJsonCandidate<T>(fromStart);
  if (direct !== null) {
    return sanitizeDeepStrings(direct);
  }

  const repairedJson = repairTruncatedJson(fromStart);
  const repaired = tryParseJsonCandidate<T>(repairedJson);
  if (repaired !== null) {
    return sanitizeDeepStrings(repaired);
  }

  throw new GeminiApiError(
    'Dữ liệu AI trả về không phải JSON hợp lệ sau khi làm sạch. Vui lòng thử phân tích lại.',
    502
  );
}

export function safeParseGeminiJson<T>(rawText: string): T {
  return safeParseJson<T>(rawText);
}

export function sanitizeSvgMarkup(rawSvg: unknown): string | undefined {
  if (typeof rawSvg !== 'string') return undefined;
  let cleaned = rawSvg
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = cleaned.match(/<svg\b[\s\S]*<\/svg>/i);
  if (!match) return undefined;

  cleaned = match[0]
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '');

  cleaned = stripAccidentalSvgOuterBorderFrame(cleaned);

  return cleaned || undefined;
}

function normalizeOptionalString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeBboxArray(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((v) => Math.round(Number(v)));
  if (nums.some((n) => !Number.isFinite(n))) return undefined;
  let [ymin, xmin, ymax, xmax] = nums;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  ymin = Math.max(0, Math.min(1000, ymin));
  xmin = Math.max(0, Math.min(1000, xmin));
  ymax = Math.max(0, Math.min(1000, ymax));
  xmax = Math.max(0, Math.min(1000, xmax));
  if (ymax - ymin < 10 || xmax - xmin < 10) return undefined;
  return [ymin, xmin, ymax, xmax];
}

export function normalizeCognitiveLevel(raw: unknown): CognitiveLevel | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().toUpperCase();
  if (v === 'NB' || v === 'TH' || v === 'VD' || v === 'VDC') {
    return v;
  }
  const lower = raw.trim().toLowerCase();
  if (lower.includes('nhận biết') || lower === 'biet') return 'NB';
  if (lower.includes('thông hiểu') || lower === 'hieu') return 'TH';
  if (lower.includes('vận dụng cao') || lower.includes('rất cao')) return 'VDC';
  if (lower.includes('vận dụng')) return 'VD';
  return undefined;
}

export function normalizeVariationTableData(raw: unknown): VariationTableData | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const xRaw = Array.isArray(obj.x_values) ? obj.x_values : null;
  const ypRaw = Array.isArray(obj.y_prime_signs) ? obj.y_prime_signs : null;
  const yRaw = Array.isArray(obj.y_values) ? obj.y_values : null;
  if (!xRaw || !ypRaw || !yRaw || xRaw.length < 3 || yRaw.length < 3) {
    return undefined;
  }

  const x_values = xRaw.map((v) => String(v ?? '').trim());
  const y_prime_signs = ypRaw.map((v) => String(v ?? '').trim());
  const y_values = yRaw.map((v) => String(v ?? '').trim());
  const asymptotes = Array.isArray(obj.asymptotes)
    ? obj.asymptotes.map((v) => String(v ?? '').trim()).filter(Boolean)
    : undefined;

  const rawData: VariationTableData = {
    x_values,
    y_prime_signs,
    y_values,
    ...(asymptotes && asymptotes.length > 0 ? { asymptotes } : {}),
    ...(typeof obj.x_label === 'string' && obj.x_label.trim()
      ? { x_label: obj.x_label.trim() }
      : {}),
    ...(typeof obj.y_prime_label === 'string' && obj.y_prime_label.trim()
      ? { y_prime_label: obj.y_prime_label.trim() }
      : {}),
    ...(typeof obj.y_label === 'string' && obj.y_label.trim()
      ? { y_label: obj.y_label.trim() }
      : {}),
  };

  const data = sanitizeVariationTableData(rawData);

  // Kiểm thử tạo SVG ngay để đảm bảo dữ liệu hợp lệ
  return renderVariationTableSvg(data) ? data : undefined;
}

export function normalizeFunctionGraphData(raw: unknown): FunctionGraphData | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const expression = typeof obj.expression === 'string' ? obj.expression.trim() : '';
  if (!expression) return undefined;

  const parseBound = (val: unknown, fallback: number) => {
    const num = Number(val);
    return Number.isFinite(num) ? num : fallback;
  };

  let x_min = parseBound(obj.x_min, -4);
  let x_max = parseBound(obj.x_max, 4);
  if (x_min >= x_max) {
    x_min = -4;
    x_max = 4;
  }

  let y_min = parseBound(obj.y_min, -4);
  let y_max = parseBound(obj.y_max, 5);
  if (y_min >= y_max) {
    y_min = -4;
    y_max = 5;
  }

  const asymptotes_x = Array.isArray(obj.asymptotes_x)
    ? obj.asymptotes_x.map(Number).filter((n) => Number.isFinite(n))
    : undefined;
  const asymptotes_y = Array.isArray(obj.asymptotes_y)
    ? obj.asymptotes_y.map(Number).filter((n) => Number.isFinite(n))
    : undefined;

  let oblique_asymptote: string | undefined;
  if (typeof obj.oblique_asymptote === 'string' && obj.oblique_asymptote.trim()) {
    oblique_asymptote = obj.oblique_asymptote.trim();
  } else if (obj.oblique_asymptote && typeof obj.oblique_asymptote === 'object') {
    const oa = obj.oblique_asymptote as Record<string, unknown>;
    if (typeof oa.expression === 'string' && oa.expression.trim()) {
      oblique_asymptote = oa.expression.trim();
    } else {
      const a = Number(oa.a);
      const b = Number(oa.b ?? 0);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        oblique_asymptote = b >= 0 ? `${a}*x + ${b}` : `${a}*x - ${Math.abs(b)}`;
      }
    }
  }

  const key_points = Array.isArray(obj.key_points)
    ? obj.key_points
        .map((kp) => {
          if (!kp || typeof kp !== 'object') return null;
          const k = kp as Record<string, unknown>;
          const x = Number(k.x);
          const y = Number(k.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
          return {
            x,
            y,
            ...(typeof k.label === 'string' && k.label.trim()
              ? { label: k.label.trim() }
              : {}),
            ...(typeof k.dashed_to_axes === 'boolean'
              ? { dashed_to_axes: k.dashed_to_axes }
              : {}),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : undefined;

  const data: FunctionGraphData = {
    expression,
    x_min,
    x_max,
    y_min,
    y_max,
    ...(asymptotes_x && asymptotes_x.length > 0 ? { asymptotes_x } : {}),
    ...(asymptotes_y && asymptotes_y.length > 0 ? { asymptotes_y } : {}),
    ...(oblique_asymptote ? { oblique_asymptote } : {}),
    ...(key_points && key_points.length > 0 ? { key_points } : {}),
  };

  return renderFunctionGraphSvg(data) ? data : undefined;
}

export function normalizeParsedExam(raw: ParsedExamData, fallbackTitle?: string): ParsedExamData {
  const cleanPromptPrefix = (text: string) =>
    transposeVerticalStatsMarkdownInText(
      normalizeQuestionContent(text || '')
        .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
        .replace(/^\s*(?:\*{0,2})Câu\s+\d+\s*[:.]\s*(?:\*{0,2})\s*/i, '')
        .trim()
    );

  const buildFigureFields = (
    q: {
      figure_url?: unknown;
      figure_svg?: unknown;
      svg_code?: unknown;
      variation_table?: unknown;
      function_graph?: unknown;
      cognitive_level?: unknown;
      source_image_ref?: unknown;
      figure_page?: unknown;
      figure_bbox?: unknown;
    },
    cleanedPrompt: string,
    fallbackContext?: {
      options?: Array<{ label: string; text: string }>;
      correct_answer?: string;
      explanation?: string;
      solution?: string;
    }
  ) => {
    const figure_url = normalizeOptionalString(q.figure_url);
    const source_image_ref = normalizeOptionalString(q.source_image_ref);
    const parsedPage = Number(q.figure_page);
    const figure_page =
      Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.trunc(parsedPage) : undefined;
    const rawBbox = normalizeBboxArray(q.figure_bbox);

    const variation_table = normalizeVariationTableData(q.variation_table);
    let function_graph = normalizeFunctionGraphData(q.function_graph);
    const rawSvg = sanitizeSvgMarkup(q.figure_svg ?? q.svg_code);

    let figure_svg =
      (variation_table ? renderVariationTableSvg(variation_table) : '') ||
      (function_graph ? renderFunctionGraphSvg(function_graph) : '') ||
      rawSvg ||
      undefined;

    // Auto-Fallback Parser: nếu câu hỏi nhắc tới "đồ thị" / "hình vẽ" / "đường cong"
    // mà AI bỏ quên function_graph & svg_code, tự động trích xuất công thức từ đề/đáp án để dựng đồ thị SVG
    if (!figure_svg && !figure_url && !variation_table && !function_graph) {
      const autoFallback = extractAutoFallbackFunctionGraph({
        prompt: cleanedPrompt,
        options: fallbackContext?.options,
        correct_answer: fallbackContext?.correct_answer,
        explanation: fallbackContext?.explanation,
        solution: fallbackContext?.solution,
      });
      if (autoFallback) {
        function_graph = autoFallback.function_graph;
        figure_svg = autoFallback.figure_svg;
      }
    }

    const cognitive_level = normalizeCognitiveLevel(q.cognitive_level);
    const finalPrompt =
      variation_table || figure_svg || figure_url
        ? stripVariationMarkdownTablesFromText(cleanedPrompt) || cleanedPrompt
        : cleanedPrompt;

    // Chống lặp 2 lần: nếu câu hỏi chỉ có bảng số liệu HTML/Markdown (không phải đồ thị/BBT/hình học),
    // KHÔNG giữ tọa độ cắt ảnh của bảng đó nữa.
    const shouldDropTableBbox =
      hasQuestionTable(finalPrompt) && !mentionsStandaloneVisualFigure(finalPrompt);
    const figure_bbox = shouldDropTableBbox ? undefined : rawBbox;

    return {
      finalPrompt,
      figureProps: {
        ...(figure_url ? { figure_url } : {}),
        ...(figure_svg ? { figure_svg } : {}),
        ...(variation_table ? { variation_table } : {}),
        ...(function_graph ? { function_graph } : {}),
        ...(cognitive_level ? { cognitive_level } : {}),
        ...(source_image_ref ? { source_image_ref } : {}),
        ...(figure_page && figure_bbox ? { figure_page } : {}),
        ...(figure_bbox ? { figure_bbox } : {}),
      },
    };
  };

    const normalizeAnswerSource = (val: unknown): AnswerSource | undefined =>
      val === 'file' || val === 'ai' ? val : undefined;

    const getStepSolution = (item: unknown): string => {
      if (!item || typeof item !== 'object') return '';
      const rec = item as Record<string, unknown>;
      if (typeof rec.explanation === 'string' && rec.explanation.trim()) {
        return rec.explanation;
      }
      if (typeof rec.step_by_step_solution === 'string' && rec.step_by_step_solution.trim()) {
        return rec.step_by_step_solution;
      }
      return '';
    };

    const multiple_choice = (raw.multiple_choice || []).map((q, idx) => {
    const scratchpad = normalizeOptionalString(q.scratchpad_calculation);
    const cleanedPrompt = cleanPromptPrefix(q.prompt);
    const normalizedOptions = (['A', 'B', 'C', 'D'] as const).map((label, optIdx) => {
      const found =
        q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[optIdx];
      const rawOptText = normalizeQuestionContent(found?.text || '')
        .replace(/^\s*[A-D]\s*[.:)]\s*/i, '')
        .trim();
      return {
        label,
        text: rawOptText,
      };
    });
    const correctAnswer = (['A', 'B', 'C', 'D'].includes(String(q.correct_answer).toUpperCase())
      ? String(q.correct_answer).toUpperCase()
      : 'A') as 'A' | 'B' | 'C' | 'D';
    const explanation = normalizeQuestionContent(getStepSolution(q)).trim();
    const answerSource = normalizeAnswerSource((q as { answer_source?: unknown }).answer_source);
    const { finalPrompt, figureProps } = buildFigureFields(q, cleanedPrompt, {
      options: normalizedOptions,
      correct_answer: correctAnswer,
      explanation,
    });

    return {
      question_number: Number(q.question_number) || idx + 1,
      points: Number(q.points) > 0 ? Number(q.points) : 0.25,
      prompt: finalPrompt,
      ...figureProps,
      ...(scratchpad ? { scratchpad_calculation: scratchpad } : {}),
      options: normalizedOptions,
      correct_answer: correctAnswer,
      explanation,
      ...(answerSource ? { answer_source: answerSource } : {}),
    };
  });

  const true_false = (raw.true_false || []).map((q, idx) => {
    const scratchpad = normalizeOptionalString(q.scratchpad_calculation);
    const cleanedPrompt = cleanPromptPrefix(q.prompt);
    const explanation = normalizeQuestionContent(getStepSolution(q)).trim();
    const answerSource = normalizeAnswerSource((q as { answer_source?: unknown }).answer_source);
    const { finalPrompt, figureProps } = buildFigureFields(q, cleanedPrompt, {
      explanation,
    });
    return {
      question_number: Number(q.question_number) || idx + 1,
      points: Number(q.points) > 0 ? Number(q.points) : 1.0,
      prompt: finalPrompt,
      ...figureProps,
      ...(scratchpad ? { scratchpad_calculation: scratchpad } : {}),
      statements: (['a', 'b', 'c', 'd'] as const).map((label, sIdx) => {
        const found =
          q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
          q.statements?.[sIdx];
        const rawText = normalizeQuestionContent(found?.text || '')
          .replace(/^\s*[a-d]\s*[.:)]\s*/i, '')
          .trim();
        return {
          label,
          text: rawText,
          is_true: Boolean(found?.is_true),
        };
      }),
      explanation,
      ...(answerSource ? { answer_source: answerSource } : {}),
    };
  });

  const sanitizeShortAnswerValue = (rawVal: unknown): string => {
    const trimmed = String(rawVal ?? '').trim();
    if (!trimmed) return '';
    const latexFracMatch = trimmed.match(
      /^(?:đáp\s*số\s*[:=]\s*|[a-zA-Z]\s*=\s*)?\$?\s*\\frac\{(-?\d+)\}\{(\d+)\}\s*\$?$/i
    );
    if (latexFracMatch) {
      return `${latexFracMatch[1]}/${latexFracMatch[2]}`;
    }
    const pureMatch = trimmed.match(
      /^(?:đáp\s*số\s*[:=]\s*|kết\s*quả\s*[:=]\s*|[a-zA-Z]\s*=\s*)?\$?\s*(-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(?:\$|°|\\circ|%|cm|dm|mm|km|m|kg|g|lít|ml|giờ|phút|giây|ngày|năm|tháng|đồng|nghìn\s*đồng|triệu\s*đồng|tỷ\s*đồng|triệu|tỷ|ngàn|cái|chiếc|học\s*sinh|người|độ|rad|đvdt|đvtt)?\s*\$?$/i
    );
    if (pureMatch) {
      return pureMatch[1].replace(/\s+/g, '');
    }
    return trimmed.replace(/^\$+|\$+$/g, '').trim();
  };

  const short_answer = (raw.short_answer || []).map((q, idx) => {
    const scratchpad = normalizeOptionalString(q.scratchpad_calculation);
    const cleanedPrompt = cleanPromptPrefix(q.prompt);
    const cleanedCorrect = sanitizeShortAnswerValue(q.correct_answer);
    const baseVariants = Array.isArray(q.accepted_variants)
      ? q.accepted_variants.map((v) => sanitizeShortAnswerValue(v)).filter(Boolean)
      : [];
    const variantSet = new Set<string>(baseVariants);
    if (cleanedCorrect.includes(',')) {
      variantSet.add(cleanedCorrect.replace(/,/g, '.'));
    } else if (cleanedCorrect.includes('.')) {
      variantSet.add(cleanedCorrect.replace(/\./g, ','));
    }
    variantSet.delete(cleanedCorrect);

    const explanation = normalizeQuestionContent(getStepSolution(q)).trim();
    const answerSource = normalizeAnswerSource((q as { answer_source?: unknown }).answer_source);
    const { finalPrompt, figureProps } = buildFigureFields(q, cleanedPrompt, {
      explanation,
    });

    return {
      question_number: Number(q.question_number) || idx + 1,
      points: Number(q.points) > 0 ? Number(q.points) : 0.5,
      prompt: finalPrompt,
      ...figureProps,
      ...(scratchpad ? { scratchpad_calculation: scratchpad } : {}),
      correct_answer: cleanedCorrect,
      accepted_variants: Array.from(variantSet),
      explanation,
      ...(answerSource ? { answer_source: answerSource } : {}),
    };
  });

  const essay = (raw.essay || []).map((q, idx) => {
    const rubric = (q.rubric || []).map((r, rIdx) => ({
      step: (r.step || `Bước ${rIdx + 1}`).trim(),
      description: normalizeQuestionContent(r.description || '').trim(),
      points: Number(r.points) >= 0 ? Number(r.points) : 0.25,
    }));
    const sumRubric = rubric.reduce((sum, item) => sum + item.points, 0);
    const points = sumRubric > 0 ? Math.round(sumRubric * 100) / 100 : Number(q.points) || 1.0;
    const scratchpad = normalizeOptionalString(q.scratchpad_calculation);
    const cleanedPrompt = cleanPromptPrefix(q.prompt);
    const solution = normalizeQuestionContent(
      q.solution || getStepSolution(q) || ''
    ).trim();
    const answerSource = normalizeAnswerSource((q as { answer_source?: unknown }).answer_source);
    const { finalPrompt, figureProps } = buildFigureFields(q, cleanedPrompt, {
      solution,
    });

    return {
      question_number: Number(q.question_number) || idx + 1,
      points,
      prompt: finalPrompt,
      ...figureProps,
      ...(scratchpad ? { scratchpad_calculation: scratchpad } : {}),
      solution,
      rubric:
        rubric.length > 0
          ? rubric
          : [{ step: 'Bước 1', description: 'Trình bày lời giải đúng và đủ', points }],
      ...(answerSource ? { answer_source: answerSource } : {}),
    };
  });

  return {
    title: (raw.title || fallbackTitle || 'Đề kiểm tra môn Toán').trim(),
    description: (raw.description || '').trim(),
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}

export const EXPLICIT_SOLUTION_AND_VERIFICATION_RULES = `QUY TẮC BẮT BUỘC VỀ LỜI GIẢI TƯỜNG MINH & KIỂM CHỨNG ĐÁP ÁN (CẤM GIẢI CHUNG CHUNG):
1. CẤM VIẾT CHUNG CHUNG / BỎ BƯỚC:
   - Tuyệt đối KHÔNG dùng các cụm từ né tránh làm tắt như "Giải phương trình trên ta được...", "Tương tự ta tìm được...", "Áp dụng bất đẳng thức ta có kết quả...", "Dễ thấy...", "Biến đổi tương đương thu được..." mà bỏ qua biến đổi trung gian hoặc không ra số cuối.
   - BẮT BUỘC trình bày tường minh: điều kiện xác định, công thức áp dụng, từng bước biến đổi đại số/hình học, dấu bằng ("=") xảy ra khi nào (với bài GTLN/GTNN/BĐT) và tính ra GIÁ TRỊ CỤ THỂ CUỐI CÙNG.
2. KIỂM TRA NGƯỢC BẰNG THAY SỐ (BACK-SUBSTITUTION CHECK):
   - Trước khi xuất đáp án cuối cùng, BẮT BUỘC thay ngược nghiệm/giá trị tham số/đáp số vừa tìm được trở lại giả thiết ban đầu của đề bài ngay trong trường "verification_check" để kiểm chứng 100% tính đúng đắn trước khi chốt "correct_answer".
3. ĐỊNH DẠNG CHỐT ĐÁP ÁN CHUẨN:
   - Phần I (Trắc nghiệm 4 lựa chọn): "correct_answer" CHỈ ghi đúng 1 ký tự A, B, C hoặc D khớp tuyệt đối với kết quả vừa tính; cuối "explanation" chốt rõ phương án (VD: "Chọn B.").
   - Phần II (Đúng/Sai): "explanation" PHẢI chốt rõ từng ý "a) Đúng" / "a) Sai", "b) Đúng" / "b) Sai", "c) Đúng" / "c) Sai", "d) Đúng" / "d) Sai" kèm giá trị tính được của từng ý, khớp tuyệt đối với trường is_true.
   - Phần III (Trả lời ngắn): "correct_answer" CHỈ xuất ra CON SỐ CỤ THỂ DUY NHẤT (VD: "12,5" hoặc "-3"), tuyệt đối KHÔNG kèm đơn vị, tên biến hay lời giải thích; kèm dạng viết số tương đương (dấu chấm/phẩy/phân số) trong "accepted_variants".
   - Phần IV (Tự luận / HSG): Chia rõ từng ý nhỏ kèm thang điểm chi tiết tới 0.25 điểm trong "rubric" (tổng điểm các bước bằng đúng points) và bắt buộc có dòng kết luận "**Vậy ...**" in đậm ở cuối "solution".`;

export const CONCISE_MATRIX_SOLUTION_RULES = `QUY TẮC TỐI ƯU ĐỘ DÀI LỜI GIẢI TRONG JSON (BẮT BUỘC ĐỂ KHÔNG CẮT NGANG TOKEN):
1. SÚC TÍCH — ĐI THẲNG VÀO CÔNG THỨC & KẾT QUẢ (3–5 DÒNG/CÂU):
   - Trường "step_by_step_solution" CHỈ viết ngắn gọn 3–5 dòng/câu: nêu ĐKXĐ (nếu có), công thức/phép biến đổi mấu chốt và GIÁ TRỊ CỤ THỂ CUỐI CÙNG (tránh dài dòng rườm rà; giáo viên sẽ dùng nút "Giải lại chuyên sâu (Pro)" riêng khi muốn xem lời giải chi tiết hơn).
   - Trường "verification_check" CHỈ viết 1 dòng cực ngắn xác nhận đã thử lại số/đáp án khớp 100%.
2. ĐỊNH DẠNG CHỐT ĐÁP ÁN CHUẨN:
   - Phần I (Trắc nghiệm): "correct_answer" CHỈ ghi 1 ký tự A, B, C hoặc D; "explanation" ngắn gọn 2–4 dòng, chốt "Chọn ...".
   - Phần II (Đúng/Sai): "explanation" chốt rõ từng ý "a) Đúng/Sai", "b) Đúng/Sai", "c) Đúng/Sai", "d) Đúng/Sai" thật ngắn gọn (1 dòng mỗi ý), khớp tuyệt đối với is_true.
   - Phần III (Trả lời ngắn): "correct_answer" CHỈ xuất CON SỐ DUY NHẤT (VD: "12,5" hoặc "-3"), không kèm đơn vị; "explanation" ngắn gọn 2–4 dòng.
   - Phần IV (Tự luận): "solution" trình bày đủ các ý chính súc tích, kết thúc bằng dòng in đậm "**Vậy ...**"; "rubric" chia bước đến 0.25 điểm có tổng bằng đúng points.`;

const HIGH_DIFFICULTY_EXAM_RE =
  /(?:học\s*sinh\s*giỏi|\bhsg\b|(?:trường|lớp|đề|thi|môn|toán)\s*chuyên(?!\s*đề)\b|\bchuyên\s*(?:toán|lý|hóa|sinh|tin|anh)\b|olympic|kỳ\s*thi\s*chọn\s*đội\s*tuyển)/i;

const HIGH_DIFFICULTY_TOPIC_RE =
  /(?:vận\s*dụng\s*cao|\bvdc\b|học\s*sinh\s*giỏi|\bhsg\b|bất\s*đẳng\s*thức|giá\s*trị\s*lớn\s*nhất|giá\s*trị\s*nhỏ\s*nhất|\bgtln\b|\bgtnn\b|tìm\s*(?:tất\s*cả\s*)?(?:các\s*)?(?:giá\s*trị\s*(?:nguyên\s*)?(?:của\s*)?)?tham\s*số|\btham\s*số\s*[a-z]\b|cực\s*trị.*(?:không\s*gian|hình|tham\s*số)|khoảng\s*cách\s*giữa\s*hai\s*đường\s*thẳng\s*chéo\s*nhau|thể\s*tích.*(?:lớn\s*nhất|nhỏ\s*nhất|tham\s*số)|nghiệm\s*nguyên|phương\s*trình\s*hàm|dãy\s*số\s*truy\s*hồi|(?:tổ\s*hợp|xác\s*suất).*(?:khó|chia\s*hết|ít\s*nhất|không\s*quá|vận\s*dụng))/i;

export interface DifficultyRoutingInput {
  examTitle?: string;
  examDescription?: string;
  promptText?: string;
  part?: ExamMatrixPartKey;
  startQuestionNumber?: number;
  count?: number;
  totalInSection?: number;
  levelSlots?: CognitiveLevel[];
  questionPrompts?: string[];
  extraText?: string;
  forceDeepReasoning?: boolean;
  standardModelChain?: readonly GeminiModelCandidate[];
}

export interface DifficultyRoutingDecision {
  useDeepReasoning: boolean;
  reasons: string[];
  modelChain: readonly GeminiModelCandidate[];
  firstChunkTimeoutMs: number;
  totalBudgetMs: number;
}

/**
 * Phân luồng độ khó thông minh:
 * - Đề HSG / Chuyên / Olympic hoặc câu lẻ / nhóm nhỏ <= 2 câu mức VDC -> chuỗi suy luận sâu.
 * - Các đợt sinh cuốn chiếu 3–12 câu của đề kiểm tra chuẩn -> chuỗi nhanh Flash/Flash-Lite (4–6 giây/đợt), tránh quá thời gian và tràn token.
 */
export function detectSmartDifficultyRouting(
  input: DifficultyRoutingInput
): DifficultyRoutingDecision {
  const reasons: string[] = [];

  if (input.forceDeepReasoning) {
    reasons.push('force_deep_reasoning');
  }

  const examContextText = [
    input.examTitle || '',
    input.examDescription || '',
    input.extraText || '',
  ]
    .join(' ')
    .trim();

  if (examContextText && HIGH_DIFFICULTY_EXAM_RE.test(examContextText)) {
    reasons.push('exam_level_hsg_chuyen');
  }

  const startNum = Math.max(1, input.startQuestionNumber ?? 1);
  const count = Math.max(1, input.count ?? 1);
  const endNum = startNum + count - 1;
  const totalInSection =
    typeof input.totalInSection === 'number' && input.totalInSection > 0
      ? input.totalInSection
      : undefined;

  const isSingleQuestion = count === 1;
  const isSmallBatch = count <= 2;

  if (isSmallBatch && Array.isArray(input.levelSlots) && input.levelSlots.includes('VDC')) {
    reasons.push('small_batch_vdc');
  }

  const topicCheckText = [
    ...(input.questionPrompts || []),
    isSmallBatch || !totalInSection || totalInSection <= 3 ? input.promptText || '' : '',
  ]
    .join(' ')
    .trim();

  if (isSmallBatch && topicCheckText && HIGH_DIFFICULTY_TOPIC_RE.test(topicCheckText)) {
    reasons.push('complex_math_topic');
  }

  if (input.part && isSmallBatch) {
    if (totalInSection) {
      if (input.part === 'multiple_choice') {
        if (
          (totalInSection >= 8 && startNum > Math.ceil(totalInSection * 0.75)) ||
          (isSingleQuestion && endNum >= Math.max(8, totalInSection - 1))
        ) {
          reasons.push('end_of_mc_section');
        }
      } else if (input.part === 'true_false') {
        if (
          (totalInSection >= 3 && startNum >= Math.ceil(totalInSection * 0.5) + 1) ||
          (totalInSection === 2 && isSingleQuestion && startNum >= 2)
        ) {
          reasons.push('end_of_tf_section');
        }
      } else if (input.part === 'short_answer') {
        if (
          (totalInSection >= 3 && startNum >= Math.ceil(totalInSection * 0.5) + 1) ||
          (totalInSection >= 2 && isSingleQuestion && endNum === totalInSection)
        ) {
          reasons.push('end_of_sa_section');
        }
      } else if (input.part === 'essay') {
        if (totalInSection >= 2 && endNum >= totalInSection && startNum >= totalInSection) {
          reasons.push('end_of_essay_section');
        }
      }
    } else if (isSingleQuestion) {
      if (
        (input.part === 'multiple_choice' && endNum >= 10) ||
        (input.part === 'true_false' && endNum >= 3) ||
        (input.part === 'short_answer' && endNum >= 3) ||
        (input.part === 'essay' && endNum >= 2)
      ) {
        reasons.push('end_position_single_question');
      }
    }
  }

  const useDeepReasoning = reasons.length > 0;
  if (useDeepReasoning) {
    return {
      useDeepReasoning: true,
      reasons,
      modelChain: GEMINI_DEEP_REASONING_CHAIN,
      firstChunkTimeoutMs: 20_000,
      totalBudgetMs: 55_000,
    };
  }

  return {
    useDeepReasoning: false,
    reasons: [],
    modelChain: input.standardModelChain || GEMINI_MATRIX_MODEL_CHAIN,
    firstChunkTimeoutMs: 18_000,
    totalBudgetMs: 48_000,
  };
}

export async function parseExamWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  parseMode?: ExamParseMode;
}): Promise<ParsedExamData> {
  const parseMode: ExamParseMode =
    params.parseMode === 'extract_and_solve' ? 'extract_and_solve' : 'extract_with_answers';
  const isLiteralFileAnswerMode = parseMode === 'extract_with_answers';

  const textSnippet = params.parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000);

  const routing = isLiteralFileAnswerMode
    ? {
        useDeepReasoning: false,
        reasons: [] as string[],
        modelChain: GEMINI_FREE_MODEL_CHAIN,
        firstChunkTimeoutMs: 18_000,
        totalBudgetMs: 42_000,
      }
    : detectSmartDifficultyRouting({
        examTitle: params.fallbackTitle || '',
        extraText: textSnippet,
        standardModelChain: GEMINI_FREE_MODEL_CHAIN,
      });

  const sharedLiteralRules = `QUY TẮC BẢO TOÀN NGUYÊN VĂN ĐỀ GỐC (BẮT BUỘC TUYỆT ĐỐI 100%):
   - Trích xuất chính xác từng chữ, từng ký hiệu, từng công thức Toán (chuyển sang chuẩn LaTeX $...$ nội tuyến hoặc $$...$$ riêng dòng; escape mọi backslash JSON như "\\\\frac{a}{b}", "\\\\sqrt{x}", "\\\\text{...}", "\\\\in \\\\mathbb{R}", "\\\\sin x", "\\\\le", "\\\\ge").
   - Mọi ký hiệu giới hạn trong câu hỏi và lời giải BẮT BUỘC viết dưới dạng \`\\\\lim\\\\limits_{x \\\\to ...}\` (ví dụ: \`\\\\lim\\\\limits_{x \\\\to -3} f(x)\`, \`\\\\lim\\\\limits_{n \\\\to +\\\\infty} u_n\`), tuyệt đối KHÔNG viết \`\\\\lim_{...}\`; tổng xích-ma viết \`\\\\sum\\\\limits_{...}^{...}\`.
   - Giữ nguyên toàn bộ 4 phương án A, B, C, D, 4 ý Đúng/Sai a, b, c, d và mọi bảng số liệu từ file gốc.
   - TUYỆT ĐỐI KHÔNG tự ý sửa số liệu, KHÔNG thay đổi cách diễn đạt, KHÔNG viết lại đề và KHÔNG cắt bớt dữ kiện của đề gốc.
   - Phân chia đúng 4 phần chuẩn: multiple_choice (Phần I), true_false (Phần II), short_answer (Phần III — không thêm dòng "Đáp số: ...." vào prompt), essay (Phần IV). Phần nào không có thì trả về [].`;

  const sharedFigureAndTableRules = `QUY TẮC BẢO TOÀN HÌNH VẼ & BẢNG SỐ LIỆU GỐC (CẤM VẼ SVG/ASCII):
   - NGHIÊM CẤM tự sinh mã <svg>, hình ASCII (---, |, / \\) hay tự kẻ bảng Markdown giả lập bảng biến thiên, đồ thị hoặc hình học.
   - Với file Word (.docx):
     + Trong HTML có các thẻ <img src="DOCX_IMG_k" /> ứng với ảnh đính kèm [Hình đính kèm DOCX_IMG_k].
     + Nếu ảnh là CÔNG THỨC TOÁN NGẮN INLINE trong dòng chữ (phân số, căn thức, tích phân đơn lẻ...) -> phiên dịch sang LaTeX $...$ ngay trong prompt/options/statements và KHÔNG đưa vào source_image_ref.
     + Nếu ảnh là BẢNG BIẾN THIÊN, BẢNG XÉT DẤU, ĐỒ THỊ HÀM SỐ, HÌNH HỌC hoặc BIỂU ĐỒ -> BẮT BUỘC điền chính xác source_image_ref="DOCX_IMG_k" cho câu hỏi tương ứng (hoặc giữ nguyên <img src="DOCX_IMG_k" /> nếu 4 đáp án A, B, C, D là 4 hình đồ thị riêng).
     + Bảng số liệu HTML <table> (kể cả colspan/rowspan): giữ nguyên toàn bộ mọi hàng, mọi cột và công thức ($...$) đưa đúng vào vị trí câu hỏi (Markdown |...| chuẩn nếu đơn giản, hoặc HTML <table> nếu có colspan/rowspan).
   - Với file PDF hoặc Ảnh (theo trang [Trang 1], [Trang 2]...):
     + Nếu câu hỏi chỉ có bảng số liệu thống kê/tần số/giá trị: trích xuất đầy đủ thành bảng Markdown chuẩn trong "prompt" (mỗi hàng 1 dòng |...|) VÀ đặt figure_page = 0, figure_bbox = [] (không cắt ảnh bảng để tránh lặp 2 lần).
     + Nếu câu hỏi có đồ thị, hình học, biểu đồ hoặc bảng biến thiên có mũi tên: trả về đúng figure_page (1, 2, ...) và figure_bbox = [ymin, xmin, ymax, xmax] thang 0–1000 khoanh ôm sát chỉ phần hình vẽ/trục/nhãn đỉnh của đúng câu đó (không dính chữ đề bài hay Wrap Text bên cạnh).
   - TUYỆT ĐỐI KHÔNG chèn thẻ <br>, <br/> vào chuỗi JSON (dùng ký tự xuống dòng thật \\n), và không để sót thẻ <img src="DOCX_IMG_..." /> bên trong "prompt".`;

  const systemInstruction = isLiteralFileAnswerMode
    ? `Bạn là chuyên gia bóc tách và số hóa đề thi Toán THPT Việt Nam với độ chính xác nguyên văn 100%.
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 1 (ƯU TIÊN) — BÓC TÁCH NGUYÊN VĂN & LẤY ĐÁP ÁN CÓ SẴN TRONG FILE (KHÔNG TỰ GIẢI LẠI).

Nhiệm vụ trọng tâm:
1. ${sharedLiteralRules}
2. ÁNH XẠ CHÍNH XÁC ĐÁP ÁN & LỜI GIẢI TỪ FILE GỐC (TUYỆT ĐỐI KHÔNG TỰ GIẢI LẠI):
   - Quét toàn bộ phần cuối tài liệu (Bảng đáp án trắc nghiệm 1.A 2.B..., Bảng đáp án Đúng/Sai 1a-Đ 1b-S..., Đáp án Trả lời ngắn, Hướng dẫn giải chi tiết, Biểu điểm Tự luận) VÀ các dấu hiệu đánh dấu sẵn ngay trên đề Word/PDF (gạch chân <u>, in đậm <strong>, tô chữ màu đỏ/xanh, tô nền vàng highlight).
   - Khớp chính xác từng question_number với câu hỏi tương ứng ở phía trên:
     + Nếu tìm thấy đáp án trong file: đặt answer_source = "file", điền đúng đáp án đó vào correct_answer / statements[].is_true / rubric. Tuyệt đối KHÔNG tự ý sửa đổi đáp án gốc!
     + Trường step_by_step_solution (hoặc essay.solution): nếu file gốc có sẵn lời giải chi tiết thì trích xuất giữ nguyên lời giải đó (chuyển công thức sang LaTeX); nếu file chỉ có bảng đáp án ngắn gọn (1.A 2.B...) mà không có bài giải chi tiết thì ĐỂ CHUỖI RỖNG "" — tuyệt đối KHÔNG tự viết thêm nháp hay tự giải lại dài dòng để đạt tốc độ cao nhất.
     + CHỈ đặt answer_source = "missing" (và để correct_answer = "MISSING" với trắc nghiệm, "" với trả lời ngắn, solution = "" với tự luận) khi câu hỏi đó thực sự KHÔNG có đáp án nào trong toàn bộ file.
3. ${sharedFigureAndTableRules}`
    : `Bạn là chuyên gia giáo dục môn Toán cấp THPT tại Việt Nam (chuẩn chương trình Bộ GD&ĐT).
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 2 — BÓC TÁCH NGUYÊN VĂN ĐỀ GỐC & TỰ GIẢI TOÀN BỘ ĐÁP ÁN.

Nhiệm vụ của bạn:
1. ${sharedLiteralRules}
2. TỰ GIẢI CHI TIẾT & KIỂM CHỨNG ĐÁP ÁN TOÀN BỘ CÂU HỎI:
   - Nếu trong đề tình cờ có đáp án gốc đánh dấu sẵn vẫn tham chiếu để đảm bảo khớp, đồng thời giải chi tiết từng bước rõ ràng cho mọi câu hỏi:
   - ${EXPLICIT_SOLUTION_AND_VERIFICATION_RULES}
3. ${sharedFigureAndTableRules}`;

  const { data: parsed, modelUsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: params.parts,
    systemInstruction,
    responseSchema: isLiteralFileAnswerMode ? EXAM_LITERAL_EXTRACTION_SCHEMA : EXAM_EXTRACTION_SCHEMA,
    modelChain: routing.modelChain,
    temperature: 0.05,
    firstChunkTimeoutMs: routing.firstChunkTimeoutMs,
    totalBudgetMs: routing.totalBudgetMs,
  });

  // Ghi nhận các câu bị khuyết đáp án ở Chế độ 1 (trước khi normalizeParsedExam ép 'MISSING' -> 'A')
  type MissingQuestionTask = {
    part: ExamMatrixPartKey;
    index: number;
    questionNumber: number;
  };
  const missingTasks: MissingQuestionTask[] = [];

  // Giữ tạm mã ảnh DOCX_IMG_k trong options/statements qua bước chuẩn hóa trước khi route upload thành URL thật;
  // đồng thời cứu ref ảnh nếu Gemini lỡ nhúng DOCX_IMG_k trong prompt mà quên điền source_image_ref.
  const protectDocxTokens = (text?: string): string | undefined =>
    typeof text === 'string'
      ? text.replace(
          /<img\b[^>]*\bsrc\s*=\s*(?:"(DOCX_IMG_\d+)"|'(DOCX_IMG_\d+)')[^>]*>/gi,
          (_full, g1, g2) => `[[__${(g1 || g2).toUpperCase()}__]]`
        )
      : text;
  const restoreDocxTokens = (text: string): string =>
    text.replace(/\[\[__(DOCX_IMG_\d+)__\]\]/gi, '<img src="$1" />');

  const withMergedVerification = <T extends Record<string, unknown>>(q: T): T => {
    const rawScratch =
      typeof q.scratchpad_calculation === 'string' ? q.scratchpad_calculation.trim() : '';
    const rawVerify =
      typeof q.verification_check === 'string' ? q.verification_check.trim() : '';
    if (!rawVerify) return q;
    const combined = [rawScratch, `[Kiểm chứng] ${rawVerify}`].filter(Boolean).join('\n');
    return {
      ...q,
      scratchpad_calculation: combined,
    };
  };

  const prepped: ParsedExamData = {
    ...parsed,
    multiple_choice: Array.isArray(parsed?.multiple_choice)
      ? parsed.multiple_choice.map((q, idx) => {
          const rawRec = q as unknown as Record<string, unknown>;
          const merged = withMergedVerification(rawRec);
          const rawAns = String(q?.correct_answer ?? '').trim().toUpperCase();
          const hasValidMcAns = ['A', 'B', 'C', 'D'].includes(rawAns);
          const isMissing =
            isLiteralFileAnswerMode &&
            (rawRec.answer_source === 'missing' || !hasValidMcAns);
          if (isMissing) {
            missingTasks.push({
              part: 'multiple_choice',
              index: idx,
              questionNumber: Number(q?.question_number) || idx + 1,
            });
          }
          const fallbackRef =
            !q.source_image_ref && !q.figure_url && typeof q.prompt === 'string'
              ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
              : undefined;
          return {
            ...(merged as unknown as typeof q),
            answer_source: isLiteralFileAnswerMode ? (isMissing ? undefined : 'file') : 'ai',
            ...(fallbackRef ? { source_image_ref: fallbackRef } : {}),
            ...(Array.isArray(q.options)
              ? {
                  options: q.options.map((o) => ({
                    ...o,
                    text: protectDocxTokens(o?.text) || '',
                  })),
                }
              : {}),
          };
        })
      : [],
    true_false: Array.isArray(parsed?.true_false)
      ? parsed.true_false.map((q, idx) => {
          const rawRec = q as unknown as Record<string, unknown>;
          const merged = withMergedVerification(rawRec);
          const hasStatements = Array.isArray(q?.statements) && q.statements.length > 0;
          const isMissing =
            isLiteralFileAnswerMode &&
            (rawRec.answer_source === 'missing' || !hasStatements);
          if (isMissing) {
            missingTasks.push({
              part: 'true_false',
              index: idx,
              questionNumber: Number(q?.question_number) || idx + 1,
            });
          }
          const fallbackRef =
            !q.source_image_ref && !q.figure_url && typeof q.prompt === 'string'
              ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
              : undefined;
          return {
            ...(merged as unknown as typeof q),
            answer_source: isLiteralFileAnswerMode ? (isMissing ? undefined : 'file') : 'ai',
            ...(fallbackRef ? { source_image_ref: fallbackRef } : {}),
            ...(Array.isArray(q.statements)
              ? {
                  statements: q.statements.map((st) => ({
                    ...st,
                    text: protectDocxTokens(st?.text) || '',
                  })),
                }
              : {}),
          };
        })
      : [],
    short_answer: Array.isArray(parsed?.short_answer)
      ? parsed.short_answer.map((q, idx) => {
          const rawRec = q as unknown as Record<string, unknown>;
          const merged = withMergedVerification(rawRec);
          const hasSaAns = Boolean(String(q?.correct_answer ?? '').trim());
          const isMissing =
            isLiteralFileAnswerMode &&
            (rawRec.answer_source === 'missing' || !hasSaAns);
          if (isMissing) {
            missingTasks.push({
              part: 'short_answer',
              index: idx,
              questionNumber: Number(q?.question_number) || idx + 1,
            });
          }
          const fallbackRef =
            !q.source_image_ref && !q.figure_url && typeof q.prompt === 'string'
              ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
              : undefined;
          return {
            ...(merged as unknown as typeof q),
            answer_source: isLiteralFileAnswerMode ? (isMissing ? undefined : 'file') : 'ai',
            ...(fallbackRef ? { source_image_ref: fallbackRef } : {}),
          };
        })
      : [],
    essay: Array.isArray(parsed?.essay)
      ? parsed.essay.map((q, idx) => {
          const rawRec = q as unknown as Record<string, unknown>;
          const merged = withMergedVerification(rawRec);
          const hasEssaySolutionOrRubric =
            Boolean(String(q?.solution ?? '').trim()) ||
            (Array.isArray(q?.rubric) && q.rubric.length > 0);
          const isMissing =
            isLiteralFileAnswerMode &&
            (rawRec.answer_source === 'missing' || !hasEssaySolutionOrRubric);
          if (isMissing) {
            missingTasks.push({
              part: 'essay',
              index: idx,
              questionNumber: Number(q?.question_number) || idx + 1,
            });
          }
          const fallbackRef =
            !q.source_image_ref && !q.figure_url && typeof q.prompt === 'string'
              ? q.prompt.match(/\b(DOCX_IMG_\d+)\b/i)?.[1]?.toUpperCase()
              : undefined;
          return {
            ...(merged as unknown as typeof q),
            answer_source: isLiteralFileAnswerMode ? (isMissing ? undefined : 'file') : 'ai',
            ...(fallbackRef ? { source_image_ref: fallbackRef } : {}),
          };
        })
      : [],
  };

  const normalized = normalizeParsedExam(prepped, params.fallbackTitle);
  let finalExam: ParsedExamData = {
    ...normalized,
    parse_mode: parseMode,
    model_used: modelUsed,
    skipped_deep_solve: isLiteralFileAnswerMode && missingTasks.length === 0,
    multiple_choice: normalized.multiple_choice.map((q) => ({
      ...q,
      options: q.options.map((o) => ({
        ...o,
        text: restoreDocxTokens(o.text),
      })),
    })),
    true_false: normalized.true_false.map((q) => ({
      ...q,
      statements: q.statements.map((st) => ({
        ...st,
        text: restoreDocxTokens(st.text),
      })),
    })),
  };

  // Chế độ 1: CHỈ tự giải bổ sung nếu có câu thực sự bị khuyết đáp án trong file;
  // nếu toàn bộ câu đã có đáp án từ file gốc -> bỏ qua bước giải lại để trả về ngay trong 3–5s!
  if (isLiteralFileAnswerMode && missingTasks.length > 0) {
    if (missingTasks.length <= 3) {
      const results = await Promise.allSettled(
        missingTasks.map(async (task) => {
          const sourceQ = finalExam[task.part][task.index];
          if (!sourceQ) return null;
          const solvedRes = await solveSingleQuestionProWithGemini({
            part: task.part,
            questionNumber: task.questionNumber,
            points: Number(sourceQ.points) || 0.25,
            examTitle: finalExam.title,
            examDescription: finalExam.description,
            question: sourceQ as unknown as SimilarSourceQuestionInput,
            apiKey: params.apiKey,
          });
          return { task, solvedQ: solvedRes.question };
        })
      );

      for (const r of results) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const { task, solvedQ } = r.value;
        const orig = finalExam[task.part][task.index];
        if (!orig) continue;
        if (task.part === 'multiple_choice') {
          finalExam.multiple_choice[task.index] = {
            ...(orig as ParsedExamData['multiple_choice'][number]),
            correct_answer: (solvedQ as ParsedExamData['multiple_choice'][number]).correct_answer,
            explanation: (solvedQ as ParsedExamData['multiple_choice'][number]).explanation,
            answer_source: 'ai',
          };
        } else if (task.part === 'true_false') {
          const solvedTf = solvedQ as ParsedExamData['true_false'][number];
          const origTf = orig as ParsedExamData['true_false'][number];
          finalExam.true_false[task.index] = {
            ...origTf,
            statements: origTf.statements.map((st, sIdx) => ({
              ...st,
              is_true:
                solvedTf.statements.find((s) => s.label === st.label)?.is_true ??
                solvedTf.statements[sIdx]?.is_true ??
                st.is_true,
            })),
            explanation: solvedTf.explanation,
            answer_source: 'ai',
          };
        } else if (task.part === 'short_answer') {
          const solvedSa = solvedQ as ParsedExamData['short_answer'][number];
          finalExam.short_answer[task.index] = {
            ...(orig as ParsedExamData['short_answer'][number]),
            correct_answer: solvedSa.correct_answer,
            accepted_variants: solvedSa.accepted_variants,
            explanation: solvedSa.explanation,
            answer_source: 'ai',
          };
        } else {
          const solvedEs = solvedQ as ParsedExamData['essay'][number];
          finalExam.essay[task.index] = {
            ...(orig as ParsedExamData['essay'][number]),
            solution: solvedEs.solution,
            rubric: solvedEs.rubric,
            answer_source: 'ai',
          };
        }
      }
    } else {
      // Nếu có > 3 câu khuyết đáp án (VD tải nhầm đề trắng ở Chế độ 1): giải gộp 1 lần nhanh bằng Flash-Lite
      try {
        const missingPayload = missingTasks.map((task) => {
          const q = finalExam[task.part][task.index];
          return {
            part: task.part,
            index: task.index,
            question_number: task.questionNumber,
            points: q?.points ?? 0.25,
            prompt: q?.prompt ?? '',
            ...('options' in (q || {}) ? { options: (q as ParsedExamData['multiple_choice'][number]).options } : {}),
            ...('statements' in (q || {})
              ? {
                  statements: (q as ParsedExamData['true_false'][number]).statements.map((s) => ({
                    label: s.label,
                    text: s.text,
                  })),
                }
              : {}),
          };
        });
        const batchRes = await generateStructuredJsonWithFallback<{
          solved?: Array<{
            part: ExamMatrixPartKey;
            index: number;
            correct_answer?: string;
            statements?: Array<{ label: 'a' | 'b' | 'c' | 'd'; is_true: boolean }>;
            accepted_variants?: string[];
            explanation?: string;
            solution?: string;
            rubric?: EssayRubricStep[];
          }>;
        }>({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: [
            {
              text: `Giải bổ sung nhanh nhưng chính xác các câu hỏi bị khuyết đáp án sau (trả JSON { "solved": [...] }):\n${JSON.stringify(missingPayload)}`,
            },
          ],
          systemInstruction: `Bạn là giáo viên Toán THPT. Hãy giải chính xác các câu hỏi bị khuyết đáp án và trả về JSON { "solved": [{ "part": "...", "index": 0, "correct_answer": "A"|"B"|"C"|"D"|"<số>", "statements": [{"label":"a","is_true":true}], "accepted_variants": [], "explanation": "...", "solution": "...", "rubric": [{"step":"Bước 1","description":"...","points":0.5}] }] }. Công thức bọc trong $...$ escape chuẩn JSON.`,
          modelChain: GEMINI_FREE_MODEL_CHAIN,
          temperature: 0.1,
          firstChunkTimeoutMs: 14_000,
          totalBudgetMs: 22_000,
        });

        for (const item of batchRes.data?.solved || []) {
          const orig = finalExam[item.part]?.[item.index];
          if (!orig) continue;
          if (item.part === 'multiple_choice') {
            const ans = String(item.correct_answer || '').trim().toUpperCase();
            finalExam.multiple_choice[item.index] = {
              ...(orig as ParsedExamData['multiple_choice'][number]),
              correct_answer: (['A', 'B', 'C', 'D'].includes(ans) ? ans : 'A') as
                | 'A'
                | 'B'
                | 'C'
                | 'D',
              explanation: normalizeQuestionContent(item.explanation || '').trim(),
              answer_source: 'ai',
            };
          } else if (item.part === 'true_false') {
            const origTf = orig as ParsedExamData['true_false'][number];
            finalExam.true_false[item.index] = {
              ...origTf,
              statements: origTf.statements.map((st, sIdx) => ({
                ...st,
                is_true:
                  item.statements?.find((s) => s.label === st.label)?.is_true ??
                  item.statements?.[sIdx]?.is_true ??
                  st.is_true,
              })),
              explanation: normalizeQuestionContent(item.explanation || '').trim(),
              answer_source: 'ai',
            };
          } else if (item.part === 'short_answer') {
            finalExam.short_answer[item.index] = {
              ...(orig as ParsedExamData['short_answer'][number]),
              correct_answer: String(item.correct_answer ?? '').trim(),
              accepted_variants: Array.isArray(item.accepted_variants)
                ? item.accepted_variants.map((v) => String(v).trim()).filter(Boolean)
                : [],
              explanation: normalizeQuestionContent(item.explanation || '').trim(),
              answer_source: 'ai',
            };
          } else {
            finalExam.essay[item.index] = {
              ...(orig as ParsedExamData['essay'][number]),
              solution: normalizeQuestionContent(item.solution || '').trim(),
              rubric: Array.isArray(item.rubric) && item.rubric.length > 0
                ? item.rubric
                : (orig as ParsedExamData['essay'][number]).rubric,
              answer_source: 'ai',
            };
          }
        }
      } catch (err) {
        console.warn('[parseExamWithGemini] Lỗi giải bổ sung hàng loạt câu khuyết đáp án:', err);
      }
    }
  }

  return finalExam;
}

export type ExamMatrixPartKey = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export interface MatrixSectionPlan {
  part: ExamMatrixPartKey;
  count: number;
  points_per_question: number;
  section_instruction: string;
  level_slots?: CognitiveLevel[];
}

export interface ExamMatrixPlan {
  title: string;
  description: string;
  matrix_summary: string;
  sections: MatrixSectionPlan[];
}

export function normalizeSectionLevelSlots(
  rawSlots: unknown,
  count: number,
  part: ExamMatrixPartKey
): CognitiveLevel[] {
  const safeCount = Math.max(0, Math.round(count));
  if (safeCount === 0) return [];

  const parsed: CognitiveLevel[] = Array.isArray(rawSlots)
    ? rawSlots
        .map((entry) => normalizeCognitiveLevel(entry))
        .filter((lv): lv is CognitiveLevel => Boolean(lv))
    : [];

  if (parsed.length >= safeCount) {
    return parsed.slice(0, safeCount);
  }

  // Phân bổ dự phòng chuẩn Bộ GD&ĐT nếu AI không xuất đủ level_slots
  if (parsed.length > 0) {
    const out = [...parsed];
    while (out.length < safeCount) {
      out.push(out[out.length - 1]);
    }
    return out;
  }

  if (part === 'multiple_choice') {
    const nbCount = Math.max(1, Math.round(safeCount * 0.45));
    const thCount = Math.max(1, Math.round(safeCount * 0.35));
    const vdcCount = safeCount >= 8 ? Math.max(1, Math.floor(safeCount * 0.1)) : 0;
    const vdCount = Math.max(0, safeCount - nbCount - thCount - vdcCount);
    return [
      ...Array<CognitiveLevel>(nbCount).fill('NB'),
      ...Array<CognitiveLevel>(thCount).fill('TH'),
      ...Array<CognitiveLevel>(vdCount).fill('VD'),
      ...Array<CognitiveLevel>(vdcCount).fill('VDC'),
    ].slice(0, safeCount);
  }

  if (part === 'true_false') {
    return Array.from({ length: safeCount }, (_, idx) =>
      idx === safeCount - 1 && safeCount >= 2 ? 'VD' : 'TH'
    );
  }

  if (part === 'short_answer') {
    return Array.from({ length: safeCount }, (_, idx) => {
      if (safeCount === 1) return 'VD';
      if (idx === safeCount - 1) return 'VDC';
      if (idx === 0) return 'TH';
      return 'VD';
    });
  }

  // essay
  return Array.from({ length: safeCount }, (_, idx) => {
    if (idx === safeCount - 1) return safeCount >= 2 ? 'VDC' : 'VD';
    if (idx === 0) return 'TH';
    return 'VD';
  });
}

export const VIETNAMESE_LIMIT_SUM_LATEX_RULE = `- Mọi ký hiệu giới hạn trong câu hỏi và lời giải BẮT BUỘC viết dưới dạng \`\\\\lim\\\\limits_{x \\\\to ...}\` (ví dụ: \`\\\\lim\\\\limits_{x \\\\to -3} f(x)\`, \`\\\\lim\\\\limits_{n \\\\to +\\\\infty} u_n\`), tuyệt đối không viết \`\\\\lim_{...}\`; tương tự ký hiệu tổng xích-ma viết \`\\\\sum\\\\limits_{...}^{...}\` để cận nằm đúng chuẩn SGK Việt Nam.`;

const STRICT_MATH_QUALITY_RULES = `BỘ QUY TẮC RÀNG BUỘC CHUYÊN MÔN NGHIÊM NGẶT (BẮT BUỘC TUÂN THỦ 100%):
1. KHÔNG RA CÂU HỎI PHỤ THUỘC HÌNH VẼ THIẾU DỮ LIỆU, CẤM LẶP BẢNG MARKDOWN & ĐỒNG BỘ HÌNH SVG CHUẨN SGK:
   - Tuyệt đối KHÔNG viết "như hình vẽ dưới đây", "như bảng biến thiên dưới đây", "đồ thị", "đường cong" nếu KHÔNG sinh kèm dữ liệu hình trong \`variation_table\`, \`function_graph\` hoặc \`svg_code\`.
   - **Nếu câu hỏi dùng Bảng biến thiên / Bảng xét dấu:** BẮT BUỘC điền dữ liệu vào trường \`variation_table\` và **KIỂM TRA CHÉO TOÁN HỌC 100%**: trên mỗi khoảng mang dấu \`+\`, giá trị bên trái PHẢI nhỏ hơn giá trị bên phải (đặc biệt tại điểm không xác định \`||\`, giới hạn trái là \`+\\infty\` ở đỉnh và giới hạn phải là \`-\\infty\` ở đáy: \`"+\\infty||-\\infty"\`); trên mỗi khoảng mang dấu \`-\`, giá trị bên trái PHẢI lớn hơn giá trị bên phải (tại \`||\`, giới hạn trái là \`-\\infty\` ở đáy và giới hạn phải là \`+\\infty\` ở đỉnh: \`"-\\infty||+\\infty"\`). **NGHIÊM CẤM chèn thêm bảng Markdown \`| x | ... |\`, bảng HTML hay ký tự mũi tên text vào trong trường \`question_text\`** khi đã dùng \`variation_table\` (chỉ viết phần lời dẫn câu hỏi trong \`question_text\`).
   - **Nếu câu hỏi nhắc đến "đồ thị", "hình vẽ bên dưới", "đường cong", hoặc câu nhận diện đồ thị hàm số:** BẮT BUỘC điền ĐẦY ĐỦ trường \`function_graph\` (gồm \`expression\` chuẩn toán như \`x^3 - 3*x + 2\` hoặc \`(2*x - 1)/(x + 1)\`, miền \`x_min\`, \`x_max\`, \`y_min\`, \`y_max\`, \`asymptotes_x\`, \`asymptotes_y\` và danh sách \`key_points\` để gióng nét đứt tọa độ). Không bao giờ để \`function_graph = null\` khi câu hỏi có nhắc đồ thị/đường cong!
   - **Nếu câu hỏi Hình học không gian / Hình học phẳng cần hình minh họa:** điền \`svg_code\` là mã \`<svg viewBox="0 0 320 240" ...>...</svg>\` nền trắng tinh khiết (KHÔNG vẽ khung viền \`<rect>\` bao quanh hình), nét thấy \`#0f172a\` \`stroke-width="1.5"\`, nét khuất \`#475569\` \`stroke-dasharray="4,3"\`, ký hiệu góc vuông nhỏ gọn \`8x8\`, chấm đỉnh tròn nhỏ \`r="2"\`, nhãn đỉnh chữ in nghiêng \`Times New Roman\` \`14px\` đặt cách đỉnh \`12px\` hướng ra ngoài hình (KHÔNG dùng \`<foreignObject>\` hay \`<script>\`).
2. ĐIỀU KIỆN XÁC ĐỊNH & TÍNH DUY NHẤT CỦA ĐÁP ÁN:
   - Mọi phương trình, bất phương trình, hàm số, bài toán thực tế đều phải có điều kiện xác định chặt chẽ.
   - Với Trắc nghiệm 4 lựa chọn (A, B, C, D): chỉ được phép có DUY NHẤT 1 phương án đúng; 3 phương án nhiễu phải sai rõ ràng về bản chất toán học (không mập mờ, không làm tròn gây trùng hoặc gần trùng đáp án).
3. BẢNG THỐNG KÊ / MẪU SỐ LIỆU GHÉP NHÓM DẠNG NGANG TIẾT KIỆM GIẤY:
   - Bảng số liệu thống kê (nhóm/khoảng, giá trị, tần số...) BẮT BUỘC viết theo **BẢNG NGANG 2-3 HÀNG** (Hàng 1 là tên các nhóm/khoảng hoặc giá trị x_i; Hàng 2 là tần số n_i tương ứng), tuyệt đối KHÔNG kẻ bảng dọc 2 cột dài tốn giấy.
4. SỐ LIỆU CHUẨN ĐẸP & CHƯƠNG TRÌNH GDPT 2018 (KẾT NỐI TRI THỨC VỚI CUỘC SỐNG):
   - Ưu tiên chọn tham số/tần số đối xứng hoặc đẹp sao cho nghiệm, số trung bình, kết quả là số nguyên hoặc số thập phân hữu hạn chính xác.
   - Khi tính nháp các bài có tổng nhiều số hạng (như bảng tần số, phương sai, kỳ vọng, tích phân từng phần), PHẢI tính và viết rõ từng tích trung gian rồi cộng lần lượt.
   - Nếu là bài toán thực tế có làm tròn số ở Phần III (Trả lời ngắn), PHẢI ghi rõ quy tắc làm tròn ngay cuối đề bài.
5. BÁM SÁT ĐÚNG PHÂN PHỐI CHƯƠNG TRÌNH HỌC KỲ 1 / HỌC KỲ 2 & CHUẨN KÝ HIỆU SGK VIỆT NAM:
   - Không ra kiến thức vượt chương trình hoặc kiến thức của kỳ sau (VD: không đưa Tích phân, Oxyz của HK2 vào đề kiểm tra HK1).
   ${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`;

export const VISUAL_JSON_SCHEMA_NOTE = `TÙY CHỌN DỮ LIỆU HÌNH VẼ CHUẨN SGK (ĐỂ \`null\` NẾU CÂU KHÔNG CẦN HÌNH):
- \`"cognitive_level"\`: bắt buộc 1 trong 4 mã \`"NB"\` | \`"TH"\` | \`"VD"\` | \`"VDC"\` đúng vị trí ma trận.
- \`"variation_table"\`: BẮT BUỘC điền khi câu có Bảng biến thiên / Xét dấu. Mẫu hàm đa thức: \`{ "x_values": ["-\\\\infty", "-1", "1", "+\\\\infty"], "y_prime_signs": ["+", "0", "-", "0", "+"], "y_values": ["-\\\\infty", "4", "0", "+\\\\infty"], "asymptotes": [] }\`. Mẫu hàm phân thức có tiệm cận đứng \`x = 1\`: nếu \`y'\` mang dấu \`+\` thì \`{ "x_values": ["-\\\\infty", "1", "+\\\\infty"], "y_prime_signs": ["+", "||", "+"], "y_values": ["4", "+\\\\infty||-\\\\infty", "4"], "asymptotes": ["1"] }\` (nếu \`y'\` mang dấu \`-\` thì \`y_values\` tại \`||\` PHẢI là \`"-\\\\infty||+\\\\infty"\`). Kiểm tra chéo: khoảng dấu \`+\` giá trị trái < phải; khoảng dấu \`-\` giá trị trái > phải. KHI ĐÃ ĐIỀN \`variation_table\`, NGHIÊM CẤM lặp lại bảng \`| x | ... |\` trong \`question_text\`!
- \`"function_graph"\`: BẮT BUỘC điền bất cứ khi nào câu nhắc "đồ thị", "hình vẽ bên dưới", "đường cong", hoặc nhận diện đồ thị hàm số: \`{ "expression": "x^3 - 3*x + 2", "x_min": -3, "x_max": 3, "y_min": -2, "y_max": 6, "asymptotes_x": [], "asymptotes_y": [], "key_points": [{ "x": -1, "y": 4, "dashed_to_axes": true }, { "x": 1, "y": 0, "dashed_to_axes": true }] }\`.
- \`"svg_code"\`: dùng khi cần hình học không gian/hình phẳng minh họa: chuỗi \`"<svg viewBox=\\"0 0 320 240\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>"\` nền trắng không vẽ khung viền ngoài, thuần \`<line>\`, \`<polygon>\`, \`<path>\`, \`<circle r=\\"2\\">\`, \`<text font-family=\\"Times New Roman, serif\\" font-style=\\"italic\\" font-size=\\"14\\">\` cách đỉnh \`12px\` ra ngoài hình (nét thấy \`1.5px\` \`#0f172a\`, nét khuất \`stroke-dasharray=\\"4,3\\"\` \`#475569\`, góc vuông \`8x8\`, không \`<foreignObject>\`).`;

function mapSelfVerifiedRawQuestions(list: unknown[]): Array<Record<string, unknown>> {
  return (list || []).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const promptText =
      typeof obj.question_text === 'string' && obj.question_text.trim()
        ? obj.question_text
        : typeof obj.prompt === 'string'
        ? obj.prompt
        : '';
    const stepSolution =
      typeof obj.step_by_step_solution === 'string'
        ? obj.step_by_step_solution.trim()
        : '';
    const verificationCheck =
      typeof obj.verification_check === 'string'
        ? obj.verification_check.trim()
        : '';
    const combinedScratchpad = [
      stepSolution,
      verificationCheck ? `[Kiểm chứng] ${verificationCheck}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim()
        ? obj.explanation
        : stepSolution;
    const solution =
      typeof obj.solution === 'string' && obj.solution.trim()
        ? obj.solution
        : stepSolution;
    const cognitiveLevel = normalizeCognitiveLevel(obj.cognitive_level);

    return {
      ...obj,
      prompt: promptText,
      ...(cognitiveLevel ? { cognitive_level: cognitiveLevel } : {}),
      ...(combinedScratchpad ? { scratchpad_calculation: combinedScratchpad } : {}),
      ...(explanation ? { explanation } : {}),
      ...(solution ? { solution } : {}),
    };
  });
}

export async function planExamMatrixWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{ plan: ExamMatrixPlan; modelUsed: string }> {

  const systemInstruction = `Bạn là chuyên gia lập ma trận đề thi Toán THPT Việt Nam theo chương trình GDPT 2018 (Kết nối tri thức) và cấu trúc Bộ GD&ĐT.
Nhiệm vụ: Đọc nhanh mô tả/tệp Ma trận đầu vào và trả về DUY NHẤT một JSON object hợp lệ (không bọc markdown) đúng cấu trúc sau:
{
  "title": "Tên đề thi phù hợp",
  "description": "Mô tả ngắn gọn (lớp, bộ sách Kết nối tri thức, thời gian, tổng điểm)",
  "matrix_summary": "Tóm tắt phạm vi chương/bài học đúng học kỳ và tỷ lệ Nhận biết - Thông hiểu - Vận dụng - Vận dụng cao",
  "sections": [
    {
      "part": "multiple_choice",
      "count": 12,
      "points_per_question": 0.25,
      "level_slots": ["NB", "NB", "NB", "NB", "NB", "NB", "TH", "TH", "TH", "TH", "VD", "VD"],
      "section_instruction": "Chi tiết chủ đề & mức độ từng câu theo đúng level_slots (ghi rõ câu nào cần vẽ đồ thị/BBT/hình học, câu nào bảng thống kê ngang, đúng học kỳ)"
    },
    {
      "part": "true_false",
      "count": 2,
      "points_per_question": 1.0,
      "level_slots": ["TH", "VD"],
      "section_instruction": "..."
    },
    {
      "part": "short_answer",
      "count": 4,
      "points_per_question": 0.5,
      "level_slots": ["TH", "VD", "VD", "VDC"],
      "section_instruction": "..."
    },
    {
      "part": "essay",
      "count": 3,
      "points_per_question": 1.0,
      "level_slots": ["TH", "VD", "VDC"],
      "section_instruction": "..."
    }
  ]
}
QUY TẮC:
- Trường "part" chỉ nhận 1 trong 4 giá trị: "multiple_choice", "true_false", "short_answer", "essay".
- Trường "level_slots" BẮT BUỘC có độ dài bằng ĐÚNG "count", chỉ dùng 4 mã "NB" (Nhận biết), "TH" (Thông hiểu), "VD" (Vận dụng), "VDC" (Vận dụng cao), phản ánh CHÍNH XÁC số lượng/tỷ lệ NB-TH-VD-VDC trong ma trận/mô tả của giáo viên!
- Nếu đề KHÔNG có phần nào (VD: Đề thi Tốt nghiệp THPT không có Tự luận), đặt count = 0 và level_slots = [] cho phần đó.
- Nếu người dùng không nêu số câu cụ thể, tự phân bổ cấu trúc chuẩn 10 điểm theo thời lượng (45p: 8 TN + 2 Đ/S + 2 TLN + 2 Tự luận; 90p: 12 TN + 2 Đ/S + 4 TLN + 3 Tự luận).
- Đảm bảo đúng phạm vi Học kỳ 1 / Học kỳ 2 theo yêu cầu, không đưa kiến thức vượt cấp hoặc kỳ sau vào ma trận.`;

  const { data: rawPlan, modelUsed } = await generateStructuredJsonWithFallback<ExamMatrixPlan>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: params.parts,
    systemInstruction,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.1,
    firstChunkTimeoutMs: 15_000,
    totalBudgetMs: 30_000,
  });

  const order: ExamMatrixPartKey[] = ['multiple_choice', 'true_false', 'short_answer', 'essay'];
  const defaults: Record<ExamMatrixPartKey, number> = {
    multiple_choice: 0.25,
    true_false: 1.0,
    short_answer: 0.5,
    essay: 1.0,
  };

  const normalizedSections: MatrixSectionPlan[] = order
    .map((partKey) => {
      const found = Array.isArray(rawPlan?.sections)
        ? rawPlan.sections.find((s) => s.part === partKey)
        : undefined;
      const count = Math.max(0, Math.min(40, Math.round(Number(found?.count) || 0)));
      const pts =
        Number(found?.points_per_question) > 0
          ? Math.round(Number(found?.points_per_question) * 100) / 100
          : defaults[partKey];
      return {
        part: partKey,
        count,
        points_per_question: pts,
        section_instruction: String(found?.section_instruction || '').trim(),
        level_slots: normalizeSectionLevelSlots(found?.level_slots, count, partKey),
      };
    })
    .filter((s) => s.count > 0);

  if (normalizedSections.length === 0) {
    normalizedSections.push(
      {
        part: 'multiple_choice',
        count: 12,
        points_per_question: 0.25,
        section_instruction: '',
        level_slots: normalizeSectionLevelSlots(undefined, 12, 'multiple_choice'),
      },
      {
        part: 'true_false',
        count: 2,
        points_per_question: 1.0,
        section_instruction: '',
        level_slots: normalizeSectionLevelSlots(undefined, 2, 'true_false'),
      },
      {
        part: 'short_answer',
        count: 4,
        points_per_question: 0.5,
        section_instruction: '',
        level_slots: normalizeSectionLevelSlots(undefined, 4, 'short_answer'),
      },
      {
        part: 'essay',
        count: 3,
        points_per_question: 1.0,
        section_instruction: '',
        level_slots: normalizeSectionLevelSlots(undefined, 3, 'essay'),
      }
    );
  }

  return {
    plan: {
      title: (rawPlan?.title || params.fallbackTitle || 'Đề kiểm tra Toán theo Ma trận BGD').trim(),
      description: (rawPlan?.description || 'Chương trình Kết nối tri thức - Chuẩn Bộ GD&ĐT').trim(),
      matrix_summary: (rawPlan?.matrix_summary || '').trim(),
      sections: normalizedSections,
    },
    modelUsed,
  };
}

function getSectionJsonTemplate(
  part: ExamMatrixPartKey,
  deepReasoning = false,
  conciseMode = false
): string {
  if (part === 'multiple_choice') {
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 0.25,
      "cognitive_level": "NB",
      "question_text": "Nội dung đề bài chặt chẽ, đầy đủ dữ kiện, bọc công thức trong $...$ (không ghi Câu 1:)",
      "variation_table": null,
      "function_graph": null,
      "svg_code": null,
      "step_by_step_solution": "${
        conciseMode
          ? 'Giải súc tích 3-5 dòng: nêu ĐKXĐ, công thức/biến đổi trọng tâm và đáp số cụ thể.'
          : deepReasoning
          ? 'Giải tường minh TỪNG BƯỚC: nêu ĐKXĐ, từng phép biến đổi đại số/đạo hàm/hình học/BĐT, dấu bằng xảy ra khi nào và tính ra giá trị cụ thể (cấm viết chung chung bỏ bước).'
          : 'Giải chi tiết từng bước từ đầu đến cuối, nêu ĐKXĐ, không bỏ bước biến đổi trung gian.'
      }",
      "verification_check": "${
        conciseMode
          ? 'Thay ngược kiểm tra 1 dòng xác nhận đáp án đúng duy nhất.'
          : 'Thay ngược kết quả vừa tính vào giả thiết đề bài (Back-Substitution Check), xác nhận chỉ có duy nhất 1 phương án đúng, không phụ thuộc hình thiếu.'
      }",
      "options": [
        { "label": "A", "text": "..." },
        { "label": "B", "text": "..." },
        { "label": "C", "text": "..." },
        { "label": "D", "text": "..." }
      ],
      "correct_answer": "A",
      "explanation": "${
        conciseMode
          ? 'Lời giải súc tích 2-4 dòng đi thẳng vào công thức và chốt phương án (VD: Chọn A.).'
          : deepReasoning
          ? 'Lời giải chi tiết đầy đủ các bước biến đổi và kết luận chốt đáp án (VD: Chọn A.).'
          : 'Lời giải chi tiết từng bước rõ ràng và chốt phương án chọn.'
      }"
    }
  ]
}`;
  }
  if (part === 'true_false') {
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 1.0,
      "cognitive_level": "TH",
      "question_text": "Nội dung dẫn chung chặt chẽ, đầy đủ hàm số/giả thiết...",
      "variation_table": null,
      "function_graph": null,
      "svg_code": null,
      "step_by_step_solution": "${
        conciseMode
          ? 'Súc tích 3-5 dòng nêu công thức/kết quả tính cho từng ý a, b, c, d.'
          : 'Tính toán và chứng minh tường minh từng ý a, b, c, d với con số/biểu thức cụ thể, kiểm tra kỹ dấu >, >=, biên và ĐKXĐ.'
      }",
      "verification_check": "${
        conciseMode
          ? 'Kiểm tra nhanh từng ý a, b, c, d khớp is_true.'
          : 'Thay số kiểm chứng lại từng ý a, b, c, d trước khi chốt Đúng/Sai.'
      }",
      "statements": [
        { "label": "a", "text": "Mệnh đề a...", "is_true": true },
        { "label": "b", "text": "Mệnh đề b...", "is_true": false },
        { "label": "c", "text": "Mệnh đề c...", "is_true": true },
        { "label": "d", "text": "Mệnh đề d...", "is_true": false }
      ],
      "explanation": "Chốt ngắn gọn từng ý: a) Đúng/Sai..., b) Đúng/Sai..., c) Đúng/Sai..., d) Đúng/Sai..."
    }
  ]
}`;
  }
  if (part === 'short_answer') {
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 0.5,
      "cognitive_level": "VD",
      "question_text": "Nội dung câu hỏi (ghi rõ quy tắc làm tròn nếu kết quả thập phân, không chèn Đáp số: ....)",
      "variation_table": null,
      "function_graph": null,
      "svg_code": null,
      "step_by_step_solution": "${
        conciseMode
          ? 'Giải súc tích 3-5 dòng đi thẳng vào công thức, ĐKXĐ và con số đáp án cuối.'
          : 'Giải từng bước tường minh từ ĐKXĐ đến từng phép biến đổi trung gian và quy tắc làm tròn số chuẩn.'
      }",
      "verification_check": "${
        conciseMode
          ? 'Xác nhận 1 dòng đáp số khớp giả thiết.'
          : 'Thay ngược đáp số vào giả thiết đề bài kiểm chứng 100%, xác nhận correct_answer chỉ là 1 con số duy nhất không kèm đơn vị.'
      }",
      "correct_answer": "12,5",
      "accepted_variants": ["12.5", "25/2"],
      "explanation": "${
        conciseMode
          ? 'Lời giải súc tích 2-4 dòng dẫn ra con số đáp án.'
          : 'Lời giải chi tiết từng bước dẫn tới con số đáp án.'
      }"
    }
  ]
}`;
  }
  return `{
  "questions": [
    {
      "question_number": 1,
      "points": 1.0,
      "cognitive_level": "VD",
      "question_text": "Nội dung câu tự luận chặt chẽ, đầy đủ giả thiết...",
      "variation_table": null,
      "function_graph": null,
      "svg_code": null,
      "step_by_step_solution": "${
        conciseMode
          ? 'Nháp súc tích 3-5 dòng nêu công thức trọng tâm và đáp số cuối cùng.'
          : 'Giải nháp tường minh mọi phép biến đổi đại số/hình học, điều kiện dấu bằng và tính ra đáp số cuối cùng.'
      }",
      "verification_check": "${
        conciseMode
          ? 'Kiểm tra đáp số và tổng điểm rubric bằng đúng points.'
          : 'Thay ngược kết quả vào giả thiết kiểm chứng 100% và kiểm tra tổng điểm rubric bằng đúng points.'
      }",
      "solution": "${
        conciseMode
          ? 'Lời giải chuẩn súc tích theo từng bước chấm, kết thúc bằng **Vậy ...**.'
          : 'Lời giải mẫu chi tiết từng ý (cấm viết chung chung), có dòng **Vậy ...** in đậm kết luận ở cuối.'
      }",
      "rubric": [
        { "step": "Ý 1 - Bước 1", "description": "Nêu điều kiện / thiết lập bài toán", "points": 0.25 },
        { "step": "Ý 1 - Bước 2", "description": "Biến đổi trung gian", "points": 0.5 },
        { "step": "Kết luận", "description": "Chốt kết quả cuối cùng", "points": 0.25 }
      ]
    }
  ]
}`;
}

export type SimilarVariationMode = 'numbers_and_expressions' | 'equivalent_matrix';

export interface SimilarSourceQuestionInput {
  question_number: number;
  points: number;
  cognitive_level?: CognitiveLevel;
  prompt: string;
  has_original_figure?: boolean;
  image_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  svg_code?: string;
  options?: Array<{ label: string; text: string }>;
  statements?: Array<{ label: string; text: string; is_true: boolean }>;
  correct_answer?: string;
  accepted_variants?: string[];
  solution?: string;
  rubric?: EssayRubricStep[];
}

export const EXAM_PART_NAME_MAP: Record<ExamMatrixPartKey, string> = {
  multiple_choice: 'Phần I — Trắc nghiệm nhiều lựa chọn (4 phương án A, B, C, D)',
  true_false: 'Phần II — Trắc nghiệm Đúng / Sai (mỗi câu gồm 4 mệnh đề a, b, c, d)',
  short_answer: 'Phần III — Câu hỏi Trả lời ngắn (đáp số số học duy nhất)',
  essay: 'Phần IV — Tự luận (kèm lời giải chuẩn và thang điểm Rubric)',
};

function extractSectionQuestionsArray(rawSection: unknown, part: ExamMatrixPartKey): unknown[] {
  if (Array.isArray(rawSection)) return rawSection;
  if (rawSection && typeof rawSection === 'object') {
    const obj = rawSection as Record<string, unknown>;
    if (Array.isArray(obj.questions)) return obj.questions;
    if (Array.isArray(obj[part])) return obj[part] as unknown[];
  }
  return [];
}

const COGNITIVE_LEVEL_LABEL_VI: Record<CognitiveLevel, string> = {
  NB: 'Nhận biết',
  TH: 'Thông hiểu',
  VD: 'Vận dụng',
  VDC: 'Vận dụng cao',
};

const ORPHAN_FIGURE_REF_RE =
  /(?:như\s+hình\s+vẽ(?:\s+(?:bên\s+)?dưới(?:\s+đây)?|\s+bên)?|hình\s+vẽ\s+(?:dưới\s+đây|bên\s+dưới|bên)|như\s+đồ\s*thị(?:\s+(?:dưới\s+đây|bên\s+dưới|bên))?|đồ\s*thị\s+(?:trong|ở)\s+hình|đồ\s*thị\s+hàm\s+số\s+(?:như|ở|trong)\s+hình|đường\s+cong\s+(?:trong|ở)\s+hình|bảng\s+biến\s+thiên\s+(?:như\s+hình|dưới\s+đây|bên\s+dưới|bên)|bảng\s+xét\s+dấu\s+(?:như\s+hình|dưới\s+đây|bên\s+dưới|bên)|quan\s+sát\s+hình\s+bên)/i;

function hasOrphanedVisualReference(q: {
  prompt?: string;
  figure_svg?: string;
  figure_url?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
}): boolean {
  if (!q.prompt) return false;
  if (q.figure_svg || q.figure_url || q.variation_table || q.function_graph) {
    return false;
  }
  return ORPHAN_FIGURE_REF_RE.test(q.prompt);
}

function normalizeSectionQuestions(params: {
  part: ExamMatrixPartKey;
  rawSection: unknown;
  startNum: number;
  examTitle: string;
  examDescription: string;
}): ParsedExamData[ExamMatrixPartKey] {
  const extractedQuestions = extractSectionQuestionsArray(params.rawSection, params.part);
  const mappedRaw = mapSelfVerifiedRawQuestions(extractedQuestions);

  const partialRaw: ParsedExamData = {
    title: params.examTitle,
    description: params.examDescription,
    multiple_choice:
      params.part === 'multiple_choice'
        ? (mappedRaw as unknown as ParsedExamData['multiple_choice'])
        : [],
    true_false:
      params.part === 'true_false'
        ? (mappedRaw as unknown as ParsedExamData['true_false'])
        : [],
    short_answer:
      params.part === 'short_answer'
        ? (mappedRaw as unknown as ParsedExamData['short_answer'])
        : [],
    essay:
      params.part === 'essay'
        ? (mappedRaw as unknown as ParsedExamData['essay'])
        : [],
  };

  const normalized = normalizeParsedExam(partialRaw, params.examTitle);
  const list = normalized[params.part] as Array<{ question_number: number }>;
  return list.map((q, idx) => {
    const rest = { ...(q as Record<string, unknown>) };
    delete rest.source_image_ref;
    delete rest.figure_page;
    delete rest.figure_bbox;
    delete rest.figure_url;
    delete rest.svg_code;
    return {
      ...rest,
      question_number: params.startNum + idx,
    };
  }) as ParsedExamData[ExamMatrixPartKey];
}

export function alignEssayRubricPoints(
  rubric: EssayRubricStep[],
  targetPoints: number
): EssayRubricStep[] {
  if (rubric.length === 0) {
    return [{ step: 'Bước 1', description: 'Trình bày lời giải đúng và đủ', points: targetPoints }];
  }
  const sum = Math.round(rubric.reduce((acc, r) => acc + (Number(r.points) || 0), 0) * 100) / 100;
  if (Math.abs(sum - targetPoints) <= 0.01) {
    return rubric;
  }
  if (sum <= 0) {
    const perStep = Math.round((targetPoints / rubric.length) * 100) / 100;
    const adjusted = rubric.map((r, idx) => ({
      ...r,
      points:
        idx === rubric.length - 1
          ? Math.max(0, Math.round((targetPoints - perStep * (rubric.length - 1)) * 100) / 100)
          : perStep,
    }));
    return adjusted;
  }
  let remaining = targetPoints;
  return rubric.map((step, idx) => {
    if (idx === rubric.length - 1) {
      return {
        ...step,
        points: Math.max(0, Math.round(remaining * 100) / 100),
      };
    }
    const scaled = Math.max(
      0,
      Math.min(remaining, Math.round(((Number(step.points) || 0) / sum) * targetPoints * 100) / 100)
    );
    remaining = Math.round((remaining - scaled) * 100) / 100;
    return {
      ...step,
      points: scaled,
    };
  });
}

export async function generateExamSectionFromMatrixWithGemini(params: {
  part: ExamMatrixPartKey;
  count: number;
  startQuestionNumber?: number;
  totalInSection?: number;
  pointsPerQuestion: number;
  examTitle: string;
  examDescription: string;
  matrixSummary: string;
  sectionInstruction: string;
  levelSlots?: CognitiveLevel[];
  promptText: string;
  avoidTopics?: string[];
  extraParts?: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  questions: ParsedExamData[ExamMatrixPartKey];
  modelUsed: string;
}> {
  const startNum = Math.max(1, params.startQuestionNumber ?? 1);
  const resolvedLevelSlots =
    params.levelSlots && params.levelSlots.length > 0
      ? normalizeSectionLevelSlots(params.levelSlots, params.count, params.part)
      : normalizeSectionLevelSlots(undefined, params.count, params.part);

  const levelAssignmentText = resolvedLevelSlots
    .map(
      (lv, idx) =>
        `Câu ${startNum + idx}: [${lv}] ${COGNITIVE_LEVEL_LABEL_VI[lv]}`
    )
    .join('; ');

  const routing = detectSmartDifficultyRouting({
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    promptText: [
      params.sectionInstruction,
      params.matrixSummary,
      params.promptText,
    ]
      .filter(Boolean)
      .join('\n'),
    part: params.part,
    startQuestionNumber: startNum,
    count: params.count,
    totalInSection: params.totalInSection,
    levelSlots: resolvedLevelSlots,
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const conciseMode = params.count > 1;
  const solutionRules = conciseMode
    ? CONCISE_MATRIX_SOLUTION_RULES
    : EXPLICIT_SOLUTION_AND_VERIFICATION_RULES;

  const systemInstruction = `Bạn là chuyên gia biên soạn đề thi Toán THPT Việt Nam theo Chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và cấu trúc chuẩn Bộ GD&ĐT.

NHIỆM VỤ: Biên soạn ĐÚNG ${params.count} câu hỏi cho ${EXAM_PART_NAME_MAP[params.part]} (đánh số từ ${startNum} đến ${startNum + params.count - 1}), mỗi câu khoảng ${params.pointsPerQuestion} điểm.

${STRICT_MATH_QUALITY_RULES}

${solutionRules}

${VISUAL_JSON_SCHEMA_NOTE}

ĐỊNH DẠNG CHUẨN KATEX & WEB:
- Mọi công thức Toán bọc bằng $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).
- Không ghi tiền tố "Câu X:" ở đầu "question_text"; không chèn dòng "Đáp số: ..." vào câu trả lời ngắn.
- Bảng số liệu thống kê/mẫu số liệu ghép nhóm viết dạng BẢNG NGANG 2-3 HÀNG bằng Markdown | Nhóm | ... |\\n| :---: | ... |\\n| Tần số | ... |.
- Chỉ đặt trường "svg_code" với hình học (khi cần hình minh họa); Bảng biến thiên dùng "variation_table"; Đồ thị hàm số dùng "function_graph". KHÔNG sinh <br>, <img> hay ASCII art.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG CẤU TRÚC MẪU SAU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning, conciseMode)}`;

  const userPromptSections = [
    `ĐỀ THI: ${params.examTitle} (${params.examDescription})`,
    `CẦN BIÊN SOẠN ĐÚNG ${params.count} CÂU CHO: ${EXAM_PART_NAME_MAP[params.part]} (question_number từ ${startNum} đến ${startNum + params.count - 1}, points mặc định ${params.pointsPerQuestion}).`,
    `PHÂN CÔNG MỨC ĐỘ TƯ DUY TỪNG CÂU BẮT BUỘC (KHỚP 100% MA TRẬN — điền đúng mã NB/TH/VD/VDC vào trường "cognitive_level"):\n${levelAssignmentText}`,
    params.sectionInstruction ? `PHÂN BỔ CHUYÊN ĐỀ & MỨC ĐỘ PHẦN NÀY:\n${params.sectionInstruction}` : '',
    params.matrixSummary ? `TỔNG QUAN MA TRẬN ĐỀ:\n${params.matrixSummary}` : '',
    params.promptText ? `YÊU CẦU GỐC TỪ GIÁO VIÊN:\n${params.promptText}` : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP NỘI DUNG VỚI CÁC CÂU ĐÃ TẠO:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ].filter(Boolean);

  const requestParts: Part[] = [
    { text: userPromptSections.join('\n\n') },
    ...(params.extraParts || []),
  ];

  let { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: requestParts,
    systemInstruction,
    modelChain: routing.modelChain,
    temperature: 0.1,
    maxOutputTokens: 16_384,
    firstChunkTimeoutMs: routing.firstChunkTimeoutMs,
    totalBudgetMs: routing.totalBudgetMs,
  });

  let questions = normalizeSectionQuestions({
    part: params.part,
    rawSection,
    startNum,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
  }).map((q, idx) => ({
    ...q,
    cognitive_level:
      resolvedLevelSlots[idx] ||
      (q as { cognitive_level?: CognitiveLevel }).cognitive_level ||
      'TH',
  })) as ParsedExamData[ExamMatrixPartKey];

  // Nếu JSON bị cắt ngắn và hàm repair đã cứu được phần đầu (< count) -> sinh bù phần đuôi còn thiếu
  if (questions.length < params.count) {
    try {
      const missingCount = params.count - questions.length;
      const missingStart = startNum + questions.length;
      const missingSlots = resolvedLevelSlots.slice(questions.length);
      const existingTopics = questions
        .map((q) => String((q as { prompt?: string }).prompt || '').replace(/\s+/g, ' ').trim().slice(0, 90))
        .filter(Boolean);

      const topUpPrompt = [
        `CẦN SINH BÙ ĐÚNG ${missingCount} CÂU CÒN THIẾU (question_number từ ${missingStart} đến ${missingStart + missingCount - 1}, points mặc định ${params.pointsPerQuestion}) cho ${EXAM_PART_NAME_MAP[params.part]}.`,
        `MỨC ĐỘ BẮT BUỘC:\n${missingSlots.map((lv, i) => `Câu ${missingStart + i}: [${lv}] ${COGNITIVE_LEVEL_LABEL_VI[lv]}`).join('; ')}`,
        existingTopics.length > 0
          ? `TRÁNH TRÙNG CÁC CÂU ĐÃ SINH:\n- ${existingTopics.join('\n- ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const topUpRes = await generateStructuredJsonWithFallback<
        { questions?: unknown[]; [key: string]: unknown } | unknown[]
      >({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        parts: [{ text: topUpPrompt }, ...(params.extraParts || [])],
        systemInstruction,
        modelChain: routing.modelChain,
        temperature: 0.1,
        maxOutputTokens: 16_384,
        firstChunkTimeoutMs: 14_000,
        totalBudgetMs: 26_000,
      });

      const toppedQuestions = normalizeSectionQuestions({
        part: params.part,
        rawSection: topUpRes.data,
        startNum: missingStart,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
      }).map((q, idx) => ({
        ...q,
        cognitive_level:
          missingSlots[idx] ||
          (q as { cognitive_level?: CognitiveLevel }).cognitive_level ||
          'TH',
      })) as ParsedExamData[ExamMatrixPartKey];

      if (toppedQuestions.length > 0) {
        questions = [
          ...questions,
          ...toppedQuestions.slice(0, missingCount),
        ] as ParsedExamData[ExamMatrixPartKey];
        modelUsed = topUpRes.modelUsed || modelUsed;
      }
    } catch {
      // Giữ toàn bộ các câu đã cứu thành công
    }
  }

  // Kiểm soát an toàn: nếu có câu nhắc "như hình vẽ / đồ thị / BBT dưới đây" mà lại trống dữ liệu hình -> sửa tức thì
  const orphanIndices = questions
    .map((q, idx) =>
      hasOrphanedVisualReference(q as Parameters<typeof hasOrphanedVisualReference>[0])
        ? idx
        : -1
    )
    .filter((idx) => idx >= 0);

  if (orphanIndices.length > 0) {
    try {
      const brokenItems = orphanIndices.map((idx) => ({
        question_number: startNum + idx,
        cognitive_level: resolvedLevelSlots[idx] || 'TH',
        prompt: questions[idx].prompt,
      }));
      const repairPrompt = `Các câu hỏi sau đang nhắc tới hình vẽ / đồ thị / bảng biến thiên nhưng bị thiếu dữ liệu "variation_table", "function_graph" hoặc "svg_code":
${JSON.stringify(brokenItems, null, 2)}

Hãy biên soạn lại ĐÚNG ${orphanIndices.length} câu hỏi này ở cùng mức độ và dạng toán (giữ nguyên question_number, cognitive_level, points = ${params.pointsPerQuestion}) sao cho:
- Nếu cần BBT -> BẮT BUỘC điền đầy đủ object "variation_table".
- Nếu cần đồ thị -> BẮT BUỘC điền đầy đủ object "function_graph" (expression, x_min, x_max, y_min, y_max, key_points...).
- Nếu cần hình học -> BẮT BUỘC điền "svg_code" (<svg viewBox="0 0 320 240" ...>...</svg> nền trắng không khung viền ngoài, nét thấy 1.5px #0f172a, nét khuất 4,3 #475569, nhãn Times New Roman 14px in nghiêng ngoài đỉnh 12px), hoặc viết lại đề bài đầy đủ giả thiết bằng văn bản/công thức KHÔNG phụ thuộc hình vẽ.`;

      const repaired = await generateStructuredJsonWithFallback<
        { questions?: unknown[]; [key: string]: unknown } | unknown[]
      >({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        parts: [{ text: repairPrompt }],
        systemInstruction,
        modelChain: routing.modelChain,
        temperature: 0.15,
        firstChunkTimeoutMs: 12_000,
        totalBudgetMs: 25_000,
      });

      const repairedList = normalizeSectionQuestions({
        part: params.part,
        rawSection: repaired.data,
        startNum,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
      });

      orphanIndices.forEach((origIdx, rIdx) => {
        const candidate = repairedList[rIdx];
        if (
          candidate &&
          !hasOrphanedVisualReference(
            candidate as Parameters<typeof hasOrphanedVisualReference>[0]
          )
        ) {
          questions[origIdx] = {
            ...candidate,
            question_number: startNum + origIdx,
            cognitive_level: resolvedLevelSlots[origIdx] || 'TH',
          } as ParsedExamData[ExamMatrixPartKey][number];
        }
      });
    } catch {
      // Nếu lỗi sửa hình, rơi xuống lớp lọc văn bản an toàn bên dưới
    }

    // Chốt chặn cuối: không bao giờ để sót cụm tham chiếu hình vẽ rỗng
    questions = questions.map((q) => {
      if (!hasOrphanedVisualReference(q as Parameters<typeof hasOrphanedVisualReference>[0])) {
        return q;
      }
      return {
        ...q,
        prompt: (q.prompt || '').replace(ORPHAN_FIGURE_REF_RE, '').replace(/\s{2,}/g, ' ').trim(),
      };
    }) as ParsedExamData[ExamMatrixPartKey];
  }

  return {
    part: params.part,
    questions,
    modelUsed,
  };
}

export interface ExamBundleSectionSpec {
  part: ExamMatrixPartKey;
  count: number;
  startQuestionNumber?: number;
  totalInSection?: number;
  pointsPerQuestion: number;
  sectionInstruction: string;
  levelSlots?: CognitiveLevel[];
}

/**
 * Sinh gộp gọn nhiều phần nhỏ liên tiếp trong 1 đợt (VD: Đợt 2 = Phần II Đúng/Sai + Phần III Trả lời ngắn)
 * với lời giải súc tích 3–5 dòng/câu, maxOutputTokens = 16384 và tự động bù phần thiếu nếu JSON bị cắt.
 */
export async function generateExamBundleFromMatrixWithGemini(params: {
  sections: ExamBundleSectionSpec[];
  examTitle: string;
  examDescription: string;
  matrixSummary: string;
  promptText: string;
  avoidTopics?: string[];
  extraParts?: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  sections: Partial<Record<ExamMatrixPartKey, ParsedExamData[ExamMatrixPartKey]>>;
  modelUsed: string;
}> {
  const validSpecs = (params.sections || []).filter((s) => s.count > 0);
  if (validSpecs.length === 0) {
    return { sections: {}, modelUsed: GEMINI_MATRIX_MODEL_CHAIN[0] };
  }

  if (validSpecs.length === 1) {
    const single = validSpecs[0];
    const res = await generateExamSectionFromMatrixWithGemini({
      part: single.part,
      count: single.count,
      startQuestionNumber: single.startQuestionNumber,
      totalInSection: single.totalInSection,
      pointsPerQuestion: single.pointsPerQuestion,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
      matrixSummary: params.matrixSummary,
      sectionInstruction: single.sectionInstruction,
      levelSlots: single.levelSlots,
      promptText: params.promptText,
      avoidTopics: params.avoidTopics,
      extraParts: params.extraParts,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
    });
    return {
      sections: { [single.part]: res.questions },
      modelUsed: res.modelUsed,
    };
  }

  const resolvedSpecs = validSpecs.map((spec) => {
    const startNum = Math.max(1, spec.startQuestionNumber ?? 1);
    const resolvedSlots =
      spec.levelSlots && spec.levelSlots.length > 0
        ? normalizeSectionLevelSlots(spec.levelSlots, spec.count, spec.part)
        : normalizeSectionLevelSlots(undefined, spec.count, spec.part);
    return { ...spec, startNum, resolvedSlots };
  });

  const schemaExamples = resolvedSpecs
    .map((spec) => {
      const inner = getSectionJsonTemplate(spec.part, false, true);
      const qBlock = inner.replace(/^\s*\{\s*"questions"\s*:\s*/i, '').replace(/\s*\}\s*$/, '');
      return `  "${spec.part}": ${qBlock.replace(/\n/g, '\n  ')}`;
    })
    .join(',\n');

  const taskSummary = resolvedSpecs
    .map(
      (s) =>
        `- Key "${s.part}" (${EXAM_PART_NAME_MAP[s.part]}): ĐÚNG ${s.count} câu (question_number ${s.startNum}..${s.startNum + s.count - 1}, points=${s.pointsPerQuestion})`
    )
    .join('\n');

  const systemInstruction = `Bạn là chuyên gia biên soạn đề thi Toán THPT Việt Nam theo Chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và cấu trúc chuẩn Bộ GD&ĐT.

NHIỆM VỤ: Biên soạn đồng thời các phần sau trong cùng một JSON gọn nhẹ:
${taskSummary}

${STRICT_MATH_QUALITY_RULES}

${CONCISE_MATRIX_SOLUTION_RULES}

${VISUAL_JSON_SCHEMA_NOTE}

ĐỊNH DẠNG CHUẨN KATEX & WEB:
- Bọc công thức trong $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).
- Không ghi "Câu X:" ở đầu "question_text", không chèn "Đáp số: ..." trong câu Trả lời ngắn, bảng thống kê dạng BẢNG NGANG Markdown, dùng \`variation_table\`/\`function_graph\`/\`svg_code\` chuẩn SGK.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU:
{
${schemaExamples}
}`;

  const specDetails = resolvedSpecs
    .map((s) => {
      const levels = s.resolvedSlots
        .map((lv, idx) => `Câu ${s.startNum + idx}: [${lv}] ${COGNITIVE_LEVEL_LABEL_VI[lv]}`)
        .join('; ');
      return [
        `[${s.part}] ${EXAM_PART_NAME_MAP[s.part]} — ${s.count} câu (points=${s.pointsPerQuestion})`,
        `Phân công mức độ: ${levels}`,
        s.sectionInstruction ? `Yêu cầu chi tiết phần này: ${s.sectionInstruction}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');

  const userPromptSections = [
    `ĐỀ THI: ${params.examTitle} (${params.examDescription})`,
    specDetails,
    params.matrixSummary ? `TỔNG QUAN MA TRẬN ĐỀ:\n${params.matrixSummary}` : '',
    params.promptText ? `YÊU CẦU GỐC TỪ GIÁO VIÊN:\n${params.promptText}` : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP NỘI DUNG VỚI CÁC CÂU ĐÃ TẠO:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ].filter(Boolean);

  const requestParts: Part[] = [
    { text: userPromptSections.join('\n\n') },
    ...(params.extraParts || []),
  ];

  const { data: rawBundle, modelUsed: initialModelUsed } = await generateStructuredJsonWithFallback<
    Record<string, unknown>
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: requestParts,
    systemInstruction,
    modelChain: GEMINI_MATRIX_MODEL_CHAIN,
    temperature: 0.1,
    maxOutputTokens: 16_384,
    firstChunkTimeoutMs: 18_000,
    totalBudgetMs: 48_000,
  });

  let finalModelUsed = initialModelUsed;
  const outputSections: Partial<Record<ExamMatrixPartKey, ParsedExamData[ExamMatrixPartKey]>> = {};

  for (const spec of resolvedSpecs) {
    const rawArr = rawBundle && typeof rawBundle === 'object' ? rawBundle[spec.part] : undefined;
    let normalizedList = normalizeSectionQuestions({
      part: spec.part,
      rawSection: Array.isArray(rawArr) ? rawArr : { [spec.part]: rawArr },
      startNum: spec.startNum,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
    }).map((q, idx) => ({
      ...q,
      cognitive_level:
        spec.resolvedSlots[idx] ||
        (q as { cognitive_level?: CognitiveLevel }).cognitive_level ||
        'TH',
    })) as ParsedExamData[ExamMatrixPartKey];

    // Nếu thiếu câu (hoặc JSON cắt ngang phần sau trong đợt), tự động bù đúng phần thiếu
    if (normalizedList.length < spec.count) {
      const missingCount = spec.count - normalizedList.length;
      const missingStart = spec.startNum + normalizedList.length;
      const missingSlots = spec.resolvedSlots.slice(normalizedList.length);
      const topUpRes = await generateExamSectionFromMatrixWithGemini({
        part: spec.part,
        count: missingCount,
        startQuestionNumber: missingStart,
        totalInSection: spec.totalInSection,
        pointsPerQuestion: spec.pointsPerQuestion,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
        matrixSummary: params.matrixSummary,
        sectionInstruction: spec.sectionInstruction,
        levelSlots: missingSlots,
        promptText: params.promptText,
        avoidTopics: [
          ...(params.avoidTopics || []),
          ...normalizedList
            .map((q) => String((q as { prompt?: string }).prompt || '').slice(0, 90))
            .filter(Boolean),
        ],
        extraParts: params.extraParts,
        apiKey: params.apiKey,
      });
      finalModelUsed = topUpRes.modelUsed || finalModelUsed;
      normalizedList = [
        ...normalizedList,
        ...topUpRes.questions.slice(0, missingCount),
      ] as ParsedExamData[ExamMatrixPartKey];
    }

    outputSections[spec.part] = normalizedList.slice(0, spec.count).map((q) => {
      if (!hasOrphanedVisualReference(q as Parameters<typeof hasOrphanedVisualReference>[0])) {
        return q;
      }
      return {
        ...q,
        prompt: (q.prompt || '').replace(ORPHAN_FIGURE_REF_RE, '').replace(/\s{2,}/g, ' ').trim(),
      };
    }) as ParsedExamData[ExamMatrixPartKey];
  }

  return {
    sections: outputSections,
    modelUsed: finalModelUsed,
  };
}

async function resolveSourceImageParts(
  slice: SimilarSourceQuestionInput[],
  sliceStartNum: number
): Promise<{
  imageParts: Part[];
  imageRefByQuestionNum: Map<number, string>;
  imagePartByQuestionNum: Map<number, Part[]>;
}> {
  const imageParts: Part[] = [];
  const imageRefByQuestionNum = new Map<number, string>();
  const imagePartByQuestionNum = new Map<number, Part[]>();
  let attachedCount = 0;

  for (let idx = 0; idx < slice.length; idx += 1) {
    if (attachedCount >= 6) break;
    const rawUrl = (slice[idx]?.image_url || '').trim();
    if (!rawUrl) continue;

    const qNum = sliceStartNum + idx;
    let inlinePart: { data: string; mimeType: string } | null = null;

    const dataMatch = rawUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i);
    if (dataMatch) {
      inlinePart = {
        mimeType: dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase(),
        data: dataMatch[2],
      };
    } else if (/^https?:\/\//i.test(rawUrl)) {
      try {
        const res = await fetch(rawUrl, { signal: AbortSignal.timeout(4500) });
        if (res.ok) {
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (contentType.startsWith('image/')) {
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.byteLength > 0 && buf.byteLength <= 1_800_000) {
              const mimeType = contentType.split(';')[0].trim();
              inlinePart = {
                mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
                data: buf.toString('base64'),
              };
            }
          }
        }
      } catch {
        // Bỏ qua lỗi mạng khi tải ảnh tham chiếu, vẫn tiếp tục sinh theo ngữ cảnh văn bản
      }
    }

    if (inlinePart) {
      const refLabel = `[Hình ảnh minh họa gốc của Câu ${qNum}]`;
      const partsForQ: Part[] = [{ text: refLabel }, { inlineData: inlinePart }];
      imageParts.push(...partsForQ);
      imageRefByQuestionNum.set(qNum, refLabel);
      imagePartByQuestionNum.set(qNum, partsForQ);
      attachedCount += 1;
    }
  }

  return { imageParts, imageRefByQuestionNum, imagePartByQuestionNum };
}

export async function generateSimilarExamSectionWithGemini(params: {
  part: ExamMatrixPartKey;
  variationMode: SimilarVariationMode;
  variantIndex: number;
  totalVariants: number;
  examTitle: string;
  sourceTitle: string;
  examDescription: string;
  startQuestionNumber?: number;
  totalInSection?: number;
  sourceQuestions: SimilarSourceQuestionInput[];
  avoidTopics?: string[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  questions: ParsedExamData[ExamMatrixPartKey];
  modelUsed: string;
}> {
  const startNum = Math.max(1, params.startQuestionNumber ?? 1);
  const count = params.sourceQuestions.length;

  const routing = detectSmartDifficultyRouting({
    examTitle: `${params.examTitle} ${params.sourceTitle}`,
    examDescription: params.examDescription,
    part: params.part,
    startQuestionNumber: startNum,
    count,
    totalInSection: params.totalInSection,
    questionPrompts: params.sourceQuestions.map((q) => q.prompt),
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const modeRule =
    params.variationMode === 'numbers_and_expressions'
      ? `MỨC ĐỘ BIẾN ĐỔI 1 — THAY ĐỔI SỐ LIỆU & BIỂU THỨC:
- Giữ nguyên ĐÚNG dạng toán, cấu trúc câu hỏi, số lượng ý và thang điểm (points) của từng câu gốc tương ứng 1-1.
- PHẢI THAY ĐỔI HOÀN TOÀN 100% số liệu, hệ số, hằng số, hàm số, phương trình, tham số và kết quả so với câu gốc (tuyệt đối KHÔNG chép lại y nguyên số liệu hay biểu thức cũ).`
      : `MỨC ĐỘ BIẾN ĐỔI 2 — ĐỀ TƯƠNG ĐƯƠNG (CÙNG MA TRẬN & MỨC ĐỘ NHẬN THỨC):
- Bảo toàn 100% đơn vị kiến thức, chủ đề chuyên môn, mức độ nhận thức (Nhận biết / Thông hiểu / Vận dụng / Vận dụng cao) và thang điểm (points) tại đúng từng vị trí câu hỏi gốc.
- ĐỔI MỚI cách đặt câu hỏi, bối cảnh bài toán thực tế, góc nhìn toán học hoặc dạng biểu diễn tương đương, đồng thời thay mới hoàn toàn số liệu/hệ số để tạo mã đề độc lập hoàn toàn.`;

  const conciseMode = count >= 2;
  const solutionRules = conciseMode
    ? CONCISE_MATRIX_SOLUTION_RULES
    : EXPLICIT_SOLUTION_AND_VERIFICATION_RULES;

  const systemInstruction = `Bạn là chuyên gia Toán học biên soạn mã đề thi tương tự chuẩn Bộ GD&ĐT Việt Nam.

NHIỆM VỤ: Tạo ĐÚNG ${count} câu hỏi MỚI tương ứng 1-1 với ${count} câu hỏi gốc bên dưới thuộc ${EXAM_PART_NAME_MAP[params.part]} (đánh số từ ${startNum} đến ${startNum + count - 1}) cho "${params.examTitle}" (mã đề thứ ${params.variantIndex}/${params.totalVariants} sinh từ đề gốc "${params.sourceTitle}").

${modeRule}

${STRICT_MATH_QUALITY_RULES}

${solutionRules}

${VISUAL_JSON_SCHEMA_NOTE}

QUY TẮC BỔ SUNG KHI TẠO ĐỀ TƯƠNG TỰ (ĐẶC BIỆT QUAN TRỌNG VỚI CÂU CÓ HÌNH VẼ):
1. BẢNG SỐ LIỆU MARKDOWN: Nếu câu gốc có bảng số liệu thống kê/mẫu số liệu ghép nhóm dạng Markdown ("| ... |"), BẮT BUỘC câu mới phải có bảng Markdown giữ nguyên cấu trúc BẢNG NẰM NGANG 2-3 HÀNG (Hàng 1 là nhóm/khoảng hoặc giá trị, Hàng 2 là tần số, ngăn cách mỗi hàng bằng \\n), thay TOÀN BỘ các con số bên trong bảng và tính lại đáp án theo bảng mới.
2. BẮT BUỘC VẼ LẠI HÌNH MINH HỌA MỚI KHI \`has_original_figure = true\` (KHÔNG ĐƯỢC CHUYỂN THÀNH CÂU THUẦN CHỮ BỎ HÌNH):
   - Quan sát kỹ hình ảnh đính kèm (\`attached_image_ref\`) hoặc dữ liệu hình gốc (\`source_variation_table\`, \`source_function_graph\`, \`source_svg_code\`) để nhận diện đúng loại hình vẽ của câu gốc, sau đó BẮT BUỘC xuất dữ liệu hình MỚI khớp 100% với số liệu/hàm số/đáp án MỚI:
     + Nếu câu gốc là **Bảng biến thiên / Bảng xét dấu**: BẮT BUỘC xuất \`"variation_table"\` mới (\`x_values\`, \`y_prime_signs\`, \`y_values\`, \`asymptotes\`) khớp chiều biến thiên (khoảng dấu \`+\` giá trị trái < phải, tại \`||\` dùng \`"+\\\\infty||-\\\\infty"\`; khoảng dấu \`-\` giá trị trái > phải, tại \`||\` dùng \`"-\\\\infty||+\\\\infty"\`) để vẽ mũi tên chéo lên/xuống chuẩn SGK (KHÔNG thay bằng chữ hay bảng Markdown).
     + Nếu câu gốc là **Đồ thị hàm số**: BẮT BUỘC xuất \`"function_graph"\` mới (\`expression\`, \`x_min\`, \`x_max\`, \`y_min\`, \`y_max\`, \`asymptotes_x\`, \`asymptotes_y\`, \`oblique_asymptote\`, và \`key_points\` gồm tọa độ cực trị/giao trục mới kèm \`"dashed_to_axes": true\`) khớp tuyệt đối với hàm số mới và đáp án mới.
     + Nếu câu gốc là **Hình học không gian (chóp, lăng trụ, nón, trụ, cầu...), Hình học phẳng hoặc Mô hình thực tế**: BẮT BUỘC tự vẽ lại \`"svg_code"\` mới (\`<svg viewBox="0 0 320 240" xmlns="http://www.w3.org/2000/svg">...</svg>\`) nền trắng không khung viền ngoài: nét nhìn thấy \`#0f172a\` \`stroke-width="1.5"\`, nét khuất \`#475569\` \`stroke-dasharray="4,3"\`, ký hiệu góc vuông \`8x8\`, chấm đỉnh \`r="2"\`, nhãn đỉnh in nghiêng (\`Times New Roman 14px\`) đặt cách đỉnh \`12px\` phía ngoài hình cùng số đo/tham số mới!
3. ĐÚNG / SAI (nếu là Phần II): Thay đổi cân bằng & ngẫu nhiên tổ hợp Đúng/Sai giữa các mệnh đề a, b, c, d thay vì lặp máy móc chuỗi Đúng/Sai giống y câu gốc, và kiểm chứng riêng rẽ từng mệnh đề.
4. ĐỊNH DẠNG KATEX & WEB: Bọc công thức trong $...$ hoặc $$...$$ (escape backslash JSON chuẩn: \\\\frac, \\\\sqrt, \\\\mathbb{R}...). Không ghi "Câu X:" ở đầu "question_text", không chèn "Đáp số: ..." trong câu Trả lời ngắn, không sinh <br> hay <img>.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG MẪU SAU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning, conciseMode)}`;

  const runBatch = async (
    slice: SimilarSourceQuestionInput[],
    sliceStartNum: number
  ): Promise<{ qs: ParsedExamData[ExamMatrixPartKey]; modelUsed: string }> => {
    const { imageParts, imageRefByQuestionNum, imagePartByQuestionNum } =
      await resolveSourceImageParts(slice, sliceStartNum);

    const compactSources = slice.map((q, idx) => {
      const qNum = sliceStartNum + idx;
      const attachedImageRef = imageRefByQuestionNum.get(qNum);
      const hasOriginalFigure = Boolean(
        q.has_original_figure ||
          q.image_url ||
          q.variation_table ||
          q.function_graph ||
          q.svg_code
      );

      return {
        target_question_number: qNum,
        points: Number(q.points) > 0 ? Number(q.points) : 0.25,
        ...(q.cognitive_level ? { cognitive_level: q.cognitive_level } : {}),
        prompt: q.prompt,
        has_original_figure: hasOriginalFigure,
        ...(attachedImageRef ? { attached_image_ref: attachedImageRef } : {}),
        ...(q.variation_table ? { source_variation_table: q.variation_table } : {}),
        ...(q.function_graph ? { source_function_graph: q.function_graph } : {}),
        ...(q.svg_code ? { source_svg_code: q.svg_code.slice(0, 3500) } : {}),
        has_markdown_table: hasQuestionTable(q.prompt),
        ...(q.options ? { source_options: q.options, source_correct_answer: q.correct_answer } : {}),
        ...(q.statements ? { source_statements: q.statements } : {}),
        ...(q.correct_answer !== undefined && !q.options
          ? {
              source_correct_answer: q.correct_answer,
              ...(q.accepted_variants?.length ? { source_accepted_variants: q.accepted_variants } : {}),
            }
          : {}),
        ...(q.solution ? { source_solution_ref: q.solution.slice(0, 500) } : {}),
        ...(q.rubric?.length ? { source_rubric: q.rubric } : {}),
      };
    });

    const userPrompt = [
      `ĐỀ MỚI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
      `BIÊN SOẠN ĐÚNG ${slice.length} CÂU (question_number từ ${sliceStartNum} đến ${sliceStartNum + slice.length - 1}) TƯƠNG ỨNG VỚI DANH SÁCH CÂU GỐC SAU:`,
      JSON.stringify(compactSources, null, 2),
      imageParts.length > 0
        ? 'LƯU Ý: Đã đính kèm hình ảnh minh họa gốc ngay bên dưới cho từng câu có attached_image_ref. BẮT BUỘC nhận diện dạng hình (đồ thị, BBT, hay hình học) và sinh mới `variation_table` / `function_graph` / `svg_code` tương ứng với số liệu mới.'
        : '',
      params.avoidTopics && params.avoidTopics.length > 0
        ? `CÁC CÂU/BIỂU THỨC ĐÃ SINH Ở ĐỀ TRƯỚC HOẶC PHẦN TRƯỚC (TUYỆT ĐỐI TRÁNH TRÙNG LẶP SỐ LIỆU):\n- ${params.avoidTopics.join('\n- ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
      { questions?: unknown[]; [key: string]: unknown } | unknown[]
    >({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: [{ text: userPrompt }, ...imageParts],
      systemInstruction,
      modelChain: routing.modelChain,
      temperature: 0.1,
      maxOutputTokens: 16_384,
      firstChunkTimeoutMs: routing.firstChunkTimeoutMs,
      totalBudgetMs: routing.totalBudgetMs,
    });

    const qs = normalizeSectionQuestions({
      part: params.part,
      rawSection,
      startNum: sliceStartNum,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
    });

    // Tự động kiểm tra và bổ sung hình vẽ SVG nếu câu gốc có hình mà AI bỏ quên trường hình vẽ mới
    const missingFigureIndices = slice
      .map((srcQ, idx) => {
        const hadFigure = Boolean(
          srcQ.has_original_figure ||
            srcQ.image_url ||
            srcQ.variation_table ||
            srcQ.function_graph ||
            srcQ.svg_code
        );
        const generated = qs[idx] as
          | {
              figure_svg?: string;
              variation_table?: VariationTableData;
              function_graph?: FunctionGraphData;
            }
          | undefined;
        const hasNewFigure = Boolean(
          generated?.figure_svg || generated?.variation_table || generated?.function_graph
        );
        return hadFigure && generated && !hasNewFigure ? idx : -1;
      })
      .filter((idx) => idx >= 0);

    if (missingFigureIndices.length > 0) {
      try {
        const repairPayloads = missingFigureIndices.map((idx) => {
          const qNum = sliceStartNum + idx;
          return {
            target_question_number: qNum,
            source_question: compactSources[idx],
            generated_question_missing_figure: qs[idx],
          };
        });
        const repairImageParts: Part[] = [];
        missingFigureIndices.forEach((idx) => {
          const p = imagePartByQuestionNum.get(sliceStartNum + idx);
          if (p) repairImageParts.push(...p);
        });

        const repairText = `Các câu hỏi tương tự dưới đây được sinh từ câu gốc CÓ HÌNH ẢNH MINH HỌA, nhưng kết quả vừa rồi bị thiếu dữ liệu vẽ hình mới (\`variation_table\`, \`function_graph\`, hoặc \`svg_code\` đều rỗng).
Hãy trả về ĐÚNG ${missingFigureIndices.length} câu hỏi này ở JSON \`"questions"\`, GIỮ NGUYÊN nội dung/số liệu/đáp án mới (hoặc đồng bộ nhẹ để khớp hình), và BẮT BUỘC điền ĐẦY ĐỦ:
- \`variation_table\` (nếu câu gốc là Bảng biến thiên / Bảng xét dấu)
- \`function_graph\` (nếu câu gốc là Đồ thị hàm số)
- \`svg_code\` (nếu câu gốc là Hình học không gian / Hình phẳng / Mô hình thực tế — \`viewBox="0 0 320 240"\`, không viền khung ngoài, nét thấy 1.5px \`#0f172a\`, nét khuất \`stroke-dasharray="4,3"\` \`#475569\`, nhãn đỉnh \`Times New Roman 14px\` in nghiêng ngoài đỉnh \`12px\`):

${JSON.stringify(repairPayloads, null, 2)}`;

        const repaired = await generateStructuredJsonWithFallback<
          { questions?: unknown[]; [key: string]: unknown } | unknown[]
        >({
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          parts: [{ text: repairText }, ...repairImageParts],
          systemInstruction,
          modelChain: routing.modelChain,
          temperature: 0.15,
          firstChunkTimeoutMs: 14_000,
          totalBudgetMs: 28_000,
        });

        const repairedList = normalizeSectionQuestions({
          part: params.part,
          rawSection: repaired.data,
          startNum: sliceStartNum,
          examTitle: params.examTitle,
          examDescription: params.examDescription,
        });

        missingFigureIndices.forEach((origIdx, rIdx) => {
          const candidate = repairedList[rIdx] as
            | (ParsedExamData[ExamMatrixPartKey][number] & {
                figure_svg?: string;
                variation_table?: VariationTableData;
                function_graph?: FunctionGraphData;
              })
            | undefined;
          if (
            candidate &&
            (candidate.figure_svg || candidate.variation_table || candidate.function_graph)
          ) {
            qs[origIdx] = {
              ...candidate,
              question_number: sliceStartNum + origIdx,
            } as ParsedExamData[ExamMatrixPartKey][number];
          }
        });
      } catch {
        // Nếu gọi bổ sung thất bại, vẫn giữ câu vừa tạo thay vì làm gián đoạn toàn bộ lô đề
      }
    }

    return { qs, modelUsed };
  };

  let { qs: accumulated, modelUsed } = await runBatch(params.sourceQuestions, startNum);

  // Bảo vệ chống thiếu câu khi AI trả thiếu 1-2 câu ở cuối lô
  if (accumulated.length < count) {
    const missingFrom = accumulated.length;
    const topUp = await runBatch(
      params.sourceQuestions.slice(missingFrom),
      startNum + missingFrom
    );
    modelUsed = topUp.modelUsed || modelUsed;
    accumulated = [
      ...accumulated,
      ...topUp.qs,
    ] as ParsedExamData[ExamMatrixPartKey];
  }

  const trimmed = accumulated.slice(0, count);
  const finalized = trimmed.map((item, idx) => {
    const src = params.sourceQuestions[idx];
    const targetPoints = Number(src?.points) > 0 ? Number(src.points) : Number(item.points) || 0.25;
    const cognitiveLevel =
      src?.cognitive_level || (item as { cognitive_level?: CognitiveLevel }).cognitive_level;
    if (params.part === 'essay') {
      const essayItem = item as ParsedExamData['essay'][number];
      return {
        ...essayItem,
        question_number: startNum + idx,
        points: targetPoints,
        ...(cognitiveLevel ? { cognitive_level: cognitiveLevel } : {}),
        rubric: alignEssayRubricPoints(essayItem.rubric || [], targetPoints),
      };
    }
    return {
      ...item,
      question_number: startNum + idx,
      points: targetPoints,
      ...(cognitiveLevel ? { cognitive_level: cognitiveLevel } : {}),
    };
  }) as ParsedExamData[ExamMatrixPartKey];

  return {
    part: params.part,
    questions: finalized,
    modelUsed,
  };
}

export type SingleQuestionRegenerateMode =
  | 'keep_type_new_numbers'
  | 'custom_description';

export function enforceSingleQuestionPoints<T extends { question_number: number; points: number }>(
  part: ExamMatrixPartKey,
  item: T,
  questionNumber: number,
  targetPoints: number
): T {
  if (part === 'essay') {
    const essayItem = item as unknown as ParsedExamData['essay'][number];
    return {
      ...essayItem,
      question_number: questionNumber,
      points: targetPoints,
      rubric: alignEssayRubricPoints(essayItem.rubric || [], targetPoints),
    } as unknown as T;
  }
  return {
    ...item,
    question_number: questionNumber,
    points: targetPoints,
  };
}

export async function regenerateSingleQuestionWithGemini(params: {
  part: ExamMatrixPartKey;
  mode: SingleQuestionRegenerateMode;
  questionNumber: number;
  totalInSection?: number;
  points: number;
  examTitle: string;
  examDescription: string;
  currentQuestion: SimilarSourceQuestionInput;
  customInstruction?: string;
  matrixContext?: string;
  avoidTopics?: string[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const srcQ = params.currentQuestion;
  const hasTable = hasQuestionTable(srcQ.prompt);

  const routing = detectSmartDifficultyRouting({
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    promptText: [params.customInstruction, params.matrixContext].filter(Boolean).join('\n'),
    part: params.part,
    startQuestionNumber: targetNum,
    count: 1,
    totalInSection: params.totalInSection,
    questionPrompts: [srcQ.prompt, params.customInstruction || ''].filter(Boolean),
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const modeInstruction =
    params.mode === 'custom_description'
      ? `CHẾ ĐỘ ĐỔI CÂU 2 — THEO MÔ TẢ CỤ THỂ CỦA GIÁO VIÊN:
- BẮT BUỘC biên soạn 01 câu hỏi MỚI đáp ứng chính xác yêu cầu/mô tả của giáo viên dưới đây:
  "${(params.customInstruction || '').trim()}"
- Vẫn BẮT BUỘC giữ đúng định dạng loại câu hỏi của ${EXAM_PART_NAME_MAP[params.part]} và giữ đúng thang điểm points = ${targetPoints}.`
      : `CHẾ ĐỘ ĐỔI CÂU 1 — GIỮ NGUYÊN DẠNG TOÁN & MỨC ĐỘ, CHỈ THAY SỐ LIỆU MỚI:
- Phân tích câu hỏi hiện tại: giữ nguyên 100% dạng toán, phương pháp giải, cấu trúc câu hỏi, mức độ nhận thức (NB/TH/VD/VDC) và thang điểm points = ${targetPoints}.
- PHẢI THAY ĐỔI HOÀN TOÀN 100% số liệu, hệ số, hằng số, hàm số, tham số và kết quả sang một bộ số mới ĐẸP và CHÍNH XÁC (tuyệt đối KHÔNG giữ lại số liệu cũ).
- Nếu câu hiện tại có bảng số liệu dạng Markdown ("| ... |"), bắt buộc giữ nguyên cấu trúc cột và hàng phân cách "| --- | --- |" (xuống dòng \\n giữa mỗi hàng), nhưng thay mới toàn bộ các số bên trong và tính lại đáp án theo bảng mới.`;

  const systemInstruction = `Bạn là chuyên gia biên soạn đề thi Toán học Việt Nam chuẩn chương trình GDPT 2018 & Bộ GD&ĐT.

NHIỆM VỤ: Tạo DUY NHẤT 01 câu hỏi thay thế cho Câu số ${targetNum} (${targetPoints} điểm) thuộc ${EXAM_PART_NAME_MAP[params.part]} trong đề "${params.examTitle}".

${modeInstruction}

${STRICT_MATH_QUALITY_RULES}

${EXPLICIT_SOLUTION_AND_VERIFICATION_RULES}

${VISUAL_JSON_SCHEMA_NOTE}

ĐỊNH DẠNG KATEX & WEB:
- Không ghi tiền tố "Câu ${targetNum}:" ở đầu "question_text", không chèn "Đáp số: ...". Nếu câu cũ có hình vẽ (has_original_figure = true) thì điền dữ liệu hình mới vào \`variation_table\`, \`function_graph\` hoặc \`svg_code\`, HOẶC viết đề tự giải hoàn chỉnh bằng công thức/giả thiết văn bản.
- Mọi công thức Toán bọc trong $...$ hoặc $$...$$ (escape backslash JSON chuẩn: \\\\frac, \\\\sqrt, \\\\mathbb{R}...).
- Bảng số liệu thống kê viết dạng BẢNG NGANG 2-3 HÀNG chuẩn Markdown: | Nhóm | ... |\\n| :---: | ... |\\n| Tần số | ... |.
- Chỉ dùng \`svg_code\` cho hình học; BBT dùng \`variation_table\`; Đồ thị dùng \`function_graph\`. Không sinh <br> hay <img>.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG MẪU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning)}`;

  const compactSource = {
    question_number: targetNum,
    points: targetPoints,
    ...(srcQ.cognitive_level ? { cognitive_level: srcQ.cognitive_level } : {}),
    prompt: srcQ.prompt,
    has_original_figure: Boolean(srcQ.has_original_figure),
    has_markdown_table: hasTable,
    ...(srcQ.options ? { current_options: srcQ.options, current_correct_answer: srcQ.correct_answer } : {}),
    ...(srcQ.statements ? { current_statements: srcQ.statements } : {}),
    ...(srcQ.correct_answer !== undefined && !srcQ.options
      ? {
          current_correct_answer: srcQ.correct_answer,
          ...(srcQ.accepted_variants?.length ? { current_accepted_variants: srcQ.accepted_variants } : {}),
        }
      : {}),
    ...(srcQ.solution ? { current_solution_ref: srcQ.solution.slice(0, 500) } : {}),
    ...(srcQ.rubric?.length ? { current_rubric: srcQ.rubric } : {}),
  };

  const userPrompt = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    params.matrixContext ? `NGỮ CẢNH MA TRẬN / CHỦ ĐỀ: ${params.matrixContext}` : '',
    params.mode === 'custom_description'
      ? `YÊU CẦU ĐỔI CÂU TỪ GIÁO VIÊN:\n${(params.customInstruction || '').trim()}`
      : '',
    `CÂU HỎI HIỆN TẠI CẦN ĐỔI (vị trí Câu ${targetNum}, ${targetPoints} điểm):\n${JSON.stringify(compactSource, null, 2)}`,
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP VỚI CÁC CÂU KHÁC TRONG ĐỀ:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: routing.modelChain,
    temperature: 0.15,
    firstChunkTimeoutMs: routing.useDeepReasoning ? routing.firstChunkTimeoutMs : 14_000,
    totalBudgetMs: routing.useDeepReasoning ? routing.totalBudgetMs : 45_000,
  });

  const normalized = normalizeSectionQuestions({
    part: params.part,
    rawSection,
    startNum: targetNum,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
  });

  if (!normalized || normalized.length === 0) {
    throw new GeminiApiError(
      'AI chưa trả về câu hỏi thay thế hợp lệ. Vui lòng thử lại.',
      500
    );
  }

  const fixedQuestion = enforceSingleQuestionPoints(
    params.part,
    normalized[0] as { question_number: number; points: number },
    targetNum,
    targetPoints
  ) as ParsedExamData[ExamMatrixPartKey][number];

  return {
    part: params.part,
    question: fixedQuestion,
    modelUsed,
  };
}

export async function regenerateSingleQuestionFromMatrixWithGemini(params: {
  part: ExamMatrixPartKey;
  questionNumber: number;
  points: number;
  examTitle: string;
  examDescription: string;
  currentQuestionPrompt: string;
  matrixContext?: string;
  avoidTopics?: string[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
}> {
  return regenerateSingleQuestionWithGemini({
    part: params.part,
    mode: 'keep_type_new_numbers',
    questionNumber: params.questionNumber,
    points: params.points,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    currentQuestion: {
      question_number: params.questionNumber,
      points: params.points,
      prompt: params.currentQuestionPrompt,
    },
    matrixContext: params.matrixContext,
    avoidTopics: params.avoidTopics,
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
  });
}

function getDeepSolveJsonTemplate(part: ExamMatrixPartKey): string {
  if (part === 'multiple_choice') {
    return `{
  "step_by_step_solution": "Giải chi tiết từng bước: nêu ĐKXĐ, biến đổi đại số/hình học từng bước, tính giá trị cụ thể cuối cùng (cấm viết chung chung bỏ bước).",
  "verification_check": "Kiểm tra ngược bằng thay số (Back-Substitution Check): thay trực tiếp kết quả vừa tìm được ngược lại giả thiết ban đầu của đề và đối chiếu với 4 phương án A, B, C, D.",
  "correct_answer": "B",
  "explanation": "Lời giải chi tiết đầy đủ các bước biến đổi và kết luận cuối (VD: Chọn B.)."
}`;
  }
  if (part === 'true_false') {
    return `{
  "step_by_step_solution": "Tính toán và chứng minh tường minh từng ý a, b, c, d với con số/biểu thức cụ thể, kiểm tra kỹ dấu biên.",
  "verification_check": "Thay số kiểm chứng ngược từng ý a, b, c, d trước khi chốt Đúng/Sai.",
  "statements": [
    { "label": "a", "is_true": true },
    { "label": "b", "is_true": false },
    { "label": "c", "is_true": true },
    { "label": "d", "is_true": false }
  ],
  "explanation": "Chốt rõ từng ý a) Đúng/Sai, b) Đúng/Sai, c) Đúng/Sai, d) Đúng/Sai kèm giá trị tính được của từng ý."
}`;
  }
  if (part === 'short_answer') {
    return `{
  "step_by_step_solution": "Giải chi tiết từng bước không bỏ bước, đặt ĐKXĐ, biến đổi trung gian và áp dụng quy tắc làm tròn chuẩn.",
  "verification_check": "Thay ngược đáp số vào giả thiết đề bài kiểm chứng 100%, xác nhận correct_answer chỉ gồm 1 con số duy nhất không kèm đơn vị.",
  "correct_answer": "12,5",
  "accepted_variants": ["12.5", "25/2"],
  "explanation": "Lời giải chi tiết từng bước dẫn tới con số đáp án."
}`;
  }
  return `{
  "step_by_step_solution": "Suy luận và giải nháp chi tiết mọi bước, dấu bằng xảy ra khi nào và kiểm chứng kết quả cuối.",
  "verification_check": "Thay ngược nghiệm/giá trị tham số vào giả thiết ban đầu kiểm chứng 100% và kiểm tra tổng điểm rubric bằng đúng points.",
  "solution": "Lời giải tự luận chuẩn mực chi tiết từng ý, từng bước biến đổi, có dòng kết luận **Vậy ...** in đậm ở cuối.",
  "rubric": [
    { "step": "Ý 1 - Bước 1", "description": "Đặt điều kiện và phân tích bài toán", "points": 0.25 },
    { "step": "Ý 1 - Bước 2", "description": "Thực hiện biến đổi trung gian", "points": 0.5 },
    { "step": "Kết luận", "description": "Chốt giá trị/nghiệm cuối cùng", "points": 0.25 }
  ]
}`;
}

/**
 * Nút "Giải lại chuyên sâu (Pro)": gọi riêng gemini-2.5-pro (fallback gemini-2.5-flash thinkingBudget 8192)
 * để kiểm tra lại đáp án và viết lời giải chi tiết từng bước mà giữ nguyên nội dung đề bài gốc.
 */
export async function solveSingleQuestionProWithGemini(params: {
  part: ExamMatrixPartKey;
  questionNumber: number;
  points: number;
  examTitle: string;
  examDescription: string;
  question: SimilarSourceQuestionInput;
  extraParts?: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const q = params.question;

  const routing = detectSmartDifficultyRouting({
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    part: params.part,
    startQuestionNumber: targetNum,
    count: 1,
    questionPrompts: [q.prompt],
    forceDeepReasoning: true,
  });

  const systemInstruction = `Bạn là giáo sư chuyên gia giải đề Toán Học sinh giỏi & Vận dụng cao THPT Việt Nam.

NHIỆM VỤ: Giải lại CHUYÊN SÂU từ đầu câu hỏi dưới đây (Câu số ${targetNum}, ${targetPoints} điểm, thuộc ${EXAM_PART_NAME_MAP[params.part]}), tìm ra ĐÁP ÁN CHÍNH XÁC 100% và viết LỜI GIẢI CHI TIẾT TỪNG BƯỚC (tuyệt đối giữ nguyên đề bài, không tự sửa đề).

${EXPLICIT_SOLUTION_AND_VERIFICATION_RULES}

QUY TẮC BỔ SUNG KHI GIẢI LẠI CHUYÊN SÂU:
- Tuyệt đối không tin mù quáng vào đáp án cũ đang ghi trên đề — hãy tự giải độc lập hoàn toàn từ dữ kiện gốc (và hình vẽ đính kèm nếu có).
- Trình bày tất cả bước biến đổi trung gian, điều kiện xác định, kiểm tra dấu "=" nếu là cực trị/BĐT, sau đó thay ngược kết quả vào đề trong "verification_check".
- Mọi công thức Toán bọc trong $...$ hoặc $$...$$ (escape chuẩn JSON \\\\frac, \\\\sqrt...).
- Với Tự luận: tổng điểm các bước trong "rubric" PHẢI chia nhỏ tới 0.25 điểm và có tổng bằng đúng ${targetPoints}.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU SAU:
${getDeepSolveJsonTemplate(params.part)}`;

  const promptDetails = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `CÂU CẦN GIẢI LẠI CHUYÊN SÂU (Câu ${targetNum} · ${targetPoints} điểm · ${EXAM_PART_NAME_MAP[params.part]}):`,
    JSON.stringify(
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        ...(q.options ? { options: q.options } : {}),
        ...(q.statements
          ? { statements: q.statements.map((s) => ({ label: s.label, text: s.text })) }
          : {}),
      },
      null,
      2
    ),
  ].join('\n\n');

  const requestParts: Part[] = [
    { text: promptDetails },
    ...(params.extraParts || []),
  ];

  const { data: rawSolved, modelUsed } = await generateStructuredJsonWithFallback<
    Record<string, unknown>
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: requestParts,
    systemInstruction,
    modelChain: routing.modelChain,
    temperature: 0.1,
    firstChunkTimeoutMs: routing.firstChunkTimeoutMs,
    totalBudgetMs: routing.totalBudgetMs,
  });

  const stepSolution =
    typeof rawSolved?.step_by_step_solution === 'string'
      ? rawSolved.step_by_step_solution.trim()
      : '';
  const verificationCheck =
    typeof rawSolved?.verification_check === 'string'
      ? rawSolved.verification_check.trim()
      : '';
  const combinedScratchpad = [
    stepSolution,
    verificationCheck ? `[Kiểm chứng] ${verificationCheck}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const partialRaw: ParsedExamData = {
    title: params.examTitle,
    description: params.examDescription,
    multiple_choice: [],
    true_false: [],
    short_answer: [],
    essay: [],
  };

  if (params.part === 'multiple_choice') {
    partialRaw.multiple_choice = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        options: (['A', 'B', 'C', 'D'] as const).map((label, idx) => {
          const found =
            q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[idx];
          return { label, text: found?.text || '' };
        }),
        ...(combinedScratchpad ? { scratchpad_calculation: combinedScratchpad } : {}),
        correct_answer: (['A', 'B', 'C', 'D'].includes(
          String(rawSolved?.correct_answer || '').trim().toUpperCase()
        )
          ? String(rawSolved.correct_answer).trim().toUpperCase()
          : (q.correct_answer as 'A' | 'B' | 'C' | 'D') || 'A') as 'A' | 'B' | 'C' | 'D',
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else if (params.part === 'true_false') {
    const rawSts = Array.isArray(rawSolved?.statements)
      ? (rawSolved.statements as Array<Record<string, unknown>>)
      : [];
    partialRaw.true_false = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        ...(combinedScratchpad ? { scratchpad_calculation: combinedScratchpad } : {}),
        statements: (['a', 'b', 'c', 'd'] as const).map((label, idx) => {
          const orig =
            q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
            q.statements?.[idx];
          const solved =
            rawSts.find((s) => String(s?.label || '').toLowerCase() === label) || rawSts[idx];
          return {
            label,
            text: orig?.text || '',
            is_true:
              typeof solved?.is_true === 'boolean'
                ? solved.is_true
                : Boolean(orig?.is_true),
          };
        }),
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else if (params.part === 'short_answer') {
    partialRaw.short_answer = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        ...(combinedScratchpad ? { scratchpad_calculation: combinedScratchpad } : {}),
        correct_answer:
          rawSolved?.correct_answer !== undefined
            ? String(rawSolved.correct_answer)
            : q.correct_answer || '',
        accepted_variants: Array.isArray(rawSolved?.accepted_variants)
          ? rawSolved.accepted_variants.map((v) => String(v))
          : q.accepted_variants || [],
        explanation:
          typeof rawSolved?.explanation === 'string' && rawSolved.explanation.trim()
            ? rawSolved.explanation.trim()
            : stepSolution,
      },
    ];
  } else {
    const rawRubric = Array.isArray(rawSolved?.rubric)
      ? (rawSolved.rubric as Array<Record<string, unknown>>)
      : [];
    partialRaw.essay = [
      {
        question_number: targetNum,
        points: targetPoints,
        prompt: q.prompt,
        ...(combinedScratchpad ? { scratchpad_calculation: combinedScratchpad } : {}),
        solution:
          typeof rawSolved?.solution === 'string' && rawSolved.solution.trim()
            ? rawSolved.solution.trim()
            : stepSolution || q.solution || '',
        rubric:
          rawRubric.length > 0
            ? rawRubric.map((r, rIdx) => ({
                step: String(r?.step || `Bước ${rIdx + 1}`),
                description: String(r?.description || ''),
                points: Number(r?.points) >= 0 ? Number(r.points) : 0.25,
              }))
            : q.rubric || [],
      },
    ];
  }

  const normalized = normalizeParsedExam(partialRaw, params.examTitle);
  const solvedItem = normalized[params.part]?.[0];
  if (!solvedItem) {
    throw new GeminiApiError(
      'AI chưa trả về lời giải hợp lệ cho câu hỏi này. Vui lòng thử lại.',
      500
    );
  }

  // Bảo toàn nguyên văn prompt, lựa chọn và mệnh đề gốc trong trường hợp chữ bị cắt prefix
  const preservedItem = {
    ...solvedItem,
    prompt: q.prompt,
    ...(params.part === 'multiple_choice' && q.options
      ? {
          options: (['A', 'B', 'C', 'D'] as const).map((label, idx) => {
            const orig =
              q.options?.find((o) => String(o.label).toUpperCase() === label) || q.options?.[idx];
            return { label, text: orig?.text || '' };
          }),
        }
      : {}),
    ...(params.part === 'true_false' && q.statements
      ? {
          statements: (['a', 'b', 'c', 'd'] as const).map((label, idx) => {
            const orig =
              q.statements?.find((s) => String(s.label).toLowerCase() === label) ||
              q.statements?.[idx];
            const solvedSt = (solvedItem as ParsedExamData['true_false'][number]).statements[idx];
            return {
              label,
              text: orig?.text || '',
              is_true: solvedSt ? Boolean(solvedSt.is_true) : Boolean(orig?.is_true),
            };
          }),
        }
      : {}),
  };

  const fixedQuestion = enforceSingleQuestionPoints(
    params.part,
    preservedItem as { question_number: number; points: number },
    targetNum,
    targetPoints
  ) as ParsedExamData[ExamMatrixPartKey][number];

  return {
    part: params.part,
    question: fixedQuestion,
    modelUsed,
  };
}

export async function generateExamFromMatrixWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{ exam: ParsedExamData; modelUsed: string }> {

  const textSnippet = params.parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000);

  const routing = detectSmartDifficultyRouting({
    examTitle: params.fallbackTitle || '',
    extraText: textSnippet,
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const systemInstruction = `Bạn là chuyên gia biên soạn đề thi Toán cấp THPT tại Việt Nam theo Chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và chuẩn cấu trúc mới nhất của Bộ GD&ĐT.

NHIỆM VỤ: Dựa vào mô tả yêu cầu hoặc bảng Ma trận / Bản đặc tả đính kèm, hãy BIÊN SOẠN MỚI HOÀN TOÀN một đề thi hoàn chỉnh, chất lượng cao, chính xác 100% về mặt Toán học.

${STRICT_MATH_QUALITY_RULES}

${CONCISE_MATRIX_SOLUTION_RULES}

${VISUAL_JSON_SCHEMA_NOTE}

ĐỊNH DẠNG: Bọc công thức toán bằng \`$...$\` hoặc \`$$...$$\`, KHÔNG ghi "Câu 1:", bảng thống kê viết BẢNG NGANG 2-3 HÀNG Markdown \`| Nhóm | ... |\`, dùng \`variation_table\` cho BBT, \`function_graph\` cho đồ thị, \`svg_code\` cho hình học, KHÔNG sinh \`<br>\` hay \`<img>\`.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO CẤU TRÚC:
{
  "title": "...",
  "description": "...",
  "multiple_choice": [{ "question_number": 1, "points": 0.25, "cognitive_level": "NB", "question_text": "...", "variation_table": null, "function_graph": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."}], "correct_answer": "A", "explanation": "..." }],
  "true_false": [{ "question_number": 1, "points": 1.0, "cognitive_level": "TH", "question_text": "...", "variation_table": null, "function_graph": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "statements": [{"label":"a","text":"...","is_true":true},{"label":"b","text":"...","is_true":false},{"label":"c","text":"...","is_true":true},{"label":"d","text":"...","is_true":false}], "explanation": "..." }],
  "short_answer": [{ "question_number": 1, "points": 0.5, "cognitive_level": "VD", "question_text": "...", "variation_table": null, "function_graph": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "correct_answer": "12,5", "accepted_variants": ["12.5"], "explanation": "..." }],
  "essay": [{ "question_number": 1, "points": 1.0, "cognitive_level": "VD", "question_text": "...", "variation_table": null, "function_graph": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "solution": "...", "rubric": [{"step":"Bước 1","description":"...","points":0.5},{"step":"Bước 2","description":"...","points":0.5}] }]
}`;

  const { data: parsed, modelUsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: params.parts,
    systemInstruction,
    modelChain: routing.modelChain,
    temperature: 0.1,
    maxOutputTokens: 16_384,
    firstChunkTimeoutMs: routing.firstChunkTimeoutMs,
    totalBudgetMs: routing.totalBudgetMs,
  });

  const preMapped: ParsedExamData = {
    ...parsed,
    multiple_choice: mapSelfVerifiedRawQuestions(parsed?.multiple_choice || []) as unknown as ParsedExamData['multiple_choice'],
    true_false: mapSelfVerifiedRawQuestions(parsed?.true_false || []) as unknown as ParsedExamData['true_false'],
    short_answer: mapSelfVerifiedRawQuestions(parsed?.short_answer || []) as unknown as ParsedExamData['short_answer'],
    essay: mapSelfVerifiedRawQuestions(parsed?.essay || []) as unknown as ParsedExamData['essay'],
  };

  const normalized = normalizeParsedExam(preMapped, params.fallbackTitle);

  // Bảo đảm đánh số tuần tự 1..N ở từng phần và loại bỏ hoàn toàn metadata ảnh không áp dụng
  const stripFigureMeta = <T extends { question_number: number }>(
    list: T[],
    defaultPts?: number
  ): T[] =>
    list.map((q, idx) => {
      const rest = { ...(q as Record<string, unknown>) };
      delete rest.source_image_ref;
      delete rest.figure_page;
      delete rest.figure_bbox;
      return {
        ...(rest as T),
        question_number: idx + 1,
        ...(defaultPts !== undefined && (!Number(rest.points) || Number(rest.points) <= 0)
          ? { points: defaultPts }
          : {}),
      };
    });

  return {
    exam: {
      ...normalized,
      multiple_choice: stripFigureMeta(normalized.multiple_choice, 0.25),
      true_false: stripFigureMeta(normalized.true_false, 1.0),
      short_answer: stripFigureMeta(normalized.short_answer, 0.5),
      essay: stripFigureMeta(normalized.essay).map((eq) => {
        const rubricSum = Array.isArray(eq.rubric)
          ? Math.round(eq.rubric.reduce((s, r) => s + (Number(r.points) || 0), 0) * 100) / 100
          : 0;
        return {
          ...eq,
          points: rubricSum > 0 ? rubricSum : Number(eq.points) || 1.0,
        };
      }),
    },
    modelUsed,
  };
}

export interface EssayGradeItemInput {
  questionId: string;
  questionNumber: number;
  questionPrompt: string;
  solution?: string;
  rubric: EssayRubricStep[];
  maxScore: number;
  imageParts: Part[];
}

export interface StudentEssayBundleGradeResult {
  gradings: Record<string, EssayQuestionGrade>;
  gradedModel: string;
  usedPythonTool: boolean;
  isFlashFallback: boolean;
  fallbackBadge: string;
}

function extractEssayCodeExecutionText(response: {
  text?: string;
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
        executableCode?: unknown;
        codeExecutionResult?: unknown;
      }>;
    };
  }>;
}): { cleanText: string; usedPythonTool: boolean } {
  const parts = response.candidates?.[0]?.content?.parts || [];
  let usedPythonTool = false;
  const chunks: string[] = [];

  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    if (part.executableCode || part.codeExecutionResult) {
      usedPythonTool = true;
      continue;
    }
    if (part.thought) continue;
    if (typeof part.text === 'string' && part.text.trim()) {
      chunks.push(part.text);
    }
  }

  const cleanText = chunks.length > 0 ? chunks.join('\n') : (response.text || '').trim();
  return { cleanText, usedPythonTool };
}

function parseEssayBundleJson<T>(rawText: string): T {
  const source = (rawText || '').trim();
  const fullMatches = Array.from(
    source.matchAll(/<FINAL_SOLUTION>([\s\S]*?)<\/FINAL_SOLUTION>/gi)
  );
  let candidate = '';
  if (fullMatches.length > 0) {
    candidate = fullMatches[fullMatches.length - 1][1] || '';
  } else {
    const openMatch = source.match(/<FINAL_SOLUTION>([\s\S]*)$/i);
    if (openMatch && openMatch[1]) {
      candidate = openMatch[1];
    } else {
      candidate = source
        .replace(/```python[\s\S]*?```/gi, '')
        .replace(/```tool_outputs?[\s\S]*?```/gi, '')
        .trim();
    }
  }
  const cleanStr = (v: unknown): unknown => {
    if (typeof v === 'string') {
      return v
        .replace(/<\/?FINAL_SOLUTION>/gi, '')
        .replace(/```python[\s\S]*?```/gi, '')
        .replace(/```tool_outputs?[\s\S]*?```/gi, '')
        .trim();
    }
    if (Array.isArray(v)) return v.map(cleanStr);
    if (v && typeof v === 'object') {
      const next: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        next[k] = cleanStr(val);
      }
      return next;
    }
    return v;
  };
  return cleanStr(safeParseJson<T>(candidate)) as T;
}

function buildMissingImageGrade(item: EssayGradeItemInput): EssayQuestionGrade {
  return {
    question_id: item.questionId,
    question_number: item.questionNumber,
    score: 0,
    max_score: item.maxScore,
    overall_comment: 'Học sinh chưa tải ảnh bài làm tự luận cho câu hỏi này.',
    steps: item.rubric.map((r, idx) => ({
      step: r.step || `Bước ${idx + 1}`,
      description: r.description,
      max_points: r.points,
      earned_points: 0,
      status: 'missing',
      feedback: 'Không có bài làm trong ảnh.',
    })),
    graded_at: new Date().toISOString(),
  };
}

function normalizeClampedEssayGrade(
  item: EssayGradeItemInput,
  rawGrade: {
    score?: number;
    overall_comment?: string;
    steps?: Array<Partial<EssayQuestionGrade['steps'][number]>>;
  } | null | undefined,
  meta: {
    gradedModel: string;
    usedPythonTool: boolean;
    fallbackBadge: string;
  }
): EssayQuestionGrade {
  const rawSteps = Array.isArray(rawGrade?.steps) ? rawGrade.steps : [];
  const clampedSteps = (rawSteps.length > 0 ? rawSteps : item.rubric).map((st, idx) => {
    const rawStep = (rawSteps[idx] || {}) as Partial<EssayQuestionGrade['steps'][number]>;
    const fallbackRubric = item.rubric[idx];
    const stepMax = Number(rawStep.max_points) || fallbackRubric?.points || 0;
    const rawEarned = Number(rawStep.earned_points) || 0;
    const earned = Math.max(0, Math.min(stepMax, Math.round(rawEarned * 100) / 100));
    const status = (['correct', 'partial', 'incorrect', 'missing'].includes(
      String(rawStep.status)
    )
      ? rawStep.status
      : earned >= stepMax && stepMax > 0
      ? 'correct'
      : earned > 0
      ? 'partial'
      : 'missing') as EssayQuestionGrade['steps'][number]['status'];

    return {
      step: rawStep.step || fallbackRubric?.step || `Bước ${idx + 1}`,
      description: rawStep.description || fallbackRubric?.description || '',
      max_points: stepMax,
      earned_points: earned,
      status,
      feedback: rawStep.feedback || '',
    };
  });

  const summedScore =
    clampedSteps.length > 0
      ? Math.round(clampedSteps.reduce((acc, s) => acc + s.earned_points, 0) * 100) / 100
      : Math.max(
          0,
          Math.min(item.maxScore, Math.round((Number(rawGrade?.score) || 0) * 100) / 100)
        );

  return {
    question_id: item.questionId,
    question_number: item.questionNumber,
    score: Math.min(item.maxScore, summedScore),
    max_score: item.maxScore,
    overall_comment: rawGrade?.overall_comment || '',
    steps: clampedSteps,
    graded_at: new Date().toISOString(),
    graded_model: meta.gradedModel,
    used_python_tool: meta.usedPythonTool,
    fallback_badge: meta.fallbackBadge,
  };
}

/**
 * Tầng 3 chống quá tải:
 * - Gom toàn bộ các câu tự luận (và ảnh viết tay) của 1 học sinh vào 1 lượt gọi Gemini duy nhất.
 * - Chuỗi model ưu tiên (Free Tier tối đa):
 *   1. gemini-2.5-pro (tools: [{ codeExecution: {} }], temperature: 0.0)
 *   2. gemini-2.5-flash (250 RPD, bật Python codeExecution) -> "Đã kiểm chứng Python (Flash)"
 *   3. gemini-2.5-flash-lite (1.000 RPD, bật Python codeExecution) -> "Đã kiểm chứng Python (Flash-Lite)"
 * - Gặp 429 "PerDay": nhảy model kế tiếp ngay lập tức (< 0.5s), không chờ vô ích.
 * - Gặp 429 "PerMinute" / 503: chờ 4 giây thử lại rồi mới chuyển model.
 */
export async function gradeStudentEssayBundleWithGemini(params: {
  items: EssayGradeItemInput[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<StudentEssayBundleGradeResult> {
  const results: Record<string, EssayQuestionGrade> = {};
  const gradableItems: EssayGradeItemInput[] = [];

  for (const item of params.items) {
    if (!item.imageParts || item.imageParts.length === 0) {
      results[item.questionId] = buildMissingImageGrade(item);
    } else {
      gradableItems.push(item);
    }
  }

  if (gradableItems.length === 0) {
    return {
      gradings: results,
      gradedModel: 'none',
      usedPythonTool: false,
      isFlashFallback: false,
      fallbackBadge: '',
    };
  }

  const questionsSpecText = gradableItems
    .map((item) => {
      const rubricText = item.rubric
        .map(
          (step, idx) =>
            `  - ${step.step || `Bước ${idx + 1}`} (${step.points} điểm): ${step.description}`
        )
        .join('\n');

      return `=== CÂU ${item.questionNumber} (question_id: "${item.questionId}", tối đa: ${item.maxScore} điểm, số ảnh bài làm: ${item.imageParts.length}) ===
ĐỀ BÀI:
${item.questionPrompt}
${item.solution ? `ĐÁP ÁN MẪU:\n${item.solution}\n` : ''}RUBRIC BẮT BUỘC:
${rubricText || '  - Chấm theo đáp án mẫu và quy tắc thang điểm.'}`;
    })
    .join('\n\n');

  const bundledParts: Part[] = [
    {
      text: `Chấm tự luận viết tay cho ${gradableItems.length} câu hỏi của CÙNG MỘT HỌC SINH trong 1 lần duy nhất.

${questionsSpecText}

HƯỚNG DẪN CHẤM CHÍNH XÁC BẰNG PYTHON (codeExecution):
1. Đọc kỹ từng ảnh bài làm đính kèm ngay bên dưới theo đúng nhãn CÂU X tương ứng.
2. BẮT BUỘC dùng công cụ Python (codeExecution) để tính thử, kiểm chứng các phép biến đổi đại số/giải tích/nghiệm/đáp số học sinh viết so với Đáp án mẫu & Rubric trước khi cho điểm (nếu học sinh giải theo cách khác đúng Toán học vẫn cho điểm tương ứng).
3. Đảm bảo từng bước tuân theo đúng Rubric ("correct", "partial", "incorrect", "missing") và "score" bằng tổng "earned_points" của các bước (<= maxScore của câu đó).
4. Viết nhận xét súc tích, chính xác (2-3 câu cho overall_comment, 1 câu cho mỗi feedback, dùng LaTeX $...$ khi trích công thức).
5. BỌC DUY NHẤT JSON KẾT QUẢ CUỐI TRONG CẶP THẺ <FINAL_SOLUTION> VÀ </FINAL_SOLUTION> (escape JSON backslash chuẩn như \\\\frac, \\\\sqrt):
<FINAL_SOLUTION>
{
  "items": [
    {
      "question_id": "id_cau_hoi",
      "question_number": 1,
      "score": 0.75,
      "overall_comment": "Nhận xét ngắn gọn 2-3 câu.",
      "steps": [
        {
          "step": "Bước 1",
          "description": "Nội dung bước 1",
          "max_points": 0.25,
          "earned_points": 0.25,
          "status": "correct",
          "feedback": "1 câu ngắn chỉ rõ đúng/sai."
        }
      ]
    }
  ]
}`,
    },
  ];

  for (const item of gradableItems) {
    bundledParts.push({
      text: `[ẢNH BÀI LÀM VIẾT TAY CỦA CÂU ${item.questionNumber} (question_id: "${item.questionId}") — gồm ${item.imageParts.length} trang ảnh ngay dưới đây:]`,
    });
    for (const imgPart of sanitizeParts(item.imageParts)) {
      bundledParts.push(imgPart);
    }
  }

  const systemInstruction =
    'Bạn là giáo viên Toán THPT chấm bài tự luận viết tay chính xác tuyệt đối theo Rubric. Luôn dùng công cụ Python (codeExecution) kiểm chứng lại mọi phép tính của học sinh và trả về JSON hợp lệ trong cặp thẻ <FINAL_SOLUTION>...</FINAL_SOLUTION>.';

  const cleanParts = sanitizeParts(bundledParts);

  interface ParsedBundlePayload {
    items?: Array<{
      question_id?: string;
      question_number?: number;
      score?: number;
      overall_comment?: string;
      steps?: Array<Partial<EssayQuestionGrade['steps'][number]>>;
    }>;
  }

  const outcome = await callGeminiSmart<{
    parsed: ParsedBundlePayload;
    usedPythonTool: boolean;
  }>(
    params.teacherId,
    {
      contents: [{ role: 'user', parts: cleanParts }],
      config: {
        systemInstruction,
        temperature: 0.0,
        tools: [{ codeExecution: {} }],
      },
      totalBudgetMs: 55_000,
      perMinuteDelayMs: 4_000,
      perAttemptTimeoutMs: (model, remainingMs) => {
        if (model === GEMINI_ESSAY_PRO_MODEL) return Math.min(remainingMs, 20_000);
        if (model === GEMINI_ESSAY_FLASH_FALLBACK_MODEL) return Math.min(remainingMs, 18_000);
        return remainingMs;
      },
      transformResponse: (response, model) => {
        const { cleanText, usedPythonTool } = extractEssayCodeExecutionText(response);
        if (!cleanText.trim()) {
          throw new Error(`Model ${model} trả về phản hồi rỗng.`);
        }
        const parsed = parseEssayBundleJson<ParsedBundlePayload>(cleanText);
        if (!Array.isArray(parsed?.items) || parsed.items.length === 0) {
          throw new Error(`Model ${model} không trả về mảng items hợp lệ.`);
        }
        return { parsed, usedPythonTool };
      },
    },
    GEMINI_ESSAY_MODEL_CHAIN,
    {
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      taskMode: 'deep',
    }
  );

  const chosenOutcome = outcome.transformed;
  const gradedModel = outcome.rawModel;
  const lowerModel = gradedModel.toLowerCase();
  const isLiteFallback = lowerModel.includes('flash-lite') || lowerModel.includes('lite');
  const isFlashModel = !isLiteFallback && lowerModel.includes('flash');
  const isFlashFallback = isLiteFallback || isFlashModel;
  const tierLabel = isLiteFallback ? 'Flash-Lite' : isFlashModel ? 'Flash' : 'Pro';

  const fallbackBadge = chosenOutcome.usedPythonTool
    ? `Đã kiểm chứng Python (${tierLabel})`
    : `Đã chấm AI Vision (${tierLabel})`;

  const modelLabel = chosenOutcome.usedPythonTool
    ? `${gradedModel} (Python)`
    : `${gradedModel} (Vision)`;

  const returnedItems = chosenOutcome.parsed.items || [];
  gradableItems.forEach((item, idx) => {
    const matched =
      returnedItems.find((entry) => entry.question_id === item.questionId) ||
      returnedItems.find((entry) => Number(entry.question_number) === item.questionNumber) ||
      returnedItems[idx];

    results[item.questionId] = normalizeClampedEssayGrade(item, matched, {
      gradedModel: modelLabel,
      usedPythonTool: chosenOutcome.usedPythonTool,
      fallbackBadge,
    });
  });

  return {
    gradings: results,
    gradedModel: modelLabel,
    usedPythonTool: chosenOutcome.usedPythonTool,
    isFlashFallback,
    fallbackBadge,
  };
}

export async function gradeEssayWithGemini(params: {
  questionId: string;
  questionNumber: number;
  questionPrompt: string;
  solution?: string;
  rubric: EssayRubricStep[];
  maxScore: number;
  imageParts: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<EssayQuestionGrade> {
  const bundle = await gradeStudentEssayBundleWithGemini({
    items: [
      {
        questionId: params.questionId,
        questionNumber: params.questionNumber,
        questionPrompt: params.questionPrompt,
        solution: params.solution,
        rubric: params.rubric,
        maxScore: params.maxScore,
        imageParts: params.imageParts,
      },
    ],
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
  });

  return bundle.gradings[params.questionId] || buildMissingImageGrade(params);
}
