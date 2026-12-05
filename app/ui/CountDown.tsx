'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import clsx from 'clsx';
import { BiLeaf, BiBed } from 'react-icons/bi';
import { FiRefreshCcw } from 'react-icons/fi';
import { IoPause, IoPlay } from 'react-icons/io5';
import { startFocusSession, endFocusSession } from '../lib/actions/focus-session';
import {
  loadTimerState,
  saveTimerState,
  clearTimerState,
} from '../lib/timer-storage';
import { createTimerWorker, type TimerWorkerMessage } from '../lib/timer-worker';

function formatTimeParts(totalSeconds: number): { minutes: string; seconds: string } {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = String(Math.floor(clamped / 60)).padStart(2, '0');
  const seconds = String(clamped % 60).padStart(2, '0');
  return { minutes, seconds };
}

function formatTabTitle(mode: 'focus' | 'rest', remainingSeconds: number): string {
  const { minutes, seconds } = formatTimeParts(remainingSeconds);
  const label = mode === 'focus' ? 'Focus' : 'Rest';
  return `${minutes}:${seconds} • ${label} | Grindo`;
}

function updateDocumentTitle(mode: 'focus' | 'rest', remainingSeconds: number | null): void {
  if (typeof document === 'undefined') return;
  document.title =
    remainingSeconds === null ? 'Grindo' : formatTabTitle(mode, remainingSeconds);
}

