'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';

export const GEMINI_GUIDE_STEPS = [
  {
    step: 1,
    text: (
      <>
        Bấm vào nút <strong>&ldquo;Mở Google AI Studio&rdquo;</strong> bên dưới và đăng nhập bằng tài khoản <strong>Gmail cá nhân</strong> của thầy/cô.
      </>
    ),
  },
  {
    step: 2,
    text: (
      <>
        Bấm nút màu xanh <strong>&ldquo;Create API key&rdquo;</strong> (Tạo khóa API) ở góc trên bên phải màn hình.
      </>
    ),
  },
  {
    step: 3,
    text: (
      <>
        Chọn dự án mặc định (hoặc bấm <strong>&ldquo;Create API key in new project&rdquo;</strong>), sau đó bấm nút <strong>Copy</strong> (Sao chép) đoạn mã bắt đầu bằng chữ{' '}
        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 border border-indigo-200">
          AIzaSy...
        </code>{' '}
        hoặc{' '}
        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 border border-indigo-200">
          AQ....
        </code>
        .
      </>
    ),
  },
  {
    step: 4,
    text: (
      <>
        Quay lại trang web này, dán đoạn mã vừa sao chép vào ô nhập API Key là dùng được ngay (<em>hoàn toàn miễn phí, không cần thẻ ngân hàng</em>).
      </>
    ),
  },
];

interface GeminiKeyGuideProps {
  footerAction?: React.ReactNode;
}

export function GeminiKeyGuide({ footerAction }: GeminiKeyGuideProps) {
  return (
    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-indigo-950">
          Hướng dẫn 4 bước lấy Gemini API Key miễn phí (1 phút)
        </h3>
        <p className="text-[11px] text-indigo-800 mt-0.5">
          Dành cho giáo viên — chỉ cần tài khoản Gmail thông thường, không cần thẻ ngân hàng.
        </p>
      </div>

      <ol className="space-y-2.5">
        {GEMINI_GUIDE_STEPS.map((item) => (
          <li
            key={item.step}
            className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-white/90 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white mt-0.5">
              Bước {item.step}
            </span>
            <div className="flex-1 pt-0.5">{item.text}</div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <a
          href="https://aistudio.google.com/app/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors"
        >
          <ExternalLink className="h-4 w-4" />
          <span>Mở Google AI Studio</span>
        </a>
        {footerAction}
      </div>
    </div>
  );
}
