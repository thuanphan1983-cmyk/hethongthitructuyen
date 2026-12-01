'use client';

import React from 'react';
import { Navbar } from '@/components/Navbar';
import { ExamBank } from '@/components/ExamBank';

export default function ExamBankPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <ExamBank />
      </main>
    </div>
  );
}
