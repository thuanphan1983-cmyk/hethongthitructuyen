import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const nowMs = Date.now();
  return NextResponse.json(
    {
      serverNow: new Date(nowMs).toISOString(),
      serverMs: nowMs,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
