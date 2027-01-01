import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const host = "127.0.0.1";
const port = Number(process.env.PORT || 4177);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webmanifest": "application/manifest+json",
};

const overlayTags = `
    <link rel="stylesheet" href="/design/mockups/update-toast-overlay.css" />
    <script defer src="/design/mockups/update-toast-overlay.js"></script>
  </body>`;

function safeFilePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, rel);
  if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) return null;
  if (existsSync(resolved) && statSync(resolved).isDirectory()) {
    const indexPath = path.join(resolved, "index.html");
    return existsSync(indexPath) ? indexPath : null;
  }
  return existsSync(resolved) ? resolved : null;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${host}:${port}`);
  const filePath = safeFilePath(url.pathname);
  if (!filePath) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = mimeTypes[ext] || "application/octet-stream";

  // Inject only the mockup overlay into the served HTML in memory.
  // index.html and all production assets remain untouched on disk.
  if (filePath === path.join(rootDir, "index.html")) {
    const html = readFileSync(filePath, "utf8");
    const injected = html.includes("</body>")
      ? html.replace("</body>", overlayTags)
      : html + overlayTags;
    res.writeHead(200, { "content-type": contentType, "cache-control": "no-store" });
    res.end(injected);
    return;
  }

  res.writeHead(200, { "content-type": contentType, "cache-control": "no-store" });
  res.end(readFileSync(filePath));
});

server.listen(port, host, () => {
  console.log(`Big Screen Bible update-toast mockup running at http://${host}:${port}/?mode=reader`);
  console.log("Serving the unmodified app with only the mockup overlay injected in memory.");
  console.log("Press Ctrl+C to stop.");
});
