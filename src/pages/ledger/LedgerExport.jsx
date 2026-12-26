import React from "react";
import useLedgerStorage from "./useLedgerStorage";
import { DEFAULT_WALLETS, validTransactions, validWallets } from "./ledgerData";

const SPREADSHEET_HEADERS = ["ID", "Date", "Type", "Amount", "Category", "Note", "Currency", "Wallet", "From wallet", "To wallet"].join("\t");
const CURRENCY = "TWD";
const EMPTY_TRANSACTIONS = [];
const validPending = value => value === null || Boolean(value && Array.isArray(value.ids) && value.ids.every(id => typeof id === "string"));
function localDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function escapeCell(value) {
    return String(value ?? "").replace(/[\t\r\n]+/g, " ");
}

function exportText(transactions, wallets) {
    const name = id => wallets.get(id)?.name || "";
    const rows = transactions.map(({ id, date, type, amount, category, note, currency, walletId, fromWalletId, toWalletId }) => [
            id,
            date,
            type === "income" ? "Income" : type === "transfer" ? "Transfer" : "Expense",
            amount,
            category,
            note,
            currency || CURRENCY, name(walletId), name(fromWalletId), name(toWalletId)
        ]);
    return rows.map(row => row.map(escapeCell).join("\t")).join("\n");
}

