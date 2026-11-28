import React from "react";
import { useAuth } from "hooks/customhooks";

const BUILT_IN_CATEGORIES = {
    expense: ["Dining", "Transportation", "Home", "Bills", "Medical", "Entertainment", "Shopping", "Other expense"],
    income: ["Salary", "Investment / interest", "Refund", "Other income"]
};
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
const STORAGE_WARNING_BYTES = STORAGE_LIMIT_BYTES * 0.7;
const TRANSACTION_PAGE_SIZE = 50;
const CURRENCY = "TWD";
const SPREADSHEET_HEADERS = ["ID", "Date", "Type", "Amount", "Category", "Note", "Currency"].join("\t");

function localDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function readStorage(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : JSON.parse(value);
    } catch {
        return fallback;
    }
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

function exportText(transactions) {
    const rows = transactions.map(({ id, date, type, amount, category, note, currency }) => [
            id,
            date,
            type === "income" ? "Income" : "Expense",
            amount,
            category,
            note,
            currency || CURRENCY
        ]);
    return rows.map(row => row.map(escapeCell).join("\t")).join("\n");
}

function newId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function initialCategories(key) {
    const saved = readStorage(key, {});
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
    const transactionKey = `ledgerTransactions-${token}`;
    const categoryKey = `ledgerCategories-${token}`;
    const pendingKey = `ledgerPendingExport-${token}`;
    const legacyMealKey = `meallist${token}`;
    const legacyConfigKey = `mealsConfig${token}`;
    const [transactions, setTransactions] = React.useState(() => {
        const saved = readStorage(transactionKey, []);
        return Array.isArray(saved) ? saved : [];
    });
    const [categories, setCategories] = React.useState(() => initialCategories(categoryKey));
    const [pendingExport, setPendingExport] = React.useState(() => readStorage(pendingKey, null));
    const [legacyDataAvailable, setLegacyDataAvailable] = React.useState(() => hasLegacyMealData(token));
    const [confirmLegacyClear, setConfirmLegacyClear] = React.useState(false);
    const [showHeaderText, setShowHeaderText] = React.useState(false);
    const [storageError, setStorageError] = React.useState("");
    const [message, setMessage] = React.useState("");
    const [filterType, setFilterType] = React.useState("all");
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
        note: ""
    }));
    const [categoryType, setCategoryType] = React.useState("expense");
    const [newCategory, setNewCategory] = React.useState("");
    const [deleteId, setDeleteId] = React.useState("");
    const exportTextArea = React.useRef(null);

    const saveTransactions = (next) => {
        try {
            localStorage.setItem(transactionKey, JSON.stringify(next));
            setTransactions(next);
            setStorageError("");
            setMessage("");
            return true;
        } catch {
            setStorageError("The browser could not save this transaction. Export and confirm your data before trying again.");
            return false;
        }
    };

    const saveCategories = (next) => {
        const custom = {
            expense: next.expense.filter(category => !BUILT_IN_CATEGORIES.expense.includes(category)),
            income: next.income.filter(category => !BUILT_IN_CATEGORIES.income.includes(category))
        };
        try {
            localStorage.setItem(categoryKey, JSON.stringify(custom));
            setCategories(next);
            setStorageError("");
            return true;
        } catch {
            setStorageError("The browser could not save this category. Export and confirm your data before trying again.");
            return false;
        }
    };

    const savePendingExport = (next) => {
        try {
            if (next) localStorage.setItem(pendingKey, JSON.stringify(next));
            else localStorage.removeItem(pendingKey);
            setPendingExport(next);
            setStorageError("");
            return true;
        } catch {
            if (next) {
                setPendingExport(next);
                setStorageError("The export confirmation could not be saved. Keep this page open, paste the data, then confirm removal. Cancel or finish the export before reloading.");
                return true;
            }
            setStorageError("The export confirmation could not be cleared. The confirmed transactions were removed; reload the page to refresh the status.");
            return false;
        }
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
        const amount = Number(form.amount);
        if (!form.date || !Number.isFinite(amount) || amount <= 0 || !form.category) {
            setMessage("Enter a date, category, and amount greater than NT$ 0.");
            return;
        }
        const transaction = {
            id: newId(),
            date: form.date,
            type: form.type,
            amount,
            category: form.category,
            note: form.note.trim(),
            currency: CURRENCY
        };
        const next = [transaction, ...transactions];
        if (!saveTransactions(next)) return;
        setForm({ date: localDate(), type: "expense", amount: "", category: BUILT_IN_CATEGORIES.expense[0], note: "" });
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

    const availableCategories = React.useMemo(() => {
        const values = filterType === "all" ? [...categories.income, ...categories.expense] : categories[filterType];
        return [...new Set(values)];
    }, [categories, filterType]);

    const filteredTransactions = React.useMemo(() => transactions
        .filter(item => filterType === "all" || item.type === filterType)
        .filter(item => filterCategory === "all" || item.category === filterCategory)
        .filter(item => !filterStart || item.date >= filterStart)
        .filter(item => !filterEnd || item.date <= filterEnd)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [transactions, filterType, filterCategory, filterStart, filterEnd]);
    React.useEffect(() => {
        setVisibleTransactionCount(TRANSACTION_PAGE_SIZE);
    }, [filterType, filterCategory, filterStart, filterEnd]);
    const visibleTransactions = filteredTransactions.slice(0, visibleTransactionCount);

    const exportableTransactions = React.useMemo(() => transactions
        .filter(item => item.date <= exportEndDate)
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
        result[item.type] += Number(item.amount) || 0;
        return result;
    }, { income: 0, expense: 0 });

    const localStorageBytes = (() => {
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
    })();
    const capacityWarning = localStorageBytes >= STORAGE_WARNING_BYTES;

    const prepareExport = async () => {
        const batch = exportableTransactions.filter(item => !pendingExport?.ids.includes(item.id));
        if (!batch.length) {
            setMessage("There are no transactions to export through this date.");
            return;
        }
        const nextPending = { ids: batch.map(item => item.id), createdAt: new Date().toISOString() };
        if (!savePendingExport(nextPending)) return;
        try {
            await navigator.clipboard.writeText(exportText(batch));
            setMessage(`Copied ${batch.length} transactions. Paste them into Google Sheets, then confirm removal.`);
        } catch {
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
        if (!pendingExport) return;
        const idSet = new Set(pendingExport.ids);
        const next = transactions.filter(item => !idSet.has(item.id));
        if (!saveTransactions(next)) return;
        if (savePendingExport(null)) {
            setMessage(`Removed ${transactions.length - next.length} confirmed exported transactions.`);
        }
    };

    const cancelExport = () => {
        if (savePendingExport(null)) setMessage("Export cancelled. Transactions remain on this device.");
    };

    const clearLegacyMealData = () => {
        try {
            localStorage.removeItem(legacyMealKey);
            localStorage.removeItem(legacyConfigKey);
            setLegacyDataAvailable(false);
            setConfirmLegacyClear(false);
            setMessage("Legacy meal data cleared. Your ledger transactions were not changed.");
            setStorageError("");
        } catch {
            setStorageError("The browser could not clear the legacy meal data.");
        }
    };

    const pendingTransactions = pendingExport
        ? pendingExport.ids.map(id => transactions.find(item => item.id === id)).filter(Boolean)
        : [];
    const pendingText = pendingExport ? exportText(pendingTransactions) : "";

    return (
        <div className="container ledger-page">
            <h1 className="page-title">Ledger</h1>
            <p className="page-description">Track income and expenses in New Taiwan dollars. Data is stored in this browser only.</p>

            {storageError && <p className="ledger-alert" role="alert">{storageError}</p>}
            {capacityWarning && <p className="ledger-alert" role="status">Browser storage is nearing its estimated limit ({formatBytes(localStorageBytes)} / 5 MiB). Export and confirm pasted transactions to free space.</p>}
            <p className="status-message" role="status" aria-live="polite">{message}</p>

            <section className="ledger-summary" aria-label="Income and expense summary">
                <div><span>Income</span><strong>NT$ {formatAmount(totals.income)}</strong></div>
                <div><span>Expenses</span><strong>NT$ {formatAmount(totals.expense)}</strong></div>
                <div><span>Balance</span><strong>NT$ {formatAmount(totals.income - totals.expense)}</strong></div>
            </section>

            <section className="ledger-section" aria-labelledby="transaction-form-title">
                <h2 id="transaction-form-title">Add transaction</h2>
                <form className="ledger-form" onSubmit={handleSubmit} noValidate>
                    <label>Date<input type="date" value={form.date} onChange={event => updateForm("date", event.target.value)} required /></label>
                    <label>Type<select value={form.type} onChange={event => updateForm("type", event.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
                    <label>Amount (NT$)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={event => updateForm("amount", event.target.value)} placeholder="0" required /></label>
                    <label>Category<CategorySelect id="ledger-category" type={form.type} value={form.category} onChange={event => updateForm("category", event.target.value)} categories={categories} /></label>
                    <label className="ledger-note-field">Notes<input type="text" maxLength="200" value={form.note} onChange={event => updateForm("note", event.target.value)} placeholder="Optional" /></label>
                    <div className="ledger-form-actions">
                        <button type="submit">Add transaction</button>
                    </div>
                </form>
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
                {pendingExport ? (
                    <div className="ledger-pending-export">
                        <p role="status">{pendingExport.ids.length} transactions are waiting for paste confirmation. This batch is locked from edits and deletion.</p>
                        <textarea ref={exportTextArea} aria-label="Spreadsheet export data" readOnly value={pendingText} rows={Math.min(8, Math.max(3, pendingExport.ids.length + 1))} onFocus={event => event.target.select()} />
                        <div className="ledger-actions">
                            <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(pendingText); setMessage("Copied the pending export again."); } catch { exportTextArea.current?.focus(); exportTextArea.current?.select(); setMessage("Copy the selected text, then paste it into Google Sheets."); } }}>Copy again</button>
                            <button type="button" className="ledger-danger-button" onClick={confirmExport}>Pasted successfully — remove these transactions</button>
                            <button type="button" className="ledger-secondary-button" onClick={cancelExport}>Cancel export and keep transactions</button>
                        </div>
                        <p className="ledger-help">Only confirm removal after you have pasted the rows. Cancelling keeps the transactions in the list.</p>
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
                    <label>Type<select value={filterType} onChange={event => { setFilterType(event.target.value); setFilterCategory("all"); }}><option value="all">All</option><option value="income">Income</option><option value="expense">Expense</option></select></label>
                    <label>Category<select value={filterCategory} onChange={event => setFilterCategory(event.target.value)}><option value="all">All categories</option>{availableCategories.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
                    <label>Start date<input type="date" value={filterStart} onChange={event => setFilterStart(event.target.value)} /></label>
                    <label>End date<input type="date" value={filterEnd} onChange={event => setFilterEnd(event.target.value)} /></label>
                </div>
                {filteredTransactions.length ? (
                    <div className="ledger-table-wrap">
                        <table className="ledger-table">
                            <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Category</th><th>Notes</th><th>Actions</th></tr></thead>
                            <tbody>{visibleTransactions.map(item => {
                                const locked = pendingExport?.ids.includes(item.id);
                                return <tr key={item.id}>
                                    <td data-label="Date">{item.date}</td>
                                    <td data-label="Type">{item.type === "income" ? "Income" : "Expense"}</td>
                                    <td data-label="Amount">NT$ {formatAmount(Number(item.amount) || 0)}</td>
                                    <td data-label="Category">{item.category}</td>
                                    <td data-label="Notes">{item.note || "—"}</td>
                                    <td data-label="Actions"><div className="ledger-row-actions">
                                        {deleteId === item.id ? <><button type="button" className="ledger-danger-button" disabled={locked} onClick={() => handleDelete(item.id)}>Confirm delete</button><button type="button" className="ledger-secondary-button" onClick={() => setDeleteId("")}>Cancel</button></> : <button type="button" className="ledger-secondary-button" disabled={locked} onClick={() => handleDelete(item.id)}>Delete</button>}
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
