'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { Restaurant } from '@/types/restaurant';

export type PinScoreMode = 'tabelog' | 'google' | 'threads';

interface TokyoLeafletMapProps {
  restaurants: Restaurant[];
  selectedId: string | null;
  savedIds: Record<string, { day: string }>;
  theme: 'light' | 'dark';
  areaFilter: string;
  onSelect: (id: string) => void;
}

// JR Yamanote Line approximate loop coordinates for traveler orientation
const YAMANOTE_LOOP: [number, number][] = [
  [35.6812, 139.7671], // Tokyo
  [35.6916, 139.7709], // Kanda
  [35.6984, 139.7731], // Akihabara
  [35.7141, 139.7774], // Ueno
  [35.7278, 139.7709], // Nippori
  [35.7365, 139.7469], // Komagome
  [35.7295, 139.7109], // Ikebukuro
  [35.7123, 139.7038], // Takadanobaba
  [35.6896, 139.7006], // Shinjuku
  [35.6702, 139.7027], // Harajuku
  [35.658, 139.7016],  // Shibuya
  [35.6467, 139.7101], // Ebisu
  [35.634, 139.7158],  // Meguro
  [35.6285, 139.7388], // Shinagawa
  [35.6556, 139.7567], // Hamamatsucho
  [35.6664, 139.7583], // Shimbashi
  [35.6812, 139.7671]  // Back to Tokyo
];

const TOKYO_CENTER: [number, number] = [35.6812, 139.736];

function formatCompactLikes(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

export default function TokyoLeafletMap({
  restaurants,
  selectedId,
  savedIds,
  theme,
  areaFilter,
  onSelect
}: TokyoLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const yamanoteLayerRef = useRef<L.Polyline | null>(null);

  const [pinMode, setPinMode] = useState<PinScoreMode>('tabelog');
  const [tileStyle, setTileStyle] = useState<'voyager' | 'osm'>('voyager');
  const [showYamanote, setShowYamanote] = useState<boolean>(true);

  // 1. Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: TOKYO_CENTER,
      zoom: 12,
      zoomControl: false,
      preferCanvas: true
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    yamanoteLayerRef.current = L.polyline(YAMANOTE_LOOP, {
      color: '#3a9b5c',
      weight: 3.5,
      opacity: 0.65,
      dashArray: '8 6'
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      yamanoteLayerRef.current = null;
    };
  }, []);

  // 2. Switch free map tiles cleanly based on theme & style
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    let url = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
    let attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';

    if (tileStyle === 'osm') {
      url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
      attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    } else if (theme === 'dark') {
      url = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
    }

    tileLayerRef.current = L.tileLayer(url, {
      attribution,
      maxZoom: 19
    }).addTo(map);
  }, [theme, tileStyle]);

  // 3. Toggle Yamanote line ring overlay
  useEffect(() => {
    const map = mapRef.current;
    const line = yamanoteLayerRef.current;
    if (!map || !line) return;
    if (showYamanote) {
      if (!map.hasLayer(line)) line.addTo(map);
    } else if (map.hasLayer(line)) {
      map.removeLayer(line);
    }
  }, [showYamanote]);

  // 4. Render restaurant markers whenever data, selection, saved state, or pin mode changes
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    restaurants.forEach((r) => {
      const isSelected = r.id === selectedId;
      const isSaved = Boolean(savedIds[r.id]);

      let metricLabel = '';
      if (pinMode === 'tabelog') {
        metricLabel = r.tabelogRating ? `食 ${r.tabelogRating.toFixed(2)}` : `★ ${r.googleRating.toFixed(1)}`;
      } else if (pinMode === 'google') {
        metricLabel = `★ ${r.googleRating.toFixed(1)}`;
      } else {
        metricLabel = `🔥 ${formatCompactLikes(r.threadsLikes)}`;
      }

      const icon = L.divIcon({
        className: 'custom-food-pin',
        iconSize: [0, 0],
        html: `<div class="food-pin-pill ${pinMode === 'tabelog' ? 'tabelog-mode' : ''} ${isSelected ? 'selected' : ''} ${isSaved ? 'saved-pin' : ''}">
          <span>${r.emoji}</span>
          <span>${metricLabel}</span>
        </div>`
      });

      const marker = L.marker([r.lat, r.lng], {
        icon,
        zIndexOffset: isSelected ? 1000 : r.hotThisWeek ? 200 : 0
      });

      const tabelogText = r.tabelogRating ? `Tabelog <b>${r.tabelogRating.toFixed(2)}</b>` : 'Tabelog 待補';
      marker.bindTooltip(
        `<div style="font-size:12px;line-height:1.45;min-width:170px;">
          <div style="font-weight:800;margin-bottom:2px;">${r.emoji} ${r.nameZh}</div>
          <div style="color:#666;">${tabelogText} · Google ★${r.googleRating} · ${r.priceLabel}</div>
          <div style="color:#d94f3d;font-weight:600;margin-top:2px;">必食：${r.mustOrder[0] || ''}</div>
        </div>`,
        { direction: 'top', offset: [0, -30], opacity: 0.96 }
      );

      marker.on('click', () => onSelect(r.id));
      marker.addTo(layer);
    });
  }, [restaurants, selectedId, savedIds, pinMode, onSelect]);

  // 5. Smoothly fly to selected restaurant
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const target = restaurants.find((r) => r.id === selectedId);
    if (!target) return;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 15), {
      duration: 0.65
    });
  }, [selectedId, restaurants]);

  // 6. Fit map bounds smoothly when switching Tokyo areas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || selectedId) return;
    if (areaFilter === '全部' || restaurants.length === 0) {
      map.flyTo(TOKYO_CENTER, 12, { duration: 0.55 });
      return;
    }
    const bounds = L.latLngBounds(restaurants.map((r) => [r.lat, r.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 15, animate: true });
  }, [areaFilter, restaurants, selectedId]);

  const handleRecenter = () => {
    mapRef.current?.flyTo(TOKYO_CENTER, 12, { duration: 0.5 });
  };

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {/* Top Overlay: Pin Rating Mode Switcher + Yamanote + Tile Style */}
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
            className={`map-chip-btn ${showYamanote ? 'active-green' : ''}`}
            onClick={() => setShowYamanote((v) => !v)}
            title="顯示／隱藏 JR 山手線環狀線"
          >
            🚃 山手線
          </button>
          <button
            type="button"
            className="map-chip-btn"
            onClick={() => setTileStyle((s) => (s === 'voyager' ? 'osm' : 'voyager'))}
            title="切換地圖圖層（免費 Carto / OpenStreetMap）"
          >
            🗺️ {tileStyle === 'voyager' ? '簡約圖層' : '詳細街道'}
          </button>
          <button
            type="button"
            className="map-chip-btn"
            onClick={handleRecenter}
            title="回到東京全景"
          >
            ⌖ 全景
          </button>
        </div>
      </div>
    </div>
  );
}
