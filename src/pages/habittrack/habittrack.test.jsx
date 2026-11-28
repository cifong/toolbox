import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthContext } from 'context/authContext';
import HabitTrack from './habittrack';

function renderHabitTrack() {
  return render(
    <AuthContext.Provider value={{ token: 'test-user' }}>
      <HabitTrack />
    </AuthContext.Provider>
  );
}

beforeEach(() => localStorage.clear());

test('adds a trimmed habit and stores completion when checked', async () => {
  renderHabitTrack();

  await userEvent.type(screen.getByRole('textbox', { name: 'Habit name' }), '  Walk  ');
  await userEvent.click(screen.getByRole('button', { name: 'Add habit' }));

  expect(screen.getAllByText('Walk', { selector: '.habit-name-span' })).toHaveLength(2);
  expect(screen.getByRole('status')).toHaveTextContent('Walk added to your habits.');

  const checkbox = screen.getAllByRole('checkbox')[0];
  await userEvent.click(checkbox);

  expect(JSON.parse(localStorage.getItem('habitlisttest-user'))[0].list).not.toBe(0);
  expect(screen.getByRole('status')).toHaveTextContent(/Walk marked done/);
});

test('asks before clearing this week and preserves checkmarks when cancelled', async () => {
  localStorage.setItem('habitlisttest-user', JSON.stringify([{ name: 'Read', id: 1, list: 3 }]));
  renderHabitTrack();

  await userEvent.click(screen.getByRole('button', { name: 'Clear this week' }));

  expect(screen.getByText(/clear all habit checkmarks for this week/i)).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('habitlisttest-user'))[0].list).toBe(3);

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(JSON.parse(localStorage.getItem('habitlisttest-user'))[0].list).toBe(3);
  expect(screen.queryByRole('button', { name: 'Confirm clear' })).not.toBeInTheDocument();
});

test('clears every habit checkmark only after confirmation', async () => {
  localStorage.setItem('habitlisttest-user', JSON.stringify([
    { name: 'Read', id: 1, list: 3 },
    { name: 'Walk', id: 2, list: 64 }
  ]));
  renderHabitTrack();

  await userEvent.click(screen.getByRole('button', { name: 'Clear this week' }));
  expect(JSON.parse(localStorage.getItem('habitlisttest-user')).map(habit => habit.list)).toEqual([3, 64]);

  await userEvent.click(screen.getByRole('button', { name: 'Confirm clear' }));

  expect(JSON.parse(localStorage.getItem('habitlisttest-user')).map(habit => habit.list)).toEqual([0, 0]);
});

test('disables clear when there are no checkmarks and rejects a blank habit name', async () => {
  const { unmount } = renderHabitTrack();

  expect(screen.getByRole('button', { name: 'Clear this week' })).toBeDisabled();

  await userEvent.type(screen.getByRole('textbox', { name: 'Habit name' }), '   ');
  fireEvent.submit(screen.getByRole('textbox', { name: 'Habit name' }).closest('form'));
  expect(screen.getByRole('status')).toHaveTextContent('Enter a habit name before adding it.');

  unmount();
  localStorage.setItem('habitlisttest-user', JSON.stringify([{ name: 'Read', id: 1, list: 0 }]));
  renderHabitTrack();
  expect(screen.getByRole('button', { name: 'Clear this week' })).toBeDisabled();
});
