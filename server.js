const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const root = __dirname;
const blockedRootPaths = new Set([
  "node_modules",
  "package-lock.json",
  "package.json",
  "server.js",
  "supabase"
]);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

function sendText(response, status, message) {
  response.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(message);
}

function getSupabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || "",
    publishableKey: process.env.VITE_SUPABASE_ANON_KEY || ""
  };
}

function serveSupabaseConfig(response) {
  const config = JSON.stringify(getSupabaseConfig()).replace(/</g, "\\u003c");
  response.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Type": "text/javascript; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(`window.SANDRA_SUPABASE_CONFIG = ${config};\n`);
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    sendText(response, 400, "Invalid request path");
    return;
  }

  if (pathname === "/supabase-config.js") {
    serveSupabaseConfig(response);
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^[/\\]+/, "");
  const filePath = path.resolve(root, relativePath);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    sendText(response, 403, "Forbidden");
    return;
  }
  const pathParts = relativePath.split(/[\\/]/);
  if (
    pathParts.some((part) => part.startsWith(".")) ||
    blockedRootPaths.has(pathParts[0].toLowerCase())
  ) {
    sendText(response, 404, "Not found");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError) {
      if (statError.code !== "ENOENT" && statError.code !== "ENOTDIR") {
        console.error(`Could not inspect ${pathname}: ${statError.message}`);
        sendText(response, 500, "Internal server error");
        return;
      }
      sendText(response, 404, "Not found");
      return;
    }
    if (!stats.isFile()) {
      sendText(response, 404, "Not found");
      return;
    }

    response.writeHead(200, {
      "Cache-Control": path.extname(filePath) === ".html" ? "no-cache" : "public, max-age=3600",
      "Content-Length": stats.size,
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on("error", (error) => {
      console.error(`Could not serve ${pathname}: ${error.message}`);
      if (!response.headersSent) sendText(response, 500, "Internal server error");
      else response.destroy();
    });
    stream.pipe(response);
  });
});

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT must be a valid TCP port.");
  process.exitCode = 1;
} else {
  server.listen(port, "0.0.0.0", () => {
    console.log(`Sandra's House of Sin is listening on port ${port}.`);
  });
}
