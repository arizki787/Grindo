import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockSql = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/app/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

import {
  endFocusSession,
  startFocusSession,
} from '@/app/lib/actions/focus-session';

describe('focus-session server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-abc' } } });
  });

  describe('startFocusSession', () => {
    it('throws Unauthorized when unauthenticated', async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });

      await expect(startFocusSession('task-1')).rejects.toThrow('Unauthorized');
      expect(mockSql).not.toHaveBeenCalled();
    });

    it('inserts a focus session and returns its id', async () => {
      mockSql.mockResolvedValueOnce([{ id: 'session-42' }]);

      const sessionId = await startFocusSession('task-1');

      expect(sessionId).toBe('session-42');
      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('INSERT INTO focus_sessions');
      expect(values).toEqual(['task-1', 'user-abc']);
    });
  });

  describe('endFocusSession', () => {
    it('runs capped update with floored maxDurationSeconds and revalidates report and root', async () => {
      mockSql.mockResolvedValueOnce([]);

      await endFocusSession('session-42', 1500.8);

      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('make_interval');
      expect(values).toEqual([1500, 1500, 'session-42', 'user-abc']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/?tab=report');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    });

    it('runs uncapped update when cap is omitted, negative, or NaN', async () => {
      mockSql.mockResolvedValue([]);

      await endFocusSession('session-1');
      let [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).not.toContain('make_interval');
      expect(values).toEqual(['session-1', 'user-abc']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/?tab=report');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');

      vi.clearAllMocks();
      await endFocusSession('session-2', -10);
      [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).not.toContain('make_interval');
      expect(values).toEqual(['session-2', 'user-abc']);

      vi.clearAllMocks();
      await endFocusSession('session-3', Number.NaN);
      [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).not.toContain('make_interval');
      expect(values).toEqual(['session-3', 'user-abc']);
    });
  });
});
