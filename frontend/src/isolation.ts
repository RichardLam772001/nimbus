import { SETTINGS_KEY } from "./speech/settings";

/**
 * On GitHub Pages, installs public/coi-sw.js so later visits can use several CPU
 * cores for the natural voice. The dev and preview servers send the headers
 * themselves, so this only runs in the built site.
 */
export function enableIsolation() {
  if (!import.meta.env.PROD || typeof window === "undefined" || window.crossOriginIsolated) return;
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  const firstInstall = !navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}coi-sw.js`, { scope: import.meta.env.BASE_URL })
    .then(() => {
      // Someone who uses the natural voice gets the faster version straight away:
      // reload once, as soon as the service worker is in charge.
      if (!firstInstall || !usesNaturalVoice() || sessionStorage.getItem("nimbus.isolation-reload")) return;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        sessionStorage.setItem("nimbus.isolation-reload", "1");
        window.location.reload();
      });
    })
    .catch(() => {});
}

function usesNaturalVoice() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}").engine === "natural";
  } catch {
    return false;
  }
}
