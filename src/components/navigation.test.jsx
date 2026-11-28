import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import Navigation from './navigation';

vi.mock('hooks/customhooks', () => ({
  useAuth: () => ({ token: 'test-user', onLogout: vi.fn() }),
}));

const pageLinks = [
  ['Dashboard', '/dashboard'],
  ['Habit Track', '/habittrack'],
  ['Ledger', '/ledger'],
  ['Work Sign In', '/worksignin'],
  ['Workout Timer', '/workouttimer'],
  ['Cloud Player', '/player'],
  ['Settings', '/settings'],
];

function renderNavigation(initialEntry = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Navigation />
      <Routes>
        {pageLinks.map(([label, path]) => (
          <Route key={path} path={path} element={<h1>{label} page</h1>} />
        ))}
      </Routes>
    </MemoryRouter>
  );
}

describe('Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders links to all main pages', () => {
    renderNavigation();

    for (const [label, path] of pageLinks) {
      expect(screen.getByRole('link', { name: label, hidden: true })).toHaveAttribute('href', path);
    }
  });

  it('opens and collapses the mobile menu while updating aria-expanded', async () => {
    renderNavigation();
    const toggle = screen.getByRole('button', { name: /menu/i });
    const menu = document.getElementById('primary-navigation');

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(menu).not.toHaveClass('is-open');

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(menu).toHaveClass('is-open');

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(menu).not.toHaveClass('is-open');
  });

  it('closes the menu after navigating to another page', async () => {
    renderNavigation();
    const toggle = screen.getByRole('button', { name: /menu/i });
    const menu = document.getElementById('primary-navigation');

    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole('link', { name: 'Ledger' }));

    expect(screen.getByRole('heading', { name: 'Ledger page' })).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(menu).not.toHaveClass('is-open');
  });

  it('marks the current page link as active', () => {
    renderNavigation('/settings');

    expect(screen.getByRole('link', { name: 'Settings', hidden: true })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Settings', hidden: true })).toHaveClass('active');
  });
});
