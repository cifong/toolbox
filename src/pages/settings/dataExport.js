import { DEFAULT_WALLETS, validTransactions, validWallets } from "pages/ledger/ledgerData";

function readData(storage, key, fallback, validate, label) {
    try {
        const raw = storage.getItem(key);
        const value = raw === null ? fallback : JSON.parse(raw);
        if (validate(value)) return value;
    } catch {
        // Report the affected data without modifying its stored value.
    }
    throw new Error(`${label}資料無法讀取或格式不正確，原始資料已保留。`);
}

const validHabits = value => Array.isArray(value) && value.every(habit => habit &&
    (typeof habit.id === "number" || typeof habit.id === "string") && typeof habit.name === "string" &&
    Number.isInteger(habit.list) && habit.list >= 0 && habit.list <= 127);
const workFields = ["workingHours", "workingMinutes", "lunchBreakHours", "lunchBreakMinutes", "dayOffHours", "dayOffMinutes"];
const validWork = value => value === null || Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    workFields.every(key => Number.isFinite(value[key]) || value[key] === "") &&
    (value.punchInTime == null || (Number.isFinite(value.punchInTime) && !Number.isNaN(new Date(value.punchInTime).getTime()))));
const validCategories = value => Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    ["expense", "income"].every(key => value[key] === undefined ||
        (Array.isArray(value[key]) && value[key].every(item => typeof item === "string"))));
const validPending = value => value === null || Boolean(value && Array.isArray(value.ids) && value.ids.every(id => typeof id === "string"));

export function readHabits(token, storage = localStorage) {
    return readData(storage, `habitlist${token}`, [], validHabits, "習慣");
}

export function readWork(token, storage = localStorage) {
    return readData(storage, `workTime${token}`, null, validWork, "打卡");
}

export function buildBackup(token, storage = localStorage, now = new Date()) {
    return {
        version: 1,
        exportedAt: now.toISOString(),
        ledger: {
            transactions: readData(storage, `ledgerTransactions-${token}`, [], validTransactions, "帳本交易"),
            wallets: readData(storage, `ledgerWallets-${token}`, DEFAULT_WALLETS, validWallets, "錢包"),
            categories: readData(storage, `ledgerCategories-${token}`, {}, validCategories, "帳本分類"),
            pendingExport: readData(storage, `ledgerPendingExport-${token}`, null, validPending, "帳本匯出狀態")
        },
        habits: readHabits(token, storage),
        workSignIn: readWork(token, storage)
    };
}

function cell(value) {
    return String(value ?? "").replace(/[\t\r\n]+/g, " ");
}

export function habitsTsv(habits) {
    return [["Habit", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        ...habits.map(habit => [habit.name, ...Array.from({ length: 7 }, (_, day) => (habit.list >> day) & 1)])]
        .map(row => row.map(cell).join("\t")).join("\n");
}

export function workTsv(work) {
    const clockIn = work?.punchInTime == null ? "" : new Date(work.punchInTime).toISOString();
    return [["Work hours", "Work minutes", "Lunch hours", "Lunch minutes", "Time off hours", "Time off minutes", "Clock in"],
        [...workFields.map(key => work?.[key] ?? ""), clockIn]]
        .map(row => row.map(cell).join("\t")).join("\n");
}
