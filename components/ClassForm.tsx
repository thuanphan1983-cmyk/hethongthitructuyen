'use client';

import React, { useState } from 'react';
import { Plus, Loader2 } from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import { createClass } from '@/lib/db';
import { resolveClassSchoolYear } from '@/lib/classAnalytics';
import type { ClassRecord } from '@/lib/types';

interface ClassFormProps {
  onCreated: (created: ClassRecord) => void;
}

export function ClassForm({ onCreated }: ClassFormProps) {
  const { db } = useSupabase();
  const [name, setName] = useState('');
  const [schoolYear, setSchoolYear] = useState(() => resolveClassSchoolYear(null));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên lớp (ví dụ: 11A2, 12A10).');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const created = await createClass(db, trimmed, schoolYear.trim() || null);
      onCreated(created);
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo lớp mới.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      <label className="block text-sm font-medium text-slate-700">
        Tạo lớp học mới
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tên lớp (VD: 12A10)"
          className="flex-1 min-w-[130px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <input
          type="text"
          value={schoolYear}
          onChange={(e) => setSchoolYear(e.target.value)}
          placeholder="Năm học (2025-2026)"
          title="Năm học"
          className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          <span>Thêm lớp</span>
        </button>
      </div>
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </form>
  );
}
