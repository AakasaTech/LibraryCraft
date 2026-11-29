"use client";
import { useEffect, useRef, useState } from "react";
import { normalizeIsbn, parseIsbn } from "@/lib/isbn/isbn";
import { createRepeatFilter } from "@/lib/scan/repeat-filter";
import { createWedgeBuffer } from "@/lib/scan/wedge";

type CameraError = "insecure" | "denied" | "no-camera" | "failed";

const MESSAGES: Record<CameraError, string> = {
  insecure: "The camera only works over a secure (https) connection. Type the ISBN below instead.",
  denied: "Camera access was blocked. Allow the camera for this site in your browser settings, then try again.",
  "no-camera": "We couldn't find a camera on this device. Type the ISBN below, or use a USB barcode scanner.",
  failed: "The camera couldn't start. Close other apps using it and try again, or type the ISBN below.",
};

type BarcodeDetectorCtor = {
  new (options: { formats: string[] }): { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
  getSupportedFormats(): Promise<string[]>;
};

function cameraError(err: unknown): CameraError {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no-camera";
  return "failed";
}

function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.1;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.08);
}

/**
 * Reads ISBN barcodes from the camera (BarcodeDetector, falling back to ZXing) and from USB
 * "keyboard wedge" scanners. Each new ISBN is passed to `onCode` once; repeats within 3 s are ignored.
 */
export function Scanner({ onCode }: { onCode: (isbn: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const handleRef = useRef<(raw: string) => void>(() => {});
  const unmountedRef = useRef(false);
  const [filter] = useState(() => createRepeatFilter());
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<CameraError | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null); // null: this camera has no torch

  useEffect(() => {
    handleRef.current = (raw) => {
      const code = normalizeIsbn(raw);
      if (!parseIsbn(code) || !filter.accept(code)) return;
      beep(audioRef.current);
      navigator.vibrate?.(80);
      onCode(code);
    };
  });

  // USB scanners type fast and press Enter. Typing in a form field is left alone.
  useEffect(() => {
    const wedge = createWedgeBuffer();
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const code = wedge.key(e.key);
      if (code) {
        e.preventDefault();
        handleRef.current(code);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopRef.current?.();
    };
  }, []);

  async function start() {
    setError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setError("insecure");
    // Created inside the tap so iOS lets it play sound.
    audioRef.current ??= new AudioContext();
    setStarting(true);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      const caps = track.getCapabilities?.() as { torch?: boolean } | undefined;
      setTorch(caps?.torch ? false : null);

      let stopDecoding: () => void;
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (Detector && (await Detector.getSupportedFormats()).includes("ean_13")) {
        const detector = new Detector({ formats: ["ean_13"] });
        let busy = false;
        const timer = setInterval(async () => {
          if (busy || video.readyState < 2) return;
          busy = true;
          try {
            for (const barcode of await detector.detect(video)) handleRef.current(barcode.rawValue);
          } catch {
            // A frame that can't be read is normal; try the next one.
          } finally {
            busy = false;
          }
        }, 150);
        stopDecoding = () => clearInterval(timer);
      } else {
        const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);
        const controls = await new BrowserMultiFormatOneDReader(hints).decodeFromStream(stream, video, (result) => {
          if (result) handleRef.current(result.getText());
        });
        stopDecoding = () => controls.stop();
      }
      const opened = stream;
      stopRef.current = () => {
        stopDecoding();
        opened.getTracks().forEach((t) => t.stop());
        video.srcObject = null;
      };
      // Left the page while the camera was starting: the unmount clean-up had nothing to stop yet.
      if (unmountedRef.current) return stopRef.current();
      setRunning(true);
    } catch (err) {
      console.warn("[scanner] camera failed", err);
      stream?.getTracks().forEach((t) => t.stop());
      setError(cameraError(err));
    } finally {
      setStarting(false);
    }
  }

  function stop() {
    stopRef.current?.();
    stopRef.current = null;
    trackRef.current = null;
    setRunning(false);
    setTorch(null);
  }

  async function toggleTorch() {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={running ? "relative overflow-hidden rounded-xl bg-black" : "hidden"}>
        <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full object-cover" />
        <div aria-hidden className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 bg-red-500/80" />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={running ? stop : start}
          disabled={starting}
          className="h-12 flex-1 rounded-lg bg-neutral-900 px-4 font-medium text-white disabled:opacity-60"
        >
          {starting ? "Starting camera…" : running ? "Stop camera" : "Start camera"}
        </button>
        {torch !== null && (
          <button type="button" onClick={toggleTorch} aria-pressed={torch} className="h-12 rounded-lg border border-neutral-300 px-4 font-medium">
            Torch
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {MESSAGES[error]}
        </p>
      )}
      <p className="text-xs text-neutral-500">USB barcode scanners work too: just scan, no need to click anything.</p>
    </div>
  );
}
