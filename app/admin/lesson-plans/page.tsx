import React from 'react';
import { Navbar } from '@/components/Navbar';
import { LessonPlanWorkspace } from '@/components/LessonPlanWorkspace';

export default function LessonPlansPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
        <LessonPlanWorkspace />
      </main>
    </div>
  );
}
