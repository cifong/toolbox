import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { AuthContext } from 'context/authContext';
import Ledger from './ledger';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-23T12:00:00'));
  userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderLedger() {
  return render(
    <AuthContext.Provider value={{ token: 'test-user' }}>
      <Ledger />
    </AuthContext.Provider>
  );
}

async function addTransaction(user, { type = 'expense', amount = '12.5', category } = {}) {
  await user.selectOptions(screen.getAllByLabelText('Type')[0], type);
  await user.clear(screen.getByLabelText('Amount (NT$)'));
  await user.type(screen.getByLabelText('Amount (NT$)'), amount);
  if (category) await user.selectOptions(document.getElementById('ledger-category'), category);
  await user.click(screen.getByRole('button', { name: 'Add transaction' }));
}

test('records income and expense transactions with unique IDs and persists them', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderLedger();

  await addTransaction(user, { amount: '12.5', category: 'Dining' });
  await addTransaction(user, { type: 'income', amount: '3000', category: 'Salary' });

  const saved = JSON.parse(localStorage.getItem('ledgerTransactions-test-user'));
  expect(saved).toHaveLength(2);
  expect(new Set(saved.map(item => item.id)).size).toBe(2);
  expect(saved).toEqual(expect.arrayContaining([
    expect.objectContaining({ date: '2026-11-23', type: 'expense', amount: 12.5, category: 'Dining', currency: 'TWD' }),
    expect.objectContaining({ date: '2026-11-23', type: 'income', amount: 3000, category: 'Salary', currency: 'TWD' })
  ]));
  expect(screen.getAllByText('NT$ 3,000')).toHaveLength(2);
  expect(screen.getAllByText('NT$ 12.5')).toHaveLength(2);
  expect(screen.getByRole('heading', { level: 1, name: 'Ledger' })).toBeInTheDocument();
});

test('deletes an incorrect transaction so it can be entered again', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderLedger();
  await addTransaction(user, { amount: '12' });
  const [transaction] = JSON.parse(localStorage.getItem('ledgerTransactions-test-user'));

  expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))).toEqual([]);

  await addTransaction(user, { amount: '18' });
  const [replacement] = JSON.parse(localStorage.getItem('ledgerTransactions-test-user'));
  expect(replacement.id).not.toBe(transaction.id);
  expect(replacement.amount).toBe(18);
});

test('adds a custom category for the selected transaction type', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderLedger();
  await user.selectOptions(screen.getAllByLabelText('Type')[1], 'expense');
  await user.type(screen.getByLabelText('Category name'), 'Pets');
  await user.click(screen.getByRole('button', { name: 'Add category' }));
  await addTransaction(user, { amount: '50', category: 'Pets' });

  expect(JSON.parse(localStorage.getItem('ledgerCategories-test-user'))).toMatchObject({ expense: ['Pets'] });
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))[0]).toMatchObject({ category: 'Pets' });
});

test('exports a fixed batch and retains its wallet history after confirmation', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderLedger();
  await addTransaction(user, { amount: '12' });
  const [first] = JSON.parse(localStorage.getItem('ledgerTransactions-test-user'));

  await user.click(screen.getByRole('button', { name: 'Export through date' }));
  const textarea = await screen.findByRole('textbox', { name: 'Spreadsheet export data' });
  expect(textarea.value).not.toContain('ID\tDate\tType\tAmount\tCategory\tNote\tCurrency');
  expect(textarea.value).toContain(first.id);
  expect(textarea.value).toContain('TWD');

  await addTransaction(user, { amount: '25' });
  const beforeConfirm = JSON.parse(localStorage.getItem('ledgerTransactions-test-user'));
  const second = beforeConfirm.find(item => item.id !== first.id);
  await user.click(screen.getByRole('button', { name: 'Pasted successfully — mark as exported' }));

  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))).toEqual([
    second, expect.objectContaining({ ...first, exportedAt: expect.any(String) })
  ]);
  expect(localStorage.getItem('ledgerPendingExport-test-user')).toBeNull();
});

