'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, ArrowRight, FileText } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useSupabase } from '@/components/SupabaseProvider';
import type { ExamRecord } from '@/lib/types';

export default function ResultsIndexPage() {
  const { supabase } = useSupabase();
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from('exams')
        .select('*')
        .order('created_at', { ascending: false });
      setExams((data || []) as ExamRecord[]);
      setLoading(false);
    };
    load();
  }, [supabase]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Thống kê Kết quả &amp; Chấm bài Tự luận
          </h1>
          <p className="text-sm text-slate-600">
            Chọn một đề thi để xem bảng điểm chi tiết, đối chiếu ảnh viết tay với nhận xét AI và xuất Excel.
          </p>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Đang tải danh sách đề thi...
          </div>
        ) : exams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
            <FileText className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700">Chưa có đề thi nào.</p>
            <Link
              href="/admin/exams/create"
              className="inline-block text-xs font-semibold text-blue-600 hover:underline"
            >
              Tạo đề thi đầu tiên &rarr;
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {exams.map((exam) => (
              <Link
                key={exam.id}
                href={`/admin/results/${exam.id}`}
                className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                      <BarChart3 className="h-3.5 w-3.5" />
                      {exam.total_points} đ
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(exam.created_at).toLocaleDateString('vi-VN')}
                    </span>
                  </div>
                  <h2 className="font-bold text-slate-900 group-hover:text-blue-700">
                    {exam.title}
                  </h2>
                  {exam.description && (
                    <p className="text-xs text-slate-500 line-clamp-2">{exam.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-end text-xs font-semibold text-blue-600">
                  <span>Xem bảng điểm</span>
                  <ArrowRight className="h-3.5 w-3.5 ml-1" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
