"use client";
import { useEffect } from "react";

/** Registers the service worker in production builds (in dev it would cache stale chunks). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.warn("[sw] registration failed", err);
    });
  }, []);
  return null;
}
