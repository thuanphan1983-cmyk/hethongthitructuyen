'use client';

import React, { Suspense } from 'react';
import { Navbar } from '@/components/Navbar';
import { ExamAssign } from '@/components/ExamAssign';

export default function AssignExamPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Giao đề &amp; Cấu hình Phòng thi
          </h1>
          <p className="text-sm text-slate-600">
            Chọn đề thi giao cho một hoặc nhiều lớp, thiết lập thời gian mở/đóng đề và tùy chọn trộn câu hỏi/đáp án.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Đang tải dữ liệu giao đề...
            </div>
          }
        >
          <ExamAssign />
        </Suspense>
      </main>
    </div>
  );
}
