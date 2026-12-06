'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Gamepad2 } from 'lucide-react';

export default function PlayLookupPage() {
  const router = useRouter();
  const [code, setCode] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    router.push(`/play/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-amber-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-md space-y-5 text-center"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow">
          <Gamepad2 className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-xl font-black text-slate-900">Tham gia Trò chơi Ôn tập</h1>
          <p className="mt-1 text-sm text-slate-600">
            Nhập mã trò chơi do thầy/cô cung cấp để làm bài tập tương tác tại nhà.
          </p>
        </div>
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Nhập mã (VD: TO9A4K)"
          className="w-full rounded-2xl border-2 border-slate-300 px-4 py-3 text-center font-mono text-lg font-black tracking-widest uppercase focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!code.trim()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow hover:bg-blue-700 disabled:opacity-50"
        >
          <span>Vào trò chơi</span>
          <ArrowRight className="h-4 w-4" />
        </button>
        <div className="pt-2">
          <Link href="/login" className="text-xs font-semibold text-slate-500 hover:text-blue-600">
            Giáo viên đăng nhập hệ thống &rarr;
          </Link>
        </div>
      </form>
    </div>
  );
}
