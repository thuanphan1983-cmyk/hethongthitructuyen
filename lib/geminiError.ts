export const GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE =
  'API Key cá nhân của bạn đã dùng hết hạn mức miễn phí trong ngày của Google (sẽ tự động làm mới vào ngày mai). Bạn có thể dán tạm một Google Gemini API Key khác trong mục Cài đặt API Key để tiếp tục ngay.';

export interface FormattedGeminiError {
  message: string;
  status: number;
  code: string;
}

export function extractGeminiRawErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;

  const chunks: string[] = [];
  if (error instanceof Error && error.message) {
    chunks.push(error.message);
  }
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    if (typeof obj.message === 'string' && !chunks.includes(obj.message)) {
      chunks.push(obj.message);
    }
    if (typeof obj.code === 'string') {
      chunks.push(obj.code);
    }
    if (obj.error && typeof obj.error === 'object') {
      try {
        chunks.push(JSON.stringify(obj.error));
      } catch {
        // Bỏ qua lỗi serialize
      }
    }
    if (obj.cause) {
      const causeText = extractGeminiRawErrorText(obj.cause);
      if (causeText) chunks.push(causeText);
    }
  }
  return chunks.join(' ').trim();
}

export function getHttpStatusFromError(error: unknown): number {
  if (error && typeof error === 'object') {
    const obj = error as { status?: unknown; statusCode?: unknown; code?: unknown };
    const direct = Number(obj.status ?? obj.statusCode);
    if (Number.isFinite(direct) && direct >= 100 && direct <= 599) {
      return direct;
    }
  }
  const raw = extractGeminiRawErrorText(error);
  const codeMatch = raw.match(/"code"\s*:\s*(\d{3})|\bHTTP\s+(\d{3})\b/i);
  if (codeMatch) {
    const parsed = Number(codeMatch[1] || codeMatch[2]);
    if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 599) {
      return parsed;
    }
  }
  return NaN;
}

export function isPerDayQuotaErrorMessage(raw: string): boolean {
  if (!raw) return false;
  return /perday|per_day|per\s*day|generaterequestsperday|requests_per_day|daily.*(?:quota|limit)/i.test(
    raw
  );
}

export function isPerMinuteQuotaErrorMessage(raw: string): boolean {
  if (!raw) return false;
  return /perminute|per_minute|requests_per_minute|per\s*minute|\brpm\b/i.test(raw);
}

export function isRateLimitOrOverloadMessage(msg: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    /(?:\b(?:429|503)\b|"code"\s*:\s*(?:429|503)\b)/i.test(msg) ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('too many requests') ||
    isPerDayQuotaErrorMessage(msg) ||
    isPerMinuteQuotaErrorMessage(msg)
  );
}

export function isAuthErrorMessage(msg: string, errorObj?: unknown): boolean {
  if (isRateLimitOrOverloadMessage(msg)) {
    return false;
  }
  const status = getHttpStatusFromError(errorObj);
  if (status === 401 || status === 403) {
    return true;
  }
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api_key_service_blocked') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    /(?:"code"\s*:\s*(?:401|403)\b|\bstatus\s*[:=]\s*(?:401|403)\b|\bhttp\s*(?:401|403)\b)/i.test(
      msg
    )
  );
}

export function isTimeoutErrorMessage(msg: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborterror') ||
    lower.includes('abort') ||
    lower.includes('econnreset') ||
    /\b504\b/.test(msg)
  );
}

export function isModelNotFoundOrDeprecatedError(msg: string, errorObj?: unknown): boolean {
  const status = getHttpStatusFromError(errorObj);
  if (status === 404) {
    return true;
  }
  const lower = (msg || '').toLowerCase();
  return (
    /\b404\b/.test(msg) ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('no longer available') ||
    lower.includes('deprecated') ||
    lower.includes('is not supported for generatecontent')
  );
}

export function isDailyQuotaExhaustedError(error: unknown): boolean {
  if (error && typeof error === 'object' && 'code' in error) {
    if ((error as { code?: unknown }).code === 'GEMINI_DAILY_QUOTA_EXHAUSTED') {
      return true;
    }
  }
  const raw = extractGeminiRawErrorText(error);
  if (!raw) return false;
  if (
    raw.includes('hết hạn mức miễn phí trong ngày của Google') ||
    isPerDayQuotaErrorMessage(raw)
  ) {
    return true;
  }
  return false;
}

export function containsRawTechnicalJson(msg: string): boolean {
  const text = (msg || '').trim();
  if (!text) return false;
  return (
    /"error"\s*:/.test(text) ||
    /"status"\s*:\s*"[A-Z_]+"/.test(text) ||
    /"@type"\s*:/.test(text) ||
    /"quotaViolations"|"quotaMetric"|"quotaId"|"quotaDimensions"/.test(text) ||
    /got status:\s*\d+/i.test(text) ||
    (/^\s*\{/.test(text) && /\}\s*$/.test(text)) ||
    /generativelanguage\.googleapis\.com/i.test(text)
  );
}

