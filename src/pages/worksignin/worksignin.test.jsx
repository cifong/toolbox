import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { AuthContext } from 'context/authContext';
import Worksignin from './worksignin';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderWorksignin() {
  return render(
    <AuthContext.Provider value={{ token: 'test-user' }}>
      <Worksignin />
    </AuthContext.Provider>
  );
}

test('records clock-in and persists the timestamp', async () => {
  const clockInTime = new Date('2026-06-01T09:00:00.000Z');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clockInTime);
  renderWorksignin();

  await userEvent.click(screen.getByRole('button', { name: 'Clock in now' }));

  expect(screen.getByRole('status')).toHaveTextContent(/Clock-in recorded/);
  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBe(clockInTime.getTime());
  expect(screen.getByRole('region', { name: 'Clock-in summary' })).toBeInTheDocument();
});

test('asks before replacing an existing clock-in and preserves it when cancelled', async () => {
  localStorage.setItem('workTimetest-user', JSON.stringify({
    workingHours: 8, workingMinutes: 0, lunchBreakHours: 1, lunchBreakMinutes: 30,
    dayOffHours: 0, dayOffMinutes: 0, punchInTime: 123456789
  }));
  renderWorksignin();

  await userEvent.click(screen.getByRole('button', { name: 'Clock in again' }));

  expect(screen.getByText(/replace your existing clock-in time/i)).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBe(123456789);

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBe(123456789);
  expect(screen.queryByRole('button', { name: 'Confirm re-clock' })).not.toBeInTheDocument();
});

test('replaces an existing clock-in only after confirmation', async () => {
  localStorage.setItem('workTimetest-user', JSON.stringify({
    workingHours: 8, workingMinutes: 0, lunchBreakHours: 1, lunchBreakMinutes: 30,
    dayOffHours: 0, dayOffMinutes: 0, punchInTime: 123456789
  }));
  const clockInTime = new Date('2026-06-01T09:00:00.000Z');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clockInTime);
  renderWorksignin();

  await userEvent.click(screen.getByRole('button', { name: 'Clock in again' }));
  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBe(123456789);

  await userEvent.click(screen.getByRole('button', { name: 'Confirm re-clock' }));

  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBe(clockInTime.getTime());
  expect(screen.getByRole('status')).toHaveTextContent(/Clock-in recorded/);
});

test('rejects a work duration that does not exceed time off', async () => {
  render(
    <AuthContext.Provider value={{ token: 'test-user' }}>
      <Worksignin />
    </AuthContext.Provider>
  );

  await userEvent.clear(screen.getByLabelText('Hours', { selector: '#workingHours' }));
  await userEvent.type(screen.getByLabelText('Hours', { selector: '#workingHours' }), '0');
  await userEvent.click(screen.getByRole('button', { name: 'Clock in now' }));

  expect(screen.getByRole('status')).toHaveTextContent(/Check the time settings/);
  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBeNull();
});

test('rejects blank fields without converting them to zero', async () => {
  renderWorksignin();
  fireEvent.change(screen.getByLabelText('Hours', { selector: '#workingHours' }), { target: { value: '' } });

  expect(screen.getByLabelText('Hours', { selector: '#workingHours' })).toHaveValue(null);
  await userEvent.click(screen.getByRole('button', { name: 'Clock in now' }));

  expect(screen.getByRole('status')).toHaveTextContent(/Check the time settings/);
  expect(JSON.parse(localStorage.getItem('workTimetest-user')).punchInTime).toBeNull();
});

test('refreshes the displayed clock at one-minute intervals', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  const start = new Date('2026-06-01T09:00:00.000Z');
  vi.setSystemTime(start);
  const { unmount } = renderWorksignin();
  fireEvent.click(screen.getByRole('button', { name: 'Clock in now' }));
  const summary = screen.getByRole('region', { name: 'Clock-in summary' });
  expect(summary.textContent.replace(/\s+/g, ' ')).toContain(start.toLocaleString().replace(/\s+/g, ' '));

  act(() => vi.advanceTimersByTime(60_000));
  expect(summary.textContent.replace(/\s+/g, ' ')).toContain(new Date(start.getTime() + 60_000).toLocaleString().replace(/\s+/g, ' '));
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
