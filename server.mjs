import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3188);
const PUBLIC_DIR = path.join(__dirname, "public");
const ALBUM_DIR = path.join(__dirname, "Hermit_Island_Album");
const DOWNLOAD_DIR = path.join(__dirname, "downloads");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".zip": "application/zip"
};

function safeJoin(root, rel) {
  const clean = path.normalize(decodeURIComponent(rel)).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = path.join(root, clean);
  if (!full.startsWith(root)) return null;
  return full;
}

function serveFile(req, res, filePath, forceDownload = false) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const ct = MIME[ext] || "application/octet-stream";
    const headers = {
      "Content-Type": ct,
      "Accept-Ranges": "bytes",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600"
    };
    if (forceDownload) {
      headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;
    }
    const range = req.headers.range;
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? parseInt(m[2], 10) : stat.size - 1;
        if (start >= stat.size || end >= stat.size) {
          res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
          res.end();
          return;
        }
        headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
        headers["Content-Length"] = String(end - start + 1);
        res.writeHead(206, headers);
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
    headers["Content-Length"] = String(stat.size);
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  if (p === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "hermit-island-album", port: PORT }));
    return;
  }
  if (p === "/" || p === "/index.html") {
    return serveFile(req, res, path.join(PUBLIC_DIR, "index.html"));
  }
  if (p.startsWith("/album/")) {
    const f = safeJoin(ALBUM_DIR, p.slice("/album/".length));
    if (!f) { res.writeHead(403); res.end("Forbidden"); return; }
    return serveFile(req, res, f, url.searchParams.get("dl") === "1");
  }
  if (p.startsWith("/download/")) {
    const f = safeJoin(DOWNLOAD_DIR, p.slice("/download/".length));
    if (!f) { res.writeHead(403); res.end("Forbidden"); return; }
    return serveFile(req, res, f, true);
  }
  const pub = safeJoin(PUBLIC_DIR, p.slice(1));
  if (pub) return serveFile(req, res, pub);
  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Hermit Island Album showcase listening on http://127.0.0.1:${PORT}`);
});
