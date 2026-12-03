'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ResultsTable } from '@/components/ResultsTable';

interface ExamResultsPageProps {
  params: {
    examId: string;
  };
}

export default function ExamResultsPage({ params }: ExamResultsPageProps) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-4">
        <Link
          href="/admin/results"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Tất cả đề thi</span>
        </Link>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              Đang tải bảng điểm &amp; bài nộp...
            </div>
          }
        >
          <ResultsTable examId={params.examId} />
        </Suspense>
      </main>
    </div>
  );
}
