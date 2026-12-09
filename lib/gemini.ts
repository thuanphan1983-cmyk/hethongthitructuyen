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
  type GoogleErrorDetail,
  extractGeminiRawErrorText,
  extractGoogleErrorDetail,
  formatUserFriendlyGeminiError,
  getHttpStatusFromError,
  isAuthErrorMessage,
  isModelNotFoundOrDeprecatedError,
  isPerDayQuotaErrorMessage,
  isPerMinuteQuotaErrorMessage,
  isRateLimitOrOverloadMessage,
  isTimeoutErrorMessage,
  isZeroLimitQuotaErrorMessage,
} from './geminiError';
import { buildOptionalFigureParts } from './imageParts';
import {
  MAX_TEACHER_GEMINI_KEYS,
  buildAllKeysExhaustedMessage,
  clearKeyCooldown,
  clearKeyModelCooldown,
  clearTransientRateLimitCooldowns,
  cooldownKeys,
  getActiveKeyModelCooldown,
  isKeyModelDeprecated,
  markKeyCooldown,
  markKeyModelCooldown,
  markKeyModelDeprecated,
  maskGeminiApiKey,
  normalizeGeminiApiKeysList,
  selectOrderedKeysRoundRobin,
} from './geminiKeyPool';
import {
  type GeminiTaskMode,
  clearDiscoveredModelsCache,
  getAvailableGeminiModels,
  isAllowedGenerativeGeminiModel,
  mergeDiscoveredWithConfiguredChain,
} from './geminiModels';
import { ROOT_TEACHER_ID } from './adminAuth';
import { isNeonConfigured } from './neon';
import { getTeacherGeminiKeysNeon } from './neonDb';
import {
  analyzeQuestionEditVisualIntent,
  hasQuestionTable,
  hasVisualIllustrationRequest,
  mentionsStandaloneVisualFigure,
  normalizeQuestionContent,
  restoreLatexControlCharsInText,
  stripVariationMarkdownTablesFromText,
  transposeVerticalStatsMarkdownInText,
} from './questionContent';

export { analyzeQuestionEditVisualIntent, hasVisualIllustrationRequest };
import {
  auditFunctionGraphConsistency,
  auditVariationTableConsistency,
  extractAutoFallbackFunctionGraph,
  isSvgMonochrome,
  normalizeSvgDimensionsAndViewport,
  normalizeSvgXmlEntities,
  polishGeneratedSvgForSgk,
  renderFunctionGraphSvg,
  renderVariationTableSvg,
  sanitizeVariationTableData,
} from './mathSvgRenderer';
import {
  normalizeGeometryFigureData,
  renderGeometryFigureSvg,
} from './geometryFigureSvg';
import {
  type ExamSubject,
  getSubjectMetadata,
  normalizeExamSubject,
  subjectUsesPythonCodeExecution,
} from './subjects';
import type {
  AnswerSource,
  CognitiveLevel,
  DocumentSourceHint,
  EssayQuestionGrade,
  EssayRubricStep,
  EssayStepGrade,
  ExamParseMode,
  ExamSolveScope,
  FunctionGraphData,
  ParsedExamData,
  QuestionAuditMeta,
  VariationTableData,
} from './types';
import type { MatrixQuestionSpecSlot } from './matrix7991';

export interface GeminiModelAttempt {
  model: string;
  thinkingBudget?: number;
  thinkingLevel?: ThinkingLevel;
  useCodeExecution?: boolean;
  label?: string;
  allowPerMinuteRetry?: boolean;
}

export type GeminiModelCandidate = string | GeminiModelAttempt;

// Chuỗi Model ổn định mặc định: ưu tiên gemini-2.5-flash -> gemini-2.5-flash-lite (+ chốt cuối gemini-flash-lite-latest cho key AQ.Ab8...)
export const GEMINI_FREE_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

// Chuỗi Model dựng hình minh họa & SVG: giữ gemini-2.5-flash chính (thinkingBudget gọn 512 tránh treo >10s) -> gemini-2.5-flash-lite dự phòng
export const GEMINI_FIGURE_MODEL_CHAIN: readonly GeminiModelCandidate[] = [
  { model: 'gemini-2.5-flash', thinkingBudget: 512 },
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

// Chuỗi Model tinh gọn chuyên dùng cho Chuyển PDF / Ảnh sang Word: ưu tiên gemini-2.5-flash -> gemini-2.5-flash-lite (giữ gemini-flash-lite-latest làm chốt cuối cho key AQ.Ab8...)
export const GEMINI_CONVERT_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

// Chuỗi chuyển đổi nguyên bản / trích xuất tốc độ cao: tắt suy luận thừa (thinkingBudget: 0) trên gemini-2.5-flash để đọc trọn trang không timeout
export const GEMINI_FAST_CONVERT_MODEL_CHAIN: readonly GeminiModelAttempt[] = [
  { model: 'gemini-2.5-flash', thinkingBudget: 0 },
  { model: 'gemini-2.5-flash-lite' },
  { model: 'gemini-flash-lite-latest' },
] as const;

export const GEMINI_MATRIX_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

export const GEMINI_STANDARD_REASONING_CHAIN: readonly GeminiModelAttempt[] = [
  { model: 'gemini-2.5-flash', thinkingBudget: 2048 },
  { model: 'gemini-2.5-flash-lite' },
  { model: 'gemini-flash-lite-latest' },
] as const;

export const GEMINI_DEEP_REASONING_CHAIN: readonly GeminiModelAttempt[] = [
  { model: 'gemini-2.5-flash', thinkingBudget: 4096 },
  { model: 'gemini-2.5-flash' },
  { model: 'gemini-2.5-flash-lite' },
  { model: 'gemini-flash-lite-latest' },
] as const;

export const GEMINI_ESSAY_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

export const GEMINI_MODEL = GEMINI_FREE_MODEL_CHAIN[0];

export {
  GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
  buildAllKeysExhaustedMessage,
  clearDiscoveredModelsCache,
  clearKeyCooldown,
  cooldownKeys,
  extractGeminiRawErrorText,
  extractGoogleErrorDetail,
  formatUserFriendlyGeminiError,
  getAvailableGeminiModels,
  isAuthErrorMessage,
  isModelNotFoundOrDeprecatedError,
  isPerDayQuotaErrorMessage,
  isPerMinuteQuotaErrorMessage,
  isRateLimitOrOverloadMessage,
  isZeroLimitQuotaErrorMessage,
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
    status === 504 ||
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

type GeminiAttemptFailureKind =
  | 'auth'
  | 'zero_limit'
  | 'per_day'
  | 'rate_limit'
  | 'overload'
  | 'timeout'
  | 'not_found'
  | 'other';

interface GeminiAttemptTrace {
  key: string;
  keyMask: string;
  model: string;
  kind: GeminiAttemptFailureKind;
  detail: GoogleErrorDetail;
  rawError: unknown;
}

function classifyGeminiAttemptFailure(error: unknown): {
  kind: GeminiAttemptFailureKind;
  detail: GoogleErrorDetail;
  rawMsg: string;
} {
  const rawMsg = extractGeminiRawErrorText(error);
  const detail = extractGoogleErrorDetail(error);
  const status = Number.isFinite(detail.httpStatus)
    ? detail.httpStatus
    : getHttpStatusFromError(error);

  if (isAuthErrorMessage(rawMsg, error)) {
    return { kind: 'auth', detail, rawMsg };
  }
  if (isZeroLimitQuotaErrorMessage(rawMsg)) {
    return { kind: 'zero_limit', detail, rawMsg };
  }
  if (isPerDayQuotaErrorMessage(rawMsg)) {
    return { kind: 'per_day', detail, rawMsg };
  }
  if (isModelNotFoundOrDeprecatedError(rawMsg, error)) {
    return { kind: 'not_found', detail, rawMsg };
  }
  if (
    status === 504 ||
    isTimeoutErrorMessage(rawMsg)
  ) {
    return { kind: 'timeout', detail, rawMsg };
  }
  if (
    status === 503 ||
    /\b503\b|unavailable|overloaded|high demand|incomplete json segment|response body is empty|premature close|terminated|unexpected end/i.test(
      rawMsg
    )
  ) {
    return { kind: 'overload', detail, rawMsg };
  }
  if (isRateLimitOrOverloadMessage(rawMsg) || status === 429) {
    return { kind: 'rate_limit', detail, rawMsg };
  }
  return { kind: 'other', detail, rawMsg };
}

async function discoverModelsAcrossKeys(
  orderedKeys: string[],
  baseChain: readonly GeminiModelCandidate[],
  taskMode: GeminiTaskMode,
  skipAutoDiscovery?: boolean,
  strictChainOnly?: boolean
): Promise<{
  models: GeminiModelCandidate[];
  discoveredByKey: Map<string, string[]>;
}> {
  const discoveredByKey = new Map<string, string[]>();
  const models: GeminiModelCandidate[] = Array.from(baseChain);

  if (skipAutoDiscovery || strictChainOnly) {
    return { models, discoveredByKey };
  }

  // Chỉ kiểm tra nhẹ tối đa 1 Key đầu tiên (cached 10 phút) thay vì bắn đồng loạt nhiều GET /models cùng lúc
  const firstRealKey = orderedKeys.find((k) => k !== DIRECT_AI_CLIENT_SENTINEL);
  if (!firstRealKey) {
    return { models, discoveredByKey };
  }

  const list = await getAvailableGeminiModels(firstRealKey, taskMode).catch(() => [] as string[]);
  if (list.length > 0) {
    discoveredByKey.set(firstRealKey, list);
    const merged = mergeDiscoveredWithConfiguredChain(list, baseChain, {
      strictChainOnly: true,
    }) as GeminiModelCandidate[];
    return { models: merged.length > 0 ? merged : models, discoveredByKey };
  }

  return { models, discoveredByKey };
}

function recordFailedAttemptCooldownAndTrace(params: {
  attemptTrace: GeminiAttemptTrace[];
  authFailedKeys: Set<string>;
  keyModelSkipSet: Set<string>;
  currentKey: string;
  keyIndex: number;
  model: string;
  error: unknown;
}): { kind: GeminiAttemptFailureKind; detail: GoogleErrorDetail; rawMsg: string } {
  const { kind, detail, rawMsg } = classifyGeminiAttemptFailure(params.error);
  const isRealKey = params.currentKey !== DIRECT_AI_CLIENT_SENTINEL;
  const keyMask = isRealKey
    ? maskGeminiApiKey(params.currentKey) || `Key#${params.keyIndex + 1}`
    : 'ClientAI';

  params.attemptTrace.push({
    key: params.currentKey,
    keyMask,
    model: params.model,
    kind,
    detail,
    rawError: params.error,
  });

  if (!isRealKey) {
    return { kind, detail, rawMsg };
  }

  if (kind === 'auth') {
    params.authFailedKeys.add(params.currentKey);
    markKeyCooldown(params.currentKey, 'auth', Date.now(), detail.displayText);
  } else if (kind === 'zero_limit') {
    // Model không cấp hạn mức (limit: 0) -> KHÔNG khóa cả Key sang PerDay, chỉ khóa đúng cặp (Key, Model)
    params.keyModelSkipSet.add(`${params.currentKey}::${params.model}`);
    markKeyModelCooldown(params.currentKey, params.model, 'zero_limit', Date.now(), detail.displayText);
  } else if (kind === 'not_found') {
    params.keyModelSkipSet.add(`${params.currentKey}::${params.model}`);
    if (/no longer available|not found|is not supported/i.test(rawMsg)) {
      markKeyModelDeprecated(params.currentKey, params.model);
    }
  } else if (kind === 'per_day') {
    markKeyCooldown(params.currentKey, 'per_day', Date.now(), detail.displayText);
    markKeyModelCooldown(params.currentKey, params.model, 'per_day', Date.now(), detail.displayText);
  } else if (kind === 'overload' || kind === 'timeout') {
    markKeyCooldown(params.currentKey, 'overload', Date.now(), detail.displayText);
    markKeyModelCooldown(params.currentKey, params.model, kind, Date.now(), detail.displayText);
  } else if (kind === 'rate_limit') {
    markKeyCooldown(params.currentKey, 'per_minute', Date.now(), detail.displayText);
    markKeyModelCooldown(params.currentKey, params.model, 'per_minute', Date.now(), detail.displayText);
  }

  return { kind, detail, rawMsg };
}

function reorderModelChainWithHints(
  models: GeminiModelCandidate[],
  preferredModel?: string,
  avoidModels?: string[]
): GeminiModelCandidate[] {
  const avoidSet = new Set(
    (avoidModels || []).map((m) => (m || '').trim()).filter(Boolean)
  );
  const rawPref = (preferredModel || '').trim();
  const pref = rawPref && isAllowedGenerativeGeminiModel(rawPref) ? rawPref : '';
  const modelNameOf = (c: GeminiModelCandidate) => (typeof c === 'string' ? c : c.model);

  if (avoidSet.size === 0 && !pref) {
    return models;
  }

  const nonAvoided = models.filter((c) => !avoidSet.has(modelNameOf(c)));
  const avoided = models.filter((c) => avoidSet.has(modelNameOf(c)));

  if (pref && !avoidSet.has(pref)) {
    const prefIdx = nonAvoided.findIndex((c) => modelNameOf(c) === pref);
    if (prefIdx > 0) {
      const [picked] = nonAvoided.splice(prefIdx, 1);
      nonAvoided.unshift(picked);
    }
  }

  return [...nonAvoided, ...avoided];
}

function promoteSuggestedModelInPlace(
  models: GeminiModelCandidate[],
  currentIdx: number,
  rawMessage: string
): void {
  const match = (rawMessage || '').match(/use\s+models\/([a-zA-Z0-9._-]+)/i);
  const suggested = match?.[1]?.trim();
  if (!suggested || !isAllowedGenerativeGeminiModel(suggested)) return;

  const existingIdx = models.findIndex(
    (c) => (typeof c === 'string' ? c : c.model) === suggested
  );
  if (existingIdx !== -1 && existingIdx <= currentIdx) return;

  const nextCandidate = models[currentIdx + 1];
  const nextModelName = nextCandidate
    ? typeof nextCandidate === 'string'
      ? nextCandidate
      : nextCandidate.model
    : '';
  const targetIdx =
    nextModelName === 'gemini-2.5-flash-lite'
      ? Math.min(models.length, currentIdx + 2)
      : Math.min(models.length, currentIdx + 1);

  if (existingIdx === targetIdx || existingIdx === currentIdx + 1) return;
  if (existingIdx > currentIdx) {
    const [picked] = models.splice(existingIdx, 1);
    const adjustedTarget = existingIdx < targetIdx ? targetIdx - 1 : targetIdx;
    models.splice(adjustedTarget, 0, picked);
  } else {
    models.splice(targetIdx, 0, suggested);
  }
}

function reconcileFalsePerDayCooldowns(
  orderedActiveKeys: string[],
  attemptTrace: GeminiAttemptTrace[]
): void {
  for (const key of orderedActiveKeys) {
    if (key === DIRECT_AI_CLIENT_SENTINEL) continue;
    const traces = attemptTrace.filter((t) => t.key === key);
    if (traces.length === 0) continue;

    const currentEntry = cooldownKeys.get(key);
    if (currentEntry?.reason !== 'per_day') continue;

    // Nếu trên model khác cùng lượt gọi, key này không bị PerDay thực (VD: chỉ limit: 0, 503, RPM hoặc 404) -> hạ cấp cooldown
    const nonPerDay = traces.find((t) => t.kind !== 'per_day');
    if (nonPerDay) {
      if (nonPerDay.kind === 'rate_limit') {
        markKeyCooldown(key, 'per_minute', Date.now(), nonPerDay.detail.displayText);
      } else if (nonPerDay.kind === 'overload') {
        markKeyCooldown(key, 'overload', Date.now(), nonPerDay.detail.displayText);
      } else if (nonPerDay.kind === 'auth') {
        markKeyCooldown(key, 'auth', Date.now(), nonPerDay.detail.displayText);
      } else {
        clearKeyCooldown(key);
      }
    }
  }
}

function formatAttemptTraceSummary(
  attemptTrace: GeminiAttemptTrace[],
  orderedActiveKeys: string[]
): string {
  const keyNumberByKey = new Map<string, number>();
  orderedActiveKeys.forEach((k, idx) => keyNumberByKey.set(k, idx + 1));

  const latestPerPair = new Map<string, GeminiAttemptTrace>();
  for (const trace of attemptTrace) {
    latestPerPair.set(`${trace.key}::${trace.model}`, trace);
  }

  // Gom nhóm các key trả cùng lỗi trên cùng model để không bị tràn/cắt mất model về sau
  const grouped = new Map<
    string,
    { model: string; detailText: string; keyTags: string[] }
  >();
  for (const trace of Array.from(latestPerPair.values())) {
    const keyNum = keyNumberByKey.get(trace.key) || 1;
    const detailText =
      trace.detail.displayText ||
      extractGeminiRawErrorText(trace.rawError) ||
      'Lỗi không xác định';
    const groupKey = `${trace.model}::${detailText}`;
    const existing = grouped.get(groupKey);
    const keyTag = `#${keyNum}(${trace.keyMask})`;
    if (existing) {
      if (!existing.keyTags.includes(keyTag)) {
        existing.keyTags.push(keyTag);
      }
    } else {
      grouped.set(groupKey, {
        model: trace.model,
        detailText,
        keyTags: [keyTag],
      });
    }
  }

  const lines: string[] = [];
  for (const entry of Array.from(grouped.values()).slice(-6)) {
    const prefix = entry.keyTags.length > 1 ? `Keys ${entry.keyTags.join(',')}` : `Key ${entry.keyTags[0]}`;
    lines.push(`${prefix} [${entry.model}]: ${entry.detailText}`);
  }
  return lines.join(' | ');
}

function buildMultiKeyFailureError(params: {
  attemptTrace: GeminiAttemptTrace[];
  authFailedKeys: Set<string>;
  orderedActiveKeys: string[];
  allKeys: string[];
  lastError: unknown;
  fallbackMessage?: string;
}): GeminiApiError {
  const { attemptTrace, authFailedKeys, orderedActiveKeys, allKeys, lastError } = params;
  if (lastError instanceof GeminiApiError) {
    const formatted = formatUserFriendlyGeminiError(lastError, {
      fallbackMessage: params.fallbackMessage,
    });
    return new GeminiApiError(formatted.message, formatted.status, formatted.code);
  }

  const realKeyCount =
    allKeys.filter((k) => k !== DIRECT_AI_CLIENT_SENTINEL).length || 1;
  const traceSummary = formatAttemptTraceSummary(attemptTrace, orderedActiveKeys);

  if (attemptTrace.length === 0) {
    const friendly = formatUserFriendlyGeminiError(lastError, {
      allDailyExhausted: false,
      fallbackMessage: params.fallbackMessage,
    });
    return new GeminiApiError(friendly.message, friendly.status, friendly.code);
  }

  const lastTrace = attemptTrace[attemptTrace.length - 1];

  if (
    orderedActiveKeys.length > 0 &&
    authFailedKeys.size >= orderedActiveKeys.length
  ) {
    const status = lastTrace.detail.httpStatus === 403 ? 403 : 401;
    return new GeminiApiError(
      `Tất cả ${realKeyCount} API Key đều gặp lỗi xác thực/quyền từ Google. Lỗi gốc từ Google: ${traceSummary}`,
      status,
      'GEMINI_AUTH_ERROR'
    );
  }

  // CHỈ coi là hết hạn mức ngày khi TẤT CẢ key đang hoạt động ĐỀU gặp lỗi PerDay thực (không phải limit: 0) trên MỌI model đã thử
  const allKeysTruePerDay =
    orderedActiveKeys.length > 0 &&
    orderedActiveKeys.every((key) => {
      const kt = attemptTrace.filter((t) => t.key === key);
      return kt.length > 0 && kt.every((t) => t.kind === 'per_day');
    });

  if (allKeysTruePerDay) {
    return new GeminiApiError(
      buildAllKeysExhaustedMessage(realKeyCount, false, traceSummary),
      429,
      'GEMINI_DAILY_QUOTA_EXHAUSTED'
    );
  }

  const hasZeroLimit = attemptTrace.some((t) => t.kind === 'zero_limit');
  if (
    hasZeroLimit &&
    attemptTrace.every((t) => t.kind === 'zero_limit' || t.kind === 'not_found')
  ) {
    return new GeminiApiError(
      `Google báo model bị giới hạn limit: 0 hoặc chưa mở trên ${
        realKeyCount > 1 ? `${realKeyCount} Key` : 'Key này'
      }. Lỗi gốc từ Google: ${traceSummary}`,
      Number.isFinite(lastTrace.detail.httpStatus) ? lastTrace.detail.httpStatus : 429,
      'GEMINI_MODEL_QUOTA_ZERO'
    );
  }

  if (attemptTrace.every((t) => t.kind === 'overload')) {
    return new GeminiApiError(
      `Máy chủ Google Gemini đang quá tải trên ${
        realKeyCount > 1 ? `cả ${realKeyCount} Key` : 'Key này'
      }. Lỗi gốc từ Google: ${traceSummary}`,
      503,
      'GEMINI_OVERLOADED'
    );
  }

  if (attemptTrace.every((t) => t.kind === 'rate_limit' || t.kind === 'overload')) {
    return new GeminiApiError(
      buildAllKeysExhaustedMessage(realKeyCount, true, traceSummary),
      429,
      'GEMINI_RATE_LIMIT'
    );
  }

  const codeByKind: Record<GeminiAttemptFailureKind, string> = {
    auth: 'GEMINI_AUTH_ERROR',
    zero_limit: 'GEMINI_MODEL_QUOTA_ZERO',
    per_day: 'GEMINI_RATE_LIMIT',
    rate_limit: 'GEMINI_RATE_LIMIT',
    overload: 'GEMINI_OVERLOADED',
    timeout: 'GEMINI_TIMEOUT',
    not_found: 'GEMINI_MODEL_NOT_FOUND',
    other: 'GEMINI_ERROR',
  };

  // Nếu chỉ là lỗi zero_limit/not_found ở model dự phòng cuối sau khi model chính đã gặp overload/rate_limit/timeout, ưu tiên giữ đúng loại lỗi tạm thời để UI/client tự retry thay vì báo lầm GEMINI_MODEL_QUOTA_ZERO
  const preferredTransientTrace =
    lastTrace.kind === 'zero_limit' || lastTrace.kind === 'not_found'
      ? [...attemptTrace]
          .reverse()
          .find(
            (t) => t.kind === 'overload' || t.kind === 'rate_limit' || t.kind === 'timeout'
          )
      : undefined;
  const effectiveTrace = preferredTransientTrace || lastTrace;

  const resolvedStatus = Number.isFinite(effectiveTrace.detail.httpStatus)
    ? effectiveTrace.detail.httpStatus
    : effectiveTrace.kind === 'timeout'
    ? 504
    : effectiveTrace.kind === 'overload'
    ? 503
    : effectiveTrace.kind === 'not_found'
    ? 404
    : effectiveTrace.kind === 'rate_limit'
    ? 429
    : 500;

  return new GeminiApiError(
    `Đã thử ${realKeyCount} Key nhưng Google trả lỗi (${codeByKind[effectiveTrace.kind]}). Lỗi gốc từ Google: ${traceSummary}`,
    resolvedStatus,
    codeByKind[effectiveTrace.kind]
  );
}

function selectActiveKeysForRequest(
  teacherId: string | undefined,
  allKeys: string[],
  bypassRateLimitCooldown = false
): string[] {
  if (allKeys.length === 0) {
    throw new GeminiApiError(
      'Tài khoản giáo viên chưa lưu Google Gemini API Key cá nhân. Vui lòng bấm "Cài đặt API Key" để dán mã AIzaSy... hoặc AQ.... miễn phí.',
      400,
      'MISSING_TEACHER_GEMINI_KEY'
    );
  }
  if (bypassRateLimitCooldown) {
    clearTransientRateLimitCooldowns(allKeys);
  }
  const { orderedActiveKeys, cooldownEntries } = selectOrderedKeysRoundRobin(
    teacherId || ROOT_TEACHER_ID,
    allKeys
  );
  if (orderedActiveKeys.length === 0) {
    const detailsText = cooldownEntries
      .map(
        (c, idx) =>
          `Key #${idx + 1} (${maskGeminiApiKey(c.key) || '•••'}): ${
            c.entry.lastErrorDetail || c.entry.statusLabel
          }`
      )
      .join(' | ');
    const allAuth =
      cooldownEntries.length > 0 &&
      cooldownEntries.every((c) => c.entry.reason === 'auth');
    if (allAuth) {
      throw new GeminiApiError(
        `Tất cả ${allKeys.length} API Key đều đang bị lỗi xác thực/quyền truy cập. Lỗi gốc từ Google: ${detailsText}`,
        401,
        'GEMINI_AUTH_ERROR'
      );
    }
    const perMinuteOnly =
      cooldownEntries.length > 0 &&
      cooldownEntries.every(
        (c) => c.entry.reason === 'per_minute' || c.entry.reason === 'overload'
      );
    throw new GeminiApiError(
      buildAllKeysExhaustedMessage(allKeys.length, perMinuteOnly, detailsText),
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
  bypassRateLimitCooldown?: boolean;
  parts: Part[];
  systemInstruction: string;
  responseSchema?: Schema;
  temperature?: number;
  maxOutputTokens?: number;
  modelChain?: readonly GeminiModelCandidate[];
  firstChunkTimeoutMs?: number;
  attemptTimeoutMs?: number;
  totalBudgetMs?: number;
  overloadRetryDelayMs?: number;
  preferredModel?: string;
  avoidModels?: string[];
  skipAutoDiscovery?: boolean;
  strictChainOnly?: boolean;
  keyOffset?: number;
  onModelFailures?: (failures: Array<{ model: string; kind: string }>) => void;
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
    orderedActiveKeys = selectActiveKeysForRequest(
      params.teacherId,
      allKeys,
      Boolean(params.bypassRateLimitCooldown)
    );
  } else if (params.ai) {
    orderedActiveKeys = [DIRECT_AI_CLIENT_SENTINEL];
    allKeys = [DIRECT_AI_CLIENT_SENTINEL];
  } else {
    const resolved = await resolveTeacherApiKeyPool({ allowSystemKeyFallback: true });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(
      undefined,
      allKeys,
      Boolean(params.bypassRateLimitCooldown)
    );
  }

  if (
    typeof params.keyOffset === 'number' &&
    Number.isFinite(params.keyOffset) &&
    params.keyOffset > 0 &&
    orderedActiveKeys.length > 1
  ) {
    const shift = Math.floor(params.keyOffset) % orderedActiveKeys.length;
    if (shift > 0) {
      orderedActiveKeys = [
        ...orderedActiveKeys.slice(shift),
        ...orderedActiveKeys.slice(0, shift),
      ];
    }
  }

  let lastError: unknown = null;
  let stopModelChain = false;
  const attemptTrace: GeminiAttemptTrace[] = [];
  const authFailedKeys = new Set<string>();
  const keyModelSkipSet = new Set<string>();
  const baseModels: readonly GeminiModelCandidate[] = params.modelChain?.length
    ? params.modelChain
    : GEMINI_FREE_MODEL_CHAIN;
  const inferredTaskMode: GeminiTaskMode = baseModels.some((m) =>
    (typeof m === 'string' ? m : m.model).toLowerCase().includes('pro')
  )
    ? 'deep'
    : 'fast';

  const { models: discoveredModels, discoveredByKey } = await discoverModelsAcrossKeys(
    orderedActiveKeys,
    baseModels,
    inferredTaskMode,
    params.skipAutoDiscovery,
    params.strictChainOnly
  );
  const models = reorderModelChainWithHints(
    discoveredModels,
    params.preferredModel,
    params.avoidModels
  );

  const totalBudgetMs = params.totalBudgetMs ?? 45_000;
  const deadlineAt = Date.now() + totalBudgetMs;
  const firstChunkLimit = Math.min(22_000, Math.max(8_000, params.firstChunkTimeoutMs ?? 9_000));
  let lastTruncatedFallback: {
    data: T;
    modelUsed: string;
    rawLength: number;
  } | null = null;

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
        : typeof thinkingBudget === 'number' && thinkingBudget >= 0
        ? { thinkingBudget }
        : undefined
      : undefined;
    const isLastModel = i === models.length - 1;
    const remainingModelsAfter = Math.max(0, models.length - 1 - i);
    // Chỉ giữ ngân sách cho model dự phòng ở 2 lượt đầu (2.5-flash / 2.5-flash-lite); khi đã vào flash-lite-latest dùng toàn bộ thời gian còn lại
    const reserveForBackupModels =
      !isLastModel && i < 2
        ? Math.min(12_000, Math.floor(totalBudgetMs * 0.3), remainingModelsAfter * 6_000)
        : 0;

    const hasRemainingAlternativeAfter = models.slice(i + 1).some((laterCand) => {
      const laterName = typeof laterCand === 'string' ? laterCand : laterCand.model;
      return orderedActiveKeys.some(
        (ak) =>
          !authFailedKeys.has(ak) &&
          !keyModelSkipSet.has(`${ak}::${laterName}`) &&
          (ak === DIRECT_AI_CLIENT_SENTINEL || !getActiveKeyModelCooldown(ak, laterName))
      );
    });

    const candidateKeys = orderedActiveKeys.filter((k) => {
      if (authFailedKeys.has(k)) return false;
      if (keyModelSkipSet.has(`${k}::${model}`)) return false;
      if (k !== DIRECT_AI_CLIENT_SENTINEL && isKeyModelDeprecated(k, model)) return false;
      if (
        k !== DIRECT_AI_CLIENT_SENTINEL &&
        hasRemainingAlternativeAfter &&
        getActiveKeyModelCooldown(k, model)
      ) {
        return false;
      }
      const keyDiscovered = discoveredByKey.get(k);
      if (keyDiscovered && keyDiscovered.length > 0 && !keyDiscovered.includes(model)) {
        return false;
      }
      return true;
    });
    if (candidateKeys.length === 0) continue;

    let nonFallbackableCount = 0;
    let consecutiveTimeoutsOnModel = 0;
    let consecutiveOverloadsOnModel = 0;
    let consecutiveNotFoundOnModel = 0;
    const hasInlineMedia = cleanParts.some((p) => 'inlineData' in p);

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

      if (!isLastModel && remainingMs <= reserveForBackupModels + 2_000 && kIdx > 0) {
        break;
      }

      const usableBudgetForAttempt =
        !isLastModel && remainingMs > reserveForBackupModels + 4_000
          ? remainingMs - reserveForBackupModels
          : remainingMs;
      const attemptCapLimit = Math.min(params.attemptTimeoutMs ?? 16_000, 20_000);
      const singleKeyMinBudget = Math.min(
        attemptCapLimit,
        hasInlineMedia ? 13_000 : 10_000
      );
      const singleKeyBudgetCap = !isLastKey
        ? Math.min(
            attemptCapLimit,
            Math.max(singleKeyMinBudget, Math.floor(usableBudgetForAttempt * 0.6))
          )
        : params.attemptTimeoutMs
        ? Math.min(usableBudgetForAttempt, params.attemptTimeoutMs)
        : Math.min(usableBudgetForAttempt, 18_000);
      const overallMs = Math.max(Math.min(usableBudgetForAttempt, singleKeyBudgetCap), 2500);
      // Google Gemini API từ chối HTTP 400 nếu X-Server-Timeout / httpOptions.timeout < 10s
      const serverHttpTimeoutMs = Math.max(overallMs, 10_500);
      const controller = new AbortController();
      let rejectAbort: ((reason?: unknown) => void) | null = null;
      const abortPromise = new Promise<never>((_, reject) => {
        rejectAbort = reject;
      });
      abortPromise.catch(() => {});
      const onAbort = () => {
        const reason =
          controller.signal.reason instanceof Error
            ? controller.signal.reason
            : new Error(String(controller.signal.reason || `Aborted on ${model}`));
        rejectAbort?.(reason);
      };
      controller.signal.addEventListener('abort', onAbort, { once: true });

      const overallTimer = setTimeout(
        () => controller.abort(new Error(`Timeout after ${overallMs}ms`)),
        overallMs
      );
      const effectiveFirstChunkLimit = Math.min(
        firstChunkLimit,
        attemptCapLimit,
        Math.max(Math.min(8_000, overallMs), Math.floor(overallMs * 0.9))
      );
      let firstChunkTimer: ReturnType<typeof setTimeout> | null = setTimeout(
        () => controller.abort(new Error(`First chunk timeout on ${model}`)),
        Math.min(overallMs, effectiveFirstChunkLimit)
      );

      const clearTimers = () => {
        clearTimeout(overallTimer);
        if (firstChunkTimer) {
          clearTimeout(firstChunkTimer);
          firstChunkTimer = null;
        }
        controller.signal.removeEventListener('abort', onAbort);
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
            timeout: serverHttpTimeoutMs,
            retryOptions: { attempts: 1 },
          },
        };

        let rawText = '';
        let usedStream = false;
        const streamedChunks: string[] = [];

        if (typeof aiClient.models.generateContentStream === 'function') {
          usedStream = true;
          try {
            const readStream = async () => {
              const stream = await aiClient.models.generateContentStream({
                model,
                contents: [{ role: 'user', parts: cleanParts }],
                config: requestConfig,
              });
              for await (const chunk of stream) {
                if (controller.signal.aborted) {
                  throw controller.signal.reason || new Error(`Aborted stream on ${model}`);
                }
                if (firstChunkTimer) {
                  clearTimeout(firstChunkTimer);
                  firstChunkTimer = null;
                }
                if (chunk?.text) {
                  streamedChunks.push(chunk.text);
                }
              }
            };
            await Promise.race([readStream(), abortPromise]);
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
              // Hủy timer của lượt stream vừa lỗi để lượt fallback unary có trọn ngân sách an toàn riêng
              clearTimers();
              let recovered = false;
              const unaryWaitMs = Math.min(14_000, Math.max(5_000, deadlineAt - Date.now() - 300));
              if (
                deadlineAt - Date.now() > 3_000 &&
                typeof aiClient.models.generateContent === 'function'
              ) {
                const unaryController = new AbortController();
                const unaryTimer = setTimeout(
                  () => unaryController.abort(new Error(`Unary fallback timeout after ${unaryWaitMs}ms`)),
                  unaryWaitMs
                );
                let rejectUnaryAbort: ((reason?: unknown) => void) | null = null;
                const unaryAbortPromise = new Promise<never>((_, reject) => {
                  rejectUnaryAbort = reject;
                });
                unaryAbortPromise.catch(() => {});
                unaryController.signal.addEventListener(
                  'abort',
                  () => rejectUnaryAbort?.(unaryController.signal.reason),
                  { once: true }
                );
                try {
                  const unaryResp = await Promise.race([
                    aiClient.models.generateContent({
                      model,
                      contents: [{ role: 'user', parts: cleanParts }],
                      config: {
                        ...requestConfig,
                        abortSignal: unaryController.signal,
                        httpOptions: {
                          timeout: Math.max(unaryWaitMs, 10_500),
                          retryOptions: { attempts: 1 },
                        },
                      },
                    }),
                    unaryAbortPromise,
                  ]);
                  rawText = unaryResp.text || '';
                  usedStream = false;
                  recovered = Boolean(rawText);
                } catch {
                  // Tiếp tục cứu phần stream đã nhận nếu có
                } finally {
                  clearTimeout(unaryTimer);
                }
              }

              const trimmedPartial = partialStreamText.trim();
              if (!recovered && trimmedPartial.length > 160) {
                try {
                  const salvaged = tryParseJsonCandidate<T>(trimmedPartial) || tryParseJsonCandidate<T>(repairTruncatedJson(trimmedPartial));
                  if (salvaged) {
                    rawText = trimmedPartial;
                    recovered = true;
                  }
                } catch {
                  // Bỏ qua nếu không cứu được JSON
                }
              }

              if (!recovered) {
                throw streamErr;
              }
            } else {
              throw streamErr;
            }
          }
        } else {
          const response = await Promise.race([
            aiClient.models.generateContent({
              model,
              contents: [{ role: 'user', parts: cleanParts }],
              config: requestConfig,
            }),
            abortPromise,
          ]);
          rawText = response.text || '';
        }

        if (!rawText) {
          throw new Error(`Model ${model} returned empty response text.`);
        }

        let parsedMeta = safeParseJsonWithMeta<T>(rawText);
        // Nếu JSON bị cắt cụt giữa chừng khi stream (phải repair ngoặc đóng), thử gọi unary với maxOutputTokens lớn hơn trước khi chốt
        if (
          parsedMeta.wasTruncatedRepair &&
          usedStream &&
          deadlineAt - Date.now() > 4_500 &&
          typeof aiClient.models.generateContent === 'function'
        ) {
          try {
            const unaryResp = await Promise.race([
              aiClient.models.generateContent({
                model,
                contents: [{ role: 'user', parts: cleanParts }],
                config: {
                  ...requestConfig,
                  maxOutputTokens: Math.max(Number(requestConfig.maxOutputTokens || 16_384), 32_768),
                },
              }),
              abortPromise,
            ]);
            const unaryText = unaryResp.text || '';
            if (unaryText) {
              const unaryMeta = safeParseJsonWithMeta<T>(unaryText);
              if (!unaryMeta.wasTruncatedRepair || unaryText.length > rawText.length) {
                parsedMeta = unaryMeta;
                rawText = unaryText;
              }
            }
          } catch {
            // Tiếp tục dùng phần sửa tốt nhất hoặc thử model/key kế tiếp
          }
        }

        const usedLabel = thinkingConfig
          ? thinkingLevel
            ? `${model} (thinking ${String(thinkingLevel).toLowerCase()})`
            : thinkingBudget && thinkingBudget > 0
            ? `${model} (thinking ${thinkingBudget})`
            : model
          : model;

        if (parsedMeta.wasTruncatedRepair) {
          if (!lastTruncatedFallback || rawText.length > lastTruncatedFallback.rawLength) {
            lastTruncatedFallback = {
              data: parsedMeta.data,
              modelUsed: usedLabel,
              rawLength: rawText.length,
            };
          }
          if ((!isLastModel || !isLastKey) && deadlineAt - Date.now() > 6_000) {
            throw new Error(
              `JSON output from ${model} appeared truncated mid-stream; retrying backup attempt.`
            );
          }
        }

        const data = parsedMeta.data;
        if (isRealKey) {
          clearKeyCooldown(currentKey);
          clearKeyModelCooldown(currentKey, model);
        }
        if (attemptTrace.length > 0 && params.onModelFailures) {
          params.onModelFailures(
            attemptTrace.map((t) => ({ model: t.model, kind: t.kind }))
          );
        }
        return { data, modelUsed: usedLabel };
      } catch (error) {
        lastError = error;
        const { kind, detail } = recordFailedAttemptCooldownAndTrace({
          attemptTrace,
          authFailedKeys,
          keyModelSkipSet,
          currentKey,
          keyIndex: kIdx,
          model,
          error,
        });
        console.warn(
          `[Gemini AI] Lỗi model ${model} (Key ${kIdx + 1}/${candidateKeys.length}, kind=${kind}):`,
          detail.displayText || extractGeminiRawErrorText(error).slice(0, 220)
        );
        if (kind === 'not_found') {
          promoteSuggestedModelInPlace(models, i, detail.rawMessage);
          consecutiveNotFoundOnModel += 1;
          if (consecutiveNotFoundOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveNotFoundOnModel = 0;
        }

        if (!shouldFallbackModel(error) && kind !== 'auth') {
          nonFallbackableCount += 1;
        }

        if (kind === 'overload') {
          consecutiveOverloadsOnModel += 1;
          if (consecutiveOverloadsOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveOverloadsOnModel = 0;
        }

        if (kind === 'timeout') {
          consecutiveTimeoutsOnModel += 1;
          // Sau 2 lượt key liên tiếp bị timeout trên cùng 1 model, chuyển ngay sang model nhanh hơn (gemini-2.5-flash-lite) thay vì đốt hết tổng thời gian
          if (consecutiveTimeoutsOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveTimeoutsOnModel = 0;
        }

        // Luôn xoay vòng sang key kế tiếp nếu còn key chưa thử trên model hiện tại
        if (!isLastKey) {
          continue;
        }

        if (kind === 'rate_limit' || kind === 'overload') {
          // Chuyển ngay lập tức sang model dự phòng (gemini-2.5-flash-lite) mà không ngủ 3.5s gây trễ & dồn nghẽn
          break;
        }

        if (nonFallbackableCount >= candidateKeys.length) {
          stopModelChain = true;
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

  if (lastTruncatedFallback) {
    return {
      data: lastTruncatedFallback.data,
      modelUsed: lastTruncatedFallback.modelUsed,
    };
  }

  reconcileFalsePerDayCooldowns(orderedActiveKeys, attemptTrace);

  throw buildMultiKeyFailureError({
    attemptTrace,
    authFailedKeys,
    orderedActiveKeys,
    allKeys,
    lastError,
    fallbackMessage: 'Không thể nhận phản hồi từ Gemini AI. Vui lòng thử lại sau ít giây.',
  });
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
    bypassRateLimitCooldown?: boolean;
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
    orderedActiveKeys = selectActiveKeysForRequest(
      teacherId,
      allKeys,
      Boolean(options?.bypassRateLimitCooldown)
    );
  } else if (payload.aiClient) {
    orderedActiveKeys = [DIRECT_AI_CLIENT_SENTINEL];
    allKeys = [DIRECT_AI_CLIENT_SENTINEL];
  } else {
    const resolved = await resolveTeacherApiKeyPool({ allowSystemKeyFallback: true });
    allKeys = resolved.keys;
    orderedActiveKeys = selectActiveKeysForRequest(
      undefined,
      allKeys,
      Boolean(options?.bypassRateLimitCooldown)
    );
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
  const { models, discoveredByKey } = await discoverModelsAcrossKeys(
    orderedActiveKeys,
    baseChain,
    resolvedTaskMode,
    options?.skipAutoDiscovery
  );

  const deadlineAt = Date.now() + (payload.totalBudgetMs ?? 45_000);

  const attemptTrace: GeminiAttemptTrace[] = [];
  const authFailedKeys = new Set<string>();
  const keyModelSkipSet = new Set<string>();
  let stopSmartModelChain = false;
  let lastError: unknown = null;

  for (let i = 0; i < models.length; i += 1) {
    const candidate = models[i];
    const candidateObj = typeof candidate === 'string' ? null : candidate;
    const model = candidateObj ? candidateObj.model : (candidate as string);
    const isLastModel = i === models.length - 1;

    const hasRemainingAlternativeAfter = models.slice(i + 1).some((laterCand) => {
      const laterName = typeof laterCand === 'string' ? laterCand : laterCand.model;
      return orderedActiveKeys.some(
        (ak) =>
          !authFailedKeys.has(ak) &&
          !keyModelSkipSet.has(`${ak}::${laterName}`) &&
          (ak === DIRECT_AI_CLIENT_SENTINEL || !getActiveKeyModelCooldown(ak, laterName))
      );
    });

    const candidateKeys = orderedActiveKeys.filter((k) => {
      if (authFailedKeys.has(k)) return false;
      if (keyModelSkipSet.has(`${k}::${model}`)) return false;
      if (k !== DIRECT_AI_CLIENT_SENTINEL && isKeyModelDeprecated(k, model)) return false;
      if (
        k !== DIRECT_AI_CLIENT_SENTINEL &&
        hasRemainingAlternativeAfter &&
        getActiveKeyModelCooldown(k, model)
      ) {
        return false;
      }
      const keyDiscovered = discoveredByKey.get(k);
      if (keyDiscovered && keyDiscovered.length > 0 && !keyDiscovered.includes(model)) {
        return false;
      }
      return true;
    });
    if (candidateKeys.length === 0) continue;

    let nonFallbackableCount = 0;
    let consecutiveNotFoundOnModel = 0;
    let consecutiveTimeoutsOnModel = 0;
    let consecutiveOverloadsOnModel = 0;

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
        return Math.min(budgetLeft, 15_000);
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
              typeof candidateObj?.thinkingBudget === 'number' &&
              candidateObj.thinkingBudget >= 0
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
                  timeout: Math.max(budgetForCall, 11_500),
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
              fallbackFromDailyQuota: attemptTrace.some((t) => t.kind === 'per_day'),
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
        const { kind, detail } = recordFailedAttemptCooldownAndTrace({
          attemptTrace,
          authFailedKeys,
          keyModelSkipSet,
          currentKey,
          keyIndex: kIdx,
          model,
          error: err,
        });
        console.warn(
          `[Gemini Smart] Lỗi ${model} (Key ${kIdx + 1}/${candidateKeys.length}, kind=${kind}):`,
          detail.displayText || extractGeminiRawErrorText(err).slice(0, 240)
        );
        if (kind === 'not_found') {
          promoteSuggestedModelInPlace(models, i, detail.rawMessage);
          consecutiveNotFoundOnModel += 1;
          if (consecutiveNotFoundOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveNotFoundOnModel = 0;
        }

        if (kind === 'overload') {
          consecutiveOverloadsOnModel += 1;
          if (consecutiveOverloadsOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveOverloadsOnModel = 0;
        }

        if (kind === 'timeout') {
          consecutiveTimeoutsOnModel += 1;
          if (consecutiveTimeoutsOnModel >= 2 && !isLastModel) {
            break;
          }
        } else {
          consecutiveTimeoutsOnModel = 0;
        }

        if (!shouldFallbackModel(err) && kind !== 'auth') {
          nonFallbackableCount += 1;
        }

        // Luôn xoay sang key kế tiếp nếu vẫn còn key chưa thử trên model hiện tại (< 0.5s)
        if (!isLastKey) {
          continue;
        }

        if (kind === 'rate_limit' || kind === 'overload') {
          // Chuyển ngay sang model dự phòng (gemini-2.5-flash-lite) không chờ gây nghẽn
          break;
        }

        if (nonFallbackableCount >= candidateKeys.length) {
          stopSmartModelChain = true;
        }
        break;
      }
    }

    if (stopSmartModelChain || deadlineAt - Date.now() <= 2_500) {
      break;
    }
  }

  reconcileFalsePerDayCooldowns(orderedActiveKeys, attemptTrace);

  throw buildMultiKeyFailureError({
    attemptTrace,
    authFailedKeys,
    orderedActiveKeys,
    allKeys,
    lastError,
  });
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

const SHARED_PASSAGE_SCHEMA_FIELDS: Record<string, Schema> = {
  shared_passage_id: {
    type: Type.STRING,
    description:
      'Mã nhóm ngữ liệu nếu nhiều câu hỏi dùng chung 1 bài đọc hiểu / đoạn thơ / tư liệu (VD: "reading-1", "doc-hieu-1"). Để rỗng "" nếu câu hỏi đứng độc lập.',
  },
  shared_passage_title: {
    type: Type.STRING,
    description:
      'Tiêu đề hướng dẫn của đoạn ngữ liệu chung (VD: "Read the following passage and mark the letter A, B, C, or D..."). Để rỗng "" nếu câu độc lập.',
  },
  shared_passage: {
    type: Type.STRING,
    description:
      'Toàn văn đoạn đọc hiểu / bài thơ / tư liệu chung. CHỈ cần điền ở câu đầu tiên của nhóm (hoặc giữ giống nhau trong cùng shared_passage_id), KHÔNG lặp lại đoạn văn này trong prompt từng câu hỏi con.',
  },
};

const FIGURE_SCHEMA_FIELDS: Record<string, Schema> = {
  ...SHARED_PASSAGE_SCHEMA_FIELDS,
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
      'CHỈ DÙNG cho PDF hoặc Ảnh khi câu hỏi có hình minh họa (bảng biến thiên, bảng xét dấu, đồ thị, hình học, biểu đồ — kể cả hình vẽ tay): mảng đúng 4 số nguyên [ymin, xmin, ymax, xmax] theo thang 0–1000 của chính trang đó. KHOANH VÙNG ÔM SÁT (TIGHT BOUNDING BOX) BAO TRỌN 100% PHẦN HÌNH VẼ CỦA CHÍNH CÂU ĐÓ: đường biên ngoài cùng của hình, trọn đầu mũi tên và nhãn trục Ox/Oy/O, đầy đủ chữ số trên trục, nhãn đỉnh (S, A, B, C, H, O...), giá trị ±∞ và khung bảng biến thiên (chừa lề thoáng nhẹ quanh nét ngoài để không cắt cụt). TUYỆT ĐỐI KHÔNG bao gồm các dòng văn bản đề bài phía trên/dưới, đáp án A/B/C/D, hay chữ cái chạy dọc sát lề trái/phải của hình (bố cục Wrap Text) và KHÔNG lẹm sang câu bên cạnh. Trả [] nếu không có hình.',
  },
  figure_handwritten: {
    type: Type.BOOLEAN,
    description:
      'Đặt true CHỈ KHI hình minh họa của câu hỏi này là HÌNH VẼ TAY (nét bút mực, bút chì, bút stylus, phấn bảng run/nguệch ngoạc trên giấy viết tay hoặc phác tay vào đề) để hệ thống dựng lại thành hình chuẩn SGK. BẮT BUỘC đặt false nếu hình minh họa là hình in máy tính / đồ thị / bảng vẽ bằng phần mềm (Word, GeoGebra, TikZ...) trong đề in PDF hoặc ảnh đề in.',
  },
  exam_label: {
    type: Type.STRING,
    description:
      'CHỈ DÙNG khi tài liệu chứa NHIỀU ĐỀ liên tiếp (ĐỀ SỐ 1, ĐỀ SỐ 2..., Mã đề...): nhãn ngắn của đề chứa câu này, đúng như in trong file (VD "ĐỀ SỐ 3"). Điền cho MỌI câu. Để rỗng "" nếu file chỉ có 1 đề.',
  },
  exam_title: {
    type: Type.STRING,
    description:
      'CHỈ DÙNG khi tài liệu có nhiều đề: tiêu đề đầy đủ của đề chứa câu này (VD "ĐỀ SỐ 3 - ĐỀ ÔN TẬP KIỂM TRA HỌC KÌ I"). Để rỗng nếu file chỉ có 1 đề.',
  },
};

function buildExamSchema(includeFigures: boolean): Schema {
  const withFigures = <T extends Record<string, Schema>>(props: T) =>
    includeFigures
      ? { ...props, ...FIGURE_SCHEMA_FIELDS }
      : { ...props, ...SHARED_PASSAGE_SCHEMA_FIELDS };
  const orderWithFigures = (before: string[], after: string[]) =>
    includeFigures
      ? [
          ...before,
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          ...after,
        ]
      : [...before, 'shared_passage_id', 'shared_passage_title', 'shared_passage', ...after];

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
      subject: {
        type: Type.STRING,
        description:
          'Môn học chuẩn GDPT 2018 (VD: Toán học, Vật lý, Hóa học, Sinh học, Tin học, Ngữ văn, Tiếng Anh, Lịch sử, Địa lý, GDKT & PL).',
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
    subject: {
      type: Type.STRING,
      description:
        'Môn học chuẩn GDPT 2018 (VD: Toán học, Vật lý, Hóa học, Sinh học, Tin học, Ngữ văn, Tiếng Anh, Lịch sử, Địa lý, GDKT & PL).',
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
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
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
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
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
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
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
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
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
 * Schema JSON tốc độ cao cho Chế độ 2 (giải chọn lọc):
 * BẮT BUỘC giải chi tiết & lập Rubric cho Tự luận + giải chi tiết cho câu Vận dụng cao (VDC);
 * các câu NB/TH/VD còn lại chỉ cần đáp án đúng và để step_by_step_solution = "".
 */
export const EXAM_SELECTIVE_SOLVE_SCHEMA: Schema = {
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
      description: 'Tiêu đề đề thi trích xuất hoặc đặt chuẩn theo đề gốc.',
    },
    description: {
      type: Type.STRING,
      description: 'Mô tả ngắn gọn về đề thi (môn học, khối lớp, thời gian làm bài).',
    },
    subject: {
      type: Type.STRING,
      description:
        'Môn học chuẩn GDPT 2018 (VD: Toán học, Vật lý, Hóa học, Sinh học, Tin học, Ngữ văn, Tiếng Anh, Lịch sử, Địa lý, GDKT & PL).',
    },
    multiple_choice: {
      type: Type.ARRAY,
      description: 'Phần I: Trắc nghiệm nhiều lựa chọn A, B, C, D.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'options',
          'correct_answer',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'options',
          'correct_answer',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: {
            type: Type.STRING,
            description:
              'Trích xuất nguyên văn đề gốc (không thêm tiền tố Câu X:), công thức bọc trong $...$ hoặc $$...$$.',
          },
          cognitive_level: {
            type: Type.STRING,
            enum: ['NB', 'TH', 'VD', 'VDC'],
            description: 'Mức độ câu hỏi: NB (Nhận biết), TH (Thông hiểu), VD (Vận dụng), VDC (Vận dụng cao).',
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
          correct_answer: {
            type: Type.STRING,
            enum: ['A', 'B', 'C', 'D'],
            description: 'Chốt chính xác đáp án đúng A, B, C hoặc D.',
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'Với Trắc nghiệm nhiều lựa chọn, chỉ cần chốt chính xác correct_answer và ĐẶT chuỗi rỗng "" cho step_by_step_solution để tối ưu tốc độ.',
          },
        },
      },
    },
    true_false: {
      type: Type.ARRAY,
      description: 'Phần II: Trắc nghiệm Đúng/Sai gồm 4 ý a, b, c, d.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'statements',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'statements',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          cognitive_level: {
            type: Type.STRING,
            enum: ['NB', 'TH', 'VD', 'VDC'],
            description: 'Mức độ tổng thể của câu: đánh dấu "VDC" nếu chứa ý Vận dụng cao/phân hóa mạnh, còn lại dùng NB/TH/VD.',
          },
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
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'Với Trắc nghiệm Đúng/Sai, chỉ cần xác định chính xác is_true cho 4 ý a, b, c, d và ĐẶT chuỗi rỗng "" cho step_by_step_solution.',
          },
        },
      },
    },
    short_answer: {
      type: Type.ARRAY,
      description: 'Phần III: Trả lời ngắn.',
      items: {
        type: Type.OBJECT,
        required: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'correct_answer',
          'accepted_variants',
          'step_by_step_solution',
        ],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'correct_answer',
          'accepted_variants',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          cognitive_level: {
            type: Type.STRING,
            enum: ['NB', 'TH', 'VD', 'VDC'],
            description: 'Mức độ câu hỏi: NB, TH, VD hoặc VDC (bài toán thực tế/hình không gian/tối ưu khó).',
          },
          ...FIGURE_SCHEMA_FIELDS,
          correct_answer: {
            type: Type.STRING,
            description: 'CHỈ xuất con số duy nhất (VD: "12,5" hoặc "-3"), không kèm đơn vị.',
          },
          accepted_variants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'BẮT BUỘC giải chi tiết từng bước dẫn tới correct_answer cho MỌI câu Trả lời ngắn (cả NB, TH, VD, VDC).',
          },
        },
      },
    },
    essay: {
      type: Type.ARRAY,
      description: 'Phần IV: Tự luận (LUÔN giải trọn vẹn chi tiết & lập Rubric đầy đủ).',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt', 'cognitive_level', 'solution', 'rubric'],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'cognitive_level',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'solution',
          'rubric',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: { type: Type.STRING },
          cognitive_level: {
            type: Type.STRING,
            enum: ['NB', 'TH', 'VD', 'VDC'],
          },
          ...FIGURE_SCHEMA_FIELDS,
          solution: {
            type: Type.STRING,
            description:
              'BẮT BUỘC viết lời giải tự luận trọn vẹn chi tiết từng bước (không giải chung chung), kèm dòng kết luận **Vậy ...** in đậm ở cuối.',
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
        },
      },
    },
  },
};

/**
 * Schema JSON chuyên biệt cho Chế độ Chuyển đổi nguyên bản PDF/Ảnh -> Word (KHÔNG giải câu hỏi):
 * dồn toàn bộ năng lực vào bảo toàn 100% văn bản, công thức LaTeX, bảng biểu và tọa độ figure_bbox chuẩn xác.
 */
export const EXAM_PURE_CONVERT_SCHEMA: Schema = {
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
      description: 'Tiêu đề tài liệu / đề thi trích xuất chính xác từ file gốc.',
    },
    description: {
      type: Type.STRING,
      description: 'Mô tả ngắn trích xuất đúng từ đầu file (môn học, lớp, thời gian làm bài nếu có).',
    },
    subject: {
      type: Type.STRING,
      description:
        'Môn học chuẩn GDPT 2018 (VD: Toán học, Vật lý, Hóa học, Sinh học, Tin học, Ngữ văn, Tiếng Anh, Lịch sử, Địa lý, GDKT & PL).',
    },
    part_headings: {
      type: Type.OBJECT,
      description: 'Giữ nguyên nguyên văn tiêu đề các phần từ file gốc nếu có.',
      properties: {
        multiple_choice: { type: Type.STRING },
        true_false: { type: Type.STRING },
        short_answer: { type: Type.STRING },
        essay: { type: Type.STRING },
      },
    },
    multiple_choice: {
      type: Type.ARRAY,
      description: 'Phần I: Danh sách câu hỏi trắc nghiệm nhiều lựa chọn A, B, C, D.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt', 'options'],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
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
              'Trích xuất nguyên văn 100% nội dung câu hỏi từ file gốc (không thêm tiền tố Câu X:), giữ nguyên công thức LaTeX $...$ / $$...$$ và bảng biểu.',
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
              'Đặt "file" nếu trong file gốc có sẵn đáp án hoặc lời giải chi tiết; "missing" nếu không có.',
          },
          correct_answer: {
            type: Type.STRING,
            enum: ['A', 'B', 'C', 'D', 'MISSING'],
            description:
              'CHỈ điền A/B/C/D nếu file gốc đã đánh dấu sẵn hoặc có sẵn đáp án/lời giải trong trang; tuyệt đối KHÔNG tự giải -> để "MISSING".',
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'CHỈ trích giữ nguyên văn lời giải chi tiết nếu file gốc có in sẵn; tuyệt đối KHÔNG tự viết lời giải mới -> để "".',
          },
        },
      },
    },
    true_false: {
      type: Type.ARRAY,
      description: 'Phần II: Danh sách câu hỏi Đúng/Sai gồm các ý a, b, c, d.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt', 'statements'],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'statements',
          'answer_source',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: {
            type: Type.STRING,
            description:
              'Trích xuất nguyên văn 100% phần dẫn & nội dung trước/sau hình của câu Đúng/Sai.',
          },
          ...FIGURE_SCHEMA_FIELDS,
          statements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text'],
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
              'Đặt "file" nếu trong file gốc có sẵn đáp án hoặc lời giải chi tiết cho câu này.',
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'CHỈ trích giữ nguyên văn lời giải chi tiết từng ý nếu file gốc có in sẵn; KHÔNG tự giải -> để "".',
          },
        },
      },
    },
    short_answer: {
      type: Type.ARRAY,
      description: 'Phần III: Danh sách câu hỏi Trả lời ngắn.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt'],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'answer_source',
          'correct_answer',
          'accepted_variants',
          'step_by_step_solution',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: {
            type: Type.STRING,
            description: 'Trích xuất nguyên văn 100% câu hỏi (không thêm dòng Đáp số: ....).',
          },
          ...FIGURE_SCHEMA_FIELDS,
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
          },
          correct_answer: {
            type: Type.STRING,
            description: 'CHỈ điền nếu file gốc ghi sẵn đáp số; tuyệt đối KHÔNG tự giải -> để "".',
          },
          accepted_variants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          step_by_step_solution: {
            type: Type.STRING,
            description:
              'CHỈ trích giữ nguyên văn lời giải chi tiết nếu file gốc có in sẵn; KHÔNG tự giải -> để "".',
          },
        },
      },
    },
    essay: {
      type: Type.ARRAY,
      description: 'Phần IV: Danh sách câu hỏi Tự luận / Bài tập tự luận.',
      items: {
        type: Type.OBJECT,
        required: ['question_number', 'points', 'prompt'],
        propertyOrdering: [
          'question_number',
          'points',
          'prompt',
          'shared_passage_id',
          'shared_passage_title',
          'shared_passage',
          'source_image_ref',
          'figure_page',
          'figure_bbox',
          'figure_handwritten',
          'exam_label',
          'exam_title',
          'answer_source',
          'solution',
          'rubric',
        ],
        properties: {
          question_number: { type: Type.INTEGER },
          points: { type: Type.NUMBER },
          prompt: {
            type: Type.STRING,
            description: 'Trích xuất nguyên văn 100% toàn bộ câu hỏi & ý a), b), c) từ file gốc.',
          },
          ...FIGURE_SCHEMA_FIELDS,
          answer_source: {
            type: Type.STRING,
            enum: ['file', 'missing'],
          },
          solution: {
            type: Type.STRING,
            description: 'CHỈ trích giữ nguyên văn lời giải nếu file gốc có in sẵn; tuyệt đối KHÔNG tự giải -> để "".',
          },
          rubric: {
            type: Type.ARRAY,
            description: 'Biểu điểm chấm trích từ file gốc nếu có; để [] nếu file gốc không in biểu điểm.',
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
 * Schema JSON linh hoạt theo mô tả tùy chỉnh sau khi tải file lên:
 * cho phép để trống step_by_step_solution / solution / rubric ở các câu mà giáo viên không yêu cầu giải chi tiết.
 */
function buildCustomSolveSchema(): Schema {
  const clone = JSON.parse(JSON.stringify(EXAM_SELECTIVE_SOLVE_SCHEMA)) as Schema;
  const props = clone.properties as Record<string, Schema> | undefined;
  const mcStep = props?.multiple_choice?.items?.properties?.step_by_step_solution;
  if (mcStep) {
    mcStep.description =
      'CHỈ viết lời giải chi tiết từng bước nếu câu này thuộc phạm vi được yêu cầu trong [YÊU CẦU RIÊNG CỦA GIÁO VIÊN]; ngược lại BẮT BUỘC để chuỗi rỗng "".';
  }
  const tfStep = props?.true_false?.items?.properties?.step_by_step_solution;
  if (tfStep) {
    tfStep.description =
      'CHỈ viết lời giải chi tiết nếu phần Đúng/Sai (hoặc mức độ câu này) được yêu cầu giải chi tiết trong [YÊU CẦU RIÊNG CỦA GIÁO VIÊN]; ngược lại BẮT BUỘC để chuỗi rỗng "".';
  }
  const saStep = props?.short_answer?.items?.properties?.step_by_step_solution;
  if (saStep) {
    saStep.description =
      'CHỈ viết lời giải chi tiết nếu phần Trả lời ngắn (hoặc mức độ câu này) được yêu cầu giải chi tiết trong [YÊU CẦU RIÊNG CỦA GIÁO VIÊN]; ngược lại BẮT BUỘC để chuỗi rỗng "".';
  }
  const esItem = props?.essay?.items;
  if (esItem?.properties?.solution) {
    esItem.properties.solution.description =
      'Viết lời giải tự luận chi tiết nếu được yêu cầu (hoặc file có sẵn); nếu giáo viên yêu cầu không cần giải thì để "".';
  }
  if (esItem?.properties?.rubric) {
    esItem.properties.rubric.description =
      'Thang điểm chấm từng bước nếu giải tự luận; để [] nếu giáo viên không yêu cầu giải tự luận.';
  }
  return clone;
}

export const EXAM_CUSTOM_SOLVE_SCHEMA: Schema = buildCustomSolveSchema();

export function analyzeCustomSolveInstruction(rawInstruction?: string): {
  trimmed: string;
  hasCustomSolveRule: boolean;
  explicitNoSolveOnly: boolean;
  requestsDrawMissingFigures: boolean;
} {
  const trimmed = (rawInstruction || '').trim().slice(0, 1500);
  if (!trimmed) {
    return {
      trimmed: '',
      hasCustomSolveRule: false,
      explicitNoSolveOnly: false,
      requestsDrawMissingFigures: false,
    };
  }
  const withoutNegatedSolveClauses = trimmed.replace(
    /(?:không|chẳng|đừng|khỏi|tránh)(?:\s+(?:cần|phải|tự\s*ý))?\s+(?:tạo|giải(?:\s*lại|\s*chi\s*tiết)?|sửa|đổi|thay\s*đổi)[^.;!\n]*/gi,
    ' '
  );
  const hasCustomSolveRule =
    /(?:giải|lời\s*giải|đáp\s*án|trắc\s*nghiệm|đúng\s*[\/,\s-]*sai|trả\s*lời\s*ngắn|tự\s*luận|\btn\b|\btln\b|\btl\b|\bnb\b|\bth\b|\bvd\b|\bvdc\b|vận\s*dụng|nhận\s*biết|thông\s*hiểu|chi\s*tiết)/i.test(
      withoutNegatedSolveClauses
    );
  const hasNegateSolveOrExtractOnly =
    /(?:không\s*(?:cần\s*)?giải|bỏ\s*lời\s*giải|chỉ\s*(?:bóc|trích(?:\s*xuất)?))/i.test(trimmed);
  const explicitNoSolveOnly =
    hasNegateSolveOrExtractOnly &&
    !/\b(?:giải|lập\s*rubric)\b/i.test(withoutNegatedSolveClauses);
  const requestsDrawMissingFigures = hasVisualIllustrationRequest(trimmed);
  return {
    trimmed,
    hasCustomSolveRule,
    explicitNoSolveOnly,
    requestsDrawMissingFigures,
  };
}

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

    // Các escape dễ bị trùng với lệnh LaTeX: \f (frac, forall), \t (text, times, tan, theta, to, tau),
    // \b (beta, begin, binom, bar), \r (rightarrow, rightleftharpoons, rho, rangle), \n (neq, nabla, not, nu)
    const rest = raw.slice(i + 1);
    const isLatexFormFeed =
      next === 'f' && /^(?:frac|forall|floor|fbox|flat|frown)(?![a-z])/i.test(rest);
    const isLatexTab =
      next === 't' &&
      /^(?:text|times|tan|tanh|theta|vartheta|to|triangle|triangledown|triangleq|tau|top|tilde)(?![a-z])/.test(
        rest
      );
    const isLatexBackspace =
      next === 'b' &&
      /^(?:beta|begin|binom|bar|big|bmod|bullet|bot|bowtie|bmatrix)(?![a-z])/.test(rest);
    const isLatexCarriage =
      next === 'r' &&
      /^(?:rightarrow|rightleftharpoons|rightleftarrows|Rightarrow|right|rho|rangle|rceil|rfloor|rm)(?![a-z])/.test(
        rest
      );
    const isLatexNewline =
      next === 'n' &&
      /^(?:neq|ne|nabla|not|notin|nexists|nu|natural|ni|nparallel|newline|normalsize)(?![a-z])/.test(
        rest
      );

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
 * Khôi phục nếu JSON.parse đã lỡ chuyển \frac -> \x0crac, \text -> \x09ext, \beta -> \x08eta, \rightarrow -> \r + ightarrow...
 */
function restoreAccidentalControlChars(text: string): string {
  return restoreLatexControlCharsInText(text);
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

export function safeParseJsonWithMeta<T>(rawText: string): {
  data: T;
  wasTruncatedRepair: boolean;
} {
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
    return {
      data: sanitizeDeepStrings(direct),
      wasTruncatedRepair: false,
    };
  }

  const repairedJson = repairTruncatedJson(fromStart);
  const repaired = tryParseJsonCandidate<T>(repairedJson);
  if (repaired !== null) {
    return {
      data: sanitizeDeepStrings(repaired),
      wasTruncatedRepair: true,
    };
  }

  throw new GeminiApiError(
    'Dữ liệu AI trả về không phải JSON hợp lệ sau khi làm sạch. Vui lòng thử phân tích lại.',
    502
  );
}

export function safeParseJson<T>(rawText: string): T {
  return safeParseJsonWithMeta<T>(rawText).data;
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

  if (
    /<svg\b/i.test(cleaned) &&
    !/<\/svg>/i.test(cleaned) &&
    /<(?:path|line|rect|circle|ellipse|polygon|polyline)\b/i.test(cleaned)
  ) {
    cleaned = `${cleaned}</svg>`;
  }

  const match = cleaned.match(/<svg\b[\s\S]*<\/svg>/i);
  if (!match) return undefined;

  cleaned = match[0]
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '');

  cleaned = normalizeSvgDimensionsAndViewport(
    normalizeSvgXmlEntities(polishGeneratedSvgForSgk(cleaned))
  );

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

export function normalizeParsedExam(
  raw: ParsedExamData,
  fallbackTitle?: string,
  explicitSubject?: string,
  options?: { preserveOriginalBlankRubric?: boolean }
): ParsedExamData {
  const resolvedSubject = normalizeExamSubject(
    explicitSubject || raw?.subject,
    `${raw?.title || ''} ${raw?.description || ''} ${fallbackTitle || ''}`
  );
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
      geometry_figure?: unknown;
      figure_handwritten?: unknown;
      figure_original_url?: unknown;
      cognitive_level?: unknown;
      shared_passage_id?: unknown;
      shared_passage_title?: unknown;
      shared_passage?: unknown;
      source_image_ref?: unknown;
      figure_page?: unknown;
      figure_bbox?: unknown;
      exam_label?: unknown;
      exam_title?: unknown;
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
    const figure_original_url = normalizeOptionalString(q.figure_original_url);
    const shared_passage_id = normalizeOptionalString(q.shared_passage_id);
    const shared_passage_title = normalizeOptionalString(q.shared_passage_title);
    const rawSharedPassage = normalizeOptionalString(q.shared_passage);
    const shared_passage = rawSharedPassage
      ? normalizeQuestionContent(rawSharedPassage).trim()
      : undefined;
    const source_image_ref = normalizeOptionalString(q.source_image_ref);
    const parsedPage = Number(q.figure_page);
    const figure_page =
      Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.trunc(parsedPage) : undefined;
    const rawBbox = normalizeBboxArray(q.figure_bbox);
    const figure_handwritten = Boolean(q.figure_handwritten);
    const exam_label = normalizeOptionalString(q.exam_label)?.slice(0, 80);
    const exam_title = normalizeOptionalString(q.exam_title)?.slice(0, 200);

    // Đề in sẵn PDF/ảnh/Word (có rawBbox hoặc source_image_ref và figure_handwritten=false):
    // giữ nguyên 100% ảnh gốc từ tài liệu, tuyệt đối không ghi đè bằng hình AI.
    const isPrintedOriginalFigure = !figure_handwritten && Boolean(rawBbox || source_image_ref);

    let variation_table = isPrintedOriginalFigure
      ? undefined
      : normalizeVariationTableData(q.variation_table);
    let function_graph = isPrintedOriginalFigure
      ? undefined
      : normalizeFunctionGraphData(q.function_graph);
    const geometry_figure = isPrintedOriginalFigure
      ? undefined
      : normalizeGeometryFigureData(q.geometry_figure);
    const rawSvg = isPrintedOriginalFigure ? undefined : sanitizeSvgMarkup(q.figure_svg ?? q.svg_code);

    let figure_svg = isPrintedOriginalFigure
      ? undefined
      : (variation_table ? renderVariationTableSvg(variation_table) : '') ||
        (function_graph ? renderFunctionGraphSvg(function_graph) : '') ||
        (geometry_figure ? renderGeometryFigureSvg(geometry_figure) : '') ||
        rawSvg ||
        undefined;

    // Auto-Fallback Parser: chỉ dựng đồ thị dự phòng từ công thức khi không phải hình in gốc từ file
    if (!isPrintedOriginalFigure && !figure_svg && !figure_url && !variation_table && !function_graph) {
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
        ...(figure_original_url ? { figure_original_url } : {}),
        ...(figure_handwritten ? { figure_handwritten: true } : {}),
        ...(figure_svg ? { figure_svg } : {}),
        ...(variation_table ? { variation_table } : {}),
        ...(function_graph ? { function_graph } : {}),
        ...(cognitive_level ? { cognitive_level } : {}),
        ...(shared_passage_id ? { shared_passage_id } : {}),
        ...(shared_passage_title ? { shared_passage_title } : {}),
        ...(shared_passage ? { shared_passage } : {}),
        ...(source_image_ref ? { source_image_ref } : {}),
        ...(figure_page && figure_bbox ? { figure_page } : {}),
        ...(figure_bbox ? { figure_bbox } : {}),
        ...(exam_label ? { exam_label } : {}),
        ...(exam_title ? { exam_title } : {}),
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
          : options?.preserveOriginalBlankRubric
          ? []
          : [{ step: 'Bước 1', description: 'Trình bày lời giải đúng và đủ', points }],
      ...(answerSource ? { answer_source: answerSource } : {}),
    };
  });

  return {
    title: (raw.title || fallbackTitle || `Đề kiểm tra môn ${resolvedSubject}`).trim(),
    description: (raw.description || '').trim(),
    subject: resolvedSubject,
    ...(raw.part_headings && typeof raw.part_headings === 'object'
      ? { part_headings: raw.part_headings }
      : {}),
    multiple_choice,
    true_false,
    short_answer,
    essay,
  };
}

export const EXPLICIT_SOLUTION_AND_VERIFICATION_RULES = `QUY TẮC BẮT BUỘC VỀ LỜI GIẢI TƯỜNG MINH & KIỂM CHỨNG ĐÁP ÁN (CẤM GIẢI CHUNG CHUNG):
1. ĐỌC KỸ GIẢ THIẾT, ĐIỀU KIỆN, ĐƠN VỊ, LÀM TRÒN & DỮ KIỆN HÌNH/BẢNG:
   - Trước khi đặt bút giải, đọc đủ toàn bộ giả thiết, điều kiện xác định (ĐKXĐ, nghiệm biên, dấu "="), quy đổi đúng đơn vị đo (độ vs radian, %, m vs cm...), quy tắc làm tròn (chỉ làm tròn DUY NHẤT ở kết quả cuối cùng) và đối chiếu kỹ dữ kiện trên hình vẽ/đồ thị/bảng biến thiên/bảng số liệu.
   - Tuyệt đối KHÔNG viết né tránh làm tắt ("Giải phương trình trên ta được...", "Tương tự ta tìm được...", "Dễ thấy...") mà bỏ qua phép biến đổi trung gian hoặc không tính ra giá trị cuối.
   - BẮT BUỘC trình bày tường minh: điều kiện xác định, công thức áp dụng, từng bước biến đổi đại số/hình học, dấu bằng ("=") xảy ra khi nào và tính ra GIÁ TRỊ CỤ THỂ CUỐI CÙNG.
2. KIỂM TRA NGƯỢC BẰNG THAY SỐ (BACK-SUBSTITUTION CHECK):
   - Trước khi chốt đáp án cuối cùng, BẮT BUỘC thay ngược nghiệm/giá trị tham số/đáp số vừa tìm được trở lại giả thiết ban đầu (hoặc rà soát lại mọi bước tính/biến đổi) ngay trong trường "verification_check" để kiểm chứng 100% tính đúng đắn trước khi chốt "correct_answer".
3. ĐỊNH DẠNG CHỐT ĐÁP ÁN CHUẨN:
   - Phần I (Trắc nghiệm 4 lựa chọn): "correct_answer" CHỈ ghi đúng 1 ký tự A, B, C hoặc D khớp tuyệt đối với kết quả vừa tính; cuối "explanation" chốt gọn rõ phương án (VD: "Chọn B.").
   - Phần II (Đúng/Sai): "explanation" PHẢI chốt rõ từng ý "a) Đúng" / "a) Sai", "b) Đúng" / "b) Sai", "c) Đúng" / "c) Sai", "d) Đúng" / "d) Sai" kèm căn cứ/giá trị ngắn gọn, khớp tuyệt đối với trường is_true.
   - Phần III (Trả lời ngắn - TLN): BẮT BUỘC trình bày lời giải chi tiết từng bước; "correct_answer" CHỈ xuất ra CON SỐ CỤ THỂ DUY NHẤT (VD: "12,5" hoặc "-3"), tuyệt đối KHÔNG kèm đơn vị, tên biến hay lời giải thích; kèm dạng viết số tương đương trong "accepted_variants".
   - Phần IV (Tự luận / HSG): Giải chi tiết từng bước, chia rõ từng ý nhỏ kèm thang điểm tới 0.25 điểm trong "rubric" (tổng điểm các bước bằng đúng points) và có dòng kết luận "**Vậy ...**" in đậm ở cuối "solution".`;

export const CONCISE_MATRIX_SOLUTION_RULES = `QUY TẮC TỐI ƯU ĐỘ DÀI LỜI GIẢI & KIỂM CHỨNG ĐÁP ÁN (BẮT BUỘC ĐỂ KHÔNG CẮT NGANG TOKEN):
1. ĐỌC ĐỦ GIẢ THIẾT — KIỂM CHỨNG NGƯỢC NGẮN GỌN:
   - Rà soát ĐKXĐ, đơn vị đo, dữ kiện hình/đồ thị/bảng và yêu cầu làm tròn; viết ngắn gọn phép kiểm chứng ngược 1 dòng vào "verification_check" để bảo đảm đáp án đúng 100%.
   - Trường "step_by_step_solution" CHỈ viết súc tích 3–5 dòng/câu cho phép biến đổi mấu chốt và GIÁ TRỊ CỤ THỂ CUỐI CÙNG.
2. ĐỊNH DẠNG ĐÁP ÁN CHUẨN:
   - Phần I (Trắc nghiệm) & Phần II (Đúng/Sai): chỉ cần đáp án gọn chuẩn ("correct_answer" 1 ký tự A/B/C/D; "statements[].is_true" đúng thực tế; "explanation" cực ngắn 1–2 dòng chốt đáp án).
   - Phần III (Trả lời ngắn - TLN): "correct_answer" CHỈ xuất CON SỐ DUY NHẤT không kèm đơn vị; "explanation" trình bày rõ từng bước biến đổi dẫn tới đáp số.
   - Phần IV (Tự luận): "solution" trình bày chi tiết từng bước rõ ràng kết thúc bằng "**Vậy ...**"; "rubric" chia bước đến 0.25 điểm có tổng bằng đúng points.`;

export const FAST_CODE_SOLUTION_RULES = `QUY TẮC LỜI GIẢI GỌN RÕ, CHÍNH XÁC (TỐI ƯU TỐC ĐỘ):
1. ĐI THẲNG VÀO LỜI GIẢI & ĐÁP ÁN CHUẨN (KHÔNG NHÁP / KHÔNG VIẾT KIỂM CHỨNG DÀI):
   - Tập trung sinh đúng nội dung câu hỏi, đáp án chuẩn xác và lời giải súc tích, rõ công thức/bước biến đổi mấu chốt; KHÔNG viết diễn giải nháp hay kiểm chứng độc lập dài dòng.
2. ĐỊNH DẠNG CHỐT ĐÁP ÁN CHUẨN:
   - Phần I (Trắc nghiệm): "correct_answer" CHỈ ghi 1 ký tự A, B, C hoặc D; "explanation" ngắn gọn 2–4 dòng, chốt "Chọn ...".
   - Phần II (Đúng/Sai): "explanation" chốt rõ từng ý "a) Đúng/Sai", "b) Đúng/Sai", "c) Đúng/Sai", "d) Đúng/Sai" thật ngắn gọn (1 dòng mỗi ý), khớp tuyệt đối với is_true.
   - Phần III (Trả lời ngắn): "correct_answer" CHỈ xuất CON SỐ DUY NHẤT (VD: "12,5" hoặc "-3"), không kèm đơn vị; "explanation" ngắn gọn 2–4 dòng, kèm "accepted_variants".
   - Phần IV (Tự luận): "solution" trình bày đủ các ý chính rõ ràng, kết thúc bằng dòng in đậm "**Vậy ...**" (với Toán/KHTN); "rubric" chia bước đến 0.25–0.5 điểm có tổng bằng đúng points.`;

const HIGH_DIFFICULTY_EXAM_RE =
  /(?:học\s*sinh\s*giỏi|\bhsg\b|(?:trường|lớp|đề|thi|môn|toán)\s*chuyên(?!\s*đề)\b|\bchuyên\s*(?:toán|lý|hóa|sinh|tin|anh)\b|olympic|kỳ\s*thi\s*chọn\s*đội\s*tuyển)/i;

const HIGH_DIFFICULTY_TOPIC_RE =
  /(?:vận\s*dụng\s*cao|\bvdc\b|học\s*sinh\s*giỏi|\bhsg\b|bất\s*đẳng\s*thức|giá\s*trị\s*lớn\s*nhất|giá\s*trị\s*nhỏ\s*nhất|\bgtln\b|\bgtnn\b|tìm\s*(?:tất\s*cả\s*)?(?:các\s*)?(?:giá\s*trị\s*(?:nguyên\s*)?(?:của\s*)?)?tham\s*số|\btham\s*số\s*[a-z]\b|cực\s*trị.*(?:không\s*gian|hình|tham\s*số)|khoảng\s*cách\s*giữa\s*hai\s*đường\s*thẳng\s*chéo\s*nhau|thể\s*tích.*(?:lớn\s*nhất|nhỏ\s*nhất|tham\s*số)|nghiệm\s*nguyên|phương\s*trình\s*hàm|dãy\s*số\s*truy\s*hồi|(?:tổ\s*hợp|xác\s*suất).*(?:khó|chia\s*hết|ít\s*nhất|không\s*quá|vận\s*dụng))/i;

export interface DifficultyRoutingInput {
  subject?: string;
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
 * Phân luồng độ khó thông minh theo môn học & vị trí ma trận:
 * - Đề HSG / Chuyên / Olympic (mọi môn) hoặc nhóm nhỏ <= 2 câu VDC khối KHTN -> chuỗi suy luận sâu.
 * - Các đợt sinh cuốn chiếu đề chuẩn hoặc môn Ngữ văn / Tiếng Anh / Lịch sử / Địa lý / GDKT&PL -> chuỗi nhanh Flash/Flash-Lite.
 */
export function detectSmartDifficultyRouting(
  input: DifficultyRoutingInput
): DifficultyRoutingDecision {
  const reasons: string[] = [];

  if (input.forceDeepReasoning) {
    reasons.push('force_deep_reasoning');
  }

  const resolvedSubject = normalizeExamSubject(
    input.subject,
    `${input.examTitle || ''} ${input.examDescription || ''} ${input.promptText || ''} ${input.extraText || ''}`
  );
  const isStemSubject = subjectUsesPythonCodeExecution(resolvedSubject);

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

  if (isStemSubject && isSmallBatch && Array.isArray(input.levelSlots) && input.levelSlots.includes('VDC')) {
    reasons.push('small_batch_vdc');
  }

  const topicCheckText = [
    ...(input.questionPrompts || []),
    isSmallBatch || !totalInSection || totalInSection <= 3 ? input.promptText || '' : '',
  ]
    .join(' ')
    .trim();

  if (isStemSubject && isSmallBatch && topicCheckText && HIGH_DIFFICULTY_TOPIC_RE.test(topicCheckText)) {
    reasons.push('complex_math_topic');
  }

  if (isStemSubject && input.part && isSmallBatch) {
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
      modelChain: input.forceDeepReasoning
        ? GEMINI_DEEP_REASONING_CHAIN
        : GEMINI_STANDARD_REASONING_CHAIN,
      firstChunkTimeoutMs: 10_000,
      totalBudgetMs: 45_000,
    };
  }

  return {
    useDeepReasoning: false,
    reasons: [],
    modelChain: input.standardModelChain || GEMINI_MATRIX_MODEL_CHAIN,
    firstChunkTimeoutMs: 9_000,
    totalBudgetMs: 42_000,
  };
}

export async function parseExamWithGemini(params: {
  parts: Part[];
  fallbackTitle?: string;
  subject?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  parseMode?: ExamParseMode;
  solveScope?: ExamSolveScope;
  documentSourceHint?: DocumentSourceHint;
  skipMissingSolve?: boolean;
  pureConvert?: boolean;
  customInstruction?: string;
  preferredModel?: string;
  avoidModels?: string[];
  skipAutoDiscovery?: boolean;
  keyOffset?: number;
  onModelFailures?: (failures: Array<{ model: string; kind: string }>) => void;
}): Promise<ParsedExamData> {
  const parseMode: ExamParseMode =
    params.parseMode === 'extract_and_solve' ? 'extract_and_solve' : 'extract_with_answers';
  const solveScope: ExamSolveScope =
    params.solveScope === 'all' ? 'all' : 'essay_and_vdc';
  const isLiteralFileAnswerMode = parseMode === 'extract_with_answers';
  const isSelectiveSolveMode = !isLiteralFileAnswerMode && solveScope === 'essay_and_vdc';
  const documentSourceHint: DocumentSourceHint =
    params.documentSourceHint === 'printed' || params.documentSourceHint === 'handwritten'
      ? params.documentSourceHint
      : 'auto';
  const pureConvert = Boolean(params.pureConvert);
  const customRule = analyzeCustomSolveInstruction(params.customInstruction);
  const skipMissingSolve =
    pureConvert || Boolean(params.skipMissingSolve) || customRule.explicitNoSolveOnly;

  const textSnippet = params.parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000);

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.fallbackTitle || ''} ${textSnippet.slice(0, 1200)}`
  );

  const hasInlineMediaInParts = params.parts.some((p) => 'inlineData' in p);
  const routing = isLiteralFileAnswerMode
    ? {
        useDeepReasoning: false,
        reasons: [] as string[],
        modelChain: GEMINI_FAST_CONVERT_MODEL_CHAIN,
        firstChunkTimeoutMs:
          documentSourceHint === 'handwritten'
            ? 12_000
            : hasInlineMediaInParts
            ? 10_000
            : 9_000,
        attemptTimeoutMs:
          documentSourceHint === 'handwritten'
            ? 24_000
            : hasInlineMediaInParts
            ? 19_000
            : 16_000,
        totalBudgetMs:
          documentSourceHint === 'handwritten'
            ? 38_000
            : hasInlineMediaInParts
            ? 34_000
            : 28_000,
      }
    : isSelectiveSolveMode || customRule.hasCustomSolveRule
    ? {
        useDeepReasoning: false,
        reasons: [] as string[],
        modelChain: GEMINI_CONVERT_MODEL_CHAIN,
        firstChunkTimeoutMs: documentSourceHint === 'handwritten' ? 12_000 : 10_000,
        attemptTimeoutMs: documentSourceHint === 'handwritten' ? 24_000 : 20_000,
        totalBudgetMs: documentSourceHint === 'handwritten' ? 38_000 : 34_000,
      }
    : {
        ...detectSmartDifficultyRouting({
          subject: resolvedSubject,
          examTitle: params.fallbackTitle || '',
          extraText: textSnippet,
          standardModelChain: GEMINI_FREE_MODEL_CHAIN,
        }),
        attemptTimeoutMs: undefined as number | undefined,
      };

  const subjectSpecificParseNote =
    resolvedSubject === 'Hóa học'
      ? `\n   - ĐẶC THÙ HÓA HỌC: Chuyển các công thức hóa học, ion, phương trình phản ứng sang dạng LaTeX \`\\\\ce{...}\` trong \`$...$\` hoặc \`$$...$$\` (VD: \`$\\\\ce{H2SO4}$\`, \`$$\\\\ce{2Na + Cl2 -> 2NaCl}$$\`), giữ nguyên tên chất/dữ kiện đề gốc.`
      : resolvedSubject === 'Tiếng Anh'
      ? `\n   - ĐẶC THÙ TIẾNG ANH: Giữ nguyên thẻ gạch chân \`<u>...</u>\` ở các từ câu Phát âm (VD \`th<u>i</u>nk\`). Với bài Cloze Test / Reading Comprehension nhiều câu chung 1 đoạn văn, đặt đoạn văn chung vào \`shared_passage\` (cùng \`shared_passage_id\` & \`shared_passage_title\`), KHÔNG chép lặp đoạn văn vào từng câu hỏi con.`
      : resolvedSubject === 'Ngữ văn'
      ? `\n   - ĐẶC THÙ NGỮ VĂN: Đưa đề đọc hiểu & viết vào mảng \`essay\` (trừ khi file có trắc nghiệm). Đặt toàn bộ ngữ liệu Đọc hiểu chung vào \`shared_passage\` (cùng \`shared_passage_id\`, \`shared_passage_title\`), KHÔNG chép lặp đoạn văn bản/bài thơ vào từng câu hỏi 1, 2, 3, 4...`
      : `\n   - NGỮ LIỆU CHUNG (\`shared_passage\`): Nếu nhiều câu liên tiếp dùng chung 1 đoạn tư liệu / thí nghiệm / đoạn đọc, gom vào \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` để tránh lặp lại ở mỗi câu.`;

  const sharedLiteralRules = `QUY TẮC BẢO TOÀN NGUYÊN VĂN ĐỀ GỐC (BẮT BUỘC TUYỆT ĐỐI 100%):
   - Trích xuất chính xác từng chữ, từng ký hiệu, từng công thức (chuyển công thức Toán/Lý/Hóa sang chuẩn LaTeX $...$ nội tuyến hoặc $$...$$ riêng dòng; escape mọi backslash JSON như "\\\\frac{a}{b}", "\\\\sqrt{x}", "\\\\ce{H2SO4}", "\\\\text{...}", "\\\\in \\\\mathbb{R}", "\\\\sin x", "\\\\le", "\\\\ge").
   - Mọi ký hiệu giới hạn trong câu hỏi và lời giải BẮT BUỘC viết dưới dạng \`\\\\lim\\\\limits_{x \\\\to ...}\` (ví dụ: \`\\\\lim\\\\limits_{x \\\\to -3} f(x)\`, \`\\\\lim\\\\limits_{n \\\\to +\\\\infty} u_n\`), tuyệt đối KHÔNG viết \`\\\\lim_{...}\`; tổng xích-ma viết \`\\\\sum\\\\limits_{...}^{...}\`.
   - Giữ nguyên toàn bộ 4 phương án A, B, C, D, 4 ý Đúng/Sai a, b, c, d và mọi bảng số liệu từ file gốc.${subjectSpecificParseNote}
   - TUYỆT ĐỐI KHÔNG tự ý sửa số liệu, KHÔNG thay đổi cách diễn đạt, KHÔNG viết lại đề và KHÔNG cắt bớt dữ kiện hay ý hỏi của đề gốc.
   - ĐỌC TRỌN VẸN VĂN BẢN CẢ PHÍA TRÊN VÀ PHÍA DƯỚI HÌNH / BIỂU ĐỒ: Khi một câu hỏi có đoạn dẫn kết thúc bằng ": " ("như sau:", "hình bên:", "biểu đồ sau:") phía trên hình/biểu đồ rồi PHÍA DƯỚI (hoặc bên cạnh) hình mới có câu hỏi tính toán hoặc các ý nhỏ a), b), c): BẮT BUỘC nối ĐẦY ĐỦ cả phần mở đầu LẪN toàn bộ phần câu hỏi/các ý nhỏ phía dưới hình vào "prompt" (TUYỆT ĐỐI KHÔNG dừng cụt ngay trước hình!). Chỉ đưa 4 mệnh đề vào "statements" khi đó thực sự là câu Đúng/Sai; nếu là câu Tự luận có các ý a), b), c) thì giữ đầy đủ trong "essay[].prompt".
   - Phân chia đúng 4 phần chuẩn: multiple_choice (Phần I), true_false (Phần II), short_answer (Phần III — không thêm dòng "Đáp số: ...." vào prompt), essay (Phần IV). Phần nào không có thì trả về []. BẮT BUỘC quét từ dòng đầu đến dòng cuối của từng trang/tài liệu và xuất ĐỦ 100% số lượng câu hỏi của TẤT CẢ các phần (tuyệt đối KHÔNG dừng giữa chừng hay bỏ sót các câu Phần II Đúng/Sai, Phần III Trả lời ngắn, Phần IV Tự luận ở nửa sau hoặc các trang cuối).
   - TÀI LIỆU NHIỀU ĐỀ / NHIỀU MÃ ĐỀ (BẮT BUỘC TÁCH ĐÚNG RANH GIỚI TỪNG MÃ ĐỀ): Nếu trên trang/tài liệu xuất hiện nhãn \`Mã đề\` / \`Mã đề thi\` (VD: "Mã đề 101", "Mã đề: 0101", "Mã đề 102", "Mã đề A") hoặc tiêu đề \`ĐỀ SỐ 1\`, \`ĐỀ SỐ 2\`..., thì NGAY TỪ CÂU ĐẦU TIÊN (kể cả trang 1 khi chưa thấy các mã đề sau) BẮT BUỘC phải điền \`exam_label\` (đúng nguyên văn mã đề trên giấy, VD: "Mã đề 101" hoặc "Mã đề 0101" hoặc "ĐỀ SỐ 1") và \`exam_title\` (tiêu đề đầy đủ của mã đề đó, KHÔNG gộp chuỗi "Họ và tên... SBD..." vào \`exam_title\`). \`question_number\` PHẢI GIỮ ĐÚNG SỐ CÂU IN TRÊN GIẤY (nếu đề gốc đánh số nối tiếp qua các phần như Phần II Câu 13..16 hoặc Phần III Câu 17..22 thì giữ nguyên đúng 13..16 và 17..22, KHÔNG tự đánh lại từ 1; nếu đề gốc đánh lại từ Câu 1 ở mỗi phần thì giữ từ 1; chỉ khởi đầu lại khi sang một ĐỀ / MÃ ĐỀ MỚI, TUYỆT ĐỐI KHÔNG cộng dồn xuyên nhiều đề thành Câu 1 → Câu 120). Câu thuộc mã đề nào thì mang đúng nhãn mã đề đó theo ĐÚNG THỨ TỰ XUẤT HIỆN từ đầu đến cuối file; giữ nguyên tên đề/mã đề gốc vào \`exam_title\`; nếu trang bắt đầu giữa một đề đang dở (không thấy tiêu đề/mã đề mới, hoặc chỉ thấy chân trang lặp "Mã đề X - Trang 2/4") thì dùng "NHÃN ĐỀ ĐANG DỞ" được cung cấp, nhưng nếu trang xuất hiện một MÃ ĐỀ MỚI thì BẮT BUỘC chuyển ngay sang mã đề mới đó (không dùng nhãn cũ). Nếu trang là BẢNG ĐÁP ÁN / HƯỚNG DẪN GIẢI (kể cả bảng đáp án nhiều cột cho nhiều mã đề như 101, 102, 103, 104), tách đúng từng câu theo từng \`exam_label\` tương ứng, giữ nguyên \`question_number\`, điền đáp án/lời giải và đặt prompt = "[ĐÁP ÁN] Câu <số>". Trang bìa/mục lục/tiêu đề tổng của cả bộ KHÔNG phải là câu hỏi. Chỉ để \`exam_label\` và \`exam_title\` rỗng khi thực sự là đề đơn lẻ không hề ghi Mã đề hay Đề số nào.`;

  const sourceTypeRule =
    documentSourceHint === 'printed'
      ? `\n   - NGUỒN ĐÃ XÁC NHẬN LÀ TÀI LIỆU / ĐỀ IN SẴN (PDF/ẢNH IN): BẮT BUỘC đặt \`figure_handwritten = false\` cho MỌI câu hỏi có hình/đồ thị/BBT, giữ nguyên 100% văn bản gốc và vùng ảnh gốc qua \`figure_page\` + \`figure_bbox\` (hoặc \`source_image_ref\`).`
      : documentSourceHint === 'handwritten'
      ? `\n   - NGUỒN ĐÃ XÁC NHẬN LÀ BÀI VIẾT TAY / HÌNH VẼ TAY: Đọc thật chuẩn chữ viết tay & công thức viết tay chuyển sang LaTeX ($...$, $$...$$). MỌI hình vẽ/đồ thị/bảng biến thiên/sơ đồ vẽ tay PHẢI đặt \`figure_handwritten = true\` kèm \`figure_page\` + \`figure_bbox\` (hoặc \`source_image_ref\`) để hệ thống dựng lại 100% thành hình chuẩn Sách giáo khoa (tuyệt đối không giữ nét vẽ tay).`
      : '';

  const sharedFigureAndTableRules = `QUY TẮC BẢO TOÀN HÌNH IN GỐC, BẢNG BIẾN THIÊN, BẢNG XÉT DẤU & MÀU SẮC GỐC (CẤM TỰ VẼ SVG/ASCII TRONG LƯỢT NÀY):
   - NGHIÊM CẤM tự sinh mã <svg>, hình ASCII (---, |, / \\) hay tự kẻ bảng Markdown giả lập bảng biến thiên, bảng xét dấu, đồ thị hoặc hình học trong phản hồi lần này.${sourceTypeRule}
   - PHÂN BIỆT BẮT BUỘC GIỮA ĐỀ IN SẴN VÀ HÌNH VẼ TAY (\`figure_handwritten\`):
     + Nếu là **ĐỀ IN SẴN / PDF IN / ẢNH CHỤP ĐỀ IN / TÀI LIỆU SỐ** (kể cả hình minh họa màu sắc, đồ thị màu, bảng biến thiên màu, bảng xét dấu, sơ đồ thực tế): BẮT BUỘC đặt \`figure_handwritten = false\` để giữ nguyên **100% ảnh gốc VÀ MÀU SẮC GỐC trong tài liệu**.
     + CHỈ KHI hình minh họa là **HÌNH VẼ TAY** (vẽ bằng bút mực/bút chì/stylus/phấn bảng nét run/nguệch ngoạc, dù nằm trên trang viết tay hay vẽ tay chen vào đề in): đặt \`figure_handwritten = true\` VÀ VẪN trả \`figure_page\` + \`figure_bbox\` (hoặc \`source_image_ref\`) khoanh ôm sát phần hình vẽ tay để hệ thống tự động dựng lại thành hình chuẩn Sách giáo khoa (SGK) ngay sau bước này!
   - Với file Word (.docx):
     + Trong HTML có các thẻ <img src="DOCX_IMG_k" /> ứng với ảnh đính kèm [Hình đính kèm DOCX_IMG_k].
     + Nếu ảnh là CÔNG THỨC TOÁN/HÓA NGẮN INLINE trong dòng chữ (phân số, căn thức, tích phân đơn lẻ...) -> phiên dịch sang LaTeX $...$ ngay trong prompt/options/statements và KHÔNG đưa vào source_image_ref.
     + Nếu ảnh là BẢNG BIẾN THIÊN, BẢNG XÉT DẤU, ĐỒ THỊ HÀM SỐ, SƠ ĐỒ THÍ NGHIỆM, HÌNH HỌC hoặc BIỂU ĐỒ -> BẮT BUỘC điền chính xác source_image_ref="DOCX_IMG_k" cho câu hỏi tương ứng (giữ nguyên màu sắc gốc, \`figure_handwritten = false\` nếu là hình in/ảnh chụp đề in).
     + Bảng số liệu HTML <table> (kể cả colspan/rowspan và thuộc tính màu nền style="background-color:...", màu chữ color:...): giữ nguyên toàn bộ mọi hàng, mọi cột, màu sắc ô và công thức ($...$) đưa đúng vào vị trí câu hỏi (giữ thẻ HTML <table> khi có colspan/rowspan hoặc màu sắc ô/chữ; chỉ dùng Markdown |...| nếu là bảng văn bản trắng đen đơn giản).
   - Với file PDF hoặc Ảnh (theo trang [Trang 1], [Trang 2]...):
     + ĐỐI VỚI BẢNG SỐ LIỆU CÓ TÔ MÀU / NỀN MÀU / VIỀN MÀU ĐẶC BIỆT hoặc bố cục phức tạp: BẮT BUỘC dùng \`figure_page\` + \`figure_bbox\` (\`figure_handwritten = false\`) để cắt NGUYÊN BẢN cả bảng màu đó thành ảnh sắc nét giữ trọn màu sắc gốc (tuyệt đối KHÔNG tự chép thành Markdown mất màu và KHÔNG lặp lại bảng hai lần).
     + Chỉ khi là BẢNG SỐ LIỆU THỐNG KÊ/TẦN SỐ/GIÁ TRỊ ĐEN TRẮNG THUẦN CHỮ ĐƠN GIẢN (không tô màu nền/chữ, không có mũi tên): mới trích xuất thành bảng Markdown chuẩn trong "prompt" (mỗi hàng 1 dòng |...|) VÀ đặt figure_page = 0, figure_bbox = [], figure_handwritten = false.
     + MỌI BẢNG BIẾN THIÊN (BBT), BẢNG XÉT DẤU (BXD), ĐỒ THỊ HÀM SỐ, HÌNH HỌC PHẲNG/KHÔNG GIAN, BIỂU ĐỒ, SƠ ĐỒ: BẮT BUỘC trả về đúng \`figure_page\` (1, 2, ...) và \`figure_bbox = [ymin, xmin, ymax, xmax]\` thang 0–1000 khoanh ôm sát TRỌN VẸN phần hình vẽ/bảng của CHÍNH CÂU ĐÓ (nếu trang có gợi ý [VÙNG HÌNH PHÁT HIỆN SẴN TỪ CẤU TRÚC PDF ... (của "Câu k:...")], đối chiếu đúng câu hỏi tương ứng, tuyệt đối không lấy nhầm hình của câu trên/dưới hoặc cột bên cạnh). Bao gồm trọn vẹn đầu mũi tên, nhãn trục Ox/Oy/O, số trên trục, màu sắc chi tiết, chú giải biểu đồ, nhãn đỉnh S,A,B,C... và ±∞ ngoài BBT; tuyệt đối KHÔNG dính dòng chữ đề bài, đáp án A/B/C/D hay Wrap Text câu khác. Nếu câu hỏi thuần chữ không có hình vẽ, PHẢI để figure_page=0 và figure_bbox=[].
   - TUYỆT ĐỐI KHÔNG chèn thẻ <br>, <br/> vào chuỗi JSON (dùng ký tự xuống dòng thật \\n), và không để sót thẻ <img src="DOCX_IMG_..." /> bên trong "prompt".`;

  const customInstructionOverrideBlock = customRule.trimmed
    ? `\n\n[YÊU CẦU RIÊNG DO GIÁO VIÊN MÔ TẢ SAU KHI TẢI FILE — ƯU TIÊN TUYỆT ĐỐI #1]:
"""${customRule.trimmed}"""
- BẮT BUỘC tuân thủ 100% mô tả này về phạm vi viết lời giải chi tiết theo từng phần (\`multiple_choice\`, \`true_false\`, \`short_answer\`, \`essay\`) và mức độ nhận thức (\`NB\`, \`TH\`, \`VD\`, \`VDC\`), GHI ĐÈ mọi quy tắc giải mặc định bên dưới nếu có khác biệt:
  + Những câu/phần/mức độ giáo viên yêu cầu **không cần giải chi tiết**: vẫn chốt chính xác \`correct_answer\` / \`is_true\` (hoặc để trống nếu không giải), và **BẮT BUỘC đặt \`step_by_step_solution = ""\`** (hoặc \`solution = ""\`, \`rubric = []\` nếu tự luận không cần giải).
  + Những câu/phần/mức độ giáo viên yêu cầu **giải chi tiết** (VD: chỉ phần Trắc nghiệm và Trả lời ngắn mức VDC...): **BẮT BUỘC viết đầy đủ lời giải chi tiết từng bước** rõ ràng, chuẩn xác.`
    : '';

  const persona = getSubjectExpertPersona(resolvedSubject, 'parse');
  const systemInstruction = (
    pureConvert
      ? `Bạn là chuyên gia số hóa tài liệu và trích xuất đề thi ${persona}.
CHẾ ĐỘ ĐANG CHẠY: CHUYỂN ĐỔI NGUYÊN BẢN TÀI LIỆU PDF / ẢNH SANG WORD (100% GIỐNG BẢN GỐC · BẢO TOÀN ĐỦ ĐỀ & LỜI GIẢI CÓ SẴN TRONG FILE).

Nhiệm vụ trọng tâm duy nhất:
1. ${sharedLiteralRules}
2. BẢO TOÀN NGUYÊN BẢN 100% NỘI DUNG, BỐ CỤC & LỜI GIẢI CHI TIẾT CÓ SẴN (KHÔNG TỰ Ý THAY ĐỔI HAY GIẢI THÊM):
   - Tuyệt đối KHÔNG tự giải đề mới hoặc viết thêm lời giải khi tài liệu gốc không có lời giải.
   - NẾU tài liệu gốc ĐÃ CÓ sẵn đáp án hoặc phần HƯỚNG DẪN GIẢI CHI TIẾT TỪNG CÂU (kèm ngay sau câu hỏi hoặc ở các trang cuối): BẮT BUỘC đặt \`answer_source = "file"\`, giữ đúng \`correct_answer\` / \`statements[].is_true\` VÀ chép NGUYÊN VĂN 100% toàn bộ lời giải chi tiết từng câu vào \`step_by_step_solution\` (với TN, Đúng/Sai, TLN) hoặc \`solution\` + \`rubric\` (nếu có biểu điểm, với Tự luận), giữ nguyên công thức LaTeX & bảng số liệu — tuyệt đối KHÔNG rút gọn hay bỏ sót phần giải chi tiết!
   - Nếu câu hỏi chưa có đáp án/lời giải trong file gốc -> để \`answer_source = "missing"\`, trắc nghiệm \`"MISSING"\`, trả lời ngắn/tự luận \`""\`, \`step_by_step_solution = ""\`.
   - Bảo toàn nguyên vẹn cấu trúc đề, tiêu đề chính, tên từng phần mục vào \`part_headings\` (VD: \`PHẦN I...\`, \`PHẦN II...\`), ngữ liệu chung (\`shared_passage\`), số thứ tự câu gốc, mọi bảng số liệu (Markdown |...| hoặc HTML <table>) và mọi công thức toán/khoa học ($...$, $$...$$).
3. ${sharedFigureAndTableRules}`
      : isLiteralFileAnswerMode
      ? `Bạn là ${persona}.
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 1 (ƯU TIÊN) — BÓC TÁCH NGUYÊN VĂN & LẤY ĐÁP ÁN CÓ SẴN TRONG FILE (KHÔNG TỰ GIẢI LẠI).

Nhiệm vụ trọng tâm:
1. ${sharedLiteralRules}
2. ÁNH XẠ CHÍNH XÁC ĐÁP ÁN & LỜI GIẢI TỪ FILE GỐC (TUYỆT ĐỐI KHÔNG TỰ GIẢI LẠI):
   - Quét toàn bộ phần cuối tài liệu (Bảng đáp án trắc nghiệm 1.A 2.B..., Bảng đáp án Đúng/Sai 1a-Đ 1b-S..., Đáp án Trả lời ngắn, Hướng dẫn giải chi tiết, Biểu điểm Tự luận) VÀ các dấu hiệu đánh dấu sẵn ngay trên đề Word/PDF (gạch chân <u>, in đậm <strong>, tô chữ màu đỏ/xanh, tô nền vàng highlight; riêng câu Phát âm Tiếng Anh cần phân biệt chữ cái gạch chân đề bài vs cả câu đáp án gạch chân).
   - Khớp chính xác từng question_number với câu hỏi tương ứng ở phía trên:
     + Nếu tìm thấy đáp án trong file: đặt answer_source = "file", điền đúng đáp án đó vào correct_answer / statements[].is_true / rubric. Tuyệt đối KHÔNG tự ý sửa đổi đáp án gốc!
     + Trường step_by_step_solution (hoặc essay.solution): nếu file gốc có sẵn lời giải chi tiết thì trích xuất giữ nguyên lời giải đó (chuyển công thức sang LaTeX); nếu file chỉ có bảng đáp án ngắn gọn (1.A 2.B...) mà không có bài giải chi tiết thì ĐỂ CHUỖI RỖNG "" — tuyệt đối KHÔNG tự viết thêm nháp hay tự giải lại dài dòng để đạt tốc độ cao nhất.
     + CHỈ đặt answer_source = "missing" (và để correct_answer = "MISSING" với trắc nghiệm, "" với trả lời ngắn, solution = "" với tự luận) khi câu hỏi đó thực sự KHÔNG có đáp án nào trong toàn bộ file.
3. ${sharedFigureAndTableRules}`
      : customRule.hasCustomSolveRule
      ? `Bạn là ${persona} (chuẩn chương trình Bộ GD&ĐT).
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 2 (TÙY CHỈNH THEO MÔ TẢ CỦA GIÁO VIÊN) — BÓC TÁCH ĐỀ GỐC & GIẢI CHỌN LỌC ĐÚNG THEO MÔ TẢ.

Nhiệm vụ của bạn:
1. ${sharedLiteralRules}
2. QUY TẮC GIẢI THEO MÔ TẢ GIÁO VIÊN (TUYỆT ĐỐI BẮT BUỘC):
   - Nếu trong đề có đáp án gốc đánh dấu sẵn vẫn tham chiếu để đảm bảo khớp 100%.
   - Đánh giá đúng mức độ nhận thức \`cognitive_level\` (\`NB\`, \`TH\`, \`VD\`, \`VDC\`) và phân loại đúng phần (\`multiple_choice\`, \`true_false\`, \`short_answer\`, \`essay\`) cho từng câu.
   - Chốt chính xác đáp án (\`correct_answer\`, \`statements[].is_true\`, \`accepted_variants\`) cho toàn bộ câu hỏi, và CHỈ viết lời giải chi tiết (\`step_by_step_solution\` / \`solution\` / \`rubric\`) cho ĐÚNG nhóm câu / mức độ mà giáo viên yêu cầu trong mục [YÊU CẦU RIÊNG DO GIÁO VIÊN MÔ TẢ]; các câu còn lại BẮT BUỘC đặt \`step_by_step_solution = ""\` (không giải dài dòng dư thừa) để tối ưu tốc độ tối đa.
3. ${sharedFigureAndTableRules}`
      : isSelectiveSolveMode
      ? `Bạn là ${persona} (chuẩn chương trình Bộ GD&ĐT).
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 2 (CHUẨN CẤU TRÚC ĐÁP ÁN / LỜI GIẢI) — BÓC TÁCH NGUYÊN VĂN ĐỀ GỐC; TN & ĐÚNG/SAI CHỈ CẦN ĐÁP ÁN, TLN & TỰ LUẬN GIẢI CHI TIẾT.

Nhiệm vụ của bạn:
1. ${sharedLiteralRules}
2. QUY TẮC ĐÁP ÁN & LỜI GIẢI CHUẨN XÁC:
   - NẾU file gốc ĐÃ CÓ đáp án hoặc lời giải sẵn -> GIỮ ĐÚNG 100% theo file gốc (\`answer_source = "file"\`, không tự sửa đáp án/lời giải gốc).
   - Với các câu chưa có đáp án/lời giải (tự giải): PHẢI đọc kỹ giả thiết, điều kiện xác định, đơn vị, yêu cầu làm tròn và dữ kiện trên hình vẽ/đồ thị/BBT/bảng số liệu, đồng thời tự kiểm tra ngược (thay ngược kết quả / rà soát bước tính) trước khi chốt:
   - Đánh giá đúng mức độ nhận thức \`cognitive_level\` (\`NB\`, \`TH\`, \`VD\`, \`VDC\`) cho từng câu.
   - Đối với Phần I (Trắc nghiệm nhiều lựa chọn) và Phần II (Đúng/Sai):
     + Tính toán & kiểm chứng ngược chuẩn xác để chốt đúng \`correct_answer\` (\`A\`/\`B\`/\`C\`/\`D\`) và \`statements[].is_true\` (\`true\`/\`false\`).
     + **CHỈ cần xuất đáp án gọn chuẩn, đặt \`step_by_step_solution = ""\`** cho MỌI câu Trắc nghiệm nhiều lựa chọn và Đúng/Sai!
   - Đối với Phần III (Trả lời ngắn - \`short_answer\`) và Phần IV (Tự luận - \`essay\`):
     + **Phần III (Trả lời ngắn - TLN):** **BẮT BUỘC giải chi tiết đầy đủ từng bước** (nêu ĐKXĐ, từng bước biến đổi, kiểm chứng ngược, chỉ làm tròn ở bước cuối) dẫn ra kết quả vào \`step_by_step_solution\` kèm đúng con số chuẩn \`correct_answer\` (không kèm đơn vị).
     + **Phần IV (Tự luận \`essay\`):** **BẮT BUỘC giải trọn vẹn chi tiết từng bước** (không giải chung chung) vào \`solution\` kèm kết luận \`**Vậy ...**\`, và lập đủ \`rubric\` chấm từng bước tới 0.25 điểm cho MỌI câu Tự luận.
3. ${sharedFigureAndTableRules}`
      : `Bạn là ${persona} (chuẩn chương trình Bộ GD&ĐT).
CHẾ ĐỘ ĐANG CHẠY: CHẾ ĐỘ 2 — BÓC TÁCH NGUYÊN VĂN ĐỀ GỐC & TỰ GIẢI TOÀN BỘ ĐÁP ÁN.

Nhiệm vụ của bạn:
1. ${sharedLiteralRules}
2. TỰ GIẢI CHI TIẾT & KIỂM CHỨNG ĐÁP ÁN TOÀN BỘ CÂU HỎI:
   - NẾU trong đề gốc đã có đáp án hoặc lời giải gốc đánh dấu sẵn -> giữ nguyên đúng theo file gốc; nếu chưa có thì giải từng bước rõ ràng, đọc kỹ ĐKXĐ/đơn vị/làm tròn/hình vẽ/BBT/đồ thị và kiểm chứng ngược lại trước khi chốt:
   - ${getSubjectSolutionAndVerificationRules(resolvedSubject, false)}
3. ${sharedFigureAndTableRules}`
  ) + customInstructionOverrideBlock;

  const routeDeadlineAt = Date.now() + 49_000;
  const pass1BudgetMs = Math.min(routing.totalBudgetMs, 35_000);

  const { data: parsed, modelUsed } = await generateStructuredJsonWithFallback<ParsedExamData>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: params.parts,
    systemInstruction,
    responseSchema: pureConvert
      ? EXAM_PURE_CONVERT_SCHEMA
      : !isLiteralFileAnswerMode && customRule.hasCustomSolveRule
      ? EXAM_CUSTOM_SOLVE_SCHEMA
      : isLiteralFileAnswerMode
      ? EXAM_LITERAL_EXTRACTION_SCHEMA
      : isSelectiveSolveMode
      ? EXAM_SELECTIVE_SOLVE_SCHEMA
      : EXAM_EXTRACTION_SCHEMA,
    modelChain: routing.modelChain,
    temperature: 0.05,
    maxOutputTokens: pureConvert ? 32_768 : 24_576,
    firstChunkTimeoutMs: Math.min(routing.firstChunkTimeoutMs, 16_000),
    attemptTimeoutMs: routing.attemptTimeoutMs,
    totalBudgetMs: pass1BudgetMs,
    overloadRetryDelayMs:
      pureConvert || isLiteralFileAnswerMode || isSelectiveSolveMode || customRule.hasCustomSolveRule
        ? 200
        : undefined,
    preferredModel: params.preferredModel,
    avoidModels: params.avoidModels,
    skipAutoDiscovery: params.skipAutoDiscovery,
    strictChainOnly:
      pureConvert || isLiteralFileAnswerMode || isSelectiveSolveMode || customRule.hasCustomSolveRule,
    keyOffset: params.keyOffset,
    onModelFailures: params.onModelFailures,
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
    const combined = [rawScratch, rawVerify ? `[Kiểm chứng] ${rawVerify}` : '']
      .filter(Boolean)
      .join('\n');
    const hasVisualRegion =
      (Array.isArray(q.figure_bbox) && q.figure_bbox.length === 4) ||
      Boolean(typeof q.source_image_ref === 'string' && q.source_image_ref.trim());
    const coercedHandwritten =
      documentSourceHint === 'printed' || (pureConvert && documentSourceHint !== 'handwritten')
        ? false
        : documentSourceHint === 'handwritten' && hasVisualRegion
        ? true
        : q.figure_handwritten;
    return {
      ...q,
      ...(combined ? { scratchpad_calculation: combined } : {}),
      ...(coercedHandwritten !== undefined ? { figure_handwritten: coercedHandwritten } : {}),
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
          const hasMcFileSolution = Boolean(
            String(rawRec.step_by_step_solution ?? rawRec.explanation ?? '').trim()
          );
          const isMissing =
            (pureConvert || isLiteralFileAnswerMode) &&
            ((rawRec.answer_source === 'missing' && !hasMcFileSolution) ||
              (!hasValidMcAns && !hasMcFileSolution));
          if (isMissing && !pureConvert) {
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
            answer_source: pureConvert
              ? hasValidMcAns || hasMcFileSolution
                ? 'file'
                : undefined
              : isLiteralFileAnswerMode
              ? isMissing
                ? undefined
                : 'file'
              : 'ai',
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
          const hasExplicitTfBool =
            hasStatements &&
            q.statements.some((st) => typeof (st as { is_true?: unknown })?.is_true === 'boolean');
          const hasTfFileSolution = Boolean(
            String(rawRec.step_by_step_solution ?? rawRec.explanation ?? '').trim()
          );
          const isMissing = pureConvert
            ? !hasExplicitTfBool && !hasTfFileSolution
            : isLiteralFileAnswerMode &&
              ((rawRec.answer_source === 'missing' && !hasTfFileSolution) ||
                !hasStatements ||
                (!hasExplicitTfBool && !hasTfFileSolution));
          if (isMissing && !pureConvert) {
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
            answer_source: pureConvert
              ? hasExplicitTfBool || hasTfFileSolution
                ? 'file'
                : undefined
              : isLiteralFileAnswerMode
              ? isMissing
                ? undefined
                : 'file'
              : 'ai',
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
          const hasSaFileSolution = Boolean(
            String(rawRec.step_by_step_solution ?? rawRec.explanation ?? '').trim()
          );
          const needsSaDetailedSolution =
            !pureConvert && !skipMissingSolve && !customRule.trimmed && !hasSaFileSolution;
          const isAnswerMissing =
            (pureConvert || isLiteralFileAnswerMode) &&
            ((rawRec.answer_source === 'missing' && !hasSaFileSolution) ||
              (!hasSaAns && !hasSaFileSolution));
          if ((isAnswerMissing || (isLiteralFileAnswerMode && needsSaDetailedSolution)) && !pureConvert) {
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
            answer_source: pureConvert
              ? hasSaAns || hasSaFileSolution
                ? 'file'
                : undefined
              : isLiteralFileAnswerMode
              ? isAnswerMissing
                ? undefined
                : 'file'
              : 'ai',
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
            (pureConvert || isLiteralFileAnswerMode) &&
            (rawRec.answer_source === 'missing' || !hasEssaySolutionOrRubric);
          if (isMissing && !pureConvert) {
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
            answer_source: pureConvert
              ? hasEssaySolutionOrRubric
                ? 'file'
                : undefined
              : isLiteralFileAnswerMode
              ? isMissing
                ? undefined
                : 'file'
              : 'ai',
            ...(fallbackRef ? { source_image_ref: fallbackRef } : {}),
          };
        })
      : [],
  };

  const normalized = normalizeParsedExam(prepped, params.fallbackTitle, resolvedSubject, {
    preserveOriginalBlankRubric: pureConvert || isLiteralFileAnswerMode,
  });
  let finalExam: ParsedExamData = {
    ...normalized,
    parse_mode: parseMode,
    ...(pureConvert ? { pure_convert: true } : {}),
    model_used: modelUsed,
    skipped_deep_solve: skipMissingSolve || (isLiteralFileAnswerMode && missingTasks.length === 0),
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

  // Bước 2a: Nếu đề có hình vẽ tay (figure_handwritten === true), dựng lại sang SVG chuẩn SGK trước trong ngân sách còn lại của route (< 60s Vercel)
  // Ở chế độ chuyển đổi nguyên bản (pureConvert) với tài liệu in/mặc định: KHÔNG vẽ lại SVG để bảo toàn 100% ảnh cắt từ file gốc.
  const remainingForHandwrittenMs = routeDeadlineAt - Date.now();
  if (
    documentSourceHint !== 'printed' &&
    (!pureConvert || documentSourceHint === 'handwritten') &&
    remainingForHandwrittenMs >= 8_000
  ) {
    finalExam = await reconstructHandwrittenFiguresInExamWithGemini({
      exam: finalExam,
      sourceParts: params.parts,
      subject: resolvedSubject,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      totalBudgetMs: Math.min(20_000, remainingForHandwrittenMs - 2_000),
    });
  }

  // Bước 2b (Chế độ 1): CHỈ giải bổ sung câu khuyết đáp án (hoặc TLN/Tự luận thiếu lời giải chi tiết) khi không bật skipMissingSolve
  const remainingForSolveMs = routeDeadlineAt - Date.now();
  if (!skipMissingSolve && isLiteralFileAnswerMode && missingTasks.length > 0 && remainingForSolveMs >= 7_000) {
    if (
      missingTasks.length === 1 &&
      !customRule.trimmed &&
      (solveScope === 'all' ||
        missingTasks[0].part === 'essay' ||
        missingTasks[0].part === 'short_answer') &&
      remainingForSolveMs >= 24_000
    ) {
      const results = await Promise.allSettled(
        missingTasks.map(async (task) => {
          const sourceQ = finalExam[task.part][task.index];
          if (!sourceQ) return null;
          const extraFigureParts = await buildOptionalFigureParts(
            sourceQ.figure_url,
            sourceQ.figure_svg,
            undefined,
            `Hình minh họa gốc đính kèm của Câu ${task.questionNumber}`
          ).catch(() => []);
          const solvedRes = await solveSingleQuestionProWithGemini({
            part: task.part,
            subject: resolvedSubject,
            questionNumber: task.questionNumber,
            points: Number(sourceQ.points) || 0.25,
            examTitle: finalExam.title,
            examDescription: finalExam.description,
            question: sourceQ as unknown as SimilarSourceQuestionInput,
            extraParts: extraFigureParts,
            teacherId: params.teacherId,
            apiKey: params.apiKey,
            apiKeys: params.apiKeys,
            allowSystemKeyFallback: params.allowSystemKeyFallback,
            totalBudgetMs: Math.min(18_000, remainingForSolveMs - 3_000),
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
            explanation:
              solveScope === 'all'
                ? (solvedQ as ParsedExamData['multiple_choice'][number]).explanation
                : '',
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
            explanation: solveScope === 'all' ? solvedTf.explanation : '',
            answer_source: 'ai',
          };
        } else if (task.part === 'short_answer') {
          const origSa = orig as ParsedExamData['short_answer'][number];
          const solvedSa = solvedQ as ParsedExamData['short_answer'][number];
          const keepFileAns =
            origSa.answer_source === 'file' && Boolean(origSa.correct_answer?.trim());
          finalExam.short_answer[task.index] = {
            ...origSa,
            correct_answer: keepFileAns ? origSa.correct_answer : solvedSa.correct_answer,
            accepted_variants: keepFileAns ? origSa.accepted_variants : solvedSa.accepted_variants,
            explanation: solvedSa.explanation,
            answer_source: keepFileAns ? 'file' : 'ai',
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
      // Giải nhanh hàng loạt câu khuyết đáp án trong 1 request Flash-Lite / Flash để không vượt timeout 60s
      try {
        finalExam = await solveMissingExamQuestionsBatchWithGemini({
          exam: finalExam,
          tasks: missingTasks,
          subject: resolvedSubject,
          solveScope,
          customInstruction: customRule.trimmed || undefined,
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          totalBudgetMs: Math.max(8_000, remainingForSolveMs - 2_000),
        });
      } catch (err) {
        console.warn('[parseExamWithGemini] Lỗi giải bổ sung hàng loạt câu khuyết đáp án:', err);
      }
    }
  }

  // Bước 2c: Nếu giáo viên nhập yêu cầu vẽ thêm hình minh họa trong mô tả file (nhưng giữ nguyên nội dung đề gốc):
  // Chỉ vẽ hình bổ sung cho các câu chưa có hình, giữ nguyên 100% câu chữ/phương án/đáp án/lời giải gốc.
  const remainingForDrawMs = routeDeadlineAt - Date.now();
  if (customRule.requestsDrawMissingFigures && remainingForDrawMs >= 9_000) {
    finalExam = await addRequestedIllustrationsForParsedExamWithGemini({
      exam: finalExam,
      instruction: customRule.trimmed,
      subject: resolvedSubject,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      totalBudgetMs: Math.max(8_000, remainingForDrawMs - 1_500),
    });
  }

  return finalExam;
}

const QUESTION_MAY_NEED_ILLUSTRATION_RE =
  /(?:hình\s*chóp|lăng\s*trụ|hình\s*hộp|hình\s*nón|hình\s*trụ|mặt\s*cầu|tứ\s*diện|tam\s*giác|tứ\s*giác|hình\s*vuông|hình\s*chữ\s*nhật|hình\s*thang|hình\s*bình\s*hành|đường\s*tròn|elip|parabol|đồ\s*thị|bảng\s*biến\s*thiên|bảng\s*xét\s*dấu|mạch\s*điện|thấu\s*kính|gương|con\s*lắc|lò\s*xo|ròng\s*rọc|lực|vận\s*tốc|quỹ\s*đạo|cầu\s*vòm|ngọn\s*hải\s*đăng|tháp|bể\s*nước|mặt\s*phẳng\s*nghiêng|góc|vuông\s*góc|tiếp\s*tuyến|diện\s*tích\s*hình\s*phẳng|thể\s*tích)/i;

async function addRequestedIllustrationsForParsedExamWithGemini(params: {
  exam: ParsedExamData;
  instruction: string;
  subject: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs: number;
}): Promise<ParsedExamData> {
  const partsOrder: ExamMatrixPartKey[] = ['multiple_choice', 'true_false', 'short_answer', 'essay'];
  const allMissing: Array<{ part: ExamMatrixPartKey; index: number; visualHintScore: number }> = [];

  for (const partKey of partsOrder) {
    const list = params.exam[partKey] || [];
    list.forEach((q, index) => {
      if (!q || q.figure_url || q.figure_svg || q.variation_table || q.function_graph) {
        return;
      }
      const promptStr = String(q.prompt || '').trim();
      if (!promptStr) return;
      const visualHintScore = QUESTION_MAY_NEED_ILLUSTRATION_RE.test(promptStr) ? 2 : 1;
      allMissing.push({ part: partKey, index, visualHintScore });
    });
  }

  if (allMissing.length === 0) return params.exam;

  // Ưu tiên câu có nội dung hình học/thực tế/vật lý; nếu không có dấu hiệu riêng thì vẫn vẽ cho tối đa 6 câu đầu
  const visualMatches = allMissing.filter((item) => item.visualHintScore >= 2);
  const targets = (visualMatches.length > 0 ? visualMatches : allMissing).slice(0, 6);
  const nextExam: ParsedExamData = {
    ...params.exam,
    multiple_choice: [...params.exam.multiple_choice],
    true_false: [...params.exam.true_false],
    short_answer: [...params.exam.short_answer],
    essay: [...params.exam.essay],
  };

  const deadlineAt = Date.now() + params.totalBudgetMs;
  const CONCURRENCY = 3;
  for (let start = 0; start < targets.length; start += CONCURRENCY) {
    const leftMs = deadlineAt - Date.now();
    if (leftMs < 5_000) break;
    const chunk = targets.slice(start, start + CONCURRENCY);
    const results = await Promise.allSettled(
      chunk.map(async (target) => {
        const orig = nextExam[target.part][target.index];
        if (!orig) return null;
        const promptParts: string[] = [orig.prompt];
        if ('options' in orig && Array.isArray(orig.options) && orig.options.length > 0) {
          promptParts.push(
            `[Phương án tham chiếu]: ${orig.options.map((o) => `${o.label}. ${o.text}`).join(' | ')}`
          );
        }
        const drawn = await redrawSingleQuestionFigureToSgkWithGemini({
          prompt: promptParts.join('\n'),
          instruction: params.instruction,
          subject: params.subject,
          options: 'options' in orig ? orig.options : undefined,
          correct_answer: 'correct_answer' in orig ? orig.correct_answer : undefined,
          solution:
            'solution' in orig
              ? orig.solution
              : 'explanation' in orig
              ? orig.explanation
              : undefined,
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
          totalBudgetMs: Math.min(18_000, Math.max(8_000, leftMs - 500)),
        });
        return { target, drawn };
      })
    );

    for (const res of results) {
      if (res.status !== 'fulfilled' || !res.value) continue;
      const { target, drawn } = res.value;
      const orig = nextExam[target.part][target.index];
      if (!orig || !drawn.figure_svg) continue;
      nextExam[target.part][target.index] = {
        ...orig,
        figure_handwritten: false,
        figure_svg: drawn.figure_svg,
        ...(drawn.variation_table ? { variation_table: drawn.variation_table } : {}),
        ...(drawn.function_graph ? { function_graph: drawn.function_graph } : {}),
      } as ParsedExamData[typeof target.part][number];
    }
  }

  return nextExam;
}

export interface MissingSolveTaskRef {
  part: ExamMatrixPartKey;
  index: number;
  questionNumber: number;
}

/**
 * Giải bổ sung hàng loạt câu còn khuyết đáp án hoặc thiếu lời giải chi tiết (TLN & Tự luận)
 * theo đúng quy chuẩn:
 * - Trắc nghiệm (multiple_choice) & Đúng/Sai (true_false): CHỈ chốt đáp án khi solveScope !== 'all'.
 * - Trả lời ngắn (short_answer) & Tự luận (essay): BẮT BUỘC giải chi tiết từng bước.
 */
export async function solveMissingExamQuestionsBatchWithGemini(params: {
  exam: ParsedExamData;
  tasks: MissingSolveTaskRef[];
  subject?: string;
  solveScope?: ExamSolveScope;
  customInstruction?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
}): Promise<ParsedExamData> {
  const { exam, tasks } = params;
  if (!Array.isArray(tasks) || tasks.length === 0) return exam;

  const resolvedSubject = normalizeExamSubject(
    params.subject || exam.subject,
    `${exam.title} ${exam.description}`
  );
  const solveScope: ExamSolveScope = params.solveScope || 'essay_and_vdc';
  const trimmedCustom = (params.customInstruction || '').trim();
  const budgetMs = Math.max(6_000, params.totalBudgetMs ?? 38_000);

  const attachedFigureParts: Part[] = [];
  let attachedImagesCount = 0;

  const missingPayload = await Promise.all(
    tasks.map(async (task) => {
      const q = exam[task.part]?.[task.index];
      const saExisting =
        task.part === 'short_answer' && q && 'correct_answer' in q && q.answer_source === 'file'
          ? String((q as ParsedExamData['short_answer'][number]).correct_answer || '').trim()
          : '';
      if (q && attachedImagesCount < 6 && (q.figure_url || q.figure_svg)) {
        const figParts = await buildOptionalFigureParts(
          q.figure_url,
          q.figure_svg,
          undefined,
          `Hình minh họa cho (${task.part} #${task.index} - Câu ${task.questionNumber})`
        ).catch(() => []);
        if (figParts.length > 0) {
          attachedFigureParts.push(...figParts);
          attachedImagesCount += 1;
        }
      }
      return {
        part: task.part,
        index: task.index,
        question_number: task.questionNumber,
        points: q?.points ?? 0.25,
        ...(q?.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
        ...(q?.shared_passage ? { shared_passage: q.shared_passage } : {}),
        prompt: q?.prompt ?? '',
        ...(q?.variation_table ? { variation_table: q.variation_table } : {}),
        ...(q?.function_graph ? { function_graph: q.function_graph } : {}),
        ...(saExisting ? { existing_answer: saExisting } : {}),
        ...('options' in (q || {})
          ? { options: (q as ParsedExamData['multiple_choice'][number]).options }
          : {}),
        ...('statements' in (q || {})
          ? {
              statements: (q as ParsedExamData['true_false'][number]).statements.map((s) => ({
                label: s.label,
                text: s.text,
              })),
            }
          : {}),
      };
    })
  );

  const rigorAccuracyDirective = `NGUYÊN TẮC KIỂM SOÁT CHÍNH XÁC ĐỘC LẬP:
- Đọc thật kỹ TOÀN BỘ giả thiết, ĐKXĐ, miền xác định, đơn vị đo (độ vs radian, %, SI), yêu cầu làm tròn (chỉ làm tròn DUY NHẤT ở bước cuối cùng) và dữ kiện trên hình vẽ/đồ thị/BBT/bảng số liệu đính kèm.
- Bắt buộc tự kiểm tra chéo (thay ngược kết quả vào giả thiết đề bài hoặc rà soát lại bước biến đổi/tính toán) trước khi chốt đáp án.`;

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
        text: trimmedCustom
          ? `Giải bổ sung các câu hỏi sau và TUÂN THỦ TUYỆT ĐỐI YÊU CẦU MÔ TẢ CỦA GIÁO VIÊN: "${trimmedCustom}".\n${rigorAccuracyDirective}\n(Nếu existing_answer có sẵn trên câu TLN, giữ đúng đáp số đó và viết lời giải chi tiết). Trả JSON { "solved": [...] }:\n${JSON.stringify(missingPayload)}`
          : solveScope === 'essay_and_vdc'
          ? `Giải bổ sung chính xác các câu hỏi sau theo đúng quy chuẩn:\n${rigorAccuracyDirective}\n- Trắc nghiệm (multiple_choice) và Đúng/Sai (true_false): CHỈ xuất đáp án đúng đã kiểm chứng ("correct_answer" hoặc "statements[].is_true"), ĐẶT "explanation": "".\n- Trả lời ngắn (short_answer) và Tự luận (essay): BẮT BUỘC viết lời giải chi tiết từng bước ("explanation" cho TLN kèm "correct_answer" CHỈ là con số duy nhất không đơn vị; "solution" + "rubric" cho Tự luận). Nếu câu TLN có "existing_answer" sẵn thì giữ nguyên đáp số đó và giải thích chi tiết từng bước dẫn tới đúng đáp số đó.\nTrả JSON { "solved": [...] }:\n${JSON.stringify(missingPayload)}`
          : `Giải bổ sung chi tiết từng bước các câu hỏi sau.\n${rigorAccuracyDirective}\n(Nếu TLN có existing_answer sẵn thì giữ nguyên đáp số đó và giải thích chi tiết dẫn tới đúng đáp số đó). Trả JSON { "solved": [...] }:\n${JSON.stringify(missingPayload)}`,
      },
      ...attachedFigureParts,
    ],
    systemInstruction: trimmedCustom
      ? `Bạn là giáo viên môn ${resolvedSubject} THPT. Giải bổ sung các câu bị khuyết đáp án và trả JSON { "solved": [{ "part": "...", "index": 0, "correct_answer": "A"|"B"|"C"|"D"|"<số>", "statements": [{"label":"a","is_true":true}], "accepted_variants": [], "explanation": "", "solution": "", "rubric": [] }] }.\nYÊU CẦU ĐẶC BIỆT CỦA GIÁO VIÊN (TUÂN THỦ 100%): "${trimmedCustom}".\nCông thức bọc trong $...$ escape chuẩn JSON.`
      : solveScope === 'essay_and_vdc'
      ? `Bạn là giáo viên môn ${resolvedSubject} THPT. Giải chính xác các câu bị khuyết đáp án / lời giải và trả JSON { "solved": [{ "part": "...", "index": 0, "correct_answer": "A"|"B"|"C"|"D"|"<số>", "statements": [{"label":"a","is_true":true}], "accepted_variants": [], "explanation": "", "solution": "...", "rubric": [{"step":"Bước 1","description":"...","points":0.5}] }] }.\nQUY TẮC BẮT BUỘC:\n- Với multiple_choice & true_false: CHỈ chốt đáp án đúng, ĐẶT "explanation": "".\n- Với short_answer (TLN): BẮT BUỘC giải chi tiết đầy đủ từng bước trong "explanation" cho MỌI câu TLN kèm đúng "correct_answer".\n- Với essay (Tự luận): BẮT BUỘC giải trọn vẹn chi tiết trong "solution" và lập "rubric".\nCông thức bọc trong $...$ escape chuẩn JSON.`
      : `Bạn là giáo viên môn ${resolvedSubject} THPT. Hãy giải chính xác từng bước mọi câu hỏi được gửi và trả về JSON { "solved": [{ "part": "...", "index": 0, "correct_answer": "A"|"B"|"C"|"D"|"<số>", "statements": [{"label":"a","is_true":true}], "accepted_variants": [], "explanation": "...", "solution": "...", "rubric": [{"step":"Bước 1","description":"...","points":0.5}] }] }. Công thức bọc trong $...$ escape chuẩn JSON.`,
    modelChain: GEMINI_CONVERT_MODEL_CHAIN,
    temperature: 0.1,
    firstChunkTimeoutMs: Math.min(12_000, budgetMs),
    totalBudgetMs: budgetMs,
  });

  const nextExam: ParsedExamData = {
    ...exam,
    multiple_choice: [...exam.multiple_choice],
    true_false: [...exam.true_false],
    short_answer: [...exam.short_answer],
    essay: [...exam.essay],
  };

  for (const item of batchRes.data?.solved || []) {
    const orig = nextExam[item.part]?.[item.index];
    if (!orig) continue;
    if (item.part === 'multiple_choice') {
      const origMc = orig as ParsedExamData['multiple_choice'][number];
      const keepFileAns =
        origMc.answer_source === 'file' &&
        ['A', 'B', 'C', 'D'].includes(String(origMc.correct_answer || '').trim().toUpperCase());
      const ans = String(item.correct_answer || '').trim().toUpperCase();
      nextExam.multiple_choice[item.index] = {
        ...origMc,
        correct_answer: (keepFileAns
          ? origMc.correct_answer
          : ['A', 'B', 'C', 'D'].includes(ans)
          ? ans
          : origMc.correct_answer || 'A') as
          | 'A'
          | 'B'
          | 'C'
          | 'D',
        explanation:
          keepFileAns && origMc.explanation?.trim()
            ? origMc.explanation
            : solveScope === 'essay_and_vdc' && !trimmedCustom
            ? ''
            : normalizeQuestionContent(item.explanation || '').trim(),
        answer_source: origMc.answer_source === 'file' ? 'file' : 'ai',
      };
    } else if (item.part === 'true_false') {
      const origTf = orig as ParsedExamData['true_false'][number];
      const keepFileTf =
        origTf.answer_source === 'file' &&
        Array.isArray(origTf.statements) &&
        origTf.statements.length === 4;
      nextExam.true_false[item.index] = {
        ...origTf,
        statements: keepFileTf
          ? origTf.statements
          : origTf.statements.map((st, sIdx) => ({
              ...st,
              is_true:
                item.statements?.find((s) => s.label === st.label)?.is_true ??
                item.statements?.[sIdx]?.is_true ??
                st.is_true,
            })),
        explanation:
          keepFileTf && origTf.explanation?.trim()
            ? origTf.explanation
            : solveScope === 'essay_and_vdc' && !trimmedCustom
            ? ''
            : normalizeQuestionContent(item.explanation || '').trim(),
        answer_source: origTf.answer_source === 'file' ? 'file' : 'ai',
      };
    } else if (item.part === 'short_answer') {
      const origSa = orig as ParsedExamData['short_answer'][number];
      const keepFileAns =
        origSa.answer_source === 'file' && Boolean(origSa.correct_answer?.trim());
      const keepFileExpl =
        origSa.answer_source === 'file' && Boolean(origSa.explanation?.trim());
      nextExam.short_answer[item.index] = {
        ...origSa,
        correct_answer: keepFileAns
          ? origSa.correct_answer
          : String(item.correct_answer ?? '').trim(),
        accepted_variants: keepFileAns
          ? origSa.accepted_variants
          : Array.isArray(item.accepted_variants)
          ? item.accepted_variants.map((v) => String(v).trim()).filter(Boolean)
          : [],
        explanation: keepFileExpl
          ? origSa.explanation
          : normalizeQuestionContent(item.explanation || '').trim() || origSa.explanation,
        answer_source: keepFileAns ? 'file' : 'ai',
      };
    } else {
      const origEs = orig as ParsedExamData['essay'][number];
      const keepFileEssay =
        origEs.answer_source === 'file' && Boolean(origEs.solution?.trim());
      nextExam.essay[item.index] = {
        ...origEs,
        solution: keepFileEssay
          ? origEs.solution
          : normalizeQuestionContent(item.solution || '').trim() || origEs.solution,
        rubric:
          keepFileEssay && Array.isArray(origEs.rubric) && origEs.rubric.length > 0
            ? origEs.rubric
            : Array.isArray(item.rubric) && item.rubric.length > 0
            ? item.rubric
            : origEs.rubric,
        answer_source: origEs.answer_source === 'file' ? 'file' : 'ai',
      };
    }
  }

  return nextExam;
}

const HANDWRITTEN_SGK_FIGURE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['figures'],
  properties: {
    figures: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['part', 'index', 'figure_type'],
        properties: {
          part: {
            type: Type.STRING,
            enum: ['multiple_choice', 'true_false', 'short_answer', 'essay'],
          },
          index: { type: Type.INTEGER },
          figure_type: {
            type: Type.STRING,
            enum: ['variation_table', 'function_graph', 'geometry', 'diagram'],
          },
          variation_table: {
            type: Type.OBJECT,
            required: ['x_values', 'y_prime_signs', 'y_values'],
            properties: {
              x_values: { type: Type.ARRAY, items: { type: Type.STRING } },
              y_prime_signs: { type: Type.ARRAY, items: { type: Type.STRING } },
              y_values: { type: Type.ARRAY, items: { type: Type.STRING } },
              asymptotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              y_prime_label: { type: Type.STRING },
              y_label: { type: Type.STRING },
            },
          },
          function_graph: {
            type: Type.OBJECT,
            required: ['expression'],
            properties: {
              expression: { type: Type.STRING },
              x_min: { type: Type.NUMBER },
              x_max: { type: Type.NUMBER },
              y_min: { type: Type.NUMBER },
              y_max: { type: Type.NUMBER },
              asymptotes_x: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              asymptotes_y: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              oblique_asymptote: { type: Type.STRING },
              key_points: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['x', 'y'],
                  properties: {
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    label: { type: Type.STRING },
                    dashed_to_axes: { type: Type.BOOLEAN },
                  },
                },
              },
            },
          },
          geometry_figure: {
            type: Type.OBJECT,
            required: ['points', 'segments'],
            properties: {
              y_down: { type: Type.BOOLEAN },
              points: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['name', 'x', 'y'],
                  properties: {
                    name: { type: Type.STRING },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    dot: { type: Type.BOOLEAN },
                    label_dir: { type: Type.STRING },
                    hide_label: { type: Type.BOOLEAN },
                  },
                },
              },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['from', 'to'],
                  properties: {
                    from: { type: Type.STRING },
                    to: { type: Type.STRING },
                    dashed: { type: Type.BOOLEAN },
                    tick: { type: Type.INTEGER },
                    arrow: { type: Type.BOOLEAN },
                  },
                },
              },
              circles: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['center', 'rx'],
                  properties: {
                    center: { type: Type.STRING },
                    rx: { type: Type.NUMBER },
                    ry: { type: Type.NUMBER },
                    arc: { type: Type.STRING },
                    dashed: { type: Type.BOOLEAN },
                  },
                },
              },
              right_angles: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['vertex', 'from', 'to'],
                  properties: {
                    vertex: { type: Type.STRING },
                    from: { type: Type.STRING },
                    to: { type: Type.STRING },
                  },
                },
              },
              angle_arcs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['vertex', 'from', 'to'],
                  properties: {
                    vertex: { type: Type.STRING },
                    from: { type: Type.STRING },
                    to: { type: Type.STRING },
                    label: { type: Type.STRING },
                    arcs: { type: Type.INTEGER },
                  },
                },
              },
              text_labels: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['text', 'x', 'y'],
                  properties: {
                    text: { type: Type.STRING },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                  },
                },
              },
              fills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['points'],
                  properties: {
                    points: { type: Type.ARRAY, items: { type: Type.STRING } },
                    fill: { type: Type.STRING },
                    opacity: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
          svg_code: { type: Type.STRING },
        },
      },
    },
  },
};

interface HandwrittenFigureRebuildCandidate {
  part?: unknown;
  index?: unknown;
  figure_type?: unknown;
  variation_table?: unknown;
  function_graph?: unknown;
  geometry_figure?: unknown;
  svg_code?: unknown;
  figure_svg?: unknown;
  svg?: unknown;
}

const HANDWRITTEN_SGK_SYSTEM_RULES = `Bạn là chuyên gia dựng hình Sách giáo khoa Kết nối tri thức (Toán – Lý – Hóa – Sinh) chuẩn mực Bộ GD&ĐT, chú trọng màu sắc hài hòa, bắt mắt và tên điểm rõ ràng tuyệt đối.
NHIỆM VỤ: Nhận diện chính xác cấu trúc toán học/khoa học của HÌNH VẼ TAY trong ảnh đính kèm và DỰNG LẠI THÀNH HÌNH VẼ CHUẨN SÁCH GIÁO KHOA (SGK).
NGUYÊN TẮC BẮT BUỘC:
- TUYỆT ĐỐI KHÔNG giữ dáng nét vẽ tay nguệch ngoạc, nét run hay chữ viết tay. Các đường thẳng phải thẳng tắp, song song/vuông góc chuẩn xác, hình tròn/elip tròn trịa, đồ thị cong mượt, trục thẳng vuông góc có mũi tên nhọn ở đầu dương.
- Ưu tiên chọn đúng 1 trong 4 dạng biểu diễn theo thứ tự chuẩn xác nhất:
  1. \`figure_type = "variation_table"\` (Bảng biến thiên / Bảng xét dấu vẽ tay): điền đầy đủ object \`variation_table\` (\`x_values\` tăng dần trái sang phải, \`y_prime_signs\`, \`y_values\`, \`asymptotes\`).
  2. \`figure_type = "function_graph"\` (Đồ thị hàm số vẽ tay): điền object \`function_graph\` (\`expression\` toán học khớp dạng đường cong và các điểm đi qua như \`x^3 - 3*x + 2\` hoặc \`(2*x-1)/(x+1)\`; \`x_min\`, \`x_max\`, \`y_min\`, \`y_max\`; \`asymptotes_x\`, \`asymptotes_y\`, \`oblique_asymptote\`; \`key_points\` có tọa độ \`(x, y)\` nằm đúng trên hàm và \`dashed_to_axes: true\`).
  3. \`figure_type = "geometry"\` (Hình học phẳng hoặc Hình học không gian vẽ tay — tam giác, tứ giác, hình bình hành, đường tròn, hình chóp S.ABCD/S.ABC, lăng trụ, hình hộp, nón, trụ, cầu, vectơ): điền đầy đủ object \`geometry_figure\`:
     + Nên đặt \`y_down: true\` với tọa độ \`x, y\` quy ước gọn trên lưới \`0..1000\` (trục y hướng xuống giống ảnh) sao cho các cạnh thẳng đứng / nằm ngang / song song được căn THẲNG CHUẨN TOÁN HỌC (không lấy tọa độ lệch run từ nét vẽ tay!).
     + Đường cao vuông góc mặt đáy (VD \`SA ⊥ (ABCD)\` hay \`SH ⊥ đáy\` hay trục \`OO'\`) PHẢI có cùng hoành độ \`x\` giữa đỉnh trên và chân đường cao dưới đáy để thẳng đứng 90° tuyệt đối!
     + Cạnh khuất phía sau và đường cao khuất bên trong khối đa diện BẮT BUỘC đặt \`dashed: true\`; cạnh nhìn thấy đặt \`dashed: false\`.
     + Hình nón/trụ/cầu dùng \`circles\` (VD elip đáy: \`ry ≈ 0.32 * rx\`, nửa sau \`arc: "upper", dashed: true\`, nửa trước \`arc: "lower", dashed: false\`; mặt cầu: hình tròn \`rx === ry\` + đường xích đạo elip tương ứng).
     + Có thể điền \`fills\` (màu pastel dịu nhẹ: \`#dbeafe\`, \`#fef3c7\`, \`#dcfce7\`, \`opacity: 0.32\`) cho mặt đáy, thiết diện hoặc tam giác cần nổi bật.
     + Đặt ĐẦY ĐỦ tên tất cả các đỉnh/điểm bằng chữ in hoa chuẩn (\`S, A, B, C, D, A', H, O, M, N...\`), hệ thống tự vẽ chấm tròn và viền halo chống đè chữ; đánh dấu đủ \`right_angles\`, \`angle_arcs\`, \`tick\` (đoạn bằng nhau), \`arrow: true\` (vectơ).
  4. \`figure_type = "diagram"\` (Sơ đồ thí nghiệm, mạch điện, ròng rọc, cơ học, bài toán thực tế, sơ đồ phản ứng Hóa/Sinh vẽ tay): điền \`svg_code\` là mã \`<svg viewBox="0 0 380 260" xmlns="http://www.w3.org/2000/svg">...</svg>\` nền sáng sạch KHÔNG khung viền chữ nhật đen bao ngoài; phối màu sắc hài hòa bắt mắt chuẩn SGK hiện đại (\`<linearGradient>\`, mảng màu \`#2563eb\`, \`#0ea5e9\`, \`#10b981\`, \`#f59e0b\`, \`#dc2626\`, độ mờ \`fill-opacity\`), nhãn *Times New Roman Italic* rõ nét có halo trắng \`paint-order="stroke" stroke="#ffffff" stroke-width="3.5"\` đặt gọn gàng không đè lên nét vẽ (cấm \`<foreignObject>\`, \`<script>\` hay entity HTML như \`&nbsp;\`).`;

function compileHandwrittenSgkFigure(
  candidate: HandwrittenFigureRebuildCandidate,
  fallbackContext?: {
    prompt?: string;
    options?: Array<{ label: string; text: string }>;
    correct_answer?: string;
    explanation?: string;
    solution?: string;
    allowExpressionGraphFallback?: boolean;
  }
): {
  figure_svg?: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  figure_type?: string;
} {
  const variation_table = normalizeVariationTableData(candidate.variation_table);
  let function_graph = normalizeFunctionGraphData(candidate.function_graph);
  const geometry_figure = normalizeGeometryFigureData(candidate.geometry_figure);
  const rawSvg = sanitizeSvgMarkup(
    candidate.svg_code ?? candidate.figure_svg ?? candidate.svg
  );

  let figure_svg =
    (variation_table ? renderVariationTableSvg(variation_table) : '') ||
    (function_graph ? renderFunctionGraphSvg(function_graph) : '') ||
    (geometry_figure ? renderGeometryFigureSvg(geometry_figure) : '') ||
    rawSvg ||
    undefined;

  if (!figure_svg && fallbackContext?.prompt) {
    const autoGraph = extractAutoFallbackFunctionGraph({
      prompt: fallbackContext.prompt,
      options: fallbackContext.options,
      correct_answer: fallbackContext.correct_answer,
      explanation: fallbackContext.explanation,
      solution: fallbackContext.solution,
      allowWithoutHint: fallbackContext.allowExpressionGraphFallback,
    });
    if (autoGraph) {
      function_graph = autoGraph.function_graph;
      figure_svg = autoGraph.figure_svg;
    }
  }

  return {
    ...(figure_svg ? { figure_svg } : {}),
    ...(variation_table ? { variation_table } : {}),
    ...(function_graph ? { function_graph } : {}),
    figure_type: typeof candidate.figure_type === 'string' ? candidate.figure_type : undefined,
  };
}

function selectImagePartsForHandwrittenTargets(
  sourceParts: Part[],
  targets: Array<{ figure_page?: number; source_image_ref?: string }>
): Part[] {
  const wantedPages = new Set(
    targets.map((t) => Number(t.figure_page)).filter((n) => Number.isFinite(n) && n >= 1)
  );
  const wantedDocxRefs = new Set(
    targets
      .map((t) => (t.source_image_ref || '').trim().toUpperCase())
      .filter(Boolean)
  );

  const matchedParts: Part[] = [];
  const allInlineParts: Part[] = [];

  for (let i = 0; i < sourceParts.length; i += 1) {
    const part = sourceParts[i];
    if (!part || typeof part !== 'object' || !('inlineData' in part)) continue;

    const prevText =
      i > 0 && typeof sourceParts[i - 1]?.text === 'string' ? String(sourceParts[i - 1].text) : '';
    const pageMatch = prevText.match(/\[Trang\s+(\d+)\b/i);
    const docxMatch = prevText.match(/\b(DOCX_IMG_\d+)\b/i);
    const pNum = pageMatch ? Number(pageMatch[1]) : 0;
    const docxRef = docxMatch ? docxMatch[1].toUpperCase() : '';

    if (prevText) {
      const tagOnly = prevText.split('\n')[0].slice(0, 180);
      allInlineParts.push({ text: tagOnly }, part);
      if ((pNum > 0 && wantedPages.has(pNum)) || (docxRef && wantedDocxRefs.has(docxRef))) {
        matchedParts.push({ text: tagOnly }, part);
      }
    } else {
      allInlineParts.push(part);
    }
  }

  if (matchedParts.length > 0) return matchedParts;
  // Tối đa 6 ảnh nếu chưa khớp nhãn trang cụ thể
  return allInlineParts.slice(0, 12);
}

export async function reconstructHandwrittenFiguresInExamWithGemini(params: {
  exam: ParsedExamData;
  sourceParts: Part[];
  subject?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
}): Promise<ParsedExamData> {
  const partsOrder: ExamMatrixPartKey[] = ['multiple_choice', 'true_false', 'short_answer', 'essay'];
  const targets: Array<{
    part: ExamMatrixPartKey;
    index: number;
    question_number: number;
    figure_page?: number;
    figure_bbox?: number[];
    source_image_ref?: string;
    prompt: string;
  }> = [];

  for (const partKey of partsOrder) {
    const list = params.exam[partKey] || [];
    list.forEach((q, index) => {
      if (q?.figure_handwritten && !q.figure_svg) {
        targets.push({
          part: partKey,
          index,
          question_number: Number(q.question_number) || index + 1,
          ...(q.figure_page ? { figure_page: q.figure_page } : {}),
          ...(q.figure_bbox ? { figure_bbox: q.figure_bbox } : {}),
          ...(q.source_image_ref ? { source_image_ref: q.source_image_ref } : {}),
          prompt: (q.prompt || '').slice(0, 600),
        });
      }
    });
  }

  if (targets.length === 0) return params.exam;

  const imageParts = selectImagePartsForHandwrittenTargets(params.sourceParts, targets);
  if (imageParts.length === 0) return params.exam;

  const resolvedSubject = normalizeExamSubject(params.subject, params.exam.title);
  const rebuildPrompt = `Môn học: ${resolvedSubject}.
Các câu hỏi sau có HÌNH VẼ TAY (\`figure_handwritten = true\`) trong các trang ảnh đính kèm. Hãy quan sát thật kỹ từng vùng \`figure_bbox = [ymin, xmin, ymax, xmax]\` (thang 0..1000) trên trang \`figure_page\` (hoặc mã \`source_image_ref\`), đọc đúng giả thiết trong \`prompt\`, rồi dựng lại TOÀN BỘ thành hình vẽ chuẩn Sách giáo khoa qua \`figures[]\` (đúng \`part\` và \`index\`):
${JSON.stringify(targets, null, 2)}`;

  try {
    const { data } = await generateStructuredJsonWithFallback<{
      figures?: HandwrittenFigureRebuildCandidate[];
    }>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: [...imageParts, { text: rebuildPrompt }],
      systemInstruction: HANDWRITTEN_SGK_SYSTEM_RULES,
      responseSchema: HANDWRITTEN_SGK_FIGURE_SCHEMA,
      modelChain: GEMINI_FREE_MODEL_CHAIN,
      temperature: 0.1,
      firstChunkTimeoutMs: 9_500,
      totalBudgetMs: params.totalBudgetMs ?? 24_000,
    });

    const nextExam: ParsedExamData = {
      ...params.exam,
      multiple_choice: [...params.exam.multiple_choice],
      true_false: [...params.exam.true_false],
      short_answer: [...params.exam.short_answer],
      essay: [...params.exam.essay],
    };

    for (const fig of data?.figures || []) {
      const partKey = fig?.part as ExamMatrixPartKey;
      const idx = Number(fig?.index);
      if (!partsOrder.includes(partKey) || !Number.isInteger(idx) || idx < 0) continue;
      const existing = nextExam[partKey][idx];
      if (!existing) continue;

      const fallbackContext = {
        prompt: existing.prompt,
        ...('options' in existing ? { options: existing.options } : {}),
        ...('correct_answer' in existing ? { correct_answer: existing.correct_answer } : {}),
        ...('explanation' in existing ? { explanation: existing.explanation } : {}),
        ...('solution' in existing ? { solution: existing.solution } : {}),
      };
      const compiled = compileHandwrittenSgkFigure(fig, fallbackContext);
      if (!compiled.figure_svg) continue;

      nextExam[partKey][idx] = {
        ...existing,
        figure_handwritten: true,
        figure_svg: compiled.figure_svg,
        ...(compiled.variation_table ? { variation_table: compiled.variation_table } : {}),
        ...(compiled.function_graph ? { function_graph: compiled.function_graph } : {}),
      } as ParsedExamData[typeof partKey][number];
    }

    return nextExam;
  } catch (err) {
    console.warn('[reconstructHandwrittenFiguresInExamWithGemini] Lỗi dựng lại hình vẽ tay:', err);
    return params.exam;
  }
}

const ILLUSTRATION_FROM_PROMPT_SYSTEM_RULES = `Bạn là họa sĩ sư phạm & chuyên gia dựng hình Sách giáo khoa Kết nối tri thức (Toán – Lý – Hóa – Sinh – Công nghệ – Địa lý) chuẩn Bộ GD&ĐT.
NHIỆM VỤ: Dựa vào nội dung câu hỏi và yêu cầu mô tả của giáo viên (cùng mã SVG cũ nếu có), hãy SÁNG TÁC hoặc LÀM ĐẸP 01 HÌNH VẼ MINH HỌA SẮC NÉT, ĐẸP MẮT, MÀU SẮC HÀI HÒA VÀ CHÍNH XÁC 100% KHOA HỌC.

QUY TẮC CHỌN DẠNG HÌNH & THẨM MỸ BẮT BUỘC:
1. Bảng biến thiên / Xét dấu -> \`figure_type = "variation_table"\` + điền đầy đủ \`variation_table\`.
2. Đồ thị hàm số -> \`figure_type = "function_graph"\` + điền đầy đủ \`function_graph\` (\`expression\`, \`key_points\` khớp 100%).
3. Hình học phẳng / Không gian (hình chóp, lăng trụ, nón, trụ, cầu, tam giác, tứ giác, đường tròn, vectơ) -> ưu tiên \`figure_type = "geometry"\` + điền ĐẦY ĐỦ \`geometry_figure\` (\`y_down: true\`, hệ tọa độ \`0..1000\` thẳng hàng đường cao & song song, \`fills\` màu pastel \`#dbeafe\`/\`#fef3c7\`/\`#dcfce7\`/\`#ede9fe\`, \`dashed: true\` cho cạnh khuất, \`right_angles\`, \`angle_arcs\`, đủ tên điểm in hoa).
4. Bài toán thực tế, thí nghiệm, mạch điện, quang học, hóa chất, tế bào, bản vẽ kỹ thuật hoặc hình cần phối cảnh sinh động -> \`figure_type = "diagram"\` + xuất \`svg_code\`:
   - \`<svg viewBox="0 0 400 260" xmlns="http://www.w3.org/2000/svg">...</svg>\` nền sáng sạch KHÔNG khung viền chữ nhật đen bao ngoài.
   - **NGHIÊM CẤM vẽ đen-trắng đơn điệu!** Bắt buộc khai báo \`<defs><linearGradient>...</linearGradient></defs>\` tạo mảng màu tươi sáng tự nhiên (bầu trời \`#e0f2fe -> #bae6fd\`, mặt nước \`#38bdf8 -> #0284c7\`, cây cối/nền \`#dcfce7 -> #86efac\`, vật thể/kiến trúc/dụng cụ \`#fde68a -> #f59e0b\` hoặc \`#bfdbfe -> #2563eb\`, điểm nhấn \`#dc2626\`, \`#8b5cf6\`).
   - Có đường gióng kích thước nét đứt (\`stroke-dasharray="5,4"\`), mũi tên chiều dài rõ ràng, nhãn thông số/tên điểm *Times New Roman Bold Italic* hoặc *sans-serif* sắc nét có halo trắng \`paint-order="stroke fill" stroke="#ffffff" stroke-width="3.5"\` đặt gọn không chồng đè nét vẽ (không \`<foreignObject>\`, không \`<script>\`, không \`&nbsp;\`).`;

const TEXT_ILLUSTRATION_SVG_RETRY_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['figure_type', 'svg_code'],
  properties: {
    figure_type: {
      type: Type.STRING,
      enum: ['variation_table', 'function_graph', 'geometry', 'diagram'],
    },
    svg_code: { type: Type.STRING },
  },
};

export async function redrawSingleQuestionFigureToSgkWithGemini(params: {
  imageUrl?: string;
  imageBase64?: string;
  mimeType?: string;
  prompt?: string;
  instruction?: string;
  currentSvg?: string;
  subject?: string;
  options?: Array<{ label: string; text: string }>;
  correct_answer?: string;
  solution?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
}): Promise<{
  figure_svg: string;
  variation_table?: VariationTableData;
  function_graph?: FunctionGraphData;
  figure_type?: string;
  modelUsed: string;
}> {
  let base64 = (params.imageBase64 || '').trim();
  let mimeType = (params.mimeType || '').trim();

  if (!base64 && params.imageUrl) {
    const trimmedUrl = params.imageUrl.trim();
    const dataUriMatch = trimmedUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (dataUriMatch) {
      mimeType = mimeType || dataUriMatch[1].toLowerCase();
      base64 = dataUriMatch[2].trim();
    } else if (/^https?:\/\//i.test(trimmedUrl)) {
      const resp = await fetch(trimmedUrl, { signal: AbortSignal.timeout(10_000) });
      if (!resp.ok) {
        throw new Error(`Không tải được ảnh nguồn để dựng lại hình (HTTP ${resp.status}).`);
      }
      mimeType = mimeType || resp.headers.get('content-type') || 'image/png';
      base64 = Buffer.from(await resp.arrayBuffer()).toString('base64');
    }
  }

  const cleanPrompt = (params.prompt || '').trim();
  const cleanInstruction = (params.instruction || '').trim();
  const cleanCurrentSvg = (params.currentSvg || '').trim();

  if (!base64 && !cleanPrompt && !cleanInstruction && !cleanCurrentSvg) {
    throw new Error('Thiếu ảnh nguồn hoặc nội dung câu hỏi để vẽ hình minh họa chuẩn SGK.');
  }

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${cleanPrompt} ${cleanInstruction}`.trim()
  );

  const hasRasterSource = Boolean(base64);
  const sysInstruction = hasRasterSource
    ? HANDWRITTEN_SGK_SYSTEM_RULES
    : ILLUSTRATION_FROM_PROMPT_SYSTEM_RULES;

  const baseParts: Part[] = hasRasterSource
    ? [
        {
          inlineData: {
            data: base64,
            mimeType: mimeType || 'image/png',
          },
        },
        {
          text: [
            `Môn học: ${resolvedSubject}.`,
            `Hãy đọc hình vẽ tay đính kèm${cleanPrompt ? ` (ngữ cảnh đề bài: ${cleanPrompt.slice(0, 800)})` : ''} và dựng lại thành đúng 1 hình chuẩn Sách giáo khoa màu sắc hài hòa trong \`figures[0]\` với \`part: "multiple_choice", index: 0\`.`,
            cleanInstruction ? `YÊU CẦU THÊM CỦA GIÁO VIÊN: ${cleanInstruction}` : '',
            `BẮT BUỘC điền ĐẦY ĐỦ dữ liệu (ví dụ với \`figure_type = "geometry"\` phải có đủ \`points\` >= 3 điểm, \`fills\` tô màu dịu và \`segments\` / \`circles\`; với \`"diagram"\` phải dùng màu sắc đẹp có \`<linearGradient>\`; không giữ nét vẽ tay nguệch ngoạc).`,
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ]
    : [
        {
          text: [
            `MÔN HỌC: ${resolvedSubject}.`,
            cleanPrompt ? `NỘI DUNG CÂU HỎI CẦN VẼ HÌNH MINH HỌA:\n${cleanPrompt.slice(0, 1400)}` : '',
            cleanInstruction
              ? `YÊU CẦU CỤ THỂ TỪ GIÁO VIÊN KHI SỬA / VẼ HÌNH:\n${cleanInstruction}`
              : 'YÊU CẦU: Vẽ hình minh họa trực quan, bố cục cân đối, đẹp mắt, phối màu sắc hài hòa hiện đại (dùng gradient/pastel, nhãn điểm và kích thước rõ nét).',
            cleanCurrentSvg
              ? `MÃ SVG HIỆN TẠI CẦN LÀM ĐẸP / TÔ MÀU / SỬA LẠI:\n${cleanCurrentSvg.slice(0, 3200)}`
              : '',
            'Hãy xuất ĐÚNG 1 hình minh họa chuẩn SGK trong `figures[0]` với `part: "multiple_choice", index: 0`: ưu tiên điền `geometry_figure` (hình học phẳng/không gian), `variation_table` (BBT), `function_graph` (đồ thị), hoặc `svg_code` là vector `<svg viewBox="0 0 380 250" width="360" height="236" xmlns="http://www.w3.org/2000/svg">...</svg>` đầy đủ ký hiệu, góc, lực, nhãn đỉnh và màu sắc hài hòa (KHÔNG để trống cả `svg_code` lẫn dữ liệu hình).',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ];

  const primaryBudgetMs = Math.max(12_000, Math.min(34_000, params.totalBudgetMs ?? 28_000));
  const fallbackContext = {
    prompt: params.prompt,
    options: params.options,
    correct_answer: params.correct_answer,
    solution: params.solution,
    allowExpressionGraphFallback: !hasRasterSource,
  };

  const primaryRes = await generateStructuredJsonWithFallback<{
    figures?: HandwrittenFigureRebuildCandidate[];
    figure_type?: unknown;
    variation_table?: unknown;
    function_graph?: unknown;
    geometry_figure?: unknown;
    svg_code?: unknown;
    figure_svg?: unknown;
    svg?: unknown;
  }>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: baseParts,
    systemInstruction: sysInstruction,
    responseSchema: HANDWRITTEN_SGK_FIGURE_SCHEMA,
    modelChain: GEMINI_FIGURE_MODEL_CHAIN,
    temperature: hasRasterSource ? 0.1 : 0.2,
    firstChunkTimeoutMs: 14_000,
    attemptTimeoutMs: 16_000,
    totalBudgetMs: primaryBudgetMs,
  });

  let modelUsed = primaryRes.modelUsed;
  const first: HandwrittenFigureRebuildCandidate =
    primaryRes.data?.figures?.[0] ||
    (primaryRes.data &&
    typeof primaryRes.data === 'object' &&
    (primaryRes.data.svg_code ||
      primaryRes.data.figure_svg ||
      primaryRes.data.svg ||
      primaryRes.data.geometry_figure ||
      primaryRes.data.function_graph ||
      primaryRes.data.variation_table)
      ? (primaryRes.data as HandwrittenFigureRebuildCandidate)
      : {});
  let compiled = compileHandwrittenSgkFigure(first, fallbackContext);

  // Nếu lần gọi đầu trả khung rỗng, tự động thử lại bằng schema ép buộc svg_code (với text) hoặc đầy đủ điểm/nét (với ảnh)
  if (!compiled.figure_svg) {
    try {
      const retryParts: Part[] = hasRasterSource
        ? [
            baseParts[0],
            {
              text: `${baseParts[1].text}\nLƯU Ý QUAN TRỌNG: Lần trích xuất trước bị thiếu dữ liệu điểm/nét vẽ. Hãy liệt kê đầy đủ từng đỉnh (tên, x, y), các cạnh nối (from, to, dashed), fills hoặc variation_table/function_graph/svg_code hoàn chỉnh trong \`figures[0]\`.`,
            },
          ]
        : [
            {
              text: `${baseParts[0].text}\nLƯU Ý QUAN TRỌNG: Hãy trả về trực tiếp mã SVG hoàn chỉnh \`<svg viewBox="0 0 380 250" width="360" height="236" xmlns="http://www.w3.org/2000/svg">...</svg>\` trong trường \`svg_code\`, phối màu sắc hài hòa (<linearGradient>, mảng màu pastel), đầy đủ nhãn điểm/kích thước/ký hiệu góc vuông/lực rõ nét không chồng đè.`,
            },
          ];
      const retryRes = await generateStructuredJsonWithFallback<
        HandwrittenFigureRebuildCandidate & {
          figures?: HandwrittenFigureRebuildCandidate[];
        }
      >({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        parts: retryParts,
        systemInstruction: sysInstruction,
        responseSchema: hasRasterSource
          ? HANDWRITTEN_SGK_FIGURE_SCHEMA
          : TEXT_ILLUSTRATION_SVG_RETRY_SCHEMA,
        modelChain: GEMINI_FIGURE_MODEL_CHAIN,
        temperature: 0.25,
        firstChunkTimeoutMs: 12_000,
        attemptTimeoutMs: 14_000,
        totalBudgetMs: 16_000,
      });
      const retryCandidate: HandwrittenFigureRebuildCandidate =
        retryRes.data?.figures?.[0] ||
        (retryRes.data as HandwrittenFigureRebuildCandidate) ||
        {};
      const retryCompiled = compileHandwrittenSgkFigure(retryCandidate, fallbackContext);
      if (retryCompiled.figure_svg) {
        compiled = retryCompiled;
        modelUsed = retryRes.modelUsed;
      }
    } catch {
      // Giữ lỗi chuẩn phía dưới nếu lượt dự phòng cũng không dựng được hình
    }
  }

  if (!compiled.figure_svg) {
    throw new Error(
      hasRasterSource
        ? 'AI chưa nhận diện được cấu trúc hình học/đồ thị để dựng lại chuẩn SGK từ ảnh này.'
        : 'AI chưa tạo được hình minh họa hợp lệ cho câu hỏi này. Vui lòng thử lại với mô tả cụ thể hơn.'
    );
  }

  return {
    figure_svg: compiled.figure_svg,
    ...(compiled.variation_table ? { variation_table: compiled.variation_table } : {}),
    ...(compiled.function_graph ? { function_graph: compiled.function_graph } : {}),
    ...(compiled.figure_type ? { figure_type: compiled.figure_type } : {}),
    modelUsed,
  };
}

export type ExamMatrixPartKey = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export interface MatrixSectionPlan {
  part: ExamMatrixPartKey;
  count: number;
  points_per_question: number;
  section_instruction: string;
  level_slots?: CognitiveLevel[];
  question_slots?: MatrixQuestionSpecSlot[];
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

  if (parsed.length > 0) {
    const out = [...parsed];
    while (out.length < safeCount) {
      out.push(out[out.length - 1]);
    }
    return out;
  }

  // Fallback trung tính khi ma trận/mô tả không ghi rõ mức độ cho phần này (tỷ lệ chung 40% NB - 30% TH - 20% VD - 10% VDC)
  const nbCount = Math.round(safeCount * 0.4);
  const thCount = Math.round(safeCount * 0.3);
  const vdCount = Math.round(safeCount * 0.2);
  const vdcCount = Math.max(0, safeCount - nbCount - thCount - vdCount);
  const fallbackSlots: CognitiveLevel[] = [
    ...Array<CognitiveLevel>(nbCount).fill('NB'),
    ...Array<CognitiveLevel>(thCount).fill('TH'),
    ...Array<CognitiveLevel>(vdCount).fill('VD'),
    ...Array<CognitiveLevel>(vdcCount).fill('VDC'),
  ];
  while (fallbackSlots.length < safeCount) {
    fallbackSlots.push('TH');
  }
  return fallbackSlots.slice(0, safeCount);
}

export const VIETNAMESE_LIMIT_SUM_LATEX_RULE = `- Mọi ký hiệu giới hạn trong câu hỏi và lời giải BẮT BUỘC viết dưới dạng \`\\\\lim\\\\limits_{x \\\\to ...}\` (ví dụ: \`\\\\lim\\\\limits_{x \\\\to -3} f(x)\`, \`\\\\lim\\\\limits_{n \\\\to +\\\\infty} u_n\`), tuyệt đối không viết \`\\\\lim_{...}\`; tương tự ký hiệu tổng xích-ma viết \`\\\\sum\\\\limits_{...}^{...}\` để cận nằm đúng chuẩn SGK Việt Nam.`;

const STRICT_MATH_QUALITY_RULES = `BỘ QUY TẮC RÀNG BUỘC CHUYÊN MÔN NGHIÊM NGẶT (BẮT BUỘC TUÂN THỦ 100%):
1. KHÔNG RA CÂU HỎI PHỤ THUỘC HÌNH VẼ THIẾU DỮ LIỆU, CẤM LẶP BẢNG MARKDOWN & ĐỒNG BỘ HÌNH SVG CHUẨN SGK:
   - Tuyệt đối KHÔNG viết "như hình vẽ dưới đây", "như bảng biến thiên dưới đây", "đồ thị", "đường cong" nếu KHÔNG sinh kèm dữ liệu hình trong \`variation_table\`, \`function_graph\` hoặc \`svg_code\`.
   - **Nếu câu hỏi dùng Bảng biến thiên / Bảng xét dấu:** BẮT BUỘC điền dữ liệu vào trường \`variation_table\` và **KIỂM TRA CHÉO TOÁN HỌC 100%**: thứ tự nghiệm hàng \`x\` phải tăng dần từ trái sang phải; trên mỗi khoảng mang dấu \`+\`, giá trị bên trái PHẢI nhỏ hơn giá trị bên phải (tại điểm không xác định \`||\`, giới hạn trái là \`+\\infty\` ở đỉnh và giới hạn phải là \`-\\infty\` ở đáy: \`"+\\infty||-\\infty"\`); trên mỗi khoảng mang dấu \`-\`, giá trị bên trái PHẢI lớn hơn giá trị bên phải (tại \`||\`, \`"-\\infty||+\\infty"\`). **NGHIÊM CẤM chèn thêm bảng Markdown \`| x | ... |\`, bảng HTML hay ký tự mũi tên text vào trong trường \`question_text\`** khi đã dùng \`variation_table\`.
   - **Nếu câu hỏi nhắc đến "đồ thị", "hình vẽ bên dưới", "đường cong", hoặc câu nhận diện đồ thị hàm số:** BẮT BUỘC điền ĐẦY ĐỦ trường \`function_graph\` (gồm \`expression\` chuẩn toán như \`x^3 - 3*x + 2\` hoặc \`(2*x - 1)/(x + 1)\`, miền \`x_min\`, \`x_max\`, \`y_min\`, \`y_max\`, \`asymptotes_x\`, \`asymptotes_y\` và danh sách \`key_points\` có \`(x, y)\` nằm ĐÚNG trên biểu thức \`expression\` để gióng nét đứt tọa độ). Không bao giờ để \`function_graph = null\` khi câu hỏi có nhắc đồ thị/đường cong!
   - **Nếu câu hỏi Hình học không gian / Hình học phẳng cần hình minh họa:** điền \`svg_code\` là mã \`<svg viewBox="0 0 380 280" ...>...</svg>\` nền trắng sạch KHÔNG khung viền ngoài, giữ toàn bộ nét vẽ + tên điểm nằm gọn trong vùng an toàn \`x: 40..340, y: 34..246\` để nhãn không chạm mép. Dựng đúng chuẩn giả thiết (cạnh/đường cao vuông góc đáy phải thẳng đứng), **có màu sắc SGK Kết nối tri thức hài hòa** (tô nhạt mặt đáy/thiết diện \`fill="#dbeafe"\` hoặc \`#fef3c7\` \`fill-opacity="0.35"\`; cạnh thấy \`#1e293b\` \`1.6px\`; cạnh khuất \`#475569\` \`stroke-dasharray="5,4"\`; đường cao & ký hiệu góc vuông \`8x8\` nổi bật \`#dc2626\`/\`#0284c7\`; chấm tròn đỉnh \`<circle r="2.4" fill="#0f172a" stroke="#ffffff" stroke-width="0.9"/>\`). **TÊN ĐIỂM PHẢI RÕ RÀNG CHUẨN CHỈ:** ghi đủ mọi đỉnh ($S, A, B, C, D, A', B', H, O, M, N...$) bằng *Times New Roman Italic Bold* \`15px\` \`#0f172a\`, bắt buộc có halo trắng \`paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"\`, đặt cách đỉnh \`11-16px\` ra phía ngoài hình, tuyệt đối không để chữ cắt nét hay chồng nhau.
   - **Nếu là bài toán thực tế có hình minh họa** (cầu vòm parabol, thuyền/hải đăng, bồn chứa nước nón/trụ/cầu, thang tựa tường, cánh đồng, sân vận động, tên lửa/quỹ đạo, hộp tối ưu, thí nghiệm...): vẽ minh họa \`svg_code\` **CHỈNH CHU, CHUYÊN NGHIỆP, MÀU SẮC ĐẸP BẮT MẮT THAY VÌ ĐEN TRẮNG** (\`viewBox="0 0 400 260"\`, KHÔNG khung viền chữ nhật đen bao ngoài; phối lớp bầu trời/nước/cảnh vật/vật thể bằng \`<defs><linearGradient>...\` hoặc mảng màu hài hòa \`#2563eb\`, \`#0ea5e9\`, \`#10b981\`, \`#f59e0b\`, \`#dc2626\`, \`#8b5cf6\`, \`fill-opacity\`; kẻ đường gióng kích thước nét đứt rõ ràng; chữ chú thích/nhãn kích thước có halo trắng dễ đọc; KHÔNG dùng \`<foreignObject>\`, \`<script>\` hay \`&nbsp;\`).
2. ĐIỀU KIỆN XÁC ĐỊNH & TÍNH DUY NHẤT CỦA ĐÁP ÁN:
   - Mọi phương trình, bất phương trình, hàm số, bài toán thực tế đều phải có điều kiện xác định chặt chẽ.
   - Với Trắc nghiệm 4 lựa chọn (A, B, C, D): chỉ được phép có DUY NHẤT 1 phương án đúng; 3 phương án nhiễu phải sai rõ ràng về bản chất toán học (không mập mờ, không làm tròn gây trùng hoặc gần trùng đáp án).
3. BẢNG THỐNG KÊ / MẪU SỐ LIỆU GHÉP NHÓM DẠNG NGANG TIẾT KIỆM GIẤY:
   - Bảng số liệu thống kê (nhóm/khoảng, giá trị, tần số...) BẮT BUỘC viết theo **BẢNG NGANG 2-3 HÀNG** (Hàng 1 là tên các nhóm/khoảng hoặc giá trị x_i; Hàng 2 là tần số n_i tương ứng), tuyệt đối KHÔNG kẻ bảng dọc 2 cột dài tốn giấy.
4. TÍNH HỢP LÝ THỰC TIỄN & QUY ƯỚC LÀM TRÒN RÕ RÀNG (KHÔNG GƯỢNG ÉP SỐ CHẴN MÁY MÓC):
   - Với bài toán gắn bối cảnh thực tế (vật lý, kỹ thuật, tài chính, thống kê, tối ưu...): KHÔNG gượng ép số liệu phải ra số nguyên hay số đẹp nhân tạo; miễn là ĐÚNG BẢN CHẤT, CÓ NGHĨA VẬT LÝ/THỰC TẾ và KHÔNG VI PHẠM ĐIỀU KIỆN (quãng đường, thời gian, vận tốc, dung tích, chi phí, số lượng nguyên với người/vật...).
   - Khi tính nháp các bài có tổng nhiều số hạng (như bảng tần số, phương sai, kỳ vọng, tích phân từng phần), PHẢI tính và viết rõ từng tích trung gian rồi cộng lần lượt.
   - Nếu là bài toán thực tế có thể ra số thập phân lẻ (đặc biệt ở Phần III Trả lời ngắn), BẮT BUỘC nêu rõ quy tắc làm tròn ngay cuối đề bài (VD: làm tròn kết quả đến hàng phần mười hoặc hàng đơn vị).
5. BÁM SÁT ĐÚNG PHÂN PHỐI CHƯƠNG TRÌNH HỌC KỲ 1 / HỌC KỲ 2 & CHUẨN KÝ HIỆU SGK VIỆT NAM:
   - Không ra kiến thức vượt chương trình hoặc kiến thức của kỳ sau (VD: không đưa Tích phân, Oxyz của HK2 vào đề kiểm tra HK1).
   ${VIETNAMESE_LIMIT_SUM_LATEX_RULE}`;

export function inferCognitiveLevelFromCustomInstruction(
  customInstruction?: string | null
): CognitiveLevel | undefined {
  const instr = (customInstruction || '').trim();
  if (!instr) return undefined;
  if (/(?:vận\s*dụng\s*cao|\bVDC\b)/i.test(instr)) return 'VDC';
  if (/(?:vận\s*dụng(?:\s*thấp)?|\bVD\b)/i.test(instr)) return 'VD';
  if (/(?:thông\s*hiểu|\bTH\b)/i.test(instr)) return 'TH';
  if (/(?:nhận\s*biết|\bNB\b)/i.test(instr)) return 'NB';
  return undefined;
}

export const COLORFUL_ILLUSTRATION_DIRECTIVE = `QUY CHUẨN VẼ HÌNH MINH HỌA ĐẸP & MÀU SẮC ĐẸP MẮT (ÁP DỤNG CHO MỌI MÔN KHI CÂU HỎI CÓ HOẶC YÊU CẦU VẼ HÌNH):
- NẾU ma trận, bản đặc tả, mô tả đề thi, hoặc yêu cầu sửa câu hỏi có nhắc vẽ hình minh họa / sơ đồ / đồ thị / hình học / bối cảnh thực tế -> BẮT BUỘC điền 1 trong 4 trường hình: \`variation_table\`, \`function_graph\`, \`geometry_figure\`, hoặc \`svg_code\` (tuyệt đối KHÔNG bỏ trống cả 4!).
- **ƯU TIÊN SỐ 1 CHO HÌNH HỌC PHẲNG & KHÔNG GIAN (hình chóp, lăng trụ, hình hộp, nón, trụ, cầu, tam giác, tứ giác, đường tròn):** BẮT BUỘC ưu tiên điền đối tượng \`geometry_figure\` (và đặt \`svg_code: null\`) để hệ thống dựng chuẩn đường cao thẳng đứng 90°, nét khuất đứt đoạn, tô mặt đáy/thiết diện pastel (\`#dbeafe\`, \`#fef3c7\`, \`#dcfce7\`), chấm đỉnh và nhãn điểm có halo trắng không bao giờ đè chữ!
- **Hình minh họa thực tế, Vật lý, Hóa học, Sinh học, Công nghệ, Địa lý (\`svg_code\`):** NGHIÊM CẤM vẽ nét đen-trắng đơn điệu (\`stroke="#000"\`, \`fill="none"\`). BẮT BUỘC dùng \`<defs><linearGradient>...</linearGradient></defs>\` và phối ít nhất 3–4 gam màu tươi sáng hài hòa (\`#2563eb\`, \`#0ea5e9\`, \`#10b981\`, \`#f59e0b\`, \`#dc2626\`, \`#8b5cf6\`), đường gióng kích thước nét đứt rõ ràng, nhãn thông số/tên điểm sắc nét có halo trắng \`paint-order="stroke fill" stroke="#ffffff" stroke-width="3.5"\` không đè nét vẽ, không khung viền đen bao ngoài.`;

export const VISUAL_JSON_SCHEMA_NOTE = `TÙY CHỌN DỮ LIỆU HÌNH VẼ CHUẨN SGK (ĐỂ \`null\` NẾU CÂU KHÔNG CẦN HÌNH):
- \`"cognitive_level"\`: bắt buộc 1 trong 4 mã \`"NB"\` | \`"TH"\` | \`"VD"\` | \`"VDC"\` đúng vị trí ma trận.
- \`"variation_table"\`: BẮT BUỘC điền khi câu có Bảng biến thiên / Xét dấu. Mẫu hàm đa thức: \`{ "x_values": ["-\\\\infty", "-1", "1", "+\\\\infty"], "y_prime_signs": ["+", "0", "-", "0", "+"], "y_values": ["-\\\\infty", "4", "0", "+\\\\infty"], "asymptotes": [] }\`. Mẫu hàm phân thức có tiệm cận đứng \`x = 1\`: nếu \`y'\` mang dấu \`+\` thì \`{ "x_values": ["-\\\\infty", "1", "+\\\\infty"], "y_prime_signs": ["+", "||", "+"], "y_values": ["4", "+\\\\infty||-\\\\infty", "4"], "asymptotes": ["1"] }\` (nếu \`y'\` mang dấu \`-\` thì \`y_values\` tại \`||\` PHẢI là \`"-\\\\infty||+\\\\infty"\`). Kiểm tra chéo: thứ tự \`x_values\` tăng dần; khoảng dấu \`+\` giá trị trái < phải; khoảng dấu \`-\` giá trị trái > phải. KHI ĐÃ ĐIỀN \`variation_table\`, NGHIÊM CẤM lặp lại bảng \`| x | ... |\` trong \`question_text\`!
- \`"function_graph"\`: BẮT BUỘC điền bất cứ khi nào câu nhắc "đồ thị", "hình vẽ bên dưới", "đường cong", hoặc nhận diện đồ thị hàm số: \`{ "expression": "x^3 - 3*x + 2", "x_min": -3, "x_max": 3, "y_min": -2, "y_max": 6, "asymptotes_x": [], "asymptotes_y": [], "key_points": [{ "x": -1, "y": 4, "dashed_to_axes": true }, { "x": 1, "y": 0, "dashed_to_axes": true }] }\` (mọi điểm trong \`key_points\` phải thỏa \`y = expression\`).
- \`"geometry_figure"\`: Dành cho Hình học phẳng & không gian (\`{ "y_down": true, "points": [{ "name": "S", "x": 180, "y": 80 }, { "name": "A", "x": 180, "y": 420 }, ...], "segments": [{ "from": "S", "to": "A", "dashed": true }, ...], "fills": [{ "points": ["A", "B", "C", "D"], "fill": "#dbeafe", "opacity": 0.35 }], "right_angles": [{ "vertex": "A", "from": "S", "to": "D" }], "angle_arcs": [], "circles": [] }\`) — hệ thống tự dựng hình 3D/2D tô màu pastel đẹp, đường cao thẳng đứng, nét khuất đứt đoạn và tên điểm không chồng đè!
- \`"svg_code"\`: chuỗi \`"<svg viewBox=\\"0 0 400 260\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>"\` nền sạch KHÔNG khung viền chữ nhật đen bao ngoài; **BẮT BUỘC VẼ ĐẸP VÀ CÓ MÀU SẮC HÀI HÒA ĐẸP MẮT** (tuyệt đối tránh nét đen trắng đơn điệu): với **bài toán thực tế / Vật lý / Hóa / Sinh / Công nghệ / Địa lý**, dùng \`<defs><linearGradient>...</linearGradient></defs>\` phối mảng màu tươi sáng tự nhiên (\`#2563eb\`, \`#0ea5e9\`, \`#10b981\`, \`#f59e0b\`, \`#dc2626\`, \`#8b5cf6\`, \`fill-opacity\`), cảnh nền trời/nước/dụng cụ/vật thể + đường gióng kích thước rõ ràng; với **hình học không gian/phẳng**, tô nhạt mặt đáy/thiết diện \`fill="#dbeafe"\`/\`#fef3c7\`/\`#dcfce7\` \`fill-opacity="0.35"\`, cạnh thấy \`1.6px\` \`#1e293b\`, cạnh khuất \`#475569\` \`stroke-dasharray="5,4"\`, góc vuông \`8x8\` & đường cao \`#dc2626\`/\`#0284c7\`, chấm đỉnh \`<circle r="2.4" fill="#0f172a" stroke="#ffffff" stroke-width="0.9"/>\`, và **tên mọi điểm rõ nét** \`Times New Roman Italic Bold 15px\` có \`paint-order="stroke" stroke="#ffffff" stroke-width="4"\` đặt ngoài đỉnh \`11-16px\` trong vùng \`x: 40..360, y: 34..228\`, không \`<foreignObject>\` hay \`&nbsp;\`.
- \`"shared_passage_id"\`, \`"shared_passage_title"\`, \`"shared_passage"\`: BẮT BUỘC dùng khi nhiều câu liên tiếp chia sẻ chung 1 đoạn đọc hiểu / bài thơ / đoạn điền khuyết / tư liệu / thí nghiệm (VD Ngữ văn Đọc hiểu, Tiếng Anh Reading/Cloze). Các câu dùng chung PHẢI mang cùng \`shared_passage_id\` (VD \`"reading-1"\`), chỉ cần điền nguyên văn đoạn ngữ liệu vào \`shared_passage\` ở câu đầu nhóm (hoặc giống hệt nhau trong cùng nhóm) và KHÔNG lặp lại cả đoạn văn dài vào \`question_text\` từng câu con; câu hỏi độc lập để \`null\`.`;

export function getSubjectExpertPersona(
  subject: ExamSubject,
  role: 'exam' | 'matrix' | 'parse' | 'similar' | 'solve' | 'hsg' = 'exam'
): string {
  const roleMap: Record<typeof role, string> = {
    exam: `chuyên gia biên soạn đề thi môn ${subject} THPT Việt Nam theo Chương trình GDPT 2018 (bộ sách Kết nối tri thức với cuộc sống) và chuẩn cấu trúc Bộ GD&ĐT`,
    matrix: `chuyên gia lập ma trận đề thi môn ${subject} THPT Việt Nam theo chương trình GDPT 2018 và cấu trúc Bộ GD&ĐT`,
    parse: `chuyên gia số hóa và bóc tách đề thi môn ${subject} THPT Việt Nam với độ chính xác nguyên văn 100%`,
    similar: `chuyên gia biên soạn mã đề thi tương tự môn ${subject} chuẩn Bộ GD&ĐT Việt Nam`,
    solve: `giáo sư chuyên gia giải đề môn ${subject} THPT & Học sinh giỏi Việt Nam`,
    hsg: `Trưởng ban ra đề & chấm thi Học sinh giỏi môn ${subject} THPT Việt Nam`,
  };
  return roleMap[role];
}

export function getSubjectDomainQualityRules(
  subject: ExamSubject,
  omitAuditFieldInstructions = false
): string {
  switch (subject) {
    case 'Toán học':
      return STRICT_MATH_QUALITY_RULES;

    case 'Vật lý':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN VẬT LÝ (GDPT 2018 - CHUẨN BGD):
1. ĐƠN VỊ SI & CÔNG THỨC VẬT LÝ CHÍNH XÁC:
   - Sử dụng thống nhất hệ đơn vị SI chuẩn (m/s, kg, J, Pa, K, $^\circ\\text{C}$, T, $\\text{Wb}$, MeV, $\\Omega$, A, V) và hằng số vật lý chuẩn trong SGK GDPT 2018 (Vật lý nhiệt, Khí lý tưởng, Từ trường, Vật lý hạt nhân, Dao động & Sóng).
   - Mọi biểu thức, đại lượng vật lý và đơn vị phức hợp bọc bằng LaTeX \`$...$\` hoặc \`$$...$$\` (escape 2 backslash trong JSON).
2. THÍ NGHIỆM, ĐỒ THỊ & BẢNG SỐ LIỆU:
   - Câu Đúng/Sai nên gắn với mô hình thí nghiệm thực hành, dụng cụ đo, đồ thị biến thiên hoặc bảng số liệu đo đạc thực nghiệm.
   - Bảng số liệu dùng BẢNG NGANG Markdown \`| Đại lượng | ... |\`. Nếu dùng đồ thị \`function_graph\` hoặc sơ đồ mạch/thí nghiệm \`svg_code\`, phải khớp 100% số liệu bài toán; không nhắc "như hình dưới đây" khi chưa có hình.
3. TRẢ LỜI NGẮN & TÍNH DUY NHẤT:
   - Ghi rõ quy tắc làm tròn cuối câu Trả lời ngắn (VD: làm tròn đến hàng phần mười); \`correct_answer\` chỉ ghi con số duy nhất không kèm đơn vị.
   - Với Trắc nghiệm 4 phương án: chỉ có duy nhất 1 đáp án đúng, 3 phương án nhiễu hợp lý về bản chất vật lý.`;

    case 'Hóa học':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN HÓA HỌC (GDPT 2018 - DANH PHÁP IUPAC & \\ce{...}):
1. DANH PHÁP IUPAC MỚI THEO CHƯƠNG TRÌNH GDPT 2018:
   - BẮT BUỘC dùng tên gọi hóa học tiếng Việt chuẩn IUPAC mới (VD: sodium, potassium, calcium, magnesium, iron, copper, aluminum, hydrochloric acid, sulfuric acid, nitric acid, acetic acid, ester, amine, glucose, ethanol, ethyl acetate...), KHÔNG dùng tên cũ lỗi thời (natri, kali, sắt, axit axetic, este...).
2. KÝ HIỆU HÓA HỌC CHUẨN \\ce{...} (BẮT BUỘC):
   - Bọc TẤT CẢ công thức phân tử, ion, đồng vị, trạng thái và phương trình phản ứng bằng \`\\ce{...}\` đặt trong \`$...$\` hoặc \`$$...$$\` (nhớ escape 2 backslash trong JSON: \`"$\\\\ce{H2SO4}$"\`, \`"$\\\\ce{Fe^3+}$"\`, \`"$$\\\\ce{CH3COOH + C2H5OH <=>[$\\\\text{H}_2\\\\text{SO}_4\\\\text{ đặc}, t^\\\\circ$] CH3COOC2H5 + H2O}$$" \`).
3. CÂN BẰNG PHẢN ỨNG & TÍNH TOÁN HÓA HỌC CHÍNH XÁC 100%:
   - Mọi phương trình hóa học phải cân bằng đúng hệ số, rõ điều kiện nhiệt độ/xúc tác/môi trường.
   - Các bài toán mol, bảo toàn khối lượng, bảo toàn electron, bảo toàn điện tích, hiệu suất, pH, chuẩn độ phải tính chính xác tuyệt đối và ghi rõ quy tắc làm tròn nếu là Trả lời ngắn.`;

    case 'Sinh học':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN SINH HỌC (GDPT 2018 - CHUẨN BGD):
1. THUẬT NGỮ & CƠ CHẾ DI TRUYỀN - SINH THÁI CHUẨN:
   - Dùng đúng thuật ngữ sinh học GDPT 2018 (DNA, mRNA, tRNA, rRNA, nucleotit, triplet, codon, anticodon, operon Lac, Hardy-Weinberg, ổ sinh thái, diễn thế sinh thái).
   - Mọi công thức, tỷ lệ kiểu gen, tần số alen $p, q$, phần trăm hoán vị gen bọc trong \`$...$\`.
2. THÍ NGHIỆM, PHẢ HỆ & BẢNG SỐ LIỆU:
   - Phần Đúng/Sai ưu tiên gắn thí nghiệm sinh học, bảng số liệu quần thể/sinh thái (dùng bảng Markdown ngang) hoặc sơ đồ phả hệ rõ ràng bằng \`svg_code\` (hoặc mô tả đầy đủ từng thế hệ I, II, III).
   - Tính toán xác suất di truyền, số nucleotit, cân bằng di truyền chính xác tuyệt đối; câu Trả lời ngắn ghi rõ quy tắc làm tròn.`;

    case 'Tin học':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN TIN HỌC (GDPT 2018 - PYTHON, SQL, HTML/CSS, MẠNG & AI):
1. NỘI DUNG BÁM SÁT GDPT 2018:
   - Phủ chuẩn các chủ đề: Trí tuệ nhân tạo (AI), Kết nối mạng & giao thức, Đạo đức pháp luật trong môi trường số, Tạo trang web (HTML/CSS), Cơ sở dữ liệu quan hệ & SQL, Lập trình Python & Thuật toán.
2. ĐỊNH DẠNG ĐOẠN MÃ NGUỒN SẠCH ĐẸP:
   - Mọi đoạn mã Python, SQL, HTML/CSS phải bọc trong code block Markdown (\`\`\`python ... \`\`\`, \`\`\`sql ... \`\`\`, \`\`\`html ... \`\`\`) thụt lề chuẩn, chạy đúng logic. KHÔNG thả thẻ HTML thô như \`<img>\`, \`<br>\` ra ngoài code block gây hỏng hiển thị web.
3. TRUY VẾT OUTPUT & TRUY VẤN CHÍNH XÁC 100%:
   - Với câu đọc hiểu code Python/HTML/SQL (TNKQ, Đúng/Sai, Trả lời ngắn): tự chạy tay/kiểm tra từng vòng lặp, giá trị biến, phép nối bảng JOIN/WHERE ${omitAuditFieldInstructions ? 'trước khi ghi kết quả và giải thích ngắn gọn trong `explanation`' : 'trong `step_by_step_solution`'} để đảm bảo kết quả đúng tuyệt đối.`;

    case 'Ngữ văn':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN NGỮ VĂN (GDPT 2018 - CẤU TRÚC TỰ LUẬN MỚI BGD):
1. CẤU TRÚC ĐỀ THI CHUẨN NGỮ VĂN (100% TỰ LUẬN TRỪ KHI MA TRẬN YÊU CẦU KHÁC):
   - Gồm 2 phần chính đưa vào mảng \`essay\`:
     + **Phần I. Đọc hiểu (thường 4,0 điểm, 4–5 câu):** Chọn hoặc biên soạn 01 văn bản ngữ liệu ngoài SGK hay, chuẩn mực, giàu giá trị nhân văn (văn bản văn học, thơ, nghị luận hoặc văn bản thông tin, có nguồn tác giả hợp lệ).
     + **Phần II. Viết (thường 6,0 điểm):** Gồm câu Viết đoạn văn Nghị luận xã hội (~200 chữ, 2,0 điểm) và/hoặc câu Viết bài văn Nghị luận văn học (~600 chữ, 4,0 điểm), đúng điểm số phân bổ từng câu theo ma trận.
2. NHÓM NGỮ LIỆU ĐỌC HIỂU BẰNG \`shared_passage\` (BẮT BUỘC):
   - Đưa TOÀN BỘ ngữ liệu Đọc hiểu vào \`shared_passage\` với cùng \`shared_passage_id: "doc-hieu-1"\` và \`shared_passage_title: "I. ĐỌC HIỂU"\` cho nhóm câu Đọc hiểu (chỉ điền đầy đủ ở câu đầu nhóm, không lặp lại ngữ liệu dài vào \`question_text\` của các câu 1, 2, 3, 4, 5).
   - Câu hỏi Đọc hiểu đi từ Nhận biết (thể thơ, ngôi kể, phương thức biểu đạt, chi tiết) -> Thông hiểu (tác dụng biện pháp tu từ, ý nghĩa hình ảnh/câu văn) -> Vận dụng (thông điệp, bài học rút ra).
3. HƯỚNG DẪN CHẤM (\`solution\` & \`rubric\`) CHI TIẾT BẬC 0.25Đ - 0.5Đ:
   - Mục \`solution\` viết rõ gợi ý trả lời mạch lạc (hoặc dàn ý mẫu + đoạn văn/bài văn gợi ý chuẩn mực cho phần Viết).
   - Mục \`rubric\` PHẢI tách rõ từng tiêu chí chấm điểm nhỏ đến \`0.25\` hoặc \`0.5\` điểm (Hình thức & dung lượng, Xác định đúng vấn đề nghị luận, Mở bài, từng Luận điểm Thân bài kèm dẫn chứng/lập luận, Kết bài, Chính tả/Diễn đạt, Sáng tạo) sao cho tổng điểm các bước trong \`rubric\` BẰNG CHÍNH XÁC \`points\` của câu đó.`;

    case 'Tiếng Anh':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN TIẾNG ANH (GDPT 2018 - CẤU TRÚC BGD):
1. CHUẨN DẠNG BÀI TIẾNG ANH GDPT 2018:
   - Bao phủ đúng các dạng bài theo yêu cầu: Phonetics (dùng thẻ \`<u>...</u>\` gạch chân phần phát âm, VD \`th<u>i</u>nk\`, \`<u>ch</u>emistry\`), Word Stress, Lexico-Grammar, Notice/Leaflet Cloze Test, Utterance/Letter/Paragraph Arrangement (đánh dấu a, b, c, d, e xuống dòng rõ ràng), Passage Cloze Test, Reading Comprehension, và Writing (\`essay\`, nếu ma trận có).
   - Sử dụng tiếng Anh tự nhiên, chính xác chuẩn B2–C1 học thuật, chỉ có DUY NHẤT 1 phương án đúng.
2. BẮT BUỘC DÙNG \`shared_passage\` CHO BÀI ĐIỀN TỪ (CLOZE) & ĐỌC HIỂU (READING):
   - Tất cả câu hỏi con thuộc cùng một bài Cloze Test hay Reading Comprehension PHẢI gán chung \`shared_passage_id\` (VD \`"cloze-1"\`, \`"reading-1"\`), \`shared_passage_title\` (VD \`"Read the following passage and mark the letter A, B, C, or D on your answer sheet to indicate the correct answer to each of the following questions."\`), và \`shared_passage\` chứa TOÀN BỘ đoạn văn bản tiếng Anh (đánh dấu chỗ trống \`(1) _____\`, \`(2) _____\` nếu là Cloze).
   - Trong \`question_text\` của từng câu hỏi con CHỈ ghi câu hỏi ngắn hoặc \`Question 1 (blank 1):\` — TUYỆT ĐỐI KHÔNG chép lặp lại cả đoạn đọc hiểu vào trong mỗi câu!
3. GIẢI THÍCH & RUBRIC WRITING:
   - \`explanation\` giải thích rõ bằng tiếng Việt: cung cấp phiên âm IPA (với câu Phát âm/Trọng âm), nghĩa từ vựng/cấu trúc ngữ pháp và trích dẫn câu chứng cứ trong đoạn đọc hiểu.
   - Nếu có câu Tự luận Writing (\`essay\`): \`rubric\` chấm theo đúng 4 tiêu chí chuẩn (*Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy*).`;

    case 'Lịch sử':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN LỊCH SỬ (GDPT 2018 - CHUẨN BGD):
1. CHÍNH XÁC TUYỆT ĐỐI SỰ KIỆN, MỐC THỜI GIAN & VĂN KIỆN:
   - Mọi sự kiện lịch sử Việt Nam và Thế giới phải đúng tuyệt đối ngày/tháng/năm, tên hội nghị/hiệp định/văn kiện, tên nhân vật và bối cảnh lịch sử theo SGK GDPT 2018 (Kết nối tri thức).
2. TƯ LIỆU LỊCH SỬ XÁC THỰC Ở PHẦN II ĐÚNG/SAI & ĐỌC HIỂU:
   - Mỗi câu Đúng/Sai (hoặc nhóm câu gắn tư liệu) PHẢI cung cấp đoạn trích tư liệu lịch sử xác thực (trong \`prompt\` hoặc \`shared_passage\`), đặt rõ tên văn kiện/tác giả/năm, bảo đảm đủ 4 ý a, b, c, d đánh giá từ nhận diện thông tin tư liệu đến phân tích nguyên nhân, ý nghĩa, bài học lịch sử.
3. GIẢI THÍCH ĐỐI CHIẾU RÕ RÀNG:
   - Trường \`explanation\` chỉ rõ căn cứ sử học chứng minh phương án đúng hoặc từng ý Đúng/Sai.`;

    case 'Địa lý':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN ĐỊA LÝ (GDPT 2018 - SỐ LIỆU & TÍNH TOÁN):
1. BẢNG SỐ LIỆU & ĐỊA DANH CHUẨN XÁC:
   - Các bảng số liệu khí hậu, dân số, cơ cấu kinh tế, sản lượng các ngành/vùng dùng BẢNG NGANG Markdown chuẩn, số liệu hợp lý và nhất quán.
2. CÂU TRẢ LỜI NGẮN TÍNH TOÁN CHỈ TIÊU ĐỊA LÝ:
   - Các câu Phần III Trả lời ngắn tính toán mật độ dân số, tốc độ tăng trưởng (%), tỉ trọng cơ cấu (%), cán cân xuất nhập khẩu, biên độ nhiệt, năng suất... PHẢI nêu công thức và ghi rõ quy tắc làm tròn kết quả ngay cuối đề bài; đáp án \`correct_answer\` chỉ ghi con số duy nhất.
3. ĐÚNG/SAI GẮN SỐ LIỆU & PHÂN TÍCH VÙNG KINH TẾ:
   - Câu Đúng/Sai gắn với bảng số liệu hoặc bối cảnh vùng kinh tế Việt Nam / địa lý tự nhiên để đánh giá khả năng đọc số liệu, nhận xét biểu đồ và giải thích nguyên nhân địa lý.`;

    case 'GDKT & PL':
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN GIÁO DỤC KINH TẾ & PHÁP LUẬT (GDPT 2018):
1. GẮN CHẶT TÌNH HUỐNG THỰC TIỄN KINH TẾ - PHÁP LÝ:
   - Câu hỏi Vận dụng và Phần II Đúng/Sai BẮT BUỘC gắn với tình huống đời sống cụ thể (doanh nghiệp, thuế, bảo hiểm, lạm phát, thất nghiệp, hợp đồng lao động, quyền công dân, luật dân sự/hôn nhân/quốc tế) có chủ thể và hành vi rõ ràng.
2. CHÍNH XÁC QUY ĐỊNH PHÁP LUẬT & KHÁI NIỆM KINH TẾ:
   - Đáp án và \`explanation\` / \`rubric\` viện dẫn đúng quy định pháp luật hiện hành của Việt Nam và kiến thức kinh tế học trong SGK Kết nối tri thức GDPT 2018, phân tích minh bạch vì sao mỗi chủ thể đúng hay vi phạm.`;

    case 'Công nghệ':
    default:
      return `BỘ QUY TẮC CHUYÊN MÔN MÔN CÔNG NGHỆ (GDPT 2018 — SGK KẾT NỐI TRI THỨC):
1. BÁM SÁT NỘI DUNG KỸ THUẬT, CÔNG NGHỆ & ĐỜI SỐNG:
   - Câu hỏi bám sát chương trình Công nghệ GDPT 2018 (Thiết kế và Công nghệ, Công nghệ cơ khí, Công nghệ điện – điện tử, Công nghệ trồng trọt, Công nghệ lâm nghiệp – thủy sản, Công nghệ chăn nuôi).
2. TÌNH HUỐNG THỰC TIỄN SẢN XUẤT, KỸ THUẬT & AN TOÀN LAO ĐỘNG:
   - Câu Đúng/Sai và Tự luận gắn với quy trình thiết kế kỹ thuật, bản vẽ kỹ thuật, mạch điện 1 pha / 3 pha, mạch điện tử số, thông số cây trồng / vật nuôi hoặc an toàn điện – cơ khí thực tế.
3. ĐÁP ÁN & LỜI GIẢI CHUẨN XÁC:
   - Đáp án và \`explanation\` / \`rubric\` dẫn chứng đúng quy trình kỹ thuật, tiêu chuẩn TCVN và công thức tính toán trong SGK Kết nối tri thức.`;
  }
}

export function getSubjectSolutionAndVerificationRules(
  subject: ExamSubject,
  conciseMode: boolean,
  omitAuditFieldInstructions = false
): string {
  if (subjectUsesPythonCodeExecution(subject)) {
    const chemAddendum = omitAuditFieldInstructions
      ? subject === 'Hóa học'
        ? '\n3. QUY CHUẨN HÓA HỌC: Luôn viết cân bằng phản ứng dạng $\\ce{...}$ và bảo toàn khối lượng/nguyên tố/electron.'
        : subject === 'Vật lý'
        ? '\n3. QUY CHUẨN VẬT LÝ: Đổi đúng đơn vị SI và ghi rõ quy tắc làm tròn.'
        : ''
      : subject === 'Hóa học'
      ? '\n4. QUY CHUẨN HÓA HỌC: Luôn viết cân bằng phản ứng dạng $\\ce{...}$ và kiểm tra bảo toàn khối lượng/nguyên tố/electron trước khi chốt đáp số.'
      : subject === 'Vật lý'
      ? '\n4. QUY CHUẨN VẬT LÝ: Kiểm tra đổi đúng đơn vị SI và quy tắc làm tròn trước khi chốt đáp số.'
      : '';
    if (omitAuditFieldInstructions) {
      return `${FAST_CODE_SOLUTION_RULES}${chemAddendum}`;
    }
    return `${conciseMode ? CONCISE_MATRIX_SOLUTION_RULES : EXPLICIT_SOLUTION_AND_VERIFICATION_RULES}${chemAddendum}`;
  }

  if (subject === 'Ngữ văn') {
    if (omitAuditFieldInstructions) {
      return `QUY TẮC LỜI GIẢI & BIỂU ĐIỂM MÔN NGỮ VĂN:
- Trường "solution" trình bày đáp án chuẩn mực, rõ từng ý Đọc hiểu hoặc dàn ý chi tiết (Mở - Thân - Kết + đoạn/bài viết tham khảo) cho phần Viết.
- Trường "rubric" PHẢI chia nhỏ điểm tới 0.25 hoặc 0.5 điểm theo từng tiêu chí (Hình thức, Mở bài, từng Luận điểm Thân bài, Kết bài, Diễn đạt/Chính tả, Sáng tạo) có tổng bằng ĐÚNG điểm của câu.`;
    }
    return conciseMode
      ? `QUY TẮC LỜI GIẢI & BIỂU ĐIỂM MÔN NGỮ VĂN:
- Trường "step_by_step_solution" tóm tắt ngắn gọn hướng phân tích/dàn ý trọng tâm.
- Trường "solution" trình bày đáp án chuẩn mực, rõ từng ý Đọc hiểu hoặc dàn ý chi tiết (Mở - Thân - Kết + đoạn/bài viết tham khảo) cho phần Viết.
- Trường "rubric" PHẢI chia nhỏ điểm tới 0.25 hoặc 0.5 điểm theo từng tiêu chí (Hình thức, Mở bài, từng Luận điểm Thân bài, Kết bài, Diễn đạt/Chính tả, Sáng tạo) có tổng bằng ĐÚNG điểm của câu.`
      : `QUY TẮC LỜI GIẢI & BIỂU ĐIỂM CHUẨN BGD MÔN NGỮ VĂN:
- Trường "step_by_step_solution": phân tích yêu cầu đề, chỉ rõ từ khóa lệnh hỏi, phương thức/biện pháp/luận điểm cần đạt.
- Trường "solution": trình bày lời giải chi tiết chuẩn sư phạm (với Viết: nêu đủ Mở đoạn/Mở bài, các luận điểm triển khai có dẫn chứng, Kết đoạn/Kết bài và gợi ý diễn đạt hay).
- Trường "rubric": chia biểu điểm từng tiêu chí rõ ràng bậc 0.25–0.5 điểm, tổng các bước BẮT BUỘC bằng chính xác points của câu.`;
  }

  if (subject === 'Tiếng Anh') {
    if (omitAuditFieldInstructions) {
      return `QUY TẮC LỜI GIẢI MÔN TIẾNG ANH:
- Phần I Trắc nghiệm: "correct_answer" CHỈ ghi 1 ký tự A/B/C/D; "explanation" ngắn gọn 2–4 dòng bằng tiếng Việt giải thích quy tắc ngữ pháp/từ vựng/IPA hoặc dẫn chứng trong đoạn văn và chốt "Chọn ...".
- Nếu có Tự luận Writing: "solution" cung cấp bài/câu viết mẫu chuẩn B2-C1; "rubric" chia theo 4 tiêu chí (Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy).`;
    }
    return conciseMode
      ? `QUY TẮC LỜI GIẢI MÔN TIẾNG ANH:
- Phần I Trắc nghiệm: "correct_answer" CHỈ ghi 1 ký tự A/B/C/D; "explanation" ngắn gọn 2–4 dòng bằng tiếng Việt giải thích quy tắc ngữ pháp/từ vựng/IPA hoặc dẫn chứng trong đoạn văn và chốt "Chọn ...".
- Nếu có Tự luận Writing: "solution" cung cấp bài/câu viết mẫu chuẩn B2-C1; "rubric" chia theo 4 tiêu chí (Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy).`
      : `QUY TẮC LỜI GIẢI & KIỂM CHỨNG MÔN TIẾNG ANH:
- Kiểm tra chéo ngữ nghĩa và ngữ pháp trong "verification_check", xác nhận chỉ có duy nhất 1 lựa chọn đúng.
- "explanation" viết chi tiết bằng tiếng Việt kèm phiên âm IPA (nếu Phát âm/Trọng âm) hoặc trích dẫn câu chứa thông tin trong bài đọc hiểu, chốt rõ "Chọn ...".
- Với Writing ("essay"): đưa bài viết mẫu hoàn chỉnh trong "solution" và chia "rubric" theo 4 tiêu chí chuẩn (*Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy*).`;
  }

  if (omitAuditFieldInstructions) {
    return `QUY TẮC LỜI GIẢI SÚC TÍCH MÔN ${subject.toUpperCase()}:
- Phần I: "correct_answer" là A/B/C/D; "explanation" nêu ngắn gọn căn cứ và chốt "Chọn ...".
- Phần II Đúng/Sai: "explanation" chốt rõ từng ý "a) Đúng/Sai", "b) Đúng/Sai", "c) Đúng/Sai", "d) Đúng/Sai" khớp is_true.
- Phần III Trả lời ngắn: "correct_answer" chỉ gồm con số duy nhất; "explanation" ghi rõ phép tính.
- Phần IV Tự luận: "solution" đủ ý trọng tâm + "rubric" chia bước 0.25–0.5đ bằng đúng points.`;
  }

  return conciseMode
    ? `QUY TẮC LỜI GIẢI SÚC TÍCH MÔN ${subject.toUpperCase()}:
- Trường "step_by_step_solution" tóm tắt ngắn 2–4 dòng căn cứ lịch sử/địa lý/pháp luật hoặc công thức tính.
- Phần I: "correct_answer" là A/B/C/D; "explanation" chốt gọn "Chọn ...".
- Phần II Đúng/Sai: "explanation" chốt rõ từng ý "a) Đúng/Sai", "b) Đúng/Sai", "c) Đúng/Sai", "d) Đúng/Sai" khớp is_true.
- Phần III Trả lời ngắn: "correct_answer" chỉ gồm con số duy nhất; "explanation" ghi rõ phép tính.
- Phần IV Tự luận: "solution" đủ ý trọng tâm + "rubric" chia bước 0.25–0.5đ bằng đúng points.`
    : `QUY TẮC LỜI GIẢI TƯỜNG MINH MÔN ${subject.toUpperCase()}:
- Đối chiếu kỹ tư liệu, bảng số liệu hoặc quy định pháp luật trước khi chốt đáp án trong "verification_check".
- Giải thích rõ căn cứ từng lựa chọn hoặc từng ý Đúng/Sai a, b, c, d; với Tự luận chia "rubric" chi tiết từng ý bậc 0.25–0.5đ có tổng bằng đúng points.`;
}

function getDefaultMatrixFallbackSections(
  subject: ExamSubject,
  normalizeLevelSlots: (raw: unknown, count: number, part: ExamMatrixPartKey) => CognitiveLevel[]
): MatrixSectionPlan[] {
  if (subject === 'Ngữ văn') {
    return [
      {
        part: 'essay',
        count: 6,
        points_per_question: 1.67,
        section_instruction:
          'Phần I Đọc hiểu (4 câu đầu dùng chung shared_passage_id="doc-hieu-1": Câu 1: 0.5đ, Câu 2: 0.5đ, Câu 3: 1.5đ, Câu 4: 1.5đ) + Phần II Viết (Câu 5: Viết đoạn NLXH 2.0đ, Câu 6: Viết bài văn NLVH 4.0đ).',
        level_slots: ['NB', 'TH', 'TH', 'VD', 'VD', 'VDC'],
      },
    ];
  }
  if (subject === 'Tiếng Anh') {
    return [
      {
        part: 'multiple_choice',
        count: 40,
        points_per_question: 0.25,
        section_instruction:
          'Cấu trúc Tiếng Anh BGD 2025: Phát âm/Trọng âm/Ngữ pháp + Cloze Test & Reading Comprehension (nhóm các câu dùng chung đoạn văn bằng shared_passage_id & shared_passage) + Arrangement.',
        level_slots: normalizeLevelSlots(undefined, 40, 'multiple_choice'),
      },
    ];
  }
  if (subject === 'Tin học' || subject === 'Lịch sử' || subject === 'GDKT & PL') {
    return [
      {
        part: 'multiple_choice',
        count: 24,
        points_per_question: 0.25,
        section_instruction: '',
        level_slots: normalizeLevelSlots(undefined, 24, 'multiple_choice'),
      },
      {
        part: 'true_false',
        count: 4,
        points_per_question: 1.0,
        section_instruction: '',
        level_slots: normalizeLevelSlots(undefined, 4, 'true_false'),
      },
    ];
  }
  if (subject === 'Vật lý' || subject === 'Hóa học' || subject === 'Sinh học' || subject === 'Địa lý') {
    return [
      {
        part: 'multiple_choice',
        count: 18,
        points_per_question: 0.25,
        section_instruction: '',
        level_slots: normalizeLevelSlots(undefined, 18, 'multiple_choice'),
      },
      {
        part: 'true_false',
        count: 4,
        points_per_question: 1.0,
        section_instruction: '',
        level_slots: normalizeLevelSlots(undefined, 4, 'true_false'),
      },
      {
        part: 'short_answer',
        count: 6,
        points_per_question: 0.25,
        section_instruction: '',
        level_slots: normalizeLevelSlots(undefined, 6, 'short_answer'),
      },
    ];
  }
  return [
    {
      part: 'multiple_choice',
      count: 12,
      points_per_question: 0.25,
      section_instruction: '',
      level_slots: normalizeLevelSlots(undefined, 12, 'multiple_choice'),
    },
    {
      part: 'true_false',
      count: 2,
      points_per_question: 1.0,
      section_instruction: '',
      level_slots: normalizeLevelSlots(undefined, 2, 'true_false'),
    },
    {
      part: 'short_answer',
      count: 4,
      points_per_question: 0.5,
      section_instruction: '',
      level_slots: normalizeLevelSlots(undefined, 4, 'short_answer'),
    },
    {
      part: 'essay',
      count: 3,
      points_per_question: 1.0,
      section_instruction: '',
      level_slots: normalizeLevelSlots(undefined, 3, 'essay'),
    },
  ];
}

function mapSelfVerifiedRawQuestions(list: unknown[]): Array<Record<string, unknown>> {
  return (list || []).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const promptText =
      typeof obj.question_text === 'string' && obj.question_text.trim()
        ? obj.question_text
        : typeof obj.prompt === 'string' && obj.prompt.trim()
        ? obj.prompt
        : typeof obj.question === 'string' && obj.question.trim()
        ? obj.question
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
  subject?: string;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<{ plan: ExamMatrixPlan; modelUsed: string }> {
  const inputSnippet = params.parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.fallbackTitle || ''} ${inputSnippet}`
  );
  const subjectMeta = getSubjectMetadata(resolvedSubject);

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'matrix')}.
MÔN HỌC ĐANG LẬP MA TRẬN: ${resolvedSubject}.
GỢI Ý CẤU TRÚC CHUẨN BỘ GD&ĐT CHO MÔN ${resolvedSubject.toUpperCase()}:
- ${subjectMeta.defaultStructureSummary}

Nhiệm vụ: Đọc nhanh mô tả/tệp Ma trận đầu vào và trả về DUY NHẤT một JSON object hợp lệ (không bọc markdown) đúng cấu trúc sau:
{
  "title": "Tên đề thi phù hợp",
  "description": "Mô tả ngắn gọn (môn ${resolvedSubject}, khối lớp, bộ sách Kết nối tri thức, thời gian, tổng điểm)",
  "matrix_summary": "Tóm tắt phạm vi chương/bài học đúng học kỳ và phân bổ mức độ Biết - Hiểu - Vận dụng - Vận dụng cao",
  "sections": [
    {
      "part": "multiple_choice",
      "count": 12,
      "points_per_question": 0.25,
      "level_slots": ["NB", "NB", "NB", "NB", "TH", "TH", "TH", "TH", "VD", "VD", "VD", "VDC"],
      "unit_allocations": [
        { "chapter_name": "Tên chương / chủ đề lớn", "unit_name": "Tên bài học / đơn vị kiến thức 1", "count": 6, "levels": ["NB", "NB", "TH", "TH", "VD", "VDC"], "points_each": 0.25, "yccd": "Yêu cầu cần đạt ngắn gọn", "visual_hint": "VD: Đồ thị/BBT/Hình chóp hoặc bài toán thực tế có hình SVG màu", "tf_level_breakdown": "" }
      ],
      "section_instruction": "Chi tiết chủ đề & mức độ từng câu theo đúng level_slots (ghi rõ câu nào cần vẽ đồ thị/BBT/hình học, bảng số liệu, hoặc phân bổ ý Đúng/Sai từ ma trận)"
    }
    // ... Liệt kê ĐẦY ĐỦ tất cả các phần có trong ma trận / mô tả của người ra đề!
  ]
}
QUY TẮC:
- Trường "part" chỉ nhận 1 trong 4 giá trị: "multiple_choice", "true_false", "short_answer", "essay". Chỉ tạo đúng các phần được quy định trong ma trận / mô tả của người ra đề (nếu giáo viên không nêu chi tiết các phần, mới phân bổ cấu trúc chuẩn 10,00đ cho môn ${resolvedSubject}).
- Trường "level_slots" BẮT BUỘC có độ dài bằng ĐÚNG "count", chỉ dùng 4 mã "NB" (Nhận biết), "TH" (Thông hiểu), "VD" (Vận dụng), "VDC" (Vận dụng cao).
- NGUYÊN TẮC TỐI THƯỢNG — TUÂN THỦ 100% MA TRẬN / BẢN ĐẶC TẢ / MÔ TẢ CỦA NGƯỜI RA ĐỀ:
  + TUYỆT ĐỐI KHÔNG tự ý áp khuôn mặc định cố định cho từng phần (KHÔNG tự ý ép Trắc nghiệm về 8 NB + 4 TH, Đúng/Sai về 1 NB + 2 TH + 1 VD, Trả lời ngắn về 3 VD + 1 VDC hay Tự luận về 2 VD + 1 VDC nếu ma trận/mô tả của người ra đề quy định khác).
  + Đọc chính xác số lượng câu, số điểm và mức độ từng câu ("NB", "TH", "VD", "VDC") ở CẢ 4 phần ("multiple_choice", "true_false", "short_answer", "essay") trực tiếp từ ma trận hoặc mô tả đầu vào. Phần I có thể chứa cả VD/VDC, Phần III và Phần IV có thể chứa cả NB/TH nếu ma trận/mô tả ghi như vậy — phải giữ nguyên 100% đúng ý người ra đề.
  + Với Phần II Đúng/Sai ("true_false"): nếu ma trận/bản đặc tả/mô tả có nêu rõ mức độ từng ý a, b, c, d cho từng câu hoặc từng đơn vị kiến thức (VD: "2 NB + 2 TH", "1 NB + 1 TH + 2 VD", "4 TH"...), BẮT BUỘC ghi chính xác vào "tf_level_breakdown" của từng item trong "unit_allocations" và nhắc rõ trong "section_instruction". Nếu ma trận chỉ ghi mức độ chung của câu Đúng/Sai mà không tách từng ý, gán "level_slots" theo đúng mức độ đó và phân tầng các ý hợp lý tương xứng.
- Trường "unit_allocations" liệt kê các đơn vị kiến thức của phần đó (tổng count các unit bằng đúng count của phần) giúp hệ thống sinh chuẩn từng câu một theo thứ tự.
- Nếu đề KHÔNG có phần nào, đặt count = 0 và level_slots = [] cho phần đó (chỉ trả những phần có count > 0).
- Với môn Ngữ văn hoặc đề có nhiều câu Tự luận điểm số khác nhau: đưa tất cả vào phần "essay", ghi rõ điểm từng câu trong "section_instruction" và "unit_allocations" ("points_each").
- Với môn Tiếng Anh / Ngữ văn / Lịch sử có bài đọc hiểu hoặc điền khuyết nhiều câu chung 1 ngữ liệu: ghi rõ nhóm câu dùng chung "shared_passage" trong "section_instruction".
- Chỉ khi mô tả đầu vào không nêu rõ số câu, tỷ lệ hay mức độ cho một phần nào đó, mới phân bổ hợp lý theo tổng điểm 10 và đặc trưng môn ${resolvedSubject} (${subjectMeta.defaultStructureSummary}).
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
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 30_000,
  });

  const order: ExamMatrixPartKey[] = ['multiple_choice', 'true_false', 'short_answer', 'essay'];
  const defaults: Record<ExamMatrixPartKey, number> = {
    multiple_choice: 0.25,
    true_false: 1.0,
    short_answer: resolvedSubject === 'Toán học' ? 0.5 : 0.25,
    essay: 1.0,
  };
  const codePrefixByPart: Record<ExamMatrixPartKey, string> = {
    multiple_choice: 'TN',
    true_false: 'ĐS',
    short_answer: 'TLN',
    essay: 'TL',
  };

  const disableVdcInPrompt =
    /3\s*mức|không\s*vận\s*dụng\s*cao|không\s*có\s*vdc|40\s*[-/]\s*30\s*[-/]\s*30|khung\s*7991\s*3\s*mức/i.test(
      inputSnippet
    );

  const normalizedSections: MatrixSectionPlan[] = order
    .map((partKey) => {
      const found = Array.isArray(rawPlan?.sections)
        ? (rawPlan.sections.find((s) => s.part === partKey) as
            | (MatrixSectionPlan & {
                unit_allocations?: Array<{
                  chapter_name?: string;
                  unit_name?: string;
                  count?: number;
                  levels?: unknown[];
                  points_each?: number;
                  yccd?: string;
                  visual_hint?: string;
                  tf_level_breakdown?: string;
                }>;
              })
            | undefined)
        : undefined;
      const count = Math.max(0, Math.min(40, Math.round(Number(found?.count) || 0)));
      const pts =
        Number(found?.points_per_question) > 0
          ? Math.round(Number(found?.points_per_question) * 100) / 100
          : defaults[partKey];

      let levelSlots = normalizeSectionLevelSlots(found?.level_slots, count, partKey);
      if (disableVdcInPrompt && count > 0) {
        levelSlots = levelSlots.map((lv) => (lv === 'VDC' ? 'VD' : lv));
      }

      let derivedSlots: MatrixQuestionSpecSlot[] | undefined;
      if (count > 0 && Array.isArray(found?.unit_allocations) && found.unit_allocations.length > 0) {
        const expanded: MatrixQuestionSpecSlot[] = [];
        for (const ua of found.unit_allocations) {
          const uCount = Math.max(0, Math.round(Number(ua?.count) || 0));
          const uChapter = String(ua?.chapter_name || '').trim();
          const uName = String(ua?.unit_name || '').trim();
          const uYccdRaw = String(ua?.yccd || '').trim();
          const uVisual = String(ua?.visual_hint || '').trim();
          const uYccd = [uYccdRaw || uName, uVisual ? `Yêu cầu hình vẽ: ${uVisual}` : '']
            .filter(Boolean)
            .join(' — ');
          const uTfBreakdown = String(ua?.tf_level_breakdown || '').trim();
          const uPts =
            Number(ua?.points_each) > 0
              ? Math.round(Number(ua?.points_each) * 100) / 100
              : pts;
          for (let j = 0; j < uCount && expanded.length < count; j += 1) {
            const qNum = expanded.length + 1;
            const rawLv = Array.isArray(ua?.levels) ? ua.levels[j] : undefined;
            const candidateCog = normalizeCognitiveLevel(rawLv) || levelSlots[qNum - 1] || 'TH';
            const cog: CognitiveLevel =
              disableVdcInPrompt && candidateCog === 'VDC' ? 'VD' : candidateCog;
            expanded.push({
              code: `${codePrefixByPart[partKey]}${qNum}`,
              questionNumber: qNum,
              cognitiveLevel: cog,
              points: uPts,
              chapterName: uChapter || uName || `Chủ đề ${expanded.length + 1}`,
              unitName: uName || uChapter || `Đơn vị kiến thức ${expanded.length + 1}`,
              yccd: uYccd || uName,
              ...(partKey === 'true_false' && uTfBreakdown
                ? { tfLevelBreakdown: uTfBreakdown }
                : {}),
            });
          }
        }
        if (expanded.length > 0) {
          while (expanded.length < count) {
            const qNum = expanded.length + 1;
            expanded.push({
              code: `${codePrefixByPart[partKey]}${qNum}`,
              questionNumber: qNum,
              cognitiveLevel: levelSlots[qNum - 1] || 'TH',
              points: pts,
              chapterName: expanded[expanded.length - 1].chapterName,
              unitName: expanded[expanded.length - 1].unitName,
              yccd: expanded[expanded.length - 1].yccd,
            });
          }
          derivedSlots = expanded.slice(0, count);
        }
      }

      const rawSectionInstr = String(found?.section_instruction || '').trim();

      return {
        part: partKey,
        count,
        points_per_question: pts,
        section_instruction: rawSectionInstr,
        level_slots: derivedSlots ? derivedSlots.map((s) => s.cognitiveLevel) : levelSlots,
        ...(derivedSlots ? { question_slots: derivedSlots } : {}),
      };
    })
    .filter((s) => s.count > 0);

  if (normalizedSections.length === 0) {
    normalizedSections.push(
      ...getDefaultMatrixFallbackSections(resolvedSubject, normalizeSectionLevelSlots)
    );
  }

  return {
    plan: {
      title: (
        rawPlan?.title ||
        params.fallbackTitle ||
        `Đề kiểm tra môn ${resolvedSubject} theo Ma trận BGD`
      ).trim(),
      description: (
        rawPlan?.description || `${subjectMeta.defaultDescription}`
      ).trim(),
      matrix_summary: (rawPlan?.matrix_summary || '').trim(),
      sections: normalizedSections,
    },
    modelUsed,
  };
}

export function getSectionJsonTemplate(
  part: ExamMatrixPartKey,
  deepReasoning = false,
  conciseMode = false,
  subject: ExamSubject = 'Toán học',
  omitAuditFields = false
): string {
  const isLiteratureEssay = subject === 'Ngữ văn' && part === 'essay';
  const sharedFields = `"shared_passage_id": null,
      "shared_passage_title": null,
      "shared_passage": null,`;

  if (part === 'multiple_choice') {
    const auditLines = omitAuditFields
      ? ''
      : `\n      "step_by_step_solution": "${
          conciseMode
            ? 'Giải súc tích 3-5 dòng: nêu công thức/căn cứ trọng tâm và đáp số cụ thể.'
            : deepReasoning
            ? 'Giải tường minh TỪNG BƯỚC: nêu ĐKXĐ, từng phép biến đổi/suy luận/lập luận và tính ra giá trị cụ thể (cấm viết chung chung bỏ bước).'
            : 'Giải chi tiết từng bước từ đầu đến cuối, nêu căn cứ rõ ràng, không bỏ bước trung gian.'
        }",\n      "verification_check": "${
          conciseMode
            ? 'Kiểm tra xác nhận đáp án đúng duy nhất.'
            : 'Kiểm chứng giả thiết đề bài, xác nhận chỉ có duy nhất 1 phương án đúng.'
        }",`;
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 0.25,
      "cognitive_level": "NB",
      "question_text": "Nội dung đề bài chặt chẽ, đầy đủ dữ kiện, bọc công thức trong $...$ (không ghi Câu 1:)",
      ${sharedFields}
      "variation_table": null,
      "function_graph": null,
      "geometry_figure": null,
      "svg_code": null,${auditLines}
      "options": [
        { "label": "A", "text": "..." },
        { "label": "B", "text": "..." },
        { "label": "C", "text": "..." },
        { "label": "D", "text": "..." }
      ],
      "correct_answer": "A",
      "explanation": "${
        conciseMode
          ? 'Lời giải ngắn gọn, rõ ràng 2-4 dòng nêu căn cứ/công thức và chốt đáp án (VD: Chọn A.).'
          : deepReasoning
          ? 'Lời giải chi tiết đầy đủ các bước và kết luận chốt đáp án (VD: Chọn A.).'
          : 'Lời giải chi tiết từng bước rõ ràng và chốt phương án chọn.'
      }"
    }
  ]
}`;
  }
  if (part === 'true_false') {
    const auditLines = omitAuditFields
      ? ''
      : `\n      "step_by_step_solution": "${
          conciseMode
            ? 'Súc tích 3-5 dòng nêu căn cứ/kết quả tính cho từng ý a, b, c, d.'
            : 'Phân tích và chứng minh tường minh từng ý a, b, c, d với số liệu/căn cứ cụ thể.'
        }",\n      "verification_check": "${
          conciseMode
            ? 'Kiểm tra nhanh từng ý a, b, c, d khớp is_true.'
            : 'Đối chiếu lại từng ý a, b, c, d trước khi chốt Đúng/Sai.'
        }",`;
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 1.0,
      "cognitive_level": "TH",
      "question_text": "Nội dung dẫn chung chặt chẽ (tư liệu / thí nghiệm / giả thiết)...",
      ${sharedFields}
      "variation_table": null,
      "function_graph": null,
      "geometry_figure": null,
      "svg_code": null,${auditLines}
      "statements": [
        { "label": "a", "text": "Mệnh đề a...", "is_true": true },
        { "label": "b", "text": "Mệnh đề b...", "is_true": false },
        { "label": "c", "text": "Mệnh đề c...", "is_true": true },
        { "label": "d", "text": "Mệnh đề d...", "is_true": false }
      ],
      "explanation": "Chốt ngắn gọn, rõ ràng từng ý: a) Đúng/Sai..., b) Đúng/Sai..., c) Đúng/Sai..., d) Đúng/Sai..."
    }
  ]
}`;
  }
  if (part === 'short_answer') {
    const auditLines = omitAuditFields
      ? ''
      : `\n      "step_by_step_solution": "${
          conciseMode
            ? 'Giải súc tích 3-5 dòng đi thẳng vào công thức và con số đáp án cuối.'
            : 'Giải từng bước tường minh từ ĐKXĐ đến từng phép biến đổi trung gian và quy tắc làm tròn số chuẩn.'
        }",\n      "verification_check": "${
          conciseMode
            ? 'Xác nhận 1 dòng đáp số khớp giả thiết.'
            : 'Thay ngược đáp số vào giả thiết đề bài kiểm chứng 100%, xác nhận correct_answer chỉ là 1 con số duy nhất không kèm đơn vị.'
        }",`;
    return `{
  "questions": [
    {
      "question_number": 1,
      "points": 0.5,
      "cognitive_level": "VD",
      "question_text": "Nội dung câu hỏi (ghi rõ quy tắc làm tròn nếu kết quả thập phân, không chèn Đáp số: ....)",
      ${sharedFields}
      "variation_table": null,
      "function_graph": null,
      "geometry_figure": null,
      "svg_code": null,${auditLines}
      "correct_answer": "12,5",
      "accepted_variants": ["12.5", "25/2"],
      "explanation": "${
        conciseMode
          ? 'Lời giải ngắn gọn, rõ ràng các bước tính chính dẫn ra đáp số.'
          : 'Lời giải chi tiết từng bước dẫn tới con số đáp án.'
      }"
    }
  ]
}`;
  }
  const essayAuditLines = omitAuditFields
    ? ''
    : `\n      "step_by_step_solution": "${
        conciseMode
          ? 'Nháp súc tích 3-5 dòng nêu ý/công thức trọng tâm và đáp số/kết luận.'
          : 'Lập luận tường minh mọi bước giải/dàn ý và chốt tổng điểm rubric bằng đúng points.'
      }",\n      "verification_check": "${
        conciseMode
          ? 'Kiểm tra đáp án và tổng điểm rubric bằng đúng points.'
          : 'Kiểm chứng 100% đáp án và xác nhận tổng điểm rubric bằng đúng points của câu.'
      }",`;
  return `{
  "questions": [
    {
      "question_number": 1,
      "points": ${isLiteratureEssay ? 0.5 : 1.0},
      "cognitive_level": "${isLiteratureEssay ? 'NB' : 'VD'}",
      "question_text": "${
        isLiteratureEssay
          ? 'Câu hỏi Đọc hiểu ngắn gọn (chỉ dùng shared_passage ở câu 1) hoặc đề bài Viết NLXH/NLVH rõ dung lượng...'
          : 'Nội dung câu tự luận chặt chẽ, đầy đủ giả thiết...'
      }",
      ${sharedFields}
      "variation_table": null,
      "function_graph": null,
      "geometry_figure": null,
      "svg_code": null,${essayAuditLines}
      "solution": "${
        isLiteratureEssay
          ? 'Gợi ý đáp án chi tiết từng ý Đọc hiểu hoặc dàn ý chuẩn + đoạn/bài văn mẫu tham khảo chuẩn BGD.'
          : conciseMode
          ? 'Lời giải rõ ràng, ngắn gọn theo từng bước chấm, kết thúc bằng **Vậy ...**.'
          : 'Lời giải mẫu chi tiết từng ý (cấm viết chung chung), có dòng **Vậy ...** in đậm kết luận ở cuối.'
      }",
      "rubric": [
        { "step": "${isLiteratureEssay ? 'Hình thức / Mở bài' : 'Ý 1 - Bước 1'}", "description": "${isLiteratureEssay ? 'Đảm bảo hình thức đoạn/bài văn, nêu đúng vấn đề nghị luận' : 'Nêu điều kiện / thiết lập bài toán'}", "points": 0.25 },
        { "step": "${isLiteratureEssay ? 'Triển khai nội dung' : 'Ý 1 - Bước 2'}", "description": "${isLiteratureEssay ? 'Trình bày luận điểm/chi tiết chính xác, dẫn chứng thuyết phục' : 'Biến đổi trung gian'}", "points": ${isLiteratureEssay ? 0.25 : 0.5} }${
    isLiteratureEssay
      ? ''
      : `,
        { "step": "Kết luận", "description": "Chốt kết quả cuối cùng", "points": 0.25 }`
  }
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
  spec_code?: string;
  spec_unit?: string;
  spec_yccd?: string;
  prompt: string;
  shared_passage_id?: string;
  shared_passage_title?: string;
  shared_passage?: string;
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

export function normalizeSectionQuestions(params: {
  part: ExamMatrixPartKey;
  rawSection: unknown;
  startNum: number;
  examTitle: string;
  examDescription: string;
  subject?: string;
}): ParsedExamData[ExamMatrixPartKey] {
  const extractedQuestions = extractSectionQuestionsArray(params.rawSection, params.part);
  const mappedRaw = mapSelfVerifiedRawQuestions(extractedQuestions);

  const partialRaw: ParsedExamData = {
    title: params.examTitle,
    description: params.examDescription,
    subject: params.subject,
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

  const normalized = normalizeParsedExam(partialRaw, params.examTitle, params.subject);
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
  subject?: string;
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

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixSummary || ''} ${params.promptText || ''}`
  );

  const levelAssignmentText = resolvedLevelSlots
    .map(
      (lv, idx) =>
        `Câu ${startNum + idx}: [${lv}] ${COGNITIVE_LEVEL_LABEL_VI[lv]}`
    )
    .join('; ');

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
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
  const domainRules = getSubjectDomainQualityRules(resolvedSubject);
  const solutionRules = getSubjectSolutionAndVerificationRules(resolvedSubject, conciseMode);
  const subjectLatexNote =
    resolvedSubject === 'Hóa học'
      ? `- Bọc mọi công thức hóa học/phản ứng trong \`$\\\\ce{...}$\` hoặc \`$$\\\\ce{...}$$\`, công thức toán/mol trong \`$...$\` (escape backslash chuẩn JSON: \\\\frac, \\\\ce).`
      : resolvedSubject === 'Tiếng Anh'
      ? `- Với câu Phát âm giữ thẻ \`<u>...</u>\` gạch chân đúng âm tiết kiểm tra; nhóm Cloze/Reading PHẢI điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (không lặp lại đoạn văn trong mỗi câu con).`
      : resolvedSubject === 'Ngữ văn'
      ? `- Nhóm Đọc hiểu PHẢI điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (không lặp đoạn ngữ liệu trong từng câu 1, 2, 3...); tôn trọng đúng điểm số từng câu nêu trong phân bổ ma trận.`
      : `- Mọi công thức Toán/KHTN bọc bằng $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).`;

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Biên soạn ĐÚNG ${params.count} câu hỏi cho ${EXAM_PART_NAME_MAP[params.part]} (đánh số từ ${startNum} đến ${startNum + params.count - 1}), mỗi câu khoảng ${params.pointsPerQuestion} điểm (hoặc theo đúng phân bổ điểm chi tiết trong yêu cầu phần).

${domainRules}

${solutionRules}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG CHUẨN WEB & DOCX:
${subjectLatexNote}
- Không ghi tiền tố "Câu X:" ở đầu "question_text"; không chèn dòng "Đáp số: ..." vào câu trả lời ngắn.
- Bảng số liệu thống kê/mẫu số liệu viết dạng BẢNG NGANG 2-3 HÀNG bằng Markdown | Nhóm | ... |\\n| :---: | ... |\\n| Tần số | ... |.
- Dùng \`geometry_figure\` cho hình học chuẩn SGK (tô màu pastel & đủ tên điểm), \`svg_code\` đa màu sắc gradient cho hình minh họa thực tế/khoa học, \`variation_table\` cho BBT, \`function_graph\` cho đồ thị. KHÔNG sinh <br>, <img> hay ASCII art.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG CẤU TRÚC MẪU SAU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning, conciseMode, resolvedSubject)}`;

  const userPromptSections = [
    `ĐỀ THI: ${params.examTitle} (${params.examDescription})`,
    `MÔN HỌC BẮT BUỘC: ${resolvedSubject}`,
    `CẦN BIÊN SOẠN ĐÚNG ${params.count} CÂU CHO: ${EXAM_PART_NAME_MAP[params.part]} (question_number từ ${startNum} đến ${startNum + params.count - 1}, points mặc định ${params.pointsPerQuestion}).`,
    `PHÂN CÔNG MỨC ĐỘ TƯ DUY TỪNG CÂU BẮT BUỘC (KHỚP 100% MA TRẬN — điền đúng mã NB/TH/VD/VDC vào trường "cognitive_level"):\n${levelAssignmentText}`,
    params.part === 'true_false'
      ? 'PHÂN BỔ Ý ĐÚNG – SAI (4 ý a, b, c, d): Tuân thủ đúng phân bổ từng ý trong ma trận/mô tả của người ra đề (nếu ma trận có ghi chi tiết từng ý); nếu không tách riêng từng ý thì phân bổ phù hợp theo đúng mức độ mục tiêu của câu.'
      : '',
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
    subject: resolvedSubject,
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
        firstChunkTimeoutMs: 9_500,
        totalBudgetMs: 26_000,
      });

      const toppedQuestions = normalizeSectionQuestions({
        part: params.part,
        rawSection: topUpRes.data,
        startNum: missingStart,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
        subject: resolvedSubject,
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
- Nếu cần BBT -> BẮT BUỘC điền đầy đủ object "variation_table" khớp đúng dấu y' và chiều mũi tên y.
- Nếu cần đồ thị -> BẮT BUỘC điền đầy đủ object "function_graph" (expression, x_min, x_max, y_min, y_max, key_points nằm đúng trên đồ thị...).
- Nếu cần hình học -> BẮT BUỘC điền "svg_code" (<svg viewBox="0 0 360 270" ...>...</svg> nền trắng không khung viền ngoài, vẽ gọn trong vùng x:36..324, y:28..242, nét thấy 1.5px #0f172a, nét khuất 4,3 #475569, nhãn Times New Roman 14px in nghiêng ngoài đỉnh 10-14px không đè nét), hoặc viết lại đề bài đầy đủ giả thiết bằng văn bản/công thức KHÔNG phụ thuộc hình vẽ.`;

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
        firstChunkTimeoutMs: 9_000,
        totalBudgetMs: 25_000,
      });

      const repairedList = normalizeSectionQuestions({
        part: params.part,
        rawSection: repaired.data,
        startNum,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
        subject: resolvedSubject,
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
  subject?: string;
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

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixSummary || ''} ${params.promptText || ''}`
  );

  if (validSpecs.length === 1) {
    const single = validSpecs[0];
    const res = await generateExamSectionFromMatrixWithGemini({
      part: single.part,
      subject: resolvedSubject,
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
      const inner = getSectionJsonTemplate(spec.part, false, true, resolvedSubject);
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

  const bundleFormatNote =
    resolvedSubject === 'Hóa học'
      ? `- Bọc công thức hóa học/phản ứng trong \`$\\\\ce{...}$\` hoặc \`$$\\\\ce{...}$$\`, công thức toán/mol trong \`$...$\` (escape backslash chuẩn JSON: \\\\frac, \\\\ce).`
      : resolvedSubject === 'Tiếng Anh'
      ? `- Câu Phát âm giữ thẻ \`<u>...</u>\`; nhóm Cloze/Reading PHẢI điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (không lặp đoạn văn ở câu con).`
      : resolvedSubject === 'Ngữ văn'
      ? `- Nhóm Đọc hiểu PHẢI điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (không lặp đoạn văn ở câu con).`
      : `- Bọc công thức trong $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).`;

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Biên soạn đồng thời các phần sau trong cùng một JSON gọn nhẹ:
${taskSummary}

${getSubjectDomainQualityRules(resolvedSubject)}

${getSubjectSolutionAndVerificationRules(resolvedSubject, true)}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG CHUẨN WEB & DOCX:
${bundleFormatNote}
- Không ghi "Câu X:" ở đầu "question_text", không chèn "Đáp số: ..." trong câu Trả lời ngắn, bảng thống kê dạng BẢNG NGANG Markdown, dùng \`variation_table\`/\`function_graph\`/\`geometry_figure\`/\`svg_code\` nhiều màu sắc khi cần hình.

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
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 42_000,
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
      subject: resolvedSubject,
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
        subject: resolvedSubject,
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
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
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
  subject?: string;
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
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  questions: ParsedExamData[ExamMatrixPartKey];
  modelUsed: string;
}> {
  const startNum = Math.max(1, params.startQuestionNumber ?? 1);
  const count = params.sourceQuestions.length;

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.sourceTitle || ''} ${params.examDescription || ''}`
  );

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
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
- Giữ nguyên ĐÚNG dạng bài, cấu trúc câu hỏi, số lượng ý và thang điểm (points) của từng câu gốc tương ứng 1-1.
- PHẢI THAY ĐỔI HOÀN TOÀN 100% số liệu, hệ số, hằng số, hàm số, phương trình, tham số, tình huống/ngữ liệu tương đương và kết quả so với câu gốc (tuyệt đối KHÔNG chép lại y nguyên dữ liệu cũ).`
      : `MỨC ĐỘ BIẾN ĐỔI 2 — ĐỀ TƯƠNG ĐƯƠNG (CÙNG MA TRẬN & MỨC ĐỘ NHẬN THỨC):
- Bảo toàn 100% đơn vị kiến thức, chủ đề chuyên môn, mức độ nhận thức (Nhận biết / Thông hiểu / Vận dụng / Vận dụng cao) và thang điểm (points) tại đúng từng vị trí câu hỏi gốc.
- ĐỔI MỚI cách đặt câu hỏi, bối cảnh bài toán thực tế / ngữ liệu đọc hiểu / tình huống thí nghiệm tương đương, đồng thời thay mới hoàn toàn số liệu/phương án để tạo mã đề độc lập hoàn toàn.`;

  const conciseMode = count >= 2;
  const solutionRules = getSubjectSolutionAndVerificationRules(resolvedSubject, conciseMode);
  const domainRules = getSubjectDomainQualityRules(resolvedSubject);

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'similar')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Tạo ĐÚNG ${count} câu hỏi MỚI tương ứng 1-1 với ${count} câu hỏi gốc bên dưới thuộc ${EXAM_PART_NAME_MAP[params.part]} (đánh số từ ${startNum} đến ${startNum + count - 1}) cho "${params.examTitle}" (mã đề thứ ${params.variantIndex}/${params.totalVariants} sinh từ đề gốc "${params.sourceTitle}").

${modeRule}

${domainRules}

${solutionRules}

${VISUAL_JSON_SCHEMA_NOTE}

QUY TẮC BỔ SUNG KHI TẠO ĐỀ TƯƠNG TỰ (ĐẶC BIỆT VỚI BẢNG, HÌNH VẼ & NGỮ LIỆU CHUNG):
1. BẢNG SỐ LIỆU MARKDOWN: Nếu câu gốc có bảng số liệu thống kê/bảng giá trị dạng Markdown ("| ... |"), BẮT BUỘC câu mới phải có bảng Markdown giữ nguyên cấu trúc BẢNG NẰM NGANG 2-3 HÀNG (ngăn cách mỗi hàng bằng \\n), thay TOÀN BỘ các con số bên trong bảng và tính lại đáp án theo bảng mới.
2. NGỮ LIỆU CHUNG (\`shared_passage\`): Nếu nhóm câu gốc chia sẻ \`shared_passage_id\` & \`shared_passage\`, BẮT BUỘC sáng tác ngữ liệu/đoạn đọc/tư liệu MỚI tương đương trình độ & độ dài trong \`shared_passage\` (giữ cùng cấu trúc nhóm \`shared_passage_id\`) và viết lại các câu hỏi con khớp ngữ liệu mới đó.
3. BẮT BUỘC VẼ LẠI HÌNH MINH HỌA MỚI KHI \`has_original_figure = true\` (KHÔNG ĐƯỢC CHUYỂN THÀNH CÂU THUẦN CHỮ BỎ HÌNH):
   - Quan sát kỹ hình ảnh đính kèm (\`attached_image_ref\`) hoặc dữ liệu hình gốc (\`source_variation_table\`, \`source_function_graph\`, \`source_svg_code\`), xuất dữ liệu hình MỚI khớp 100% với số liệu/hàm số/đáp án MỚI (\`variation_table\`, \`function_graph\` hoặc \`svg_code\`).
4. ĐÚNG / SAI (nếu là Phần II): Thay đổi cân bằng & ngẫu nhiên tổ hợp Đúng/Sai giữa các mệnh đề a, b, c, d thay vì lặp máy móc chuỗi Đúng/Sai giống y câu gốc, và kiểm chứng riêng rẽ từng mệnh đề.
5. ĐỊNH DẠNG WEB & DOCX: Bọc công thức Toán/Lý trong $...$ hoặc $$...$$; công thức Hóa học trong $\\ce{...}$; Phát âm Tiếng Anh giữ thẻ \`<u>...</u>\`. Không ghi "Câu X:" ở đầu "question_text", không chèn "Đáp số: ..." trong câu Trả lời ngắn, không sinh <br> hay <img>.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG MẪU SAU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning, conciseMode, resolvedSubject)}`;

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
        ...(q.shared_passage_id ? { shared_passage_id: q.shared_passage_id } : {}),
        ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
        ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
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
      `MÔN HỌC: ${resolvedSubject}`,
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
      subject: resolvedSubject,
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
- \`svg_code\` (nếu câu gốc là Hình học không gian / Hình phẳng / Mô hình thực tế — \`viewBox="0 0 380 280"\`, không khung viền đen ngoài, phối màu sắc hài hòa bắt mắt chuẩn SGK KNTT với tô nhạt đáy/cảnh vật, cạnh thấy \`1.6px\` \`#1e293b\`, cạnh khuất \`stroke-dasharray="5,4"\` \`#475569\`, chấm tròn ở các đỉnh và nhãn đỉnh *Times New Roman Italic Bold* \`15px\` có \`paint-order="stroke" stroke="#ffffff" stroke-width="4"\` đặt ngoài đỉnh \`11-16px\`):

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
          firstChunkTimeoutMs: 9_500,
          totalBudgetMs: 28_000,
        });

        const repairedList = normalizeSectionQuestions({
          part: params.part,
          rawSection: repaired.data,
          startNum: sliceStartNum,
          examTitle: params.examTitle,
          examDescription: params.examDescription,
          subject: resolvedSubject,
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

export function buildQuestionAuditMeta(params: {
  expectedLevel?: CognitiveLevel;
  actualLevel?: CognitiveLevel;
  matchesLevel: boolean;
  matchesSpec: boolean;
  accuracyOk: boolean;
  realismOk?: boolean;
  independentMatch?: boolean;
  adjusted?: boolean;
  note?: string;
}): QuestionAuditMeta {
  const effectiveLevel = params.expectedLevel || params.actualLevel || 'TH';
  const levelLabel = COGNITIVE_LEVEL_LABEL_VI[effectiveLevel] || 'Thông hiểu';
  const realismPass = params.realismOk !== false;
  const isClean = params.accuracyOk && params.matchesLevel && realismPass;

  let status: QuestionAuditMeta['status'] = 'verified';
  if (!params.accuracyOk || (!params.matchesLevel && !params.adjusted) || (!realismPass && !params.adjusted)) {
    status = 'warning';
  } else if (params.adjusted) {
    status = 'adjusted';
  }

  let summary: string;
  if (status === 'adjusted') {
    summary = `✓ Đã tự sửa & kiểm chứng · Mức: ${levelLabel} · Khớp đặc tả`;
  } else if (status === 'verified') {
    summary = isClean && params.matchesSpec
      ? `✓ Đã kiểm chứng · Mức: ${levelLabel} · Khớp đặc tả`
      : `✓ Đã kiểm chứng · Mức: ${levelLabel}`;
  } else {
    summary = `⚠ Cần giáo viên rà soát · Mức: ${levelLabel}`;
  }

  return {
    status,
    ...(params.expectedLevel ? { cognitive_level_expected: params.expectedLevel } : {}),
    ...(params.actualLevel ? { cognitive_level_actual: params.actualLevel } : {}),
    matches_level: params.matchesLevel,
    matches_spec: params.matchesSpec,
    accuracy_ok: params.accuracyOk,
    realism_ok: realismPass,
    ...(params.independentMatch !== undefined
      ? { independent_match: params.independentMatch }
      : {}),
    summary,
    ...(params.note && params.note.trim() ? { note: params.note.trim().slice(0, 420) } : {}),
    checked_at: new Date().toISOString(),
  };
}

function sanitizeShortAnswerBlankPrompt(prompt: string): string {
  return (prompt || '')
    .replace(/(?:\r?\n)+\s*(?:\*\*)?\s*Đáp\s*số\s*:[\s.\-_…]*$/i, '')
    .replace(/\s{2,}(?:\*\*)?\s*Đáp\s*số\s*:[\s.\-_…]*$/i, '')
    .trim();
}

function parseComparableShortNumber(raw: string): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/%$/, '');
  if (!cleaned) return null;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  const fracMatch = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
  }
  return null;
}

function areShortAnswersEquivalent(
  draftAns: string,
  draftVariants: string[],
  blindAns: string,
  blindVariants: string[]
): boolean {
  const draftForms = [draftAns, ...(draftVariants || [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  const blindForms = [blindAns, ...(blindVariants || [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  if (draftForms.length === 0 || blindForms.length === 0) return false;

  const normStr = (s: string) => s.replace(/\s+/g, '').replace(/,/g, '.').toLowerCase();
  const draftStrSet = new Set(draftForms.map(normStr));
  if (blindForms.some((b) => draftStrSet.has(normStr(b)))) {
    return true;
  }

  const draftNums = draftForms
    .map(parseComparableShortNumber)
    .filter((n): n is number => n !== null);
  const blindNums = blindForms
    .map(parseComparableShortNumber)
    .filter((n): n is number => n !== null);

  for (const dn of draftNums) {
    for (const bn of blindNums) {
      const tol = Math.max(1e-4, Math.abs(dn) * 1e-3);
      if (Math.abs(dn - bn) <= tol) {
        return true;
      }
    }
  }
  return false;
}

function extractStemEssayConclusionNumbers(text: string): number[] {
  if (!text) return [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const conclusionText =
    lines.filter((l) => /vậy|kết\s*luận|đáp\s*số/i.test(l)).slice(-2).join(' ') ||
    lines.slice(-2).join(' ');
  const tokens = conclusionText.match(/-?\d+(?:[.,]\d+)?(?:\/\d+)?/g) || [];
  return tokens
    .map((t) => parseComparableShortNumber(t))
    .filter((n): n is number => n !== null);
}

interface BlindComparisonResult {
  matched: boolean;
  mismatchSummary: string;
}

function compareDraftWithBlindSolve(params: {
  part: ExamMatrixPartKey;
  subject: ExamSubject;
  cleanDraft: Record<string, unknown>;
  blindData: {
    independent_solution?: string;
    solved_correct_answer?: string;
    solved_accepted_variants?: string[];
    solved_statements?: Array<{ label?: string; is_true?: boolean }>;
  };
}): BlindComparisonResult {
  const { part, subject, cleanDraft, blindData } = params;

  if (part === 'multiple_choice') {
    const draftAns = String(cleanDraft.correct_answer || '').trim().toUpperCase();
    const rawBlindAns = String(blindData.solved_correct_answer || '').trim().toUpperCase();
    const blindLetter = rawBlindAns.match(/\b([A-D])\b/)?.[1] || (['A', 'B', 'C', 'D'].includes(rawBlindAns) ? rawBlindAns : '');
    if (!blindLetter) {
      return { matched: true, mismatchSummary: '' };
    }
    if (draftAns !== blindLetter) {
      return {
        matched: false,
        mismatchSummary: `Đáp án nháp chọn ${draftAns}, giải độc lập từ đầu ra ${blindLetter}.`,
      };
    }
    return { matched: true, mismatchSummary: '' };
  }

  if (part === 'true_false') {
    const draftSts = Array.isArray(cleanDraft.statements)
      ? (cleanDraft.statements as Array<{ label: string; is_true: boolean }>)
      : [];
    const blindSts = Array.isArray(blindData.solved_statements)
      ? blindData.solved_statements
      : [];
    if (draftSts.length === 4 && blindSts.length >= 4) {
      const diffs: string[] = [];
      draftSts.forEach((ds) => {
        const matchBlind = blindSts.find(
          (bs) => String(bs?.label || '').trim().toLowerCase() === ds.label.toLowerCase()
        );
        if (matchBlind && typeof matchBlind.is_true === 'boolean' && matchBlind.is_true !== ds.is_true) {
          diffs.push(
            `ý ${ds.label}) nháp=${ds.is_true ? 'Đúng' : 'Sai'}, độc lập=${matchBlind.is_true ? 'Đúng' : 'Sai'}`
          );
        }
      });
      if (diffs.length > 0) {
        return {
          matched: false,
          mismatchSummary: `Lệch kết quả Đúng/Sai ở ${diffs.join('; ')}.`,
        };
      }
    }
    return { matched: true, mismatchSummary: '' };
  }

  if (part === 'short_answer') {
    const draftAns = String(cleanDraft.correct_answer || '').trim();
    const draftVars = Array.isArray(cleanDraft.accepted_variants)
      ? cleanDraft.accepted_variants.map((v) => String(v))
      : [];
    const blindAns = String(blindData.solved_correct_answer || '').trim();
    const blindVars = Array.isArray(blindData.solved_accepted_variants)
      ? blindData.solved_accepted_variants.map((v) => String(v))
      : [];
    if (!blindAns) {
      return { matched: true, mismatchSummary: '' };
    }
    if (!areShortAnswersEquivalent(draftAns, draftVars, blindAns, blindVars)) {
      return {
        matched: false,
        mismatchSummary: `Đáp số nháp là "${draftAns}", giải độc lập từ đầu ra "${blindAns}".`,
      };
    }
    return { matched: true, mismatchSummary: '' };
  }

  // essay
  if (subjectUsesPythonCodeExecution(subject)) {
    const draftNums = extractStemEssayConclusionNumbers(String(cleanDraft.solution || ''));
    const blindNums = extractStemEssayConclusionNumbers(
      [String(blindData.solved_correct_answer || ''), String(blindData.independent_solution || '')]
        .filter(Boolean)
        .join('\n')
    );
    if (draftNums.length > 0 && blindNums.length > 0) {
      const hasOverlap = draftNums.some((dn) =>
        blindNums.some((bn) => Math.abs(dn - bn) <= Math.max(1e-4, Math.abs(dn) * 1e-3))
      );
      if (!hasOverlap) {
        return {
          matched: false,
          mismatchSummary: `Kết luận số học tự luận chưa khớp (${draftNums.join(', ')} vs ${blindNums.join(', ')}).`,
        };
      }
    }
  }
  return { matched: true, mismatchSummary: '' };
}

function getAuditModelChain(
  subject: ExamSubject,
  part: ExamMatrixPartKey,
  expectedLevel: CognitiveLevel
): readonly GeminiModelCandidate[] {
  const isStem = subjectUsesPythonCodeExecution(subject);
  if (isStem && expectedLevel === 'VDC') {
    return [
      { model: 'gemini-2.5-flash', thinkingBudget: 2048 },
      'gemini-2.5-flash-lite',
      'gemini-flash-lite-latest',
    ];
  }
  if (isStem && (expectedLevel === 'VD' || part === 'short_answer' || part === 'true_false')) {
    return [
      { model: 'gemini-2.5-flash', thinkingBudget: 1024 },
      'gemini-2.5-flash-lite',
      'gemini-flash-lite-latest',
    ];
  }
  return [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
  ];
}

function applySingleQuestionSpecAndCleanup<T extends { question_number: number; points: number; prompt?: string }>(params: {
  part: ExamMatrixPartKey;
  question: T;
  questionNumber: number;
  points: number;
  cognitiveLevel?: CognitiveLevel;
  specCode?: string;
  specUnit?: string;
  specYccd?: string;
  existingSharedPassage?: { id: string; title?: string; text: string };
  preserveVisualRef?: boolean;
}): ParsedExamData[ExamMatrixPartKey][number] {
  const withPoints = enforceSingleQuestionPoints(
    params.part,
    params.question,
    params.questionNumber,
    params.points
  );
  const rec: Record<string, unknown> = { ...(withPoints as unknown as Record<string, unknown>) };

  if (params.cognitiveLevel) {
    rec.cognitive_level = params.cognitiveLevel;
  }
  if (params.specCode) {
    rec.spec_code = params.specCode;
  }
  if (params.specUnit) {
    rec.spec_unit = params.specUnit;
  }
  if (params.specYccd) {
    rec.spec_yccd = params.specYccd;
  }
  if (params.existingSharedPassage?.text) {
    rec.shared_passage_id = params.existingSharedPassage.id;
    if (params.existingSharedPassage.title) {
      rec.shared_passage_title = params.existingSharedPassage.title;
    }
    rec.shared_passage = params.existingSharedPassage.text;
  }
  if (params.part === 'short_answer' && typeof rec.prompt === 'string') {
    rec.prompt = sanitizeShortAnswerBlankPrompt(rec.prompt);
  }
  if (
    !params.preserveVisualRef &&
    hasOrphanedVisualReference(rec as Parameters<typeof hasOrphanedVisualReference>[0]) &&
    typeof rec.prompt === 'string'
  ) {
    rec.prompt = rec.prompt.replace(ORPHAN_FIGURE_REF_RE, '').replace(/\s{2,}/g, ' ').trim();
  }

  return rec as unknown as ParsedExamData[ExamMatrixPartKey][number];
}

function buildBlindAuditJsonTemplate(
  part: ExamMatrixPartKey,
  subject: ExamSubject
): string {
  const fullTpl = getSectionJsonTemplate(part, true, false, subject).trim();
  const formatSpecificFields =
    part === 'multiple_choice'
      ? `"solved_correct_answer": "B",`
      : part === 'true_false'
      ? `"solved_statements": [
    { "label": "a", "is_true": true },
    { "label": "b", "is_true": false },
    { "label": "c", "is_true": true },
    { "label": "d", "is_true": false }
  ],`
      : part === 'short_answer'
      ? `"solved_correct_answer": "41,8",
  "solved_accepted_variants": ["41.8"],`
      : `"solved_correct_answer": "Tóm tắt đáp số hoặc kết luận cuối từ lời giải độc lập",`;

  return `{
  "realism_check": "Đánh giá tính hợp lý thực tiễn, điều kiện xác định, đơn vị và quy ước làm tròn (KHÔNG bắt bẻ số liệu thực tế lẻ/thập phân nếu đúng bản chất và đã nêu rõ quy tắc làm tròn).",
  "level_evaluation": "Đánh giá thực tế câu hỏi đang ở mức NB/TH/VD/VDC nào và đối chiếu với mức mục tiêu + YCCĐ.",
  "independent_solution": "Tự giải hoàn toàn ĐỘC LẬP từ đầu chỉ dựa vào nguyên văn đề bài (không nhìn đáp án cũ), trình bày đủ bước tính/căn cứ để chốt đáp án.",
  ${formatSpecificFields}
  "realism_ok": true,
  "matches_level": true,
  "matches_spec": true,
  "actual_level": "VD",
  "question_has_flaw": false,
  "flaw_reason": "",
  "audit_note": "Tóm tắt 1 câu về kết quả giải độc lập, tính thực tiễn và mức độ nhận thức.",
  "revised_question": null
}
/* CHỈ KHI question_has_flaw = true (hoặc !realism_ok hoặc !matches_level hoặc !matches_spec): thay "revised_question": null bằng 01 OBJECT CÂU HỎI HOÀN CHỈNH (theo cấu trúc phần tử trong "questions" dưới đây) — BẮT BUỘC điền ĐẦY ĐỦ "question_text", các phương án/ý, đáp án, lời giải và GIỮ/VẼ LẠI ĐẦY ĐỦ "variation_table" / "function_graph" / "svg_code" (KHÔNG ĐƯỢC bỏ trống hay xóa null nếu câu có hình):
${fullTpl} */`;
}

/**
 * Kiểm định tự động tính đồng bộ toán học giữa dữ liệu hình/BBT/đồ thị và đề bài.
 */
export function auditQuestionVisualConsistency(
  draftObj: Record<string, unknown>
): { ok: boolean; issue?: string } {
  if (draftObj.variation_table && typeof draftObj.variation_table === 'object') {
    const issue = auditVariationTableConsistency(draftObj.variation_table as VariationTableData);
    if (issue) return { ok: false, issue };
  }

  if (draftObj.function_graph && typeof draftObj.function_graph === 'object') {
    const issue = auditFunctionGraphConsistency(draftObj.function_graph as FunctionGraphData);
    if (issue) return { ok: false, issue };
  }

  if (
    typeof draftObj.figure_svg === 'string' &&
    draftObj.figure_svg.trim() &&
    !draftObj.variation_table &&
    !draftObj.function_graph
  ) {
    const svg = draftObj.figure_svg.trim();
    const primMatches = svg.match(/<(?:line|path|polygon|polyline|rect|circle|ellipse)\b/gi) || [];
    if (primMatches.length < 2) {
      return {
        ok: false,
        issue: 'figure_svg quá sơ sài (ít hơn 2 đối tượng hình học cơ bản).',
      };
    }

    const promptStr = String(draftObj.prompt || draftObj.question_text || '');
    const namesGeometryVertices =
      /(?:hình\s+chóp|tứ\s+diện|lăng\s+trụ|hình\s+hộp|tam\s+giác|hình\s+thang|hình\s+bình\s+hành|hình\s+chữ\s+nhật|hình\s+vuông|hình\s+thoi)\s+(?:[A-Z][A-Z0-9'’.]{1,9})/.test(
        promptStr
      );
    const textLabelMatches: RegExpExecArray[] = [];
    const textLabelRe = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
    let textLabelMatch: RegExpExecArray | null;
    while ((textLabelMatch = textLabelRe.exec(svg)) !== null) {
      textLabelMatches.push(textLabelMatch);
    }
    if (namesGeometryVertices && textLabelMatches.length === 0) {
      return {
        ok: false,
        issue: 'hình vẽ hình học đang thiếu nhãn tên các điểm/đỉnh ($S, A, B, C...$).',
      };
    }

    if (!/id\s*=\s*["']geo-sgk["']/i.test(svg)) {
      const pointCoords: Array<{ text: string; x: number; y: number }> = [];
      for (const m of textLabelMatches) {
        const xm = m[1].match(/\bx\s*=\s*["']?([\d.-]+)/i);
        const ym = m[1].match(/\by\s*=\s*["']?([\d.-]+)/i);
        const innerTxt = m[2].replace(/<[^>]+>/g, '').trim();
        if (!xm || !ym || !innerTxt || innerTxt.length > 4) continue;
        const px = Number(xm[1]);
        const py = Number(ym[1]);
        if (Number.isFinite(px) && Number.isFinite(py)) {
          pointCoords.push({ text: innerTxt, x: px, y: py });
        }
      }
      for (let i = 0; i < pointCoords.length; i += 1) {
        for (let j = i + 1; j < pointCoords.length; j += 1) {
          if (pointCoords[i].text === pointCoords[j].text) continue;
          const dist = Math.hypot(
            pointCoords[i].x - pointCoords[j].x,
            pointCoords[i].y - pointCoords[j].y
          );
          if (dist < 7) {
            return {
              ok: false,
              issue: `nhãn tên điểm "${pointCoords[i].text}" và "${pointCoords[j].text}" trên hình bị chồng lên nhau.`,
            };
          }
        }
      }
      if (isSvgMonochrome(svg)) {
        return {
          ok: false,
          issue:
            'hình minh họa SVG đang đơn sắc đen-trắng đơn điệu, cần phối gradient & bảng màu hài hòa bắt mắt chuẩn SGK.',
        };
      }
    }
  }

  return { ok: true };
}

/**
 * Kiểm tra nhanh tính hợp lệ cấu trúc, công thức LaTeX, hình vẽ/BBT/đồ thị, đáp án & thực tế bằng code (< 1ms),
 * tránh kẹp cuộc gọi AI kiểm chứng nặng vào từng câu đơn lẻ.
 */
export function validateMatrixQuestionFastWithCode(params: {
  part: ExamMatrixPartKey;
  subject: ExamSubject;
  question: ParsedExamData[ExamMatrixPartKey][number];
  expectedLevel: CognitiveLevel;
  questionNumber: number;
  points: number;
}): {
  question: ParsedExamData[ExamMatrixPartKey][number];
  audit: QuestionAuditMeta;
} {
  const { part, expectedLevel } = params;
  const levelVi = COGNITIVE_LEVEL_LABEL_VI[expectedLevel] || 'Thông hiểu';
  const rec: Record<string, unknown> = { ...(params.question as unknown as Record<string, unknown>) };
  const issues: string[] = [];
  const autoFixes: string[] = [];

  const stripHtmlBr = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    return val.replace(/<br\s*\/?>/gi, '\n').trim();
  };

  if (typeof rec.prompt === 'string') {
    const cleanedPrompt = stripHtmlBr(rec.prompt);
    if (cleanedPrompt !== rec.prompt.trim()) autoFixes.push('chuẩn hóa ngắt dòng');
    rec.prompt = cleanedPrompt;
  }

  const promptText = String(rec.prompt || '').trim();
  if (promptText.length < 4) {
    issues.push('nội dung câu hỏi quá ngắn hoặc rỗng');
  }

  // Kiểm tra cân bằng dấu $ trong công thức LaTeX
  const unescapedDollars = (promptText.replace(/\$\$/g, '').match(/(?<!\\)\$/g) || []).length;
  if (unescapedDollars % 2 !== 0) {
    issues.push('dấu $ công thức chưa cân bằng');
  }

  // Kiểm tra đồng bộ BBT / Đồ thị / SVG
  const visualConsistency = auditQuestionVisualConsistency(rec);
  if (!visualConsistency.ok && visualConsistency.issue) {
    issues.push(visualConsistency.issue);
  }

  // Kiểm tra đặc thù từng dạng câu & đáp án
  if (part === 'multiple_choice') {
    const opts = Array.isArray(rec.options)
      ? (rec.options as Array<{ label?: string; text?: string }>)
      : [];
    if (opts.length !== 4) {
      issues.push('chưa đủ 4 phương án A/B/C/D');
    } else {
      const seenTexts = new Set<string>();
      for (const opt of opts) {
        const cleanText = stripHtmlBr(opt?.text);
        if (!cleanText) {
          issues.push(`phương án ${opt?.label || '?'} bị rỗng`);
        } else {
          const norm = cleanText.replace(/\s+/g, ' ').toLowerCase();
          if (seenTexts.has(norm)) {
            issues.push('có phương án trùng lặp nội dung');
          }
          seenTexts.add(norm);
        }
      }
    }
    const ans = String(rec.correct_answer || '').trim().toUpperCase();
    if (!['A', 'B', 'C', 'D'].includes(ans)) {
      issues.push('thiếu đáp án đúng A/B/C/D');
    }
  } else if (part === 'true_false') {
    const stmts = Array.isArray(rec.statements)
      ? (rec.statements as Array<{ label?: string; text?: string; is_true?: unknown }>)
      : [];
    if (stmts.length !== 4) {
      issues.push('chưa đủ 4 mệnh đề a/b/c/d');
    } else {
      for (const st of stmts) {
        if (!String(st?.text || '').trim()) {
          issues.push(`ý ${st?.label || '?'} bị rỗng`);
        }
        if (typeof st?.is_true !== 'boolean') {
          issues.push(`ý ${st?.label || '?'} thiếu trạng thái Đúng/Sai`);
        }
      }
    }
  } else if (part === 'short_answer') {
    let ans = String(rec.correct_answer ?? '').trim();
    // Gỡ đơn vị dư ở cuối nếu là số thuần kèm đơn vị
    const cleanNumMatch = ans.match(/^(-?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(?:cm|dm|mm|m|km|kg|g|lít|ml|giờ|phút|giây|độ|%|°|đồng|triệu|tỷ|nghìn|đvtt|đvdt)?$/i);
    if (cleanNumMatch && cleanNumMatch[1] && cleanNumMatch[1].replace(/\s+/g, '') !== ans) {
      ans = cleanNumMatch[1].replace(/\s+/g, '');
      rec.correct_answer = ans;
      autoFixes.push('chuẩn hóa đáp số thuần');
    }
    if (!ans || /nan|infinity|undefined|null|missing/i.test(ans)) {
      issues.push('thiếu hoặc lỗi giá trị đáp số Trả lời ngắn');
    } else {
      const variants = new Set<string>(
        Array.isArray(rec.accepted_variants)
          ? (rec.accepted_variants as unknown[]).map((v) => String(v).trim()).filter(Boolean)
          : []
      );
      if (ans.includes(',')) variants.add(ans.replace(/,/g, '.'));
      if (ans.includes('.')) variants.add(ans.replace(/\./g, ','));
      variants.delete(ans);
      rec.accepted_variants = Array.from(variants);
    }
    // Kiểm tra hợp lý thực tế cơ bản cho đại lượng dương
    if (
      /-\d/.test(ans) &&
      /(?:chi phí|giá tiền|số tiền|thời gian|quãng đường|diện tích|thể tích|chiều cao|bán kính|khối lượng|số lượng|số người)/i.test(
        promptText
      )
    ) {
      issues.push('đáp số âm cần rà soát với bài toán thực tế đại lượng dương');
    }
  } else {
    // essay
    const sol = stripHtmlBr(rec.solution);
    rec.solution = sol;
    if (!sol) {
      issues.push('thiếu hướng dẫn giải Tự luận');
    }
    const rubric = Array.isArray(rec.rubric)
      ? (rec.rubric as Array<{ points?: number }>)
      : [];
    if (rubric.length === 0) {
      issues.push('thiếu biểu điểm rubric');
    } else {
      const sumPts = Math.round(rubric.reduce((s, r) => s + (Number(r.points) || 0), 0) * 100) / 100;
      const targetPts = Math.round((Number(params.points) || 1) * 100) / 100;
      if (Math.abs(sumPts - targetPts) > 0.05) {
        issues.push(`tổng điểm rubric (${sumPts}) lệch điểm câu (${targetPts})`);
      }
    }
  }

  // Làm gọn dữ liệu audit cũ nếu có
  delete rec.scratchpad_calculation;

  const hasIssue = issues.length > 0;
  const note = hasIssue
    ? `Kiểm tra nhanh phát hiện điểm cần rà soát: ${issues.join('; ')}.`
    : autoFixes.length > 0
    ? `Đã kiểm tra cấu trúc, công thức & tự chuẩn hóa (${autoFixes.join(', ')}) đúng mức ${levelVi}.`
    : `Đã kiểm tra nhanh cấu trúc, công thức, hình vẽ & đáp án chuẩn mức ${levelVi}.`;

  const audit = buildQuestionAuditMeta({
    expectedLevel,
    actualLevel: expectedLevel,
    matchesLevel: true,
    matchesSpec: true,
    accuracyOk: !hasIssue,
    realismOk: !issues.some((i) => i.includes('thực tế')),
    independentMatch: !hasIssue,
    adjusted: !hasIssue && autoFixes.length > 0,
    note,
  });

  return {
    question: {
      ...rec,
      audit,
    } as unknown as ParsedExamData[ExamMatrixPartKey][number],
    audit,
  };
}

function isValidNormalizedCandidate(
  part: ExamMatrixPartKey,
  cand: Record<string, unknown> | undefined
): boolean {
  if (!cand) return false;
  const prompt = String(cand.prompt || '').trim();
  if (prompt.length < 8) return false;
  if (part === 'multiple_choice') {
    const opts = Array.isArray(cand.options)
      ? (cand.options as Array<{ text?: string }>).filter((o) => String(o?.text || '').trim())
      : [];
    const ans = String(cand.correct_answer || '').trim().toUpperCase();
    return opts.length === 4 && ['A', 'B', 'C', 'D'].includes(ans);
  }
  if (part === 'true_false') {
    const sts = Array.isArray(cand.statements)
      ? (cand.statements as Array<{ text?: string; is_true?: unknown }>).filter(
          (s) => String(s?.text || '').trim() && typeof s?.is_true === 'boolean'
        )
      : [];
    return sts.length === 4;
  }
  if (part === 'short_answer') {
    return String(cand.correct_answer ?? '').trim().length > 0;
  }
  return String(cand.solution || '').trim().length > 0;
}

function mergeMissingDraftVisuals<T extends Record<string, unknown>>(
  revised: T,
  draft: Record<string, unknown>,
  conflictHint = ''
): T {
  const hasRevVisual = Boolean(
    revised.figure_svg || revised.variation_table || revised.function_graph
  );
  if (hasRevVisual) return revised;

  const hasDraftSvgOnly = Boolean(
    typeof draft.figure_svg === 'string' &&
      draft.figure_svg.trim() &&
      !draft.variation_table &&
      !draft.function_graph
  );
  const visualIsBroken = /sai\s*(?:hình|đồ thị|biến thiên)|thiếu\s*nhãn|chồng\s*lên\s*nhau|lệch\s*chiều/i.test(
    conflictHint
  );
  if (hasDraftSvgOnly && !visualIsBroken && auditQuestionVisualConsistency(draft).ok) {
    return {
      ...revised,
      figure_svg: draft.figure_svg,
    };
  }
  return revised;
}

async function reconcileQuestionConflictWithGemini(params: {
  part: ExamMatrixPartKey;
  subject: ExamSubject;
  questionNumber: number;
  points: number;
  expectedLevel: CognitiveLevel;
  slotCode?: string;
  unitName?: string;
  yccd?: string;
  examTitle: string;
  examDescription: string;
  matrixContext?: string;
  verbatimQuestionOnly: Record<string, unknown>;
  draftQuestion: Record<string, unknown>;
  blindSolution: string;
  blindAnswerHint: string;
  conflictReason: string;
  avoidTopics?: string[];
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  question: ParsedExamData[ExamMatrixPartKey][number];
  revisionReason: string;
  modelUsed: string;
} | null> {
  const expectedLevelVi = COGNITIVE_LEVEL_LABEL_VI[params.expectedLevel] || 'Thông hiểu';
  const fullTpl = getSectionJsonTemplate(params.part, true, false, params.subject).trim();
  const isStem = subjectUsesPythonCodeExecution(params.subject);
  const reconcileChain: readonly GeminiModelCandidate[] = isStem
    ? GEMINI_DEEP_REASONING_CHAIN
    : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-lite-latest'];

  const systemInstruction = `Bạn là CHỦ TỊCH HỘI ĐỒNG THẨM ĐỊNH CHUYÊN MÔN môn ${params.subject}.
QUÁ TRÌNH KIỂM CHỨNG ĐỘC LẬP ĐÃ PHÁT HIỆN VẤN ĐỀ / MÂU THUẪN ĐÁP ÁN:
- Lý do cần hiệu chỉnh: ${params.conflictReason}

NHIỆM VỤ:
1. Kiểm tra kỹ từ đầu nguyên văn đề bài, hình vẽ (\`variation_table\`, \`function_graph\`, \`svg_code\`), lời giải nháp ban đầu và lời giải độc lập không nhìn đáp án cũ.
2. Phân tích sai sót tính toán, mâu thuẫn giả thiết, lỗi sai chiều biến thiên / tọa độ điểm trên đồ thị / cạnh khuất-nhãn hình học SVG, chi tiết phi thực tế, thiếu quy tắc làm tròn hoặc độ khó lệch mức mục tiêu [${params.expectedLevel}] ${expectedLevelVi}.
3. Tự do dùng số liệu thực tế tự nhiên (KHÔNG gượng ép số chẵn nhân tạo), bảo đảm có nghĩa thực tiễn/vật lý và ghi rõ quy ước làm tròn nếu kết quả thập phân.
4. Sửa dứt điểm đề bài, BẮT BUỘC điền ĐẦY ĐỦ "question_text" (tuyệt đối không để trống), giữ lại hoặc vẽ lại ĐẦY ĐỦ \`variation_table\` / \`function_graph\` / \`geometry_figure\` / \`svg_code\` (nếu đề bài có hình hoặc yêu cầu vẽ hình minh họa thì BẮT BUỘC vẽ đẹp, phối \`<linearGradient>\` & mảng màu sắc hài hòa đẹp mắt thay vì đen trắng, tên điểm rõ ràng), viết lại lời giải chi tiết từng bước chuẩn 100% và chốt đáp án duy nhất vào "revised_question".

${COLORFUL_ILLUSTRATION_DIRECTIVE}
${getSubjectDomainQualityRules(params.subject)}
${getSubjectSolutionAndVerificationRules(params.subject, false)}

TRẢ VỀ DUY NHẤT JSON:
{
  "revision_reason": "Giải thích ngắn gọn 1 câu nguyên nhân sai lệch/phi thực tế và cách đã sửa chuẩn.",
  "revised_question": /* 01 OBJECT CÂU HỎI HOÀN CHỈNH theo đúng phần tử trong mảng "questions" dưới đây */
}
Cấu trúc tham chiếu:
${fullTpl}`;

  const draftSummary = {
    ...(params.draftQuestion.prompt ? { draft_question_text: params.draftQuestion.prompt } : {}),
    ...(params.draftQuestion.figure_svg &&
    !params.draftQuestion.variation_table &&
    !params.draftQuestion.function_graph
      ? { draft_svg_code: String(params.draftQuestion.figure_svg).slice(0, 4500) }
      : {}),
    ...(params.draftQuestion.correct_answer !== undefined
      ? { draft_correct_answer: params.draftQuestion.correct_answer }
      : {}),
    ...(Array.isArray(params.draftQuestion.statements)
      ? { draft_statements: params.draftQuestion.statements }
      : {}),
    ...(params.draftQuestion.explanation ? { draft_explanation: params.draftQuestion.explanation } : {}),
    ...(params.draftQuestion.solution ? { draft_solution: params.draftQuestion.solution } : {}),
  };

  const userPrompt = [
    `MÔN HỌC: ${params.subject} · VỊ TRÍ: ${params.slotCode || `Câu ${params.questionNumber}`} (${params.points}đ) · MỨC MỤC TIÊU: [${params.expectedLevel}] ${expectedLevelVi}`,
    params.unitName ? `ĐƠN VỊ KIẾN THỨC: ${params.unitName}` : '',
    params.yccd ? `YCCĐ: ${params.yccd}` : '',
    params.matrixContext ? `NGỮ CẢNH MA TRẬN / MÔ TẢ:\n${params.matrixContext.slice(0, 2000)}` : '',
    `NGUYÊN VĂN ĐỀ BÀI:\n${JSON.stringify(params.verbatimQuestionOnly, null, 2)}`,
    `LỜI GIẢI & ĐÁP ÁN NHÁP BAN ĐẦU:\n${JSON.stringify(draftSummary, null, 2)}`,
    `KẾT QUẢ GIẢI ĐỘC LẬP TỪ ĐẦU:\n${params.blindSolution}\nĐáp án độc lập: ${params.blindAnswerHint}`,
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG CÂU KHÁC TRONG ĐỀ:\n- ${params.avoidTopics.slice(-10).join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const { data: reconciled, modelUsed } = await generateStructuredJsonWithFallback<{
    revision_reason?: string;
    revised_question?: Record<string, unknown>;
  }>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: reconcileChain,
    temperature: 0.1,
    maxOutputTokens: 8_192,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 28_000,
  });

  if (!reconciled?.revised_question || typeof reconciled.revised_question !== 'object') {
    return null;
  }

  const normalizedList = normalizeSectionQuestions({
    part: params.part,
    rawSection: { questions: [reconciled.revised_question] },
    startNum: params.questionNumber,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    subject: params.subject,
  });

  if (!normalizedList || normalizedList.length === 0) {
    return null;
  }

  const mergedCandidate = mergeMissingDraftVisuals(
    normalizedList[0] as unknown as Record<string, unknown>,
    params.draftQuestion,
    params.conflictReason
  );
  if (!isValidNormalizedCandidate(params.part, mergedCandidate)) {
    return null;
  }

  return {
    question: mergedCandidate as unknown as ParsedExamData[ExamMatrixPartKey][number],
    revisionReason:
      String(reconciled.revision_reason || '').trim() ||
      `Đã đối chiếu giải độc lập và tự sửa lại cho chính xác (${params.conflictReason}).`,
    modelUsed,
  };
}

export async function auditAndRefineSingleQuestionWithGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  questionNumber: number;
  points: number;
  expectedLevel?: CognitiveLevel;
  slotCode?: string;
  chapterName?: string;
  unitName?: string;
  yccd?: string;
  tfLevelBreakdown?: string;
  customInstruction?: string;
  examTitle: string;
  examDescription: string;
  matrixContext?: string;
  draftQuestion: ParsedExamData[ExamMatrixPartKey][number];
  existingSharedPassage?: { id: string; title?: string; text: string };
  avoidTopics?: string[];
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  question: ParsedExamData[ExamMatrixPartKey][number];
  audit: QuestionAuditMeta;
  auditModelUsed?: string;
}> {
  const trimmedCustomInstruction = (params.customInstruction || '').trim();
  const explicitCustomLevel = trimmedCustomInstruction
    ? inferCognitiveLevelFromCustomInstruction(trimmedCustomInstruction)
    : undefined;
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixContext || ''} ${trimmedCustomInstruction}`
  );
  const expectedLevel: CognitiveLevel =
    explicitCustomLevel ||
    (trimmedCustomInstruction
      ? normalizeCognitiveLevel(
          (params.draftQuestion as { cognitive_level?: CognitiveLevel }).cognitive_level
        ) ||
        params.expectedLevel ||
        'TH'
      : params.expectedLevel ||
        normalizeCognitiveLevel(
          (params.draftQuestion as { cognitive_level?: CognitiveLevel }).cognitive_level
        ) ||
        'TH');
  const expectedLevelVi = COGNITIVE_LEVEL_LABEL_VI[expectedLevel] || 'Thông hiểu';

  const cleanDraft = applySingleQuestionSpecAndCleanup({
    part: params.part,
    question: params.draftQuestion as { question_number: number; points: number; prompt?: string },
    questionNumber: params.questionNumber,
    points: params.points,
    cognitiveLevel: expectedLevel,
    specCode: params.slotCode,
    specUnit: trimmedCustomInstruction ? undefined : params.unitName,
    specYccd: trimmedCustomInstruction ? undefined : params.yccd,
    existingSharedPassage: params.existingSharedPassage,
    preserveVisualRef: true,
  });

  const auditChain = getAuditModelChain(resolvedSubject, params.part, expectedLevel);
  const domainRules = getSubjectDomainQualityRules(resolvedSubject);

  // TÁCH BIỆT HOÀN TOÀN NGUYÊN VĂN ĐỀ BÀI — TUYỆT ĐỐI KHÔNG ĐƯA ĐÁP ÁN HAY LỜI GIẢI CŨ VÀO ĐÂY
  const draftRec = cleanDraft as unknown as Record<string, unknown>;
  const verbatimQuestionOnly: Record<string, unknown> = {
    question_number: params.questionNumber,
    points: params.points,
    cognitive_level: expectedLevel,
    ...(draftRec.shared_passage_title ? { shared_passage_title: draftRec.shared_passage_title } : {}),
    ...(draftRec.shared_passage ? { shared_passage: draftRec.shared_passage } : {}),
    prompt: draftRec.prompt,
    ...(draftRec.variation_table ? { variation_table: draftRec.variation_table } : {}),
    ...(draftRec.function_graph ? { function_graph: draftRec.function_graph } : {}),
    ...(draftRec.figure_svg && !draftRec.variation_table && !draftRec.function_graph
      ? { figure_svg: String(draftRec.figure_svg).slice(0, 4500) }
      : {}),
    ...(draftRec.figure_svg ? { has_svg_figure: true } : {}),
    ...(Array.isArray(draftRec.options)
      ? {
          options: (draftRec.options as Array<{ label: string; text: string }>).map((o) => ({
            label: o.label,
            text: o.text,
          })),
        }
      : {}),
    ...(Array.isArray(draftRec.statements)
      ? {
          statements: (draftRec.statements as Array<{ label: string; text: string }>).map((s) => ({
            label: s.label,
            text: s.text,
          })),
        }
      : {}),
  };

  const systemInstruction = `Bạn là CHUYÊN GIA GIẢI ĐỀ & KIỂM CHỨNG ĐỘC LẬP môn ${resolvedSubject} (${getSubjectExpertPersona(resolvedSubject, 'solve')}).
NGUYÊN TẮC BẮT BUỘC: Bạn CHỈ nhận được NGUYÊN VĂN ĐỀ BÀI (hoàn toàn KHÔNG có đáp án hay lời giải nháp). Hãy tự đọc đề, giải độc lập từ đầu và thẩm định câu hỏi (${params.slotCode || `Câu ${params.questionNumber}`} · ${EXAM_PART_NAME_MAP[params.part]} · ${params.points} điểm):

1. GIẢI ĐỘC LẬP TỪ ĐẦU & KIỂM TRA ĐỒNG BỘ HÌNH/BBT/ĐỒ THỊ (Không thiên kiến đáp án cũ):
   - Đọc kỹ từng giả thiết, bảng số liệu, \`variation_table\`, \`function_graph\`, \`figure_svg\` và tự giải hoàn chỉnh từng bước trong "independent_solution".
   - KIỂM TRA CHÉO HÌNH VẼ: Nếu câu hỏi có \`variation_table\`, \`function_graph\` hoặc \`figure_svg\`, BẮT BUỘC đối chiếu chiều biến thiên, tiệm cận, điểm cực trị/giao trục, đỉnh/cạnh khuất nét đứt/đường vuông góc đáy và **độ rõ tên tất cả các điểm hình học** ($S, A, B, C, D, H, O...$) + màu sắc minh họa với đề bài và lời giải. Nếu phát hiện hình vẽ sai giả thiết, lệch chiều biến thiên, sai tọa độ điểm, thiếu tên điểm hoặc chữ chồng đè nét vẽ -> đặt "question_has_flaw": true và trả về "revised_question" đã sửa chuẩn cả dữ liệu hình!
   - Tự chốt đáp án độc lập:
     + Trắc nghiệm nhiều lựa chọn: xác định đúng 01 ký tự "solved_correct_answer" (A/B/C/D) và kiểm tra không có 2 phương án đều đúng hoặc không có phương án đúng.
     + Đúng – Sai: tự xét ĐÚNG / SAI độc lập cho CẢ 4 mệnh đề a, b, c, d vào "solved_statements".
     + Trả lời ngắn: tính độc lập ra con số duy nhất vào "solved_correct_answer" (+ dạng tương đương vào "solved_accepted_variants").
     + Tự luận: giải độc lập các bước chính và chốt kết quả cuối vào "solved_correct_answer".

2. KIỂM TRA TÍNH HỢP LÝ THỰC TIỄN (KHÔNG ÉP SỐ ĐẸP NHÂN TẠO):
   - Với bài toán gắn bối cảnh thực tế: KHÔNG yêu cầu số liệu phải chẵn hay đẹp gượng ép. Miễn số liệu ĐÚNG BẢN CHẤT, CÓ NGHĨA VẬT LÝ/THỰC TẾ và KHÔNG VI PHẠM ĐIỀU KIỆN (thời gian/chi phí/nồng độ/khối lượng hợp lý đời sống, số nguyên cho người/đối tượng...) là ĐẠT ("realism_ok": true).
   - Nếu là bài toán có kết quả thập phân lẻ ở Trả lời ngắn hoặc thực tế: kiểm tra xem đề đã nêu rõ quy ước làm tròn hay chưa. Nếu đề có chi tiết phi thực tế, mâu thuẫn giả thiết, thiếu điều kiện hoặc thiếu quy ước làm tròn cần thiết -> đặt "realism_ok": false / "question_has_flaw": true và trả về "revised_question" đã sửa chuẩn.

${trimmedCustomInstruction ? `3. KIỂM TRA TUÂN THỦ TUYỆT ĐỐI YÊU CẦU MÔ TẢ CỦA GIÁO VIÊN (ƯU TIÊN #1 — KHÔNG KÉO VỀ ĐỀ CŨ):
   - Giáo viên vừa trực tiếp yêu cầu sửa/đổi câu hỏi theo mô tả sau:
     """${trimmedCustomInstruction}"""
   - BẮT BUỘC đối chiếu xem câu dự thảo có ĐÁP ỨNG ĐÚNG VÀ ĐẦY ĐỦ 100% mô tả của giáo viên chưa (đúng chủ đề, đúng dạng toán, đúng mức độ nhận thức nếu giáo viên yêu cầu, đúng yêu cầu vẽ/thêm/bỏ/giữ hình, hoặc đúng dữ kiện yêu cầu).
   - TUYỆT ĐỐI KHÔNG tự ý đánh "matches_spec": false hay kéo câu hỏi quay về chủ đề / mức độ ma trận cũ nếu giáo viên chủ động đổi khác! Nếu câu đã tuân thủ đúng yêu cầu của giáo viên và đúng toán học -> giữ "matches_spec": true, "matches_level": true.
   - Chỉ đặt "question_has_flaw": true và trả "revised_question" (vẫn BÁM SÁT 100% yêu cầu giáo viên) nếu câu dự thảo sai toán học, thiếu điều kiện, hình sai/chồng chữ, hoặc chưa làm đúng mô tả của giáo viên.` : `3. KIỂM TRA MỨC ĐỘ NHẬN THỨC & KHỚP 100% MA TRẬN / MÔ TẢ:
   - Đối chiếu chặt chẽ nội dung câu hỏi với đơn vị kiến thức / chủ đề (${params.unitName || 'theo ma trận'}), YCCĐ (${params.yccd || 'theo đặc tả'}), ngữ cảnh mô tả đề và mức mục tiêu [${expectedLevel}] ${expectedLevelVi}:
     + NB: trực tiếp nhận diện/định nghĩa/công thức, không đánh đố nhiều bước.
     + TH: 1–2 bước hiểu bản chất/suy luận vừa phải.
     + VD: kết hợp nhiều bước biến đổi hoặc bài toán thực tế vừa phải — KHÔNG quá dễ ngang NB/TH.
     + VDC: phân hóa sâu, tối ưu thực tế/tham số/tổng hợp — KHÔNG quá tầm thường.
   - Nếu là câu Đúng/Sai 4 ý: kiểm tra phân tầng 4 ý a, b, c, d khớp chính xác với phân bổ mức độ trong ma trận hoặc mô tả đề bài (nếu đề bài/ma trận không tách riêng từng ý thì kiểm tra độ phân hóa hợp lý quanh mức [${expectedLevel}] ${expectedLevelVi}).
   - Nếu câu hỏi sai chủ đề/đơn vị kiến thức/mô tả của người ra đề -> đặt "matches_spec": false, "question_has_flaw": true, giải thích rõ ở "flaw_reason" và trả về "revised_question" đúng chủ đề mục tiêu.
   - Nếu câu hỏi bị lỗi giả thiết, phi thực tế, thiếu dữ kiện hình vẽ, hoặc lệch hẳn mức [${expectedLevel}] -> đặt "question_has_flaw": true, giải thích rõ ở "flaw_reason" và trả về "revised_question" hoàn chỉnh đã sửa lại đề + lời giải + đáp án.
   - Nếu đề bài HỢP LÝ THỰC TẾ, ĐÚNG MỨC [${expectedLevel}] và ĐÚNG ĐẶC TẢ -> đặt "question_has_flaw": false, "revised_question": null (hệ thống sẽ tự đối chiếu đáp án bạn vừa giải độc lập với đáp án của người soạn!).`}

${domainRules}

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG MẪU:
${buildBlindAuditJsonTemplate(params.part, resolvedSubject)}`;

  const auditUserPrompt = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `MÔN HỌC: ${resolvedSubject} · VỊ TRÍ: ${params.slotCode || `Câu ${params.questionNumber}`} · ĐIỂM: ${params.points}`,
    trimmedCustomInstruction
      ? `YÊU CẦU CHỈNH SỬA / ĐỔI CÂU TỪ GIÁO VIÊN (ƯU TIÊN TUYỆT ĐỐI #1):\n"""${trimmedCustomInstruction}"""`
      : '',
    trimmedCustomInstruction && !explicitCustomLevel
      ? `MỨC ĐỘ ĐỀ XUẤT TRONG DỰ THẢO: [${expectedLevel}] ${expectedLevelVi} (chỉ giữ nếu phù hợp yêu cầu giáo viên)`
      : `MỨC ĐỘ MỤC TIÊU BẮT BUỘC: [${expectedLevel}] ${expectedLevelVi}`,
    !trimmedCustomInstruction && (params.chapterName || params.unitName)
      ? `CHỦ ĐỀ / ĐƠN VỊ KIẾN THỨC: ${[params.chapterName, params.unitName].filter(Boolean).join(' — ')}`
      : '',
    !trimmedCustomInstruction && params.yccd ? `YÊU CẦU CẦN ĐẠT (BẢN ĐẶC TẢ): ${params.yccd}` : '',
    !trimmedCustomInstruction && params.tfLevelBreakdown
      ? `PHÂN BỔ Ý ĐÚNG/SAI THEO MA TRẬN: ${params.tfLevelBreakdown}`
      : '',
    !trimmedCustomInstruction && params.matrixContext ? `NGỮ CẢNH MA TRẬN: ${params.matrixContext}` : '',
    params.existingSharedPassage?.text
      ? `NGỮ LIỆU ĐỌC HIỂU ĐÍNH KÈM:\n[${params.existingSharedPassage.title || 'Ngữ liệu chung'}]\n${params.existingSharedPassage.text}`
      : '',
    `NGUYÊN VĂN ĐỀ BÀI CẦN GIẢI ĐỘC LẬP & KIỂM CHỨNG:\n${JSON.stringify(verbatimQuestionOnly, null, 2)}`,
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP VỚI CÁC CÂU KHÁC TRONG ĐỀ (nếu viết lại):\n- ${params.avoidTopics.slice(-14).join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const { data: rawBlind, modelUsed: auditModelUsed } = await generateStructuredJsonWithFallback<{
      realism_check?: string;
      level_evaluation?: string;
      independent_solution?: string;
      solved_correct_answer?: string;
      solved_accepted_variants?: string[];
      solved_statements?: Array<{ label?: string; is_true?: boolean }>;
      realism_ok?: boolean;
      matches_level?: boolean;
      matches_spec?: boolean;
      actual_level?: string;
      question_has_flaw?: boolean;
      flaw_reason?: string;
      audit_note?: string;
      revised_question?: Record<string, unknown> | null;
    }>({
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      parts: [{ text: auditUserPrompt }],
      systemInstruction,
      modelChain: auditChain,
      temperature: 0.1,
      maxOutputTokens: 8_192,
      firstChunkTimeoutMs: Math.min(expectedLevel === 'VDC' ? 10_000 : 9_000, params.totalBudgetMs ?? 10_000),
      totalBudgetMs: params.totalBudgetMs ?? (expectedLevel === 'VDC' ? 30_000 : 24_000),
    });

    const rawRealismOk = rawBlind?.realism_ok !== false;
    const rawMatchesLevel = rawBlind?.matches_level !== false;
    const rawMatchesSpec = rawBlind?.matches_spec !== false;
    const rawHasFlaw = Boolean(rawBlind?.question_has_flaw);
    const parsedActualLevel = normalizeCognitiveLevel(rawBlind?.actual_level) || expectedLevel;

    const draftObj = cleanDraft as unknown as Record<string, unknown>;
    const visualConsistency = auditQuestionVisualConsistency(draftObj);
    const pinnedPassage = params.existingSharedPassage?.text
      ? params.existingSharedPassage
      : typeof draftObj.shared_passage === 'string' && draftObj.shared_passage.trim()
      ? {
          id: String(draftObj.shared_passage_id || `passage-${params.questionNumber}`),
          title: typeof draftObj.shared_passage_title === 'string' ? draftObj.shared_passage_title : undefined,
          text: draftObj.shared_passage,
        }
      : undefined;

    const finalizeCandidate = (candidate: ParsedExamData[ExamMatrixPartKey][number]) =>
      applySingleQuestionSpecAndCleanup({
        part: params.part,
        question: candidate as { question_number: number; points: number; prompt?: string },
        questionNumber: params.questionNumber,
        points: params.points,
        cognitiveLevel:
          explicitCustomLevel ||
          normalizeCognitiveLevel((candidate as { cognitive_level?: CognitiveLevel }).cognitive_level) ||
          expectedLevel,
        specCode: params.slotCode,
        specUnit: trimmedCustomInstruction ? undefined : params.unitName,
        specYccd: trimmedCustomInstruction ? undefined : params.yccd,
        existingSharedPassage:
          params.existingSharedPassage ||
          (pinnedPassage && !(candidate as { shared_passage?: string }).shared_passage
            ? pinnedPassage
            : undefined),
      });

    const requiresExplicitVisual = Boolean(
      params.requiresVisual ||
        draftObj.figure_svg ||
        draftObj.variation_table ||
        draftObj.function_graph ||
        hasVisualIllustrationRequest(`${params.yccd || ''}\n${params.matrixContext || ''}\n${String(draftObj.prompt || '')}`)
    );

    // Trường hợp 1: Verifier đã phát hiện lỗi giả thiết/phi thực tế/lệch mức và tự sửa xong revised_question
    if (
      (rawHasFlaw || !rawRealismOk || !rawMatchesLevel || !rawMatchesSpec) &&
      rawBlind?.revised_question &&
      typeof rawBlind.revised_question === 'object'
    ) {
      const normalizedRevised = normalizeSectionQuestions({
        part: params.part,
        rawSection: { questions: [rawBlind.revised_question] },
        startNum: params.questionNumber,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
        subject: resolvedSubject,
      });

      if (normalizedRevised && normalizedRevised.length > 0) {
        const mergedRev = mergeMissingDraftVisuals(
          normalizedRevised[0] as unknown as Record<string, unknown>,
          draftObj,
          String(rawBlind.flaw_reason || '')
        );
        const revHasVisual = Boolean(
          mergedRev.figure_svg || mergedRev.variation_table || mergedRev.function_graph
        );
        const validRev =
          isValidNormalizedCandidate(params.part, mergedRev) &&
          (!requiresExplicitVisual || revHasVisual) &&
          auditQuestionVisualConsistency(mergedRev).ok;

        if (validRev) {
          const finalQuestion = finalizeCandidate(
            mergedRev as unknown as ParsedExamData[ExamMatrixPartKey][number]
          );
          const reason = String(
            rawBlind.flaw_reason ||
              rawBlind.audit_note ||
              'Đã tự sửa lại đề bài và lời giải cho hợp lý thực tế và đúng mức độ.'
          );
          const auditMeta = buildQuestionAuditMeta({
            expectedLevel,
            actualLevel: expectedLevel,
            matchesLevel: true,
            matchesSpec: true,
            accuracyOk: true,
            realismOk: true,
            independentMatch: true,
            adjusted: true,
            note: reason,
          });
          return {
            question: {
              ...(finalQuestion as unknown as Record<string, unknown>),
              audit: auditMeta,
            } as unknown as ParsedExamData[ExamMatrixPartKey][number],
            audit: auditMeta,
            auditModelUsed,
          };
        }
      }
    }

    // Trường hợp 2: Đối chiếu kết quả Giải độc lập với Đáp án nháp ban đầu
    const comparison = compareDraftWithBlindSolve({
      part: params.part,
      subject: resolvedSubject,
      cleanDraft: draftObj,
      blindData: rawBlind || {},
    });

    const missingRequiredVisual =
      requiresExplicitVisual &&
      !draftObj.figure_svg &&
      !draftObj.variation_table &&
      !draftObj.function_graph;

    const needsReconcile =
      !comparison.matched ||
      !visualConsistency.ok ||
      missingRequiredVisual ||
      rawHasFlaw ||
      !rawRealismOk ||
      !rawMatchesLevel ||
      !rawMatchesSpec;

    if (!needsReconcile) {
      const cleanNote = String(
        rawBlind?.audit_note ||
          `Giải độc lập từ đầu trùng khớp kết quả, dữ kiện hợp lý thực tế và đúng mức ${expectedLevelVi}.`
      );
      const verifiedAudit = buildQuestionAuditMeta({
        expectedLevel,
        actualLevel: parsedActualLevel,
        matchesLevel: true,
        matchesSpec: true,
        accuracyOk: true,
        realismOk: true,
        independentMatch: true,
        adjusted: false,
        note: cleanNote,
      });
      return {
        question: {
          ...(cleanDraft as unknown as Record<string, unknown>),
          audit: verifiedAudit,
        } as unknown as ParsedExamData[ExamMatrixPartKey][number],
        audit: verifiedAudit,
        auditModelUsed,
      };
    }

    // Trường hợp 3: Phát hiện lệch đáp án (Draft !== Blind) hoặc lỗi chưa có revised_question hợp lệ -> Đối chiếu & Tự sửa
    const conflictSummary = [
      !comparison.matched ? comparison.mismatchSummary : '',
      !visualConsistency.ok && visualConsistency.issue ? visualConsistency.issue : '',
      missingRequiredVisual
        ? 'Thiếu dữ liệu hình vẽ minh họa bắt buộc (svg_code / variation_table / function_graph) theo yêu cầu đề/ma trận.'
        : '',
      rawHasFlaw && rawBlind?.flaw_reason ? rawBlind.flaw_reason : '',
      !rawRealismOk && rawBlind?.realism_check ? rawBlind.realism_check : '',
      !rawMatchesLevel && rawBlind?.level_evaluation ? rawBlind.level_evaluation : '',
      !rawMatchesSpec ? `Chệch đơn vị kiến thức / YCCĐ ma trận (${params.unitName || params.yccd || 'đặc tả'}).` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const blindAnswerHint =
      params.part === 'true_false' && Array.isArray(rawBlind?.solved_statements)
        ? rawBlind.solved_statements
            .map((s) => `${s.label}) ${s.is_true ? 'Đúng' : 'Sai'}`)
            .join(', ')
        : String(rawBlind?.solved_correct_answer || '(Xem trong lời giải độc lập)');

    const reconciled = await reconcileQuestionConflictWithGemini({
      part: params.part,
      subject: resolvedSubject,
      questionNumber: params.questionNumber,
      points: params.points,
      expectedLevel,
      slotCode: params.slotCode,
      unitName: trimmedCustomInstruction ? undefined : params.unitName,
      yccd: trimmedCustomInstruction ? undefined : params.yccd,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
      matrixContext: trimmedCustomInstruction
        ? `YÊU CẦU TỪ GIÁO VIÊN (TUÂN THỦ 100%): ${trimmedCustomInstruction}`
        : params.matrixContext,
      verbatimQuestionOnly,
      draftQuestion: draftObj,
      blindSolution: String(rawBlind?.independent_solution || ''),
      blindAnswerHint,
      conflictReason: conflictSummary || 'Cần kiểm chứng lại tính đúng & mức độ.',
      avoidTopics: params.avoidTopics,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
    }).catch(() => null);

    if (reconciled) {
      const finalQuestion = finalizeCandidate(reconciled.question);
      const adjustedAudit = buildQuestionAuditMeta({
        expectedLevel,
        actualLevel: expectedLevel,
        matchesLevel: true,
        matchesSpec: true,
        accuracyOk: true,
        realismOk: true,
        independentMatch: true,
        adjusted: true,
        note: reconciled.revisionReason,
      });
      return {
        question: {
          ...(finalQuestion as unknown as Record<string, unknown>),
          audit: adjustedAudit,
        } as unknown as ParsedExamData[ExamMatrixPartKey][number],
        audit: adjustedAudit,
        auditModelUsed: reconciled.modelUsed || auditModelUsed,
      };
    }

    // Fallback an toàn nếu bước Reconcile gặp lỗi mạng: gắn warning để giáo viên rà soát ngay
    const warningAudit = buildQuestionAuditMeta({
      expectedLevel,
      actualLevel: parsedActualLevel,
      matchesLevel: rawMatchesLevel,
      matchesSpec: rawMatchesSpec,
      accuracyOk: comparison.matched && visualConsistency.ok && !rawHasFlaw,
      realismOk: rawRealismOk,
      independentMatch: comparison.matched,
      adjusted: false,
      note: conflictSummary || 'Giải độc lập phát hiện điểm cần giáo viên rà soát thêm.',
    });
    return {
      question: {
        ...(cleanDraft as unknown as Record<string, unknown>),
        audit: warningAudit,
      } as unknown as ParsedExamData[ExamMatrixPartKey][number],
      audit: warningAudit,
      auditModelUsed,
    };
  } catch (err) {
    const fallbackNote =
      err instanceof Error && err.message
        ? `Chưa hoàn tất kiểm chứng độc lập (${err.message.slice(0, 120)}). Giáo viên vui lòng rà soát thêm.`
        : 'Chưa hoàn tất bước kiểm chứng độc lập do tạm nghẽn kết nối. Giáo viên vui lòng rà soát thêm.';
    const warningAudit = buildQuestionAuditMeta({
      expectedLevel,
      actualLevel: expectedLevel,
      matchesLevel: true,
      matchesSpec: true,
      accuracyOk: false,
      realismOk: true,
      adjusted: false,
      note: fallbackNote,
    });
    return {
      question: {
        ...(cleanDraft as unknown as Record<string, unknown>),
        audit: warningAudit,
      } as unknown as ParsedExamData[ExamMatrixPartKey][number],
      audit: warningAudit,
    };
  }
}

export async function generateAndAuditSingleMatrixQuestionWithGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  slotCode?: string;
  questionNumber: number;
  totalInSection?: number;
  points: number;
  cognitiveLevel: CognitiveLevel;
  chapterName?: string;
  unitName?: string;
  yccd?: string;
  tfLevelBreakdown?: string;
  examTitle: string;
  examDescription: string;
  matrixSummary?: string;
  sectionInstruction?: string;
  promptText?: string;
  extractedMatrixText?: string;
  avoidTopics?: string[];
  sharedPassageInstruction?: 'create' | 'reuse';
  existingSharedPassage?: { id: string; title?: string; text: string };
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  audit: QuestionAuditMeta;
  modelUsed: string;
  auditModelUsed?: string;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const expectedLevel = normalizeCognitiveLevel(params.cognitiveLevel) || 'TH';
  const expectedLevelVi = COGNITIVE_LEVEL_LABEL_VI[expectedLevel] || 'Thông hiểu';
  const useFastCodeAudit = params.auditMode === 'code_fast';
  const singleDeadlineAt = Date.now() + 49_000;

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixSummary || ''} ${params.promptText || ''}`
  );

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    promptText: [params.unitName, params.yccd, params.sectionInstruction, params.promptText]
      .filter(Boolean)
      .join('\n'),
    part: params.part,
    startQuestionNumber: targetNum,
    count: 1,
    totalInSection: params.totalInSection,
    levelSlots: [expectedLevel],
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const domainRules = getSubjectDomainQualityRules(resolvedSubject, useFastCodeAudit);
  const solutionRules = getSubjectSolutionAndVerificationRules(
    resolvedSubject,
    useFastCodeAudit,
    useFastCodeAudit
  );

  const subjectLatexNote =
    resolvedSubject === 'Hóa học'
      ? `- Bọc mọi công thức hóa học/phản ứng trong \`$\\\\ce{...}$\` hoặc \`$$\\\\ce{...}$$\`, công thức toán/mol trong \`$...$\` (escape backslash chuẩn JSON: \\\\frac, \\\\ce).`
      : resolvedSubject === 'Tiếng Anh'
      ? `- Với câu Phát âm giữ thẻ \`<u>...</u>\` gạch chân đúng âm tiết kiểm tra; bài đọc hiểu/điền khuyết điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\`.`
      : resolvedSubject === 'Ngữ văn'
      ? `- Với Đọc hiểu điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (nếu dùng chung ngữ liệu từ câu trước, tuyệt đối dùng đúng ngữ liệu được cấp); bám chính xác điểm số ${targetPoints}đ.`
      : `- Mọi công thức Toán/KHTN bọc bằng $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).`;

  const formatSpecificSolveRules: Record<ExamMatrixPartKey, string> = {
    multiple_choice:
      '- PHẦN I (TN NHIỀU LỰA CHỌN): Chỉ rõ 01 đáp án đúng duy nhất (`correct_answer`: A/B/C/D) và trình bày `explanation` rõ ràng giải thích vì sao đáp án đó đúng. Lưu ý độ khó: Nhận biết hỏi trực diện 1 bước; Thông hiểu suy luận/biến đổi 1–2 bước vừa phải, không biến thành câu Vận dụng phức tạp.',
    true_false:
      '- PHẦN II (ĐÚNG – SAI): Với cả 4 ý `a, b, c, d`, xác định chính xác `is_true` (true/false) và trong `explanation` BẮT BUỘC phân tích + tính toán kiểm chứng rõ từng ý `a) Đúng/Sai — ...`, `b) Đúng/Sai — ...`, `c) Đúng/Sai — ...`, `d) Đúng/Sai — ...`. Nếu phân bổ không quy định khác, BẮT BUỘC phân tầng chuẩn: ý a) Nhận biết trực tiếp; ý b) và c) Thông hiểu (tính/suy luận 1–2 bước); ý d) Vận dụng (tổng hợp/thực tiễn).',
    short_answer:
      '- PHẦN III (TRẢ LỜI NGẮN): Trình bày đầy đủ các bước tính dẫn ra kết quả cuối cùng trong `explanation`; ghi rõ quy tắc làm tròn ngay cuối đề nếu thập phân; KHÔNG chèn dòng "Đáp số: ..." vào đề bài; `correct_answer` chỉ là 1 con số duy nhất không kèm đơn vị. Câu Vận dụng thiết kế 2–3 bước tổng hợp/thực tiễn; câu Vận dụng cao phân hóa sâu sắc (tối ưu/tham số/nhiều giai đoạn).',
    essay:
      `- PHẦN IV (TỰ LUẬN): Trình bày lời giải chi tiết đầy đủ các bước trong \`solution\` (có dòng kết luận in đậm \`**Vậy ...**\` nếu là môn KHTN) và lập bảng phân chia điểm thành phần \`rubric\` có tổng bằng ĐÚNG ${targetPoints} điểm. Câu Vận dụng đánh giá tổng hợp chuẩn; câu Vận dụng cao mang tính phân hóa sâu.`,
  };

  let passageGuidance = '';
  if (params.sharedPassageInstruction === 'reuse' && params.existingSharedPassage?.text) {
    passageGuidance = `CHẾ ĐỘ NGỮ LIỆU CHUNG (BẮT BUỘC):
- KHÔNG sáng tác đoạn văn/ngữ liệu mới. Hãy đặt câu hỏi ${params.slotCode || `Câu ${targetNum}`} xoay quanh CHÍNH XÁC ngữ liệu dưới đây và giữ nguyên "shared_passage_id": "${params.existingSharedPassage.id}":
[${params.existingSharedPassage.title || 'Ngữ liệu đọc hiểu'}]
${params.existingSharedPassage.text}`;
  } else if (params.sharedPassageInstruction === 'create') {
    passageGuidance = `CHẾ ĐỘ NGỮ LIỆU CHUNG (MỞ ĐẦU NHÓM ĐỌC HIỂU):
- Biên soạn 01 đoạn ngữ liệu văn học/nghị luận hoặc bài đọc Tiếng Anh chất lượng cao vào "shared_passage_id", "shared_passage_title", "shared_passage" để dùng chung cho nhóm câu đọc hiểu liên tiếp này, đồng thời biên soạn Câu ${targetNum} bám sát ngữ liệu đó.`;
  }

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ (TẠO 01 CÂU + ĐÁP ÁN CHUẨN & LỜI GIẢI ${useFastCodeAudit ? 'NGẮN GỌN, RÕ RÀNG' : 'CHI TIẾT'}):
- Tạo DUY NHẤT 01 câu hỏi cho vị trí ${params.slotCode || `Câu ${targetNum}`} (${targetNum}/${params.totalInSection || targetNum}) thuộc ${EXAM_PART_NAME_MAP[params.part]}, điểm số CHÍNH XÁC: ${targetPoints} điểm.
- MỨC ĐỘ NHẬN THỨC BẮT BUỘC: [${expectedLevel}] ${expectedLevelVi}.
- TÍNH THỰC TIỄN & QUY ƯỚC LÀM TRÒN: Với bài toán gắn bối cảnh thực tế, KHÔNG gượng ép số liệu phải ra số chẵn/đẹp nhân tạo; ưu tiên số liệu hợp lý đời sống, có nghĩa vật lý/thực tế, không vi phạm điều kiện bài toán và nêu rõ quy tắc làm tròn ngay cuối đề nếu kết quả lẻ.${useFastCodeAudit ? '\n- TRỌNG TÂM TỐC ĐỘ: Chỉ sinh nội dung câu hỏi, đáp án chuẩn và lời giải ngắn gọn/rõ ràng các bước chính; KHÔNG viết diễn giải kiểm chứng độc lập hay nháp dài dòng.' : ''}
${domainRules}

${solutionRules}

${formatSpecificSolveRules[params.part]}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG WEB & DOCX:
${subjectLatexNote}
- Không ghi tiền tố "Câu ${targetNum}:" ở đầu "question_text"; không chèn dòng "Đáp số: ..." vào đề bài.
- Bảng số liệu thống kê/mẫu số liệu viết dạng BẢNG NGANG 2-3 HÀNG bằng Markdown.
- Dùng \`geometry_figure\` hoặc \`svg_code\` nhiều màu sắc cho hình vẽ minh họa; BBT dùng \`variation_table\`; Đồ thị dùng \`function_graph\`. Không sinh <br> hay <img>.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG CẤU TRÚC MẪU SAU (chỉ gồm ĐÚNG 1 phần tử trong mảng "questions"):
${getSectionJsonTemplate(params.part, !useFastCodeAudit, useFastCodeAudit, resolvedSubject, useFastCodeAudit)}`;

  const userPrompt = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `MÔN HỌC BẮT BUỘC: ${resolvedSubject}`,
    `VỊ TRÍ CÂU CẦN TẠO: ${params.slotCode || `Câu ${targetNum}`} · ${EXAM_PART_NAME_MAP[params.part]} · Số thứ tự trong phần: ${targetNum} · Điểm: ${targetPoints}`,
    `MỨC ĐỘ BẮT BUỘC: [${expectedLevel}] ${expectedLevelVi} (điền "${expectedLevel}" vào "cognitive_level")`,
    params.chapterName || params.unitName
      ? `CHỦ ĐỀ / ĐƠN VỊ KIẾN THỨC: ${[params.chapterName, params.unitName].filter(Boolean).join(' — ')}`
      : '',
    params.yccd ? `YÊU CẦU CẦN ĐẠT (BẢN ĐẶC TẢ): ${params.yccd}` : '',
    params.tfLevelBreakdown
      ? `PHÂN BỔ MỨC ĐỘ CÁC Ý a, b, c, d THEO MA TRẬN: ${params.tfLevelBreakdown}`
      : '',
    passageGuidance,
    params.sectionInstruction ? `HƯỚNG DẪN CHUNG CỦA PHẦN:\n${params.sectionInstruction}` : '',
    params.matrixSummary ? `TỔNG QUAN MA TRẬN ĐỀ:\n${params.matrixSummary}` : '',
    params.promptText ? `YÊU CẦU TỪ GIÁO VIÊN:\n${params.promptText}` : '',
    params.extractedMatrixText ? `CHI TIẾT BẢNG MA TRẬN & ĐẶC TẢ:\n${params.extractedMatrixText.slice(0, 6000)}` : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TUYỆT ĐỐI TRÁNH TRÙNG LẶP Ý / SỐ LIỆU VỚI CÁC CÂU ĐÃ TẠO TRONG ĐỀ:\n- ${params.avoidTopics.slice(-24).join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const draftChain: readonly GeminiModelCandidate[] =
    !useFastCodeAudit && expectedLevel === 'VDC' && subjectUsesPythonCodeExecution(resolvedSubject)
      ? GEMINI_STANDARD_REASONING_CHAIN
      : GEMINI_MATRIX_MODEL_CHAIN;

  const { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    bypassRateLimitCooldown: params.bypassRateLimitCooldown,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: draftChain,
    temperature: 0.15,
    maxOutputTokens: useFastCodeAudit ? 4_096 : 8_192,
    firstChunkTimeoutMs: useFastCodeAudit ? 9_000 : expectedLevel === 'VDC' ? 10_000 : 9_000,
    totalBudgetMs: useFastCodeAudit ? 24_000 : expectedLevel === 'VDC' ? 28_000 : 22_000,
  });

  const normalizedDrafts = normalizeSectionQuestions({
    part: params.part,
    rawSection,
    startNum: targetNum,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    subject: resolvedSubject,
  });

  if (!normalizedDrafts || normalizedDrafts.length === 0) {
    throw new GeminiApiError(
      `AI chưa trả về nội dung hợp lệ cho ${params.slotCode || `Câu ${targetNum}`}. Vui lòng thử lại.`,
      500
    );
  }

  let draftQuestion = applySingleQuestionSpecAndCleanup({
    part: params.part,
    question: normalizedDrafts[0] as { question_number: number; points: number; prompt?: string },
    questionNumber: targetNum,
    points: targetPoints,
    cognitiveLevel: expectedLevel,
    specCode: params.slotCode,
    specUnit: params.unitName,
    specYccd: params.yccd,
    existingSharedPassage: params.existingSharedPassage,
    preserveVisualRef: !useFastCodeAudit,
  });

  // Kiểm tra nhanh bằng logic code khi bật chế độ tối ưu tốc độ (không kẹp cuộc gọi AI kiểm chứng nặng thứ 2)
  if (useFastCodeAudit) {
    if (hasOrphanedVisualReference(draftQuestion as Parameters<typeof hasOrphanedVisualReference>[0])) {
      const promptOnly = (draftQuestion.prompt || '').replace(ORPHAN_FIGURE_REF_RE, '').replace(/\s{2,}/g, ' ').trim();
      draftQuestion = { ...draftQuestion, prompt: promptOnly };
    }
    const validated = validateMatrixQuestionFastWithCode({
      part: params.part,
      subject: resolvedSubject,
      question: draftQuestion,
      expectedLevel,
      questionNumber: targetNum,
      points: targetPoints,
    });
    return {
      part: params.part,
      question: validated.question,
      audit: validated.audit,
      modelUsed,
    };
  }

  // BƯỚC 3 (Khi bật kiểm chứng AI sâu): Tự kiểm tra độc lập bằng AI & tự sửa nếu lệch
  const audited = await auditAndRefineSingleQuestionWithGemini({
    part: params.part,
    subject: resolvedSubject,
    questionNumber: targetNum,
    points: targetPoints,
    expectedLevel,
    slotCode: params.slotCode,
    chapterName: params.chapterName,
    unitName: params.unitName,
    yccd: params.yccd,
    tfLevelBreakdown: params.tfLevelBreakdown,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    matrixContext: [params.matrixSummary, params.sectionInstruction, params.promptText]
      .filter(Boolean)
      .join('\n'),
    draftQuestion,
    existingSharedPassage: params.existingSharedPassage,
    avoidTopics: params.avoidTopics,
    requiresVisual: hasVisualIllustrationRequest(`${params.yccd || ''}\n${params.unitName || ''}`),
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    totalBudgetMs: Math.max(10_000, singleDeadlineAt - Date.now() - 2_000),
  });

  return {
    part: params.part,
    question: audited.question,
    audit: audited.audit,
    modelUsed,
    ...(audited.auditModelUsed ? { auditModelUsed: audited.auditModelUsed } : {}),
  };
}

export interface MatrixBatchSlotInput {
  slotCode?: string;
  questionNumber: number;
  points: number;
  cognitiveLevel: CognitiveLevel;
  chapterName?: string;
  unitName?: string;
  yccd?: string;
  tfLevelBreakdown?: string;
  sharedPassageGroup?: string;
  sharedPassageRole?: 'create' | 'reuse';
}

function buildVerbatimQuestionForBlindVerify(params: {
  rec: Record<string, unknown>;
  questionNumber: number;
  points: number;
  expectedLevel: CognitiveLevel;
  slotCode?: string;
  unitName?: string;
  yccd?: string;
  tfLevelBreakdown?: string;
  includePassage?: boolean;
}): Record<string, unknown> {
  const { rec } = params;
  return {
    ...(params.slotCode ? { slot_code: params.slotCode } : {}),
    question_number: params.questionNumber,
    points: params.points,
    expected_level: params.expectedLevel,
    ...(params.unitName ? { unit_name: params.unitName } : {}),
    ...(params.yccd ? { yccd: params.yccd } : {}),
    ...(params.tfLevelBreakdown ? { tf_level_breakdown: params.tfLevelBreakdown } : {}),
    ...(params.includePassage !== false && rec.shared_passage_title
      ? { shared_passage_title: rec.shared_passage_title }
      : {}),
    ...(params.includePassage !== false && rec.shared_passage
      ? { shared_passage: rec.shared_passage }
      : {}),
    prompt: rec.prompt,
    ...(rec.variation_table ? { variation_table: rec.variation_table } : {}),
    ...(rec.function_graph ? { function_graph: rec.function_graph } : {}),
    ...(rec.figure_svg && !rec.variation_table && !rec.function_graph
      ? { figure_svg: String(rec.figure_svg).slice(0, 4500) }
      : {}),
    ...(rec.figure_svg ? { has_svg_figure: true } : {}),
    ...(Array.isArray(rec.options)
      ? {
          options: (rec.options as Array<{ label: string; text: string }>).map((o) => ({
            label: o.label,
            text: o.text,
          })),
        }
      : {}),
    ...(Array.isArray(rec.statements)
      ? {
          statements: (rec.statements as Array<{ label: string; text: string }>).map((s) => ({
            label: s.label,
            text: s.text,
          })),
        }
      : {}),
  };
}

/**
 * Sinh và kiểm chứng theo cụm nhỏ 4–5 câu theo đúng thứ tự Ma trận/Đặc tả:
 * - Đợt 1 (1 lệnh gọi): Biên soạn trọn vẹn cụm 4–5 câu + lời giải chi tiết từng câu (hợp lý thực tế, không ép số chẵn).
 * - Đợt 2 (1 lệnh gọi): Giải lại ĐỘC LẬP từ đầu không nhìn đáp án cũ + kiểm tra thực tiễn + đối chiếu mức độ cho cả cụm.
 * - Đợt 3 (chỉ khi phát hiện lệch đáp án / lỗi): Đối chiếu & tự sửa riêng câu bị lệch trước khi trả về.
 */
export async function generateAndAuditMatrixBatchWithGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  slots: MatrixBatchSlotInput[];
  totalInSection?: number;
  examTitle: string;
  examDescription: string;
  matrixSummary?: string;
  sectionInstruction?: string;
  promptText?: string;
  extractedMatrixText?: string;
  avoidTopics?: string[];
  existingSharedPassage?: { id: string; title?: string; text: string };
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  questions: ParsedExamData[ExamMatrixPartKey];
  audits: QuestionAuditMeta[];
  modelUsed: string;
  auditModelUsed?: string;
}> {
  const slots = (params.slots || []).slice(0, 6);
  if (slots.length === 0) {
    throw new GeminiApiError('Danh sách câu hỏi trong cụm bị rỗng.', 400);
  }

  // Nếu cụm chỉ có đúng 1 câu -> tái sử dụng pipeline 1 câu chuẩn chỉnh
  if (slots.length === 1) {
    const s = slots[0];
    const single = await generateAndAuditSingleMatrixQuestionWithGemini({
      part: params.part,
      subject: params.subject,
      slotCode: s.slotCode,
      questionNumber: s.questionNumber,
      totalInSection: params.totalInSection,
      points: s.points,
      cognitiveLevel: s.cognitiveLevel,
      chapterName: s.chapterName,
      unitName: s.unitName,
      yccd: s.yccd,
      tfLevelBreakdown: s.tfLevelBreakdown,
      examTitle: params.examTitle,
      examDescription: params.examDescription,
      matrixSummary: params.matrixSummary,
      sectionInstruction: params.sectionInstruction,
      promptText: params.promptText,
      extractedMatrixText: params.extractedMatrixText,
      avoidTopics: params.avoidTopics,
      sharedPassageInstruction: s.sharedPassageRole,
      existingSharedPassage: params.existingSharedPassage,
      bypassRateLimitCooldown: params.bypassRateLimitCooldown,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
      auditMode: params.auditMode,
    });
    return {
      part: single.part,
      questions: [single.question] as ParsedExamData[ExamMatrixPartKey],
      audits: [single.audit],
      modelUsed: single.modelUsed,
      ...(single.auditModelUsed ? { auditModelUsed: single.auditModelUsed } : {}),
    };
  }

  const useFastCodeAudit = params.auditMode === 'code_fast';
  const batchStartedAt = Date.now();
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixSummary || ''} ${params.promptText || ''}`
  );
  const startNum = slots[0].questionNumber;
  const endNum = slots[slots.length - 1].questionNumber;
  const defaultPts = slots[0].points || 0.25;
  const domainRules = getSubjectDomainQualityRules(resolvedSubject, useFastCodeAudit);
  const solutionRules = getSubjectSolutionAndVerificationRules(
    resolvedSubject,
    useFastCodeAudit,
    useFastCodeAudit
  );

  const subjectLatexNote =
    resolvedSubject === 'Hóa học'
      ? `- Bọc mọi công thức hóa học/phản ứng trong \`$\\\\ce{...}$\` hoặc \`$$\\\\ce{...}$$\`, công thức toán/mol trong \`$...$\` (escape backslash chuẩn JSON: \\\\frac, \\\\ce).`
      : resolvedSubject === 'Tiếng Anh'
      ? `- Với câu Phát âm giữ thẻ \`<u>...</u>\` gạch chân đúng âm tiết kiểm tra; nhóm Cloze/Reading điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\`.`
      : resolvedSubject === 'Ngữ văn'
      ? `- Nhóm Đọc hiểu điền \`shared_passage_id\`, \`shared_passage_title\`, \`shared_passage\` (nếu tiếp nối ngữ liệu có sẵn hãy bám sát nguyên văn); bám chính xác điểm số từng câu.`
      : `- Mọi công thức Toán/KHTN bọc bằng $...$ hoặc $$...$$ (escape backslash chuẩn JSON: \\\\frac, \\\\sqrt, \\\\mathbb{R}, \\\\neq...).`;

  const formatSpecificSolveRules: Record<ExamMatrixPartKey, string> = {
    multiple_choice:
      '- PHẦN I (TN NHIỀU LỰA CHỌN): Mỗi câu chỉ có DUY NHẤT 01 đáp án đúng (`correct_answer`: A/B/C/D) và `explanation` nêu rõ cách tính/căn cứ đúng và bẫy sai thường gặp (3–5 dòng gọn rõ). Độ khó từng câu BẮT BUỘC bám đúng mức độ `cognitive_level` (`NB`/`TH`/`VD`/`VDC`) được giao trong ma trận/mô tả của người ra đề.',
    true_false:
      '- PHẦN II (ĐÚNG – SAI): Với cả 4 ý `a, b, c, d`, xác định chính xác `is_true` (true/false) và trong `explanation` BẮT BUỘC chốt lập luận/tính toán cho từng ý `a) Đúng/Sai — ...`, `b) ...`, `c) ...`, `d) ...`. Phân bổ mức độ 4 ý tuân theo đúng yêu cầu trong ma trận/mô tả (nếu có) hoặc phù hợp với `cognitive_level` của từng câu.',
    short_answer:
      '- PHẦN III (TRẢ LỜI NGẮN): `explanation` nêu đầy đủ bước tính ra đáp số cuối; ghi rõ quy tắc làm tròn ngay cuối đề nếu thập phân; KHÔNG chèn dòng "Đáp số: ..."; `correct_answer` chỉ gồm 1 con số duy nhất không kèm đơn vị. Độ khó từng câu BẮT BUỘC bám đúng mức độ `cognitive_level` (`NB`/`TH`/`VD`/`VDC`) được giao trong ma trận/mô tả.',
    essay:
      '- PHẦN IV (TỰ LUẬN): `solution` trình bày đủ các bước giải chi tiết (kết thúc bằng `**Vậy ...**` với KHTN) và `rubric` chia điểm thành phần bằng ĐÚNG `points` của từng câu. Độ khó từng câu BẮT BUỘC bám đúng `cognitive_level` (`NB`/`TH`/`VD`/`VDC`) và yêu cầu trong ma trận/mô tả.',
  };

  const slotSpecList = slots
    .map((s) => {
      const lvLabel = COGNITIVE_LEVEL_LABEL_VI[s.cognitiveLevel] || s.cognitiveLevel;
      const parts = [
        `${s.slotCode || `Câu ${s.questionNumber}`} (question_number=${s.questionNumber}, points=${s.points}, cognitive_level="${s.cognitiveLevel}" [${lvLabel}])`,
        s.unitName ? `Chủ đề: "${s.unitName}"` : '',
        s.yccd ? `YCCĐ: ${s.yccd}` : '',
        s.tfLevelBreakdown ? `Phân bổ ý a,b,c,d: ${s.tfLevelBreakdown}` : '',
        s.sharedPassageRole === 'create'
          ? `[MỞ ĐẦU NGỮ LIỆU CHUNG nhóm "${s.sharedPassageGroup}": tạo shared_passage_id="${s.sharedPassageGroup}", shared_passage_title, shared_passage]`
          : s.sharedPassageRole === 'reuse'
          ? `[DÙNG CHUNG NGỮ LIỆU nhóm "${s.sharedPassageGroup}" — giữ cùng shared_passage_id]`
          : '',
      ].filter(Boolean);
      return `- ${parts.join(' · ')}`;
    })
    .join('\n');

  const passageInjection = params.existingSharedPassage?.text
    ? `NGỮ LIỆU ĐỌC HIỂU CÓ SẴN BẮT BUỘC DÙNG CHUNG (KHÔNG bịa ngữ liệu mới cho các câu đánh dấu dùng chung):\n[shared_passage_id="${params.existingSharedPassage.id}" · ${params.existingSharedPassage.title || 'Ngữ liệu đọc hiểu'}]\n${params.existingSharedPassage.text}`
    : '';

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ (TẠO CỤM ${slots.length} CÂU + ĐÁP ÁN CHUẨN & LỜI GIẢI ${useFastCodeAudit ? 'NGẮN GỌN, RÕ RÀNG' : 'CHI TIẾT'}):
- Biên soạn ĐÚNG ${slots.length} câu hỏi theo đúng thứ tự dưới đây cho ${EXAM_PART_NAME_MAP[params.part]} (question_number từ ${startNum} đến ${endNum}), không lặp ý, không ghép nhầm mức độ.
- TÍNH THỰC TIỄN & QUY ƯỚC LÀM TRÒN: Với bài toán gắn bối cảnh thực tế, KHÔNG gượng ép số liệu phải ra số chẵn/đẹp nhân tạo; ưu tiên số liệu hợp lý đời sống, đúng bản chất vật lý/thực tế, không vi phạm điều kiện bài toán và nêu rõ quy tắc làm tròn cuối đề nếu kết quả lẻ.${useFastCodeAudit ? '\n- TRỌNG TÂM TỐC ĐỘ: Chỉ sinh nội dung câu hỏi, đáp án chuẩn và lời giải ngắn gọn/rõ ràng các bước chính; KHÔNG viết diễn giải kiểm chứng độc lập hay nháp dài dòng.' : ''}

${domainRules}

${solutionRules}

${formatSpecificSolveRules[params.part]}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG WEB & DOCX:
${subjectLatexNote}
- Không ghi tiền tố "Câu X:" ở đầu "question_text"; không chèn dòng "Đáp số: ...".
- Bảng số liệu viết dạng BẢNG NGANG Markdown; dùng \`geometry_figure\`, \`svg_code\` nhiều màu sắc, \`variation_table\`, \`function_graph\` (không sinh <br> hay <img>).

TRẢ VỀ DUY NHẤT JSON HỢP LỆ CHỨA ĐÚNG ${slots.length} PHẦN TỬ TRONG "questions":
${getSectionJsonTemplate(params.part, false, useFastCodeAudit, resolvedSubject, useFastCodeAudit)}`;

  const batchPrompt = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `MÔN HỌC BẮT BUỘC: ${resolvedSubject}`,
    `DANH SÁCH ĐÚNG ${slots.length} CÂU CẦN BIÊN SOẠN (TUÂN THỦ 100% TỪNG VỊ TRÍ, ĐIỂM SỐ & MỨC ĐỘ):\n${slotSpecList}`,
    passageInjection,
    params.sectionInstruction ? `HƯỚNG DẪN CHUNG CỦA PHẦN:\n${params.sectionInstruction}` : '',
    params.matrixSummary ? `TỔNG QUAN MA TRẬN ĐỀ:\n${params.matrixSummary}` : '',
    params.promptText ? `YÊU CẦU TỪ GIÁO VIÊN:\n${params.promptText}` : '',
    params.extractedMatrixText
      ? `CHI TIẾT BẢNG MA TRẬN & ĐẶC TẢ:\n${params.extractedMatrixText.slice(0, 5000)}`
      : '',
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP NỘI DUNG VỚI CÁC CÂU ĐÃ TẠO:\n- ${params.avoidTopics.slice(-24).join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const hasVdc = slots.some((s) => s.cognitiveLevel === 'VDC');
  const hasVdOrMultiStep =
    hasVdc ||
    slots.some((s) => s.cognitiveLevel === 'VD') ||
    params.part === 'true_false' ||
    params.part === 'short_answer' ||
    params.part === 'essay';
  const draftChain: readonly GeminiModelCandidate[] =
    !useFastCodeAudit && subjectUsesPythonCodeExecution(resolvedSubject)
      ? hasVdc && slots.length <= 3
        ? GEMINI_STANDARD_REASONING_CHAIN
        : hasVdOrMultiStep
        ? [{ model: 'gemini-2.5-flash', thinkingBudget: 1024 }, 'gemini-2.5-flash-lite', 'gemini-flash-lite-latest']
        : GEMINI_MATRIX_MODEL_CHAIN
      : GEMINI_MATRIX_MODEL_CHAIN;

  const { data: rawBatch, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    bypassRateLimitCooldown: params.bypassRateLimitCooldown,
    parts: [{ text: batchPrompt }],
    systemInstruction,
    modelChain: draftChain,
    temperature: 0.15,
    maxOutputTokens: useFastCodeAudit ? 8_192 : 16_384,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 28_000,
  });

  let normalizedList = normalizeSectionQuestions({
    part: params.part,
    rawSection: rawBatch,
    startNum,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    subject: resolvedSubject,
  });

  // Bù phần thiếu nếu JSON cụm bị cắt bớt giữa chừng
  if (normalizedList.length < slots.length) {
    try {
      const missingSlots = slots.slice(normalizedList.length);
      const existingSnips = normalizedList
        .map((q) => String((q as { prompt?: string }).prompt || '').replace(/\s+/g, ' ').trim().slice(0, 80))
        .filter(Boolean);
      const missingListText = missingSlots
        .map(
          (s) =>
            `- ${s.slotCode || `Câu ${s.questionNumber}`} (question_number=${s.questionNumber}, points=${s.points}, cognitive_level="${s.cognitiveLevel}", Chủ đề: "${s.unitName || ''}")`
        )
        .join('\n');

      const topUp = await generateStructuredJsonWithFallback<
        { questions?: unknown[]; [key: string]: unknown } | unknown[]
      >({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        bypassRateLimitCooldown: false,
        parts: [
          {
            text: `SINH BÙ ĐÚNG ${missingSlots.length} CÂU CÒN THIẾU:\n${missingListText}\n${passageInjection}\n${existingSnips.length ? `TRÁNH TRÙNG:\n- ${existingSnips.join('\n- ')}` : ''}`,
          },
        ],
        systemInstruction,
        modelChain: GEMINI_MATRIX_MODEL_CHAIN,
        temperature: 0.15,
        maxOutputTokens: 12_288,
        firstChunkTimeoutMs: 9_000,
        totalBudgetMs: 20_000,
      });

      const topped = normalizeSectionQuestions({
        part: params.part,
        rawSection: topUp.data,
        startNum: missingSlots[0].questionNumber,
        examTitle: params.examTitle,
        examDescription: params.examDescription,
        subject: resolvedSubject,
      });
      if (topped.length > 0) {
        normalizedList = [
          ...normalizedList,
          ...topped.slice(0, missingSlots.length),
        ] as ParsedExamData[ExamMatrixPartKey];
      }
    } catch {
      // Giữ toàn bộ các câu đã tạo được trong cụm
    }
  }

  if (normalizedList.length === 0) {
    throw new GeminiApiError(
      `AI chưa trả về cụm câu hỏi hợp lệ cho ${EXAM_PART_NAME_MAP[params.part]}. Vui lòng thử lại.`,
      500
    );
  }

  // Lan truyền shared_passage trong nội bộ cụm nếu câu mở nhóm vừa tạo ngữ liệu
  const inBatchPassages: Record<string, { id: string; title?: string; text: string }> = {};
  if (params.existingSharedPassage?.text) {
    inBatchPassages[params.existingSharedPassage.id] = params.existingSharedPassage;
  }

  const effectiveSlots = slots.slice(0, normalizedList.length);
  const cleanDrafts = effectiveSlots.map((slot, idx) => {
    const rawQ = normalizedList[idx] as unknown as Record<string, unknown>;
    const grpKey = slot.sharedPassageGroup;

    if (
      slot.sharedPassageRole === 'create' &&
      grpKey &&
      typeof rawQ.shared_passage === 'string' &&
      rawQ.shared_passage.trim()
    ) {
      inBatchPassages[grpKey] = {
        id: String(rawQ.shared_passage_id || grpKey),
        ...(typeof rawQ.shared_passage_title === 'string' && rawQ.shared_passage_title.trim()
          ? { title: rawQ.shared_passage_title.trim() }
          : {}),
        text: rawQ.shared_passage.trim(),
      };
    }

    const pinnedPassage =
      slot.sharedPassageRole === 'reuse' && grpKey
        ? inBatchPassages[grpKey] || params.existingSharedPassage
        : undefined;

    return applySingleQuestionSpecAndCleanup({
      part: params.part,
      question: rawQ as unknown as { question_number: number; points: number; prompt?: string },
      questionNumber: slot.questionNumber,
      points: slot.points || defaultPts,
      cognitiveLevel: slot.cognitiveLevel,
      specCode: slot.slotCode,
      specUnit: slot.unitName,
      specYccd: slot.yccd,
      existingSharedPassage: pinnedPassage,
    });
  });

  // Chế độ tối ưu tốc độ: kiểm tra cấu trúc/công thức/đáp số/hình vẽ tức thì bằng logic code (không gọi thêm lượt AI kiểm chứng nặng)
  if (useFastCodeAudit) {
    const fastQuestions: ParsedExamData[ExamMatrixPartKey] = [] as unknown as ParsedExamData[ExamMatrixPartKey];
    const fastAudits: QuestionAuditMeta[] = [];
    for (let idx = 0; idx < cleanDrafts.length; idx += 1) {
      const slot = effectiveSlots[idx];
      const validated = validateMatrixQuestionFastWithCode({
        part: params.part,
        subject: resolvedSubject,
        question: cleanDrafts[idx],
        expectedLevel: slot.cognitiveLevel,
        questionNumber: slot.questionNumber,
        points: slot.points || defaultPts,
      });
      fastQuestions.push(validated.question as never);
      fastAudits.push(validated.audit);
    }
    return {
      part: params.part,
      questions: fastQuestions,
      audits: fastAudits,
      modelUsed,
    };
  }

  // Bảo vệ chống tràn timeout 60s serverless nếu lượt sinh nháp gặp quá tải lâu bất thường
  if (Date.now() - batchStartedAt > 36_000) {
    const fastQuestions: ParsedExamData[ExamMatrixPartKey] = [] as unknown as ParsedExamData[ExamMatrixPartKey];
    const fastAudits: QuestionAuditMeta[] = [];
    for (let idx = 0; idx < cleanDrafts.length; idx += 1) {
      const slot = effectiveSlots[idx];
      const validated = validateMatrixQuestionFastWithCode({
        part: params.part,
        subject: resolvedSubject,
        question: cleanDrafts[idx],
        expectedLevel: slot.cognitiveLevel,
        questionNumber: slot.questionNumber,
        points: slot.points || defaultPts,
      });
      fastQuestions.push(validated.question as never);
      fastAudits.push(validated.audit);
    }
    return {
      part: params.part,
      questions: fastQuestions,
      audits: fastAudits,
      modelUsed,
    };
  }

  // BƯỚC B: KIỂM CHỨNG ĐỘC LẬP THEO CỤM (TÁCH BIỆT HOÀN TOÀN ĐÁP ÁN & LỜI GIẢI CŨ)
  const seenPassageGroupsInVerify = new Set<string>();
  const verbatimBatch = cleanDrafts.map((q, idx) => {
    const slot = effectiveSlots[idx];
    const rec = q as unknown as Record<string, unknown>;
    const grp = slot.sharedPassageGroup || (typeof rec.shared_passage_id === 'string' ? rec.shared_passage_id : '');
    const firstInGroup = !grp || !seenPassageGroupsInVerify.has(grp);
    if (grp) seenPassageGroupsInVerify.add(grp);

    return buildVerbatimQuestionForBlindVerify({
      rec,
      questionNumber: slot.questionNumber,
      points: slot.points || defaultPts,
      expectedLevel: slot.cognitiveLevel,
      slotCode: slot.slotCode,
      unitName: slot.unitName,
      yccd: slot.yccd,
      tfLevelBreakdown: slot.tfLevelBreakdown,
      includePassage: firstInGroup,
    });
  });

  const blindItemFormatHint =
    params.part === 'multiple_choice'
      ? `"solved_correct_answer": "B",`
      : params.part === 'true_false'
      ? `"solved_statements": [{ "label": "a", "is_true": true }, { "label": "b", "is_true": false }, { "label": "c", "is_true": true }, { "label": "d", "is_true": false }],`
      : params.part === 'short_answer'
      ? `"solved_correct_answer": "41,8", "solved_accepted_variants": ["41.8"],`
      : `"solved_correct_answer": "Kết quả/kết luận cốt lõi",`;

  const verifySystemInstruction = `Bạn là CHUYÊN GIA GIẢI ĐỀ & KIỂM CHỨNG ĐỘC LẬP môn ${resolvedSubject}.
NGUYÊN TẮC BẮT BUỘC: Bạn CHỈ nhận được NGUYÊN VĂN ĐỀ BÀI của ${cleanDrafts.length} câu hỏi (KHÔNG hề có đáp án hay lời giải cũ). Hãy đọc từng câu, tự giải độc lập từ đầu và thẩm định nghiêm ngặt từng câu:
1. TỰ GIẢI ĐỘC LẬP TỪ ĐẦU & KIỂM TRA ĐỒNG BỘ HÌNH/BBT/ĐỒ THỊ: Tính/xét đáp án cho TỪNG câu trong "independent_solution" rồi chốt rõ "solved_correct_answer" (hoặc "solved_statements" cho Đúng-Sai). Nếu câu có \`variation_table\`, \`function_graph\` hoặc \`figure_svg\`, BẮT BUỘC đối chiếu chiều biến thiên, tiệm cận, tọa độ cực trị/giao trục, nét khuất đứt đoạn, **màu sắc sinh động không đen trắng đơn điệu** và **độ rõ tên các điểm hình học** ($S, A, B, C, D, H, O...$) với đề bài; nếu sai dữ kiện, mâu thuẫn, thiếu hình khi đề/đặc tả yêu cầu, thiếu tên điểm hoặc chữ chồng đè nét vẽ -> đánh dấu "question_has_flaw": true và ghi rõ lỗi ở "flaw_reason".
2. TÍNH HỢP LÝ THỰC TIỄN ("realism_ok"): KHÔNG ép buộc số liệu thực tế phải chẵn/đẹp nhân tạo; chỉ kiểm tra số liệu đúng bản chất, hợp lý thực tiễn, không vi phạm điều kiện và có quy ước làm tròn nếu thập phân.
3. KHỚP 100% MA TRẬN / MÔ TẢ ("matches_spec") & MỨC ĐỘ NHẬN THỨC ("matches_level"): Đối chiếu từng câu với đúng \`unit_name\`, \`yccd\`, \`tf_level_breakdown\`, \`expected_level\` (NB/TH/VD/VDC) và yêu cầu mô tả của giáo viên (nếu có). Nếu câu hỏi sai chủ đề, sai phân bổ Đúng/Sai, sai lỗi giả thiết hoặc lệch mức nghiêm trọng -> đặt "matches_spec": false hoặc "question_has_flaw": true và nêu ngắn gọn "flaw_reason".

TRẢ VỀ DUY NHẤT JSON HỢP LỆ (đủ đúng ${cleanDrafts.length} phần tử theo thứ tự):
{
  "results": [
    {
      "question_number": ${startNum},
      "realism_ok": true,
      "matches_level": true,
      "matches_spec": true,
      "actual_level": "${effectiveSlots[0].cognitiveLevel}",
      "question_has_flaw": false,
      "flaw_reason": "",
      "independent_solution": "Các bước giải độc lập súc tích dẫn tới đáp án.",
      ${blindItemFormatHint}
      "audit_note": "1 câu xác nhận kết quả giải độc lập, tính thực tiễn và mức độ."
    }
  ]
}`;

  let auditModelUsed: string | undefined;
  const finalQuestions: ParsedExamData[ExamMatrixPartKey] = [] as unknown as ParsedExamData[ExamMatrixPartKey];
  const audits: QuestionAuditMeta[] = [];

  try {
    const verifyBudgetLeft = Math.max(12_000, 44_000 - (Date.now() - batchStartedAt));
    const { data: rawVerifyBatch, modelUsed: usedVerifyModel } =
      await generateStructuredJsonWithFallback<{
        results?: Array<{
          question_number?: number;
          realism_ok?: boolean;
          matches_level?: boolean;
          matches_spec?: boolean;
          actual_level?: string;
          question_has_flaw?: boolean;
          flaw_reason?: string;
          independent_solution?: string;
          solved_correct_answer?: string;
          solved_accepted_variants?: string[];
          solved_statements?: Array<{ label?: string; is_true?: boolean }>;
          audit_note?: string;
        }>;
      }>({
        teacherId: params.teacherId,
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        bypassRateLimitCooldown: false,
        parts: [
          {
            text: [
              `ĐỀ THI: ${params.examTitle} · MÔN: ${resolvedSubject} · ${EXAM_PART_NAME_MAP[params.part]}`,
              params.matrixSummary ? `TỔNG QUAN MA TRẬN ĐỀ:\n${params.matrixSummary.slice(0, 1500)}` : '',
              params.promptText ? `MÔ TẢ / YÊU CẦU TỪ GIÁO VIÊN:\n${params.promptText.slice(0, 2200)}` : '',
              params.existingSharedPassage?.text
                ? `NGỮ LIỆU ĐỌC HIỂU CHUNG:\n${params.existingSharedPassage.text}`
                : '',
              `NGUYÊN VĂN ${cleanDrafts.length} CÂU HỎI CẦN GIẢI ĐỘC LẬP & KIỂM CHỨNG:\n${JSON.stringify(verbatimBatch, null, 2)}`,
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ],
        systemInstruction: verifySystemInstruction,
        modelChain: GEMINI_MATRIX_MODEL_CHAIN,
        temperature: 0.1,
        maxOutputTokens: 12_288,
        firstChunkTimeoutMs: 9_500,
        totalBudgetMs: Math.min(22_000, verifyBudgetLeft),
      });

    auditModelUsed = usedVerifyModel;
    const verifyItems = Array.isArray(rawVerifyBatch?.results) ? rawVerifyBatch.results : [];

    let reconcileAttemptsLeft = 2;

    for (let idx = 0; idx < cleanDrafts.length; idx += 1) {
      const slot = effectiveSlots[idx];
      const draftQ = cleanDrafts[idx];
      const draftObj = draftQ as unknown as Record<string, unknown>;
      const blindItem =
        verifyItems.find((r) => Number(r?.question_number) === slot.questionNumber) ||
        verifyItems[idx];

      if (!blindItem) {
        const warnMeta = buildQuestionAuditMeta({
          expectedLevel: slot.cognitiveLevel,
          actualLevel: slot.cognitiveLevel,
          matchesLevel: true,
          matchesSpec: true,
          accuracyOk: false,
          realismOk: true,
          adjusted: false,
          note: 'Chưa nhận được phản hồi kiểm chứng cho câu này. Giáo viên vui lòng rà soát thêm.',
        });
        audits.push(warnMeta);
        finalQuestions.push({ ...draftObj, audit: warnMeta } as never);
        continue;
      }

      const rawRealismOk = blindItem.realism_ok !== false;
      const rawMatchesLevel = blindItem.matches_level !== false;
      const rawMatchesSpec = blindItem.matches_spec !== false;
      const rawHasFlaw = Boolean(blindItem.question_has_flaw);
      const parsedActualLevel =
        normalizeCognitiveLevel(blindItem.actual_level) || slot.cognitiveLevel;

      const comparison = compareDraftWithBlindSolve({
        part: params.part,
        subject: resolvedSubject,
        cleanDraft: draftObj,
        blindData: blindItem,
      });
      const visualConsistency = auditQuestionVisualConsistency(draftObj);
      const slotRequiresVisual =
        hasVisualIllustrationRequest(`${slot.yccd || ''}\n${slot.unitName || ''}\n${String(draftObj.prompt || '')}`) &&
        !draftObj.figure_svg &&
        !draftObj.variation_table &&
        !draftObj.function_graph;

      const needsReconcile =
        !comparison.matched ||
        !visualConsistency.ok ||
        slotRequiresVisual ||
        rawHasFlaw ||
        !rawRealismOk ||
        !rawMatchesLevel ||
        !rawMatchesSpec;

      if (!needsReconcile) {
        const expectedLevelVi = COGNITIVE_LEVEL_LABEL_VI[slot.cognitiveLevel] || 'Thông hiểu';
        const verifiedMeta = buildQuestionAuditMeta({
          expectedLevel: slot.cognitiveLevel,
          actualLevel: parsedActualLevel,
          matchesLevel: true,
          matchesSpec: true,
          accuracyOk: true,
          realismOk: true,
          independentMatch: true,
          adjusted: false,
          note:
            String(blindItem.audit_note || '').trim() ||
            `Giải độc lập trùng khớp kết quả, hợp lý thực tế và đúng mức ${expectedLevelVi}.`,
        });
        audits.push(verifiedMeta);
        finalQuestions.push({ ...draftObj, audit: verifiedMeta } as never);
        continue;
      }

      // Chỉ đối chiếu & tự sửa cho câu thực sự bị lệch hoặc có lỗi (trong giới hạn thời gian serverless)
      const msElapsed = Date.now() - batchStartedAt;
      if (reconcileAttemptsLeft > 0 && msElapsed < 43_000) {
        reconcileAttemptsLeft -= 1;
        const conflictSummary = [
          !comparison.matched ? comparison.mismatchSummary : '',
          !visualConsistency.ok && visualConsistency.issue ? visualConsistency.issue : '',
          slotRequiresVisual
            ? 'Thiếu hình vẽ minh họa bắt buộc (cần geometry_figure / svg_code có màu sắc đẹp mắt / function_graph / variation_table).'
            : '',
          rawHasFlaw && blindItem.flaw_reason ? blindItem.flaw_reason : '',
          !rawRealismOk ? 'Cần điều chỉnh hợp lý thực tế.' : '',
          !rawMatchesLevel ? `Lệch mức độ (thực tế: ${parsedActualLevel}).` : '',
          !rawMatchesSpec ? `Chệch đơn vị kiến thức / YCCĐ ma trận (${slot.unitName || slot.yccd || 'đặc tả'}).` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const blindAnswerHint =
          params.part === 'true_false' && Array.isArray(blindItem.solved_statements)
            ? blindItem.solved_statements
                .map((s) => `${s.label}) ${s.is_true ? 'Đúng' : 'Sai'}`)
                .join(', ')
            : String(blindItem.solved_correct_answer || '(Xem lời giải độc lập)');

        const grpKey = slot.sharedPassageGroup;
        const pinnedPassage =
          slot.sharedPassageRole === 'reuse' && grpKey
            ? inBatchPassages[grpKey] || params.existingSharedPassage
            : undefined;

        const reconciled = await reconcileQuestionConflictWithGemini({
          part: params.part,
          subject: resolvedSubject,
          questionNumber: slot.questionNumber,
          points: slot.points || defaultPts,
          expectedLevel: slot.cognitiveLevel,
          slotCode: slot.slotCode,
          unitName: slot.unitName,
          yccd: slot.yccd,
          examTitle: params.examTitle,
          examDescription: params.examDescription,
          matrixContext: [params.matrixSummary, params.sectionInstruction].filter(Boolean).join('\n'),
          verbatimQuestionOnly: verbatimBatch[idx],
          draftQuestion: draftObj,
          blindSolution: String(blindItem.independent_solution || ''),
          blindAnswerHint,
          conflictReason: conflictSummary || 'Cần kiểm chứng lại tính đúng & mức độ.',
          avoidTopics: params.avoidTopics,
          teacherId: params.teacherId,
          apiKey: params.apiKey,
          apiKeys: params.apiKeys,
          allowSystemKeyFallback: params.allowSystemKeyFallback,
        }).catch(() => null);

        if (reconciled) {
          const fixedQ = applySingleQuestionSpecAndCleanup({
            part: params.part,
            question: reconciled.question as { question_number: number; points: number; prompt?: string },
            questionNumber: slot.questionNumber,
            points: slot.points || defaultPts,
            cognitiveLevel: slot.cognitiveLevel,
            specCode: slot.slotCode,
            specUnit: slot.unitName,
            specYccd: slot.yccd,
            existingSharedPassage: pinnedPassage,
          });
          const adjustedMeta = buildQuestionAuditMeta({
            expectedLevel: slot.cognitiveLevel,
            actualLevel: slot.cognitiveLevel,
            matchesLevel: true,
            matchesSpec: true,
            accuracyOk: true,
            realismOk: true,
            independentMatch: true,
            adjusted: true,
            note: reconciled.revisionReason,
          });
          audits.push(adjustedMeta);
          finalQuestions.push({
            ...(fixedQ as unknown as Record<string, unknown>),
            audit: adjustedMeta,
          } as never);
          continue;
        }
      }

      const warnMeta = buildQuestionAuditMeta({
        expectedLevel: slot.cognitiveLevel,
        actualLevel: parsedActualLevel,
        matchesLevel: rawMatchesLevel,
        matchesSpec: rawMatchesSpec,
        accuracyOk: comparison.matched && visualConsistency.ok && !rawHasFlaw,
        realismOk: rawRealismOk,
        independentMatch: comparison.matched,
        adjusted: false,
        note:
          (!visualConsistency.ok && visualConsistency.issue ? visualConsistency.issue : '') ||
          (!comparison.matched ? comparison.mismatchSummary : '') ||
          String(blindItem.flaw_reason || blindItem.audit_note || 'Cần giáo viên rà soát thêm.'),
      });
      audits.push(warnMeta);
      finalQuestions.push({ ...draftObj, audit: warnMeta } as never);
    }
  } catch (verifyErr) {
    const errNote =
      verifyErr instanceof Error && verifyErr.message
        ? `Chưa hoàn tất kiểm chứng cụm (${verifyErr.message.slice(0, 100)}). Giáo viên vui lòng rà soát thêm.`
        : 'Chưa hoàn tất bước kiểm chứng độc lập do tạm nghẽn kết nối. Giáo viên vui lòng rà soát thêm.';
    cleanDrafts.forEach((draftQ, idx) => {
      const slot = effectiveSlots[idx];
      const warnMeta = buildQuestionAuditMeta({
        expectedLevel: slot.cognitiveLevel,
        actualLevel: slot.cognitiveLevel,
        matchesLevel: true,
        matchesSpec: true,
        accuracyOk: false,
        realismOk: true,
        adjusted: false,
        note: errNote,
      });
      audits.push(warnMeta);
      finalQuestions.push({
        ...(draftQ as unknown as Record<string, unknown>),
        audit: warnMeta,
      } as never);
    });
  }

  return {
    part: params.part,
    questions: finalQuestions,
    audits,
    modelUsed,
    ...(auditModelUsed ? { auditModelUsed } : {}),
  };
}

export async function regenerateSingleQuestionWithGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  mode: SingleQuestionRegenerateMode;
  questionNumber: number;
  totalInSection?: number;
  points: number;
  cognitiveLevel?: CognitiveLevel;
  specCode?: string;
  specUnit?: string;
  specYccd?: string;
  examTitle: string;
  examDescription: string;
  currentQuestion: SimilarSourceQuestionInput;
  customInstruction?: string;
  matrixContext?: string;
  avoidTopics?: string[];
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  audit?: QuestionAuditMeta;
  modelUsed: string;
  figureOnlyUpdated?: boolean;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const srcQ = params.currentQuestion;
  const hasTable = hasQuestionTable(srcQ.prompt);
  const expectedLevel: CognitiveLevel | undefined =
    normalizeCognitiveLevel(params.cognitiveLevel) ||
    normalizeCognitiveLevel(srcQ.cognitive_level);
  const resolvedSpecCode = params.specCode || srcQ.spec_code;
  const resolvedSpecUnit = params.specUnit || srcQ.spec_unit;
  const resolvedSpecYccd = params.specYccd || srcQ.spec_yccd;

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.matrixContext || ''} ${params.customInstruction || ''}`
  );

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    promptText: [params.customInstruction, params.matrixContext, resolvedSpecUnit, resolvedSpecYccd]
      .filter(Boolean)
      .join('\n'),
    part: params.part,
    startQuestionNumber: targetNum,
    count: 1,
    totalInSection: params.totalInSection,
    ...(expectedLevel ? { levelSlots: [expectedLevel] } : {}),
    questionPrompts: [srcQ.prompt, params.customInstruction || ''].filter(Boolean),
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const visualIntent = analyzeQuestionEditVisualIntent(params.customInstruction, srcQ);
  const trimmedCustomInstruction = (params.customInstruction || '').trim();
  const isCustomMode =
    params.mode === 'custom_description' && Boolean(trimmedCustomInstruction);

  // Khi giáo viên dùng Tùy chọn 2 và CHỈ yêu cầu vẽ thêm / làm đẹp hình minh họa:
  // TUYỆT ĐỐI KHÔNG tạo lại hoặc giải lại đề bài — chỉ tập trung vẽ hình đẹp khớp 100% nội dung đề gốc.
  if (isCustomMode && visualIntent.keepContentAddOrBeautifyFigure) {
    const refDetails: string[] = [srcQ.prompt];
    if (srcQ.options?.length) {
      refDetails.push(
        `[Các phương án hiện có để đối chiếu số liệu]: ${srcQ.options.map((o) => `${o.label}. ${o.text}`).join(' | ')}`
      );
    }
    if (srcQ.statements?.length) {
      refDetails.push(
        `[Các mệnh đề Đúng/Sai để đối chiếu]: ${srcQ.statements.map((s) => `${s.label}) ${s.text}`).join(' | ')}`
      );
    }
    if (srcQ.solution) {
      refDetails.push(`[Tóm tắt lời giải gốc để vẽ chính xác đỉnh/cực trị/tọa độ]: ${srcQ.solution.slice(0, 600)}`);
    }

    const shouldReferenceOriginalImage =
      Boolean(srcQ.image_url && !srcQ.svg_code) &&
      /(?:vẽ\s*lại|dựng\s*lại|làm\s*đẹp|tô\s*màu|dựa\s*theo\s*hình)/i.test(trimmedCustomInstruction);

    const redrawn = await redrawSingleQuestionFigureToSgkWithGemini({
      ...(shouldReferenceOriginalImage && srcQ.image_url ? { imageUrl: srcQ.image_url } : {}),
      prompt: refDetails.join('\n'),
      instruction: trimmedCustomInstruction,
      currentSvg: srcQ.svg_code || undefined,
      subject: resolvedSubject,
      options: srcQ.options,
      correct_answer: srcQ.correct_answer,
      solution: srcQ.solution,
      teacherId: params.teacherId,
      apiKey: params.apiKey,
      apiKeys: params.apiKeys,
      allowSystemKeyFallback: params.allowSystemKeyFallback,
    });

    const basePreserved: Record<string, unknown> = {
      question_number: targetNum,
      points: targetPoints,
      prompt: srcQ.prompt,
      ...(expectedLevel ? { cognitive_level: expectedLevel } : {}),
      ...(resolvedSpecCode ? { spec_code: resolvedSpecCode } : {}),
      ...(resolvedSpecUnit ? { spec_unit: resolvedSpecUnit } : {}),
      ...(resolvedSpecYccd ? { spec_yccd: resolvedSpecYccd } : {}),
      ...(srcQ.shared_passage_id ? { shared_passage_id: srcQ.shared_passage_id } : {}),
      ...(srcQ.shared_passage_title ? { shared_passage_title: srcQ.shared_passage_title } : {}),
      ...(srcQ.shared_passage ? { shared_passage: srcQ.shared_passage } : {}),
      figure_handwritten: false,
      figure_svg: redrawn.figure_svg,
      ...(redrawn.variation_table ? { variation_table: redrawn.variation_table } : {}),
      ...(redrawn.function_graph ? { function_graph: redrawn.function_graph } : {}),
      ...(srcQ.image_url ? { figure_original_url: srcQ.image_url } : {}),
    };

    if (params.part === 'multiple_choice') {
      basePreserved.options = srcQ.options || [];
      basePreserved.correct_answer = srcQ.correct_answer || 'A';
      basePreserved.explanation = srcQ.solution || '';
    } else if (params.part === 'true_false') {
      basePreserved.statements = srcQ.statements || [];
      basePreserved.explanation = srcQ.solution || '';
    } else if (params.part === 'short_answer') {
      basePreserved.correct_answer = srcQ.correct_answer || '';
      basePreserved.accepted_variants = srcQ.accepted_variants || [];
      basePreserved.explanation = srcQ.solution || '';
    } else {
      basePreserved.solution = srcQ.solution || '';
      basePreserved.rubric = srcQ.rubric || [];
    }

    return {
      part: params.part,
      question: basePreserved as unknown as ParsedExamData[ExamMatrixPartKey][number],
      modelUsed: redrawn.modelUsed,
      figureOnlyUpdated: true,
    };
  }

  const explicitCustomLevel = isCustomMode
    ? inferCognitiveLevelFromCustomInstruction(trimmedCustomInstruction)
    : undefined;
  const routingLevel = explicitCustomLevel || (isCustomMode ? undefined : expectedLevel);

  const visualModeNote = visualIntent.removeFigure
    ? `\n- ĐẶC BIỆT (YÊU CẦU BỎ HÌNH MINH HỌA):
  + Giáo viên yêu cầu bỏ / không dùng hình vẽ -> BẮT BUỘC đặt \`variation_table: null\`, \`function_graph: null\`, \`geometry_figure: null\`, \`svg_code: null\` và loại bỏ các cụm chỉ dẫn trỏ hình ("như hình vẽ bên", "hình bên dưới"...).`
    : visualIntent.keepOriginalFigure
    ? `\n- ĐẶC BIỆT (YÊU CẦU GIỮ NGUYÊN HÌNH VẼ CŨ):
  + Giáo viên yêu cầu GIỮ NGUYÊN hình vẽ hiện tại -> Giữ nguyên \`variation_table\` / \`function_graph\` / \`geometry_figure\` / \`svg_code\` của câu gốc nếu đã có, hoặc bảo đảm câu hỏi mới khớp hoàn toàn với hình ảnh gốc đính kèm.`
    : visualIntent.keepContentAddOrBeautifyFigure
    ? `\n- ĐẶC BIỆT (YÊU CẦU VẼ / LÀM ĐẸP HÌNH MINH HỌA CHO CÂU HIỆN TẠI):
  + Giáo viên đang yêu cầu BỔ SUNG hoặc VẼ LẠI HÌNH MINH HỌA ĐẸP MẮT cho câu hỏi này.
  + Hãy GIỮ NGUYÊN nội dung cốt lõi, số liệu, các phương án A/B/C/D (hoặc ý a/b/c/d), đáp án đúng và lời giải của câu hiện tại (chỉ thêm cụm nối tự nhiên như "như hình vẽ bên" nếu cần), đồng thời BẮT BUỘC điền ĐẦY ĐỦ dữ liệu hình trong \`geometry_figure\` / \`svg_code\` (phối gradient & mảng màu sắc hài hòa bắt mắt, KHÔNG vẽ đen trắng) / \`function_graph\` / \`variation_table\`.`
    : visualIntent.requestsDrawing
    ? `\n- ĐẶC BIỆT (CÓ YÊU CẦU VẼ HÌNH MINH HỌA): BẮT BUỘC xuất kèm dữ liệu hình vẽ đẹp và có màu sắc hài hòa đẹp mắt (\`geometry_figure\`, \`svg_code\` có \`<linearGradient>\` & bảng màu 3–4 gam màu nổi bật, \`function_graph\` hoặc \`variation_table\`) khớp 100% với nội dung câu hỏi mới.`
    : '';

  const modeInstruction = isCustomMode
    ? `CHẾ ĐỘ ĐỔI / SỬA CÂU — TUÂN THỦ TUYỆT ĐỐI 100% YÊU CẦU CỦA GIÁO VIÊN (ƯU TIÊN #1):
- Yêu cầu chính xác từ giáo viên:
  """${trimmedCustomInstruction}"""
- NGUYÊN TẮC TỐI THƯỢNG: MỌI thay đổi mà giáo viên chỉ định (đổi chủ đề/dạng toán khác, đổi mức độ nhận thức ${explicitCustomLevel ? `[${explicitCustomLevel}]` : 'NB/TH/VD/VDC'}, đổi bối cảnh thực tế, thay bảng số liệu, thêm/sửa dữ kiện, vẽ mới/bỏ/giữ hình...) PHẢI ĐƯỢC THỰC HIỆN TRIỆT ĐỂ VÀ CHÍNH XÁC 100%, tuyệt đối KHÔNG bị bó buộc bởi chủ đề hay mức độ của câu hỏi cũ nếu giáo viên yêu cầu khác đi!
- Chỉ giữ lại các phần của câu gốc khi giáo viên chỉ yêu cầu chỉnh sửa một phần hoặc thêm hình; nếu giáo viên yêu cầu đổi sang câu/dạng mới hoàn toàn -> viết mới hoàn toàn đúng chủ đề & yêu cầu giáo viên đưa ra và cập nhật \`cognitive_level\` tương ứng (${explicitCustomLevel || 'NB/TH/VD/VDC'}).
- Giữ đúng định dạng ${EXAM_PART_NAME_MAP[params.part]} và thang điểm points = ${targetPoints}.${visualModeNote}`
    : `CHẾ ĐỘ TẠO LẠI / ĐỔI CÂU MỚI KHỚP ĐẶC TẢ MA TRẬN (TẠO → GIẢI → KIỂM TRA):
- Giữ nguyên 100% dạng câu hỏi, mức độ nhận thức (${expectedLevel ? `${expectedLevel} — ${COGNITIVE_LEVEL_LABEL_VI[expectedLevel]}` : 'NB/TH/VD/VDC'})${resolvedSpecUnit ? `, đơn vị kiến thức "${resolvedSpecUnit}"` : ''} và thang điểm points = ${targetPoints}.
- PHẢI BIÊN SOẠN MỚI HOÀN TOÀN 100% số liệu, hệ số, hàm số/phương trình, hoặc ngữ liệu/tình huống tương đương và giải chi tiết + kiểm chứng đáp án mới CHÍNH XÁC (tuyệt đối KHÔNG giữ lại y nguyên nội dung cũ).${srcQ.has_original_figure ? '\n- Câu hiện tại đang có hình minh họa -> BẮT BUỘC vẽ lại hình mới (`variation_table` / `function_graph` / `geometry_figure` / `svg_code` nhiều màu sắc đẹp mắt) khớp số liệu mới.' : ''}
- Nếu câu hiện tại có bảng số liệu dạng Markdown ("| ... |"), bắt buộc giữ nguyên cấu trúc cột và hàng phân cách "| --- | --- |" (xuống dòng \\n giữa mỗi hàng), nhưng thay mới toàn bộ các số bên trong và tính lại đáp án theo bảng mới.`;

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Tạo DUY NHẤT 01 câu hỏi thay thế cho Câu số ${targetNum}${!isCustomMode && resolvedSpecCode ? ` (${resolvedSpecCode})` : ''} (${targetPoints} điểm) thuộc ${EXAM_PART_NAME_MAP[params.part]} trong đề "${params.examTitle}".

${modeInstruction}

${getSubjectDomainQualityRules(resolvedSubject)}

${getSubjectSolutionAndVerificationRules(resolvedSubject, false)}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG WEB & DOCX:
- Không ghi tiền tố "Câu ${targetNum}:" ở đầu "question_text", không chèn "Đáp số: ...". Nếu câu cũ có \`shared_passage_id\` thì giữ nguyên nhóm ngữ liệu chung nếu giáo viên không yêu cầu đổi bài đọc.
- Mọi công thức Toán/Lý bọc trong $...$ hoặc $$...$$; Hóa học dùng $\\ce{...}$; Phát âm Tiếng Anh giữ thẻ \`<u>...</u>\` (escape backslash JSON chuẩn).
- Bảng số liệu thống kê viết dạng BẢNG NGANG 2-3 HÀNG chuẩn Markdown.
- Dùng \`geometry_figure\` hoặc \`svg_code\` đa màu sắc gradient cho hình vẽ minh họa; BBT dùng \`variation_table\`; Đồ thị dùng \`function_graph\`. Không sinh <br> hay <img>.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO ĐÚNG MẪU:
${getSectionJsonTemplate(params.part, routing.useDeepReasoning, false, resolvedSubject)}`;

  const compactSource = {
    question_number: targetNum,
    points: targetPoints,
    ...(!isCustomMode && expectedLevel ? { cognitive_level: expectedLevel } : {}),
    ...(!isCustomMode && resolvedSpecCode ? { spec_code: resolvedSpecCode } : {}),
    ...(!isCustomMode && resolvedSpecUnit ? { spec_unit: resolvedSpecUnit } : {}),
    ...(!isCustomMode && resolvedSpecYccd ? { spec_yccd: resolvedSpecYccd } : {}),
    ...(srcQ.shared_passage_id ? { shared_passage_id: srcQ.shared_passage_id } : {}),
    ...(srcQ.shared_passage_title ? { shared_passage_title: srcQ.shared_passage_title } : {}),
    ...(srcQ.shared_passage ? { shared_passage: srcQ.shared_passage } : {}),
    prompt: srcQ.prompt,
    has_original_figure: Boolean(srcQ.has_original_figure),
    ...(!visualIntent.removeFigure && srcQ.variation_table
      ? { current_variation_table: srcQ.variation_table }
      : {}),
    ...(!visualIntent.removeFigure && srcQ.function_graph
      ? { current_function_graph: srcQ.function_graph }
      : {}),
    ...(!visualIntent.removeFigure && srcQ.svg_code
      ? { current_svg_code: srcQ.svg_code.slice(0, 3500) }
      : {}),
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
    `MÔN HỌC: ${resolvedSubject}`,
    isCustomMode
      ? `YÊU CẦU ĐỔI / SỬA CÂU BẮT BUỘC TỪ GIÁO VIÊN (ƯU TIÊN TUYỆT ĐỐI #1):\n"""${trimmedCustomInstruction}"""`
      : '',
    !isCustomMode && resolvedSpecUnit ? `ĐƠN VỊ KIẾN THỨC TRONG MA TRẬN: ${resolvedSpecUnit}` : '',
    !isCustomMode && resolvedSpecYccd ? `YÊU CẦU CẦN ĐẠT: ${resolvedSpecYccd}` : '',
    !isCustomMode && params.matrixContext ? `NGỮ CẢNH MA TRẬN / CHỦ ĐỀ: ${params.matrixContext}` : '',
    `CÂU HỎI HIỆN TẠI CẦN TẠO LẠI (vị trí Câu ${targetNum}, ${targetPoints} điểm):\n${JSON.stringify(compactSource, null, 2)}`,
    params.avoidTopics && params.avoidTopics.length > 0
      ? `TRÁNH TRÙNG LẶP VỚI CÁC CÂU KHÁC TRONG ĐỀ:\n- ${params.avoidTopics.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const regenStartedAt = Date.now();
  const regenDeadlineAt = regenStartedAt + 50_000;
  const draftModelChain: readonly GeminiModelCandidate[] =
    visualIntent.keepContentAddOrBeautifyFigure || (routingLevel && routingLevel !== 'VDC')
      ? GEMINI_MATRIX_MODEL_CHAIN
      : routing.modelChain;

  const { data: rawSection, modelUsed } = await generateStructuredJsonWithFallback<
    { questions?: unknown[]; [key: string]: unknown } | unknown[]
  >({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    bypassRateLimitCooldown: params.bypassRateLimitCooldown,
    parts: [{ text: userPrompt }],
    systemInstruction,
    modelChain: draftModelChain,
    temperature: 0.15,
    maxOutputTokens: 8_192,
    attemptTimeoutMs: 14_000,
    firstChunkTimeoutMs: 9_500,
    totalBudgetMs: 28_000,
  });

  const normalized = normalizeSectionQuestions({
    part: params.part,
    rawSection,
    startNum: targetNum,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    subject: resolvedSubject,
  });

  if (!normalized || normalized.length === 0) {
    throw new GeminiApiError(
      'AI chưa trả về câu hỏi thay thế hợp lệ. Vui lòng thử lại.',
      500
    );
  }

  const normalizedLevel = normalizeCognitiveLevel(
    (normalized[0] as { cognitive_level?: CognitiveLevel }).cognitive_level
  );
  const resolvedLevelForResult = isCustomMode
    ? explicitCustomLevel || normalizedLevel || expectedLevel
    : expectedLevel;

  const fixedQuestionRaw = applySingleQuestionSpecAndCleanup({
    part: params.part,
    question: normalized[0] as { question_number: number; points: number; prompt?: string },
    questionNumber: targetNum,
    points: targetPoints,
    cognitiveLevel: resolvedLevelForResult,
    specCode: isCustomMode ? undefined : resolvedSpecCode,
    specUnit: isCustomMode ? undefined : resolvedSpecUnit,
    specYccd: isCustomMode ? undefined : resolvedSpecYccd,
    existingSharedPassage:
      params.mode !== 'custom_description' && srcQ.shared_passage
        ? {
            id: srcQ.shared_passage_id || `passage-${targetNum}`,
            title: srcQ.shared_passage_title,
            text: srcQ.shared_passage,
          }
        : undefined,
  });

  const fixedQuestion = visualIntent.removeFigure
    ? ({
        ...fixedQuestionRaw,
        variation_table: undefined,
        function_graph: undefined,
        figure_svg: undefined,
        figure_url: undefined,
      } as typeof fixedQuestionRaw)
    : fixedQuestionRaw;

  // Tự kiểm tra tính đúng & mức độ ngay sau khi tạo lại câu hỏi (tránh vượt ngưỡng 60s serverless)
  const auditBudgetLeft = regenDeadlineAt - Date.now() - 2_000;
  if (auditBudgetLeft < 6_000) {
    const fallbackAudit = validateMatrixQuestionFastWithCode({
      part: params.part,
      subject: resolvedSubject,
      question: fixedQuestion,
      expectedLevel: resolvedLevelForResult || 'TH',
      questionNumber: targetNum,
      points: targetPoints,
    });
    return {
      part: params.part,
      question: fallbackAudit.question,
      audit: fallbackAudit.audit,
      modelUsed,
    };
  }

  const audited = await auditAndRefineSingleQuestionWithGemini({
    part: params.part,
    subject: resolvedSubject,
    questionNumber: targetNum,
    points: targetPoints,
    expectedLevel: resolvedLevelForResult || 'TH',
    slotCode: isCustomMode ? undefined : resolvedSpecCode,
    unitName: isCustomMode ? undefined : resolvedSpecUnit,
    yccd: isCustomMode ? undefined : resolvedSpecYccd,
    customInstruction: isCustomMode ? trimmedCustomInstruction : undefined,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    matrixContext: isCustomMode ? undefined : params.matrixContext,
    draftQuestion: fixedQuestion,
    existingSharedPassage:
      params.mode !== 'custom_description' && srcQ.shared_passage
        ? {
            id: srcQ.shared_passage_id || `passage-${targetNum}`,
            title: srcQ.shared_passage_title,
            text: srcQ.shared_passage,
          }
        : undefined,
    avoidTopics: params.avoidTopics,
    requiresVisual: visualIntent.removeFigure ? false : visualIntent.requestsDrawing,
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    totalBudgetMs: Math.max(10_000, auditBudgetLeft),
  });

  return {
    part: params.part,
    question: audited.question,
    audit: audited.audit,
    modelUsed,
  };
}

export async function regenerateSingleQuestionFromMatrixWithGemini(params: {
  part: ExamMatrixPartKey;
  subject?: string;
  questionNumber: number;
  points: number;
  cognitiveLevel?: CognitiveLevel;
  specCode?: string;
  specUnit?: string;
  specYccd?: string;
  examTitle: string;
  examDescription: string;
  currentQuestionPrompt: string;
  matrixContext?: string;
  avoidTopics?: string[];
  bypassRateLimitCooldown?: boolean;
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
  totalBudgetMs?: number;
  auditMode?: 'code_fast' | 'blind_ai';
  requiresVisual?: boolean;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  audit?: QuestionAuditMeta;
  modelUsed: string;
  figureOnlyUpdated?: boolean;
}> {
  return regenerateSingleQuestionWithGemini({
    part: params.part,
    subject: params.subject,
    mode: 'keep_type_new_numbers',
    questionNumber: params.questionNumber,
    points: params.points,
    cognitiveLevel: params.cognitiveLevel,
    specCode: params.specCode,
    specUnit: params.specUnit,
    specYccd: params.specYccd,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    currentQuestion: {
      question_number: params.questionNumber,
      points: params.points,
      ...(params.cognitiveLevel ? { cognitive_level: params.cognitiveLevel } : {}),
      ...(params.specCode ? { spec_code: params.specCode } : {}),
      ...(params.specUnit ? { spec_unit: params.specUnit } : {}),
      ...(params.specYccd ? { spec_yccd: params.specYccd } : {}),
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
  subject?: string;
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
  totalBudgetMs?: number;
}): Promise<{
  part: ExamMatrixPartKey;
  question: ParsedExamData[ExamMatrixPartKey][number];
  modelUsed: string;
}> {
  const targetNum = Math.max(1, Math.round(Number(params.questionNumber) || 1));
  const targetPoints = Number(params.points) > 0 ? Number(params.points) : 0.25;
  const q = params.question;
  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${q.prompt || ''}`
  );

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
    examTitle: params.examTitle,
    examDescription: params.examDescription,
    part: params.part,
    startQuestionNumber: targetNum,
    count: 1,
    questionPrompts: [q.prompt],
    forceDeepReasoning: true,
  });

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'solve')}.

MÔN HỌC: ${resolvedSubject}
NHIỆM VỤ: Giải lại CHUYÊN SÂU từ đầu câu hỏi dưới đây (Câu số ${targetNum}, ${targetPoints} điểm, thuộc ${EXAM_PART_NAME_MAP[params.part]}), tìm ra ĐÁP ÁN CHÍNH XÁC 100% và viết LỜI GIẢI CHI TIẾT TỪNG BƯỚC (tuyệt đối giữ nguyên đề bài, không tự sửa đề).

${getSubjectSolutionAndVerificationRules(resolvedSubject, false)}

QUY TẮC BỔ SUNG KHI GIẢI LẠI CHUYÊN SÂU:
- Tuyệt đối không tin mù quáng vào đáp án cũ đang ghi trên đề — hãy tự giải độc lập hoàn toàn từ dữ kiện gốc, điều kiện xác định (ĐKXĐ), đơn vị đo, yêu cầu làm tròn và dữ kiện trên hình vẽ/đồ thị/bảng biến thiên/ngữ liệu đính kèm nếu có.
- Thực hiện đầy đủ phép tính và thay ngược kiểm chứng kết quả trở lại giả thiết ban đầu ngay trong "verification_check" trước khi chốt đáp án.
- Quy cách xuất: Trắc nghiệm & Đúng/Sai ghi ngắn gọn căn cứ kiểm chứng và chốt đáp án; Trả lời ngắn (TLN) & Tự luận trình bày lời giải chi tiết từng bước.
- Mọi công thức Toán/Lý bọc trong $...$ hoặc $$...$$; công thức Hóa học bọc trong $\\ce{...}$; Phát âm Tiếng Anh giải thích kèm IPA rõ ràng (escape chuẩn JSON \\\\frac, \\\\ce...).
- Với Tự luận: tổng điểm các bước trong "rubric" PHẢI chia nhỏ tới 0.25 điểm và có tổng bằng đúng ${targetPoints}.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO MẪU SAU:
${getDeepSolveJsonTemplate(params.part)}`;

  const promptDetails = [
    `ĐỀ THI: ${params.examTitle}${params.examDescription ? ` (${params.examDescription})` : ''}`,
    `MÔN HỌC: ${resolvedSubject}`,
    `CÂU CẦN GIẢI LẠI CHUYÊN SÂU (Câu ${targetNum} · ${targetPoints} điểm · ${EXAM_PART_NAME_MAP[params.part]}):`,
    JSON.stringify(
      {
        question_number: targetNum,
        points: targetPoints,
        ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
        ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
        prompt: q.prompt,
        ...(q.variation_table ? { variation_table: q.variation_table } : {}),
        ...(q.function_graph ? { function_graph: q.function_graph } : {}),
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
    firstChunkTimeoutMs: Math.min(routing.firstChunkTimeoutMs, params.totalBudgetMs ?? routing.firstChunkTimeoutMs),
    totalBudgetMs: params.totalBudgetMs ?? routing.totalBudgetMs,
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

  const normalized = normalizeParsedExam(partialRaw, params.examTitle, resolvedSubject);
  const solvedItem = normalized[params.part]?.[0];
  if (!solvedItem) {
    throw new GeminiApiError(
      'AI chưa trả về lời giải hợp lệ cho câu hỏi này. Vui lòng thử lại.',
      500
    );
  }

  // Bảo toàn nguyên văn prompt, ngữ liệu chung, lựa chọn và mệnh đề gốc trong trường hợp chữ bị cắt prefix
  const preservedItem = {
    ...solvedItem,
    prompt: q.prompt,
    ...(q.shared_passage_id ? { shared_passage_id: q.shared_passage_id } : {}),
    ...(q.shared_passage_title ? { shared_passage_title: q.shared_passage_title } : {}),
    ...(q.shared_passage ? { shared_passage: q.shared_passage } : {}),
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
  subject?: string;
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

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.fallbackTitle || ''} ${textSnippet.slice(0, 1200)}`
  );

  const routing = detectSmartDifficultyRouting({
    subject: resolvedSubject,
    examTitle: params.fallbackTitle || '',
    extraText: textSnippet,
    standardModelChain: GEMINI_MATRIX_MODEL_CHAIN,
  });

  const systemInstruction = `Bạn là ${getSubjectExpertPersona(resolvedSubject, 'exam')}.

MÔN HỌC BẮT BUỘC: ${resolvedSubject}
NHIỆM VỤ: Dựa vào mô tả yêu cầu hoặc bảng Ma trận / Bản đặc tả đính kèm, hãy BIÊN SOẠN MỚI HOÀN TOÀN một đề thi môn ${resolvedSubject} hoàn chỉnh, chất lượng cao, chính xác 100%.

${getSubjectDomainQualityRules(resolvedSubject)}

${getSubjectSolutionAndVerificationRules(resolvedSubject, true)}

${VISUAL_JSON_SCHEMA_NOTE}

${COLORFUL_ILLUSTRATION_DIRECTIVE}

ĐỊNH DẠNG: Bọc công thức Toán/Lý bằng \`$...$\` hoặc \`$$...$$\`; công thức Hóa học dùng \`$\\\\ce{...}$\`; Phát âm Tiếng Anh dùng \`<u>...</u>\`; KHÔNG ghi "Câu 1:", bảng thống kê viết BẢNG NGANG 2-3 HÀNG Markdown \`| Nhóm | ... |\`, dùng \`shared_passage\` cho ngữ liệu đọc hiểu chung, dùng \`variation_table\` / \`function_graph\` / \`geometry_figure\` / \`svg_code\` có màu sắc hài hòa khi cần hình, KHÔNG sinh \`<br>\` hay \`<img>\`.

TRẢ VỀ DUY NHẤT JSON HỢP LỆ THEO CẤU TRÚC:
{
  "title": "...",
  "description": "...",
  "subject": "${resolvedSubject}",
  "multiple_choice": [{ "question_number": 1, "points": 0.25, "cognitive_level": "NB", "question_text": "...", "shared_passage_id": null, "shared_passage_title": null, "shared_passage": null, "variation_table": null, "function_graph": null, "geometry_figure": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."}], "correct_answer": "A", "explanation": "..." }],
  "true_false": [{ "question_number": 1, "points": 1.0, "cognitive_level": "TH", "question_text": "...", "shared_passage_id": null, "shared_passage_title": null, "shared_passage": null, "variation_table": null, "function_graph": null, "geometry_figure": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "statements": [{"label":"a","text":"...","is_true":true},{"label":"b","text":"...","is_true":false},{"label":"c","text":"...","is_true":true},{"label":"d","text":"...","is_true":false}], "explanation": "..." }],
  "short_answer": [{ "question_number": 1, "points": 0.5, "cognitive_level": "VD", "question_text": "...", "shared_passage_id": null, "shared_passage_title": null, "shared_passage": null, "variation_table": null, "function_graph": null, "geometry_figure": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "correct_answer": "12,5", "accepted_variants": ["12.5"], "explanation": "..." }],
  "essay": [{ "question_number": 1, "points": 1.0, "cognitive_level": "VD", "question_text": "...", "shared_passage_id": null, "shared_passage_title": null, "shared_passage": null, "variation_table": null, "function_graph": null, "geometry_figure": null, "svg_code": null, "step_by_step_solution": "...", "verification_check": "...", "solution": "...", "rubric": [{"step":"Bước 1","description":"...","points":0.5},{"step":"Bước 2","description":"...","points":0.5}] }]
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
    subject: resolvedSubject,
    multiple_choice: mapSelfVerifiedRawQuestions(parsed?.multiple_choice || []) as unknown as ParsedExamData['multiple_choice'],
    true_false: mapSelfVerifiedRawQuestions(parsed?.true_false || []) as unknown as ParsedExamData['true_false'],
    short_answer: mapSelfVerifiedRawQuestions(parsed?.short_answer || []) as unknown as ParsedExamData['short_answer'],
    essay: mapSelfVerifiedRawQuestions(parsed?.essay || []) as unknown as ParsedExamData['essay'],
  };

  const normalized = normalizeParsedExam(preMapped, params.fallbackTitle, resolvedSubject);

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

const GEMINI_STEM_ESSAY_GRADING_CHAIN: readonly GeminiModelAttempt[] = [
  {
    model: 'gemini-2.5-flash',
    useCodeExecution: true,
    label: 'gemini-2.5-flash (Python)',
    allowPerMinuteRetry: false,
  },
  {
    model: 'gemini-2.5-flash',
    useCodeExecution: false,
    label: 'gemini-2.5-flash (Vision)',
  },
  {
    model: 'gemini-2.5-flash-lite',
    useCodeExecution: true,
    label: 'gemini-2.5-flash-lite (Python)',
  },
  {
    model: 'gemini-2.5-flash-lite',
    useCodeExecution: false,
    label: 'gemini-2.5-flash-lite',
  },
  {
    model: 'gemini-flash-lite-latest',
    useCodeExecution: false,
    label: 'gemini-flash-lite-latest',
  },
] as const;

const GEMINI_NON_STEM_ESSAY_GRADING_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

interface RawEssayGradePayload {
  score?: number;
  overall_comment?: string;
  steps?: Array<{
    step?: string;
    description?: string;
    max_points?: number;
    earned_points?: number;
    status?: string;
    feedback?: string;
  }>;
}

function extractEssayGradeCodeExecResponse(response: GenerateContentResponse): {
  data: RawEssayGradePayload;
  usedPythonTool: boolean;
} {
  const parts = response.candidates?.[0]?.content?.parts || [];
  let usedPythonTool = false;
  const textChunks: string[] = [];

  for (const part of parts as Array<{
    text?: string;
    thought?: boolean;
    executableCode?: unknown;
    codeExecutionResult?: unknown;
  }>) {
    if (!part || typeof part !== 'object') continue;
    if (part.executableCode || part.codeExecutionResult) {
      usedPythonTool = true;
      continue;
    }
    if (part.thought) continue;
    if (typeof part.text === 'string' && part.text.trim()) {
      textChunks.push(part.text);
    }
  }

  const cleanText =
    textChunks.length > 0 ? textChunks.join('\n').trim() : (response.text || '').trim();
  if (!cleanText) {
    throw new Error('Gemini trả về kết quả chấm tự luận rỗng.');
  }

  const tagMatches = Array.from(
    cleanText.matchAll(/<FINAL_SOLUTION>([\s\S]*?)<\/FINAL_SOLUTION>/gi)
  );
  let candidate =
    tagMatches.length > 0
      ? (tagMatches[tagMatches.length - 1]?.[1] || '').trim()
      : cleanText
          .replace(/```python[\s\S]*?```/gi, '')
          .replace(/```tool_outputs?[\s\S]*?```/gi, '')
          .trim();

  if (!candidate) {
    candidate = cleanText
      .replace(/<\/?FINAL_SOLUTION>/gi, '')
      .replace(/```python[\s\S]*?```/gi, '')
      .replace(/```tool_outputs?[\s\S]*?```/gi, '')
      .trim();
  }

  const parsed = safeParseGeminiJson<RawEssayGradePayload>(candidate);
  return { data: parsed, usedPythonTool };
}

function normalizeEssayGradeResult(params: {
  raw: RawEssayGradePayload;
  questionId: string;
  questionNumber: number;
  maxScore: number;
  modelUsed?: string;
  usedPythonTool?: boolean;
}): EssayQuestionGrade {
  const validStatuses = new Set<EssayStepGrade['status']>([
    'correct',
    'partial',
    'incorrect',
    'missing',
  ]);

  const rawSteps = Array.isArray(params.raw?.steps) ? params.raw.steps : [];
  const steps: EssayStepGrade[] = rawSteps.map((st, idx) => {
    const rawStepMax = Number(st?.max_points);
    const stepMax =
      Number.isFinite(rawStepMax) && rawStepMax >= 0
        ? Math.min(params.maxScore, Math.round(rawStepMax * 100) / 100)
        : 0;
    const rawEarned = Number(st?.earned_points);
    const earned = Number.isFinite(rawEarned)
      ? Math.max(
          0,
          Math.min(stepMax > 0 ? stepMax : params.maxScore, Math.round(rawEarned * 100) / 100)
        )
      : 0;
    const statusCandidate = String(st?.status || '').trim().toLowerCase() as EssayStepGrade['status'];
    const status: EssayStepGrade['status'] = validStatuses.has(statusCandidate)
      ? statusCandidate
      : earned <= 0
      ? 'missing'
      : stepMax > 0 && earned >= stepMax - 0.001
      ? 'correct'
      : 'partial';

    return {
      step: String(st?.step || `Tiêu chí ${idx + 1}`).trim(),
      description: normalizeQuestionContent(String(st?.description || '')).trim(),
      max_points: stepMax,
      earned_points: earned,
      status,
      feedback: normalizeQuestionContent(String(st?.feedback || '')).trim(),
    };
  });

  const stepSum =
    steps.length > 0
      ? Math.round(steps.reduce((acc, s) => acc + s.earned_points, 0) * 100) / 100
      : NaN;
  const rawScore = Number(params.raw?.score);
  const resolvedRaw = Number.isFinite(rawScore)
    ? rawScore
    : Number.isFinite(stepSum)
    ? stepSum
    : 0;
  const safeScore = Math.max(
    0,
    Math.min(params.maxScore, Math.round(resolvedRaw * 100) / 100)
  );

  const comment =
    typeof params.raw?.overall_comment === 'string' && params.raw.overall_comment.trim()
      ? normalizeQuestionContent(params.raw.overall_comment).trim()
      : 'Đã chấm gợi ý tự động; giáo viên có thể xem ảnh và điều chỉnh lại điểm.';

  return {
    question_id: params.questionId,
    question_number: params.questionNumber,
    score: safeScore,
    max_score: params.maxScore,
    overall_comment: comment,
    steps,
    graded_at: new Date().toISOString(),
    ...(params.modelUsed ? { graded_model: params.modelUsed } : {}),
    ...(typeof params.usedPythonTool === 'boolean'
      ? { used_python_tool: params.usedPythonTool }
      : {}),
  };
}

/**
 * Chấm bài tự luận thích ứng theo Môn học (Subject-Adaptive AI Essay Grading):
 * - Nhóm KHTN & Tin học (Toán, Lý, Hóa, Sinh, Tin): dùng Python codeExecution kiểm chứng công thức/cân bằng/tính toán và chấm chi tiết từng bước 0.25đ (có fallback Vision an toàn).
 * - Môn Ngữ văn: chấm theo Rubric chi tiết (Hình thức/Bố cục, Mở bài, từng Luận điểm Thân bài, Kết bài, Diễn đạt/Chính tả, Sáng tạo), trích dẫn câu hay & chỉ lỗi diễn đạt, hỗ trợ tối đa 5 ảnh/câu.
 * - Môn Tiếng Anh (Writing): chấm theo 4 tiêu chí (Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy), chỉ lỗi sai cụ thể & gợi ý sửa câu tự nhiên.
 * - Nhóm KHXH (Lịch sử, Địa lý, GDKT & PL): đối chiếu ý chính, từ khóa, dữ liệu số & quy định pháp luật theo biểu điểm.
 * - Luôn tự nhận diện chiều chữ (ảnh xoay nghiêng 90°/270° hoặc lộn ngược 180°) và cho phép giáo viên chỉnh tay.
 */
export async function gradeEssayWithGemini(params: {
  questionId: string;
  questionNumber: number;
  questionPrompt: string;
  subject?: string;
  examTitle?: string;
  examDescription?: string;
  solution?: string;
  rubric?: EssayRubricStep[];
  maxScore: number;
  imageParts: Part[];
  teacherId?: string;
  apiKey?: string;
  apiKeys?: string[];
  allowSystemKeyFallback?: boolean;
}): Promise<EssayQuestionGrade> {
  const maxScore = Math.max(0.25, Number(params.maxScore) || 1);

  if (!params.imageParts || params.imageParts.length === 0) {
    return {
      question_id: params.questionId,
      question_number: params.questionNumber,
      score: 0,
      max_score: maxScore,
      overall_comment: 'Học sinh chưa nộp ảnh bài làm cho câu hỏi này.',
      steps: [],
      graded_at: new Date().toISOString(),
    };
  }

  const resolvedSubject = normalizeExamSubject(
    params.subject,
    `${params.examTitle || ''} ${params.examDescription || ''} ${params.questionPrompt || ''}`
  );
  const subjectMeta = getSubjectMetadata(resolvedSubject);

  const guideSections: string[] = [];
  if (params.solution && params.solution.trim()) {
    guideSections.push(`Đáp án / lời giải tham khảo:\n${params.solution.trim()}`);
  }
  if (Array.isArray(params.rubric) && params.rubric.length > 0) {
    const rubricSummary = params.rubric
      .map(
        (step, idx) =>
          `- ${step.step || `Ý ${idx + 1}`} (${step.points} điểm): ${step.description}`
      )
      .join('\n');
    guideSections.push(`Hướng dẫn chấm / Biểu điểm tham khảo:\n${rubricSummary}`);
  }

  const orientationRule =
    '- Tự nhận diện hướng chữ đúng: nếu ảnh bài làm bị xoay nghiêng (90°/270°) hoặc lộn ngược đầu (180°), hãy tự xác định đúng chiều chữ viết, lề trang và dòng kẻ vở trước khi đọc nội dung và chấm điểm, tuyệt đối không đọc ngược làm sai số, sai chữ hay sai công thức.';
  const cleanImages = sanitizeParts(params.imageParts);

  // 1. Nhóm KHTN & Tin học (Toán, Lý, Hóa, Sinh, Tin): Bật Python codeExecution
  if (subjectMeta.usesPythonCodeExecution) {
    const stemCriteria =
      resolvedSubject === 'Hóa học'
        ? '- Kiểm tra bằng Python phương trình phản ứng hóa học ($\\ce{...}$), hệ số cân bằng, số mol, bảo toàn electron/khối lượng, hiệu suất và đơn vị tính.'
        : resolvedSubject === 'Vật lý'
        ? '- Kiểm tra bằng Python công thức vật lý, quy đổi đơn vị SI, nghiệm phương trình và sai số/làm tròn kết quả.'
        : resolvedSubject === 'Sinh học'
        ? '- Kiểm tra bằng Python phép tính xác suất di truyền, tần số alen, số nucleotit, tỉ lệ phân ly và hiệu suất sinh thái.'
        : resolvedSubject === 'Tin học'
        ? '- Dùng Python chạy kiểm chứng thuật toán, truy vết giá trị biến/vòng lặp hoặc cấu trúc truy vấn SQL trong bài làm của học sinh.'
        : '- Dùng Python (sympy, math, fractions) kiểm chứng từng phép biến đổi đại số, đạo hàm, tích phân, hình học và đáp số cuối cùng trong bài làm viết tay.';

    const promptText = `Hãy chấm bài làm tự luận môn ${resolvedSubject} — Câu ${params.questionNumber} (thang điểm tối đa: ${maxScore} điểm).

Đề bài:
${params.questionPrompt || '(Xem câu hỏi trong đề)'}

${guideSections.length > 0 ? `${guideSections.join('\n\n')}\n\n` : ''}Yêu cầu chấm chi tiết:
- Đọc toàn bộ ${cleanImages.length} ảnh bài làm đính kèm của học sinh theo đúng trình tự làm bài.
${orientationRule}
${stemCriteria}
- Chia điểm từng bước nhỏ đến 0.25 điểm theo biểu điểm (hoặc chia hợp lý theo trình tự giải nếu chưa có rubric). Nếu học sinh làm theo cách giải khác nhưng đúng bản chất khoa học/Toán học vẫn cho đủ điểm tương ứng!
- CHỈ trả về DUY NHẤT JSON hợp lệ đặt trong cặp thẻ <FINAL_SOLUTION> và </FINAL_SOLUTION> (ẩn code Python khỏi đầu ra, escape backslash JSON như \\\\frac, \\\\ce):
<FINAL_SOLUTION>
{
  "score": 0.75,
  "overall_comment": "Nhận xét tổng quan ngắn gọn, chỉ rõ phần làm đúng, vị trí sai sót bước nào...",
  "steps": [
    {
      "step": "Bước 1",
      "description": "Nội dung tiêu chí / bước giải cần đạt",
      "max_points": 0.5,
      "earned_points": 0.5,
      "status": "correct",
      "feedback": "Giải thích cụ thể dòng/ý tương ứng trong ảnh bài làm của học sinh."
    }
  ]
}
</FINAL_SOLUTION>`;

    const stemSystemInstruction = `Bạn là giáo viên chuyên môn ${resolvedSubject} THPT chấm bài tự luận viết tay chính xác, khách quan bằng Python (codeExecution). Nếu ảnh bài làm bị nghiêng hoặc lộn ngược, hãy tự xác định đúng chiều chữ viết trước khi đọc. Chấm chi tiết từng bước đến 0.25đ và xuất kết quả JSON duy nhất trong <FINAL_SOLUTION>...</FINAL_SOLUTION>.`;

    const outcome = await callGeminiSmart<{
      data: RawEssayGradePayload;
      usedPythonTool: boolean;
    }>(
      params.teacherId,
      {
        contents: [
          {
            role: 'user',
            parts: [{ text: promptText }, ...cleanImages],
          },
        ],
        config: {
          systemInstruction: stemSystemInstruction,
          temperature: 0.1,
          maxOutputTokens: 4096,
          tools: [{ codeExecution: {} }],
        },
        totalBudgetMs: 45_000,
        perMinuteDelayMs: 0,
        perAttemptTimeoutMs: (_model, remainingMs) => Math.min(remainingMs, 16_000),
        transformResponse: (response) => extractEssayGradeCodeExecResponse(response),
      },
      GEMINI_STEM_ESSAY_GRADING_CHAIN,
      {
        apiKey: params.apiKey,
        apiKeys: params.apiKeys,
        allowSystemKeyFallback: params.allowSystemKeyFallback,
        taskMode: 'deep',
      }
    );

    const modelLabel = outcome.transformed.usedPythonTool
      ? outcome.modelUsed
      : `${outcome.rawModel} (Vision)`;

    return normalizeEssayGradeResult({
      raw: outcome.transformed.data,
      questionId: params.questionId,
      questionNumber: params.questionNumber,
      maxScore,
      modelUsed: modelLabel,
      usedPythonTool: outcome.transformed.usedPythonTool,
    });
  }

  // 2. Nhóm phi-KHTN (Ngữ văn, Tiếng Anh Writing, Lịch sử, Địa lý, GDKT & PL): Không dùng Python
  let domainInstructions = '';
  let systemInstruction = '';

  if (resolvedSubject === 'Ngữ văn') {
    domainInstructions = `- Đọc kỹ toàn bộ ${cleanImages.length} trang ảnh bài làm viết tay của học sinh (hỗ trợ chấm bài nhiều trang).
- Chấm sát theo Biểu điểm Ngữ văn (nếu chưa có rubric sẵn thì chia các tiêu chí: Đảm bảo hình thức & dung lượng; Xác định đúng vấn đề; Mở bài / Câu chủ đề; từng Luận điểm triển khai Thân bài kèm phân tích dẫn chứng; Kết bài; Chính tả & Diễn đạt; Sáng tạo).
- Trong "overall_comment" và "feedback" từng tiêu chí: hãy TRÍCH DẪN nguyên văn 1-2 câu/hình ảnh viết tốt (nếu có) và chỉ ra rõ chỗ sai chính tả, lỗi diễn đạt, lặp ý hoặc thiếu luận điểm để học sinh rút kinh nghiệm.`;
    systemInstruction =
      'Bạn là giáo viên Ngữ văn THPT chấm bài tự luận viết tay tâm huyết, công tâm theo chuẩn biểu điểm Bộ GD&ĐT. Tự nhận diện đúng chiều chữ viết nếu ảnh bị nghiêng hoặc lộn ngược. Chấm chi tiết từng tiêu chí trong Rubric, trích dẫn dẫn chứng cụ thể từ bài làm và trả về đúng JSON ESSAY_GRADING_SCHEMA.';
  } else if (resolvedSubject === 'Tiếng Anh') {
    domainInstructions = `- Đọc toàn bộ ${cleanImages.length} ảnh bài làm Writing của học sinh.
- BẮT BUỘC đánh giá chi tiết trong mảng "steps" theo 4 tiêu chí chuẩn Writing (chia điểm từ tổng ${maxScore} điểm hoặc khớp với rubric tham khảo):
  1. Task Achievement / Task Response (Đáp ứng yêu cầu đề bài, đủ ý & dung lượng từ)
  2. Coherence & Cohesion (Mạch lạc, liên kết đoạn văn & từ nối)
  3. Lexical Resource (Vốn từ vựng, collocation, tránh lặp từ)
  4. Grammatical Range & Accuracy (Đa dạng cấu trúc câu & độ chính xác ngữ pháp, chính tả)
- Chỉ rõ lỗi ngữ pháp / dùng từ / chính tả sai cụ thể trong bài của học sinh và đề xuất cách sửa lại thành câu tiếng Anh tự nhiên, hay hơn.`;
    systemInstruction =
      'Bạn là giáo viên Tiếng Anh THPT & giám khảo chấm Writing chuyên nghiệp. Tự nhận diện đúng chiều chữ nếu ảnh bài viết bị nghiêng hoặc lộn ngược. Chấm chặt chẽ theo 4 tiêu chí Writing (Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy), chỉ rõ lỗi sai ngữ pháp/từ vựng và gợi ý câu tự nhiên hơn.';
  } else {
    domainInstructions = `- Đọc toàn bộ ${cleanImages.length} ảnh bài làm môn ${resolvedSubject} của học sinh.
- Đối chiếu chặt chẽ từng ý chính, từ khóa cốt lõi, mốc sự kiện/văn kiện (Lịch sử), công thức/số liệu/nhận xét biểu đồ (Địa lý), hoặc điều luật/phân tích hành vi kinh tế (GDKT & PL) với Đáp án và Hướng dẫn chấm.
- Chỉ rõ ý nào đã nêu đúng, từ khóa nào còn thiếu hoặc tính toán/nhận định nào bị nhầm trong từng tiêu chí của "steps".`;
    systemInstruction = `Bạn là giáo viên môn ${resolvedSubject} THPT chấm bài tự luận chuẩn xác theo biểu điểm Bộ GD&ĐT. Tự nhận diện đúng chiều chữ nếu ảnh bị nghiêng hoặc lộn ngược, đối chiếu chặt chẽ ý chính, từ khóa và số liệu trong bài làm học sinh.`;
  }

  const nonStemPrompt = `Hãy chấm bài làm tự luận môn ${resolvedSubject} — Câu ${params.questionNumber} (thang điểm tối đa: ${maxScore} điểm).

Đề bài:
${params.questionPrompt || '(Xem câu hỏi trong đề)'}

${guideSections.length > 0 ? `${guideSections.join('\n\n')}\n\n` : ''}Yêu cầu chấm:
${orientationRule}
${domainInstructions}
- Tổng "score" phải nằm trong đoạn [0, ${maxScore}] và khớp tổng "earned_points" của các tiêu chí trong "steps". Trả về JSON đúng schema chuẩn.`;

  const { data, modelUsed } = await generateStructuredJsonWithFallback<RawEssayGradePayload>({
    teacherId: params.teacherId,
    apiKey: params.apiKey,
    apiKeys: params.apiKeys,
    allowSystemKeyFallback: params.allowSystemKeyFallback,
    parts: [{ text: nonStemPrompt }, ...cleanImages],
    systemInstruction,
    responseSchema: ESSAY_GRADING_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 4096,
    modelChain: GEMINI_NON_STEM_ESSAY_GRADING_CHAIN,
    firstChunkTimeoutMs: 10_000,
    totalBudgetMs: 45_000,
  });

  return normalizeEssayGradeResult({
    raw: data,
    questionId: params.questionId,
    questionNumber: params.questionNumber,
    maxScore,
    modelUsed,
    usedPythonTool: false,
  });
}
