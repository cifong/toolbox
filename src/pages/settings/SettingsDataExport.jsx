import React from "react";
import LedgerExport from "pages/ledger/LedgerExport";
import { buildBackup, habitsTsv, readHabits, readWork, workTsv } from "./dataExport";

export default function SettingsDataExport({ token }) {
    const [message, setMessage] = React.useState("");
    const [error, setError] = React.useState("");
    const [fallback, setFallback] = React.useState(null);

    async function copyData(kind) {
        setError("");
        setMessage("");
        setFallback(null);
        try {
            const data = kind === "習慣" ? readHabits(token) : readWork(token);
            if (!data || (Array.isArray(data) && !data.length)) {
                setMessage(`目前沒有可匯出的${kind}資料。`);
                return;
            }
            const text = kind === "習慣" ? habitsTsv(data) : workTsv(data);
            try {
                await navigator.clipboard.writeText(text);
                setMessage(`已複製${kind}資料，可貼到試算表。`);
            } catch {
                setFallback({ kind, text });
                setMessage("無法自動複製，請選取下方文字手動複製。");
            }
        } catch (readError) {
            setError(readError.message);
        }
    }

    function downloadBackup() {
        setError("");
        setMessage("");
        setFallback(null);
        try {
            const backup = buildBackup(token);
            const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            try {
                const link = document.createElement("a");
                link.href = url;
                link.download = `toolbox-backup-${backup.exportedAt.slice(0, 10)}.json`;
                link.click();
            } finally {
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            setMessage("已產生 JSON 備份下載。");
        } catch (downloadError) {
            setError(downloadError.message || "無法下載備份。");
        }
    }

    return <>
        <LedgerExport key={token} token={token} />
        <section className="settings-section" aria-labelledby="other-export-title">
            <h2 id="other-export-title">習慣與打卡匯出</h2>
            <p>複製目前的習慣勾選狀態或工時資料，貼到試算表。</p>
            <div className="ledger-actions">
                <button type="button" onClick={() => copyData("習慣")}>複製習慣資料</button>
                <button type="button" onClick={() => copyData("打卡")}>複製打卡資料</button>
            </div>
            {fallback && <textarea aria-label={`${fallback.kind}匯出內容`} readOnly value={fallback.text} rows={4} onFocus={event => event.target.select()} />}
        </section>
        <section className="settings-section" aria-labelledby="backup-title">
            <h2 id="backup-title">JSON 備份</h2>
            <p>下載此帳號的帳本、習慣與打卡資料，包含已匯出的交易。備份不包含登入狀態或 Drive 設定。</p>
            <button type="button" onClick={downloadBackup}>下載 JSON 備份</button>
        </section>
        {message && <p className="settings-message" role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
    </>;
}
