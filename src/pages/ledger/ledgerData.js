export const DEFAULT_WALLETS = [
    { id: "cash", name: "Cash", kind: "cash", openingBalance: 0 },
    { id: "bank", name: "Bank", kind: "bank", openingBalance: 0 },
    { id: "easycard", name: "EasyCard", kind: "transit", openingBalance: 0 }
];

// Store amounts as decimal TWD for compatibility, and calculate in cents.
export function toCents(value, { allowNegative = false } = {}) {
    const text = String(value).trim();
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
    if (!match || (match[1] && !allowNegative)) return null;
    const cents = Number(match[2]) * 100 + Number((match[3] || "").padEnd(2, "0"));
    if (!Number.isSafeInteger(cents)) return null;
    return match[1] ? -cents : cents;
}

export function storedCents(value) {
    // Older records may contain more than two decimal places.
    const number = Number(value);
    const [coefficient, exponent = "0"] = Math.abs(number).toString().split("e");
    const cents = Math.round(Number(`${coefficient}e${Number(exponent) + 2}`));
    return number < 0 ? -cents : cents;
}

export function validTransactions(value) {
    return Array.isArray(value) && value.every(item => item && typeof item.id === "string" &&
        typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
        ["income", "expense", "transfer"].includes(item.type) &&
        typeof item.amount === "number" && item.amount > 0 && Number.isSafeInteger(storedCents(item.amount)) &&
        ["category", "note", "currency", "walletId", "exportedAt"].every(key => item[key] === undefined || typeof item[key] === "string") &&
        (item.type !== "transfer" || (typeof item.fromWalletId === "string" &&
            typeof item.toWalletId === "string" && item.fromWalletId !== item.toWalletId))) &&
        new Set(value.map(item => item.id)).size === value.length;
}

export function validWallets(value) {
    return Array.isArray(value) && value.length > 0 && value.every(wallet => wallet &&
        typeof wallet.id === "string" && typeof wallet.name === "string" &&
        ["cash", "bank", "transit", "other"].includes(wallet.kind) &&
        typeof wallet.openingBalance === "number" && Number.isSafeInteger(storedCents(wallet.openingBalance))) &&
        new Set(value.map(wallet => wallet.id)).size === value.length;
}

export function walletBalances(wallets, transactions) {
    const balances = new Map(wallets.map(wallet => [wallet.id, storedCents(wallet.openingBalance)]));
    const add = (id, amount) => {
        if (balances.has(id)) balances.set(id, balances.get(id) + amount);
    };
    transactions.forEach(item => {
        const cents = storedCents(item.amount);
        if (item.type === "transfer") {
            add(item.fromWalletId, -cents);
            add(item.toWalletId, cents);
        } else add(item.walletId, item.type === "income" ? cents : -cents);
    });
    return balances;
}
