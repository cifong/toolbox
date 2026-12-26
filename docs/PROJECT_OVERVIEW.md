# 專案架構

## 技術組成

| 項目 | 目前確認內容 |
| --- | --- |
| 建置工具 | Vite |
| UI | React、React DOM 19.3.1 |
| 路由 | React Router DOM 7.18.5，入口使用 `HashRouter` |
| 樣式 | `src/assets/App.css` |
| 狀態 | React Context（登入狀態）及 React Hooks；頁面資料使用瀏覽器 `localStorage` |
| 測試 | Vitest、jsdom、React Testing Library；涵蓋登入/路由、localStorage、習慣、餐費、打卡及天氣資料 |
| 外部服務 | Dashboard 天氣資料使用 Open-Meteo Forecast API |

版本為目前 lockfile 與安裝目錄確認結果；`package.json` 宣告的是版本範圍。

## 目錄與入口

- `index.html`：Vite 的 HTML 入口，載入 `src/index.jsx`。
- `src/index.jsx`：取得 `#root`、建立 React root，套用 `React.StrictMode` 與 `HashRouter`，渲染 `App`。
- `src/App.jsx`：組合 AuthProvider、導覽、頁首與路由。
- `src/pages/`：功能頁面。
- `src/components/`：共用元件，包括登入 Context provider、導覽、頁首和天氣元件。
- `src/context/`：建立 AuthContext。
- `src/hooks/`：`useAuth`、`useStorage`。
- `src/data/`：天氣請求/轉換邏輯與運動計時器靜態資料。
- `src/utils/`：共用日期工具。
- `src/assets/`：CSS 與 SVG 圖檔。
- `public/`：manifest、圖示與 robots.txt；Vite 將此處資產複製至建置結果。
- `package.json`、`package-lock.json`：依賴、scripts 與鎖定版本。

## 路由

路由由 `src/App.jsx` 定義，外層 `HashRouter` 位於 `src/index.jsx`。

| 路徑 | 頁面 | 存取 |
| --- | --- | --- |
| `/` | Login | 公開 |
| `/login` | Login | 公開 |
| `/dashboard` | Dashboard | ProtectedRoute |
| `/habittrack` | HabitTrack | ProtectedRoute |
| `/ledger` | Ledger | ProtectedRoute |
| `/worksignin` | Worksignin | ProtectedRoute |
| `/workouttimer` | WorkoutTimerIndex | ProtectedRoute |
| `/workouttimer/:tid` | WorkoutTimer | ProtectedRoute |
| `/settings` | Settings | ProtectedRoute |
| `/player` | Cloud Player | ProtectedRoute |
| 其他 | 404 訊息 | 公開 fallback |

## 登入與資料流

1. `AuthProvider` 使用 `useStorage('logininguser', null)` 讀寫登入名稱。
2. Login 頁面以程式內固定字串檢查密碼，然後呼叫 `onLogin`；`fakeAuth` 延遲後以使用者名稱作為 token。
3. `ProtectedRoute` 以 token 是否存在判斷是否導向 `/login`，並保留原路徑；登入後預設前往 `/dashboard`。
4. `Navigation`、`Header` 透過 `useAuth` 讀取 Context；登出將 token 設為 null。
5. 各資料頁以 `useStorage` 將狀態 JSON 化後保存於 localStorage，許多 key 依登入名稱區分，例如 `habitlist${token}`、`meallist${token}`、`workTime${token}`。沒有發現伺服器資料庫或 API 身分驗證。

登入與密碼檢查完全在客戶端，localStorage 亦可由使用者修改；此實作只能視為示範流程，不是安全認證。

## 頁面與外部資料

