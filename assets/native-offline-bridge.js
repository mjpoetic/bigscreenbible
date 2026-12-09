/* BSB_NATIVE_OFFLINE_BRIDGE: injected by the native app before any app scripts. */
(() => {
  "use strict";
  const android = window.bsbAndroidOffline;
  const active = (location.protocol === "capacitor:" && location.hostname === "localhost")
    || (Boolean(android) && location.origin === "https://localhost");
  const allowedOrigin = location.origin === "https://bigscreenbible.com" || active;
  if (!allowedOrigin || window.top !== window) return;
  const seed = __BSB_OFFLINE_SEED__;
  const manifest = __BSB_OFFLINE_MANIFEST__;
  const handler = window.webkit?.messageHandlers?.bsbOffline;
  if (!android && !handler) return;
  const post = message => android ? android.postMessage(JSON.stringify(message)) : handler.postMessage(message);
  // Authentication tokens stay in their original WebKit origin. Only app data
  // crosses origins; account ownership and per-account snapshots travel together.
  const shared = key => key.startsWith("lw_") && !key.startsWith("lw_account_session:");
  const storage = window.localStorage;
  const original = Object.fromEntries(["setItem", "removeItem", "clear"].map(name => [name, Storage.prototype[name]]));
  const previous = Object.fromEntries(Object.keys(storage).filter(shared).map(key => [key, storage.getItem(key)]));
  try {
    if (seed !== null) {
      for (const key of Object.keys(storage)) if (shared(key) && !(key in seed)) original.removeItem.call(storage, key);
      for (const [key, value] of Object.entries(seed)) if (shared(key)) original.setItem.call(storage, key, value);
    }
  } catch {
    // Never replace a good native snapshot with a partially restored one.
    try {
      for (const key of Object.keys(storage)) if (shared(key)) original.removeItem.call(storage, key);
      for (const [key, value] of Object.entries(previous)) original.setItem.call(storage, key, value);
    } catch { /* Native snapshot remains authoritative on the next launch. */ }
    window.bsbOfflineStorageFailed = true;
    return;
  }
  let pending = false;
  const snapshot = () => {
    pending = false;
    const values = {};
    for (const key of Object.keys(storage)) if (shared(key)) values[key] = storage.getItem(key);
    post({ action: "snapshot", values });
  };
  const schedule = () => {
    if (pending) return;
    pending = true;
    queueMicrotask(snapshot);
  };
  for (const name of Object.keys(original)) {
    Storage.prototype[name] = function (...args) {
      const result = original[name].apply(this, args);
      if (this === storage && (name === "clear" || shared(String(args[0])))) schedule();
      return result;
    };
  }
  window.bsbOffline = {
    manifest,
    active,
    open(reason = "load-failed") {
      window.dispatchEvent(new Event("bsb-before-offline-navigation"));
      snapshot();
      post({ action: "offline", reason });
    },
    reconnect() {
      window.dispatchEvent(new Event("bsb-before-offline-navigation"));
      snapshot();
      post({ action: "reconnect" });
    },
    ready() { post({ action: "ready" }); },
  };
  // A loaded error/maintenance page is not a ready reader. Older live builds
  // participate too, without requiring a new web release to signal readiness.
  window.addEventListener("DOMContentLoaded", () => {
    const ready = () => Boolean(document.querySelector("#app .scripture, #app .presentation.open"));
    if (ready()) return window.bsbOffline.ready();
    const observer = new MutationObserver(() => {
      if (!ready()) return;
      observer.disconnect();
      window.bsbOffline.ready();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }, { once: true });
  let disconnectTimer;
  const cancelDisconnect = () => {
    window.clearTimeout(disconnectTimer);
    disconnectTimer = undefined;
  };
  window.addEventListener("pagehide", () => {
    cancelDisconnect();
    snapshot();
  });
  window.addEventListener("online", cancelDisconnect);
  window.addEventListener("offline", () => {
    if (window.bsbOffline.active || disconnectTimer !== undefined) return;
    disconnectTimer = window.setTimeout(() => {
      disconnectTimer = undefined;
      if (navigator.onLine === false) window.bsbOffline.open("disconnect");
    }, 5000);
  });
  schedule();
})();
