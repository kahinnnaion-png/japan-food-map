# 東京搵食圖鑑（Tokyo Food Map）

一個公開畀大家用嘅 **東京美食地圖網站**：結合 **Google Maps JavaScript API 實景地圖**、**Threads 官方 API 定時自動抓取**、**AI 排隊攻略整理**，以及 **Tabelog × Google Maps 口碑對照**。

---

## 核心功能

1. **Google Maps JavaScript API 原生東京互動地圖**
   - 支援原生 **Google 東京鐵路圖層（`TransitLayer`）**，清晰顯示 JR 山手線、東京 Metro 與都營地鐵線及車站出口
   - 支援 **Google 街景（Street View）**、**街道／衛星混合視圖切換**、深淺色模式自動同步
   - 自訂地圖標記即時切換顯示：**Tabelog 分** / **Google 分** / **Threads 熱度**
   - 若尚未填入 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`，網站會自動優雅降級至預覽地圖（並支援於介面即時貼 Key 預覽，唔會出現空白錯誤頁）

2. **Tabelog × Google × Threads 三方評分對照**
   - 支援「🏆 Tabelog 3.5+」快捷篩選及「Tabelog 最高分」排序
   - 自動分析「日本本地人 vs 遊客評分差」（辨識雙料百名店、本地私藏高分店、遊客打卡人氣店）
   - 內置新手友善嘅 Tabelog 評分標準指南（3.5+ = 全日本 Top 3%，3.7+ = 百名店級）

3. **Meta Threads 官方 API 定時自動抓取管線**
   - `GET /api/cron/sync-threads`：呼叫 Meta Threads 官方 `GET /keyword_search` 搜尋東京美食熱門貼文
   - 透過 **Gemini / OpenAI API** 自動抽出日文店名、區域、必點菜式、排隊避雷貼士
   - 透過 **Google Places API (New)** 補齊準確經緯度與地址並快取寫入資料庫
   - 內置 `vercel.json`（Vercel 每日 Cron）及 `.github/workflows/sync-threads.yml`（GitHub Actions 每日兩次排程）

4. **用家友善旅遊功能**
   - 實時東京時間（JST）自動判斷「依家營業中」
   - 「我的東京食單」支援 Day 1–5 行程編排，一鍵複製含 Google Maps + Tabelog 連結嘅清單貼去 WhatsApp / Notion
   - 支援脆友透過「貼 Threads 報料」即時解析新增餐廳

---

## Google Maps API 設定與安全建議（公開網站必睇）

1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立專案並啟用：
   - **Maps JavaScript API**（前端地圖）
   - **Places API (New)**（後端查餐廳地址/評分，建議另建一條伺服器專用 Key）
2. **為前端 Key（`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`）加上安全限制**：
   - **Application restrictions**：選擇 **Websites (HTTP referrers)**，只允許你的正式網域（例如 `https://your-site.vercel.app/*`）與本機測試 `http://localhost:3000/*`。
   - **API restrictions**：限制此 Key 只可以呼叫 **Maps JavaScript API**。
3. **成本控制**：在 Google Cloud Billing 設定每日配額上限與預算通知（Google Maps 每月各 API 均有免費額度，中小流量網站一般可控制在免費範圍內）。

---

## 本機啟動與免費部署（Vercel + Supabase）

```bash
npm install
cp .env.example .env.local
# 填入 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY 及其他可選變數
npm run dev
```

1. **Supabase**：建立免費專案，在 SQL Editor 執行 [`supabase/schema.sql`](supabase/schema.sql)。
2. **Threads 官方 API**：於 [Meta for Developers](https://developers.facebook.com/) 建立 Threads App 並通過 `threads_keyword_search` 權限審批，取得 `THREADS_ACCESS_TOKEN`。
3. **Vercel**：將 Repo Push 上 GitHub，於 Vercel 匯入並設定 `.env.example` 中的環境變數（包含 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` 與 `CRON_SECRET`），按 **Deploy** 即公開上線！
