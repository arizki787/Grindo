import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CountDownTimer from '@/app/ui/CountDown';
import {
  TIMER_STORAGE_KEY,
  loadTimerState,
  saveTimerState,
} from '@/app/lib/timer-storage';

const mockStartFocusSession = vi.fn();
const mockEndFocusSession = vi.fn();

vi.mock('@/app/lib/actions/focus-session', () => ({
  startFocusSession: (...args: unknown[]) => mockStartFocusSession(...args),
  endFocusSession: (...args: unknown[]) => mockEndFocusSession(...args),
}));

vi.mock('@/app/lib/timer-worker', () => ({
  createTimerWorker: () => null,
}));

describe('CountDownTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
    window.localStorage.clear();
    vi.clearAllMocks();
    mockStartFocusSession.mockResolvedValue('session-1');
    mockEndFocusSession.mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders initial formatted focus time and controls', () => {
    render(
      <CountDownTimer
        taskId="task-1"
        onIncrement={vi.fn()}
        focusTime={1500}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    expect(screen.getByText('25:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /focus time/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset/i })).toBeInTheDocument();
  });

  it('counts down when started, persists running state, and preserves remaining seconds on pause', () => {
    render(
      <CountDownTimer
        taskId="task-1"
        onIncrement={vi.fn()}
        focusTime={1500}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /start/i }));

    const runningState = loadTimerState();
    expect(runningState).not.toBeNull();
    expect(runningState?.isRunning).toBe(true);
    expect(runningState?.mode).toBe('focus');
    expect(runningState?.remainingSeconds).toBe(1500);

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText('24:55')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /pause/i }));

    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
    const pausedState = loadTimerState();
    expect(pausedState?.isRunning).toBe(false);
    expect(pausedState?.endTime).toBeNull();
    expect(pausedState?.remainingSeconds).toBe(1495);
  });

  it('completes a focus session, increments task, switches to Rest Mode, and persists rest state', () => {
    const onIncrement = vi.fn();

    render(
      <CountDownTimer
        taskId="task-42"
        onIncrement={onIncrement}
        focusTime={10}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /start/i }));

    act(() => {
      vi.advanceTimersByTime(10_500);
    });

    expect(onIncrement).toHaveBeenCalledTimes(1);
    expect(onIncrement).toHaveBeenCalledWith('task-42');
    expect(screen.getByRole('button', { name: /rest mode/i })).toBeInTheDocument();
    expect(screen.getByText('05:00')).toBeInTheDocument();

    const saved = loadTimerState();
    expect(saved?.mode).toBe('rest');
    expect(saved?.isRunning).toBe(false);
    expect(saved?.remainingSeconds).toBe(300);
  });

  it('recovers an active running timer from localStorage on mount', () => {
    saveTimerState({
      mode: 'focus',
      isRunning: true,
      endTime: Date.now() + 90_000,
      remainingSeconds: 120,
      plannedDuration: 1500,
      sessionMaxSeconds: 120,
      taskId: 'task-1',
      sessionId: null,
    });

    render(
      <CountDownTimer
        taskId="task-1"
        onIncrement={vi.fn()}
        focusTime={1500}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    expect(screen.getByText('01:30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause/i })).toBeInTheDocument();
  });

  it('recovers an expired focus timer from localStorage on mount', () => {
    const onIncrement = vi.fn();

    saveTimerState({
      mode: 'focus',
      isRunning: true,
      endTime: Date.now() - 10_000,
      remainingSeconds: 10,
      plannedDuration: 1500,
      sessionMaxSeconds: 1500,
      taskId: 'task-7',
      sessionId: null,
    });

    render(
      <CountDownTimer
        taskId="task-7"
        onIncrement={onIncrement}
        focusTime={1500}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    expect(onIncrement).toHaveBeenCalledTimes(1);
    expect(onIncrement).toHaveBeenCalledWith('task-7');
    expect(screen.getByRole('button', { name: /rest mode/i })).toBeInTheDocument();
    expect(screen.getByText('05:00')).toBeInTheDocument();
  });

  it('switches modes and resets timer while clearing localStorage', () => {
    render(
      <CountDownTimer
        taskId="task-1"
        onIncrement={vi.fn()}
        focusTime={1500}
        breakTime={300}
        isLoggedIn={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /focus time/i }));
    expect(screen.getByRole('button', { name: /rest mode/i })).toBeInTheDocument();
    expect(screen.getByText('05:00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /rest mode/i }));
    expect(screen.getByRole('button', { name: /focus time/i })).toBeInTheDocument();
    expect(screen.getByText('25:00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /start/i }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('24:57')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(screen.getByText('25:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
    expect(window.localStorage.getItem(TIMER_STORAGE_KEY)).toBeNull();
  });
});
