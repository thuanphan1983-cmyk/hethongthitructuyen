import type { TeacherGeminiKeyStatus, TeacherGeminiKeySummary } from './types';

export const MAX_TEACHER_GEMINI_KEYS = 5;
export const COOLDOWN_PER_DAY_MS = 60 * 60 * 1000; // 1 giờ
export const COOLDOWN_PER_MINUTE_MS = 10 * 1000; // 10 giây (tránh khóa key quá lâu)
export const COOLDOWN_OVERLOAD_MS = 8 * 1000; // 8 giây
export const COOLDOWN_AUTH_MS = 60 * 60 * 1000; // 1 giờ

export type KeyCooldownReason = 'per_day' | 'per_minute' | 'overload' | 'timeout' | 'auth';

export interface CooldownKeyEntry {
  reason: KeyCooldownReason;
  expiresAt: number;
  markedAt: number;
  statusLabel: string;
  lastErrorDetail?: string;
}

const globalForKeyPool = globalThis as unknown as {
  __geminiCooldownKeys?: Map<string, CooldownKeyEntry>;
  __geminiRoundRobinCursor?: Map<string, number>;
  __geminiDeprecatedKeyModels?: Map<string, number>;
};

export const DEPRECATED_KEY_MODEL_TTL_MS = 6 * 60 * 60 * 1000; // 6 giờ

/**
 * Bộ nhớ tạm lưu các API Key đang tạm nghỉ do chạm hạn mức ngày (1 giờ),
 * hạn mức phút / 503 (60 giây) hoặc lỗi xác thực (1 giờ).
 */
export const cooldownKeys: Map<string, CooldownKeyEntry> =
  globalForKeyPool.__geminiCooldownKeys ?? new Map<string, CooldownKeyEntry>();

if (!globalForKeyPool.__geminiCooldownKeys) {
  globalForKeyPool.__geminiCooldownKeys = cooldownKeys;
}

export const teacherRoundRobinCursor: Map<string, number> =
  globalForKeyPool.__geminiRoundRobinCursor ?? new Map<string, number>();

if (!globalForKeyPool.__geminiRoundRobinCursor) {
  globalForKeyPool.__geminiRoundRobinCursor = teacherRoundRobinCursor;
}

export const deprecatedKeyModels: Map<string, number> =
  globalForKeyPool.__geminiDeprecatedKeyModels ?? new Map<string, number>();

if (!globalForKeyPool.__geminiDeprecatedKeyModels) {
  globalForKeyPool.__geminiDeprecatedKeyModels = deprecatedKeyModels;
}

const globalForKeyModelCooldowns = globalThis as unknown as {
  __geminiCooldownKeyModels?: Map<string, CooldownKeyEntry>;
};

/** Cooldown riêng theo cặp (key, model) để không khóa oan các model dự phòng khác còn dùng được trên cùng Key. */
export const cooldownKeyModels: Map<string, CooldownKeyEntry> =
  globalForKeyModelCooldowns.__geminiCooldownKeyModels ?? new Map<string, CooldownKeyEntry>();

if (!globalForKeyModelCooldowns.__geminiCooldownKeyModels) {
  globalForKeyModelCooldowns.__geminiCooldownKeyModels = cooldownKeyModels;
}

export function markKeyModelCooldown(
  apiKey: string,
  model: string,
  reason: KeyCooldownReason | 'zero_limit',
  now = Date.now(),
  lastErrorDetail?: string
): void {
  const k = (apiKey || '').trim();
  const m = (model || '').trim();
  if (!k || !m) return;
  const ttlMs =
    reason === 'per_day'
      ? COOLDOWN_PER_DAY_MS
      : reason === 'auth'
      ? COOLDOWN_AUTH_MS
      : reason === 'zero_limit'
      ? DEPRECATED_KEY_MODEL_TTL_MS
      : reason === 'overload' || reason === 'timeout'
      ? COOLDOWN_OVERLOAD_MS
      : COOLDOWN_PER_MINUTE_MS;
  cooldownKeyModels.set(`${k}::${m}`, {
    reason: reason === 'zero_limit' ? 'per_day' : reason === 'timeout' ? 'overload' : reason,
    markedAt: now,
    expiresAt: now + ttlMs,
    statusLabel: `${model}: ${reason}`,
    ...(lastErrorDetail ? { lastErrorDetail } : {}),
  });
}

export function getActiveKeyModelCooldown(
  apiKey: string,
  model: string,
  now = Date.now()
): CooldownKeyEntry | null {
  const k = (apiKey || '').trim();
  const m = (model || '').trim();
  if (!k || !m) return null;
  const cacheKey = `${k}::${m}`;
  const entry = cooldownKeyModels.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cooldownKeyModels.delete(cacheKey);
    return null;
  }
  return entry;
}