- **Dashboard**：計算年、月、週、日進度；包含 Weather 元件。
- **Weather**：依程式碼內的 Xihu 與 Nantun 經緯度載入目前及未來三日天氣；載入期間顯示提示，請求失敗或沒有預報資料時顯示說明與重試按鈕。
- **HabitTrack**：習慣名稱與七日勾選狀態保存於 localStorage。清單為空時提示新增方式；新增、勾選及清除本週勾選後，會以即時狀態訊息回報結果。習慣勾選框及編輯、刪除控制有可辨識名稱。
- **Ledger**：依登入名稱將交易、分類與錢包保存於 `localStorage`。預設提供現金、銀行及悠遊卡錢包，可調整名稱與期初餘額或新增錢包。收入與支出選擇錢包，轉帳與儲值各記一筆，並排除於收支統計。交易清單預設顯示收支，可切換至所有紀錄或指定錢包歷史。舊交易保留為未指定錢包，設定期初餘額時需自行核對現有現金與帳戶餘額。匯出至試算表並確認後會標記已匯出，保留歷史供錢包餘額計算，後續匯出排除已標記資料。頁面會提示儲存空間用量及讀寫錯誤。跨分頁寫入前會檢查資料是否變更，瀏覽器的 `localStorage` 不提供原子比較寫入。舊 `meallist${token}` 和 `mealsConfig${token}` 資料不遷移，可經二次確認清除。
- **Worksignin**：上班時間設定與打卡時間保存於 localStorage，並計算預估下班時間。打卡前會檢查時數範圍及工作時間是否大於請假時間；打卡結果或設定錯誤會顯示狀態訊息。
- **WorkoutTimer**：清單及計時流程使用 `src/data/workouttimer.js` 的靜態資料；`:tid` 對應資料 id。可開始、暫停及重新開始計時，並以狀態訊息回報開始、暫停或完成；找不到計時資料或步驟時顯示返回清單的提示。
- **Login**：帳號與密碼欄位為必填；密碼不符時顯示錯誤訊息。
- **Settings**：管理 Google Drive 播放器的 API Key 與資料夾 ID；透過 `useStorage` 依登入名稱保存於目前瀏覽器的 `localStorage`，沿用 `drivePlayerSettings-${token}` 儲存鍵。API Key 欄位以密碼欄位遮蔽顯示，但資料仍以未加密形式存於瀏覽器。頁面提供前往 Cloud Player 的連結。
- **Cloud Player**：從上述設定讀取 Google Drive API Key 與資料夾 ID，載入資料夾內的 MP3、MP4 檔案播放。尚未設定時提供前往 Settings 的入口；讀取資料夾失敗時提供編輯設定入口；成功載入播放清單後不顯示播放器內的編輯入口。此 API Key 模式需資料夾與媒體檔案可公開讀取；私人 Drive 存取需另行整合 Google OAuth。尚未實作 Google 試算表設定同步。

Settings 的資料匯出區提供 Ledger 試算表批次匯出、習慣與打卡資料複製，以及 JSON 下載。JSON 包含目前帳號的帳本交易、錢包、分類、待確認匯出狀態、習慣與打卡資料，排除登入狀態及 Drive 設定。目前沒有 JSON 還原功能。習慣與打卡只包含現有儲存狀態。

`src/data/weather.js` 對 `https://api.open-meteo.com/v1/forecast` 發出 `fetch`，傳送緯度、經度、每日欄位、時間格式、預報天數及時區，並將回傳值轉換成元件使用的欄位。程式碼沒有配置 API key 或環境變數。API 可用性及實際回應未於本次檢查驗證。

## 品質與部署設定

- 沒有獨立 lint script 或 Prettier 設定檔。
- 測試由 `npm test` 執行，使用 Vitest、jsdom 與 React Testing Library；涵蓋登入與路由、導覽、`useStorage`、習慣追蹤、Ledger、打卡、Settings 與 Cloud Player，以及天氣資料請求。案例數以目前測試檔及實際執行輸出為準。
- `.github/workflows/ci.yml` 在針對 `main` 的 Pull Request 與推送時執行 `npm ci`、`npm test` 和 `npm run build`。推送 `main` 且檢查成功後，會將 `build/` 發布至 GitHub Pages。遠端工作流程尚未經 GitHub 實際執行確認。
- GitHub Pages 設定位於 `package.json` 與 `vite.config.mjs`：`homepage` 指向 `https://cifong.github.io/toolbox`，Vite `base` 為 `/toolbox/`，建置輸出至 `build/`。自動發布需在 repository 的 Pages 設定選擇 GitHub Actions。既有手動 `deploy` script 使用 `gh-pages -d build`；`HashRouter` 支援以 hash 表示前端路徑。
