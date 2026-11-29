import { parseIsbn } from "@/lib/isbn/isbn";

/**
 * USB barcode scanners act as keyboards ("keyboard wedge"): they type the digits very fast, then Enter.
 * `key()` returns the ISBN on Enter only when every key arrived within `maxGapMs` of the one before,
 * so a person typing (slowly) is never mistaken for a scanner.
 */
export function createWedgeBuffer({ maxGapMs = 50, now = Date.now }: { maxGapMs?: number; now?: () => number } = {}) {
  let buffer = "";
  let lastAt = 0;
  return {
    key(key: string): string | null {
      const t = now();
      const fast = t - lastAt <= maxGapMs;
      lastAt = t;
      if (key === "Enter") {
        const code = fast ? buffer : "";
        buffer = "";
        return code.length >= 10 && parseIsbn(code) ? code : null;
      }
      if (/^[0-9Xx]$/.test(key)) buffer = (fast ? buffer : "") + key;
      else buffer = "";
      return null;
    },
  };
}