test('does not copy a new batch when another tab already has a pending export', async () => {
  const rows = [
    { id: 'first', date: '2026-11-20', type: 'expense', amount: 10, category: 'Dining' },
    { id: 'second', date: '2026-11-21', type: 'expense', amount: 20, category: 'Bills' }
  ];
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify(rows));
  renderLedger();
  const clipboardWrite = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const otherBatch = JSON.stringify({ ids: ['first'], createdAt: '2026-11-23T12:00:00Z' });
  // The storage event has not reached this tab yet.
  localStorage.setItem('ledgerPendingExport-test-user', otherBatch);

  fireEvent.click(screen.getByRole('button', { name: 'Export through date' }));
  const preview = screen.getByRole('textbox', { name: 'Spreadsheet export data' });
  expect(preview.value).toContain('first');
  expect(preview.value).not.toContain('second');
  expect(localStorage.getItem('ledgerPendingExport-test-user')).toBe(otherBatch);
  expect(clipboardWrite).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Copy again' }));
  await waitFor(() => expect(clipboardWrite).toHaveBeenCalledWith(preview.value));
});

test('checks for a changed pending export before copying it again', () => {
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify([
    { id: 'first', date: '2026-11-20', type: 'expense', amount: 10, category: 'Dining' },
    { id: 'second', date: '2026-11-21', type: 'expense', amount: 20, category: 'Bills' }
  ]));
  localStorage.setItem('ledgerPendingExport-test-user', JSON.stringify({ ids: ['first'] }));
  renderLedger();
  const clipboardWrite = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  localStorage.setItem('ledgerPendingExport-test-user', JSON.stringify({ ids: ['second'] }));
  fireEvent.click(screen.getByRole('button', { name: 'Copy again' }));
  expect(clipboardWrite).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox', { name: 'Spreadsheet export data' }).value).toContain('second');
});

test('warns if the displayed batch changes while clipboard writing is in progress', async () => {
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify([
    { id: 'first', date: '2026-11-20', type: 'expense', amount: 10, category: 'Dining' },
    { id: 'second', date: '2026-11-21', type: 'expense', amount: 20, category: 'Bills' }
  ]));
  let finishCopy;
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(() => new Promise(resolve => { finishCopy = resolve; }));
  renderLedger();
  fireEvent.click(screen.getByRole('button', { name: 'Export through date' }));
  const replacement = JSON.stringify({ ids: ['second'] });
  localStorage.setItem('ledgerPendingExport-test-user', replacement);
  fireEvent(window, new StorageEvent('storage', { key: 'ledgerPendingExport-test-user', newValue: replacement }));
  await act(async () => finishCopy());
  expect(screen.getByRole('textbox', { name: 'Spreadsheet export data' }).value).toContain('second');
  expect(screen.getByText('The pending export changed while copying. Check the displayed batch and clipboard before pasting.')).toBeInTheDocument();
});

test('copies spreadsheet column headers separately from transaction exports', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const clipboardWrite = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  renderLedger();

  await user.click(screen.getByRole('button', { name: 'Copy column headers' }));
  expect(clipboardWrite).toHaveBeenCalledWith('ID\tDate\tType\tAmount\tCategory\tNote\tCurrency\tWallet\tFrom wallet\tTo wallet');
});

test('exports all transactions from the oldest date through the selected date', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify([
    { id: 'oldest', date: '2026-11-01', type: 'expense', amount: 10, category: 'Dining', note: '', currency: 'TWD' },
    { id: 'included', date: '2026-11-20', type: 'income', amount: 20, category: 'Salary', note: '', currency: 'TWD' },
    { id: 'after-cutoff', date: '2026-11-21', type: 'expense', amount: 30, category: 'Bills', note: '', currency: 'TWD' },
    { id: 'future', date: '2026-11-24', type: 'income', amount: 40, category: 'Salary', note: '', currency: 'TWD' }
  ]));
  renderLedger();

  const throughDate = screen.getByLabelText('Export through date');
  expect(throughDate).toHaveValue('2026-11-23');
  expect(throughDate).toHaveAttribute('min', '2026-11-01');
  fireEvent.change(throughDate, { target: { value: '2026-10-31' } });
  expect(throughDate).toHaveValue('2026-11-01');
  fireEvent.change(throughDate, { target: { value: '2026-11-20' } });
  await user.selectOptions(screen.getAllByLabelText('Type')[2], 'income');
  await user.click(screen.getByRole('button', { name: 'Export through date' }));

  const textarea = await screen.findByRole('textbox', { name: 'Spreadsheet export data' });
  expect(textarea.value).toContain('oldest');
  expect(textarea.value).toContain('included');
  expect(textarea.value).not.toContain('after-cutoff');
  expect(textarea.value).not.toContain('future');
});

