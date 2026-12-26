import React from "react";
import { useAuth } from "hooks/customhooks";
import useLedgerStorage from "./useLedgerStorage";
import { DEFAULT_WALLETS, toCents, storedCents, validTransactions, validWallets, walletBalances } from "./ledgerData";

const BUILT_IN_CATEGORIES = {
    expense: ["Dining", "Transportation", "Home", "Bills", "Medical", "Entertainment", "Shopping", "Other expense"],
    income: ["Salary", "Investment / interest", "Refund", "Other income"]
};
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
const STORAGE_WARNING_BYTES = STORAGE_LIMIT_BYTES * 0.7;
const TRANSACTION_PAGE_SIZE = 50;
const CURRENCY = "TWD";
const SPREADSHEET_HEADERS = ["ID", "Date", "Type", "Amount", "Category", "Note", "Currency", "Wallet", "From wallet", "To wallet"].join("\t");
const EMPTY_TRANSACTIONS = [];
const EMPTY_CATEGORIES = {};
const validCategories = value => Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    ["expense", "income"].every(type => value[type] === undefined || (Array.isArray(value[type]) && value[type].every(item => typeof item === "string"))));
const validPending = value => value === null || Boolean(value && Array.isArray(value.ids) && value.ids.every(id => typeof id === "string"));
const walletKinds = ["cash", "bank", "transit", "other"];

function localDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function formatAmount(amount) {
    return new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 }).format(amount);
}

function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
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

function newId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function initialCategories(saved) {
    return {
        expense: [...new Set([...BUILT_IN_CATEGORIES.expense, ...(Array.isArray(saved.expense) ? saved.expense : [])])],
        income: [...new Set([...BUILT_IN_CATEGORIES.income, ...(Array.isArray(saved.income) ? saved.income : [])])]
    };
}

function hasLegacyMealData(token) {
    try {
        return Boolean(localStorage.getItem(`meallist${token}`) || localStorage.getItem(`mealsConfig${token}`));
    } catch {
        return false;
    }
}

function CategorySelect({ type, value, onChange, categories, id }) {
    return (
        <select id={id} value={value} onChange={onChange} required>
            {categories[type].map(category => <option key={category} value={category}>{category}</option>)}
        </select>
    );
}

export default function Ledger() {
    const { token } = useAuth();
    return <LedgerPage key={token} token={token} />;
}

