import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';

describe('NetWatch Client', () => {
  it('renders login page when unauthenticated', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'NetWatch' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});
