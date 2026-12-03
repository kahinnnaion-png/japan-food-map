import { extractRestaurantFromThreadsPost } from '@/lib/ai-extractor';
import { enrichRestaurantLocation } from '@/lib/places-enrichment';
import { isPostProcessed, markPostProcessed, recordSyncRun, upsertRestaurant } from '@/lib/store';
import { fetchTrendingTokyoThreadsPosts, type RawThreadsPost } from '@/lib/threads-api';
import type { Restaurant } from '@/types/restaurant';

function slugifyId(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return base || `tokyo-spot-${Date.now()}`;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return '剛剛';
  const diffMs = Date.now() - new Date(iso).getTime();
  const hrs = Math.max(0, Math.floor(diffMs / 3600000));
  if (hrs < 1) return '剛剛';
  if (hrs < 24) return `${hrs}小時前`;
  return `${Math.floor(hrs / 24)}日前`;
}

export async function ingestSingleThreadsPost(input: {
  postId?: string;
  text: string;
  author?: string;
  permalink?: string;
  timestamp?: string;
  tabelogRatingOverride?: number | null;
  tabelogUrlOverride?: string;
  source: 'threads-api' | 'community';
}): Promise<{
  saved: Restaurant | null;
  skippedReason?: string;
  engine: 'gemini' | 'openai' | 'heuristic';
  locationSource?: 'google-places' | 'area-anchor';
}> {
  const { info, engine } = await extractRestaurantFromThreadsPost(input.text);
  if (!info.isRestaurantRecommendation) {
    return { saved: null, skippedReason: '貼文內容非具體東京餐廳推薦', engine };
  }

  const place = await enrichRestaurantLocation({
    nameJp: info.nameJp,
    nameZh: info.nameZh,
    area: info.area
  });

  const finalTabelogRating =
    input.tabelogRatingOverride !== undefined && input.tabelogRatingOverride !== null
      ? input.tabelogRatingOverride
      : (info.tabelogRating ?? null);

  const tabelogBadge =
    info.tabelogBadge ||
    (finalTabelogRating && finalTabelogRating >= 3.7
      ? 'Tabelog 百名店級'
      : finalTabelogRating && finalTabelogRating >= 3.5
        ? '高分人氣名店'
        : undefined);

  const restaurant: Restaurant = {
    id: slugifyId(place.nameJp || info.nameZh),
    nameZh: info.nameZh,
    nameJp: place.nameJp,
    area: info.area,
    category: info.category,
    emoji: info.emoji || '🍽️',
    lat: place.lat,
    lng: place.lng,
    station: info.station,
    addressJp: place.addressJp,
    googleRating: place.googleRating,
    googleReviews: place.googleReviews,
    googlePlaceId: place.googlePlaceId,
    googleMapsUrl: place.googleMapsUrl,
    tabelogRating: finalTabelogRating,
    tabelogBadge,
    tabelogUrl: input.tabelogUrlOverride || place.tabelogUrl,
    priceLabel: info.priceLabel,
    priceTier: info.priceTier,
    waitMinutes: info.waitMinutes,
    hours: info.lateNight ? { open: 11, close: 27 } : { open: 11, close: 21.5 },
    hoursText: info.lateNight ? '11:00–翌 03:00（參考）' : '11:00–21:30（參考，請核對 Google Maps）',
    soloFriendly: info.soloFriendly,
    noReservation: info.noReservation,
    acceptsCard: info.acceptsCard,
    hotThisWeek: true,
    lateNight: info.lateNight,
    threadsMentions: 1,
    threadsLikes: input.source === 'threads-api' ? 1800 : 1200,
    badge: input.source === 'threads-api' ? '🧵 自動同步' : '✨ 脆友報料',
    mustOrder: info.mustOrder.length ? info.mustOrder : ['招牌推薦'],
    aiPros: info.aiPros,
    aiTips: info.aiTips,
    threadsPosts: [
      {
        id: input.postId || `sub-${Date.now()}`,
        author: input.author
          ? input.author.startsWith('@')
            ? input.author
            : `@${input.author}`
          : '@threads_foodie',
        time: formatRelativeTime(input.timestamp),
        likes: input.source === 'threads-api' ? '熱門' : '新報料',
        replies: '—',
        text: input.text,
        permalink: input.permalink
      }
    ],
    source: input.source
  };

  const saved = await upsertRestaurant(restaurant);
  if (input.postId) {
    await markPostProcessed(input.postId, saved.id);
  }
  return { saved, engine, locationSource: place.resolvedVia };
}

export async function runScheduledThreadsSync(limitPerKeyword = 8): Promise<{
  ok: boolean;
  mode: 'live' | 'unconfigured';
  fetchedPosts: number;
  processedNewPosts: number;
  addedOrUpdatedRestaurants: number;
  keywordsUsed: string[];
  errors: string[];
  message: string;
}> {
  if (!process.env.THREADS_ACCESS_TOKEN) {
    const message =
      '尚未設定 THREADS_ACCESS_TOKEN。請喺 .env.local 或 Vercel 環境變數加入 Meta Threads Access Token 後，定時同步即會自動抓取代幣授權內嘅公開東京美食貼文。';
    await recordSyncRun(message);
    return {
      ok: false,
      mode: 'unconfigured',
      fetchedPosts: 0,
      processedNewPosts: 0,
      addedOrUpdatedRestaurants: 0,
      keywordsUsed: [],
      errors: [message],
      message
    };
  }

  const { posts, keywordsUsed, errors } = await fetchTrendingTokyoThreadsPosts(limitPerKeyword);
  let processedNewPosts = 0;
  let addedOrUpdatedRestaurants = 0;

  // Cap AI calls per cron run so we never blow through rate limits
  const maxAiPerRun = Number(process.env.SYNC_MAX_POSTS_PER_RUN || 12);

  for (const post of posts as RawThreadsPost[]) {
    if (processedNewPosts >= maxAiPerRun) break;
    if (await isPostProcessed(post.id)) continue;

    processedNewPosts += 1;
    try {
      const res = await ingestSingleThreadsPost({
        postId: post.id,
        text: post.text,
        author: post.username,
        permalink: post.permalink,
        timestamp: post.timestamp,
        source: 'threads-api'
      });
      if (res.saved) {
        addedOrUpdatedRestaurants += 1;
      } else {
        await markPostProcessed(post.id);
      }
    } catch (err) {
      errors.push(`Post ${post.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const message = `同步完成：從 Threads 官方 API 掃描 ${posts.length} 篇貼文，AI 分析 ${processedNewPosts} 篇新貼文，成功更新 ${addedOrUpdatedRestaurants} 間東京餐廳。`;
  await recordSyncRun(message);

  return {
    ok: true,
    mode: 'live',
    fetchedPosts: posts.length,
    processedNewPosts,
    addedOrUpdatedRestaurants,
    keywordsUsed,
    errors,
    message
  };
}