export default function LedgerExport({ token }) {
    const [transactions, writeTransactions, transactionError] = useLedgerStorage(`ledgerTransactions-${token}`, EMPTY_TRANSACTIONS, validTransactions);
    const [wallets, , walletError] = useLedgerStorage(`ledgerWallets-${token}`, DEFAULT_WALLETS, validWallets);
    const [pendingExport, writePending, pendingError, isPendingCurrent] = useLedgerStorage(`ledgerPendingExport-${token}`, null, validPending);
    const walletMap = React.useMemo(() => new Map(wallets.map(wallet => [wallet.id, wallet])), [wallets]);
    const [showHeaderText, setShowHeaderText] = React.useState(false);
    const [saveError, setStorageError] = React.useState("");
    const [message, setMessage] = React.useState("");
    const [exportEndDate, setExportEndDate] = React.useState(() => localDate());
    const [temporaryPending, setTemporaryPending] = React.useState(null);
    const activePending = pendingExport || temporaryPending;
    React.useEffect(() => {
        if (pendingExport) setTemporaryPending(null);
    }, [pendingExport]);
    const exportTextArea = React.useRef(null);
    const storageError = transactionError || walletError || pendingError || saveError;
    const saveTransactions = next => {
        if (writeTransactions(next).ok) { setStorageError(""); return true; }
        setStorageError("Could not save. Storage may be full or changed in another tab. Review the latest data before retrying.");
        return false;
    };
    const savePendingExport = (next) => {
        const result = writePending(next);
        if (result.ok) {
            setStorageError("");
            return result;
        }
        setStorageError(result.reason === "changed" ? "" : "Could not save the export status. Review storage and retry.");
        return result;
    };

    const exportableTransactions = React.useMemo(() => transactions
        .filter(item => !item.exportedAt && item.date <= exportEndDate)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    [transactions, exportEndDate]);
    const earliestTransactionDate = transactions.reduce((earliest, item) => (
        !earliest || item.date < earliest ? item.date : earliest
    ), "");
    React.useEffect(() => {
        if (earliestTransactionDate && exportEndDate && exportEndDate < earliestTransactionDate) {
            setExportEndDate(earliestTransactionDate);
        }
    }, [earliestTransactionDate, exportEndDate]);

    const prepareExport = async () => {
        const batch = exportableTransactions;
        if (!batch.length) {
            setMessage("There are no transactions to export through this date.");
            return;
        }
        const nextPending = { ids: batch.map(item => item.id), createdAt: new Date().toISOString() };
        const saved = savePendingExport(nextPending);
        if (!saved.ok) {
            setTemporaryPending(null);
            if (saved.reason === "write-failed" && isPendingCurrent(null)) {
                setTemporaryPending(nextPending);
                setStorageError("Export status could not be saved. Keep this page open and copy the rows below manually.");
            } else {
                setMessage("The pending export changed or could not be verified. Review the displayed batch before retrying.");
            }
            return;
        }
        if (!isPendingCurrent(nextPending)) {
            setMessage("The pending export changed. Review the displayed batch before copying.");
            return;
        }
        try {
            await navigator.clipboard.writeText(exportText(batch, walletMap));
            if (!isPendingCurrent(nextPending)) {
                setMessage("The pending export changed while copying. Check the displayed batch and clipboard before pasting.");
                return;
            }
            setMessage(`Copied ${batch.length} transactions. Paste them into Google Sheets, then mark them as exported.`);
        } catch {
            if (!isPendingCurrent(nextPending)) {
                setMessage("The pending export changed. Review the displayed batch before copying.");
                return;
            }
            setMessage("Export text is ready. If it was not copied automatically, select the text below, copy it, and paste it into Google Sheets.");
            requestAnimationFrame(() => exportTextArea.current?.focus());
        }
    };

    const copyColumnHeaders = async () => {
        try {
            await navigator.clipboard.writeText(SPREADSHEET_HEADERS);
            setShowHeaderText(false);
            setMessage("Copied the column headers. Paste them into the first row of a new spreadsheet.");
        } catch {
            setShowHeaderText(true);
            setMessage("Select and copy the header row below, then paste it into the first row of your spreadsheet.");
        }
    };

    const confirmExport = () => {
        if (!activePending) return;
        if (!isPendingCurrent(pendingExport)) {
            setTemporaryPending(null);
            setMessage("The pending export changed. Review the displayed batch before confirming.");
            return;
        }
        const idSet = new Set(activePending.ids);
        const exportedAt = new Date().toISOString();
        const next = transactions.map(item => idSet.has(item.id) ? { ...item, exportedAt } : item);
        if (!saveTransactions(next)) return;
        if (temporaryPending && !pendingExport) {
            setTemporaryPending(null);
            setMessage(`Marked ${idSet.size} transactions as exported. Wallet history is retained.`);
        } else if (savePendingExport(null).ok) {
            setTemporaryPending(null);
            setMessage(`Marked ${idSet.size} transactions as exported. Wallet history is retained.`);
        }
    };

    const cancelExport = () => {
        if (temporaryPending && !pendingExport) {
            setTemporaryPending(null);
            setStorageError("");
            setMessage("Export cancelled. Transactions remain on this device.");
        } else if (savePendingExport(null).ok) {
            setTemporaryPending(null);
            setMessage("Export cancelled. Transactions remain on this device.");
        }
    };

    const transactionMap = React.useMemo(() => new Map(transactions.map(item => [item.id, item])), [transactions]);
    const pendingTransactions = activePending
        ? activePending.ids.map(id => transactionMap.get(id)).filter(Boolean)
        : [];
    const pendingText = activePending ? exportText(pendingTransactions, walletMap) : "";

    const copyPending = async () => {
        if (!isPendingCurrent(pendingExport)) {
            setTemporaryPending(null);
            setMessage("The pending export changed. Review the displayed batch before copying.");
            return;
        }
        try {
            await navigator.clipboard.writeText(pendingText);
            if (!isPendingCurrent(pendingExport)) {
                setMessage("The pending export changed while copying. Check the displayed batch and clipboard before pasting.");
                return;
            }
            setMessage("Copied the pending export again.");
        } catch {
            if (!isPendingCurrent(pendingExport)) {
                setTemporaryPending(null);
                setMessage("The pending export changed. Review the displayed batch before copying.");
                return;
            }
            exportTextArea.current?.focus();
            exportTextArea.current?.select();
            setMessage("Copy the selected text, then paste it into Google Sheets.");
        }
    };

    return (
        <section className="settings-section" aria-label="Ledger export">
            {storageError && <p role="alert">{storageError}</p>}
            {message && <p role="status">{message}</p>}
            <section className="ledger-section" aria-labelledby="export-title">
                <h2 id="export-title">Ledger · Export to Google Sheets</h2>
                <p className="ledger-help">Export all transactions from the earliest recorded date{earliestTransactionDate ? ` (${earliestTransactionDate})` : ""} through the selected date. Transaction exports contain data rows only, so appending them will not repeat headers. Copy the headers once when setting up a new spreadsheet.</p>
                <div className="ledger-filters ledger-export-filters">
                    <label>Export through date<input type="date" min={earliestTransactionDate || undefined} value={exportEndDate} onChange={event => {
                        const nextDate = event.target.value;
                        setExportEndDate(earliestTransactionDate && nextDate && nextDate < earliestTransactionDate ? earliestTransactionDate : nextDate);
                    }} /></label>
                </div>
                <div className="ledger-actions">
                    <button type="button" className="ledger-secondary-button" onClick={copyColumnHeaders}>Copy column headers</button>
                    {showHeaderText && <textarea aria-label="Spreadsheet column headers" readOnly value={SPREADSHEET_HEADERS} rows={2} onFocus={event => event.target.select()} />}
                </div>
                {activePending ? (
                    <div className="ledger-pending-export">
                        <p role="status">{activePending.ids.length} transactions are waiting for paste confirmation. This batch is locked from edits and deletion.</p>
                        <textarea ref={exportTextArea} aria-label="Spreadsheet export data" readOnly value={pendingText} rows={Math.min(8, Math.max(3, activePending.ids.length + 1))} onFocus={event => event.target.select()} />
                        <div className="ledger-actions">
                            <button type="button" onClick={copyPending}>Copy again</button>
                            <button type="button" onClick={confirmExport}>Pasted successfully — mark as exported</button>
                            <button type="button" className="ledger-secondary-button" onClick={cancelExport}>Cancel export and keep transactions</button>
                        </div>
                        <p className="ledger-help">Confirm after pasting the rows. Exported transactions remain in wallet history and are excluded from future exports.</p>
                    </div>
                ) : (
                    <button type="button" onClick={prepareExport} disabled={!exportableTransactions.length}>Export through date</button>
                )}
            </section>

        </section>
    );
}
