import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = process.env.PORT || 3000;

function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnv();

const API_KEY = process.env.SARVAM_API_KEY;
if (!API_KEY) {
  console.warn("Warning: SARVAM_API_KEY is not set in .env or environment.");
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function proxySarvam(res, url, body) {
  if (!API_KEY) {
    return sendJson(res, 500, { error: "SARVAM_API_KEY is missing on the server." });
  }
  const upstream = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": API_KEY,
    },
    body: JSON.stringify(body),
  });
  const text = await upstream.text();
  res.writeHead(upstream.status, {
    "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
  });
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://localhost:${PORT}`);

    // Sarvam Token Factory (Chat Completions) proxy
    if (req.method === "POST" && reqUrl.pathname === "/api/chat") {
      const body = await readJsonBody(req);
      return await proxySarvam(res, "https://api.sarvam.ai/v1/chat/completions", {
        model: "sarvam-105b-conversations",
        ...body,
      });
    }

    // Sarvam Bulbul (Text-to-Speech) proxy
    if (req.method === "POST" && reqUrl.pathname === "/api/tts") {
      const body = await readJsonBody(req);
      return await proxySarvam(res, "https://api.sarvam.ai/text-to-speech", {
        model: "bulbul:v3",
        ...body,
      });
    }

    // Static files from public/
    if (req.method === "GET") {
      const safePath = reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname;
      const filePath = path.join(PUBLIC_DIR, path.normalize(safePath));
      if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        return sendJson(res, 404, { error: "Not found" });
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error("Server error:", err.message);
    sendJson(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`paper-paisa running at http://localhost:${PORT}`);
});
