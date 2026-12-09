export type GeminiTaskMode = 'deep' | 'fast';

export interface GeminiModelCandidateLike {
  model: string;
  thinkingBudget?: number;
  thinkingLevel?: unknown;
  useCodeExecution?: boolean;
  label?: string;
  allowPerMinuteRetry?: boolean;
}

export const AVAILABLE_MODELS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 phút

interface CachedModelsEntry {
  rawModels: string[];
  expiresAt: number;
}

const globalForModelsCache = globalThis as unknown as {
  __geminiAvailableModelsCache?: Map<string, CachedModelsEntry>;
};

export const availableModelsCache: Map<string, CachedModelsEntry> =
  globalForModelsCache.__geminiAvailableModelsCache ??
  new Map<string, CachedModelsEntry>();

if (!globalForModelsCache.__geminiAvailableModelsCache) {
  globalForModelsCache.__geminiAvailableModelsCache = availableModelsCache;
}

// Chỉ cho phép cặp model chính/dự phòng ổn định + chốt an toàn cho key mới AQ.Ab8...:
// gemini-2.5-flash -> gemini-2.5-flash-lite -> gemini-flash-lite-latest
export const CANONICAL_GEMINI_PRIMARY_MODEL = 'gemini-2.5-flash';
export const CANONICAL_GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash-lite';
export const CANONICAL_GEMINI_EMERGENCY_MODEL = 'gemini-flash-lite-latest';

const ALLOWED_CANONICAL_MODEL_SET = new Set([
  CANONICAL_GEMINI_PRIMARY_MODEL,
  CANONICAL_GEMINI_FALLBACK_MODEL,
  CANONICAL_GEMINI_EMERGENCY_MODEL,
]);

export function normalizeCanonicalGeminiModelName(name?: string): string {
  return (name || '').replace(/^(\/?models\/)+/i, '').trim().toLowerCase();
}

export function isAllowedGenerativeGeminiModel(name: string): boolean {
  const clean = normalizeCanonicalGeminiModelName(name);
  if (!clean) return false;
  return ALLOWED_CANONICAL_MODEL_SET.has(clean);
}

function getVersionScore(name: string): number {
  const lower = name.toLowerCase();
  if (lower === CANONICAL_GEMINI_PRIMARY_MODEL) return 500;
  if (lower === CANONICAL_GEMINI_FALLBACK_MODEL) return 450;
  if (lower === CANONICAL_GEMINI_EMERGENCY_MODEL) return 400;
  return 100;
}

function getStabilityScore(name: string): number {
  const lower = name.toLowerCase();
  if (/-(?:exp|experimental)/i.test(lower)) return 0;
  if (/-(?:preview|002|001)/i.test(lower)) return 20;
  return 50;
}

function computeModelPriorityScore(name: string, _taskMode: GeminiTaskMode): number {
  const lower = normalizeCanonicalGeminiModelName(name);
  const versionScore = getVersionScore(lower);
  const stabilityScore = getStabilityScore(lower);
  if (lower === CANONICAL_GEMINI_PRIMARY_MODEL) return 3000 + versionScore + stabilityScore;
  if (lower === CANONICAL_GEMINI_FALLBACK_MODEL) return 2500 + versionScore + stabilityScore;
  if (lower === CANONICAL_GEMINI_EMERGENCY_MODEL) return 2000 + versionScore + stabilityScore;
  return 500 + versionScore + stabilityScore;
}

