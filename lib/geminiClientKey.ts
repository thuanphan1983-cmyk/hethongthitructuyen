export const GEMINI_KEY_STORAGE = 'thuanphan_gemini_api_key';

export function getSavedGeminiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = key.trim();
  if (cleaned) {
    localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

export function clearSavedGeminiKey(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(GEMINI_KEY_STORAGE);
}
