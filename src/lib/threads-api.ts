/**
 * Official Meta Threads Graph API client (graph.threads.net / graph.threads.com)
 * Endpoint: GET /v1.0/keyword_search
 * Required permission: threads_basic + threads_keyword_search (after Meta App Review)
 */

export interface RawThreadsPost {
  id: string;
  text: string;
  username: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
  has_replies?: boolean;
  is_quote_post?: boolean;
  is_reply?: boolean;
}

const THREADS_API_BASE = process.env.THREADS_API_BASE || 'https://graph.threads.net/v1.0';

export const DEFAULT_TOKYO_KEYWORDS = [
  '東京美食',
  '新宿拉麵',
  '渋谷美食',
  '銀座美食',
  '淺草美食',
  '東京燒肉',
  '東京甜品'
];

export function getConfiguredKeywords(): string[] {
  const raw = process.env.THREADS_SEARCH_KEYWORDS;
  if (!raw) return DEFAULT_TOKYO_KEYWORDS;
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

/**
 * Search public Threads posts by keyword via Meta's official GET /keyword_search endpoint.
 */
export async function searchThreadsByKeyword(
  keyword: string,
  options: { searchType?: 'TOP' | 'RECENT'; limit?: number } = {}
): Promise<RawThreadsPost[]> {
  const accessToken = process.env.THREADS_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error('THREADS_ACCESS_TOKEN 未設定，請先於環境變數配置 Meta Threads Access Token。');
  }

  const params = new URLSearchParams({
    q: keyword,
    search_type: options.searchType ?? 'TOP',
    limit: String(Math.min(options.limit ?? 20, 100)),
    fields: 'id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply',
    access_token: accessToken
  });

  const url = `${THREADS_API_BASE}/keyword_search?${params.toString()}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store'
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Threads API keyword_search 失敗 (${res.status}): ${errBody.slice(0, 300)}`);
  }

  const json = (await res.json()) as { data?: RawThreadsPost[] };
  return (json.data ?? []).filter((post) => Boolean(post.text) && !post.is_reply);
}

/**
 * Fetch trending Tokyo food posts across configured keywords with deduplication.
 */
export async function fetchTrendingTokyoThreadsPosts(
  limitPerKeyword = 10
): Promise<{ posts: RawThreadsPost[]; keywordsUsed: string[]; errors: string[] }> {
  const keywords = getConfiguredKeywords();
  const seen = new Set<string>();
  const posts: RawThreadsPost[] = [];
  const errors: string[] = [];

  for (const kw of keywords) {
    try {
      const items = await searchThreadsByKeyword(kw, {
        searchType: 'TOP',
        limit: limitPerKeyword
      });
      for (const item of items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          posts.push(item);
        }
      }
    } catch (err) {
      errors.push(`[${kw}] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { posts, keywordsUsed: keywords, errors };
}

/**
 * Helper to refresh a 60-day long-lived Threads user token before expiry.
 */
export async function refreshThreadsLongLivedToken(currentToken: string): Promise<{
  access_token: string;
  token_type: string;
  expires_in: number;
}> {
  const params = new URLSearchParams({
    grant_type: 'th_refresh_token',
    access_token: currentToken
  });
  const res = await fetch(`${THREADS_API_BASE}/refresh_access_token?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Threads Token 續期失敗 (${res.status})`);
  }
  return res.json();
}
