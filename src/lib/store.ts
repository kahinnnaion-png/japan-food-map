import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SEED_RESTAURANTS } from '@/data/seed-restaurants';
import type { Restaurant, SyncStatus, ThreadsPostItem } from '@/types/restaurant';

interface LocalDatabase {
  restaurants: Restaurant[];
  processedPostIds: string[];
  lastSyncAt: string | null;
  lastSyncSummary: string | null;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'restaurants.json');

let memoryDb: LocalDatabase | null = null;
let supabaseSingleton: SupabaseClient | null = null;

function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!supabaseSingleton) {
    supabaseSingleton = createClient(url, key, { auth: { persistSession: false } });
  }
  return supabaseSingleton;
}

async function readLocalDb(): Promise<LocalDatabase> {
  if (memoryDb) return memoryDb;

  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as LocalDatabase;
    if (Array.isArray(parsed.restaurants) && parsed.restaurants.length > 0) {
      memoryDb = parsed;
      return parsed;
    }
  } catch {
    // File not created yet or read-only filesystem; fall through to seed
  }

  const seeded: LocalDatabase = {
    restaurants: structuredClone(SEED_RESTAURANTS),
    processedPostIds: SEED_RESTAURANTS.flatMap((r) =>
      r.threadsPosts.map((p) => p.id).filter((id): id is string => Boolean(id))
    ),
    lastSyncAt: null,
    lastSyncSummary: '目前使用精選東京資料庫（尚未設定 Threads API Token）'
  };
  memoryDb = seeded;
  await writeLocalDb(seeded);
  return seeded;
}

async function writeLocalDb(db: LocalDatabase): Promise<'local-json' | 'memory'> {
  memoryDb = db;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
    return 'local-json';
  } catch {
    // Read-only serverless filesystem fallback (e.g. Vercel without Supabase)
    return 'memory';
  }
}

function rowToRestaurant(row: Record<string, unknown>): Restaurant {
  return {
    id: String(row.id),
    nameZh: String(row.name_zh),
    nameJp: String(row.name_jp),
    area: String(row.area),
    category: String(row.category),
    emoji: String(row.emoji || '🍽️'),
    lat: Number(row.lat),
    lng: Number(row.lng),
    station: String(row.station || ''),
    addressJp: String(row.address_jp || ''),
    googleRating: Number(row.google_rating || 0),
    googleReviews: Number(row.google_reviews || 0),
    googlePlaceId: row.google_place_id ? String(row.google_place_id) : undefined,
    googleMapsUrl: row.google_maps_url ? String(row.google_maps_url) : undefined,
    tabelogRating: row.tabelog_rating !== null && row.tabelog_rating !== undefined ? Number(row.tabelog_rating) : null,
    tabelogReviews: row.tabelog_reviews ? Number(row.tabelog_reviews) : undefined,
    tabelogBadge: row.tabelog_badge ? String(row.tabelog_badge) : undefined,
    tabelogUrl: row.tabelog_url ? String(row.tabelog_url) : undefined,
    priceLabel: String(row.price_label || '¥1,500–2,500'),
    priceTier: (Number(row.price_tier) || 2) as 1 | 2 | 3 | 4,
    waitMinutes: Number(row.wait_minutes || 20),
    hours: (row.hours as { open: number; close: number }) || { open: 11, close: 21 },
    hoursText: String(row.hours_text || '11:00–21:00'),
    soloFriendly: Boolean(row.solo_friendly),
    noReservation: Boolean(row.no_reservation),
    acceptsCard: Boolean(row.accepts_card),
    hotThisWeek: Boolean(row.hot_this_week),
    lateNight: Boolean(row.late_night),
    threadsMentions: Number(row.threads_mentions || 1),
    threadsLikes: Number(row.threads_likes || 0),
    badge: String(row.badge || '✨ 熱門推薦'),
    mustOrder: Array.isArray(row.must_order) ? (row.must_order as string[]) : [],
    aiPros: Array.isArray(row.ai_pros) ? (row.ai_pros as string[]) : [],
    aiTips: Array.isArray(row.ai_tips) ? (row.ai_tips as string[]) : [],
    threadsPosts: Array.isArray(row.threads_posts) ? (row.threads_posts as ThreadsPostItem[]) : [],
    source: (row.source as Restaurant['source']) || 'curated',
    updatedAt: row.updated_at ? String(row.updated_at) : undefined
  };
}

function restaurantToRow(r: Restaurant) {
  return {
    id: r.id,
    name_zh: r.nameZh,
    name_jp: r.nameJp,
    area: r.area,
    category: r.category,
    emoji: r.emoji,
    lat: r.lat,
    lng: r.lng,
    station: r.station,
    address_jp: r.addressJp,
    google_rating: r.googleRating,
    google_reviews: r.googleReviews,
    google_place_id: r.googlePlaceId ?? null,
    google_maps_url: r.googleMapsUrl ?? null,
    tabelog_rating: r.tabelogRating,
    tabelog_reviews: r.tabelogReviews ?? null,
    tabelog_badge: r.tabelogBadge ?? null,
    tabelog_url: r.tabelogUrl ?? null,
    price_label: r.priceLabel,
    price_tier: r.priceTier,
    wait_minutes: r.waitMinutes,
    hours: r.hours,
    hours_text: r.hoursText,
    solo_friendly: r.soloFriendly,
    no_reservation: r.noReservation,
    accepts_card: r.acceptsCard,
    hot_this_week: r.hotThisWeek,
    late_night: r.lateNight,
    threads_mentions: r.threadsMentions,
    threads_likes: r.threadsLikes,
    badge: r.badge,
    must_order: r.mustOrder,
    ai_pros: r.aiPros,
    ai_tips: r.aiTips,
    threads_posts: r.threadsPosts,
    source: r.source ?? 'curated',
    updated_at: new Date().toISOString()
  };
}

