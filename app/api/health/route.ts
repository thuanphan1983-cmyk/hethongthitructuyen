import { NextResponse } from 'next/server';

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

  return NextResponse.json({
    supabaseConfigured,
    geminiConfigured,
    environment: process.env.VERCEL ? 'vercel' : 'local',
  });
}
