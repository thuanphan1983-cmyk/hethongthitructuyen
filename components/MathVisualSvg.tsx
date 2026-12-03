'use client';

import React, { useMemo } from 'react';
import {
  renderFunctionGraphSvg,
  renderVariationTableSvg,
} from '@/lib/mathSvgRenderer';
import type { FunctionGraphData, VariationTableData } from '@/lib/types';

interface VariationTableSVGProps {
  data: VariationTableData;
  className?: string;
}

export function VariationTableSVG({ data, className = '' }: VariationTableSVGProps) {
  const svgMarkup = useMemo(() => renderVariationTableSvg(data), [data]);

  if (!svgMarkup) return null;

  return (
    <div
      className={`question-figure-svg question-figure-svg--variation w-full max-w-[560px] mx-auto overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}

interface FunctionGraphSVGProps {
  data: FunctionGraphData;
  className?: string;
}

export function FunctionGraphSVG({ data, className = '' }: FunctionGraphSVGProps) {
  const svgMarkup = useMemo(() => renderFunctionGraphSvg(data), [data]);

  if (!svgMarkup) return null;

  return (
    <div
      className={`question-figure-svg question-figure-svg--graph w-[300px] max-w-full mx-auto overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
