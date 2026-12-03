import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from './geminiKeyFormat';
import {
  formatUserFriendlyGeminiError,
  isAuthErrorMessage,
  isPerDayQuotaErrorMessage,
} from './geminiError';

export { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat };

const VERIFY_KEY_MODEL_CHAIN = ['gemini-2.5-flash-lite', 'gemini-2.5-flash'] as const;

export function classifyGeminiKeyTestError(err: unknown): string {
  const friendly = formatUserFriendlyGeminiError(err, {
    fallbackMessage: 'Không thể xác thực API Key với Google Gemini. Vui lòng thử lại.',
  });
  return friendly.message;
}

/**
 * Gọi trực tiếp endpoint REST chính thức của Google Gemini với ?key=...
 * theo chuỗi model free tier hạn mức cao nhất (gemini-2.5-flash-lite -> gemini-2.5-flash)
 * để xác thực cả định dạng key cũ (AIzaSy...) lẫn mới (AQ....).
 */
export async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const trimmedKey = apiKey.trim();
  if (!isValidGeminiKeyFormat(trimmedKey)) {
    throw new Error(GEMINI_KEY_FORMAT_ERROR);
  }

  let lastErr: Error | null = null;

  for (let i = 0; i < VERIFY_KEY_MODEL_CHAIN.length; i += 1) {
    const model = VERIFY_KEY_MODEL_CHAIN[i];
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
      // Nếu lỗi 429 PerDay hoặc 404/503 trên model đầu -> chuyển ngay sang model dự phòng trong chuỗi
      if (
        i < VERIFY_KEY_MODEL_CHAIN.length - 1 &&
        (isPerDayQuotaErrorMessage(combined) || res.status === 429 || res.status === 503 || res.status === 404)
      ) {
        continue;
      }
      throw errObj;
    } catch (err) {
      if (err instanceof Error && isAuthErrorMessage(err.message, err)) {
        throw err;
      }
      lastErr = err instanceof Error ? err : new Error(String(err || ''));
      if (i === VERIFY_KEY_MODEL_CHAIN.length - 1) {
        throw lastErr;
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastErr || new Error('Không thể xác thực API Key với Google Gemini.');
}
