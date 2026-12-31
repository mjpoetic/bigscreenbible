// Explicit web download. Native apps already package their own offline reader.
(() => {
  if (window.bsbOffline || !navigator.serviceWorker || !window.caches || !/^https?:$/.test(location.protocol)) return;
  const version = document.querySelector('meta[name="app-version"]').content;
  const key = "bsb-reader-" + version;
  const installed = () => localStorage.getItem("bsb_reader_download");
  let progress = "";
  function update(message) {
    progress = message;
    document.querySelectorAll("[data-download-library]").forEach(button => {
      button.disabled = Boolean(message);
      button.textContent = label();
    });
  }
  function label() {
    if (progress) return progress;
    if (installed() === version) return "Remove offline download";
    return installed() ? "Update offline Bibles" : "Download offline Bibles";
  }
  async function download() {
    if (progress) return;
    try {
      if (installed() === version) {
        if (!confirm("Remove downloaded Bibles from this browser? Your reading history and notes will stay.")) return;
        await caches.delete(key);
        localStorage.removeItem("bsb_reader_download");
        return;
      }
      update("Preparing offline Bibles…");
      await navigator.serviceWorker.register("./push-sw.js", { scope: "./" });
      await navigator.serviceWorker.ready;
      const response = await fetch("./index.html", { cache: "no-store" });
      if (!response.ok) throw Error("Reader unavailable");
      const html = await response.text();
      if (!html.includes('name="app-version" content="' + version + '"')) throw Error("Release changed");
      const files = new Set(Array.from(html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css|png)(?:\?[^"]*)?)"/g), match => match[1]));
      for (const code of [...translationCodes.filter(isBundledTranslation), "index", "paragraphs", "footnotes", "headings", "red-letters"]) {
        files.add("./assets/bibles/" + code + ".js");
      }
      files.add("./assets/bibles/credits.html");
      for (const file of ["PatrickHand-Regular.ttf","Kalam-Regular.ttf","Caveat.ttf","montserrat-latin.woff2","montserrat-italic-latin.woff2","jost-latin.woff2","jost-italic-latin.woff2"]) files.add("./assets/fonts/" + file);
      for (const file of ["covers.webp","galilee.webp","wisdom.webp","journey.svg"]) files.add("./assets/reading-plans/" + file);
      for (const item of videoLoops.catalog) files.add("./assets/loops/" + item.id + ".jpg");
      const cache = await caches.open(key);
      // Publish the shell only after all public assets have arrived.
      const pending = [...files];
      let saved = 0;
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (pending.length) {
          const path = pending.shift();
          const asset = await fetch(path, { cache: "reload", credentials: "omit" });
          if (!asset.ok || (path.endsWith(".js") && asset.headers.get("Content-Type")?.includes("text/html"))) {
            pending.length = 0;
            throw Error("Missing library asset");
          }
          await cache.put(path, asset);
          update("Saving " + (++saved) + " of " + files.size + " files…");
        }
      }));
      const shell = html.replace(/<script\b[^>]*\bsrc="https:[^"]*"[^>]*><\/script>/g, "")
        .replace(/<link\b[^>]*\bhref="https:\/\/fonts\.[^"]*"[^>]*>/g, "")
        .replace("<head>", '<head><script>window.bsbOffline={browser:true,active:true,ready(){},reconnect(){location.reload()}};<\/script>');
      await cache.put("./index.html", new Response(shell, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
      localStorage.setItem("bsb_reader_download", version);
      for (const name of await caches.keys()) {
        if (name.startsWith("bsb-reader-") && name !== key) await caches.delete(name);
      }
      showToast("Offline Bibles saved in this browser.");
    } catch (error) {
      if (installed() !== version) await caches.delete(key).catch(() => {});
      showToast("Download incomplete. Check storage and connection, then try again.");
    } finally {
      update("");
    }
  }
  window.bsbWebLibrary = { label };
  document.addEventListener("click", event => {
    if (event.target.closest("[data-download-library]")) download();
  });
  if (installed()) caches.has("bsb-reader-" + installed()).then(found => {
    if (!found) localStorage.removeItem("bsb_reader_download");
  });
})();