export default function CountDownTimer({
  taskId,
  onIncrement,
  focusTime,
  breakTime,
  isLoggedIn,
  isSettingsLoaded = true,
}: {
  taskId: string | null;
  onIncrement: (id: string) => void;
  focusTime: number;
  breakTime: number;
  isLoggedIn: boolean;
  isSettingsLoaded?: boolean;
}) {
  const [mode, setMode] = useState<'focus' | 'rest'>('focus');
  const [buttonStart, setButtonStart] = useState(false);
  const [timeLeft, setTimeLeft] = useState(focusTime);

  const sessionIdRef = useRef<string | null>(null);
  const sessionMaxSecondsRef = useRef<number | undefined>(undefined);
  const endTimeRef = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const completedEndTimeRef = useRef<number | null>(null);
  const hasHydratedRef = useRef(false);

  const totalTime = mode === 'focus' ? focusTime : breakTime;
  const prevTotalTimeRef = useRef(totalTime);

  const modeRef = useRef(mode);
  const taskIdRef = useRef(taskId);
  const focusTimeRef = useRef(focusTime);
  const breakTimeRef = useRef(breakTime);
  const isLoggedInRef = useRef(isLoggedIn);
  const onIncrementRef = useRef(onIncrement);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    taskIdRef.current = taskId;
  }, [taskId]);

  useEffect(() => {
    focusTimeRef.current = focusTime;
  }, [focusTime]);

  useEffect(() => {
    breakTimeRef.current = breakTime;
  }, [breakTime]);

  useEffect(() => {
    isLoggedInRef.current = isLoggedIn;
  }, [isLoggedIn]);

  useEffect(() => {
    onIncrementRef.current = onIncrement;
  }, [onIncrement]);

  const syncSessionId = (id: string | null) => {
    sessionIdRef.current = id;
  };

  const closeActiveSession = useCallback(async (maxDurationSeconds?: number) => {
    const id = sessionIdRef.current;
    if (!id) return;
    syncSessionId(null);
    try {
      await endFocusSession(id, maxDurationSeconds);
    } catch (err) {
      console.error('Failed to end focus session', err);
    }
  }, []);

  const unlockAudio = () => {
    if (typeof window === 'undefined') return;
    try {
      if (!audioRef.current) {
        const audio = new Audio('/notification.MP3');
        audio.preload = 'auto';
        audioRef.current = audio;
      }
      const audio = audioRef.current;
      audio.muted = true;
      void audio
        .play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        })
        .catch(() => {
          audio.muted = false;
        });
    } catch {
      // Ignore audio unlock failures
    }
  };

  const playNotificationSound = useCallback(() => {
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio('/notification.MP3');
      }
      const audio = audioRef.current;
      audio.muted = false;
      audio.currentTime = 0;
      audio.play().catch((err) => console.error('Audio play error:', err));
    } catch (err) {
      console.error('Failed to play sound', err);
    }
  }, []);

  const notifyCompletion = useCallback((finishedMode: 'focus' | 'rest') => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!document.hidden) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    try {
      const title =
        finishedMode === 'focus' ? 'Focus session complete!' : 'Break is over!';
      const body =
        finishedMode === 'focus'
          ? 'Time for a break.'
          : 'Ready for your next focus session.';
      const notification = new Notification(title, {
        body,
        icon: '/favicon.ico',
      });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // Ignore notification errors in restricted contexts
    }
  }, []);

  const stopWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'stop' });
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const completeSession = useCallback(
    (
      finishedMode: 'focus' | 'rest',
      activeTaskId: string | null,
      completedEndTime: number | null,
      options?: { silent?: boolean }
    ) => {
      if (
        completedEndTime !== null &&
        completedEndTimeRef.current === completedEndTime
      ) {
        return;
      }
      completedEndTimeRef.current = completedEndTime;

      stopWorker();
      endTimeRef.current = null;
      setButtonStart(false);
      updateDocumentTitle(finishedMode, null);

      const silent = options?.silent ?? false;

      if (finishedMode === 'focus') {
        const capSeconds = sessionMaxSecondsRef.current;
        sessionMaxSecondsRef.current = undefined;
        void closeActiveSession(capSeconds);
        if (activeTaskId && onIncrementRef.current) {
          onIncrementRef.current(activeTaskId);
        }
        if (!silent) {
          playNotificationSound();
          notifyCompletion('focus');
        }
        const nextDuration = breakTimeRef.current;
        setMode('rest');
        setTimeLeft(nextDuration);
        prevTotalTimeRef.current = nextDuration;
        saveTimerState({
          mode: 'rest',
          isRunning: false,
          endTime: null,
          remainingSeconds: nextDuration,
          plannedDuration: nextDuration,
          sessionMaxSeconds: nextDuration,
          taskId: activeTaskId,
          sessionId: null,
        });
      } else {
        sessionMaxSecondsRef.current = undefined;
        if (!silent) {
          playNotificationSound();
          notifyCompletion('rest');
        }
        const nextDuration = focusTimeRef.current;
        setMode('focus');
        setTimeLeft(nextDuration);
        prevTotalTimeRef.current = nextDuration;
        saveTimerState({
          mode: 'focus',
          isRunning: false,
          endTime: null,
          remainingSeconds: nextDuration,
          plannedDuration: nextDuration,
          sessionMaxSeconds: nextDuration,
          taskId: activeTaskId,
          sessionId: null,
        });
      }
    },
    [closeActiveSession, notifyCompletion, playNotificationSound, stopWorker]
  );

  // Hydrate and recover persisted timer state once settings have loaded
  useEffect(() => {
    if (!isSettingsLoaded || hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    const persisted = loadTimerState();
    if (!persisted) {
      setTimeLeft(focusTime);
      prevTotalTimeRef.current = focusTime;
      return;
    }

    syncSessionId(persisted.sessionId);
    sessionMaxSecondsRef.current = persisted.sessionMaxSeconds;

    if (persisted.isRunning && persisted.endTime !== null) {
      const remaining = Math.ceil((persisted.endTime - Date.now()) / 1000);
      if (remaining > 0) {
        const modeTotal = persisted.mode === 'focus' ? focusTime : breakTime;
        endTimeRef.current = persisted.endTime;
        prevTotalTimeRef.current = modeTotal;
        setMode(persisted.mode);
        setTimeLeft(remaining);
        setButtonStart(true);
      } else {
        const isStaleRecovery = Date.now() - persisted.endTime > 60_000;
        completeSession(persisted.mode, persisted.taskId, persisted.endTime, {
          silent: isStaleRecovery,
        });
      }
    } else {
      const modeTotal = persisted.mode === 'focus' ? focusTime : breakTime;
      endTimeRef.current = null;
      prevTotalTimeRef.current = modeTotal;
      setMode(persisted.mode);
      setTimeLeft(persisted.remainingSeconds);
      setButtonStart(false);
    }
  }, [isSettingsLoaded, focusTime, breakTime, completeSession]);

  // Apply new timer duration immediately when not running; defer when running
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    if (prevTotalTimeRef.current !== totalTime) {
      if (!buttonStart) {
        setTimeLeft(totalTime);
        saveTimerState({
          mode,
          isRunning: false,
          endTime: null,
          remainingSeconds: totalTime,
          plannedDuration: totalTime,
          sessionMaxSeconds: totalTime,
          taskId,
          sessionId: null,
        });
      }
      prevTotalTimeRef.current = totalTime;
    }
  }, [totalTime, buttonStart, mode, taskId]);

  // Web Worker clock + visibilitychange resync (skips React renders while hidden)
  useEffect(() => {
    if (!buttonStart) {
      updateDocumentTitle(modeRef.current, null);
      return;
    }

    const activeEndTime = endTimeRef.current;
    if (activeEndTime === null) {
      updateDocumentTitle(modeRef.current, null);
      return;
    }

    const handleRemainingCheck = (remaining: number) => {
      if (remaining <= 0) {
        completeSession(modeRef.current, taskIdRef.current, activeEndTime);
        return;
      }
      updateDocumentTitle(modeRef.current, remaining);
      if (!document.hidden) {
        setTimeLeft(remaining);
      }
    };

    const initialRemaining = Math.max(
      0,
      Math.ceil((activeEndTime - Date.now()) / 1000)
    );
    handleRemainingCheck(initialRemaining);
    if (initialRemaining <= 0) return;

    const worker = createTimerWorker();
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    if (worker) {
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<TimerWorkerMessage>) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'tick') {
          handleRemainingCheck(msg.remainingSeconds);
        } else if (msg.type === 'done') {
          completeSession(modeRef.current, taskIdRef.current, activeEndTime);
        }
      };
      worker.postMessage({ type: 'start', endTime: activeEndTime });
    } else {
      let lastSecond = -1;
      fallbackInterval = setInterval(() => {
        const remaining = Math.max(
          0,
          Math.ceil((activeEndTime - Date.now()) / 1000)
        );
        if (remaining <= 0) {
          if (fallbackInterval) clearInterval(fallbackInterval);
          completeSession(modeRef.current, taskIdRef.current, activeEndTime);
          return;
        }
        if (remaining !== lastSecond) {
          lastSecond = remaining;
          handleRemainingCheck(remaining);
        }
      }, 500);
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const target = endTimeRef.current;
      if (target === null) return;
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      if (remaining <= 0) {
        completeSession(modeRef.current, taskIdRef.current, target);
      } else {
        setTimeLeft(remaining);
        updateDocumentTitle(modeRef.current, remaining);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopWorker();
      if (fallbackInterval !== null) {
        clearInterval(fallbackInterval);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      updateDocumentTitle(modeRef.current, null);
    };
  }, [buttonStart, completeSession, stopWorker]);

  const toggleTimer = () => {
    if (buttonStart) {
      // Pausing
      const remaining =
        endTimeRef.current !== null
          ? Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
          : timeLeft;
      const capSeconds = sessionMaxSecondsRef.current;
      endTimeRef.current = null;
      sessionMaxSecondsRef.current = undefined;
      void closeActiveSession(capSeconds);
      saveTimerState({
        mode,
        isRunning: false,
        endTime: null,
        remainingSeconds: remaining,
        plannedDuration: totalTime,
        sessionMaxSeconds: remaining,
        taskId,
        sessionId: null,
      });
      setTimeLeft(remaining);
      setButtonStart(false);
      updateDocumentTitle(mode, null);
      return;
    }

    // Starting / resuming
    unlockAudio();
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {});
    }

    const startingSeconds = timeLeft === 0 ? totalTime : timeLeft;
    const newEndTime = Date.now() + startingSeconds * 1000;

    endTimeRef.current = newEndTime;
    completedEndTimeRef.current = null;
    sessionMaxSecondsRef.current = startingSeconds;

    saveTimerState({
      mode,
      isRunning: true,
      endTime: newEndTime,
      remainingSeconds: startingSeconds,
      plannedDuration: totalTime,
      sessionMaxSeconds: startingSeconds,
      taskId,
      sessionId: null,
    });

    setTimeLeft(startingSeconds);
    setButtonStart(true);

    if (mode === 'focus' && isLoggedIn) {
      const currentMode = mode;
      const currentTaskId = taskId;
      const currentTotal = totalTime;
      void startFocusSession(currentTaskId)
        .then((id) => {
          if (endTimeRef.current === newEndTime) {
            syncSessionId(id);
            saveTimerState({
              mode: currentMode,
              isRunning: true,
              endTime: newEndTime,
              remainingSeconds: startingSeconds,
              plannedDuration: currentTotal,
              sessionMaxSeconds: startingSeconds,
              taskId: currentTaskId,
              sessionId: id,
            });
          } else {
            // User already paused, reset, or switched mode before startFocusSession resolved
            void endFocusSession(id, startingSeconds).catch((err) =>
              console.error('Failed to close stale focus session', err)
            );
          }
        })
        .catch((err) => {
          console.error('Failed to start focus session', err);
        });
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        toggleTimer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // toggleTimer closes over current timer/session state
  });

  const handleModeSwitch = () => {
    if (buttonStart && mode === 'focus') {
      void closeActiveSession(sessionMaxSecondsRef.current);
    }
    endTimeRef.current = null;
    sessionMaxSecondsRef.current = undefined;
    const newMode = mode === 'focus' ? 'rest' : 'focus';
    const nextDuration = newMode === 'focus' ? focusTime : breakTime;
    prevTotalTimeRef.current = nextDuration;
    setMode(newMode);
    setTimeLeft(nextDuration);
    setButtonStart(false);
    updateDocumentTitle(newMode, null);
    saveTimerState({
      mode: newMode,
      isRunning: false,
      endTime: null,
      remainingSeconds: nextDuration,
      plannedDuration: nextDuration,
      sessionMaxSeconds: nextDuration,
      taskId,
      sessionId: null,
    });
  };

  const handleReset = () => {
    if (buttonStart && mode === 'focus') {
      void closeActiveSession(sessionMaxSecondsRef.current);
    }
    endTimeRef.current = null;
    sessionMaxSecondsRef.current = undefined;
    setTimeLeft(totalTime);
    setButtonStart(false);
    updateDocumentTitle(mode, null);
    clearTimerState();
  };

  const elapsed = totalTime - timeLeft;
  const progressPercent = totalTime > 0 ? elapsed / totalTime : 0;

  const radius = 90;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - progressPercent * circumference;

  const { minutes, seconds } = formatTimeParts(timeLeft);

  return (
    <div className="flex flex-col items-center justify-center bg-[#141e0f]/40 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)] p-10 rounded-4xl w-full max-w-3xl mb-8 relative z-10">
      <div className="relative w-[320px] h-80 flex items-center justify-center">
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-0 w-full h-full drop-shadow-lg overflow-visible"
        >
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-olive-green/20"
            strokeDasharray="4 6"
          />

          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="#a3e635"
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            transform="rotate(-90 100 100)"
            className={clsx(
              'drop-shadow-[0_0_15px_rgba(163,230,53,0.4)]',
              buttonStart
                ? 'transition-[stroke-dashoffset] duration-1000 ease-linear'
                : 'transition-none'
            )}
          />

          <g
            style={{
              transform: `rotate(${progressPercent * 360}deg)`,
              transformBox: 'view-box',
              transformOrigin: '100px 100px',
            }}
            className={clsx(
              buttonStart
                ? 'transition-transform duration-1000 ease-linear'
                : 'transition-none'
            )}
          >
            <circle
              cx="100"
              cy={100 - radius}
              r="6"
              fill="#a3e635"
              className="shadow-lg"
            />
          </g>
        </svg>

        <div className="relative flex flex-col items-center justify-center z-10 h-full gap-2">
          <button
            onClick={handleModeSwitch}
            className={clsx(
              'flex items-center gap-2 px-4 py-1.5 border rounded-full shadow-inner mb-2 transition-all cursor-pointer duration-300 outline-none select-none',
              mode === 'focus'
                ? 'bg-white/5 border-white/10 hover:bg-white/10 text-foreground/80'
                : 'bg-emerald-950/80 border-[#a3e635] text-white shadow-[0_0_15px_rgba(163,230,53,0.4)] scale-105'
            )}
          >
            {mode === 'focus' ? (
              <>
                <BiLeaf className="text-[#a3e635] w-4 h-4 animate-pulse" />
                <span className="text-xs font-semibold tracking-widest uppercase">
                  Focus Time
                </span>
              </>
            ) : (
              <>
                <BiBed className="text-[#a3e635] w-4 h-4 animate-bounce" />
                <span className="text-xs font-semibold tracking-widest uppercase">
                  Rest Mode
                </span>
              </>
            )}
          </button>

          <div className="text-7xl text-foreground font-bold tracking-widest font-sans drop-shadow-md my-2 tabular-nums">
            {minutes}:{seconds}
          </div>

          <button
            className={clsx(
              'mt-2 px-6 py-2 rounded-full font-bold text-foreground transition-all flex items-center gap-2 shadow-[0_4px_14px_rgba(0,0,0,0.2)] border',
              buttonStart
                ? 'bg-warm-brown/80 border-warm-brown hover:bg-warm-brown'
                : 'bg-olive-green/80 border-olive-green hover:bg-olive-green'
            )}
            onClick={toggleTimer}
          >
            {buttonStart ? (
              <IoPause className="w-5 h-5" />
            ) : (
              <IoPlay className="w-5 h-5" />
            )}
            <span className="tracking-widest uppercase text-sm">
              {buttonStart ? 'Pause' : timeLeft === 0 ? 'Restart' : 'Start'}
            </span>
          </button>
        </div>
      </div>

      <button
        onClick={handleReset}
        className="mt-8 flex items-center gap-2 text-foreground/60 hover:text-[#a3e635] transition-colors"
      >
        <FiRefreshCcw />
        <span className="text-sm font-semibold tracking-widest uppercase">
          Reset
        </span>
      </button>
    </div>
  );
}
