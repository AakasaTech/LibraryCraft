import { describe, expect, it } from "vitest";
import { createRepeatFilter } from "@/lib/scan/repeat-filter";
import { createWedgeBuffer } from "@/lib/scan/wedge";
import { displayBook, overridesFor } from "@/lib/catalogue/display";

function clock(start = 1000) {
  let t = start;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

describe("createRepeatFilter", () => {
  it("ignores the same code seen again within 3 s, measured from its last sighting", () => {
    const c = clock();
    const f = createRepeatFilter(3000, c.now);
    expect(f.accept("9780261103573")).toBe(true);
    c.tick(500);
    expect(f.accept("9780261103573")).toBe(false);
    c.tick(2900); // 2.9 s after the last sighting: still the same book in front of the camera
    expect(f.accept("9780261103573")).toBe(false);
    c.tick(3000);
    expect(f.accept("9780261103573")).toBe(true);
  });

  it("accepts a different code at once", () => {
    const c = clock();
    const f = createRepeatFilter(3000, c.now);
    expect(f.accept("9780261103573")).toBe(true);
    c.tick(10);
    expect(f.accept("9780140328721")).toBe(true);
    c.tick(10);
    expect(f.accept("9780261103573")).toBe(true);
  });
});

describe("createWedgeBuffer", () => {
  function type(w: ReturnType<typeof createWedgeBuffer>, c: ReturnType<typeof clock>, keys: string[], gap: number) {
    let out: string | null = null;
    for (const k of keys) {
      c.tick(gap);
      out = w.key(k);
    }
    return out;
  }
  const keys = (s: string) => [...s, "Enter"];

  it("returns the ISBN when a scanner types it fast and presses Enter", () => {
    const c = clock();
    const w = createWedgeBuffer({ maxGapMs: 50, now: c.now });
    expect(type(w, c, keys("9780261103573"), 5)).toBe("9780261103573");
    expect(type(w, c, keys("026110357X"), 5)).toBeNull(); // bad check digit
    expect(type(w, c, keys("0261103571"), 5)).toBe("0261103571"); // ISBN-10 is fine
  });

  it("ignores human-speed typing and non-ISBN codes", () => {
    const c = clock();
    const w = createWedgeBuffer({ maxGapMs: 50, now: c.now });
    expect(type(w, c, keys("9780261103573"), 150)).toBeNull();
    expect(type(w, c, keys("12345"), 5)).toBeNull();
    expect(type(w, c, keys("4006381333931"), 5)).toBeNull(); // EAN-13 but not an ISBN
  });

  it("a slow pause mid-code restarts the buffer", () => {
    const c = clock();
    const w = createWedgeBuffer({ maxGapMs: 50, now: c.now });
    type(w, c, [..."978026"], 5);
    c.tick(500);
    expect(type(w, c, keys("9780261103573"), 5)).toBe("9780261103573");
  });
});

describe("displayBook / overridesFor", () => {
  const edition = { title: "The Hobbit", subtitle: null, authors: ["J. R. R. Tolkien"], publisher: "Allen", year: 1937 };

  it("prefers the copy's overrides and falls back to the edition", () => {
    expect(displayBook({ edition, title: null, authors: [] })).toMatchObject(edition);
    expect(displayBook({ edition, title: "Hobbit (signed)", authors: ["Tolkien"], year: 1951 })).toMatchObject({
      title: "Hobbit (signed)",
      authors: ["Tolkien"],
      year: 1951,
      publisher: "Allen",
    });
  });

  it("keeps only the fields that differ from the edition", () => {
    expect(overridesFor(edition, { ...edition })).toEqual({});
    expect(overridesFor(edition, { title: "", authors: [] })).toEqual({});
    expect(overridesFor(edition, { ...edition, title: "Der Hobbit", year: 1957 })).toEqual({ title: "Der Hobbit", year: 1957 });
  });
});
