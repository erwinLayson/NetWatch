import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/contexts/AuthContext';
import { SocketProvider } from '../src/contexts/SocketContext';
import { ThemeProvider } from '../src/contexts/ThemeContext';
import { DashboardLayout } from '../src/layouts/DashboardLayout';

describe('DashboardLayout', () => {
  it('uses a flex viewport shell with a fixed sidebar and scrollable main content', () => {
    const { container } = render(
      <ThemeProvider>
        <AuthProvider>
          <SocketProvider>
            <MemoryRouter initialEntries={['/']}>
              <Routes>
                <Route element={<DashboardLayout />}>
                  <Route path="/" element={<div>Dashboard Content</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </SocketProvider>
        </AuthProvider>
      </ThemeProvider>
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell).toHaveClass('flex', 'h-screen', 'overflow-hidden');

    const sidebar = container.querySelector('aside');
    expect(sidebar).toHaveClass('lg:flex', 'flex-col', 'shrink-0');

    const main = screen.getByRole('main');
    expect(main).toHaveClass('flex-1', 'overflow-y-auto');
  });
});
