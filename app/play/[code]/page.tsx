import React from 'react';
import { GameHomeworkPlayer } from '@/components/GameHomeworkPlayer';

export const dynamic = 'force-dynamic';

export default function PlayHomeworkGamePage({
  params,
  searchParams,
}: {
  params: { code: string };
  searchParams?: { p?: string | string[] };
}) {
  const rawPass = Array.isArray(searchParams?.p) ? searchParams?.p[0] : searchParams?.p;
  const initialPassCode = rawPass ? decodeURIComponent(String(rawPass)).trim().toUpperCase() : '';
  return (
    <GameHomeworkPlayer
      code={decodeURIComponent(params.code || '')}
      initialPassCode={initialPassCode}
    />
  );
}
