import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: vi.fn(),
    },
  }),
}));

import Report from '@/app/ui/Report';
import type { DailyReport } from '@/app/lib/definition';

describe('Report', () => {
  it('renders sign-in prompt when logged out', () => {
    render(<Report isLoggedIn={false} />);

    expect(screen.getByText('Sign in to view your report')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in with google/i })).toBeInTheDocument();
  });

  it('renders today focus, weekly total formatted with hours, and session count when logged in', () => {
    const data: DailyReport[] = [
      { day: '2026-12-04', total_seconds: 2700, sessions: 2 },
      { day: '2026-12-05', total_seconds: 2700, sessions: 1 },
    ];

    render(<Report data={data} isLoggedIn={true} />);

    expect(screen.getByText("Today's focus")).toBeInTheDocument();
    expect(screen.getByText('45m')).toBeInTheDocument();
    expect(screen.getByText("This week's total")).toBeInTheDocument();
    expect(screen.getByText('1h 30m')).toBeInTheDocument();
    expect(screen.getByText('Sessions this week')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});
