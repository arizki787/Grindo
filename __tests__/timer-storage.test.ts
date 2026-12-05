import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TIMER_STORAGE_KEY,
  clearTimerState,
  loadTimerState,
  saveTimerState,
  type PersistedTimerState,
} from '@/app/lib/timer-storage';

describe('timer-storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('returns null when storage is empty or contains invalid JSON', () => {
    expect(loadTimerState()).toBeNull();

    window.localStorage.setItem(TIMER_STORAGE_KEY, '{not-valid-json');
    expect(loadTimerState()).toBeNull();
  });

  it('round-trips valid PersistedTimerState for focus running and rest paused', () => {
    const runningFocus: PersistedTimerState = {
      mode: 'focus',
      isRunning: true,
      endTime: 1_700_000_000_000,
      remainingSeconds: 1500,
      plannedDuration: 1500,
      sessionMaxSeconds: 1500,
      taskId: 'task-1',
      sessionId: 'session-1',
    };

    saveTimerState(runningFocus);
    expect(loadTimerState()).toEqual(runningFocus);

    const pausedRest: PersistedTimerState = {
      mode: 'rest',
      isRunning: false,
      endTime: null,
      remainingSeconds: 300,
      plannedDuration: 300,
      sessionMaxSeconds: 300,
      taskId: null,
      sessionId: null,
    };

    saveTimerState(pausedRest);
    expect(loadTimerState()).toEqual(pausedRest);
  });

  it('rejects invalid persisted payloads', () => {
    const base: PersistedTimerState = {
      mode: 'focus',
      isRunning: false,
      endTime: null,
      remainingSeconds: 1500,
      plannedDuration: 1500,
      sessionMaxSeconds: 1500,
      taskId: null,
      sessionId: null,
    };

    const invalidPayloads: unknown[] = [
      null,
      'string',
      { ...base, mode: 'break' },
      { ...base, isRunning: 'yes' },
      { ...base, endTime: '1234' },
      { ...base, remainingSeconds: -1 },
      { ...base, plannedDuration: -5 },
      { ...base, sessionMaxSeconds: -10 },
      { ...base, taskId: 42 },
      { ...base, sessionId: false },
    ];

    for (const payload of invalidPayloads) {
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(payload));
      expect(loadTimerState()).toBeNull();
    }

    // JSON.stringify turns Infinity/NaN into null, so verify stringified NaN-like edge explicitly
    window.localStorage.setItem(
      TIMER_STORAGE_KEY,
      '{"mode":"focus","isRunning":false,"endTime":null,"remainingSeconds":"10","plannedDuration":10,"sessionMaxSeconds":10,"taskId":null,"sessionId":null}'
    );
    expect(loadTimerState()).toBeNull();
  });

  it('clears persisted timer state from localStorage', () => {
    const state: PersistedTimerState = {
      mode: 'focus',
      isRunning: false,
      endTime: null,
      remainingSeconds: 600,
      plannedDuration: 1500,
      sessionMaxSeconds: 600,
      taskId: null,
      sessionId: null,
    };

    saveTimerState(state);
    expect(window.localStorage.getItem(TIMER_STORAGE_KEY)).not.toBeNull();

    clearTimerState();
    expect(window.localStorage.getItem(TIMER_STORAGE_KEY)).toBeNull();
  });

  it('handles localStorage errors gracefully without throwing', () => {
    const state: PersistedTimerState = {
      mode: 'focus',
      isRunning: false,
      endTime: null,
      remainingSeconds: 1500,
      plannedDuration: 1500,
      sessionMaxSeconds: 1500,
      taskId: null,
      sessionId: null,
    };

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    expect(() => saveTimerState(state)).not.toThrow();
    expect(loadTimerState()).toBeNull();
    expect(() => clearTimerState()).not.toThrow();
  });
});
