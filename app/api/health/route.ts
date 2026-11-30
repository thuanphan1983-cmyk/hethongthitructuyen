import { NextResponse } from 'next/server';
import { checkNeonHealth } from '@/lib/neon';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const geminiApiKey = process.env.GEMINI_API_KEY || '';

  const supabaseConfigured = Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project-id') &&
      !supabaseAnonKey.includes('your-supabase-anon-key')
  );

  const geminiConfigured = Boolean(
    geminiApiKey && !geminiApiKey.includes('your-gemini-api-key')
  );

  const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const neonHealth = await checkNeonHealth();

  const databaseConfigured = neonHealth.configured || supabaseConfigured;
  const databaseConnected =
    (neonHealth.configured && neonHealth.connected && neonHealth.tablesReady) ||
    supabaseConfigured;
  const databaseProvider = neonHealth.configured
    ? 'neon'
    : supabaseConfigured
    ? 'supabase'
    : 'local';

  return NextResponse.json({
    databaseConfigured,
    databaseConnected,
    databaseProvider,
    neonConfigured: neonHealth.configured,
    neonConnected: neonHealth.connected,
    tablesReady: neonHealth.tablesReady,
    blobConfigured,
    supabaseConfigured,
    geminiConfigured,
    environment: process.env.VERCEL ? 'vercel' : 'local',
    ...(neonHealth.error ? { databaseError: neonHealth.error } : {}),
  });
}
