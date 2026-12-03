# 東京搵食圖鑑（Tokyo Food Map）

一個公開畀大家用嘅 **東京美食地圖網站**：結合 **Threads 官方 API 定時自動抓取**、**AI 排隊攻略整理**、**Tabelog × Google Maps 口碑對照**，並採用 **完全免費嘅 Leaflet 地圖＋一鍵跳去 Google Maps 導航**。

---

## 核心功能

1. **免費互動東京地圖（Leaflet + CartoDB / OpenStreetMap）**
   - 零地圖瀏覽費，支援切換「簡約圖層 / 詳細街道」及深淺色模式
   - 內置 **JR 山手線環狀線參考圖層**，自由行睇位超直覺
   - 地圖標記即時切換顯示：**Tabelog 分** / **Google 分** / **Threads 熱度**
   - 每間店提供一鍵 **「喺 Google Maps 開啟導航」** 及 **「去 Tabelog 睇評價／預約」**

2. **Tabelog × Google × Threads 三方評分對照**
   - 支援「🏆 Tabelog 3.5+」快捷篩選及「Tabelog 最高分」排序
   - 自動分析「日本本地人 vs 遊客評分差」（例如辨識雙料百名店、本地私藏高分店、遊客打卡人氣店）
   - 內置新手友善嘅 Tabelog 評分標準指南（3.5+ = 全日本 Top 3%，3.7+ = 百名店級）

3. **Meta Threads 官方 API 定時自動抓取管線**
   - `GET /api/cron/sync-threads`：直接呼叫 Meta Threads 官方 `GET /keyword_search` 搜尋東京美食熱門貼文
   - 透過 **Gemini / OpenAI API** 自動抽出日文店名、區域、必點菜式、排隊避雷貼士
   - 透過 **Google Places API (New)** 補齊準確經緯度與地址並寫入資料庫（快取儲存，唔會重複收費）
   - 內置 `vercel.json`（Vercel 每日 Cron）及 `.github/workflows/sync-threads.yml`（GitHub Actions 每日兩次排程）

4. **用家友善設計**
   - 實時東京時間（JST）自動判斷「依家營業中」
   - 「我的東京食單」支援 Day 1–5 行程編排，一鍵複製含 Google Maps + Tabelog 連結嘅清單貼去 WhatsApp / Notion
   - 支援脆友透過「貼 Threads 報料」即時解析新增餐廳

---

## 本機啟動

```bash
npm install
cp .env.example .env.local
npm run dev
```

開啟瀏覽器進入 `http://localhost:3000` 即可使用（即使 `.env.local` 全部留空，網站亦會以內置 19 間東京名店同本機 JSON 資料庫完整運行）。

---

## 免費上線部署步驟（Vercel + Supabase）

### 步驟 1：建立免費 Supabase 資料庫
1. 前往 [Supabase](https://supabase.com) 建立免費專案。
2. 打開 **SQL Editor**，貼上並執行 [`supabase/schema.sql`](supabase/schema.sql)。
3. 在 **Project Settings → API** 複製 `Project URL` 與 `service_role` key。

### 步驟 2：設定 Meta Threads 官方 API（自動抓取）
1. 前往 [Meta for Developers](https://developers.facebook.com/) 建立 App，選擇 **Threads API** 用例。
2. 申請並通過 **`threads_keyword_search`** 權限審批（App Review），並生成 60 日長效 User Access Token（可定期透過 `src/lib/threads-api.ts` 內的 `refreshThreadsLongLivedToken` 續期）。

### 步驟 3：申請 AI 與定位 API Key
- **Gemini API**（免費額度極充裕）：於 [Google AI Studio](https://aistudio.google.com/) 取得 `GEMINI_API_KEY`（亦可用 `OPENAI_API_KEY`）。
- **Google Places API (New)**：於 Google Cloud 啟用 Places API (New) 並取得 `GOOGLE_PLACES_API_KEY`（每月有免費額度，且每間新店只查詢一次並存入 Supabase）。

### 步驟 4：一鍵部署到 Vercel
1. 將此專案 Push 到你的 GitHub Repo。
2. 在 [Vercel](https://vercel.com) 匯入該 Repo，於 **Environment Variables** 填入 `.env.example` 中的變數（記得設定 `CRON_SECRET`）。
3. 按下 **Deploy** 即可公開上線！`vercel.json` 會自動啟用每日定時抓取（若想一日抓取多次，亦可啟用 `.github/workflows/sync-threads.yml`，在 GitHub Repo Secrets 填入 `SITE_URL` 與 `CRON_SECRET`）。
