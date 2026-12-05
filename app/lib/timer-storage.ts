export const TIMER_STORAGE_KEY = 'grindo_timer_state';
export const SELECTED_TASK_STORAGE_KEY = 'grindo_selected_task';

export interface PersistedTimerState {
  mode: 'focus' | 'rest';
  isRunning: boolean;
  endTime: number | null;
  remainingSeconds: number;
  plannedDuration: number;
  sessionMaxSeconds: number;
  taskId: string | null;
  sessionId: string | null;
}

function isValidPersistedTimerState(value: unknown): value is PersistedTimerState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;

  if (v.mode !== 'focus' && v.mode !== 'rest') return false;
  if (typeof v.isRunning !== 'boolean') return false;
  if (v.endTime !== null && (typeof v.endTime !== 'number' || !Number.isFinite(v.endTime))) {
    return false;
  }
  if (typeof v.remainingSeconds !== 'number' || !Number.isFinite(v.remainingSeconds) || v.remainingSeconds < 0) {
    return false;
  }
  if (typeof v.plannedDuration !== 'number' || !Number.isFinite(v.plannedDuration) || v.plannedDuration < 0) {
    return false;
  }
  if (typeof v.sessionMaxSeconds !== 'number' || !Number.isFinite(v.sessionMaxSeconds) || v.sessionMaxSeconds < 0) {
    return false;
  }
  if (v.taskId !== null && typeof v.taskId !== 'string') return false;
  if (v.sessionId !== null && typeof v.sessionId !== 'string') return false;

  return true;
}

export function loadTimerState(): PersistedTimerState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPersistedTimerState(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveTimerState(state: PersistedTimerState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearTimerState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TIMER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
