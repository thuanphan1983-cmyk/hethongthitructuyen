import { isAdminRole, type TeacherRole, type TeacherSession } from './types';

export const ROOT_TEACHER_ID = 'admin_thuan';
export const ROOT_TEACHER_USERNAME = 'thuanphan';
export const ROOT_TEACHER_FULLNAME = 'Quản trị viên';

export const ADMIN_COOKIE_NAME = 'thuanphan_admin_session';
const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export function getAdminPassword(): string {
  const configured = process.env.ADMIN_PASSWORD;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  return 'Thuan@1983';
}

function getSigningSecret(): string {
  const pwd = getAdminPassword();
  const projectSalt = process.env.VERCEL_PROJECT_ID || 'exam_system_local';
  return `thuanphan_admin_hmac_v2::${pwd}::${projectSalt}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') +
      '='.repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function importHmacKey(): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(getSigningSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

export function verifyAdminPassword(input: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(input.trim());
  const b = encoder.encode(getAdminPassword());
  return constantTimeEqualBytes(a, b);
}

export async function createTeacherSessionToken(
  session: {
    teacherId: string;
    username: string;
    fullName: string;
    role: TeacherRole;
  },
  ttlSeconds = DEFAULT_SESSION_TTL_SECONDS
): Promise<string> {
  const encoder = new TextEncoder();
  const payload: TeacherSession = {
    teacherId: session.teacherId,
    username: session.username,
    fullName: session.fullName,
    role: session.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function createAdminSessionToken(
  ttlSeconds = DEFAULT_SESSION_TTL_SECONDS
): Promise<string> {
  return createTeacherSessionToken(
    {
      teacherId: ROOT_TEACHER_ID,
      username: ROOT_TEACHER_USERNAME,
      fullName: ROOT_TEACHER_FULLNAME,
      role: 'admin',
    },
    ttlSeconds
  );
}

export async function getAdminSessionFromToken(
  token: string | undefined | null
): Promise<TeacherSession | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes) return null;

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey();
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64))
    );
    if (!constantTimeEqualBytes(sigBytes, expectedSig)) {
      return null;
    }

    const payloadBytes = base64UrlToBytes(payloadB64);
    if (!payloadBytes) return null;
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<TeacherSession>;
    if (
      typeof payload.teacherId !== 'string' ||
      !payload.teacherId.trim() ||
      (!isAdminRole(payload.role) && payload.role !== 'teacher') ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return {
      teacherId: payload.teacherId.trim(),
      username: typeof payload.username === 'string' ? payload.username : payload.teacherId,
      fullName: typeof payload.fullName === 'string' ? payload.fullName : 'Giáo viên',
      role: payload.role as TeacherRole,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export async function verifyAdminSessionToken(
  token: string | undefined | null
): Promise<boolean> {
  const session = await getAdminSessionFromToken(token);
  return session !== null;
}
