import { NextRequest } from 'next/server';
import { handleSolveHsgQuestionRequest } from '@/lib/hsgSolveRouteHandler';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleSolveHsgQuestionRequest(request);
}
