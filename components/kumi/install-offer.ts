"use client";

// Kumi Mail: the browser's offer to install the page as an app. Chrome and
// Edge make it once, soon after loading, and it can be used once: it is kept
// here for the corner card, Settings > Get the app and the /app page.

import { useEffect, useSyncExternalStore } from "react";
import { useStrictestDevices } from "@/hooks/use-device-policy";
import { isStandaloneDisplayMode } from "@/lib/standalone-display";

interface InstallOffer extends Event { prompt: () => Promise<unknown> }

let offer: InstallOffer | null = null;
let installed = false;
let buttons = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); offer = event as InstallOffer; installed = false; changed(); });
  window.addEventListener("appinstalled", () => { offer = null; installed = true; changed(); });
}

/** The offer was used, here or in the corner card. */
export function installOfferUsed() { offer = null; changed(); }

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Whether a page with an install button of its own is open: the corner card stays away then. */
export function useInstallButtonShown() { return useSyncExternalStore(subscribe, () => buttons > 0, () => false); }

/** `install` opens the browser's install window; null when it offers none, or the organisation has it off. `button`: the caller draws an install button. */
export function useInstallOffer(button = false) {
  const current = useSyncExternalStore(subscribe, () => offer, () => null);
  const done = useSyncExternalStore(subscribe, () => installed || isStandaloneDisplayMode(), () => false);
  // Organisation > Devices > No install prompt.
  const off = useStrictestDevices().noInstallPrompt;
  useEffect(() => {
    if (!button) return;
    buttons++; changed();
    return () => { buttons--; changed(); };
  }, [button]);
  return { done, install: current && !off ? () => { installOfferUsed(); void current.prompt(); } : null };
}
