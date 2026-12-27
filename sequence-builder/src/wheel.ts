/** Pixels of scrolling for one step, and the pause that ends a gesture */
const STEP = 50;
const PAUSE = 200;

export interface WheelMove {
  deltaX: number;
  deltaY: number;
  /** 1: the deltas are lines, not pixels */
  deltaMode: number;
  timeStamp: number;
}

/**
 * Turns wheel events into steps of -1, 0 or 1 (1 is upwards). A notch of a
 * mouse wheel is one step; a trackpad sends many small moves, which add up.
 */
export function wheelSteps() {
  let last = -Infinity;
  let sum = 0;

  return ({ deltaX, deltaY, deltaMode, timeStamp }: WheelMove): number => {
    if (Math.abs(deltaX) >= Math.abs(deltaY)) return 0; // sideways

    const starts = timeStamp - last > PAUSE;
    last = timeStamp;
    if (starts || deltaY * sum < 0) sum = 0;
    sum += deltaMode === 1 ? deltaY * STEP : deltaY;

    if (!starts && Math.abs(sum) < STEP) return 0;
    sum = 0;
    return deltaY < 0 ? 1 : -1;
  };
}
