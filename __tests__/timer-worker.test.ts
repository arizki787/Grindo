import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTimerWorker } from '@/app/lib/timer-worker';

describe('timer-worker', () => {
  const originalWorker = globalThis.Worker;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    if (originalWorker === undefined) {
      Reflect.deleteProperty(globalThis, 'Worker');
    } else {
      globalThis.Worker = originalWorker;
    }
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('returns null when global Worker is undefined', () => {
    Reflect.deleteProperty(globalThis, 'Worker');
    expect(createTimerWorker()).toBeNull();
  });

  it('creates a Worker from a Blob URL, revokes the URL, and returns the instance', () => {
    const mockWorkerInstance = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
    };
    const WorkerMock = vi.fn(function (this: unknown) {
      return mockWorkerInstance;
    }) as unknown as typeof Worker;

    globalThis.Worker = WorkerMock;
    const createUrlSpy = vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:grindo-worker-url');
    const revokeUrlSpy = vi.fn();
    URL.createObjectURL = createUrlSpy;
    URL.revokeObjectURL = revokeUrlSpy;

    const worker = createTimerWorker();

    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(createUrlSpy.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(WorkerMock).toHaveBeenCalledWith('blob:grindo-worker-url');
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:grindo-worker-url');
    expect(worker).toBe(mockWorkerInstance);
  });

  it('returns null when the Worker constructor throws', () => {
    globalThis.Worker = vi.fn(function () {
      throw new Error('Worker blocked');
    }) as unknown as typeof Worker;
    URL.createObjectURL = vi.fn(() => 'blob:grindo-worker-url');
    URL.revokeObjectURL = vi.fn();

    expect(createTimerWorker()).toBeNull();
  });
});
