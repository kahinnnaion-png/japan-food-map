import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: '東京搵食圖鑑｜Threads 熱門美食 × Tabelog 評分對照 × Google Maps',
  description:
    '精選 Threads 爆紅東京美食貼文，接駁 Google Maps 實景地圖與東京鐵路圖層、Tabelog 日本評分對照、AI 排隊攻略與個人東京食單。',
  openGraph: {
    title: '東京搵食圖鑑｜Threads 熱門美食 × Google Maps',
    description: 'Threads 熱門東京美食 × Tabelog 評分對照 × Google Maps 互動地圖',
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
