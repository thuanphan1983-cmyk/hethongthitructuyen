export const GEMINI_KEY_STORAGE = 'thuanphan_gemini_api_key';
const SCOPED_GEMINI_KEY_PREFIX = 'thuanphan_gemini_api_key::';
const SCOPED_GEMINI_KEYS_LIST_PREFIX = 'thuanphan_gemini_api_keys::';
const ROOT_TEACHER_ID = 'admin_thuan';

function resolveScopedStorageKey(teacherId?: string | null): string {
  const cleaned = (teacherId || '').trim();
  if (!cleaned || cleaned === ROOT_TEACHER_ID) {
    return `${SCOPED_GEMINI_KEY_PREFIX}${ROOT_TEACHER_ID}`;
  }
  return `${SCOPED_GEMINI_KEY_PREFIX}${cleaned}`;
}

function resolveScopedKeysListKey(teacherId?: string | null): string {
  const cleaned = (teacherId || '').trim();
  if (!cleaned || cleaned === ROOT_TEACHER_ID) {
    return `${SCOPED_GEMINI_KEYS_LIST_PREFIX}${ROOT_TEACHER_ID}`;
  }
  return `${SCOPED_GEMINI_KEYS_LIST_PREFIX}${cleaned}`;
}

export function getSavedGeminiKeys(teacherId?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const rawList = localStorage.getItem(resolveScopedKeysListKey(teacherId));
    const parsed: string[] = [];
    if (rawList) {
      const arr = JSON.parse(rawList);
      if (Array.isArray(arr)) {
        arr.forEach((v) => {
          if (typeof v === 'string' && v.trim() && !parsed.includes(v.trim())) {
            parsed.push(v.trim());
          }
        });
      }
    }
    const single = getSavedGeminiKey(teacherId);
    if (single && !parsed.includes(single)) {
      parsed.unshift(single);
    }
    return parsed.slice(0, 5);
  } catch {
    const single = getSavedGeminiKey(teacherId);
    return single ? [single] : [];
  }
}

export function saveGeminiKeys(keys: string[], teacherId?: string | null): void {
  if (typeof window === 'undefined') return;
  const cleaned = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean))).slice(0, 5);
  const listStorageKey = resolveScopedKeysListKey(teacherId);
  if (cleaned.length > 0) {
    localStorage.setItem(listStorageKey, JSON.stringify(cleaned));
    saveGeminiKey(cleaned[0], teacherId);
  } else {
    localStorage.removeItem(listStorageKey);
    clearSavedGeminiKey(teacherId);
  }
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
  localStorage.removeItem(resolveScopedKeysListKey(teacherId));
  if (!teacherId || teacherId.trim() === ROOT_TEACHER_ID) {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}
