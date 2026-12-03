import { NextResponse } from 'next/server';
import { ingestSingleThreadsPost } from '@/lib/sync-pipeline';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      url?: string;
      text?: string;
      author?: string;
      tabelogRating?: number | string | null;
      tabelogUrl?: string;
    };

    const text = (body.text || '').trim();
    if (text.length < 8) {
      return NextResponse.json(
        { error: '請輸入至少 8 個字嘅 Threads 貼文內容，等 AI 可以準確抽出餐廳資料。' },
        { status: 400 }
      );
    }

    // Parse optional author from Threads URL if not explicitly provided
    let author = (body.author || '').trim();
    if (!author && body.url) {
      const m = body.url.match(/threads\.(?:net|com)\/(@[A-Za-z0-9._]+)/i);
      if (m) author = m[1];
    }

    let tabelogRatingOverride: number | null = null;
    if (body.tabelogRating !== undefined && body.tabelogRating !== null && body.tabelogRating !== '') {
      const parsed = Number(body.tabelogRating);
      if (!Number.isNaN(parsed) && parsed >= 2.5 && parsed <= 5.0) {
        tabelogRatingOverride = Number(parsed.toFixed(2));
      }
    }

    const result = await ingestSingleThreadsPost({
      text,
      author: author || '@community_foodie',
      permalink: body.url?.trim() || undefined,
      tabelogRatingOverride,
      tabelogUrlOverride: body.tabelogUrl?.trim() || undefined,
      source: 'community'
    });

    if (!result.saved) {
      return NextResponse.json(
        { error: result.skippedReason || 'AI 判斷呢篇貼文唔似具體東京餐廳推介，請貼入更清楚嘅食評。' },
        { status: 422 }
      );
    }

    return NextResponse.json({
      restaurant: result.saved,
      engine: result.engine,
      locationSource: result.locationSource
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '提交解析失敗' },
      { status: 500 }
    );
  }
}