function LedgerPage({ token }) {
    const transactionKey = `ledgerTransactions-${token}`;
    const categoryKey = `ledgerCategories-${token}`;
    const pendingKey = `ledgerPendingExport-${token}`;
    const legacyMealKey = `meallist${token}`;
    const legacyConfigKey = `mealsConfig${token}`;
    const [transactions, writeTransactions, transactionError] = useLedgerStorage(transactionKey, EMPTY_TRANSACTIONS, validTransactions);
    const [savedCategories, writeCategories, categoryError] = useLedgerStorage(categoryKey, EMPTY_CATEGORIES, validCategories);
    const [wallets, writeWallets, walletError] = useLedgerStorage(`ledgerWallets-${token}`, DEFAULT_WALLETS, validWallets);
    const [pendingExport, writePending, pendingError, isPendingCurrent] = useLedgerStorage(pendingKey, null, validPending);
    const categories = React.useMemo(() => initialCategories(savedCategories), [savedCategories]);
    const walletMap = React.useMemo(() => new Map(wallets.map(wallet => [wallet.id, wallet])), [wallets]);
    const balances = React.useMemo(() => walletBalances(wallets, transactions), [wallets, transactions]);
    const [legacyDataAvailable, setLegacyDataAvailable] = React.useState(() => hasLegacyMealData(token));
    const [confirmLegacyClear, setConfirmLegacyClear] = React.useState(false);
    const [showHeaderText, setShowHeaderText] = React.useState(false);
    const [saveError, setStorageError] = React.useState("");
    const [message, setMessage] = React.useState("");
    const [filterType, setFilterType] = React.useState("cashflow");
    const [filterCategory, setFilterCategory] = React.useState("all");
    const [filterStart, setFilterStart] = React.useState("");
    const [filterEnd, setFilterEnd] = React.useState("");
    const [exportEndDate, setExportEndDate] = React.useState(() => localDate());
    const [visibleTransactionCount, setVisibleTransactionCount] = React.useState(TRANSACTION_PAGE_SIZE);
    const [form, setForm] = React.useState(() => ({
        date: localDate(),
        type: "expense",
        amount: "",
        category: BUILT_IN_CATEGORIES.expense[0],
        note: "",
        walletId: wallets.find(wallet => wallet.kind === "cash")?.id || wallets[0].id
    }));
    const [categoryType, setCategoryType] = React.useState("expense");
    const [newCategory, setNewCategory] = React.useState("");
    const [deleteId, setDeleteId] = React.useState("");
    const [walletForm, setWalletForm] = React.useState({ id: "", name: "", kind: "other", openingBalance: "0" });
    const [transfer, setTransfer] = React.useState({ date: localDate(), from: "", to: "", amount: "", note: "", topup: false });
    const [filterWallet, setFilterWallet] = React.useState("all");
    const [temporaryPending, setTemporaryPending] = React.useState(null);
    const [storageRevision, setStorageRevision] = React.useState(0);
    const activePending = pendingExport || temporaryPending;
    React.useEffect(() => {
        if (pendingExport) setTemporaryPending(null);
    }, [pendingExport]);
    React.useEffect(() => {
        const refresh = () => setStorageRevision(value => value + 1);
        window.addEventListener("storage", refresh);
        return () => window.removeEventListener("storage", refresh);
    }, []);
    const exportTextArea = React.useRef(null);
    const storageError = transactionError || categoryError || walletError || pendingError || saveError;

    const saveTransactions = (next) => {
        if (writeTransactions(next).ok) {
            setStorageError("");
            setMessage("");
            return true;
        }
        setStorageError("Could not save. Storage may be full or changed in another tab. Review the latest data before retrying.");
        return false;
    };

    const saveCategories = (next) => {
        const custom = {
            expense: next.expense.filter(category => !BUILT_IN_CATEGORIES.expense.includes(category)),
            income: next.income.filter(category => !BUILT_IN_CATEGORIES.income.includes(category))
        };
        if (writeCategories(custom).ok) {
            setStorageError("");
            return true;
        }
        setStorageError("Could not save the category. Review storage and retry.");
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

    const updateForm = (name, value) => {
        setForm(previous => {
            const next = { ...previous, [name]: value };
            if (name === "type") next.category = categories[value][0] || "";
            return next;
        });
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        const cents = toCents(form.amount);
        if (!form.date || !cents || !form.category || !walletMap.has(form.walletId)) {
            setMessage("Enter a date, category, wallet, and positive amount with at most two decimal places.");
            return;
        }
        const transaction = {
            id: newId(),
            date: form.date,
            type: form.type,
            amount: cents / 100,
            category: form.category,
            note: form.note.trim(),
            currency: CURRENCY,
            walletId: form.walletId
        };
        const next = [transaction, ...transactions];
        if (!saveTransactions(next)) return;
        setForm({ date: localDate(), type: "expense", amount: "", category: BUILT_IN_CATEGORIES.expense[0], note: "", walletId: form.walletId });
        setMessage("Transaction added.");
    };

    const handleDelete = (id) => {
        if (deleteId !== id) {
            setDeleteId(id);
            return;
        }
        if (saveTransactions(transactions.filter(item => item.id !== id))) {
            setDeleteId("");
            setMessage("Transaction deleted.");
        }
    };

    const handleAddCategory = (event) => {
        event.preventDefault();
        const label = newCategory.trim();
        if (!label || categories[categoryType].some(category => category.toLocaleLowerCase() === label.toLocaleLowerCase())) {
            setMessage("Enter a new category name.");
            return;
        }
        const next = { ...categories, [categoryType]: [...categories[categoryType], label] };
        if (saveCategories(next)) {
            setNewCategory("");
            setMessage(`Added the “${label}” category.`);
        }
    };

    const handleWallet = event => {
        event.preventDefault();
        const name = walletForm.name.trim();
        const cents = toCents(walletForm.openingBalance, { allowNegative: true });
        if (!name || cents === null || wallets.some(wallet => wallet.id !== walletForm.id && wallet.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
            setMessage("Enter a unique wallet name and an opening balance with at most two decimal places.");
            return;
        }
        const wallet = { id: walletForm.id || newId(), name, kind: walletForm.kind, openingBalance: cents / 100 };
        const next = walletForm.id ? wallets.map(item => item.id === wallet.id ? wallet : item) : [...wallets, wallet];
        if (!writeWallets(next).ok) {
            setStorageError("Could not save the wallet. Review storage and retry.");
            return;
        }
        setStorageError("");
        setWalletForm({ id: "", name: "", kind: "other", openingBalance: "0" });
        setMessage("Wallet saved.");
    };

    const startTransfer = (target = "") => {
        const source = wallets.find(wallet => wallet.kind === "cash" && wallet.id !== target) || wallets.find(wallet => wallet.id !== target);
        setTransfer({ date: localDate(), from: source?.id || "", to: target || wallets.find(wallet => wallet.id !== source?.id)?.id || "", amount: "", note: "", topup: Boolean(target) });
    };

    const handleTransfer = event => {
        event.preventDefault();
        const cents = toCents(transfer.amount);
        if (!transfer.date || !cents || !walletMap.has(transfer.from) || !walletMap.has(transfer.to) || transfer.from === transfer.to) {
            setMessage("Choose different wallets, a date, and a positive amount with at most two decimal places.");
            return;
        }
        const item = { id: newId(), date: transfer.date, type: "transfer", amount: cents / 100,
            fromWalletId: transfer.from, toWalletId: transfer.to, category: transfer.topup ? "Top-up" : "Transfer",
            note: transfer.note.trim(), currency: CURRENCY };
        if (!saveTransactions([item, ...transactions])) return;
        setTransfer({ date: localDate(), from: "", to: "", amount: "", note: "", topup: false });
        setMessage("Transfer recorded. Income and expenses are unchanged.");
    };

    const availableCategories = React.useMemo(() => {
        const transfers = ["Transfer", "Top-up"];
        const values = filterType === "all" ? [...categories.income, ...categories.expense, ...transfers] : filterType === "cashflow" ? [...categories.income, ...categories.expense] : filterType === "transfer" ? transfers : categories[filterType];
        return [...new Set(values)];
    }, [categories, filterType]);

    const filteredTransactions = React.useMemo(() => transactions
        .filter(item => filterType === "all" || (filterType === "cashflow" ? item.type !== "transfer" : item.type === filterType))
        .filter(item => filterCategory === "all" || item.category === filterCategory.slice(9))
        .filter(item => filterWallet === "all" || item.walletId === filterWallet || item.fromWalletId === filterWallet || item.toWalletId === filterWallet)
        .filter(item => !filterStart || item.date >= filterStart)
        .filter(item => !filterEnd || item.date <= filterEnd)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [transactions, filterType, filterCategory, filterWallet, filterStart, filterEnd]);
    React.useEffect(() => {
        setVisibleTransactionCount(TRANSACTION_PAGE_SIZE);
    }, [filterType, filterCategory, filterWallet, filterStart, filterEnd]);
    const visibleTransactions = filteredTransactions.slice(0, visibleTransactionCount);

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

    const totals = filteredTransactions.reduce((result, item) => {
        if (item.type !== "transfer") result[item.type] += storedCents(item.amount);
        return result;
    }, { income: 0, expense: 0 });

    const localStorageBytes = React.useMemo(() => {
        try {
            let chars = 0;
            for (let index = 0; index < localStorage.length; index += 1) {
                const key = localStorage.key(index);
                chars += (key?.length || 0) + (localStorage.getItem(key)?.length || 0);
            }
            return chars * 2;
        } catch {
            return JSON.stringify(transactions).length * 2;
        }
    }, [transactions, wallets, savedCategories, pendingExport, storageRevision]);
    const capacityWarning = localStorageBytes >= STORAGE_WARNING_BYTES;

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

    const clearLegacyMealData = () => {
        try {
            localStorage.removeItem(legacyMealKey);
            localStorage.removeItem(legacyConfigKey);
            setLegacyDataAvailable(false);
            setStorageRevision(value => value + 1);
            setConfirmLegacyClear(false);
            setMessage("Legacy meal data cleared. Your ledger transactions were not changed.");
            setStorageError("");
        } catch {
            setStorageError("The browser could not clear the legacy meal data.");
        }
    };

    const transactionMap = React.useMemo(() => new Map(transactions.map(item => [item.id, item])), [transactions]);
    const pendingIds = React.useMemo(() => new Set(activePending?.ids || []), [activePending]);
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
        <div className="container ledger-page">
            <h1 className="page-title">Ledger</h1>
            <p className="page-description">Track income and expenses in New Taiwan dollars. Data is stored in this browser only.</p>

            {storageError && <p className="ledger-alert" role="alert">{storageError}</p>}
            {capacityWarning && <p className="ledger-alert" role="status">Browser storage is nearing its estimated limit ({formatBytes(localStorageBytes)} / 5 MiB). Export a backup before storage fills up. Exported history remains on this device.</p>}
            <p className="status-message" role="status" aria-live="polite">{message}</p>

            <section className="ledger-summary" aria-label="Income and expense summary">
                <p className="ledger-help">Summary of matching records. Transfers are excluded.</p>
                <div><span>Income</span><strong>NT$ {formatAmount(totals.income / 100)}</strong></div>
                <div><span>Expenses</span><strong>NT$ {formatAmount(totals.expense / 100)}</strong></div>
                <div><span>Net income</span><strong>NT$ {formatAmount((totals.income - totals.expense) / 100)}</strong></div>
            </section>

            <section className="ledger-section" aria-labelledby="wallets-title">
                <h2 id="wallets-title">Wallets</h2>
                <p className="ledger-help">Balances include opening balances and all recorded wallet movements. Set opening balances before recording movements.</p>
                {transactions.some(item => item.type !== "transfer" && !item.walletId) && <p className="ledger-help">Older records without a wallet remain unassigned and do not affect wallet balances. Set opening balances to reflect the money currently in each wallet.</p>}
                <div className="ledger-wallets">{wallets.map(wallet => <div className="ledger-wallet" key={wallet.id}>
                    <strong>{wallet.name}</strong><span>NT$ {formatAmount(balances.get(wallet.id) / 100)}</span>
                    <div className="ledger-actions">
                        <button type="button" className="ledger-secondary-button" onClick={() => setWalletForm({ ...wallet, openingBalance: String(wallet.openingBalance) })}>Edit {wallet.name}</button>
                        <button type="button" className="ledger-secondary-button" onClick={() => { setFilterWallet(wallet.id); setFilterType("all"); setFilterCategory("all"); setFilterStart(""); setFilterEnd(""); }}>View {wallet.name} history</button>
                        {wallet.kind === "transit" && <button type="button" onClick={() => startTransfer(wallet.id)}>Top up {wallet.name}</button>}
                    </div>
                </div>)}</div>
                <form className="ledger-category-form" onSubmit={handleWallet}>
                    <label>Wallet name<input value={walletForm.name} maxLength={40} onChange={event => setWalletForm({ ...walletForm, name: event.target.value })} /></label>
                    <label>Wallet kind<select value={walletForm.kind} onChange={event => setWalletForm({ ...walletForm, kind: event.target.value })}>{walletKinds.map(kind => <option key={kind} value={kind}>{kind}</option>)}</select></label>
                    <label>Opening balance (NT$)<input type="number" step="0.01" value={walletForm.openingBalance} onChange={event => setWalletForm({ ...walletForm, openingBalance: event.target.value })} /></label>
                    <button type="submit">{walletForm.id ? "Save wallet" : "Add wallet"}</button>
                    {walletForm.id && <button type="button" className="ledger-secondary-button" onClick={() => setWalletForm({ id: "", name: "", kind: "other", openingBalance: "0" })}>Cancel wallet edit</button>}
                </form>
            </section>

            <section className="ledger-section" aria-labelledby="transaction-form-title">
                <h2 id="transaction-form-title">Add transaction</h2>
                <form className="ledger-form" onSubmit={handleSubmit} noValidate>
                    <label>Date<input type="date" value={form.date} onChange={event => updateForm("date", event.target.value)} required /></label>
                    <label>Type<select value={form.type} onChange={event => updateForm("type", event.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
                    <label>Amount (NT$)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={event => updateForm("amount", event.target.value)} placeholder="0" required /></label>
                    <label>Category<CategorySelect id="ledger-category" type={form.type} value={form.category} onChange={event => updateForm("category", event.target.value)} categories={categories} /></label>
                    <label>Wallet<select value={form.walletId} onChange={event => updateForm("walletId", event.target.value)}>{wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>
                    <label className="ledger-note-field">Notes<input type="text" maxLength="200" value={form.note} onChange={event => updateForm("note", event.target.value)} placeholder="Optional" /></label>
                    <div className="ledger-form-actions">
                        <button type="submit">Add transaction</button>
                    </div>
                </form>
            </section>

            <section className="ledger-section" aria-labelledby="transfer-title">
                <h2 id="transfer-title">{transfer.topup ? "Top up wallet" : "Wallet transfer"}</h2>
                {transfer.from || transfer.to ? <form className="ledger-form" onSubmit={handleTransfer} noValidate>
                    <label>Transfer date<input type="date" value={transfer.date} onChange={event => setTransfer({ ...transfer, date: event.target.value })} /></label>
                    <label>From wallet<select value={transfer.from} onChange={event => setTransfer({ ...transfer, from: event.target.value })}>{wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>
                    <label>To wallet<select value={transfer.to} disabled={transfer.topup} onChange={event => setTransfer({ ...transfer, to: event.target.value })}>{wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>
                    <label>Transfer amount (NT$)<input type="number" min="0.01" step="0.01" value={transfer.amount} onChange={event => setTransfer({ ...transfer, amount: event.target.value })} /></label>
                    <div className="ledger-actions"><button type="submit">Record transfer</button><button type="button" className="ledger-secondary-button" onClick={() => setTransfer({ date: localDate(), from: "", to: "", amount: "", note: "", topup: false })}>Cancel transfer</button></div>
                </form> : <button type="button" onClick={() => startTransfer()}>New transfer</button>}
                <p className="ledger-help">Transfers and top-ups move money between wallets and do not count as income or expenses.</p>
            </section>

            <section className="ledger-section" aria-labelledby="category-title">
                <h2 id="category-title">Custom categories</h2>
                <form className="ledger-category-form" onSubmit={handleAddCategory}>
                    <label>Type<select value={categoryType} onChange={event => setCategoryType(event.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
                    <label>Category name<input type="text" maxLength="40" value={newCategory} onChange={event => setNewCategory(event.target.value)} placeholder="For example, Pets" /></label>
                    <button type="submit">Add category</button>
                </form>
                <p className="ledger-help">Built-in expenses: {BUILT_IN_CATEGORIES.expense.join(", ")}. Built-in income: {BUILT_IN_CATEGORIES.income.join(", ")}.</p>
            </section>

            <section className="ledger-section" aria-labelledby="export-title">
                <h2 id="export-title">Export to Google Sheets</h2>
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

            {legacyDataAvailable && <section className="ledger-section ledger-legacy-section" aria-labelledby="legacy-data-title">
                <h2 id="legacy-data-title">Legacy meal data</h2>
                <p className="ledger-help">Your old meal records are still stored in this browser and are not included in Ledger. You can clear the old meal records and budget settings here; this does not affect Ledger transactions.</p>
                {confirmLegacyClear ? <div className="ledger-actions">
                    <p role="alert">This permanently removes the old meal records and budget settings from this browser.</p>
                    <button type="button" className="ledger-danger-button" onClick={clearLegacyMealData}>Confirm clear legacy data</button>
                    <button type="button" className="ledger-secondary-button" onClick={() => setConfirmLegacyClear(false)}>Cancel</button>
                </div> : <button type="button" className="ledger-danger-button" onClick={() => setConfirmLegacyClear(true)}>Clear legacy meal data</button>}
            </section>}

            <section className="ledger-section" aria-labelledby="transactions-title" aria-label="Transactions">
                <div className="ledger-section-heading">
                    <h2 id="transactions-title">Transactions</h2>
                    <span>{transactions.length} records · Estimated storage {formatBytes(localStorageBytes)}</span>
                </div>
                <div className="ledger-filters">
                    <label>Type<select value={filterType} onChange={event => { setFilterType(event.target.value); setFilterCategory("all"); }}><option value="cashflow">Income and expenses</option><option value="all">All including transfers</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select></label>
                    <label>Category<select value={filterCategory} onChange={event => setFilterCategory(event.target.value)}><option value="all">All categories</option>{availableCategories.map(category => <option key={category} value={`category:${category}`}>{category}</option>)}</select></label>
                    <label>Filter wallet<select value={filterWallet} onChange={event => setFilterWallet(event.target.value)}><option value="all">All wallets</option>{wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>
                    <label>Start date<input type="date" value={filterStart} onChange={event => setFilterStart(event.target.value)} /></label>
                    <label>End date<input type="date" value={filterEnd} onChange={event => setFilterEnd(event.target.value)} /></label>
                </div>
                {filteredTransactions.length ? (
                    <div className="ledger-table-wrap">
                        <table className="ledger-table">
                            <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Category</th><th>Wallet</th><th>Notes</th><th>Actions</th></tr></thead>
                            <tbody>{visibleTransactions.map(item => {
                                const locked = pendingIds.has(item.id) || Boolean(item.exportedAt);
                                return <tr key={item.id}>
                                    <td data-label="Date">{item.date}</td>
                                    <td data-label="Type">{item.type === "income" ? "Income" : item.type === "transfer" ? "Transfer" : "Expense"}</td>
                                    <td data-label="Amount">NT$ {formatAmount(Number(item.amount) || 0)}</td>
                                    <td data-label="Category">{item.category}</td>
                                    <td data-label="Wallet">{item.type === "transfer" ? `${walletMap.get(item.fromWalletId)?.name || "Unknown"} → ${walletMap.get(item.toWalletId)?.name || "Unknown"}` : walletMap.get(item.walletId)?.name || "Unassigned"}</td>
                                    <td data-label="Notes">{item.note || "—"}</td>
                                    <td data-label="Actions"><div className="ledger-row-actions">
                                        {item.exportedAt ? <span>Exported</span> : deleteId === item.id ? <><button type="button" className="ledger-danger-button" disabled={locked} onClick={() => handleDelete(item.id)}>Confirm delete</button><button type="button" className="ledger-secondary-button" onClick={() => setDeleteId("")}>Cancel</button></> : <button type="button" className="ledger-secondary-button" disabled={locked} onClick={() => handleDelete(item.id)}>Delete</button>}
                                    </div></td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </div>
                ) : <div className="empty-state"><h2>No transactions match these filters</h2><p>Add an income or expense, or change your filters.</p></div>}
                {filteredTransactions.length > visibleTransactions.length && <button type="button" className="ledger-load-more" onClick={() => setVisibleTransactionCount(count => count + TRANSACTION_PAGE_SIZE)}>Load {Math.min(TRANSACTION_PAGE_SIZE, filteredTransactions.length - visibleTransactions.length)} more</button>}
            </section>
        </div>
    );
}
