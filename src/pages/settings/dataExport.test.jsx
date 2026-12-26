import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { AuthContext } from "context/authContext";
import Settings from "./settings";
import Ledger from "pages/ledger/ledger";

const transaction = { id: "tx-1", date: "2026-01-01", type: "expense", amount: 12, category: "Dining", walletId: "cash", currency: "TWD" };

function renderPage(Page) {
    return render(<AuthContext.Provider value={{ token: "test-user" }}><MemoryRouter><Page /></MemoryRouter></AuthContext.Provider>);
}

beforeEach(() => {
    userEvent.setup();
    localStorage.clear();
    localStorage.setItem("ledgerTransactions-test-user", JSON.stringify([transaction]));
    localStorage.setItem("habitlisttest-user", JSON.stringify([{ id: 1, name: "Read", list: 5 }]));
    localStorage.setItem("workTimetest-user", JSON.stringify({ workingHours: 8, workingMinutes: 0, lunchBreakHours: 1, lunchBreakMinutes: 30, dayOffHours: 0, dayOffMinutes: 0, punchInTime: 1767225600000 }));
    localStorage.setItem("drivePlayerSettings-test-user", JSON.stringify({ apiKey: "private-key", folderId: "folder" }));
    localStorage.setItem("logininguser", JSON.stringify("test-user"));
    localStorage.setItem("habitlistother-user", JSON.stringify([{ id: 2, name: "Other", list: 1 }]));
});

afterEach(() => vi.restoreAllMocks());

test("keeps Ledger focused on records and moves spreadsheet export to Settings", () => {
    const page = renderPage(Ledger);
    expect(screen.queryByRole("button", { name: "Export through date" })).not.toBeInTheDocument();
    page.unmount();
    renderPage(Settings);
    expect(screen.getByRole("button", { name: "Export through date" })).toBeInTheDocument();
});

test("copies habit and work data independently without changing storage", async () => {
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    renderPage(Settings);
    fireEvent.click(screen.getByRole("button", { name: "複製習慣資料" }));
    await waitFor(() => expect(copy).toHaveBeenCalledWith("Habit\tSun\tMon\tTue\tWed\tThu\tFri\tSat\nRead\t1\t0\t1\t0\t0\t0\t0"));
    fireEvent.click(screen.getByRole("button", { name: "複製打卡資料" }));
    await waitFor(() => expect(copy).toHaveBeenLastCalledWith(expect.stringContaining("Work hours\tWork minutes\tLunch hours\tLunch minutes\tTime off hours\tTime off minutes\tClock in")));
    expect(JSON.parse(localStorage.getItem("habitlisttest-user"))[0].list).toBe(5);
});

test("offers selectable text when clipboard access fails", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("unavailable"));
    renderPage(Settings);
    fireEvent.click(screen.getByRole("button", { name: "複製習慣資料" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "習慣匯出內容" }).value).toContain("Read"));
});

test("downloads a scoped JSON backup without login or Drive credentials", async () => {
    localStorage.setItem("ledgerWallets-test-user", JSON.stringify([{ id: "cash", name: "Cash", kind: "cash", openingBalance: 25 }]));
    localStorage.setItem("ledgerCategories-test-user", JSON.stringify({ expense: ["Pets"], income: [] }));
    localStorage.setItem("ledgerPendingExport-test-user", JSON.stringify({ ids: ["tx-1"] }));
    let blob;
    const create = vi.spyOn(URL, "createObjectURL").mockImplementation(value => { blob = value; return "blob:backup"; });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage(Settings);
    fireEvent.click(screen.getByRole("button", { name: "下載 JSON 備份" }));
    expect(create).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    const contents = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(JSON.parse(reader.result));
        reader.onerror = reject;
        reader.readAsText(blob);
    });
    expect(contents).toMatchObject({ version: 1, ledger: { transactions: [transaction] }, habits: [{ name: "Read" }], workSignIn: { workingHours: 8 } });
    expect(contents.ledger.wallets).toEqual([{ id: "cash", name: "Cash", kind: "cash", openingBalance: 25 }]);
    expect(contents.ledger.categories).toEqual({ expense: ["Pets"], income: [] });
    expect(contents.ledger.pendingExport).toEqual({ ids: ["tx-1"] });
    expect(contents).not.toHaveProperty("drivePlayerSettings");
    expect(JSON.stringify(contents)).not.toContain("private-key");
    expect(JSON.stringify(contents)).not.toContain("Other");
    expect(contents).not.toHaveProperty("logininguser");
});

test("resumes and cancels a pending Ledger batch from Settings", () => {
    localStorage.setItem("ledgerPendingExport-test-user", JSON.stringify({ ids: ["tx-1"] }));
    renderPage(Settings);
    expect(screen.getByRole("textbox", { name: "Spreadsheet export data" }).value).toContain("tx-1");
    fireEvent.click(screen.getByRole("button", { name: "Cancel export and keep transactions" }));
    expect(localStorage.getItem("ledgerPendingExport-test-user")).toBeNull();
    expect(JSON.parse(localStorage.getItem("ledgerTransactions-test-user"))).toEqual([transaction]);
});

test("reports an empty habit list without copying a header alone", () => {
    localStorage.removeItem("habitlisttest-user");
    const copy = vi.spyOn(navigator.clipboard, "writeText");
    renderPage(Settings);
    fireEvent.click(screen.getByRole("button", { name: "複製習慣資料" }));
    expect(copy).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("目前沒有可匯出的習慣資料");
});

test("preserves malformed data and explains why backup cannot be created", () => {
    localStorage.setItem("habitlisttest-user", "{broken");
    const create = vi.spyOn(URL, "createObjectURL");
    renderPage(Settings);
    fireEvent.click(screen.getByRole("button", { name: "下載 JSON 備份" }));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("習慣");
    expect(localStorage.getItem("habitlisttest-user")).toBe("{broken");
});