export async function getAllRestaurants(): Promise<Restaurant[]> {
  const supabase = getSupabase();
  if (supabase) {
    const { data, error } = await supabase
      .from('restaurants')
      .select('*')
      .order('threads_likes', { ascending: false });

    if (!error && data && data.length > 0) {
      return data.map((row) => rowToRestaurant(row as Record<string, unknown>));
    }
    // If table is empty on fresh Supabase project, seed it automatically
    if (!error && data && data.length === 0) {
      await supabase.from('restaurants').upsert(SEED_RESTAURANTS.map(restaurantToRow));
      return SEED_RESTAURANTS;
    }
  }

  const db = await readLocalDb();
  return db.restaurants;
}

export async function upsertRestaurant(item: Restaurant): Promise<Restaurant> {
  const updated: Restaurant = {
    ...item,
    updatedAt: new Date().toISOString()
  };

  const supabase = getSupabase();
  if (supabase) {
    const { error } = await supabase.from('restaurants').upsert(restaurantToRow(updated));
    if (!error) return updated;
  }

  const db = await readLocalDb();
  const idx = db.restaurants.findIndex(
    (r) =>
      r.id === updated.id ||
      r.nameJp.trim().toLowerCase() === updated.nameJp.trim().toLowerCase()
  );

  if (idx >= 0) {
    const existing = db.restaurants[idx];
    const mergedPosts = [...updated.threadsPosts, ...existing.threadsPosts].filter(
      (post, i, arr) => arr.findIndex((p) => (p.id && p.id === post.id) || p.text === post.text) === i
    );
    db.restaurants[idx] = {
      ...existing,
      ...updated,
      id: existing.id,
      tabelogRating: updated.tabelogRating ?? existing.tabelogRating,
      tabelogBadge: updated.tabelogBadge ?? existing.tabelogBadge,
      tabelogUrl: updated.tabelogUrl ?? existing.tabelogUrl,
      threadsMentions: existing.threadsMentions + Math.max(1, updated.threadsPosts.length),
      threadsLikes: existing.threadsLikes + updated.threadsLikes,
      threadsPosts: mergedPosts.slice(0, 8)
    };
    await writeLocalDb(db);
    return db.restaurants[idx];
  }

  db.restaurants.unshift(updated);
  await writeLocalDb(db);
  return updated;
}

export async function isPostProcessed(postId: string): Promise<boolean> {
  const supabase = getSupabase();
  if (supabase) {
    const { data } = await supabase
      .from('processed_threads_posts')
      .select('post_id')
      .eq('post_id', postId)
      .maybeSingle();
    if (data) return true;
  }
  const db = await readLocalDb();
  return db.processedPostIds.includes(postId);
}

export async function markPostProcessed(postId: string, restaurantId?: string): Promise<void> {
  const supabase = getSupabase();
  if (supabase) {
    await supabase
      .from('processed_threads_posts')
      .upsert({ post_id: postId, restaurant_id: restaurantId ?? null });
  }
  const db = await readLocalDb();
  if (!db.processedPostIds.includes(postId)) {
    db.processedPostIds.push(postId);
    await writeLocalDb(db);
  }
}

export async function recordSyncRun(summary: string): Promise<void> {
  const now = new Date().toISOString();
  const supabase = getSupabase();
  if (supabase) {
    await supabase.from('sync_logs').insert({ summary, synced_at: now });
  }
  const db = await readLocalDb();
  db.lastSyncAt = now;
  db.lastSyncSummary = summary;
  await writeLocalDb(db);
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const restaurants = await getAllRestaurants();
  const db = await readLocalDb();

  const hasThreads = Boolean(process.env.THREADS_ACCESS_TOKEN);
  const aiExtractor: SyncStatus['integrations']['aiExtractor'] = process.env.GEMINI_API_KEY
    ? 'gemini'
    : process.env.OPENAI_API_KEY
      ? 'openai'
      : false;
  const hasGoogleMapsJs = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  const hasPlaces = Boolean(process.env.GOOGLE_PLACES_API_KEY);
  const hasSupabase = Boolean(getSupabase());

  let lastSyncAt = db.lastSyncAt;
  let lastSyncSummary = db.lastSyncSummary;

  const supabase = getSupabase();
  if (supabase) {
    const { data } = await supabase
      .from('sync_logs')
      .select('synced_at, summary')
      .order('synced_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) {
      lastSyncAt = data.synced_at as string;
      lastSyncSummary = data.summary as string;
    }
  }

  const mode: SyncStatus['mode'] =
    hasThreads && aiExtractor ? 'live' : aiExtractor || hasPlaces || hasGoogleMapsJs ? 'hybrid' : 'demo';

  return {
    mode,
    storage: hasSupabase ? 'supabase' : 'local-json',
    integrations: {
      threadsApi: hasThreads,
      aiExtractor,
      googleMapsJs: hasGoogleMapsJs,
      googlePlaces: hasPlaces,
      supabase: hasSupabase
    },
    lastSyncAt,
    lastSyncSummary,
    totalRestaurants: restaurants.length
  };
}
