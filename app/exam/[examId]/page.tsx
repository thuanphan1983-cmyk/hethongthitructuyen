import React from 'react';
import Link from 'next/link';
import { Calculator } from 'lucide-react';
import { ExamRoom } from '@/components/ExamRoom';

interface StudentExamPageProps {
  params: {
    examId: string;
  };
}

export default function StudentExamPage({ params }: StudentExamPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                Kiểm tra &amp; Chấm tự luận AI
              </p>
              <p className="text-[11px] font-medium text-blue-600">Thầy Thuấn Phan</p>
            </div>
          </Link>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            Phòng thi Học sinh
          </span>
        </div>
      </header>

      <main className="flex-1">
        <ExamRoom examId={params.examId} />
      </main>
    </div>
  );
}
