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

// Tuyệt đối loại bỏ các model cũ/thử nghiệm/hết hạn/chuyên ảnh/đa phương thức limit=0 (3.5–3.9, 4-*, -image, omni, argon/carbon)
const DISALLOWED_MODEL_RE =
  /(?:^gemini-pro$|^gemini-1\.0|gemini-3\.[5-9]|gemini-4-|argon|carbon|neon|xenon|helios|vision|image|omni|learnlm|embedding|imagen|veo|tts|native-audio|\baudio\b|\blive\b|\baqa\b|robotics|computer-use|deep-research|nano|gemma|bison|gecko)/i;

export function isAllowedGenerativeGeminiModel(name: string): boolean {
  const clean = (name || '').replace(/^models\//, '').trim();
  if (!clean || !/^gemini-/i.test(clean)) return false;
  if (DISALLOWED_MODEL_RE.test(clean)) return false;
  return true;
}

function getVersionScore(name: string): number {
  const lower = name.toLowerCase();
  if (lower.startsWith('gemini-2.5')) return 500;
  if (lower.includes('-latest')) return 480;
  if (lower.startsWith('gemini-2.0')) return 400;
  if (lower.startsWith('gemini-1.5')) return 200;
  if (/^gemini-[4-9]/.test(lower) || /^gemini-3\./.test(lower)) return 450;
  return 100;
}

function getStabilityScore(name: string): number {
  const lower = name.toLowerCase();
  if (/-(?:exp|experimental)/i.test(lower)) return 0;
  if (/-(?:preview|002|001)/i.test(lower)) return 20;
  return 50;
}

function computeModelPriorityScore(name: string, taskMode: GeminiTaskMode): number {
  const lower = name.toLowerCase();
  const isFlashLite = lower.includes('flash-lite');
  const isFlash = !isFlashLite && lower.includes('flash');
  const isPro = !isFlashLite && !isFlash && lower.includes('pro');

  const versionScore = getVersionScore(lower);
  const stabilityScore = getStabilityScore(lower);

  if (taskMode === 'deep') {
    // Tác vụ chuyên sâu: pro -> flash -> flash-lite
    const familyScore = isPro ? 3000 : isFlash ? 2000 : isFlashLite ? 1000 : 500;
    return familyScore + versionScore + stabilityScore;
  }

  // Tác vụ nhanh & xác thực Key: flash-lite / flash -> pro
  const familyScore = isFlashLite ? 3000 : isFlash ? 2500 : isPro ? 500 : 1000;
  return familyScore + versionScore + stabilityScore;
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

  // 1. Ưu tiên tuyệt đối đúng thứ tự chuỗi model ổn định đã cấu hình (ví dụ gemini-2.5-flash -> gemini-2.5-flash-lite)
  for (const item of configuredChain) {
    const modelName = typeof item === 'string' ? item : item.model;
    if (!modelName || added.has(modelName)) continue;
    if (discoveredSet.has(modelName)) {
      added.add(modelName);
      merged.push(item);
    }
  }

  // Nếu chế độ khóa nghiêm ngặt đúng chuỗi đã cấu hình (VD: gemini-2.5-flash -> gemini-2.5-flash-lite), không tự chèn thêm alias -latest hay 3.x
  if (options?.strictChainOnly) {
    return merged.length > 0 ? merged : Array.from(configuredChain);
  }

  // 2. Chỉ bổ sung tối đa 1 model ổn định thuộc họ 2.0/2.5/-latest nếu chuỗi cấu hình quá ngắn (tránh chèn model thử nghiệm 3.x/4.x)
  let extraCount = 0;
  for (const modelName of discoveredModels) {
    if (added.has(modelName)) continue;
    const isStableKnownTextModel =
      /^gemini-(?:2\.0|2\.5)-(?:flash|pro)(?:-lite)?$/i.test(modelName) ||
      /^gemini-(?:flash|flash-lite)-latest$/i.test(modelName);
    if (!isStableKnownTextModel && merged.length > 0) continue;
    added.add(modelName);
    merged.push(modelName);
    extraCount += 1;
    if (extraCount >= 1 && merged.length >= 2) break;
  }

  return merged.length > 0 ? merged : Array.from(configuredChain);
}
