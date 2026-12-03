import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from './geminiKeyFormat';
import {
  formatUserFriendlyGeminiError,
  isAuthErrorMessage,
  isPerDayQuotaErrorMessage,
} from './geminiError';
import {
  clearDiscoveredModelsCache,
  getAvailableGeminiModels,
} from './geminiModels';

export { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat };

const DEFAULT_VERIFY_KEY_MODEL_CHAIN = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
] as const;

export function classifyGeminiKeyTestError(err: unknown): string {
  const friendly = formatUserFriendlyGeminiError(err, {
    fallbackMessage: 'Không thể xác thực API Key với Google Gemini. Vui lòng thử lại.',
  });
  return friendly.message;
}

/**
 * Tự động dò các model khả dụng trên Key từ v1beta/models rồi gọi thử endpoint chính thức
 * để xác thực cả định dạng key cũ (AIzaSy...) lẫn mới (AQ....), tránh hoàn toàn GEMINI_MODEL_NOT_FOUND.
 */
export async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const trimmedKey = apiKey.trim();
  if (!isValidGeminiKeyFormat(trimmedKey)) {
    throw new Error(GEMINI_KEY_FORMAT_ERROR);
  }

  clearDiscoveredModelsCache(trimmedKey);
  const discoveredFast = await getAvailableGeminiModels(trimmedKey, 'fast').catch(() => []);
  const modelChain = Array.from(
    new Set([...discoveredFast, ...DEFAULT_VERIFY_KEY_MODEL_CHAIN])
  ).slice(0, 4);

  let lastErr: Error | null = null;

  for (let i = 0; i < modelChain.length; i += 1) {
    const model = modelChain[i];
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
              parts: [{ text: 'Trả lời đúng 1 chữ: OK' }],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 8,
          },
        }),
        signal: controller.signal,
      });

      if (res.ok) {
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as {
        error?: {
          message?: string;
          status?: string;
          details?: Array<{ reason?: string }>;
        };
      };
      const reason = payload.error?.details?.[0]?.reason || payload.error?.status || '';
      const detail = payload.error?.message || res.statusText || 'Unknown error';
      const combined = `HTTP ${res.status}${reason ? ` ${reason}` : ''}: ${detail}`;
      const errObj = Object.assign(new Error(combined), { status: res.status });
      lastErr = errObj;

      if (isAuthErrorMessage(combined, errObj)) {
        throw errObj;
      }
      if (
        i < modelChain.length - 1 &&
        (isPerDayQuotaErrorMessage(combined) ||
          res.status === 429 ||
          res.status === 503 ||
          res.status === 404 ||
          res.status === 400)
      ) {
        continue;
      }
      throw errObj;
    } catch (err) {
      if (err instanceof Error && isAuthErrorMessage(err.message, err)) {
        throw err;
      }
      lastErr = err instanceof Error ? err : new Error(String(err || ''));
      if (i === modelChain.length - 1) {
        throw lastErr;
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastErr || new Error('Không thể xác thực API Key với Google Gemini.');
}
