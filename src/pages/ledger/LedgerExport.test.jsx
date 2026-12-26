import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { AuthContext } from 'context/authContext';
import LedgerExport from './LedgerExport';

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
      <LedgerExport token="test-user" />
    </AuthContext.Provider>
  );
}

test('exports a fixed batch and retains its wallet history after confirmation', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const first = { id: 'first', date: '2026-11-23', type: 'expense', amount: 12, currency: 'TWD' };
  localStorage.setItem('ledgerTransactions-test-user', JSON.stringify([first]));
  renderLedger();

  await user.click(screen.getByRole('button', { name: 'Export through date' }));
  const textarea = await screen.findByRole('textbox', { name: 'Spreadsheet export data' });
  expect(textarea.value).not.toContain('ID\tDate\tType\tAmount\tCategory\tNote\tCurrency');
  expect(textarea.value).toContain(first.id);
  expect(textarea.value).toContain('TWD');

  const second = { ...first, id: 'second', amount: 25 };
  const updated = JSON.stringify([second, first]);
  localStorage.setItem('ledgerTransactions-test-user', updated);
  fireEvent(window, new StorageEvent('storage', { key: 'ledgerTransactions-test-user', newValue: updated }));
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
  await user.click(screen.getByRole('button', { name: 'Export through date' }));

  const textarea = await screen.findByRole('textbox', { name: 'Spreadsheet export data' });
  expect(textarea.value).toContain('oldest');
  expect(textarea.value).toContain('included');
  expect(textarea.value).not.toContain('after-cutoff');
  expect(textarea.value).not.toContain('future');
});
