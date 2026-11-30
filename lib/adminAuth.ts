export const ADMIN_COOKIE_NAME = 'thuanphan_admin_session';
const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export function getAdminPassword(): string {
  const configured = process.env.ADMIN_PASSWORD;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  return 'thuanphan1983';
}

function getSigningSecret(): string {
  const pwd = getAdminPassword();
  const projectSalt = process.env.VERCEL_PROJECT_ID || 'exam_system_local';
  return `thuanphan_admin_hmac_v1::${pwd}::${projectSalt}`;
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

export async function createAdminSessionToken(
  ttlSeconds = DEFAULT_SESSION_TTL_SECONDS
): Promise<string> {
  const encoder = new TextEncoder();
  const payload = {
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyAdminSessionToken(
  token: string | undefined | null
): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes) return false;

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey();
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64))
    );
    if (!constantTimeEqualBytes(sigBytes, expectedSig)) {
      return false;
    }

    const payloadBytes = base64UrlToBytes(payloadB64);
    if (!payloadBytes) return false;
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      role?: string;
      exp?: number;
    };
    return (
      payload.role === 'admin' &&
      typeof payload.exp === 'number' &&
      payload.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}
