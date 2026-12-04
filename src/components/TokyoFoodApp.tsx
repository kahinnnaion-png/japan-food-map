'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  buildGoogleMapsUrl,
  buildTabelogUrl,
  buildThreadsSearchUrl,
  getTabelogInsight,
  type Restaurant,
  type SyncStatus
} from '@/types/restaurant';

const TokyoGoogleMap = dynamic(() => import('./TokyoGoogleMap'), {
  ssr: false,
  loading: () => (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: '13px'
      }}
    >
      正在載入 Google Maps 東京互動地圖…
    </div>
  )
});

interface TokyoFoodAppProps {
  initialRestaurants: Restaurant[];
  initialStatus: SyncStatus;
}

type SortKey = 'trending' | 'tabelog' | 'google' | 'priceAsc' | 'waitAsc';

const CATEGORIES = [
  '全部',
  '拉麵・烏冬',
  '燒肉・漢堡扒',
  '壽司・海鮮',
  '甜品・Cafe',
  '壽喜燒・豬扒',
  '咖喱・朝食'
];

const SAMPLE_POSTS = [
  {
    label: '🍓 銀座・age.3 炸三文治',
    url: 'https://www.threads.net/@ginza_sweet_hk/post/C9yAge3Ginza',
    tabelog: '3.49',
    text: '銀座最近喺 Threads 洗版嘅 age.3 炸三文治終於排到！🍓🥖 脆卜卜炸麵包入面夾爆滿低糖忌廉同新鮮士多啤梨，最平 ¥500 就食到！地鐵銀座一丁目行 3 分鐘，只做外賣記得避開週一休息！'
  },
  {
    label: '🍜 池袋・無敵家拉麵',
    url: 'https://www.threads.net/@ikebukuro_noodle/post/C9zMutekiya',
    tabelog: '3.68',
    text: '住池袋唔可能唔食無敵家拉麵 🍜 Tabelog 3.68！夜晚 11 點去都仲有人排，超濃厚豚骨湯配厚切入口即融叉燒無得輸，仲有免費生蒜自己壓！JR 池袋站東口行 4 分鐘，開到凌晨 4 點，只收現金！'
  }
];

function getTokyoDate(): Date {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMs + 9 * 3600000);
}

function isRestaurantOpenNow(r: Restaurant, jstDate: Date): boolean {
  const hr = jstDate.getHours() + jstDate.getMinutes() / 60;
  if (r.hours.close > 24) {
    return hr >= r.hours.open || hr < r.hours.close - 24;
  }
  return hr >= r.hours.open && hr < r.hours.close;
}

