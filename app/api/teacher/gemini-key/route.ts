import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/lib/adminAuth';
import {
  isAuthErrorMessage,
  isPerDayQuotaErrorMessage,
  isZeroLimitQuotaErrorMessage,
} from '@/lib/geminiError';
import {
  clearDiscoveredModelsCache,
} from '@/lib/geminiModels';
import {
  MAX_TEACHER_GEMINI_KEYS,
  buildTeacherKeySummaries,
  clearKeyCooldown,
  getKeyIdentifier,
  markKeyCooldown,
  maskGeminiApiKey,
  normalizeGeminiApiKeysList,
} from '@/lib/geminiKeyPool';
import {
  GEMINI_KEY_FORMAT_ERROR,
  classifyGeminiKeyTestError,
  isValidGeminiKeyFormat,
  probeGeminiKeyHealth,
  verifyGeminiKeyWithFlashLite,
} from '@/lib/geminiKeyVerify';
import { isNeonConfigured } from '@/lib/neon';
import {
  getTeacherGeminiKeysNeon,
  updateTeacherGeminiKeysNeon,
} from '@/lib/neonDb';

export const maxDuration = 30;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập giáo viên.' }, { status: 401 });
  }

  const serverGeminiConfigured = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim() &&
      !process.env.GEMINI_API_KEY.includes('your-gemini-api-key')
  );

  if (!isNeonConfigured()) {
    return NextResponse.json({
      hasGeminiKey: false,
      maskedKey: null,
      keysCount: 0,
      maskedKeys: [],
      keys: [],
      allowSystemKeyFallback: false,
      serverGeminiConfigured,
    });
  }

  try {
    const info = await getTeacherGeminiKeysNeon(session.teacherId);
    const keys = buildTeacherKeySummaries(info.apiKeys);
    const maskedKeys = keys.map((k) => k.maskedKey);
    return NextResponse.json({
      hasGeminiKey: keys.length > 0,
      maskedKey: maskedKeys[0] || null,
      keysCount: keys.length,
      maskedKeys,
      keys,
      allowSystemKeyFallback: info.allowSystemKeyFallback,
      serverGeminiConfigured,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lỗi đọc cấu hình API Key.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json(
      { error: 'Vui lòng đăng nhập Giáo viên trước khi lưu API Key.' },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      apiKey?: string;
      apiKeys?: string[];
      mode?: 'append' | 'replace';
    };

    const rawCandidates: string[] = [];
    if (Array.isArray(body.apiKeys)) {
      body.apiKeys.forEach((item) => {
        if (typeof item === 'string' && item.trim()) rawCandidates.push(item.trim());
      });
    }
    if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      rawCandidates.push(body.apiKey.trim());
    }

    const incomingKeys = normalizeGeminiApiKeysList(rawCandidates, MAX_TEACHER_GEMINI_KEYS);
    if (incomingKeys.length === 0) {
      return NextResponse.json(
        {
          error: 'Vui lòng dán ít nhất 1 mã Google Gemini API Key (bắt đầu bằng AIzaSy... hoặc AQ....).',
        },
        { status: 400 }
      );
    }

    for (let idx = 0; idx < incomingKeys.length; idx += 1) {
      if (!isValidGeminiKeyFormat(incomingKeys[idx])) {
        const prefixLabel = incomingKeys.length > 1 ? `Key #${idx + 1}: ` : '';
        return NextResponse.json(
          { error: `${prefixLabel}${GEMINI_KEY_FORMAT_ERROR}` },
          { status: 400 }
        );
      }
    }

    const existingInfo = isNeonConfigured()
      ? await getTeacherGeminiKeysNeon(session.teacherId).catch(() => ({
          apiKeys: [] as string[],
          allowSystemKeyFallback: false,
          isActive: true,
        }))
      : { apiKeys: [] as string[], allowSystemKeyFallback: false, isActive: true };

    const mode = body.mode === 'replace' ? 'replace' : 'append';
    const existingKeys = mode === 'replace' ? [] : existingInfo.apiKeys;

    const mergedUnique = normalizeGeminiApiKeysList(
      [...existingKeys, ...incomingKeys],
      MAX_TEACHER_GEMINI_KEYS + 20
    );

    if (mergedUnique.length > MAX_TEACHER_GEMINI_KEYS) {
      return NextResponse.json(
        {
          error: `Mỗi tài khoản lưu tối đa ${MAX_TEACHER_GEMINI_KEYS} Google Gemini API Key. Vui lòng xóa bớt key cũ trước khi thêm key mới.`,
        },
        { status: 400 }
      );
    }

    // Xác thực thực tế từng key mới nhập với gemini-2.5-flash / gemini-2.5-flash-lite trước khi lưu vào CSDL
    for (let idx = 0; idx < incomingKeys.length; idx += 1) {
      const candidateKey = incomingKeys[idx];
      try {
        await verifyGeminiKeyWithFlashLite(candidateKey);
        clearKeyCooldown(candidateKey);
        clearDiscoveredModelsCache(candidateKey);
      } catch (testErr) {
        const prefixLabel =
          incomingKeys.length > 1
            ? `Key #${idx + 1} (${maskGeminiApiKey(candidateKey) || '•••'}): `
            : '';
        return NextResponse.json(
          { error: `${prefixLabel}${classifyGeminiKeyTestError(testErr)}` },
          { status: 400 }
        );
      }
    }

    if (!isNeonConfigured()) {
      const keys = buildTeacherKeySummaries(mergedUnique);
      return NextResponse.json({
        success: true,
        hasGeminiKey: keys.length > 0,
        maskedKey: keys[0]?.maskedKey || null,
        keysCount: keys.length,
        maskedKeys: keys.map((k) => k.maskedKey),
        keys,
        persistedToDb: false,
      });
    }

    const saved = await updateTeacherGeminiKeysNeon(session.teacherId, mergedUnique);
    const keys = buildTeacherKeySummaries(saved.apiKeys);
    return NextResponse.json({
      success: true,
      hasGeminiKey: saved.hasGeminiKey,
      maskedKey: saved.maskedKey,
      keysCount: keys.length,
      maskedKeys: saved.maskedKeys,
      keys,
      persistedToDb: true,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể kiểm tra & lưu API Key.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json({ error: 'Chưa đăng nhập giáo viên.' }, { status: 401 });
  }

  try {
    const queryKeyId = request.nextUrl.searchParams.get('keyId')?.trim() || '';
    const queryIndexRaw = request.nextUrl.searchParams.get('index');
    const body = (await request.json().catch(() => ({}))) as {
      keyId?: string;
      index?: number;
    };

    const targetKeyId = queryKeyId || (typeof body.keyId === 'string' ? body.keyId.trim() : '');
    const rawIdx =
      queryIndexRaw !== null ? Number(queryIndexRaw) : typeof body.index === 'number' ? body.index : NaN;

    if (!isNeonConfigured()) {
      return NextResponse.json({
        success: true,
        hasGeminiKey: false,
        maskedKey: null,
        keysCount: 0,
        maskedKeys: [],
        keys: [],
      });
    }

    const existing = await getTeacherGeminiKeysNeon(session.teacherId);
    let nextKeys: string[] = [];

    if (targetKeyId) {
      nextKeys = existing.apiKeys.filter((k) => {
        if (getKeyIdentifier(k) === targetKeyId) {
          clearKeyCooldown(k);
          return false;
        }
        return true;
      });
    } else if (Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < existing.apiKeys.length) {
      const removed = existing.apiKeys[rawIdx];
      if (removed) clearKeyCooldown(removed);
      nextKeys = existing.apiKeys.filter((_, idx) => idx !== rawIdx);
    } else {
      existing.apiKeys.forEach((k) => clearKeyCooldown(k));
      nextKeys = [];
    }

    const saved = await updateTeacherGeminiKeysNeon(session.teacherId, nextKeys);
    const keys = buildTeacherKeySummaries(saved.apiKeys);
    return NextResponse.json({
      success: true,
      hasGeminiKey: saved.hasGeminiKey,
      maskedKey: saved.maskedKey,
      keysCount: keys.length,
      maskedKeys: saved.maskedKeys,
      keys,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể xóa API Key.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const session = await getAdminSessionFromToken(token);
  if (!session) {
    return NextResponse.json(
      { error: 'Vui lòng đăng nhập Giáo viên để kiểm tra API Key.' },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      fallbackKeys?: string[];
    };

    const dbKeys = isNeonConfigured()
      ? (await getTeacherGeminiKeysNeon(session.teacherId).catch(() => ({ apiKeys: [] as string[] })))
          .apiKeys
      : [];

    const fallbackList = Array.isArray(body.fallbackKeys) ? body.fallbackKeys : [];
    const targetKeys = normalizeGeminiApiKeysList(
      dbKeys.length > 0 ? dbKeys : fallbackList,
      MAX_TEACHER_GEMINI_KEYS
    );

    if (targetKeys.length === 0) {
      return NextResponse.json(
        { error: 'Chưa có API Key nào được lưu trong tài khoản để kiểm tra.' },
        { status: 400 }
      );
    }

    const results = await Promise.all(
      targetKeys.map(async (key, idx) => {
        const probe = await probeGeminiKeyHealth(key);
        if (probe.ok) {
          clearKeyCooldown(key);
          clearDiscoveredModelsCache(key);
        } else if (isAuthErrorMessage(probe.rawMessage, { status: probe.httpStatus })) {
          markKeyCooldown(key, 'auth', Date.now(), probe.rawMessage);
        } else if (
          !isZeroLimitQuotaErrorMessage(probe.rawMessage) &&
          isPerDayQuotaErrorMessage(probe.rawMessage)
        ) {
          markKeyCooldown(key, 'per_day', Date.now(), probe.rawMessage);
        } else {
          // Xóa khóa cooldown cũ bị kẹt sai nếu lỗi thực tế là limit: 0 / RPM / overload / 404
          clearKeyCooldown(key);
        }

        return {
          index: idx,
          id: getKeyIdentifier(key),
          maskedKey: maskGeminiApiKey(key) || '••••••',
          ...probe,
        };
      })
    );

    const okCount = results.filter((r) => r.ok).length;
    const keys = buildTeacherKeySummaries(targetKeys);

    return NextResponse.json({
      success: true,
      totalCount: results.length,
      okCount,
      results,
      keys,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không thể kiểm tra danh sách API Key.' },
      { status: 500 }
    );
  }
}
