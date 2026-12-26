# Toolbox

以 React 建置的個人日常工具網站，包含儀表板與天氣、習慣追蹤、收支與錢包紀錄、打卡時間計算、運動計時器及 Google Drive 雲端播放器。設定頁提供資料匯出與 JSON 備份。應用程式使用 Vite 建置，並以 HashRouter 管理前端路由。

## 環境需求

- GitHub Actions 使用 Node.js 24。本次本機檢查使用 Node.js 24.22.0、npm 11.19.1。專案尚未透過 `.nvmrc` 或 `engines` 欄位固定 Node.js 版本。
- 依賴版本由 `package-lock.json` 鎖定。安裝時建議使用 `npm ci`。

## 安裝與啟動

```bash
npm ci
npm start
```

開發伺服器預設網址為 <http://localhost:5173>。Vite 提供模組熱更新。

## 可用指令

| 指令 | 用途 |
| --- | --- |
| `npm start` | 啟動開發伺服器 |
| `npm test` | 執行 Vitest 測試 |
| `npm run build` | 建置正式版至 `build/` |
| `npm run preview` | 本機預覽正式建置 |

測試使用 Vitest、jsdom 與 React Testing Library，涵蓋登入與路由、導覽、`useStorage`、習慣追蹤、Ledger 與匯出、打卡、運動計時器、Settings 與 Cloud Player，以及天氣資料請求。測試檔與案例以目前原始碼及 `npm test` 的實際輸出為準。

## 部署

`.github/workflows/ci.yml` 會在推送 `main` 或建立指向 `main` 的 Pull Request 時執行 `npm ci`、`npm test`、`npm run build`。只有推送至 `main` 且測試與建置成功時，才會將 `build/` 自動發布至 GitHub Pages。Pull Request 不會部署。

首次使用時，請在 GitHub repository 的 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。之後推送至 `main` 即可，執行結果可在 **Actions** 查看。網站預期位址為 <https://cifong.github.io/toolbox>；部署結果可在 GitHub Actions 查看。

應用程式使用 `HashRouter`，路由網址包含 `#`。

## 專案文件

- [專案架構](docs/PROJECT_OVERVIEW.md)
- [開發環境與指令](docs/DEVELOPMENT.md)
- [Git 工作流程](docs/GIT_WORKFLOW.md)
- [Codex 專案規範](AGENTS.md)

## Vite 參考資料

- [Vite 文件](https://vite.dev/guide/)
- [Vite 靜態網站部署](https://vite.dev/guide/static-deploy)
- [Vitest 文件](https://vitest.dev/guide/)
- [React 文件](https://react.dev/)
