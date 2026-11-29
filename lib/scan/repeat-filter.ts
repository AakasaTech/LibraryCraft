/**
 * Cameras report the same barcode many times a second. A code is ignored while it keeps being seen
 * within `windowMs` of its last sighting; a different code is accepted at once.
 */
export function createRepeatFilter(windowMs = 3000, now: () => number = Date.now) {
  let last: string | null = null;
  let lastSeen = 0;
  return {
    accept(code: string): boolean {
      const t = now();
      const repeat = code === last && t - lastSeen < windowMs;
      last = code;
      lastSeen = t;
      return !repeat;
    },
  };
}
