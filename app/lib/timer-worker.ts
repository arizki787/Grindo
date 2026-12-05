export type TimerWorkerMessage =
  | { type: 'tick'; remainingSeconds: number }
  | { type: 'done' };

const WORKER_SOURCE = `
let intervalId = null;
let targetEndTime = null;
let lastPosted = -1;

function clearTimer() {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
  targetEndTime = null;
  lastPosted = -1;
}

function checkTime() {
  if (targetEndTime === null) return;
  const remainingSeconds = Math.max(0, Math.ceil((targetEndTime - Date.now()) / 1000));
  if (remainingSeconds <= 0) {
    clearTimer();
    self.postMessage({ type: 'done' });
    return;
  }
  if (remainingSeconds !== lastPosted) {
    lastPosted = remainingSeconds;
    self.postMessage({ type: 'tick', remainingSeconds });
  }
}

self.onmessage = function (event) {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'start' && typeof data.endTime === 'number') {
    clearTimer();
    targetEndTime = data.endTime;
    checkTime();
    if (targetEndTime !== null) {
      intervalId = setInterval(checkTime, 500);
    }
  } else if (data.type === 'stop') {
    clearTimer();
  }
};
`;

export function createTimerWorker(): Worker | null {
  if (
    typeof window === 'undefined' ||
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined'
  ) {
    return null;
  }

  try {
    const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    return worker;
  } catch {
    return null;
  }
}
