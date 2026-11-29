'use client';

import React, { useState } from 'react';
import { Plus, Loader2 } from 'lucide-react';
import { useSupabase } from './SupabaseProvider';
import type { ClassRecord } from '@/lib/types';

interface ClassFormProps {
  onCreated: (created: ClassRecord) => void;
}

export function ClassForm({ onCreated }: ClassFormProps) {
  const { supabase } = useSupabase();
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên lớp (ví dụ: 11A2, 12A10).');
      return;
    }
    if (!supabase) {
      setError('Chưa kết nối được Supabase. Kiểm tra .env.local.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const { data, error: dbError } = await supabase
        .from('classes')
        .insert({ name: trimmed })
        .select('*')
        .single();

      if (dbError) {
        if (dbError.code === '23505') {
          throw new Error(`Lớp "${trimmed}" đã tồn tại.`);
        }
        throw new Error(dbError.message);
      }

      if (data) {
        onCreated(data as ClassRecord);
        setName('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo lớp mới.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="block text-sm font-medium text-slate-700">
        Tạo lớp học mới
      </label>
      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="VD: 11A2, 12A10, 12A14..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
