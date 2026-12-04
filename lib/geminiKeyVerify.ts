import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from './geminiKeyFormat';
import {
  extractGoogleErrorDetail,
  formatUserFriendlyGeminiError,
  isAuthErrorMessage,
  isPerDayQuotaErrorMessage,
  isZeroLimitQuotaErrorMessage,
} from './geminiError';
import {
  clearDiscoveredModelsCache,
  getAvailableGeminiModels,
  isAllowedGenerativeGeminiModel,
  mergeDiscoveredWithConfiguredChain,
} from './geminiModels';
import { markKeyModelDeprecated } from './geminiKeyPool';

export { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat };

const DEFAULT_VERIFY_KEY_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.0-flash',
] as const;

export interface GeminiKeyProbeOutcome {
  ok: boolean;
  modelTested: string;
  httpStatus: number;
  googleStatus: string;
  rawMessage: string;
  summary: string;
  availableModels?: string[];
  latencyMs: number;
}

export function classifyGeminiKeyTestError(err: unknown): string {
  const friendly = formatUserFriendlyGeminiError(err, {
    fallbackMessage: 'Không thể xác thực API Key với Google Gemini. Vui lòng thử lại.',
  });
  return friendly.message;
}

async function probeSingleModelWithKey(
  trimmedKey: string,
  model: string,
  maxOutputTokens = 16
): Promise<{
  ok: boolean;
  httpStatus: number;
  googleStatus: string;
  rawMessage: string;
  displayText: string;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
    trimmedKey
  )}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: 'Reply with 1 word: OK' }],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens,
        },
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    if (res.ok) {
      return {
        ok: true,
        httpStatus: res.status || 200,
        googleStatus: 'OK',
        rawMessage: 'OK',
        displayText: `HTTP ${res.status || 200} OK`,
        latencyMs,
      };
    }

    const payload = (await res.json().catch(() => ({}))) as {
      error?: {
        code?: number;
        message?: string;
        status?: string;
        details?: Array<{ reason?: string }>;
      };
    };
    const detail = extractGoogleErrorDetail({
      status: res.status,
      error: payload.error || { code: res.status, message: res.statusText || 'Unknown error' },
    });
    const cleanMsg =
      detail.rawMessage || payload.error?.message || res.statusText || 'Unknown error';
    const reason =
      detail.googleStatus || payload.error?.details?.[0]?.reason || payload.error?.status || '';

    return {
      ok: false,
      httpStatus: res.status,
      googleStatus: reason,
      rawMessage: cleanMsg,
      displayText:
        detail.displayText || `HTTP ${res.status}${reason ? ` (${reason})` : ''}: ${cleanMsg}`,
      latencyMs,
    };
  } catch (err) {
    const detail = extractGoogleErrorDetail(err);
    return {
      ok: false,
      httpStatus: Number.isFinite(detail.httpStatus) ? detail.httpStatus : 500,
      googleStatus: detail.googleStatus || 'NETWORK_ERROR',
      rawMessage: detail.rawMessage || (err instanceof Error ? err.message : String(err || '')),
      displayText: detail.displayText || 'Không thể kết nối tới Google Gemini API.',
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Gửi 1 lời gọi nhẹ (maxOutputTokens: 16) kiểm tra thực tế từng Key trên gemini-2.5-flash
 * (và thử dự phòng gemini-2.5-flash-lite nếu cần), trả về chính xác mã HTTP + thông báo gốc từ Google.
 */
export async function probeGeminiKeyHealth(apiKey: string): Promise<GeminiKeyProbeOutcome> {
  const trimmedKey = (apiKey || '').trim();
  if (!isValidGeminiKeyFormat(trimmedKey)) {
    return {
      ok: false,
      modelTested: 'gemini-2.5-flash',
      httpStatus: 400,
      googleStatus: 'INVALID_FORMAT',
      rawMessage: GEMINI_KEY_FORMAT_ERROR,
      summary: GEMINI_KEY_FORMAT_ERROR,
      latencyMs: 0,
    };
  }

  const primary = await probeSingleModelWithKey(trimmedKey, 'gemini-2.5-flash', 16);
  if (primary.ok) {
    return {
      ok: true,
      modelTested: 'gemini-2.5-flash',
      httpStatus: primary.httpStatus,
      googleStatus: 'OK',
      rawMessage: `gemini-2.5-flash OK (${primary.latencyMs}ms)`,
      summary: `OK · gemini-2.5-flash (${primary.latencyMs}ms)`,
      latencyMs: primary.latencyMs,
    };
  }

  const errObj = Object.assign(new Error(primary.displayText), { status: primary.httpStatus });
  if (isAuthErrorMessage(primary.displayText, errObj)) {
    return {
      ok: false,
      modelTested: 'gemini-2.5-flash',
      httpStatus: primary.httpStatus,
      googleStatus: primary.googleStatus,
      rawMessage: primary.displayText,
      summary: primary.displayText,
      latencyMs: primary.latencyMs,
    };
  }

  if (primary.httpStatus === 404 || /no longer available|not found/i.test(primary.rawMessage)) {
    markKeyModelDeprecated(trimmedKey, 'gemini-2.5-flash');
  }

  // Nếu gemini-2.5-flash lỗi không phải Auth (VD: 404 hết hỗ trợ cho key mới, limit 0, 429...), dò model thực tế đang mở trên Key
  clearDiscoveredModelsCache(trimmedKey);
  const discoveredFast = await getAvailableGeminiModels(trimmedKey, 'fast').catch(
    () => [] as string[]
  );
  const suggestedMatch = primary.rawMessage.match(/use\s+models\/([a-zA-Z0-9._-]+)/i);
  const rawSuggestedModel = suggestedMatch?.[1]?.trim() || '';
  const suggestedModel = isAllowedGenerativeGeminiModel(rawSuggestedModel) ? rawSuggestedModel : '';

  const fallbackPool = Array.from(
    new Set([
      ...(discoveredFast.length === 0 || discoveredFast.includes('gemini-2.5-flash-lite')
        ? ['gemini-2.5-flash-lite']
        : []),
      ...(suggestedModel && suggestedModel !== 'gemini-2.5-flash' ? [suggestedModel] : []),
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      ...discoveredFast.filter((m) => m !== 'gemini-2.5-flash'),
    ])
  )
    .filter((m) => m && m !== 'gemini-2.5-flash')
    .slice(0, 4);

  const probeTraces = [`[gemini-2.5-flash] ${primary.displayText}`];
  let totalLatency = primary.latencyMs;

  for (const candidateModel of fallbackPool) {
    const attempt = await probeSingleModelWithKey(trimmedKey, candidateModel, 16);
    totalLatency += attempt.latencyMs;
    if (attempt.ok) {
      return {
        ok: true,
        modelTested: candidateModel,
        httpStatus: attempt.httpStatus,
        googleStatus: 'OK_BACKUP',
        rawMessage: `${candidateModel} OK (${attempt.latencyMs}ms) · gemini-2.5-flash báo: ${primary.displayText}`,
        summary: `OK · Khả dụng trên ${candidateModel} (${attempt.latencyMs}ms) · Lưu ý: gemini-2.5-flash báo ${primary.displayText}`,
        ...(discoveredFast.length > 0 ? { availableModels: discoveredFast } : {}),
        latencyMs: totalLatency,
      };
    }

    if (attempt.httpStatus === 404 || /no longer available|not found/i.test(attempt.rawMessage)) {
      markKeyModelDeprecated(trimmedKey, candidateModel);
    }

    probeTraces.push(`[${candidateModel}] ${attempt.displayText}`);
    const attemptErrObj = Object.assign(new Error(attempt.displayText), {
      status: attempt.httpStatus,
    });
    if (isAuthErrorMessage(attempt.displayText, attemptErrObj)) {
      return {
        ok: false,
        modelTested: `gemini-2.5-flash -> ${candidateModel}`,
        httpStatus: attempt.httpStatus,
        googleStatus: attempt.googleStatus,
        rawMessage: probeTraces.join(' | '),
        summary: probeTraces.join(' | '),
        ...(discoveredFast.length > 0 ? { availableModels: discoveredFast } : {}),
        latencyMs: totalLatency,
      };
    }
  }

  const combinedMsg = probeTraces.join(' | ');
  return {
    ok: false,
    modelTested: ['gemini-2.5-flash', ...fallbackPool].join(' -> '),
    httpStatus: primary.httpStatus || 500,
    googleStatus: primary.googleStatus || 'ERROR',
    rawMessage: combinedMsg,
    summary: combinedMsg,
    ...(discoveredFast.length > 0 ? { availableModels: discoveredFast } : {}),
    latencyMs: totalLatency,
  };
}

/**
 * Tự động dò các model khả dụng trên Key từ v1beta/models (ưu tiên gemini-2.5-flash -> gemini-2.5-flash-lite)
 * rồi gọi thử endpoint chính thức với maxOutputTokens: 16.
 */
export async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const trimmedKey = apiKey.trim();
  if (!isValidGeminiKeyFormat(trimmedKey)) {
    throw new Error(GEMINI_KEY_FORMAT_ERROR);
  }

  clearDiscoveredModelsCache(trimmedKey);
  const discoveredFast = await getAvailableGeminiModels(trimmedKey, 'fast').catch(
    () => [] as string[]
  );
  const modelChain = (
    mergeDiscoveredWithConfiguredChain(discoveredFast, DEFAULT_VERIFY_KEY_MODEL_CHAIN) as string[]
  ).slice(0, 4);

  let lastErr: Error | null = null;

  for (let i = 0; i < modelChain.length; i += 1) {
    const model = modelChain[i];
    const probe = await probeSingleModelWithKey(trimmedKey, model, 16);
    if (probe.ok) {
      return;
    }

    const combined = `[${model}] ${probe.displayText}`;
    const errObj = Object.assign(new Error(combined), { status: probe.httpStatus });
    lastErr = errObj;

    if (isAuthErrorMessage(combined, errObj)) {
      throw errObj;
    }
    if (
      i < modelChain.length - 1 &&
      (isPerDayQuotaErrorMessage(combined) ||
        isZeroLimitQuotaErrorMessage(combined) ||
        probe.httpStatus === 429 ||
        probe.httpStatus === 503 ||
        probe.httpStatus === 404 ||
        probe.httpStatus === 400)
    ) {
      continue;
    }
    throw errObj;
  }

  throw lastErr || new Error('Không thể xác thực API Key với Google Gemini.');
}
