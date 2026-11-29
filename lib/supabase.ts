import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL_STORAGE_KEY = 'thuanphan_supabase_url';
export const SUPABASE_ANON_STORAGE_KEY = 'thuanphan_supabase_anon_key';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function isValidValue(val: string | undefined | null, placeholder: string): boolean {
  return Boolean(val && val.trim() && !val.includes(placeholder));
}

export function getEnvSupabaseCredentials(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (
    isValidValue(url, 'your-project-id') &&
    isValidValue(anonKey, 'your-supabase-anon-key')
  ) {
    return { url: url!.trim(), anonKey: anonKey!.trim() };
  }
  return null;
}

export function getBrowserSavedSupabaseCredentials(): {
  url: string;
  anonKey: string;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = localStorage.getItem(SUPABASE_URL_STORAGE_KEY);
    const anonKey = localStorage.getItem(SUPABASE_ANON_STORAGE_KEY);
    if (
      isValidValue(url, 'your-project-id') &&
      isValidValue(anonKey, 'your-supabase-anon-key')
    ) {
      return { url: url!.trim(), anonKey: anonKey!.trim() };
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveSupabaseCredentials(override?: {
  url?: string;
  anonKey?: string;
}): { url: string; anonKey: string; source: 'env' | 'browser' | 'override' } | null {
  if (override?.url && override?.anonKey) {
    return {
      url: override.url.trim(),
      anonKey: override.anonKey.trim(),
      source: 'override',
    };
  }
  const envCreds = getEnvSupabaseCredentials();
  if (envCreds) {
    return { ...envCreds, source: 'env' };
  }
  const browserCreds = getBrowserSavedSupabaseCredentials();
  if (browserCreds) {
    return { ...browserCreds, source: 'browser' };
  }
  return null;
}

export function getSupabaseClient(override?: {
  url?: string;
  anonKey?: string;
}): SupabaseClient {
  const creds = resolveSupabaseCredentials(override);
  if (!creds) {
    throw new Error(
      'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }

  const signature = `${creds.url}::${creds.anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedSignature = signature;
  cachedClient = createClient(creds.url, creds.anonKey, {
    auth: {
      persistSession: false,
    },
  });

  return cachedClient;
}

export function saveBrowserSupabaseCredentials(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SUPABASE_URL_STORAGE_KEY, url.trim());
  localStorage.setItem(SUPABASE_ANON_STORAGE_KEY, anonKey.trim());
  cachedClient = null;
  cachedSignature = '';
}

export function clearBrowserSupabaseCredentials(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SUPABASE_URL_STORAGE_KEY);
  localStorage.removeItem(SUPABASE_ANON_STORAGE_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function isSupabaseConfigured(): boolean {
  return Boolean(resolveSupabaseCredentials());
}