export function formatUserFriendlyGeminiError(
  error: unknown,
  options?: { allDailyExhausted?: boolean; fallbackMessage?: string }
): FormattedGeminiError {
  const raw = extractGeminiRawErrorText(error);
  const status = getHttpStatusFromError(error);
  const errorCode =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (errorCode === 'MISSING_TEACHER_GEMINI_KEY') {
    return {
      status: 400,
      code: 'MISSING_TEACHER_GEMINI_KEY',
      message:
        raw || 'Vui lòng nhập Google Gemini API Key cá nhân trong mục Cài đặt API Key.',
    };
  }

  if (
    errorCode &&
    errorCode.startsWith('GEMINI_') &&
    raw &&
    !containsRawTechnicalJson(raw)
  ) {
    return {
      status: Number.isFinite(status) ? status : 500,
      code: errorCode,
      message: raw,
    };
  }

  if (isAuthErrorMessage(raw, error)) {
    return {
      status: 401,
      code: 'GEMINI_AUTH_ERROR',
      message:
        'Google Gemini API Key không hợp lệ, chưa bật Gemini API hoặc đã bị thu hồi. Vui lòng kiểm tra lại mã Key (AIzaSy... hoặc AQ....) trong mục Cài đặt API Key.',
    };
  }

  if (
    options?.allDailyExhausted ||
    errorCode === 'GEMINI_DAILY_QUOTA_EXHAUSTED' ||
    isPerDayQuotaErrorMessage(raw) ||
    raw.includes('hết hạn mức miễn phí trong ngày của Google')
  ) {
    return {
      status: 429,
      code: 'GEMINI_DAILY_QUOTA_EXHAUSTED',
      message: GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE,
    };
  }

  if (isTimeoutErrorMessage(raw) || status === 504) {
    return {
      status: 504,
      code: 'GEMINI_TIMEOUT',
      message:
        'Yêu cầu xử lý tới Google Gemini vượt quá thời gian chờ. Vui lòng thử lại hoặc chia nhỏ dữ liệu.',
    };
  }

  if (
    status === 429 ||
    isPerMinuteQuotaErrorMessage(raw) ||
    /resource_exhausted|rate limit|too many requests|quota/i.test(raw)
  ) {
    return {
      status: 429,
      code: 'GEMINI_RATE_LIMIT',
      message:
        'Google Gemini API đang tạm chạm giới hạn số lượt gọi trong phút. Hệ thống sẽ tự động thử lại sau vài giây.',
    };
  }

  if (status === 503 || /503|unavailable|overloaded|high demand/i.test(raw)) {
    return {
      status: 503,
      code: 'GEMINI_OVERLOADED',
      message:
        'Máy chủ Google Gemini đang tạm quá tải. Hệ thống sẽ tự động thử lại hoặc chuyển sang model dự phòng.',
    };
  }

  if (isModelNotFoundOrDeprecatedError(raw, error)) {
    return {
      status: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      message:
        'Model Gemini tạm thời không khả dụng trên tài khoản này. Vui lòng thử lại sau ít giây.',
    };
  }

  if (status === 400 || /\b400\b|invalid_argument|invalid argument/i.test(raw)) {
    if (raw && !containsRawTechnicalJson(raw) && !/failed|error/i.test(raw.slice(0, 12))) {
      return {
        status: 400,
        code: 'GEMINI_BAD_REQUEST',
        message: raw,
      };
    }
    return {
      status: 400,
      code: 'GEMINI_BAD_REQUEST',
      message:
        'Dữ liệu gửi lên Google Gemini chưa hợp lệ hoặc dung lượng ảnh/tệp quá lớn. Vui lòng kiểm tra lại.',
    };
  }

  if (containsRawTechnicalJson(raw) || !raw) {
    return {
      status: Number.isFinite(status) ? status : 500,
      code: errorCode || 'GEMINI_ERROR',
      message:
        options?.fallbackMessage ||
        'Hệ thống AI tạm thời gặp sự cố kết nối tới Google Gemini. Vui lòng thử lại sau ít giây.',
    };
  }

  return {
    status: Number.isFinite(status) ? status : 500,
    code: errorCode || 'GEMINI_ERROR',
    message: raw,
  };
}

export function sanitizeFriendlyErrorMessage(
  error: unknown,
  fallbackMessage?: string
): string {
  return formatUserFriendlyGeminiError(error, { fallbackMessage }).message;
}

export function buildGeminiErrorPayload(
  error: unknown,
  fallbackMessage: string
): { status: number; body: { error: string; code: string } } {
  const formatted = formatUserFriendlyGeminiError(error, { fallbackMessage });
  return {
    status: formatted.status,
    body: {
      error: formatted.message,
      code: formatted.code,
    },
  };
}