export function clearKeyModelCooldown(apiKey: string, model: string): void {
  const k = (apiKey || '').trim();
  const m = (model || '').trim();
  if (k && m) {
    cooldownKeyModels.delete(`${k}::${m}`);
  }
}

export function markKeyModelDeprecated(apiKey: string, model: string): void {
  const k = (apiKey || '').trim();
  const m = (model || '').trim();
  if (!k || !m) return;
  deprecatedKeyModels.set(`${k}::${m}`, Date.now() + DEPRECATED_KEY_MODEL_TTL_MS);
}

export function isKeyModelDeprecated(apiKey: string, model: string, now = Date.now()): boolean {
  const k = (apiKey || '').trim();
  const m = (model || '').trim();
  if (!k || !m) return false;
  const cacheKey = `${k}::${m}`;
  const exp = deprecatedKeyModels.get(cacheKey);
  if (!exp) return false;
  if (exp <= now) {
    deprecatedKeyModels.delete(cacheKey);
    return false;
  }
  return true;
}

export function normalizeGeminiApiKeysList(
  rawList: unknown[],
  maxCount = MAX_TEACHER_GEMINI_KEYS
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList || []) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function parseGeminiKeysFromDbFields(
  geminiApiKeysRaw?: unknown,
  legacySingleKey?: unknown
): string[] {
  const collected: string[] = [];

  if (Array.isArray(geminiApiKeysRaw)) {
    for (const item of geminiApiKeysRaw) {
      if (typeof item === 'string' && item.trim()) {
        collected.push(item.trim());
      }
    }
  } else if (typeof geminiApiKeysRaw === 'string' && geminiApiKeysRaw.trim()) {
    const rawStr = geminiApiKeysRaw.trim();
    if (rawStr.startsWith('[')) {
      try {
        const parsed = JSON.parse(rawStr);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) {
              collected.push(item.trim());
            }
          }
        }
      } catch {
        rawStr
          .split(/[\r\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s) => collected.push(s));
      }
    } else {
      rawStr
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => collected.push(s));
    }
  }

  if (typeof legacySingleKey === 'string' && legacySingleKey.trim()) {
    const trimmedLegacy = legacySingleKey.trim();
    if (trimmedLegacy.startsWith('[')) {
      try {
        const parsedLegacy = JSON.parse(trimmedLegacy);
        if (Array.isArray(parsedLegacy)) {
          parsedLegacy.forEach((entry) => {
            if (typeof entry === 'string' && entry.trim()) collected.push(entry.trim());
          });
        }
      } catch {
        collected.push(trimmedLegacy);
      }
    } else {
      collected.push(trimmedLegacy);
    }
  }

  return normalizeGeminiApiKeysList(collected, MAX_TEACHER_GEMINI_KEYS);
}

export function maskGeminiApiKey(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 10) return '••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-3)}`;
}

