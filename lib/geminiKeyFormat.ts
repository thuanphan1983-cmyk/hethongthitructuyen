export const GEMINI_KEY_FORMAT_ERROR =
  "Định dạng Google Gemini API Key chưa hợp lệ (mã lấy từ Google AI Studio thường bắt đầu bằng 'AIzaSy...' hoặc 'AQ....').";

/**
 * Chấp nhận các định dạng API Key của Google AI Studio (cả dạng cũ AIzaSy...
 * lẫn dạng mới AQ....), không chứa khoảng trắng và dài từ 25 đến 120 ký tự.
 */
export function isValidGeminiKeyFormat(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  return /^[^\s]{25,120}$/.test(trimmed);
}
