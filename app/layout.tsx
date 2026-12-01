import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Provider as SupabaseProvider } from '@/components/SupabaseProvider';
import { KaTeXProvider } from '@/components/KaTeXProvider';
import { isNeonConfigured } from '@/lib/neon';

const inter = Inter({ subsets: ['latin', 'vietnamese'] });

const DEFAULT_TITLE = 'Phòng thi trực tuyến-thầy Thuấn Phan';

export const metadata: Metadata = {
  title: DEFAULT_TITLE,
  description: '',
  openGraph: {
    title: DEFAULT_TITLE,
    description: '',
    type: 'website',
    locale: 'vi_VN',
  },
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