test('renders transactions in batches of 50 and loads the remaining rows on request', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify(Array.from({ length: 55 }, (_, index) => ({
    id: `row-${index}`,
    date: '2026-11-23',
    type: 'expense',
    amount: index + 1,
    category: 'Dining',
    note: '',
    currency: 'TWD'
  }))));
  renderLedger();

  expect(screen.getAllByRole('row')).toHaveLength(51);
  await user.click(screen.getByRole('button', { name: 'Load 5 more' }));
  expect(screen.getAllByRole('row')).toHaveLength(56);
  expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
});

test('keeps legacy meal data unchanged until the user confirms clearing it', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const legacyKey = 'meallisttest-user';
  const legacyConfigKey = 'mealsConfigtest-user';
  const legacyValue = JSON.stringify([{ status: false, expendDetail: [20] }]);
  const legacyConfigValue = JSON.stringify({ budget: 200, balance: 50 });
  localStorage.setItem(legacyKey, legacyValue);
  localStorage.setItem(legacyConfigKey, legacyConfigValue);
  const ledgerValue = JSON.stringify([{ id: 'new-ledger-row', date: '2026-11-22', type: 'expense', amount: 5, category: 'Dining', note: '', currency: 'TWD' }]);
  localStorage.setItem('ledgerTransactions-test-user', ledgerValue);
  renderLedger();

  expect(localStorage.getItem(legacyKey)).toBe(legacyValue);
  expect(localStorage.getItem(legacyConfigKey)).toBe(legacyConfigValue);
  expect(screen.getByRole('button', { name: 'Clear legacy meal data' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Clear legacy meal data' }));
  expect(localStorage.getItem(legacyKey)).toBe(legacyValue);
  await user.click(screen.getByRole('button', { name: 'Confirm clear legacy data' }));

  expect(localStorage.getItem(legacyKey)).toBeNull();
  expect(localStorage.getItem(legacyConfigKey)).toBeNull();
  expect(localStorage.getItem('ledgerTransactions-test-user')).toBe(ledgerValue);
  expect(within(screen.getByRole('region', { name: 'Transactions' })).getByText('NT$ 5')).toBeInTheDocument();
});

test('requires a positive amount', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderLedger();
  await user.type(screen.getByLabelText('Amount (NT$)'), '0');
  await user.click(screen.getByRole('button', { name: 'Add transaction' }));

  expect(screen.getByText('Enter a date, category, wallet, and positive amount with at most two decimal places.')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user') || '[]')).toEqual([]);
});

test('records bank withdrawal and later EasyCard top-up without counting transfers as spending', () => {
  renderLedger();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Bank' }));
  fireEvent.change(screen.getByLabelText('Opening balance (NT$)'), { target: { value: '2000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save wallet' }));
  fireEvent.click(screen.getByRole('button', { name: 'New transfer' }));
  fireEvent.change(screen.getByLabelText('From wallet'), { target: { value: 'bank' } });
  fireEvent.change(screen.getByLabelText('To wallet'), { target: { value: 'cash' } });
  fireEvent.change(screen.getByLabelText('Transfer amount (NT$)'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record transfer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Top up EasyCard' }));
  expect(screen.getByLabelText('From wallet')).toHaveValue('cash');
  expect(screen.getByLabelText('To wallet')).toHaveValue('easycard');
  fireEvent.change(screen.getByLabelText('Transfer amount (NT$)'), { target: { value: '300' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record transfer' }));
  const summary = within(screen.getByRole('region', { name: 'Income and expense summary' }));
  expect(summary.getAllByText('NT$ 0')).toHaveLength(3);
  const wallets = within(screen.getByRole('region', { name: 'Wallets' }));
  expect(wallets.getByText('NT$ 1,000')).toBeInTheDocument();
  expect(wallets.getByText('NT$ 700')).toBeInTheDocument();
  expect(wallets.getByText('NT$ 300')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))).toHaveLength(2);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View EasyCard history' }));
  expect(within(screen.getByRole('table')).getByText('Cash → EasyCard')).toBeInTheDocument();
});

test('creates a wallet with an opening balance and records spending from it', () => {
  renderLedger();
  fireEvent.change(screen.getByLabelText('Wallet name'), { target: { value: 'Travel card' } });
  fireEvent.change(screen.getByLabelText('Wallet kind'), { target: { value: 'transit' } });
  fireEvent.change(screen.getByLabelText('Opening balance (NT$)'), { target: { value: '100' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add wallet' }));
  const wallet = JSON.parse(localStorage.getItem('ledgerWallets-test-user')).find(item => item.name === 'Travel card');
  fireEvent.change(screen.getByLabelText('Wallet', { exact: true }), { target: { value: wallet.id } });
  fireEvent.change(screen.getByLabelText('Amount (NT$)'), { target: { value: '25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))[0].walletId).toBe(wallet.id);
  const wallets = within(screen.getByRole('region', { name: 'Wallets' }));
  expect(wallets.getByText('NT$ 75')).toBeInTheDocument();
});

test('preserves unreadable transactions and rejects writes over them', () => {
  localStorage.setItem('ledgerTransactions-test-user', '{broken');
  renderLedger();
  expect(screen.getByRole('alert')).toHaveTextContent('preserved');
  fireEvent.change(screen.getByLabelText('Amount (NT$)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  expect(localStorage.getItem('ledgerTransactions-test-user')).toBe('{broken');
});

test('refreshes stale transactions before allowing a write', () => {
  renderLedger();
  const other = { id: 'other', date: '2026-11-23', type: 'income', amount: 20, category: 'Salary', walletId: 'bank', currency: 'TWD' };
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify([other]));
  fireEvent.change(screen.getByLabelText('Amount (NT$)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))).toEqual([other]);
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  expect(JSON.parse(localStorage.getItem('ledgerTransactions-test-user'))).toHaveLength(2);
});

test('rejects excess precision and sums cents without floating point drift', () => {
  renderLedger();
  const amount = screen.getByLabelText('Amount (NT$)');
  const add = screen.getByRole('button', { name: 'Add transaction' });
  fireEvent.change(amount, { target: { value: '0.001' } });
  fireEvent.click(add);
  expect(localStorage.getItem('ledgerTransactions-test-user')).toBeNull();
  for (const value of ['0.1', '0.2']) {
    fireEvent.change(amount, { target: { value } });
    fireEvent.click(add);
  }
  expect(within(screen.getByRole('region', { name: 'Income and expense summary' })).getByText('NT$ 0.3')).toBeInTheDocument();
});

test('filters a custom category named all separately from all categories', () => {
  renderLedger();
  fireEvent.change(screen.getByLabelText('Category name'), { target: { value: 'all' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
  fireEvent.change(screen.getByLabelText('Amount (NT$)'), { target: { value: '10' } });
  fireEvent.change(document.getElementById('ledger-category'), { target: { value: 'all' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  fireEvent.change(screen.getByLabelText('Amount (NT$)'), { target: { value: '20' } });
  fireEvent.change(document.getElementById('ledger-category'), { target: { value: 'Dining' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add transaction' }));
  const region = screen.getByRole('region', { name: 'Transactions' });
  fireEvent.change(within(region).getByLabelText('Category'), { target: { value: 'category:all' } });
  expect(within(region).getAllByRole('row')).toHaveLength(2);
});
