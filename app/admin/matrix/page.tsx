'use client';

import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Matrix7991Workspace } from '@/components/Matrix7991Workspace';

export default function Matrix7991Page() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50/50">
      <Navbar />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        <Matrix7991Workspace />
      </main>
    </div>
  );
}
