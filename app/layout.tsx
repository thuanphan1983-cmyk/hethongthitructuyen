import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Provider as SupabaseProvider } from '@/components/SupabaseProvider';
import { KaTeXProvider } from '@/components/KaTeXProvider';
import { isNeonConfigured } from '@/lib/neon';

const inter = Inter({ subsets: ['latin', 'vietnamese'] });

const DEFAULT_TITLE = 'Tạo đề - Kiểm tra - Chấm tự luận';

export const metadata: Metadata = {
  title: DEFAULT_TITLE,
  description: '',
  openGraph: {
    title: DEFAULT_TITLE,
    description: '',
    type: 'website',
    locale: 'vi_VN',
  },
  twitter: {
    card: 'summary',
    title: DEFAULT_TITLE,
    description: '',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const neonReady = isNeonConfigured();
  const blobReady = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  return (
    <html lang="vi" className={inter.className}>
      <body className="bg-slate-50 text-slate-900 min-h-screen flex flex-col">
        <SupabaseProvider
          initialNeonConfigured={neonReady}
          initialBlobConfigured={blobReady}
        >
          <KaTeXProvider>
            <div className="flex-1 flex flex-col">{children}</div>
          </KaTeXProvider>
        </SupabaseProvider>
        <footer className="border-t border-slate-200 bg-white/90 py-3.5 px-4 text-center text-xs font-medium text-slate-500">
          Tạo đề - Kiểm tra - Chấm tự luận
        </footer>
      </body>
    </html>
  );
}
