import React from 'react';
import type { Metadata } from 'next';
import { Calculator } from 'lucide-react';
import { ExamRoom } from '@/components/ExamRoom';
import { isNeonConfigured } from '@/lib/neon';
import { getExamRoomMetadataNeon } from '@/lib/neonDb';
import { getEnvSupabaseCredentials, getSupabaseClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

interface StudentExamPageProps {
  params: {
    examId: string;
  };
}

const FALLBACK_EXAM_TITLE = 'Phòng thi trực tuyến-thầy Thuấn Phan';
const EXAM_LINK_DESCRIPTION = 'Nhấn vào đường link để vào phòng làm bài.';

async function resolveExamTitle(examIdOrAssignId: string): Promise<string | null> {
  try {
    if (isNeonConfigured()) {
      const meta = await getExamRoomMetadataNeon(examIdOrAssignId);
      if (meta?.title) return meta.title;
    } else if (getEnvSupabaseCredentials()) {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data: assignRow } = await supabase
          .from('exam_assignments')
          .select('exam_id, exams(title)')
          .eq('id', examIdOrAssignId)
          .maybeSingle();
        const nestedExam = assignRow?.exams as { title?: string } | { title?: string }[] | null;
        const assignExamTitle = Array.isArray(nestedExam)
          ? nestedExam[0]?.title
          : nestedExam?.title;
        if (assignExamTitle) return assignExamTitle;

        const { data: examRow } = await supabase
          .from('exams')
          .select('title')
          .eq('id', examIdOrAssignId)
          .maybeSingle();
        if (examRow?.title) return String(examRow.title);
      }
    }
  } catch (err) {
    console.warn('Không lấy được tên đề thi cho metadata:', err);
  }
  return null;
}

export async function generateMetadata({
  params,
}: StudentExamPageProps): Promise<Metadata> {
  const resolvedTitle = (await resolveExamTitle(params.examId))?.trim();
  const title = resolvedTitle || FALLBACK_EXAM_TITLE;

  return {
    title,
    description: EXAM_LINK_DESCRIPTION,
    openGraph: {
      title,
      description: EXAM_LINK_DESCRIPTION,
      type: 'website',
      locale: 'vi_VN',
    },
    twitter: {
      card: 'summary',
      title,
      description: EXAM_LINK_DESCRIPTION,
    },
  };
}

export default function StudentExamPage({ params }: StudentExamPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                Kiểm tra &amp; Chấm tự luận AI
              </p>
              <p className="text-[11px] font-medium text-blue-600">Thầy Thuấn Phan</p>
            </div>
          </div>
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
