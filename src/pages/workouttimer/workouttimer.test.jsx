import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import WorkoutTimerIndex from './index';
import WorkoutTimer from './timer';

function renderWorkout(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/workouttimer" element={<WorkoutTimerIndex />} />
        <Route path="/workouttimer/:tid" element={<WorkoutTimer />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

test('opens a workout and returns to the list', () => {
  renderWorkout('/workouttimer');

  fireEvent.click(screen.getByRole('link', { name: /cc.*choose workout/i }));
  expect(screen.getByLabelText('3 seconds remaining')).toHaveTextContent('00:03');

  fireEvent.click(screen.getByRole('link', { name: 'Back to workouts' }));
  expect(screen.getByRole('link', { name: /cc.*choose workout/i })).toBeInTheDocument();
});

test('pauses the countdown and advances to the next phase after resuming', () => {
  vi.useFakeTimers();
  renderWorkout('/workouttimer/1');

  fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByLabelText('2 seconds remaining')).toHaveTextContent('00:02');

  fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByLabelText('2 seconds remaining')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Timer paused.');

  fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByText('fc')).toBeInTheDocument();
  expect(screen.getByLabelText('20 seconds remaining')).toBeInTheDocument();
});

test('offers a way back when the workout is unavailable', () => {
  renderWorkout('/workouttimer/missing');

  expect(screen.getByRole('heading', { name: 'Workout unavailable' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to workouts' })).toHaveAttribute('href', '/workouttimer');
});