export function filterAndRankDiscoveredModels(
  rawNames: string[],
  taskMode: GeminiTaskMode = 'deep'
): string[] {
  const seen = new Set<string>();
  const valid: string[] = [];

  for (const raw of rawNames || []) {
    if (typeof raw !== 'string') continue;
    const clean = raw.replace(/^models\//, '').trim();
    if (!clean || seen.has(clean)) continue;
    if (!isAllowedGenerativeGeminiModel(clean)) continue;
    seen.add(clean);
    valid.push(clean);
  }

  return valid.sort((a, b) => {
    const diff = computeModelPriorityScore(b, taskMode) - computeModelPriorityScore(a, taskMode);
    if (diff !== 0) return diff;
    return a.localeCompare(b);
  });
}

export function clearDiscoveredModelsCache(apiKey?: string): void {
  if (apiKey && apiKey.trim()) {
    availableModelsCache.delete(apiKey.trim());
    return;
  }
  availableModelsCache.clear();
}

/**
 * Gọi trực tiếp endpoint chính thức v1beta/models của Google Gemini API
 * (cache trong bộ nhớ 10 phút) để lấy chính xác danh sách model hỗ trợ generateContent
 * đang khả dụng trên API Key này, loại bỏ hoàn toàn lỗi GEMINI_MODEL_NOT_FOUND.
 */
export async function getAvailableGeminiModels(
  apiKey: string,
  taskMode: GeminiTaskMode = 'deep'
): Promise<string[]> {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) return [];

  const now = Date.now();
  const cached = availableModelsCache.get(trimmedKey);
  if (cached && cached.expiresAt > now && cached.rawModels.length > 0) {
    return filterAndRankDiscoveredModels(cached.rawModels, taskMode);
  }

  const collected: string[] = [];
  let pageToken = '';

  for (let page = 0; page < 2; page += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_500);
    try {
      const qs = new URLSearchParams({
        key: trimmedKey,
        pageSize: '100',
      });
      if (pageToken) {
        qs.set('pageToken', pageToken);
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?${qs.toString()}`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!res.ok) {
        break;
      }

      const payload = (await res.json().catch(() => ({}))) as {
        models?: Array<{
          name?: string;
          supportedGenerationMethods?: string[];
        }>;
        nextPageToken?: string;
      };

      const entries = Array.isArray(payload.models) ? payload.models : [];
      for (const m of entries) {
        if (!m || typeof m.name !== 'string') continue;
        const methods = Array.isArray(m.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
        if (!methods.includes('generateContent')) continue;
        collected.push(m.name.replace(/^models\//, '').trim());
      }

      pageToken = typeof payload.nextPageToken === 'string' ? payload.nextPageToken : '';
      if (!pageToken) break;
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  const ranked = filterAndRankDiscoveredModels(collected, taskMode);
  if (ranked.length > 0) {
    availableModelsCache.set(trimmedKey, {
      rawModels: collected,
      expiresAt: now + AVAILABLE_MODELS_CACHE_TTL_MS,
    });
  }
  return ranked;
}

export function mergeDiscoveredWithConfiguredChain<
  T extends string | GeminiModelCandidateLike
>(
  discoveredModels: string[],
  configuredChain: readonly T[],
  options?: { strictChainOnly?: boolean }
): Array<string | GeminiModelCandidateLike> {
  if (!Array.isArray(discoveredModels) || discoveredModels.length === 0) {
    return Array.from(configuredChain);
  }

  const discoveredSet = new Set(discoveredModels);
  const merged: Array<string | GeminiModelCandidateLike> = [];
  const added = new Set<string>();

  // 1. Ưu tiên tuyệt đối đúng thứ tự chuỗi model ổn định đã cấu hình (giữ các chế độ khác nhau của cùng model như Python vs Vision)
  for (const item of configuredChain) {
    const modelName = typeof item === 'string' ? item : item.model;
    const candidateSig =
      typeof item === 'string'
        ? modelName
        : `${modelName}::${
            item.useCodeExecution === true
              ? 'py'
              : item.useCodeExecution === false
              ? 'nopy'
              : 'any'
          }::${typeof item.thinkingBudget === 'number' ? item.thinkingBudget : ''}`;
    if (!modelName || added.has(candidateSig)) continue;
    if (discoveredSet.has(modelName)) {
      added.add(candidateSig);
      merged.push(item);
    }
  }

  // Nếu chế độ khóa nghiêm ngặt đúng chuỗi đã cấu hình (VD: gemini-2.5-flash -> gemini-2.5-flash-lite), không tự chèn thêm
  if (options?.strictChainOnly) {
    return merged.length > 0 ? merged : Array.from(configuredChain);
  }

  // 2. Chỉ bổ sung model thuộc tập chuẩn được phép (tuyệt đối không chèn model lỗi thời/404/Pro)
  const addedModelNames = new Set(
    merged.map((m) => (typeof m === 'string' ? m : m.model))
  );
  for (const modelName of discoveredModels) {
    if (addedModelNames.has(modelName) || !isAllowedGenerativeGeminiModel(modelName)) continue;
    addedModelNames.add(modelName);
    merged.push(modelName);
    if (merged.length >= 4) break;
  }

  return merged.length > 0 ? merged : Array.from(configuredChain);
}
