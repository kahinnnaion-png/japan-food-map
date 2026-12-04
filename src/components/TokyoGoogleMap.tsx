'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Restaurant } from '@/types/restaurant';

export type PinScoreMode = 'tabelog' | 'google' | 'threads';

interface TokyoGoogleMapProps {
  restaurants: Restaurant[];
  selectedId: string | null;
  savedIds: Record<string, { day: string }>;
  theme: 'light' | 'dark';
  areaFilter: string;
  onSelect: (id: string) => void;
}

const FallbackLeafletMap = dynamic(() => import('./TokyoLeafletMap'), {
  ssr: false
});

const TOKYO_CENTER = { lat: 35.6812, lng: 139.736 };

// Refined dark mode style for Google Maps Tokyo view
const DARK_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#1b1f27' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1b1f27' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9ca3af' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#e5e7eb' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#8b95a5' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1f2f27' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b313d' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#394152' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#283244' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#122030' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#60a5fa' }] }
];

const LIGHT_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { featureType: 'poi.business', elementType: 'labels', stylers: [{ visibility: 'off' }] }
];

let gmapsLoadPromise: Promise<typeof google> | null = null;
let loadedKey: string | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<typeof google> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.google?.maps && loadedKey === apiKey) {
    return Promise.resolve(window.google);
  }
  if (gmapsLoadPromise && loadedKey === apiKey) {
    return gmapsLoadPromise;
  }

  loadedKey = apiKey;
  gmapsLoadPromise = new Promise((resolve, reject) => {
    // Remove previous script if switching keys
    const existing = document.getElementById('google-maps-js-sdk');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'google-maps-js-sdk';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&language=zh-HK&region=JP&v=weekly`;

    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google);
      } else {
        reject(new Error('Google Maps SDK 載入失敗'));
      }
    };
    script.onerror = () => reject(new Error('無法連線至 Google Maps API'));
    document.head.appendChild(script);
  });

  return gmapsLoadPromise;
}

function formatCompactLikes(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

interface CustomPinHandle {
  setMap: (map: google.maps.Map | null) => void;
}

function createFoodPinOverlay(
  gmaps: typeof google.maps,
  params: {
    restaurant: Restaurant;
    pinMode: PinScoreMode;
    isSelected: boolean;
    isSaved: boolean;
    onClick: () => void;
    onHover: (r: Restaurant | null, el: HTMLElement | null) => void;
  }
): CustomPinHandle {
  class FoodPinOverlay extends gmaps.OverlayView {
    private container: HTMLDivElement | null = null;

    onAdd() {
      const { restaurant: r, pinMode, isSelected, isSaved, onClick, onHover } = params;
      let metricLabel = '';
      if (pinMode === 'tabelog') {
        metricLabel = r.tabelogRating ? `食 ${r.tabelogRating.toFixed(2)}` : `★ ${r.googleRating.toFixed(1)}`;
      } else if (pinMode === 'google') {
        metricLabel = `★ ${r.googleRating.toFixed(1)}`;
      } else {
        metricLabel = `🔥 ${formatCompactLikes(r.threadsLikes)}`;
      }

      const wrapper = document.createElement('div');
      wrapper.style.position = 'absolute';
      wrapper.style.cursor = 'pointer';
      wrapper.style.zIndex = isSelected ? '900' : r.hotThisWeek ? '200' : '100';

      const pill = document.createElement('div');
      pill.className = `food-pin-pill ${pinMode === 'tabelog' ? 'tabelog-mode' : ''} ${
        isSelected ? 'selected' : ''
      } ${isSaved ? 'saved-pin' : ''}`;
      pill.innerHTML = `<span>${r.emoji}</span><span>${metricLabel}</span>`;
      wrapper.appendChild(pill);

      wrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      wrapper.addEventListener('mouseenter', () => onHover(r, wrapper));
      wrapper.addEventListener('mouseleave', () => onHover(null, null));

      this.container = wrapper;
      const panes = this.getPanes();
      panes?.overlayMouseTarget.appendChild(wrapper);
    }

    draw() {
      if (!this.container) return;
      const projection = this.getProjection();
      if (!projection) return;
      const pos = projection.fromLatLngToDivPixel(
        new gmaps.LatLng(params.restaurant.lat, params.restaurant.lng)
      );
      if (pos) {
        this.container.style.left = `${pos.x}px`;
        this.container.style.top = `${pos.y}px`;
      }
    }

    onRemove() {
      if (this.container) {
        this.container.remove();
        this.container = null;
      }
    }
  }

  return new FoodPinOverlay();
}

export default function TokyoGoogleMap({
  restaurants,
  selectedId,
  savedIds,
  theme,
  areaFilter,
  onSelect
}: TokyoGoogleMapProps) {
  const envKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const [runtimeKey, setRuntimeKey] = useState<string>('');
  const activeKey = envKey || runtimeKey;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const transitLayerRef = useRef<google.maps.TransitLayer | null>(null);
  const overlaysRef = useRef<CustomPinHandle[]>([]);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);

  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<PinScoreMode>('tabelog');
  const [showTransit, setShowTransit] = useState(true);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  // Optional live-key prompt banner when env key isn't set yet
  const [showKeyBanner, setShowKeyBanner] = useState(true);
  const [keyInputOpen, setKeyInputOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');

  // Load any session-stored test key on client
  useEffect(() => {
    if (envKey) return;
    queueMicrotask(() => {
      try {
        const stored = sessionStorage.getItem('tokyo_gmaps_preview_key');
        if (stored) setRuntimeKey(stored);
      } catch {
        // Ignore
      }
    });
  }, [envKey]);

  // 1. Load Google Maps JS SDK when key is available
  useEffect(() => {
    if (!activeKey) {
      queueMicrotask(() => {
        setSdkReady(false);
        setSdkError(null);
      });
      return;
    }

    let cancelled = false;
    const win = window as unknown as { gm_authFailure?: () => void };
    win.gm_authFailure = () => {
      if (!cancelled) {
        setSdkError('Google Maps API Key 驗證失敗（請確認已啟用 Maps JavaScript API 及帳單設定）');
        setSdkReady(false);
      }
    };

    loadGoogleMapsScript(activeKey)
      .then(() => {
        if (!cancelled) {
          setSdkError(null);
          setSdkReady(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSdkError(err instanceof Error ? err.message : 'Google Maps 載入失敗');
          setSdkReady(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeKey]);

  // 2. Initialize Google Map instance
  useEffect(() => {
    if (!sdkReady || !mapContainerRef.current || !window.google?.maps) return;
    if (mapRef.current) return;

    const gmaps = window.google.maps;
    const map = new gmaps.Map(mapContainerRef.current, {
      center: TOKYO_CENTER,
      zoom: 12,
      mapTypeId: mapType,
      disableDefaultUI: false,
      mapTypeControl: false,
      fullscreenControl: false,
      streetViewControl: true,
      zoomControl: true,
      gestureHandling: 'greedy',
      styles: theme === 'dark' ? DARK_MAP_STYLES : LIGHT_MAP_STYLES
    });

    const transit = new gmaps.TransitLayer();
    if (showTransit) transit.setMap(map);

    infoWindowRef.current = new gmaps.InfoWindow({ disableAutoPan: true });
    transitLayerRef.current = transit;
    mapRef.current = map;

    return () => {
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];
      transitLayerRef.current?.setMap(null);
      infoWindowRef.current?.close();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sdkReady]);

  // 3. Sync dark/light map styles & mapType
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setOptions({
      mapTypeId: mapType,
      styles: mapType === 'roadmap' ? (theme === 'dark' ? DARK_MAP_STYLES : LIGHT_MAP_STYLES) : undefined
    });
  }, [theme, mapType]);

  // 4. Sync native Google Tokyo Transit Layer (JR / Metro / Toei)
  useEffect(() => {
    const map = mapRef.current;
    const transit = transitLayerRef.current;
    if (!map || !transit) return;
    transit.setMap(showTransit ? map : null);
  }, [showTransit]);

  // 5. Render custom HTML food pins on Google Maps
  const handlePinHover = useCallback((r: Restaurant | null) => {
    const map = mapRef.current;
    const iw = infoWindowRef.current;
    if (!map || !iw) return;
    if (!r) {
      iw.close();
      return;
    }
    const tb = r.tabelogRating ? `Tabelog <b>${r.tabelogRating.toFixed(2)}</b>` : 'Tabelog 待查';
    iw.setContent(
      `<div style="font-size:12px;line-height:1.45;color:#1c1b18;padding:2px 4px;max-width:210px;">
        <div style="font-weight:800;margin-bottom:2px;">${r.emoji} ${r.nameZh}</div>
        <div style="color:#555;">${tb} · Google ★${r.googleRating} · ${r.priceLabel}</div>
        <div style="color:#d94f3d;font-weight:600;margin-top:2px;">必食：${r.mustOrder[0] || ''}</div>
      </div>`
    );
    iw.setPosition({ lat: r.lat, lng: r.lng });
    iw.open({ map, shouldFocus: false });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!sdkReady || !map || !window.google?.maps) return;

    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = restaurants.map((r) => {
      const overlay = createFoodPinOverlay(window.google.maps, {
        restaurant: r,
        pinMode,
        isSelected: r.id === selectedId,
        isSaved: Boolean(savedIds[r.id]),
        onClick: () => {
          infoWindowRef.current?.close();
          onSelect(r.id);
        },
        onHover: handlePinHover
      });
      overlay.setMap(map);
      return overlay;
    });
  }, [sdkReady, restaurants, selectedId, savedIds, pinMode, onSelect, handlePinHover]);

  // 6. Smoothly pan/zoom to selected restaurant
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const target = restaurants.find((r) => r.id === selectedId);
    if (!target) return;
    map.panTo({ lat: target.lat, lng: target.lng });
    if ((map.getZoom() ?? 12) < 15) {
      map.setZoom(15);
    }
  }, [selectedId, restaurants]);

  // 7. Auto-fit bounds when switching Tokyo area filter
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps || selectedId) return;
    if (areaFilter === '全部' || restaurants.length === 0) {
      map.panTo(TOKYO_CENTER);
      map.setZoom(12);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    restaurants.forEach((r) => bounds.extend({ lat: r.lat, lng: r.lng }));
    map.fitBounds(bounds, 64);
    const listener = window.google.maps.event.addListenerOnce(map, 'idle', () => {
      if ((map.getZoom() ?? 12) > 15) map.setZoom(15);
    });
    return () => window.google.maps.event.removeListener(listener);
  }, [areaFilter, restaurants, selectedId]);

  const handleApplyPreviewKey = () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    try {
      sessionStorage.setItem('tokyo_gmaps_preview_key', trimmed);
    } catch {
      // Ignore
    }
    setSdkError(null);
    setRuntimeKey(trimmed);
    setKeyInputOpen(false);
  };

  const handleClearPreviewKey = () => {
    try {
      sessionStorage.removeItem('tokyo_gmaps_preview_key');
    } catch {
      // Ignore
    }
    setRuntimeKey('');
    setSdkError(null);
    setSdkReady(false);
  };

  // Graceful Fallback when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not yet configured
  if (!activeKey || sdkError) {
    return (
      <div style={{ width: '100%', height: '100%', position: 'relative' }}>
        <FallbackLeafletMap
          restaurants={restaurants}
          selectedId={selectedId}
          savedIds={savedIds}
          theme={theme}
          areaFilter={areaFilter}
          onSelect={onSelect}
        />

        {showKeyBanner && (
          <div className="gmaps-setup-banner">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ fontSize: '12px', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--text)' }}>
                  {sdkError ? '⚠️ Google Maps API 驗證錯誤' : '🗺️ 已接駁 Google Maps API（等待填入 Key）'}
                </strong>
                <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                  {sdkError
                    ? sdkError
                    : '目前自動以免費預覽地圖顯示；喺 .env.local 填入 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY 即自動切換原生 Google Maps（含東京實時鐵路層＆街景）！'}
                </div>
              </div>
              <button
                type="button"
                className="search-clear"
                style={{ position: 'static', flexShrink: 0 }}
                onClick={() => setShowKeyBanner(false)}
                title="收起提示"
              >
                ✕
              </button>
            </div>

            {keyInputOpen ? (
              <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                <input
                  type="password"
                  className="field-input"
                  style={{ padding: '6px 9px', fontSize: '12px' }}
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="貼上你的 Google Maps JS API Key（僅暫存於此瀏覽器分頁）"
                />
                <button type="button" className="btn btn-primary" onClick={handleApplyPreviewKey}>
                  套用
                </button>
                <button type="button" className="btn" onClick={() => setKeyInputOpen(false)}>
                  取消
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => setKeyInputOpen(true)}>
                  🔑 貼上 Google Maps Key 即時預覽
                </button>
                {runtimeKey && (
                  <button type="button" className="btn" onClick={handleClearPreviewKey}>
                    清除暫存 Key
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

      {!sdkReady && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg)',
            color: 'var(--text-muted)',
            fontSize: '13px',
            zIndex: 500
          }}
        >
          正在載入 Google Maps 東京實景地圖…
        </div>
      )}

      {/* Top Overlay: Pin Score Switcher + Google Transit Layer + Map Type */}
      <div className="map-overlay-top">
        <div className="map-control-bar" role="group" aria-label="地圖標記顯示評分切換">
          <button
            type="button"
            className={`map-chip-btn ${pinMode === 'tabelog' ? 'active-tabelog' : ''}`}
            onClick={() => setPinMode('tabelog')}
          >
            🍽️ Tabelog 分
          </button>
          <button
            type="button"
            className={`map-chip-btn ${pinMode === 'google' ? 'active' : ''}`}
            onClick={() => setPinMode('google')}
          >
            ⭐ Google 分
          </button>
          <button
            type="button"
            className={`map-chip-btn ${pinMode === 'threads' ? 'active' : ''}`}
            onClick={() => setPinMode('threads')}
          >
            🔥 Threads 熱度
          </button>
        </div>

        <div className="map-control-bar">
          <button
            type="button"
            className={`map-chip-btn ${showTransit ? 'active-green' : ''}`}
            onClick={() => setShowTransit((v) => !v)}
            title="開關 Google Maps 原生東京鐵路／地鐵圖層"
          >
            🚇 東京鐵路層
          </button>
          <button
            type="button"
            className="map-chip-btn"
            onClick={() => setMapType((m) => (m === 'roadmap' ? 'hybrid' : 'roadmap'))}
            title="切換街道地圖／衛星視圖"
          >
            🛰️ {mapType === 'roadmap' ? '街道' : '衛星'}
          </button>
          <button
            type="button"
            className="map-chip-btn"
            onClick={() => {
              mapRef.current?.panTo(TOKYO_CENTER);
              mapRef.current?.setZoom(12);
            }}
            title="回到東京全景"
          >
            ⌖ 全景
          </button>
        </div>
      </div>
    </div>
  );
}
