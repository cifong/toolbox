import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { AuthContext } from 'context/authContext';
import Meals from './meals';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-23T12:00:00'));
});

afterEach(() => vi.useRealTimers());

function renderMeals() {
  return render(
    <AuthContext.Provider value={{ token: 'test-user' }}>
      <Meals />
    </AuthContext.Provider>
  );
}

test('adds an expense and persists the amount', async () => {
  renderMeals();

  const amountInput = screen.getAllByRole('spinbutton', { name: /^Expense amount/ })[0];
  await userEvent.type(amountInput, '12.5');
  await userEvent.click(amountInput.closest('form').querySelector('[type="submit"]'));

  expect(screen.getByRole('button', { name: '12.5' })).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('meallisttest-user'))[0].expendDetail).toEqual([12.5]);
});

test('rejects a zero expense with a helpful message', async () => {
  renderMeals();

  const amountInput = screen.getAllByRole('spinbutton', { name: /^Expense amount/ })[0];
  await userEvent.type(amountInput, '0');
  await userEvent.click(amountInput.closest('form').querySelector('[type="submit"]'));

  expect(screen.getAllByRole('status')[0]).toHaveTextContent('Enter an amount greater than NT$ 0.');
});

test('settles the week once, adds the balance, and clears expense rows', async () => {
  renderMeals();

  const amountInput = screen.getAllByRole('spinbutton', { name: /^Expense amount/ })[1];
  await userEvent.type(amountInput, '12');
  await userEvent.click(amountInput.closest('form').querySelector('[type="submit"]'));
  await userEvent.click(screen.getByRole('button', { name: 'Settle week' }));

  expect(screen.getByLabelText('Current balance (NT$)')).toHaveValue(988);
  expect(JSON.parse(localStorage.getItem('meallisttest-user'))[1].expendDetail).toEqual([]);
  expect(JSON.parse(localStorage.getItem('mealsConfigtest-user'))).toMatchObject({
    balance: 988,
    lastSettledWeek: '2026-11-22'
  });
});

test('blocks a second settlement in the same week', async () => {
  renderMeals();

  const settleButton = screen.getByRole('button', { name: 'Settle week' });
  await userEvent.click(settleButton);
  expect(screen.getByLabelText('Current balance (NT$)')).toHaveValue(1000);

  expect(settleButton).toBeDisabled();
  expect(screen.getByText('This week has already been settled.')).toBeInTheDocument();
  expect(screen.getByLabelText('Current balance (NT$)')).toHaveValue(1000);
});

test('allows settlement again in a new week', async () => {
  const view = renderMeals();

  await userEvent.click(screen.getByRole('button', { name: 'Settle week' }));
  expect(screen.getByLabelText('Current balance (NT$)')).toHaveValue(1000);

  vi.setSystemTime(new Date('2026-11-30T12:00:00'));
  view.unmount();
  renderMeals();

  const settleButton = screen.getByRole('button', { name: 'Settle week' });
  expect(settleButton).toBeEnabled();
  await userEvent.click(settleButton);
  expect(screen.getByLabelText('Current balance (NT$)')).toHaveValue(2000);
});
