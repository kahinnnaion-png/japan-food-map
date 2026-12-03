import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: '東京搵食圖鑑｜Threads 熱門美食 × Tabelog 評分對照 × 免費東京地圖',
  description:
    '精選 Threads 爆紅東京美食貼文，結合 Tabelog 日本評分與 Google Maps 口碑對照、AI 排隊攻略、實時東京營業狀態，一鍵跳去 Google Maps 導航並建立個人東京食單。',
  openGraph: {
    title: '東京搵食圖鑑｜Threads 熱門美食地圖',
    description: 'Threads 熱門東京美食 × Tabelog 評分對照 × 一鍵 Google Maps 導航',
    type: 'website',
    locale: 'zh_HK'
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant-HK" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
