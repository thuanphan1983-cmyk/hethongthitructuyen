import { GoogleGenAI } from '@google/genai';

export function isValidGeminiKeyFormat(apiKey: string): boolean {
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey.trim());
}

export function classifyGeminiKeyTestError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/API_KEY_INVALID|API key not valid|invalid api key|403|401/i.test(msg)) {
    return 'API Key không hợp lệ hoặc đã bị thu hồi. Vui lòng kiểm tra lại mã AIzaSy... từ Google AI Studio.';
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

export async function verifyGeminiKeyWithFlashLite(apiKey: string): Promise<void> {
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const testCall = ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: 'Trả lời đúng 1 chữ: OK',
    config: {
      temperature: 0,
      maxOutputTokens: 8,
    },
  });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), 12_000)
  );

  const response = await Promise.race([testCall, timeoutPromise]);
  const text = (response.text || '').trim();
  if (!text && !response.candidates?.length) {
    throw new Error('Google Gemini không trả về phản hồi hợp lệ cho API Key này.');
  }
}