function formatLikes(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

export default function TokyoFoodApp({ initialRestaurants, initialStatus }: TokyoFoodAppProps) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>(initialRestaurants);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(initialStatus);

  // Filters & view state
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('全部');
  const [category, setCategory] = useState('全部');
  const [quick, setQuick] = useState({
    tabelog35: false,
    openNow: false,
    hot: false,
    solo: false,
    noRes: false,
    card: false
  });
  const [sort, setSort] = useState<SortKey>('trending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [showTabelogGuide, setShowTabelogGuide] = useState(false);

  // Theme & live Tokyo clock
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [tokyoNow, setTokyoNow] = useState<Date>(() => getTokyoDate());

  // Saved trip list (localStorage)
  const [saved, setSaved] = useState<Record<string, { day: string }>>({});
  const [savedModalOpen, setSavedModalOpen] = useState(false);

  // Submit Threads Post Modal
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitUrl, setSubmitUrl] = useState('');
  const [submitText, setSubmitText] = useState('');
  const [submitTabelog, setSubmitTabelog] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync / API Status Modal
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResultMsg, setSyncResultMsg] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Hydrate theme + saved list + clock on client
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const storedSaved = localStorage.getItem('tokyo_food_saved_v2');
        if (storedSaved) {
          setSaved(JSON.parse(storedSaved));
        } else {
          setSaved({
            'hikiniku-shibuya': { day: 'Day 1' },
            'udon-shin': { day: 'Day 2' }
          });
        }
        const storedTheme = localStorage.getItem('tokyo_food_theme');
        if (storedTheme === 'dark' || storedTheme === 'light') {
          setTheme(storedTheme);
        } else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
          setTheme('dark');
        }
      } catch {
        // Ignore storage errors
      }
    });

    const timer = setInterval(() => setTokyoNow(getTokyoDate()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('tokyo_food_theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const persistSaved = useCallback((next: Record<string, { day: string }>) => {
    setSaved(next);
    try {
      localStorage.setItem('tokyo_food_saved_v2', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  const refreshFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/restaurants', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { restaurants: Restaurant[]; status: SyncStatus };
      setRestaurants(data.restaurants);
      setSyncStatus(data.status);
    } catch {
      // Silent fallback
    }
  }, []);

  const areas = useMemo(() => {
    const base = [
      '全部',
      '渋谷',
      '新宿',
      '原宿・表參道',
      '銀座・築地',
      '淺草・上野',
      '中目黒・六本木',
      '下北澤'
    ];
    const extras = restaurants.map((r) => r.area).filter((a) => !base.includes(a));
    return [...base, ...Array.from(new Set(extras))];
  }, [restaurants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return restaurants
      .filter((r) => {
        if (area !== '全部' && r.area !== area) return false;
        if (category !== '全部' && r.category !== category) return false;
        if (quick.tabelog35 && (!r.tabelogRating || r.tabelogRating < 3.5)) return false;
        if (quick.openNow && !isRestaurantOpenNow(r, tokyoNow)) return false;
        if (quick.hot && !r.hotThisWeek) return false;
        if (quick.solo && !r.soloFriendly) return false;
        if (quick.noRes && !r.noReservation) return false;
        if (quick.card && !r.acceptsCard) return false;
        if (q) {
          const hay = [
            r.nameZh,
            r.nameJp,
            r.area,
            r.category,
            r.station,
            r.badge,
            r.tabelogBadge || '',
            ...r.mustOrder,
            ...r.aiPros,
            ...r.aiTips,
            r.lateNight ? '宵夜 深夜' : '',
            r.soloFriendly ? '獨遊 一個人' : ''
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === 'tabelog') {
          return (b.tabelogRating ?? 0) - (a.tabelogRating ?? 0) || b.googleRating - a.googleRating;
        }
        if (sort === 'google') {
          return b.googleRating - a.googleRating || b.googleReviews - a.googleReviews;
        }
        if (sort === 'priceAsc') {
          return a.priceTier - b.priceTier || b.threadsLikes - a.threadsLikes;
        }
        if (sort === 'waitAsc') {
          return a.waitMinutes - b.waitMinutes || (b.tabelogRating ?? 0) - (a.tabelogRating ?? 0);
        }
        return b.threadsLikes - a.threadsLikes;
      });
  }, [restaurants, area, category, quick, search, sort, tokyoNow]);

  const selectedRestaurant = useMemo(
    () => restaurants.find((r) => r.id === selectedId) || null,
    [restaurants, selectedId]
  );

  const hasFilters =
    area !== '全部' ||
    category !== '全部' ||
    search.trim() !== '' ||
    Object.values(quick).some(Boolean);

  const resetFilters = () => {
    setSearch('');
    setArea('全部');
    setCategory('全部');
    setQuick({
      tabelog35: false,
      openNow: false,
      hot: false,
      solo: false,
      noRes: false,
      card: false
    });
  };

  const toggleSave = (id: string) => {
    const r = restaurants.find((item) => item.id === id);
    if (!r) return;
    const next = { ...saved };
    if (next[id]) {
      delete next[id];
      showToast(`已由食單移除「${r.nameZh}」`);
    } else {
      next[id] = { day: '待定' };
      showToast(`已收藏「${r.nameZh}」入我的食單 ♥`);
    }
    persistSaved(next);
  };

  const copyToClipboard = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
    } catch {
      showToast('瀏覽器限制自動複製，請手動選取');
    }
  };

  const exportItinerary = () => {
    const ids = Object.keys(saved).filter((id) => restaurants.some((r) => r.id === id));
    if (!ids.length) {
      showToast('食單未有餐廳，請先撳 ♥ 收藏心水店！');
      return;
    }

    const grouped: Record<string, Restaurant[]> = {};
    ids.forEach((id) => {
      const day = saved[id]?.day || '待定';
      if (!grouped[day]) grouped[day] = [];
      const found = restaurants.find((r) => r.id === id);
      if (found) grouped[day].push(found);
    });

    const dayOrder = ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', '待定'];
    let out = '🇯🇵 我的東京搵食行程清單（Threads 熱門 × Tabelog 對照）\n';
    dayOrder.forEach((day) => {
      const items = grouped[day];
      if (!items?.length) return;
      out += `\n【${day}】\n`;
      items.forEach((r, idx) => {
        const tb = r.tabelogRating ? `Tabelog ${r.tabelogRating.toFixed(2)}` : 'Tabelog 待查';
        out += `${idx + 1}. ${r.emoji} ${r.nameZh}（${r.area}｜${tb}｜Google ★${r.googleRating}｜${r.priceLabel}）\n`;
        out += `   ・交通：${r.station}\n`;
        out += `   ・必食：${r.mustOrder[0] || ''}\n`;
        out += `   ・貼士：${r.aiTips[0] || ''}\n`;
        out += `   ・Google Maps：${buildGoogleMapsUrl(r)}\n`;
        out += `   ・Tabelog：${buildTabelogUrl(r)}\n`;
      });
    });

    void copyToClipboard(out.trim(), '已複製完整東京食單（含 Google Maps + Tabelog 連結）！');
  };

  const handleSelectRestaurant = useCallback((id: string) => {
    setSelectedId(id);
    if (typeof window !== 'undefined' && window.innerWidth <= 768 && mobileView === 'list') {
      setMobileDetailOpen(true);
    }
  }, [mobileView]);

  const handleSubmitPost = async () => {
    if (!submitText.trim()) {
      showToast('請貼上 Threads 貼文內容，或者撳上面嘅快速範例！');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: submitUrl,
          text: submitText,
          tabelogRating: submitTabelog || null
        })
      });
      const data = (await res.json()) as {
        restaurant?: Restaurant;
        engine?: string;
        locationSource?: string;
        error?: string;
      };
      if (!res.ok || !data.restaurant) {
        showToast(data.error || '解析失敗，請再試一次');
        return;
      }

      await refreshFromServer();
      setSubmitModalOpen(false);
      setSubmitUrl('');
      setSubmitText('');
      setSubmitTabelog('');
      setArea('全部');
      setCategory('全部');
      setSelectedId(data.restaurant.id);
      showToast(
        `已加入「${data.restaurant.nameZh}」！（解析：${data.engine}｜定位：${data.locationSource}）`
      );
    } catch {
      showToast('網絡錯誤，請稍後再試');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunManualSync = async () => {
    setIsSyncing(true);
    setSyncResultMsg(null);
    try {
      const res = await fetch('/api/cron/sync-threads', { method: 'POST' });
      const data = (await res.json()) as { ok: boolean; message: string };
      setSyncResultMsg(data.message);
      await refreshFromServer();
    } catch {
      setSyncResultMsg('呼叫同步 API 失敗，請檢查伺服器狀態。');
    } finally {
      setIsSyncing(false);
    }
  };

  const tokyoClockStr = `${String(tokyoNow.getHours()).padStart(2, '0')}:${String(
    tokyoNow.getMinutes()
  ).padStart(2, '0')}`;

  const savedCount = Object.keys(saved).filter((id) => restaurants.some((r) => r.id === id)).length;

  const renderDetailInner = (r: Restaurant) => {
    const open = isRestaurantOpenNow(r, tokyoNow);
    const insight = getTabelogInsight(r.tabelogRating, r.googleRating);

    return (
      <div className="scroll-body">
        {/* Title & Status */}
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' }}>
            <span className="tag-hot">{r.badge}</span>
            <span className={open ? 'status-open' : 'status-closed'}>
              {open ? '● 東京現正營業中' : '○ 現時休息中'}
            </span>
            <span className="mini-badge">{r.category}</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, lineHeight: 1.3 }}>
            {r.emoji} {r.nameZh}
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '12px' }}>
            <span style={{ color: 'var(--text-muted)', fontFamily: 'ui-monospace, monospace' }}>
              {r.nameJp}
            </span>
            <button
              type="button"
              className="reset-link"
              onClick={() => copyToClipboard(r.nameJp, `已複製日文店名：${r.nameJp}`)}
            >
              複製日文名
            </button>
          </div>
        </div>

        {/* 3-Way Rating Comparison: Tabelog vs Google vs Threads */}
        <div className="detail-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <h3 style={{ margin: 0 }}>⚖️ Tabelog × Google × Threads 口碑對照</h3>
            <button
              type="button"
              className="reset-link"
              style={{ fontSize: '11px' }}
              onClick={() => setShowTabelogGuide((v) => !v)}
            >
              {showTabelogGuide ? '收起評分標準' : '點解 Tabelog 3.5 咁勁？'}
            </button>
          </div>

          {showTabelogGuide && (
            <div
              style={{
                marginBottom: '10px',
                padding: '8px 10px',
                borderRadius: '9px',
                background: 'var(--tabelog-soft)',
                fontSize: '11.5px',
                lineHeight: 1.55
              }}
            >
              <strong>日本 Tabelog 評分攻略：</strong>日本食客打分極嚴格，超過 90% 餐廳低於 3.5 分。
              <br />• <strong>3.30–3.49</strong>：本地穩陣好評
              <br />• <strong>3.50–3.69</strong>：高分人氣名店（全日本 Top 3%）
              <br />• <strong>3.70+</strong>：百名店／殿堂級必朝聖（全日本 Top 1%）
            </div>
          )}

          <div className="compare-grid">
            <div className="compare-card tabelog">
              <div className="lbl">Tabelog 日本評分</div>
              <div className="val">{r.tabelogRating ? r.tabelogRating.toFixed(2) : '—'}</div>
              <div className="sub">
                {r.tabelogBadge || (r.tabelogReviews ? `${r.tabelogReviews} 則` : '撳下方查看')}
              </div>
            </div>
            <div className="compare-card">
              <div className="lbl">Google Maps</div>
              <div className="val">★ {r.googleRating.toFixed(1)}</div>
              <div className="sub">{r.googleReviews.toLocaleString()} 則評價</div>
            </div>
            <div className="compare-card">
              <div className="lbl">Threads 熱度</div>
              <div className="val" style={{ color: 'var(--vermilion)' }}>
                {formatLikes(r.threadsLikes)} ♥
              </div>
              <div className="sub">{r.threadsMentions} 篇脆文推介</div>
            </div>
          </div>

          <div className="tabelog-note-box">
            <span className={`tabelog-tier-pill tier-${insight.tierClass}`}>{insight.tierLabel}</span>
            <div style={{ color: 'var(--text)' }}>{insight.comparisonNote}</div>
          </div>
        </div>

        {/* Primary Action CTAs: Google Maps + Tabelog + Copy Address */}
        <div className="cta-row">
          <a
            href={buildGoogleMapsUrl(r)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            🧭 Google Maps 導航
          </a>
          <a
            href={buildTabelogUrl(r)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-tabelog"
          >
            🍽️ Tabelog 評價／預約 ↗
          </a>
        </div>

        {/* Practical Info */}
        <div className="detail-section">
          <div className="info-list">
            <div className="info-line">
              <span>🚃</span>
              <div>
                <strong>交通：</strong>
                <span style={{ color: 'var(--text-muted)' }}>{r.station}</span>
              </div>
            </div>
            <div className="info-line">
              <span>🕒</span>
              <div>
                <strong>時間：</strong>
                <span style={{ color: 'var(--text-muted)' }}>{r.hoursText}</span>
              </div>
            </div>
            <div className="info-line">
              <span>💴</span>
              <div>
                <strong>預算＆輪候：</strong>
                <span style={{ color: 'var(--text-muted)' }}>
                  {r.priceLabel} ・ 平均排隊約 {r.waitMinutes} 分鐘
                </span>
              </div>
            </div>
            <div className="info-line">
              <span>📍</span>
              <div style={{ wordBreak: 'break-all' }}>
                <strong>日文地址：</strong>
                <span style={{ color: 'var(--text-muted)' }}>{r.addressJp}</span>{' '}
                <button
                  type="button"
                  className="reset-link"
                  onClick={() => copyToClipboard(r.addressJp, `已複製日文地址：${r.addressJp}`)}
                >
                  複製
                </button>
              </div>
            </div>
          </div>

          <div className="badge-wrap">
            <span className="mini-badge">{r.acceptsCard ? '💳 接受信用卡' : '💴 建議備現金'}</span>
            <span className="mini-badge">{r.noReservation ? '🚶 現場排隊／拎飛' : '📅 建議預約'}</span>
            <span className="mini-badge">{r.soloFriendly ? '👤 獨遊友善' : '👥 適合 2 人以上'}</span>
            {r.lateNight && <span className="mini-badge">🌙 宵夜之選</span>}
          </div>
        </div>

        {/* Must Order */}
        <div className="detail-section">
          <h3>🍽️ 脆友必點招牌</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {r.mustOrder.map((dish) => (
              <span key={dish} className="mini-badge">
                {dish}
              </span>
            ))}
          </div>
        </div>

        {/* AI Summary */}
        <div className="detail-section">
          <h3>✨ AI 綜合 {r.threadsMentions} 篇 Threads 實測攻略</h3>
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--green)', marginTop: '4px' }}>
            👍 點解值得去
          </div>
          <ul className="ai-list">
            {r.aiPros.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>

          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: 'var(--amber)',
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid var(--border-subtle)'
            }}
          >
            ⚠️ 排隊＆避雷貼士
          </div>
          <ul className="ai-list">
            {r.aiTips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>

        {/* Threads Original Posts */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              🧵 熱門 Threads 貼文來源
            </strong>
            <a
              href={buildThreadsSearchUrl(r)}
              target="_blank"
              rel="noopener noreferrer"
              className="reset-link"
            >
              去 Threads 睇更多 ↗
            </a>
          </div>
          {r.threadsPosts.map((post, i) => (
            <div key={post.id || i} className="threads-card">
              <div className="threads-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <div className="threads-avatar">
                    {post.author.replace(/^@/, '').slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '12px', fontWeight: 700 }}>{post.author}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Threads · {post.time}
                    </div>
                  </div>
                </div>
                <a
                  href={post.permalink || buildThreadsSearchUrl(r)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mini-badge"
                >
                  原文 ↗
                </a>
              </div>
              <p className="threads-text">{post.text}</p>
              <div style={{ display: 'flex', gap: '12px', fontSize: '11px', color: 'var(--text-muted)' }}>
                <span>♥ {post.likes}</span>
                <span>💬 {post.replies}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      {/* Top Navigation */}
      <header className="top-header">
        <div className="header-row">
          <div className="brand-wrap">
            <div className="brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title-row">
                <h1 className="brand-title">東京搵食圖鑑</h1>
                <span className="brand-pill">Threads API × Tabelog × Google Maps</span>
              </div>
              <p className="brand-sub">Google Maps 實景鐵路地圖・Tabelog 口碑對照・AI 排隊攻略</p>
            </div>
          </div>

          {/* Desktop Search */}
          <div className="search-wrap search-wrap-desktop">
            <span className="search-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </span>
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搵店名、車站、食物（例：百名店、海膽、抹茶、宵夜）"
            />
            {search && (
              <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清除搜尋">
                ✕
              </button>
            )}
          </div>

          {/* Right Action Buttons */}
          <div className="header-actions">
            <div className="clock-pill" title="東京當地時間（實時計算餐廳係咪營業中）">
              <span className="live-dot" />
              <span>東京</span>
              <span className="clock-time">{tokyoClockStr}</span>
            </div>

            <button
              type="button"
              className="btn hide-sm"
              onClick={() => setSyncModalOpen(true)}
              title="查看 Threads 官方 API 定時同步狀態"
            >
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: syncStatus.mode === 'live' ? 'var(--green)' : 'var(--amber)'
                }}
              />
              <span>{syncStatus.mode === 'live' ? 'API 自動同步中' : '同步設定'}</span>
            </button>

            <button
              type="button"
              className="btn btn-icon"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title="切換深色／淺色模式"
            >
              {theme === 'light' ? '🌙' : '☀️'}
            </button>

            <button type="button" className="btn" onClick={() => setSavedModalOpen(true)}>
              <span style={{ color: 'var(--vermilion)' }}>♥</span>
              <span className="hide-sm">我的食單</span>
              <span className="count-badge">{savedCount}</span>
            </button>

            <button type="button" className="btn btn-primary" onClick={() => setSubmitModalOpen(true)}>
              <span>＋</span>
              <span className="hide-sm">貼 Threads 報料</span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Bar */}
        <div className="mobile-bar">
          <div className="search-wrap" style={{ maxWidth: 'none' }}>
            <span className="search-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </span>
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋東京美食、百名店、車站..."
            />
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => setMobileFiltersOpen((v) => !v)}
          >
            篩選{hasFilters ? ' •' : ''}
          </button>
          <div className="segmented">
            <button
              type="button"
              className={mobileView === 'map' ? 'active' : ''}
              onClick={() => setMobileView('map')}
            >
              地圖
            </button>
            <button
              type="button"
              className={mobileView === 'list' ? 'active' : ''}
              onClick={() => setMobileView('list')}
            >
              列表
            </button>
          </div>
        </div>
      </header>

      {/* Filter Bar */}
      <section className={`filter-bar ${mobileFiltersOpen ? '' : 'mobile-collapsed'}`}>
        <div className="filter-row">
          <div className="pill-strip">
            {areas.map((a) => (
              <button
                key={a}
                type="button"
                className={`pill ${area === a ? 'active-area' : ''}`}
                onClick={() => {
                  setArea(a);
                  setSelectedId(null);
                }}
              >
                {a}
              </button>
            ))}
          </div>
          <div className="pill-strip" style={{ flexShrink: 0 }}>
            <button
              type="button"
              className={`pill ${quick.tabelog35 ? 'active-tabelog' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, tabelog35: !q.tabelog35 }))}
            >
              🏆 Tabelog 3.5+
            </button>
            <button
              type="button"
              className={`pill ${quick.openNow ? 'active-quick' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, openNow: !q.openNow }))}
            >
              🕐 依家開緊
            </button>
            <button
              type="button"
              className={`pill ${quick.hot ? 'active-quick' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, hot: !q.hot }))}
            >
              🔥 今週爆紅
            </button>
            <button
              type="button"
              className={`pill ${quick.solo ? 'active-quick' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, solo: !q.solo }))}
            >
              👤 獨遊友善
            </button>
            <button
              type="button"
              className={`pill ${quick.noRes ? 'active-quick' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, noRes: !q.noRes }))}
            >
              🚶 免預約
            </button>
            <button
              type="button"
              className={`pill ${quick.card ? 'active-quick' : ''}`}
              onClick={() => setQuick((q) => ({ ...q, card: !q.card }))}
            >
              💳 可碌卡
            </button>
          </div>
        </div>

        <div className="filter-row filter-row-cats">
          <div className="pill-strip">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`cat-pill ${category === c ? 'active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          {hasFilters && (
            <button type="button" className="reset-link" onClick={resetFilters}>
              重設條件
            </button>
          )}
        </div>
      </section>

      {/* Main Split Workspace */}
      <main className="workspace">
        {/* Left Sidebar: Restaurant List or Detail Panel */}
        <aside className={`left-panel ${mobileView === 'map' ? 'mobile-hidden' : ''}`}>
          {selectedRestaurant ? (
            <>
              <div className="detail-header">
                <button
                  type="button"
                  className="back-btn"
                  onClick={() => setSelectedId(null)}
                >
                  ← 返回列表
                </button>
                <button
                  type="button"
                  className={`btn ${saved[selectedRestaurant.id] ? 'btn-primary' : ''}`}
                  onClick={() => toggleSave(selectedRestaurant.id)}
                >
                  {saved[selectedRestaurant.id] ? '♥ 已收藏' : '♡ 加入食單'}
                </button>
              </div>
              {renderDetailInner(selectedRestaurant)}
            </>
          ) : (
            <>
              <div className="list-toolbar">
                <span>
                  搵到 <strong style={{ color: 'var(--text)' }}>{filtered.length}</strong> 間東京人氣店
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <label htmlFor="sortSelect">排序</label>
                  <select
                    id="sortSelect"
                    className="sort-select"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                  >
                    <option value="trending">🔥 Threads 熱度</option>
                    <option value="tabelog">🍽️ Tabelog 最高分</option>
                    <option value="google">⭐ Google 評分</option>
                    <option value="priceAsc">💴 價位由低至高</option>
                    <option value="waitAsc">⏱️ 排隊最短</option>
                  </select>
                </div>
              </div>

              <div className="scroll-body">
                {filtered.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '44px 16px' }}>
                    <div style={{ fontSize: '30px' }}>🍜</div>
                    <div style={{ fontWeight: 700, marginTop: '6px' }}>搵唔到符合條件嘅餐廳</div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      試下放寬篩選條件，或者撳「貼 Threads 報料」加一間新店！
                    </p>
                    <button type="button" className="btn btn-primary" onClick={resetFilters}>
                      顯示全部餐廳
                    </button>
                  </div>
                ) : (
                  filtered.map((r) => {
                    const isSaved = Boolean(saved[r.id]);
                    const open = isRestaurantOpenNow(r, tokyoNow);
                    return (
                      <article
                        key={r.id}
                        className={`rest-card ${selectedId === r.id ? 'selected' : ''}`}
                        onClick={() => handleSelectRestaurant(r.id)}
                      >
                        <div className="card-top">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="card-title-line">
                              <span>{r.emoji}</span>
                              <h3 className="card-title">{r.nameZh}</h3>
                              <span className="tag-hot">{r.badge}</span>
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
                              📍 {r.area} · {r.priceLabel} · ⏱ 約排 {r.waitMinutes} 分
                            </div>
                          </div>
                          <button
                            type="button"
                            className={`heart-btn ${isSaved ? 'saved' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSave(r.id);
                            }}
                            title={isSaved ? '已收藏' : '加入食單'}
                          >
                            {isSaved ? '♥' : '♡'}
                          </button>
                        </div>

                        {/* Side-by-side Rating Comparison Strip */}
                        <div className="rating-compare-strip">
                          <div className="rating-chip tabelog-chip">
                            <span className="rating-chip-label">Tabelog</span>
                            <span className="rating-chip-val">
                              {r.tabelogRating ? r.tabelogRating.toFixed(2) : '待查'}
                              {r.tabelogRating && r.tabelogRating >= 3.7 ? ' 🏆' : ''}
                            </span>
                          </div>
                          <div className="rating-chip">
                            <span className="rating-chip-label">Google Maps</span>
                            <span className="rating-chip-val">★ {r.googleRating.toFixed(1)}</span>
                          </div>
                          <div className="rating-chip">
                            <span className="rating-chip-label">Threads 熱度</span>
                            <span className="rating-chip-val" style={{ color: 'var(--vermilion)' }}>
                              {formatLikes(r.threadsLikes)} ♥
                            </span>
                          </div>
                        </div>

                        <p className="card-must">
                          <span>必食：</span>
                          {r.mustOrder[0]}
                        </p>

                        <div className="card-footer">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className={open ? 'status-open' : 'status-closed'}>
                              {open ? '● 營業中' : '○ 休息中'}
                            </span>
                            {r.soloFriendly && <span>👤 獨遊OK</span>}
                          </div>
                          <span style={{ fontWeight: 600 }}>💬 {r.threadsMentions} 篇脆文</span>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </>
          )}
        </aside>

        {/* Right Panel: Google Maps JavaScript API Interactive Map */}
        <section className={`map-panel ${mobileView === 'list' ? 'mobile-hidden' : ''}`}>
          <TokyoGoogleMap
            restaurants={filtered}
            selectedId={selectedId}
            savedIds={saved}
            theme={theme}
            areaFilter={area}
            onSelect={(id) => {
              setSelectedId(id);
            }}
          />

          {/* Mobile Floating Selected Card on Map */}
          {selectedRestaurant && (
            <div className={`mobile-bottom-card ${mobileView === 'map' ? 'visible' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '14px' }}>
                    {selectedRestaurant.emoji} {selectedRestaurant.nameZh}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    <strong style={{ color: 'var(--tabelog)' }}>
                      Tabelog {selectedRestaurant.tabelogRating ? selectedRestaurant.tabelogRating.toFixed(2) : '—'}
                    </strong>{' '}
                    · Google ★{selectedRestaurant.googleRating} · {selectedRestaurant.priceLabel}
                  </div>
                </div>
                <button
                  type="button"
                  className="search-clear"
                  style={{ position: 'static' }}
                  onClick={() => setSelectedId(null)}
                >
                  ✕
                </button>
              </div>
              <div className="cta-row" style={{ marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setMobileDetailOpen(true)}
                >
                  睇攻略 &amp; Threads
                </button>
                <a
                  href={buildGoogleMapsUrl(selectedRestaurant)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                >
                  Google Maps ↗
                </a>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Mobile Full Detail Sheet */}
      {mobileDetailOpen && selectedRestaurant && (
        <div className="modal-backdrop" onClick={() => setMobileDetailOpen(false)}>
          <div className="modal-card" style={{ maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>{selectedRestaurant.emoji} {selectedRestaurant.nameZh}</h2>
                <p>Tabelog × Google 對照・排隊貼士・Threads 原文</p>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className={`btn ${saved[selectedRestaurant.id] ? 'btn-primary' : ''}`}
                  onClick={() => toggleSave(selectedRestaurant.id)}
                >
                  {saved[selectedRestaurant.id] ? '♥ 已藏' : '♡ 收藏'}
                </button>
                <button type="button" className="btn btn-icon" onClick={() => setMobileDetailOpen(false)}>
                  ✕
                </button>
              </div>
            </div>
            {renderDetailInner(selectedRestaurant)}
          </div>
        </div>
      )}

      {/* Saved Trip List Modal (我的東京食單) */}
      {savedModalOpen && (
        <div className="modal-backdrop" onClick={() => setSavedModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>♥ 我的東京食單</h2>
                <p>編排每日行程，一鍵複製含 Google Maps 及 Tabelog 連結嘅清單貼去 WhatsApp</p>
              </div>
              <button type="button" className="btn btn-icon" onClick={() => setSavedModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="modal-body">
              {savedCount === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '28px', marginBottom: '6px' }}>🗺️</div>
                  <div>未收藏任何餐廳，喺地圖或列表撳 ♥ 就可以加入！</div>
                </div>
              ) : (
                Object.keys(saved)
                  .filter((id) => restaurants.some((r) => r.id === id))
                  .map((id) => {
                    const r = restaurants.find((item) => item.id === id)!;
                    const day = saved[id]?.day || '待定';
                    return (
                      <div
                        key={id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: 'var(--bg)',
                          border: '1px solid var(--border)'
                        }}
                      >
                        <div
                          style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                          onClick={() => {
                            setSavedModalOpen(false);
                            setSelectedId(r.id);
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: '13px' }}>
                            {r.emoji} {r.nameZh}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {r.area} · Tabelog {r.tabelogRating?.toFixed(2) ?? '—'} · Google ★{r.googleRating}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          <select
                            className="sort-select"
                            value={day}
                            onChange={(e) => {
                              persistSaved({ ...saved, [id]: { day: e.target.value } });
                            }}
                          >
                            {['待定', 'Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'].map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <a
                            href={buildGoogleMapsUrl(r)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-icon"
                            title="喺 Google Maps 開啟"
                          >
                            🧭
                          </a>
                          <button
                            type="button"
                            className="btn btn-icon"
                            onClick={() => toggleSave(id)}
                            title="移除"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            <div className="modal-foot">
              <button
                type="button"
                className="reset-link"
                style={{ color: 'var(--text-muted)' }}
                onClick={() => {
                  persistSaved({});
                  showToast('已清空食單');
                }}
              >
                清空食單
              </button>
              <button type="button" className="btn btn-primary" onClick={exportItinerary}>
                📋 一鍵複製完整行程清單
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Threads Post Modal (Real POST /api/submit) */}
      {submitModalOpen && (
        <div className="modal-backdrop" onClick={() => setSubmitModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>貼 Threads 報料（AI 解析＋自動上地圖）</h2>
                <p>貼上脆友東京美食貼文，後端會即時以 AI 抽取資料、定位並寫入地圖資料庫</p>
              </div>
              <button type="button" className="btn btn-icon" onClick={() => setSubmitModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div>
                <div className="field-label" style={{ color: 'var(--text-muted)' }}>
                  快速試玩範例（撳一下自動填入）：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {SAMPLE_POSTS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className="btn"
                      onClick={() => {
                        setSubmitUrl(s.url);
                        setSubmitText(s.text);
                        setSubmitTabelog(s.tabelog);
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label" htmlFor="subUrl">
                  Threads 貼文連結（選填）
                </label>
                <input
                  id="subUrl"
                  className="field-input"
                  value={submitUrl}
                  onChange={(e) => setSubmitUrl(e.target.value)}
                  placeholder="https://www.threads.net/@username/post/..."
                />
              </div>

              <div>
                <label className="field-label" htmlFor="subText">
                  Threads 貼文內容（必填）
                </label>
                <textarea
                  id="subText"
                  className="field-textarea"
                  value={submitText}
                  onChange={(e) => setSubmitText(e.target.value)}
                  placeholder="貼上 Threads 網友嘅東京美食心得（含店名、地點、必點菜式）..."
                />
              </div>

              <div>
                <label className="field-label" htmlFor="subTabelog">
                  Tabelog 參考評分（選填，例：3.65）
                </label>
                <input
                  id="subTabelog"
                  type="number"
                  step="0.01"
                  min="2.5"
                  max="5.0"
                  className="field-input"
                  value={submitTabelog}
                  onChange={(e) => setSubmitTabelog(e.target.value)}
                  placeholder="留空亦可，系統會自動產生該店 Tabelog 搜尋連結"
                />
              </div>
            </div>

            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setSubmitModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSubmitting}
                onClick={handleSubmitPost}
              >
                {isSubmitting ? 'AI 解析定位中…' : '✨ AI 解析並加入地圖'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Threads Official API & Auto-Sync Status Modal */}
      {syncModalOpen && (
        <div className="modal-backdrop" onClick={() => setSyncModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>🧵 Threads 官方 API 定時同步狀態</h2>
                <p>系統透過 Vercel Cron / GitHub Actions 定時抓取公開東京美食 Threads 貼文</p>
              </div>
              <button type="button" className="btn btn-icon" onClick={() => setSyncModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div className="status-grid">
                <div className="status-item">
                  <strong>Meta Threads API</strong>
                  <span style={{ color: syncStatus.integrations.threadsApi ? 'var(--green)' : 'var(--amber)' }}>
                    {syncStatus.integrations.threadsApi ? '● 已連線 (GET /keyword_search)' : '○ 待設定 THREADS_ACCESS_TOKEN'}
                  </span>
                </div>
                <div className="status-item">
                  <strong>AI 貼文結構化解析</strong>
                  <span style={{ color: syncStatus.integrations.aiExtractor ? 'var(--green)' : 'var(--amber)' }}>
                    {syncStatus.integrations.aiExtractor
                      ? `● 已啟用 (${syncStatus.integrations.aiExtractor.toUpperCase()})`
                      : '○ 本地規則引擎（可加 GEMINI_API_KEY）'}
                  </span>
                </div>
                <div className="status-item">
                  <strong>Google Maps JS 地圖</strong>
                  <span style={{ color: syncStatus.integrations.googleMapsJs ? 'var(--green)' : 'var(--amber)' }}>
                    {syncStatus.integrations.googleMapsJs
                      ? '● 已連線 (原生 Google Maps + 鐵路層)'
                      : '○ 待設定 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY'}
                  </span>
                </div>
                <div className="status-item">
                  <strong>Google Places 定位補全</strong>
                  <span style={{ color: syncStatus.integrations.googlePlaces ? 'var(--green)' : 'var(--amber)' }}>
                    {syncStatus.integrations.googlePlaces ? '● 已啟用 (Places New API)' : '○ 區域基準定位（可加 GOOGLE_PLACES_API_KEY）'}
                  </span>
                </div>
                <div className="status-item">
                  <strong>資料庫儲存</strong>
                  <span style={{ color: 'var(--green)' }}>
                    ● {syncStatus.storage === 'supabase' ? 'Supabase Postgres 雲端' : '本機 JSON 資料庫'}（{syncStatus.totalRestaurants} 間）
                  </span>
                </div>
              </div>

              <div className="detail-section" style={{ fontSize: '12px' }}>
                <div>
                  <strong>最近同步紀錄：</strong>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {syncStatus.lastSyncAt
                      ? new Date(syncStatus.lastSyncAt).toLocaleString('zh-HK')
                      : '尚未執行自動排程'}
                  </span>
                </div>
                {syncStatus.lastSyncSummary && (
                  <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
                    {syncStatus.lastSyncSummary}
                  </p>
                )}
                {syncResultMsg && (
                  <div
                    style={{
                      marginTop: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    {syncResultMsg}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-foot">
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                排程接口：<code>/api/cron/sync-threads</code>
              </span>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSyncing}
                onClick={handleRunManualSync}
              >
                {isSyncing ? '同步中…' : '🔄 立即測試同步'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
