'use client';

import React, { useMemo, useState } from 'react';

interface QuestionFigureProps {
  figureUrl?: string | null;
  figureSvg?: string | null;
  alt?: string;
  className?: string;
}

/**
 * Làm sạch SVG cũ (nếu có từ đề đã lưu trước đó) trước khi render innerHTML nhằm chống XSS
 * và chuẩn hóa viewBox để co giãn vừa khung câu hỏi.
 */
export function sanitizeClientSvg(rawSvg?: string | null): string | null {
  if (!rawSvg || typeof rawSvg !== 'string') return null;
  const trimmed = rawSvg
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = trimmed.match(/<svg\b[\s\S]*<\/svg>/i);
  if (!match) return null;

  let cleaned = match[0]
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '');

  const openTagMatch = cleaned.match(/^<svg\b[^>]*>/i);
  if (openTagMatch && !/\bviewBox\s*=/i.test(openTagMatch[0])) {
    const widthMatch = openTagMatch[0].match(/\bwidth\s*=\s*['"]?(\d+(?:\.\d+)?)/i);
    const heightMatch = openTagMatch[0].match(/\bheight\s*=\s*['"]?(\d+(?:\.\d+)?)/i);
    const w = widthMatch ? widthMatch[1] : '420';
    const h = heightMatch ? heightMatch[1] : '260';
    cleaned = cleaned.replace(/^<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
  }

  return cleaned;
}

export function QuestionFigure({
  figureUrl,
  figureSvg,
  alt = 'Hình vẽ minh họa câu hỏi',
  className = '',
}: QuestionFigureProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const safeSvg = useMemo(() => sanitizeClientSvg(figureSvg), [figureSvg]);
  const normalizedUrl = (figureUrl || '').trim();
  const showImage = Boolean(normalizedUrl) && !imgFailed;

  if (!showImage && !safeSvg) {
    return null;
  }

  return (
    <div
      className={`my-3 flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white p-3 ${className}`}
    >
      {showImage ? (
        <img
          src={normalizedUrl}
          alt={alt}
          onError={() => setImgFailed(true)}
          style={{ maxWidth: '100%', height: 'auto', objectFit: 'contain' }}
          className="mx-auto block max-h-[380px] rounded-md bg-white"
        />
      ) : (
        <div
          className="w-full overflow-x-auto [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-h-[340px] [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: safeSvg! }}
        />
      )}
    </div>
  );
}
