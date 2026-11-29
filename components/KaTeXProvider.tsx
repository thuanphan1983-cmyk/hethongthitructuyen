'use client';

import React from 'react';
import 'katex/dist/katex.min.css';

export function KaTeXProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
