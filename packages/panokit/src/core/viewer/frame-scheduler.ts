/**
 * One scheduler drives all drawing. `request()` asks for a frame; the frame callback returns
 * true while something still moves. When nothing moves, no frame is drawn.
 */
export interface Scheduler {
  request(): void;
  stop(): void;
  /** Frames drawn so far. */
  frames(): number;
}

export function createScheduler(frame: (now: number) => boolean, canRun: () => boolean): Scheduler {
  let id = 0;
  let count = 0;
  function tick(now: number): void {
    id = 0;
    if (!canRun()) return;
    count++;
    if (frame(now)) request();
  }
  function request(): void {
    if (!id && canRun()) id = requestAnimationFrame(tick);
  }
  return {
    request,
    stop() {
      cancelAnimationFrame(id);
      id = 0;
    },
    frames: () => count,
  };
}
