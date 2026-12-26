# 專案架構

## 技術組成

| 項目 | 目前確認內容 |
| --- | --- |
| 建置工具 | Vite |
| UI | React、React DOM 19.3.1 |
| 路由 | React Router DOM 7.18.7，入口使用 `HashRouter` |
| 樣式 | `src/assets/App.css` |
| 狀態 | React Context（登入狀態）及 React Hooks；頁面資料使用瀏覽器 `localStorage` |
| 測試 | Vitest 5.1.2、jsdom 31.0.1、React Testing Library 16.3.3 |
| 外部服務 | Dashboard 使用 Open-Meteo Forecast API，Cloud Player 使用 Google Drive API |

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
- `src/utils/`：產生習慣追蹤使用的本週日期。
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
5. 一般資料頁以 `useStorage` 將狀態 JSON 化後保存於 localStorage，例如 `habitlist${token}`、`workTime${token}`。Ledger 使用 `useLedgerStorage` 管理交易、錢包、分類與待確認匯出批次。專案沒有伺服器資料庫或 API 身分驗證。

登入與密碼檢查完全在客戶端，localStorage 亦可由使用者修改；此實作只能視為示範流程，不是安全認證。

## 頁面與外部資料

- **Dashboard**：計算年、月、週、日進度；包含 Weather 元件。
- **Weather**：依程式碼內的 Xihu 與 Nantun 經緯度載入目前天氣及三日預報；載入期間顯示提示，請求失敗或沒有預報資料時顯示說明與重試按鈕。
- **HabitTrack**：習慣名稱與週日至週六的勾選狀態保存於 localStorage。可新增、編輯、刪除及手動清除本週勾選。勾選狀態以星期儲存，切換週次時不會自動清除。
- **Ledger**：依登入名稱將交易、分類與錢包保存於 `localStorage`。預設提供現金、銀行及悠遊卡錢包，可調整名稱與期初餘額或新增錢包。收入與支出選擇錢包，轉帳與儲值各記一筆，並排除於收支統計。交易清單預設顯示收支，可切換至所有紀錄或指定錢包歷史。舊交易保留為未指定錢包，設定期初餘額時需自行核對現有現金與帳戶餘額。匯出至試算表並確認後會標記已匯出，保留歷史供錢包餘額計算，後續匯出排除已標記資料。頁面會提示儲存空間用量及讀寫錯誤。跨分頁寫入前會檢查資料是否變更，瀏覽器的 `localStorage` 不提供原子比較寫入。舊 `meallist${token}` 和 `mealsConfig${token}` 資料不遷移，可經二次確認清除。
- **Worksignin**：上班時間設定與最近一次打卡時間保存於 localStorage，並計算預估下班時間。重新打卡需確認；畫面上的目前時間每分鐘更新。
- **WorkoutTimer**：清單及計時流程使用 `src/data/workouttimer.js` 的靜態資料；`:tid` 對應資料 id。可開始、暫停及重新開始計時，並以狀態訊息回報開始、暫停或完成；找不到計時資料或步驟時顯示返回清單的提示。
- **Login**：帳號與密碼欄位為必填；密碼不符時顯示錯誤訊息。
- **Settings**：管理 Google Drive 播放器的 API Key 與資料夾 ID；透過 `useStorage` 依登入名稱保存於目前瀏覽器的 `localStorage`，沿用 `drivePlayerSettings-${token}` 儲存鍵。API Key 欄位以密碼欄位遮蔽顯示，但資料仍以未加密形式存於瀏覽器。頁面提供前往 Cloud Player 的連結。
- **Cloud Player**：從上述設定讀取 Google Drive API Key 與資料夾 ID，載入資料夾內的 MP3、MP4 檔案播放。支援播放與暫停、切換曲目、進度調整及循環、單曲循環、隨機模式。尚未設定或載入失敗時提供 Settings 入口。此 API Key 模式需資料夾與媒體檔案可公開讀取。Google 試算表匯出採複製貼上。

Settings 的資料匯出區提供 Ledger 試算表批次匯出、習慣與打卡資料複製，以及 JSON 下載。JSON 包含目前帳號的帳本交易、錢包、分類、待確認匯出狀態、習慣與打卡資料，排除登入狀態及 Drive 設定。目前沒有 JSON 還原功能。習慣與打卡只包含現有儲存狀態。

`src/data/weather.js` 對 `https://api.open-meteo.com/v1/forecast` 發出 `fetch`，傳送緯度、經度、每日欄位、時間格式、預報天數及時區，並將回傳值轉換成元件使用的欄位。程式碼沒有配置 API key 或環境變數。API 可用性及實際回應未於本次檢查驗證。

## 品質與部署設定

- 沒有獨立 lint script 或 Prettier 設定檔。
- 測試由 `npm test` 執行，使用 Vitest、jsdom 與 React Testing Library；涵蓋登入與路由、導覽、`useStorage`、習慣追蹤、Ledger、打卡、Settings 與 Cloud Player，以及天氣資料請求。案例數以目前測試檔及實際執行輸出為準。
- `.github/workflows/ci.yml` 在針對 `main` 的 Pull Request 與推送時執行 `npm ci`、`npm test` 和 `npm run build`。推送 `main` 且檢查成功後，會將 `build/` 發布至 GitHub Pages。已確認一次推送至 `main` 的測試建置與部署工作成功。
- GitHub Pages 使用 GitHub Actions 發布 `build/`。Vite `base` 為 `/toolbox/`，`HashRouter` 支援以 hash 表示前端路徑。
