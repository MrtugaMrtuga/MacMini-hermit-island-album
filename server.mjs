import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import crypto from "node:crypto";
function loadEnv(){try{for(const l of fs.readFileSync(path.join(__dirname,".env"),"utf8").split("\n")){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].trim();}}catch{}}
loadEnv();
const PASS_HASH = process.env.HERMIT_PASS_HASH || "";
const SECRET = process.env.HERMIT_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const MAXAGE = 2592000;
function sign(v){return crypto.createHmac("sha256",SECRET).update(v).digest("hex");}
function authed(req){const c=(req.headers.cookie||"").split(/;\s*/).find(x=>x.startsWith("hi_auth="));if(!c)return false;const [exp,sig]=c.slice(8).split(".");if(!exp||!sig||Number(exp)<Date.now()/1000)return false;const a=Buffer.from(sig),b=Buffer.from(sign(exp));return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function checkPass(pw){const [salt,h]=PASS_HASH.split(":");if(!salt||!h)return false;const d=crypto.scryptSync(String(pw),salt,32);const e=Buffer.from(h,"hex");return e.length===d.length&&crypto.timingSafeEqual(d,e);}
const GATE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Hermit Island</title><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"/><link rel="icon" type="image/png" href="/apple-touch-icon.png"/><link href="https://fonts.googleapis.com/css2?family=Pirata+One&family=IBM+Plex+Mono:wght@400&display=swap" rel="stylesheet"/><style>*{box-sizing:border-box;margin:0;padding:0}body{background:#F4F2EC;color:#151B1E;font-family:"Avenir Next",Avenir,"DM Sans",system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}.box{width:100%;max-width:360px;text-align:center}.k{font-family:"IBM Plex Mono",monospace;font-size:11px;letter-spacing:.18em;color:#427074;margin-bottom:14px}h1{font-family:"Pirata One",serif;font-weight:400;font-size:64px;line-height:1;margin-bottom:28px}input{width:100%;padding:13px 14px;border:1px solid rgba(21,27,30,.25);background:#fff;font-size:16px;margin-bottom:12px;outline:none}input:focus{border-color:#151B1E}button{width:100%;padding:13px;background:#151B1E;color:#F4F2EC;border:0;font-family:"IBM Plex Mono",monospace;font-size:12px;letter-spacing:.14em;cursor:pointer}.err{color:#9B3B3B;font-size:13px;min-height:20px;margin-top:12px}</style></head><body><form class="box" id="f"><div class="k">HI-001 · ORIGINAL MOTION PICTURE SOUNDTRACK</div><h1>Hermit Island</h1><input type="password" id="pw" placeholder="Password" autocomplete="current-password" autofocus required/><button type="submit">UNLOCK</button><div class="err" id="err"></div></form><script>document.getElementById("f").addEventListener("submit",async e=>{e.preventDefault();const r=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:document.getElementById("pw").value})});if(r.ok){location.href="/";}else{document.getElementById("err").textContent="Incorrect password.";document.getElementById("pw").value="";}});<\/script></body></html>`;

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
      "Cache-Control": ext === ".html" ? "no-store" : "private, max-age=3600"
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
  if (p === "/api/login" && req.method === "POST") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 4096) req.destroy(); });
    req.on("end", () => {
      let pw = ""; try { pw = JSON.parse(body).password || ""; } catch {}
      if (!checkPass(pw)) { res.writeHead(401, { "Content-Type": "application/json" }); res.end('{"ok":false}'); return; }
      const exp = String(Math.floor(Date.now()/1000) + MAXAGE);
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": `hi_auth=${exp}.${sign(exp)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAXAGE}${secure}` });
      res.end('{"ok":true}');
    });
    return;
  }
  if (p === "/api/logout") { res.writeHead(302, { Location: "/", "Set-Cookie": "hi_auth=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" }); res.end(); return; }
  if (p === "/apple-touch-icon.png" || p === "/favicon.png") return serveFile(req, res, path.join(PUBLIC_DIR, "apple-touch-icon.png"));
  if (!authed(req)) {
    if (p === "/" || p === "/index.html" || p === "/login") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(GATE); return; }
    res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Unauthorized"); return;
  }
  if (p === "/login") { res.writeHead(302, { Location: "/" }); res.end(); return; }
  if (p.startsWith("/album/02_Audio_Cut")) { res.writeHead(404); res.end("Not found"); return; }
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
