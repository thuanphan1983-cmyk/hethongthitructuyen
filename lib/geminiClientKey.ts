export const GEMINI_KEY_STORAGE = 'thuanphan_gemini_api_key';
const SCOPED_GEMINI_KEY_PREFIX = 'thuanphan_gemini_api_key::';
const ROOT_TEACHER_ID = 'admin_thuan';

function resolveScopedStorageKey(teacherId?: string | null): string {
  const cleaned = (teacherId || '').trim();
  if (!cleaned || cleaned === ROOT_TEACHER_ID) {
    return `${SCOPED_GEMINI_KEY_PREFIX}${ROOT_TEACHER_ID}`;
  }
  return `${SCOPED_GEMINI_KEY_PREFIX}${cleaned}`;
}

export function getSavedGeminiKey(teacherId?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    const scopedKey = resolveScopedStorageKey(teacherId);
    const scopedVal = (localStorage.getItem(scopedKey) || '').trim();
    if (scopedVal) return scopedVal;

    // Tài khoản đồng nghiệp tuyệt đối không kế thừa khóa lưu cục bộ cũ của admin_thuan
    if (!teacherId || teacherId.trim() === ROOT_TEACHER_ID) {
      return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
    }
    return '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string, teacherId?: string | null): void {
  if (typeof window === 'undefined') return;
  const cleaned = key.trim();
  const scopedKey = resolveScopedStorageKey(teacherId);
  if (cleaned) {
    localStorage.setItem(scopedKey, cleaned);
    if (!teacherId || teacherId.trim() === ROOT_TEACHER_ID) {
      localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
    }
  } else {
    localStorage.removeItem(scopedKey);
    if (!teacherId || teacherId.trim() === ROOT_TEACHER_ID) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  }
}

export function clearSavedGeminiKey(teacherId?: string | null): void {
  if (typeof window === 'undefined') return;
  const scopedKey = resolveScopedStorageKey(teacherId);
  localStorage.removeItem(scopedKey);
  if (!teacherId || teacherId.trim() === ROOT_TEACHER_ID) {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}
