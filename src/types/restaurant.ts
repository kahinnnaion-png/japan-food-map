export interface ThreadsPostItem {
  id?: string;
  author: string;
  time: string;
  likes: string;
  replies: string;
  text: string;
  permalink?: string;
}

export interface Restaurant {
  id: string;
  nameZh: string;
  nameJp: string;
  area: string;
  category: string;
  emoji: string;
  lat: number;
  lng: number;
  station: string;
  addressJp: string;

  // Google Maps data
  googleRating: number;
  googleReviews: number;
  googlePlaceId?: string;
  googleMapsUrl?: string;

  // Tabelog rating comparison data
  tabelogRating: number | null;
  tabelogReviews?: number;
  tabelogBadge?: string; // e.g. '百名店', '高分人氣', '穩陣好評'
  tabelogUrl?: string;

  // Practical traveler info
  priceLabel: string;
  priceTier: 1 | 2 | 3 | 4;
  waitMinutes: number;
  hours: {
    open: number;  // e.g. 11.5 = 11:30
    close: number; // e.g. 28 = 04:00 next day
  };
  hoursText: string;
  soloFriendly: boolean;
  noReservation: boolean;
  acceptsCard: boolean;
  hotThisWeek: boolean;
  lateNight: boolean;

  // Threads popularity & AI curated notes
  threadsMentions: number;
  threadsLikes: number;
  badge: string;
  mustOrder: string[];
  aiPros: string[];
  aiTips: string[];
  threadsPosts: ThreadsPostItem[];

  // Pipeline metadata
  source?: 'curated' | 'threads-api' | 'community';
  updatedAt?: string;
}

export interface SyncStatus {
  mode: 'live' | 'hybrid' | 'demo';
  storage: 'supabase' | 'local-json' | 'memory';
  integrations: {
    threadsApi: boolean;
    aiExtractor: 'gemini' | 'openai' | false;
    googleMapsJs: boolean;
    googlePlaces: boolean;
    supabase: boolean;
  };
  lastSyncAt: string | null;
  lastSyncSummary: string | null;
  totalRestaurants: number;
}

export interface TabelogInsight {
  tierLabel: string;
  tierClass: 'elite' | 'high' | 'good' | 'standard' | 'unknown';
  comparisonNote: string;
}

export function getTabelogInsight(
  tabelogRating: number | null,
  googleRating: number
): TabelogInsight {
  if (tabelogRating === null || Number.isNaN(tabelogRating)) {
    return {
      tierLabel: '待補 Tabelog 分',
      tierClass: 'unknown',
      comparisonNote: '新報料店舖，可直接撳下方按鈕去 Tabelog 查閱最新日文評分'
    };
  }

  let tierLabel = '一般水準';
  let tierClass: TabelogInsight['tierClass'] = 'standard';

  if (tabelogRating >= 3.7) {
    tierLabel = '🏆 殿堂／百名店級 (Top 1%)';
    tierClass = 'elite';
  } else if (tabelogRating >= 3.5) {
    tierLabel = '🔥 高分人氣名店 (Top 3%)';
    tierClass = 'high';
  } else if (tabelogRating >= 3.3) {
    tierLabel = '👍 本地穩陣好評';
    tierClass = 'good';
  } else {
    tierLabel = '🍽️ 輕鬆日常小店';
    tierClass = 'standard';
  }

  let comparisonNote = 'Google 與 Tabelog 評價相近，遊客與日本本地人口碑一致。';
  if (tabelogRating >= 3.65 && googleRating >= 4.4) {
    comparisonNote = '雙料神店：日本本地人（Tabelog 3.65+）與海外遊客（Google 4.4+）一致力推，幾乎零伏味。';
  } else if (tabelogRating >= 3.55 && googleRating < 4.35) {
    comparisonNote = '日本本地人私藏高分店！Tabelog 評分極高，Google 稍低多因排隊規矩較嚴或服務偏傳統。';
  } else if (tabelogRating < 3.45 && googleRating >= 4.45) {
    comparisonNote = 'Threads／海外遊客大熱店：打卡度與口味討好遊客，Tabelog 評分較保守但人氣極高。';
  }

  return { tierLabel, tierClass, comparisonNote };
}

export function buildGoogleMapsUrl(r: Pick<Restaurant, 'nameJp' | 'addressJp' | 'googleMapsUrl'>): string {
  if (r.googleMapsUrl) return r.googleMapsUrl;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.nameJp} ${r.addressJp}`)}`;
}

export function buildTabelogUrl(r: Pick<Restaurant, 'nameJp' | 'tabelogUrl'>): string {
  if (r.tabelogUrl) return r.tabelogUrl;
  return `https://tabelog.com/rstLst/?vs=1&sa=${encodeURIComponent('東京都')}&sk=${encodeURIComponent(r.nameJp)}`;
}

export function buildThreadsSearchUrl(r: Pick<Restaurant, 'nameZh' | 'nameJp'>): string {
  return `https://www.threads.net/search?q=${encodeURIComponent(`${r.nameZh} 東京`)}&serp_type=default`;
}
