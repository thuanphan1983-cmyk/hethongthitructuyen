import './globals.css';
import { Inter } from 'next/font/google';
import { Provider as SupabaseProvider } from '@/components/SupabaseProvider';
import { KaTeXProvider } from '@/components/KaTeXProvider';
import { isNeonConfigured } from '@/lib/neon';

const inter = Inter({ subsets: ['latin', 'vietnamese'] });

export const metadata = {
  title: 'Hệ thống Kiểm tra & Chấm tự luận AI - Thầy Thuấn Phan',
  description:
    'Ứng dụng web kiểm tra trực tuyến môn Toán tích hợp bóc tách đề và chấm bài tự luận viết tay bằng Gemini AI.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const neonReady = isNeonConfigured();
  const blobReady = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  return (
    <html lang="vi" className={inter.className}>
      <body className="bg-slate-50 text-slate-900 min-h-screen">
        <SupabaseProvider
          initialNeonConfigured={neonReady}
          initialBlobConfigured={blobReady}
        >
          <KaTeXProvider>{children}</KaTeXProvider>
        </SupabaseProvider>
      </body>
    </html>
  );
}
