import React from 'react';
import { GameHomeworkPlayer } from '@/components/GameHomeworkPlayer';

export const dynamic = 'force-dynamic';

export default function PlayHomeworkGamePage({
  params,
}: {
  params: { code: string };
}) {
  return <GameHomeworkPlayer code={decodeURIComponent(params.code || '')} />;
}
