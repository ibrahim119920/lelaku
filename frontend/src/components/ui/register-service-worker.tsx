"use client";

import { useEffect } from "react";

export default function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const enabled =
      process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_SW === "true";

    if (!enabled) {
      // Mode dev: lepaskan service worker sisa mode produksi supaya tidak menahan file lama.
      navigator.serviceWorker
        .getRegistrations()
        .then((list) => list.forEach((item) => item.unregister()));
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return null;
}