"use client";

import { useEffect } from "react";

type InstallPromptWindow = Window & {
  __darayibanInstallPrompt?: Event;
};

export function PwaRegister() {
  useEffect(() => {
    const installWindow = window as InstallPromptWindow;
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      installWindow.__darayibanInstallPrompt = event;
      window.dispatchEvent(new CustomEvent("darayiban-install-ready"));
    };
    const onInstalled = () => {
      delete installWindow.__darayibanInstallPrompt;
    };

    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const host = window.location.hostname;
    const isLocalhost = host === "localhost" || host === "127.0.0.1";

    if ("serviceWorker" in navigator) {
      if (isLocalhost) {
        void navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
          .catch(() => undefined);
        if ("caches" in window) {
          void caches
            .keys()
            .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
            .catch(() => undefined);
        }
      } else if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch(() => undefined);
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return null;
}