export function getKeyIdentifier(rawKey: string): string {
  const trimmed = (rawKey || '').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `k_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function getActiveCooldownEntry(
  apiKey: string,
  now = Date.now()
): CooldownKeyEntry | null {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return null;
  const entry = cooldownKeys.get(trimmed);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cooldownKeys.delete(trimmed);
    return null;
  }
  return entry;
}

export function markKeyCooldown(
  apiKey: string,
  reason: KeyCooldownReason,
  now = Date.now(),
  lastErrorDetail?: string
): CooldownKeyEntry {
  const trimmed = (apiKey || '').trim();
  const ttlMs =
    reason === 'per_day'
      ? COOLDOWN_PER_DAY_MS
      : reason === 'auth'
      ? COOLDOWN_AUTH_MS
      : reason === 'overload'
      ? COOLDOWN_OVERLOAD_MS
      : COOLDOWN_PER_MINUTE_MS;

  const statusLabel =
    reason === 'per_day'
      ? 'Tạm nghỉ (hết hạn mức hôm nay)'
      : reason === 'auth'
      ? 'Key lỗi / hết quyền truy cập'
      : 'Tạm nghỉ (quá tải phút)';

  const entry: CooldownKeyEntry = {
    reason,
    markedAt: now,
    expiresAt: now + ttlMs,
    statusLabel,
    ...(lastErrorDetail ? { lastErrorDetail } : {}),
  };
  if (trimmed) {
    cooldownKeys.set(trimmed, entry);
  }
  return entry;
}

export function clearKeyCooldown(apiKey: string): void {
  const trimmed = (apiKey || '').trim();
  if (trimmed) {
    cooldownKeys.delete(trimmed);
  }
}

export function clearTransientRateLimitCooldowns(keys?: string[]): void {
  const targetKeys =
    Array.isArray(keys) && keys.length > 0
      ? keys.map((k) => String(k || '').trim()).filter(Boolean)
      : Array.from(cooldownKeys.keys());
  for (const k of targetKeys) {
    const entry = cooldownKeys.get(k);
    if (entry && (entry.reason === 'per_minute' || entry.reason === 'overload')) {
      cooldownKeys.delete(k);
    }
  }
}

export function selectOrderedKeysRoundRobin(
  teacherId: string,
  allKeys: string[],
  now = Date.now()
): {
  orderedActiveKeys: string[];
  allKeys: string[];
  cooldownEntries: Array<{ key: string; entry: CooldownKeyEntry }>;
} {
  const cleanAll = normalizeGeminiApiKeysList(allKeys, MAX_TEACHER_GEMINI_KEYS);
  const active: string[] = [];
  const cooldownEntries: Array<{ key: string; entry: CooldownKeyEntry }> = [];

  for (const key of cleanAll) {
    const cd = getActiveCooldownEntry(key, now);
    if (cd) {
      cooldownEntries.push({ key, entry: cd });
    } else {
      active.push(key);
    }
  }

  if (active.length === 0) {
    return {
      orderedActiveKeys: [],
      allKeys: cleanAll,
      cooldownEntries,
    };
  }

  const scope = (teacherId || 'default').trim() || 'default';
  const currentCursor = teacherRoundRobinCursor.get(scope) ?? 0;
  const startIdx = ((currentCursor % active.length) + active.length) % active.length;
  teacherRoundRobinCursor.set(scope, (startIdx + 1) % active.length);

  const orderedActiveKeys = [...active.slice(startIdx), ...active.slice(0, startIdx)];
  return {
    orderedActiveKeys,
    allKeys: cleanAll,
    cooldownEntries,
  };
}

export function buildTeacherKeySummaries(
  rawKeys: string[],
  now = Date.now()
): TeacherGeminiKeySummary[] {
  const cleanAll = normalizeGeminiApiKeysList(rawKeys, MAX_TEACHER_GEMINI_KEYS);
  return cleanAll.map((key, index) => {
    const cd = getActiveCooldownEntry(key, now);
    let status: TeacherGeminiKeyStatus = 'active';
    let statusLabel = 'Đang hoạt động';
    let cooldownRemainingSec = 0;

    if (cd) {
      cooldownRemainingSec = Math.max(1, Math.ceil((cd.expiresAt - now) / 1000));
      if (cd.reason === 'per_day') {
        status = 'cooldown_day';
        statusLabel = 'Tạm nghỉ (hết hạn mức hôm nay)';
      } else if (cd.reason === 'auth') {
        status = 'auth';
        statusLabel = 'Key lỗi / hết quyền truy cập';
      } else {
        status = 'cooldown_minute';
        statusLabel = `Tạm nghỉ (${cooldownRemainingSec}s)`;
      }
    }

    return {
      index,
      id: getKeyIdentifier(key),
      maskedKey: maskGeminiApiKey(key) || '••••••',
      status,
      statusLabel,
      cooldownRemainingSec,
      ...(cd?.lastErrorDetail ? { lastErrorDetail: cd.lastErrorDetail } : {}),
    };
  });
}

export function buildAllKeysExhaustedMessage(
  keyCount: number,
  perMinuteOnly = false,
  googleDetail?: string
): string {
  const count = Math.max(1, keyCount);
  const base = perMinuteOnly
    ? count > 1
      ? `Tất cả ${count} Google Gemini API Key của bạn đều đang tạm chạm giới hạn lượt/phút (RPM). Hệ thống sẽ tự động mở lại sau khoảng 10 giây hoặc bạn có thể thêm API Key dự phòng mới trong mục Cài đặt API Key.`
      : 'Google Gemini API Key của bạn đang tạm chạm giới hạn lượt/phút (RPM). Vui lòng đợi khoảng 10 giây hoặc thêm API Key dự phòng trong mục Cài đặt API Key để chia tải.'
    : count > 1
    ? `Tất cả ${count} Google Gemini API Key cá nhân của bạn đều đã dùng hết hạn mức miễn phí trong ngày của Google (sẽ tự động làm mới vào ngày mai). Bạn có thể mở mục Cài đặt API Key để thêm một API Key mới và tiếp tục ngay.`
    : 'API Key cá nhân của bạn đã dùng hết hạn mức miễn phí trong ngày của Google (sẽ tự động làm mới vào ngày mai). Bạn có thể dán tạm một Google Gemini API Key khác trong mục Cài đặt API Key để tiếp tục ngay.';

  if (googleDetail && googleDetail.trim() && !base.includes(googleDetail.trim())) {
    return `${base}\nLỗi gốc từ Google: ${googleDetail.trim()}`;
  }
  return base;
}
