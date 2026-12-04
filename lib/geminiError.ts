export const GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE =
  'API Key cá nhân của bạn đã dùng hết hạn mức miễn phí trong ngày của Google (sẽ tự động làm mới vào ngày mai). Bạn có thể dán tạm một Google Gemini API Key khác trong mục Cài đặt API Key để tiếp tục ngay.';

export interface FormattedGeminiError {
  message: string;
  status: number;
  code: string;
}

export interface GoogleErrorDetail {
  httpStatus: number;
  googleStatus: string;
  rawMessage: string;
  displayText: string;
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

export function isZeroLimitQuotaErrorMessage(raw: string): boolean {
  if (!raw) return false;
  return (
    /\blimit\s*:\s*0\b/i.test(raw) ||
    /quota_limit_value["'\s:=]+0\b/i.test(raw) ||
    /"quotaValue"\s*:\s*"?0"?\b/i.test(raw)
  );
}

export function isPerDayQuotaErrorMessage(raw: string): boolean {
  if (!raw) return false;
  if (isZeroLimitQuotaErrorMessage(raw)) return false;
  return /perday|per_day|per\s*day|generaterequestsperday|requests_per_day|daily.*(?:quota|limit)/i.test(
    raw
  );
}

export function extractGoogleErrorDetail(error: unknown): GoogleErrorDetail {
  const raw = extractGeminiRawErrorText(error);
  let httpStatus = getHttpStatusFromError(error);
  let googleStatus = '';
  let cleanMessage = '';

  const jsonMatch = raw.match(/\{[\s\S]*"error"[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as {
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: Array<{ reason?: string; metadata?: Record<string, string> }>;
        };
      };
      if (parsed?.error) {
        if (Number.isFinite(Number(parsed.error.code))) {
          httpStatus = Number(parsed.error.code);
        }
        if (typeof parsed.error.status === 'string' && parsed.error.status.trim()) {
          googleStatus = parsed.error.status.trim();
        }
        if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
          cleanMessage = parsed.error.message.trim();
          // Google SDK đôi khi bọc JSON lỗi lồng nhau bên trong `parsed.error.message`
          if (/^\s*\{[\s\S]*"error"[\s\S]*\}\s*$/.test(cleanMessage)) {
            try {
              const innerParsed = JSON.parse(cleanMessage) as {
                error?: { code?: number; status?: string; message?: string };
              };
              if (innerParsed?.error) {
                if (Number.isFinite(Number(innerParsed.error.code))) {
                  httpStatus = Number(innerParsed.error.code);
                }
                if (typeof innerParsed.error.status === 'string' && innerParsed.error.status.trim()) {
                  googleStatus = innerParsed.error.status.trim();
                }
                if (typeof innerParsed.error.message === 'string' && innerParsed.error.message.trim()) {
                  cleanMessage = innerParsed.error.message.trim();
                }
              }
            } catch {
              // Giữ cleanMessage nếu inner JSON không parse được
            }
          }
        }
        const reason = parsed.error.details?.[0]?.reason;
        if (reason && !googleStatus.includes(reason)) {
          googleStatus = googleStatus ? `${googleStatus}/${reason}` : reason;
        }
      }
    } catch {
      // Fallback sang regex bên dưới nếu JSON bị cắt ngắn
    }
  }

  if (!cleanMessage && raw) {
    const msgField = raw.match(/"message"\s*:\s*"([^"]{4,600})"/);
    if (msgField?.[1]) {
      cleanMessage = msgField[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim();
    }
  }
  if (!googleStatus && raw) {
    const statusField = raw.match(/"status"\s*:\s*"([A-Z0-9_]+)"/);
    if (statusField?.[1]) {
      googleStatus = statusField[1].trim();
    }
  }

  if (!cleanMessage) {
    cleanMessage = raw
      .replace(/\{[\s\S]*\}$/g, '')
      .replace(/^\[?GoogleGenerativeAI Error\]?:\s*/i, '')
      .replace(/^ApiError:\s*/i, '')
      .replace(/got status:\s*\d+(?:\s+[A-Za-z ]+)?\.?\s*/gi, '')
      .trim();
    if (!cleanMessage) {
      cleanMessage = raw
        .replace(/[\{\}"]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }

  // Làm sạch URL host nhưng giữ nguyên tên metric, limit: 0, tên model...
  cleanMessage = cleanMessage
    .replace(/https?:\/\/generativelanguage\.googleapis\.com\/[^\s,)]*/gi, '')
    .replace(/generativelanguage\.googleapis\.com\//gi, '')
    .replace(/got status:\s*/gi, 'status ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleanMessage.length > 420) {
    cleanMessage = `${cleanMessage.slice(0, 417)}...`;
  }

  const statusLabel = Number.isFinite(httpStatus)
    ? `HTTP ${httpStatus}${googleStatus ? ` (${googleStatus})` : ''}`
    : googleStatus;

  const displayText =
    statusLabel && cleanMessage
      ? `${statusLabel}: ${cleanMessage}`
      : cleanMessage || statusLabel || '';

  return {
    httpStatus,
    googleStatus,
    rawMessage: cleanMessage,
    displayText,
  };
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
    const codeVal = (error as { code?: unknown }).code;
    if (codeVal === 'GEMINI_DAILY_QUOTA_EXHAUSTED') {
      return true;
    }
    if (typeof codeVal === 'string' && codeVal.startsWith('GEMINI_')) {
      return false;
    }
  }
  const raw = extractGeminiRawErrorText(error);
  if (!raw || isZeroLimitQuotaErrorMessage(raw)) return false;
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

  // Giữ nguyên thông báo đã gắn mã HTTP / nguyên văn Google từ backend, tránh che mờ ở frontend
  if (
    raw &&
    (!containsRawTechnicalJson(raw) || /^Đã thử \d+ Key/i.test(raw)) &&
    (/\bHTTP\s+\d{3}\b|Lỗi gốc từ Google:|Đã thử \d+ Key/i.test(raw) ||
      (errorCode && errorCode.startsWith('GEMINI_')))
  ) {
    return {
      status: Number.isFinite(status) ? status : 500,
      code: errorCode || 'GEMINI_ERROR',
      message: raw,
    };
  }

  const detail = extractGoogleErrorDetail(error);
  const effectiveStatus = Number.isFinite(detail.httpStatus)
    ? detail.httpStatus
    : Number.isFinite(status)
    ? status
    : NaN;

  const appendGoogleOrigin = (summary: string): string => {
    if (!detail.displayText) return summary;
    if (summary.includes(detail.displayText)) return summary;
    return `${summary} (Lỗi gốc từ Google: ${detail.displayText})`;
  };

  if (isAuthErrorMessage(raw, error)) {
    return {
      status: effectiveStatus === 403 ? 403 : 401,
      code: 'GEMINI_AUTH_ERROR',
      message: appendGoogleOrigin(
        'Google Gemini API Key không hợp lệ, chưa bật Gemini API hoặc bị từ chối quyền truy cập.'
      ),
    };
  }

  if (
    isZeroLimitQuotaErrorMessage(raw) &&
    !/high demand|temporarily unavailable/i.test(detail.rawMessage)
  ) {
    return {
      status: Number.isFinite(effectiveStatus) ? effectiveStatus : 429,
      code: 'GEMINI_MODEL_QUOTA_ZERO',
      message: appendGoogleOrigin(
        'Google báo Key/Project này chưa được cấp hạn mức cho model đang gọi (limit: 0).'
      ),
    };
  }

  if (
    options?.allDailyExhausted ||
    errorCode === 'GEMINI_DAILY_QUOTA_EXHAUSTED' ||
    (isPerDayQuotaErrorMessage(raw) && !errorCode) ||
    raw.includes('hết hạn mức miễn phí trong ngày của Google')
  ) {
    return {
      status: 429,
      code: 'GEMINI_DAILY_QUOTA_EXHAUSTED',
      message: appendGoogleOrigin(GEMINI_DAILY_QUOTA_EXHAUSTED_MESSAGE),
    };
  }

  if (isTimeoutErrorMessage(raw) || effectiveStatus === 504) {
    return {
      status: 504,
      code: 'GEMINI_TIMEOUT',
      message: appendGoogleOrigin(
        'Yêu cầu xử lý tới Google Gemini vượt quá thời gian chờ. Vui lòng thử lại hoặc chia nhỏ dữ liệu.'
      ),
    };
  }

  if (effectiveStatus === 503 || /\bunavailable\b|overloaded|high demand/i.test(detail.rawMessage || raw)) {
    return {
      status: Number.isFinite(effectiveStatus) ? effectiveStatus : 503,
      code: 'GEMINI_OVERLOADED',
      message: appendGoogleOrigin(
        'Máy chủ Google Gemini đang tạm quá tải trong giây lát. Hệ thống sẽ tự động thử lại hoặc bạn thử lại sau ít giây.'
      ),
    };
  }

  if (
    effectiveStatus === 429 ||
    isPerMinuteQuotaErrorMessage(raw) ||
    /resource_exhausted|rate limit|too many requests|quota/i.test(raw)
  ) {
    return {
      status: 429,
      code: 'GEMINI_RATE_LIMIT',
      message: appendGoogleOrigin(
        'Google Gemini API báo lỗi giới hạn lượt gọi / quota (HTTP 429).'
      ),
    };
  }

  if (isModelNotFoundOrDeprecatedError(raw, error)) {
    return {
      status: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      message: appendGoogleOrigin(
        'Model Gemini yêu cầu không tìm thấy hoặc không hỗ trợ trên API Key này.'
      ),
    };
  }

  if (effectiveStatus === 400 || /\b400\b|invalid_argument|invalid argument/i.test(raw)) {
    return {
      status: 400,
      code: 'GEMINI_BAD_REQUEST',
      message: appendGoogleOrigin(
        'Yêu cầu gửi lên Google Gemini không hợp lệ (HTTP 400).'
      ),
    };
  }

  if (detail.displayText) {
    const baseMsg = options?.fallbackMessage
      ? `${options.fallbackMessage} (${detail.displayText})`
      : detail.displayText;
    return {
      status: Number.isFinite(effectiveStatus) ? effectiveStatus : 500,
      code: errorCode || 'GEMINI_ERROR',
      message: baseMsg,
    };
  }

  return {
    status: Number.isFinite(effectiveStatus) ? effectiveStatus : 500,
    code: errorCode || 'GEMINI_ERROR',
    message:
      options?.fallbackMessage ||
      'Hệ thống AI tạm thời gặp sự cố kết nối tới Google Gemini. Vui lòng thử lại sau ít giây.',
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
