'use client';

import React from 'react';
import { Navbar } from '@/components/Navbar';
import { TeacherManager } from '@/components/TeacherManager';

export default function TeachersAdminPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <TeacherManager />
      </main>
    </div>
  );
}
