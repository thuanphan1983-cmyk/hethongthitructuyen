import type { Part } from '@google/genai';

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function fetchSafeImageBuffer(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    requestOrigin?: string;
  }
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return null;

  const maxBytes = options?.maxBytes ?? 4 * 1024 * 1024;
  const timeoutMs = options?.timeoutMs ?? 6000;

  const dataMatch = trimmed.match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (dataMatch) {
    const mimeType =
      dataMatch[1].toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : dataMatch[1].toLowerCase();
    const base64 = dataMatch[2].replace(/\s+/g, '');
    if (!base64) return null;
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0 || buffer.length > maxBytes) return null;
    return { buffer, mimeType };
  }

  const resolvedUrl =
    trimmed.startsWith('/') && options?.requestOrigin && !trimmed.startsWith('//')
      ? `${options.requestOrigin}${trimmed}`
      : trimmed;

  if (!isSafePublicHttpsUrl(resolvedUrl)) {
    return null;
  }

  try {
    const res = await fetch(resolvedUrl, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > maxBytes) return null;
    return {
      buffer,
      mimeType: contentType.split(';')[0].trim() || 'image/jpeg',
    };
  } catch {
    return null;
  }
}

export async function buildOptionalFigureParts(
  figureUrl?: unknown,
  figureSvg?: unknown,
  requestOrigin?: string,
  labelPrefix = 'Hình minh họa gốc đính kèm của câu hỏi'
): Promise<Part[]> {
  const parts: Part[] = [];

  if (typeof figureUrl === 'string' && figureUrl.trim()) {
    const img = await fetchSafeImageBuffer(figureUrl, {
      requestOrigin,
      timeoutMs: 6000,
      maxBytes: 4 * 1024 * 1024,
    });
    if (img) {
      parts.push({ text: `[${labelPrefix}]` });
      parts.push({
        inlineData: {
          data: img.buffer.toString('base64'),
          mimeType: img.mimeType,
        },
      });
    }
  }

  if (typeof figureSvg === 'string' && figureSvg.trim()) {
    const trimmedSvg = figureSvg.trim();
    if (trimmedSvg.length <= 32_000) {
      parts.push({
        text: `[Sơ đồ SVG minh họa kèm câu hỏi]\n${trimmedSvg}`,
      });
    } else {
      const textLabels = Array.from(
        trimmedSvg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)
      )
        .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
        .filter(Boolean);
      parts.push({
        text: `[Tóm tắt nhãn trên sơ đồ SVG minh họa]\nCác nhãn: ${textLabels.join(', ')}\n${trimmedSvg.slice(0, 24_000)}`,
      });
    }
  }

  return parts;
}
