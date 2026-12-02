import { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat } from './geminiKeyFormat';

export { GEMINI_KEY_FORMAT_ERROR, isValidGeminiKeyFormat };

export function classifyGeminiKeyTestError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (
    /API_KEY_INVALID|API key not valid|invalid api key|API_KEY_SERVICE_BLOCKED|PERMISSION_DENIED|UNAUTHENTICATED|\b401\b|\b403\b/i.test(
      msg
    )
  ) {
    return 'API Key không hợp lệ, chưa bật Gemini API hoặc đã bị thu hồi. Vui lòng kiểm tra lại mã API Key (AIzaSy... hoặc AQ....) từ Google AI Studio.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return 'API Key này hiện đã hết hạn mức (Quota 429) trên Google AI Studio. Vui lòng tạo Key ở dự án mới hoặc đợi hồi hạn mức.';
  }
  if (/timeout|abort|ECONNRESET|fetch failed/i.test(msg)) {
    return 'Kết nối kiểm tra tới Google AI bị quá thời gian chờ. Vui lòng bấm kiểm tra lại sau vài giây.';
  }
  return msg
    ? `Không thể xác thực API Key với Gemini: ${msg.slice(0, 180)}`
    : 'Không thể xác thực API Key với Google Gemini.';
}

/**
 * Gọi trực tiếp endpoint REST chính thức của Google Gemini với ?key=...
 * để xác thực cả định dạng key cũ (AIzaSy...) lẫn mới (AQ....).
 */
export async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const trimmedKey = apiKey.trim();
  if (!isValidGeminiKeyFormat(trimmedKey)) {
    throw new Error(GEMINI_KEY_FORMAT_ERROR);
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(trimmedKey)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12_000);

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
    throw new Error(`HTTP ${res.status}${reason ? ` ${reason}` : ''}: ${detail}`);
  } finally {
    clearTimeout(timeoutId);
  }
}
