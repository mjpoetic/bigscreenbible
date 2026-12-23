import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const promoRoot = path.resolve(__dirname, "..");
const outDir = path.join(promoRoot, "assets", "ui-captures");
mkdirSync(outDir, { recursive: true });

const ADB = path.join(
  process.env.HOME || "",
  "Library/Android/sdk/platform-tools/adb",
);
const CDP_PORT = 9222;

function adb(args, opts = {}) {
  return execFileSync(ADB, args, { encoding: "utf8", ...opts }).trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getWebViewSocket() {
  const unix = adb(["shell", "cat", "/proc/net/unix"]);
  const match = unix.match(/@(webview_devtools_remote_\d+)/);
  if (!match) {
    throw new Error("Could not find running Android WebView devtools socket.");
  }
  return match[1];
}

async function connectCDP() {
  const socket = getWebViewSocket();
  adb(["forward", `tcp:${CDP_PORT}`, `localabstract:${socket}`]);
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json`);
  const targets = await res.json();
  const page =
    targets.find(
      (t) =>
        t.type === "page" &&
        typeof t.url === "string" &&
        t.url.includes("bigscreenbible"),
    ) || targets.find((t) => t.type === "page");
  if (!page?.webSocketDebuggerUrl) {
    throw new Error(`No inspectable WebView page found: ${JSON.stringify(targets)}`);
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  function send(method, params = {}, timeoutMs = 8000) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalJS(expression) {
    const result = await send("Runtime.evaluate", {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result?.exceptionDetails) {
      throw new Error(
        `WebView JS error: ${JSON.stringify(result.exceptionDetails)}`,
      );
    }
    return result?.result?.value;
  }

  return { ws, send, evalJS };
}

async function waitForAppReady(evalJS) {
  for (let i = 0; i < 40; i++) {
    try {
      const ready = await evalJS(`
        return !document.querySelector(".initial-loading-shell")
          && (Boolean(document.querySelector(".presentation")) || Boolean(document.querySelector(".app-shell")));
      `);
      if (ready) return;
    } catch {
      // Page may be mid-navigation
    }
    await sleep(250);
  }
  throw new Error("Timed out waiting for Big Screen Bible app to load.");
}

async function navigateAndPrep(send, evalJS, urlPath) {
  await evalJS(`
    localStorage.setItem("lw_bible_return_learned", "true");
    localStorage.setItem("lw_tutorial_seen", "true");
    localStorage.setItem("lw_tutorial_completed", "true");
    localStorage.setItem("lw_presentation_background_motion", "flow");
    localStorage.setItem("lw_presentation_motion_intensity", "strong");
    localStorage.setItem("lw_versions", JSON.stringify(["BSB", "KJV"]));
  `);
  await send("Page.navigate", { url: "https://bigscreenbible.com" + urlPath });
  await sleep(1600);
  await waitForAppReady(evalJS);
  // Dismiss any transient toast or streak popup cleanly
  await evalJS(`
    document.querySelectorAll(".toast, .streak-toast, #bibleReturnHint, .tutorial-overlay").forEach((el) => el.remove());
  `);
  await sleep(400);
}

async function recordClip(name, durationSec, actionsFn) {
  const remotePath = `/sdcard/${name}.mp4`;
  const rawLocal = path.join(outDir, `${name}.raw.mp4`);
  const finalLocal = path.join(outDir, `${name}.mp4`);

  adb(["shell", "rm", "-f", remotePath]);

  const rec = spawn(
    ADB,
    [
      "shell",
      "screenrecord",
      "--bit-rate",
      "16000000",
      "--time-limit",
      String(durationSec),
      remotePath,
    ],
    { stdio: "inherit" },
  );

  // Give screenrecord ~250ms to start capturing frames
  await sleep(280);
  await actionsFn();

  await new Promise((resolve) => {
    const killTimer = setTimeout(() => {
      try {
        adb(["shell", "pkill", "-2", "screenrecord"]);
      } catch {
        // Ignore if already exited
      }
      setTimeout(() => {
        rec.kill("SIGKILL");
        resolve();
      }, 800);
    }, (durationSec + 3) * 1000);
    rec.on("close", () => {
      clearTimeout(killTimer);
      resolve();
    });
  });
  await sleep(350);

  adb(["pull", remotePath, rawLocal]);
  adb(["shell", "rm", "-f", remotePath]);

  // Transcode to crisp CFR 30fps yuv420p H.264 for buttery Remotion frame-exact playback
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-i",
      rawLocal,
      "-r",
      "30",
      "-c:v",
      "libx264",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      finalLocal,
    ],
    { stdio: "inherit" },
  );
  execFileSync("rm", ["-f", rawLocal]);
  const bytes = statSync(finalLocal).size;
  console.log(`Captured ${finalLocal} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
}

async function main() {
  // Clean demo status bar (hide 3G badge + notifications)
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "enter"]);
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "clock", "-e", "hhmm", "0941"]);
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "battery", "-e", "level", "100", "-e", "plugged", "false"]);
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "network", "-e", "wifi", "show", "-e", "level", "4", "-e", "mobile", "hide"]);
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "notifications", "-e", "visible", "false"]);
  adb(["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", "status", "-e", "volume", "hide", "-e", "bluetooth", "hide", "-e", "location", "hide", "-e", "alarm", "hide"]);

  const onlyArg = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  const only = onlyArg ? new Set(onlyArg.split(",")) : new Set(["1", "2", "3", "4"]);

  const { ws, send, evalJS } = await connectCDP();

  try {
    // One-time dismiss of onboarding/hints so they never re-appear during recording
    await evalJS(`
      localStorage.setItem("lw_bible_return_learned", "true");
      localStorage.setItem("lw_tutorial_seen", "true");
      localStorage.setItem("lw_tutorial_completed", "true");
      localStorage.setItem("lw_presentation_background_motion", "flow");
      localStorage.setItem("lw_presentation_motion_intensity", "strong");
      localStorage.setItem("lw_versions", JSON.stringify(["BSB", "KJV"]));
      localStorage.setItem("lw_appearance_v2", JSON.stringify({
        schemaVersion: 2,
        colorScheme: "light",
        themeFamily: "sapphire",
        overrides: { light: "sapphire", dark: "aurora", bigScreen: "aurora" },
        updatedAt: new Date().toISOString()
      }));
      document.querySelector("#bibleReturnHint button")?.click();
    `);
    await sleep(300);

    // 1. Big Screen Mode (Aurora + Flowing Light -> Smooth verse stepping Psalm 119:105 -> 106)
    if (only.has("1")) {
      console.log("Recording 1/4: 01-big-screen-aurora...");
      await navigateAndPrep(send, evalJS, "/?ref=Psalm+119%3A105&mode=big");
      await evalJS(`document.activeElement?.blur?.();`);
      await recordClip("01-big-screen-aurora", 5, async () => {
        await sleep(1600);
        await evalJS(`
          document.getElementById("presentationNext")?.click();
          document.activeElement?.blur?.();
        `);
        await sleep(2600);
      });
    }

    // 2. Parallel Study (Psalm 23 without selection popup blocking verses -> Smooth scroll)
    if (only.has("2")) {
      console.log("Recording 2/4: 02-parallel-study...");
      await navigateAndPrep(send, evalJS, "/Psalm23:1/parallel");
      await evalJS(`
        // Tap the X close button on the floating selection bar if open
        const closeBtn = document.querySelector(".selection-bar button[aria-label*='Clear'], .selection-bar button[aria-label*='Close'], .selection-bar .selection-clear, #clearSelection");
        closeBtn?.click();
        // Fallback: click verse 1 again to deselect if still selected
        if (document.querySelector(".selection-bar")) {
          document.querySelector('.parallel-row[data-verse="1"]')?.click();
        }
        document.activeElement?.blur?.();
      `);
      await sleep(500);
      await recordClip("02-parallel-study", 4, async () => {
        await sleep(350);
        adb(["shell", "input", "swipe", "540", "1450", "540", "700", "1100"]);
        await sleep(550);
        adb(["shell", "input", "swipe", "540", "1400", "540", "800", "1000"]);
        await sleep(500);
      });
    }

    // 3. Reader + Cross-References Popup (John 3:16 red-letter -> open full chapter & Cross-References)
    if (only.has("3")) {
      console.log("Recording 3/4: 03-reader-crossrefs...");
      await navigateAndPrep(send, evalJS, "/John3:16/reader");
      await evalJS(`
        const fullBtn = Array.from(document.querySelectorAll("button")).find((b) => /Read full chapter/i.test(b.textContent || ""));
        fullBtn?.click();
      `);
      await sleep(800);
      await evalJS(`
        const v16 = document.querySelector('[data-verse="16"]');
        v16?.scrollIntoView?.({ block: "center" });
        document.querySelector(".selection-bar button[aria-label*='Clear'], #clearSelection")?.click();
        document.activeElement?.blur?.();
      `);
      await sleep(500);
      await recordClip("03-reader-crossrefs", 4, async () => {
        await sleep(750);
        await evalJS(`
          const btn = document.querySelector('.verse-num[data-cross-ref-verse="16"]')
            || document.querySelector('[data-cross-ref-verse="16"]')
            || document.querySelector('.verse-num[data-verse-actions="16"]');
          btn?.click();
          setTimeout(() => {
            const crossBtn = document.querySelector('[data-menu-cross-ref][data-cross-ref-verse="16"]')
              || document.querySelector('[data-menu-cross-ref]');
            crossBtn?.click();
          }, 220);
        `);
        await sleep(2400);
      });
    }

    // 4. Big Screen Theme Switcher (Aurora -> Sunset -> Paper -> Aurora)
    if (only.has("4")) {
      console.log("Recording 4/4: 04-themes-cycle...");
      await navigateAndPrep(send, evalJS, "/?ref=John+3%3A16&mode=big");
      await sleep(400);
      await recordClip("04-themes-cycle", 4, async () => {
        await sleep(650);
        const themes = ["sunset", "paper", "aurora"];
        for (const theme of themes) {
          await evalJS(`
            const pres = document.getElementById("presentation");
            document.documentElement.dataset.presentationTheme = ${JSON.stringify(theme)};
            if (pres) pres.dataset.presentationTheme = ${JSON.stringify(theme)};
          `);
          await sleep(900);
        }
      });
    }
  } finally {
    ws.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
