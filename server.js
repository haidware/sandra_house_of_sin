const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const QRCode = require("qrcode");

const root = __dirname;
const adminCookieName = "sandra_admin_session";
const ticketStaffCookieName = "sandra_ticket_staff";
const connectAgeCookieName = "sandra_connect_age";
const connectAccessCookieName = "sandra_connect_access";
const connectRefreshCookieName = "sandra_connect_refresh";
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const ticketStaffSessionLifetimeMs = 12 * 60 * 60 * 1000;
const connectAgeGateLifetimeSeconds = 12 * 60 * 60;
const profileIntroductionFeeNgn = 10000;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 8;
const maxConfirmationResendAttempts = 3;
const maxPasswordRecoveryAttempts = 3;
const maxUploadBytes = 8 * 1024 * 1024;
const sessions = new Map();
const ticketStaffSessions = new Map();
const loginAttempts = new Map();
const ticketStaffLoginAttempts = new Map();
const confirmationResendAttempts = new Map();
const passwordRecoveryAttempts = new Map();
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

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendText(response, status, message) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(message);
}

function sendJson(response, status, data, headers = {}) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  response.end(JSON.stringify(data));
}

function getSupabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || "",
    publishableKey: process.env.VITE_SUPABASE_ANON_KEY || ""
  };
}

function getAdminConfig() {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const username = (process.env.SUPER_USER_NAME || "").trim();
  const password = process.env.SUPER_USER_PASS_KEY || "";
  let validUrl = false;

  try {
    const parsedUrl = new URL(supabaseUrl);
    validUrl = parsedUrl.protocol === "https:"
      || (parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsedUrl.hostname));
  } catch {
    validUrl = false;
  }

  return {
    supabaseUrl,
    serviceRoleKey,
    username,
    password,
    configured: validUrl
      && serviceRoleKey.length > 20
      && username.length > 0
      && username.length <= 128
      && password.length >= 16
      && password.length <= 512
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

function isSameOrigin(request) {
  const origin = request.headers.origin;
  const host = String(request.headers.host || "").trim().toLowerCase();
  const protocol = String(
    request.headers["x-forwarded-proto"] || (request.socket.encrypted ? "https" : "http")
  ).split(",")[0].trim().toLowerCase();
  if (!origin || !host || !protocol) return false;

  try {
    const originUrl = new URL(origin);
    return originUrl.host.toLowerCase() === host && originUrl.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}

function getRequestOrigin(request) {
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : request.socket.encrypted ? "https" : "http";
  const host = String(request.headers.host || "").trim();
  if (!host) throw new HttpError(400, "Could not determine the ticket site address.");
  try {
    return new URL(`${protocol}://${host}`);
  } catch {
    throw new HttpError(400, "Could not determine the ticket site address.");
  }
}

function getCookie(request, name) {
  const cookies = String(request.headers.cookie || "").split(";");
  const entry = cookies.find((cookie) => cookie.trim().startsWith(`${name}=`));
  return entry ? entry.trim().slice(name.length + 1) : "";
}

function getSession(request) {
  const token = getCookie(request, adminCookieName);
  const session = token && sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function setSessionCookie(request, response, token, maxAge) {
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = request.socket.encrypted || forwardedProto === "https";
  response.setHeader(
    "Set-Cookie",
    `${adminCookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`
  );
}

function getTicketStaffSession(request) {
  const token = getCookie(request, ticketStaffCookieName);
  const session = token && ticketStaffSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    ticketStaffSessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function setTicketStaffSessionCookie(request, response, token, maxAge) {
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = request.socket.encrypted || forwardedProto === "https";
  response.setHeader(
    "Set-Cookie",
    `${ticketStaffCookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`
  );
}

function getTicketStaffLoginAttemptState(request) {
  const key = clientAddress(request);
  const now = Date.now();
  let state = ticketStaffLoginAttempts.get(key);
  if (!state || state.expiresAt <= now) {
    state = { count: 0, expiresAt: now + loginWindowMs };
    ticketStaffLoginAttempts.set(key, state);
  }
  return { key, state };
}

function clientAddress(request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const addresses = forwarded.split(",").map((address) => address.trim()).filter(Boolean);
    if (addresses.length) return addresses[addresses.length - 1];
  }
  return request.socket.remoteAddress || "unknown";
}

function getAttemptState(request, attempts) {
  const key = clientAddress(request);
  const now = Date.now();
  let state = attempts.get(key);
  if (!state || state.expiresAt <= now) {
    state = { count: 0, expiresAt: now + loginWindowMs };
    attempts.set(key, state);
  }
  return { key, state };
}

function getLoginAttemptState(request) {
  return getAttemptState(request, loginAttempts);
}

function getConfirmationResendAttemptState(request) {
  return getAttemptState(request, confirmationResendAttempts);
}

function getPasswordRecoveryAttemptState(request) {
  return getAttemptState(request, passwordRecoveryAttempts);
}

function timingSafeEqualStrings(candidate, expected) {
  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  const maxBytes = 1024;
  if (candidateBuffer.length > maxBytes || expectedBuffer.length > maxBytes) return false;
  const left = Buffer.alloc(maxBytes);
  const right = Buffer.alloc(maxBytes);
  candidateBuffer.copy(left);
  expectedBuffer.copy(right);
  return crypto.timingSafeEqual(left, right) && candidateBuffer.length === expectedBuffer.length;
}

async function readRequestBuffer(request, maxBytes) {
  const contentLength = Number(request.headers["content-length"] || 0);
  if (contentLength > maxBytes) throw new HttpError(413, "Request body is too large.");

  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) throw new HttpError(413, "Request body is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function detectImageContentType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 8
    && buffer[0] === 0x89
    && buffer.toString("ascii", 1, 4) === "PNG"
    && buffer[4] === 0x0d
    && buffer[5] === 0x0a
    && buffer[6] === 0x1a
    && buffer[7] === 0x0a) {
    return "image/png";
  }
  if (buffer.length >= 12
    && buffer.toString("ascii", 0, 4) === "RIFF"
    && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

async function readJsonBody(request, maxBytes = 256 * 1024) {
  const contentType = String(request.headers["content-type"] || "").split(";")[0].trim();
  if (contentType !== "application/json") {
    throw new HttpError(415, "Send a JSON request body.");
  }

  const buffer = await readRequestBuffer(request, maxBytes);
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON request body.");
  }
}

function validateUuid(value) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, "Invalid record ID.");
  }
  return value;
}

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function validSortOrder(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 100000;
}

function validateInfoCards(cards) {
  if (!Array.isArray(cards) || cards.length !== 3) {
    throw new HttpError(400, "Provide all three event information cards.");
  }
  return cards.map((card) => {
    if (!card || typeof card !== "object" || Array.isArray(card)) {
      throw new HttpError(400, "Each event information card needs valid details.");
    }
    const title = typeof card.title === "string" ? card.title.trim() : "";
    if (!title || title.length > 80 || !Array.isArray(card.items)
      || card.items.length < 1 || card.items.length > 8) {
      throw new HttpError(400, "Each event information card needs a heading and 1 to 8 bullet points.");
    }
    const items = card.items.map((item) => typeof item === "string" ? item.trim() : "");
    if (items.some((item) => !item || item.length > 300)) {
      throw new HttpError(400, "Event information bullet points must be 1 to 300 characters.");
    }
    return { title, items };
  });
}

function validateEventInput(body) {
  if (!body || typeof body !== "object" || !body.event || typeof body.event !== "object") {
    throw new HttpError(400, "Event details are required.");
  }
  const input = body.event;
  const infoCards = validateInfoCards(input.info_cards);
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const slug = typeof input.slug === "string" ? slugify(input.slug) : "";
  const eventDate = input.event_date || null;
  if (!title || title.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new HttpError(400, "Enter a valid event name and page slug.");
  }
  if (eventDate && (typeof eventDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate))) {
    throw new HttpError(400, "Enter a valid event date.");
  }
  if (!validSortOrder(input.sort_order)) {
    throw new HttpError(400, "Display order must be a non-negative whole number.");
  }
  for (const [field, limit] of [
    ["tagline", 160],
    ["summary", 4000],
    ["write_up", 20000],
    ["hotel_name", 160],
    ["location", 160],
    ["hotel_booking_url", 2048]
  ]) {
    if (typeof input[field] !== "string" || input[field].length > limit) {
      throw new HttpError(400, `The ${field.replace("_", " ")} field is invalid.`);
    }
  }
  if (input.hotel_booking_url) {
    let hotelBookingUrl;
    try {
      hotelBookingUrl = new URL(input.hotel_booking_url);
    } catch {
      throw new HttpError(400, "The hotel booking link must be a valid HTTPS URL.");
    }
    if (hotelBookingUrl.protocol !== "https:") {
      throw new HttpError(400, "The hotel booking link must use HTTPS.");
    }
  }
  for (const field of ["is_featured", "is_published"]) {
    if (typeof input[field] !== "boolean") throw new HttpError(400, "Event visibility fields are invalid.");
  }
  for (const field of ["image_url", "image_path"]) {
    if (typeof input[field] !== "string" || input[field].length > 2048) {
      throw new HttpError(400, "The event image reference is invalid.");
    }
  }

  const packages = body.packages;
  if (!Array.isArray(packages) || packages.length > 30) {
    throw new HttpError(400, "Event packages are invalid.");
  }
  const normalizedPackages = packages.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new HttpError(400, "Each package needs valid details.");
    }
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const packageSlug = slugify(name);
    const description = typeof item.description === "string" ? item.description.trim() : "";
    const bookingUrl = typeof item.booking_url === "string" ? item.booking_url.trim() : "";
    const inclusions = item.inclusions;
    if (!name || name.length > 100 || !packageSlug || !Number.isSafeInteger(item.price) || item.price < 0) {
      throw new HttpError(400, "Each package needs a name and a whole-number price.");
    }
    if (typeof item.booking_url !== "undefined"
      && (typeof item.booking_url !== "string" || item.booking_url.length > 2048)) {
      throw new HttpError(400, `Package "${name}" has an invalid booking URL.`);
    }
    if (bookingUrl) {
      let parsedBookingUrl;
      try {
        parsedBookingUrl = new URL(bookingUrl);
      } catch {
        throw new HttpError(400, `Package "${name}" must have a valid HTTPS booking URL.`);
      }
      if (parsedBookingUrl.protocol !== "https:") {
        throw new HttpError(400, `Package "${name}" must have a valid HTTPS booking URL.`);
      }
    }
    if (description.length > 180 || !Array.isArray(inclusions) || inclusions.length > 30
      || inclusions.some((inclusion) => typeof inclusion !== "string" || inclusion.length > 300)) {
      throw new HttpError(400, `Package "${name}" has invalid details.`);
    }
    return {
      name,
      slug: packageSlug,
      price: item.price,
      description,
      inclusions,
      booking_url: bookingUrl,
      sort_order: index + 1
    };
  });
  if (new Set(normalizedPackages.map((item) => item.slug)).size !== normalizedPackages.length) {
    throw new HttpError(400, "Package names must be unique within an event.");
  }

  return {
    id: body.id ? validateUuid(String(body.id)) : null,
    event: {
      title,
      slug,
      tagline: input.tagline.trim(),
      event_date: eventDate,
      summary: input.summary.trim(),
      write_up: input.write_up.trim(),
      info_cards: infoCards,
      hotel_name: input.hotel_name.trim(),
      location: input.location.trim(),
      hotel_booking_url: input.hotel_booking_url.trim(),
      image_url: input.image_url,
      image_path: input.image_path,
      is_featured: input.is_featured,
      is_published: input.is_published,
      sort_order: input.sort_order
    },
    packages: normalizedPackages
  };
}

function supabaseHeaders(config, prefer) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    ...(prefer ? { Prefer: prefer } : {})
  };
}

async function supabaseRequest(config, resource, options = {}) {
  const endpoint = new URL(`/rest/v1/${resource}`, config.supabaseUrl);
  const headers = supabaseHeaders(config, options.prefer);
  if (options.headers) Object.assign(headers, options.headers);
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(endpoint, {
      method: options.method || "GET",
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
    });
  } catch {
    throw new HttpError(502, "Could not reach Supabase.");
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new HttpError(502, "Supabase returned an invalid response.");
    }
  }
  if (!response.ok) {
    const message = data && typeof data.message === "string"
      ? data.message.slice(0, 300)
      : `Supabase request failed (${response.status}).`;
    throw new HttpError(502, message);
  }
  if (options.includeHeaders) return { data, headers: response.headers };
  return data;
}

async function getAllTicketRowsForSummary(config) {
  const rows = [];
  let totalCount = null;
  let offset = 0;
  const pageSize = 1000;

  while (totalCount === null || offset < totalCount) {
    const result = await supabaseRequest(
      config,
      "event_tickets?select=id,event_id,package_id,status,ticket_group_id&order=id.asc",
      {
        prefer: "count=exact",
        headers: {
          Range: `${offset}-${offset + pageSize - 1}`,
          "Range-Unit": "items"
        },
        includeHeaders: true
      }
    );
    const contentRange = result.headers.get("content-range") || "";
    const totalMatch = contentRange.match(/\/(\d+)$/);
    const total = totalMatch ? Number(totalMatch[1]) : NaN;
    if (!Number.isSafeInteger(total) || total < 0) {
      throw new HttpError(502, "Supabase did not return an exact ticket count.");
    }
    if (totalCount !== null && total !== totalCount) {
      throw new HttpError(502, "Ticket records changed while the summary was loading. Refresh and try again.");
    }
    totalCount = total;
    const pageRows = Array.isArray(result.data) ? result.data : [];
    if (!pageRows.length && offset < totalCount) {
      throw new HttpError(502, "Could not load all ticket records for the summary.");
    }
    rows.push(...pageRows);
    offset += pageRows.length;
  }
  return rows;
}

function storageObjectUrl(config, objectPath, bucket = "sandra-site-media") {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  return `${config.supabaseUrl}/storage/v1/object/${bucket}/${encodedPath}`;
}

function storagePublicUrl(config, objectPath) {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  return `${config.supabaseUrl}/storage/v1/object/public/sandra-site-media/${encodedPath}`;
}

async function uploadStorageObject(config, objectPath, contentType, buffer, bucket = "sandra-site-media") {
  const mediaLabel = bucket === "ladies-connect-media" ? "profile media" : "image";
  let response;
  try {
    response = await fetch(storageObjectUrl(config, objectPath, bucket), {
      method: "POST",
      headers: {
        ...supabaseHeaders(config),
        "Content-Type": contentType,
        "cache-control": "3600",
        "x-upsert": "false"
      },
      body: buffer
    });
  } catch {
    throw new HttpError(502, `Could not upload the ${mediaLabel} to Supabase.`);
  }
  if (!response.ok) {
    const message = await response.text();
    console.error(`Supabase ${mediaLabel} upload failed (${response.status}): ${message.slice(0, 300)}`);
    throw new HttpError(502, `${mediaLabel} upload failed (${response.status}).`);
  }
}

async function deleteStorageObjects(config, bucket, objectPaths) {
  let response;
  try {
    response = await fetch(`${config.supabaseUrl}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: {
        ...supabaseHeaders(config),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prefixes: objectPaths })
    });
  } catch {
    throw new HttpError(502, "Could not remove the media from Supabase.");
  }
  if (!response.ok) {
    const message = await response.text();
    console.error(`Supabase media cleanup failed (${response.status}): ${message.slice(0, 300)}`);
    throw new HttpError(502, `Media cleanup failed (${response.status}).`);
  }
}

async function deleteConnectAuthUser(config, userId) {
  let response;
  try {
    response = await fetch(`${config.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: supabaseHeaders(config)
    });
  } catch {
    throw new HttpError(502, "Could not reach Supabase to delete the member account.");
  }
  if (!response.ok) {
    const message = await response.text();
    console.error(`Supabase member account deletion failed (${response.status}): ${message.slice(0, 300)}`);
    throw new HttpError(502, `Member account deletion failed (${response.status}).`);
  }
}

async function deleteStorageObject(config, objectPath) {
  return deleteStorageObjects(config, "sandra-site-media", [objectPath]);
}

function validConnectUuid(value) {
  if (typeof value !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, "Invalid Ladies Connect record ID.");
  }
  return value;
}

function isAdultDateOfBirth(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  if (
    now.getUTCMonth() < parsed.getUTCMonth()
    || (now.getUTCMonth() === parsed.getUTCMonth() && now.getUTCDate() < parsed.getUTCDate())
  ) age -= 1;
  return age >= 18;
}

async function signedConnectMediaUrl(config, objectPath) {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  let response;
  try {
    response = await fetch(
      `${config.supabaseUrl}/storage/v1/object/sign/ladies-connect-media/${encodedPath}`,
      {
        method: "POST",
        headers: {
          ...supabaseHeaders(config),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ expiresIn: 3600 })
      }
    );
  } catch {
    throw new HttpError(502, "Could not reach private profile media storage.");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(502, "Private media storage returned an invalid response.");
  }
  if (!response.ok || typeof result.signedURL !== "string") {
    throw new HttpError(502, "Could not create a temporary private media preview.");
  }
  let signedUrl;
  try {
    signedUrl = new URL(result.signedURL, config.supabaseUrl);
  } catch {
    throw new HttpError(502, "Private media storage returned an invalid preview URL.");
  }
  const supabaseOrigin = new URL(config.supabaseUrl).origin;
  if (signedUrl.origin !== supabaseOrigin) {
    throw new HttpError(502, "Private media storage returned an invalid preview URL.");
  }
  if (signedUrl.pathname.startsWith("/object/")) {
    signedUrl.pathname = `/storage/v1${signedUrl.pathname}`;
  }
  if (!signedUrl.pathname.startsWith("/storage/v1/object/sign/")) {
    throw new HttpError(502, "Private media storage returned an invalid preview URL.");
  }
  return signedUrl.href;
}

function connectAgeGateCookieValue(config) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomBytes(16).toString("base64url");
  const payload = `${issuedAt}.${nonce}`;
  const signature = crypto.createHmac("sha256", config.serviceRoleKey).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function hasConfirmedConnectAge(request, config) {
  const token = getCookie(request, connectAgeCookieName);
  const parts = token.split(".");
  if (parts.length !== 3 || !/^\d{10}$/.test(parts[0])
    || !/^[A-Za-z0-9_-]{22}$/.test(parts[1])
    || !/^[A-Za-z0-9_-]{43}$/.test(parts[2])) return false;
  const issuedAt = Number(parts[0]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(issuedAt)
    || issuedAt > now
    || now - issuedAt > connectAgeGateLifetimeSeconds) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(
    crypto.createHmac("sha256", config.serviceRoleKey).update(payload).digest("base64url")
  );
  const actual = Buffer.from(parts[2]);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function setConnectAgeGateCookie(request, response, token, maxAge) {
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = request.socket.encrypted || forwardedProto === "https";
  response.setHeader(
    "Set-Cookie",
    `${connectAgeCookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`
  );
}

function connectCookieOptions(request, name, value, maxAge) {
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = request.socket.encrypted || forwardedProto === "https";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function setConnectSessionCookies(request, response, session) {
  const accessMaxAge = Math.max(60, Math.min(Number(session.expires_in) || 3600, 3600));
  response.setHeader("Set-Cookie", [
    connectCookieOptions(request, connectAccessCookieName, session.access_token, accessMaxAge),
    connectCookieOptions(request, connectRefreshCookieName, session.refresh_token, 60 * 60 * 24 * 30)
  ]);
}

function clearConnectSessionCookies(request, response) {
  response.setHeader("Set-Cookie", [
    connectCookieOptions(request, connectAccessCookieName, "", 0),
    connectCookieOptions(request, connectRefreshCookieName, "", 0)
  ]);
}

async function connectAuthRequest(config, resource, options = {}) {
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || "").trim();
  if (!anonKey) throw new HttpError(503, "Member sign-in is not configured. Please contact the site administrator.");
  const endpoint = new URL(`/auth/v1/${resource}`, config.supabaseUrl);
  if (options.redirectTo) endpoint.searchParams.set("redirect_to", options.redirectTo);
  let response;
  try {
    response = await fetch(endpoint, {
      method: options.method || "POST",
      headers: {
        apikey: anonKey,
        ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new HttpError(502, "Could not reach member sign-in.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(502, "Member sign-in returned an invalid response.");
  }
  if (!response.ok) {
    const message = data.msg || data.message || data.error_description || data.error;
    const status = response.status >= 500 ? 502 : response.status === 401 ? 401 : response.status === 429 ? 429 : 400;
    throw new HttpError(status, typeof message === "string" ? message.slice(0, 240) : "Member sign-in failed.");
  }
  return data;
}

function connectEmailRedirectUrl() {
  const redirectTo = (process.env.CONNECT_EMAIL_REDIRECT_URL
    || "https://sandrahouseofsin-production.up.railway.app/ladies-connect.html?auth=login").trim();
  let url;
  try {
    url = new URL(redirectTo);
  } catch {
    throw new HttpError(503, "Member email confirmation is not configured.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new HttpError(503, "Member email confirmation is not configured.");
  }
  return url.href;
}

async function connectSessionAccount(request, response, config) {
  let accessToken = getCookie(request, connectAccessCookieName);
  let user = null;
  if (accessToken) {
    try {
      user = await connectAuthRequest(config, "user", { method: "GET", accessToken });
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 401) throw error;
    }
  }
  if (!user) {
    const refreshToken = getCookie(request, connectRefreshCookieName);
    if (!refreshToken) return null;
    try {
      const session = await connectAuthRequest(config, "token?grant_type=refresh_token", {
        body: { refresh_token: refreshToken }
      });
      if (!session.access_token || !session.refresh_token || !session.user) {
        throw new HttpError(502, "Member sign-in returned an incomplete session.");
      }
      setConnectSessionCookies(request, response, session);
      accessToken = session.access_token;
      user = session.user;
    } catch (error) {
      if (!(error instanceof HttpError) || ![400, 401].includes(error.status)) throw error;
      clearConnectSessionCookies(request, response);
      return null;
    }
  }
  const memberQuery = new URLSearchParams({
    user_id: `eq.${validConnectUuid(user.id)}`,
    select: "user_id,member_type,status,age_verified,created_at",
    limit: "1"
  });
  const members = await supabaseRequest(config, `connect_members?${memberQuery}`);
  if (!members || !members.length) {
    throw new HttpError(403, "Your member record is unavailable. Please contact the site administrator.");
  }
  const profileQuery = new URLSearchParams({
    user_id: `eq.${user.id}`,
    select: "display_name,location,biography,fixed_charge_ngn,moderation_status,is_visible,is_featured,consent_confirmed,updated_at",
    limit: "1"
  });
  const profiles = await supabaseRequest(config, `connect_profiles?${profileQuery}`);
  return {
    user,
    member: members[0],
    profile: profiles && profiles[0] ? profiles[0] : null,
    accessToken
  };
}

async function requireConnectAccount(request, response, config, options = {}) {
  if (!hasConfirmedConnectAge(request, config)) {
    throw new HttpError(403, "Confirm that you are at least 18 to continue.");
  }
  const account = await connectSessionAccount(request, response, config);
  if (!account) throw new HttpError(401, "Register or sign in to continue.");
  if (!account.user.email_confirmed_at && !account.user.confirmed_at) {
    throw new HttpError(403, "Confirm your email address before using the community.");
  }
  const { member } = account;
  if (!member.age_verified || member.status !== "approved") {
    throw new HttpError(403, "This account cannot use Ladies Connect. Contact the site administrator for help.");
  }
  if (options.lady && member.member_type !== "lady") {
    throw new HttpError(403, "Only lady accounts can manage a public lady profile or create community topics.");
  }
  return account;
}

function validateConnectListing(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Profile details are required.");
  }
  const displayName = typeof body.display_name === "string" ? body.display_name.trim() : "";
  const biography = typeof body.biography === "string" ? body.biography.trim() : "";
  const interestIds = body.interest_ids;
  if (!displayName || displayName.length > 80 || !Number.isInteger(body.age)
    || body.age < 18 || body.age > 120 || biography.length > 1000) {
    throw new HttpError(400, "Enter a public alias, an adult age, and a valid adventure story.");
  }
  for (const field of ["adult_verified", "consent_confirmed", "is_published", "is_featured"]) {
    if (typeof body[field] !== "boolean") {
      throw new HttpError(400, "Adult verification, consent and publication settings are required.");
    }
  }
  if (!Array.isArray(interestIds) || interestIds.length > 30) {
    throw new HttpError(400, "Choose up to 30 interests from the admin-managed list.");
  }
  const normalizedInterestIds = interestIds.map((id) => validConnectUuid(id));
  if (new Set(normalizedInterestIds).size !== normalizedInterestIds.length) {
    throw new HttpError(400, "Each interest can only be selected once.");
  }
  if (body.is_published && (!body.adult_verified || !body.consent_confirmed)) {
    throw new HttpError(409, "Verify that she is an adult and has consented before publishing her profile.");
  }
  if (body.is_featured && !body.is_published) {
    throw new HttpError(409, "Publish the profile before featuring it.");
  }
  const verifiedAt = body.adult_verified ? new Date().toISOString() : null;
  const consentedAt = body.consent_confirmed ? new Date().toISOString() : null;
  return {
    listing: {
      display_name: displayName,
      age: body.age,
      location: "",
      biography,
      adult_verified: body.adult_verified,
      adult_verified_at: verifiedAt,
      consent_confirmed: body.consent_confirmed,
      consent_confirmed_at: consentedAt,
      is_published: body.is_published,
      is_featured: body.is_featured
    },
    interestIds: normalizedInterestIds
  };
}

async function setConnectListingInterests(config, listingId, interestIds) {
  if (interestIds.length) {
    const query = new URLSearchParams({
      id: `in.(${interestIds.join(",")})`,
      is_active: "eq.true",
      select: "id"
    });
    const active = await supabaseRequest(config, `connect_interests?${query}`);
    if (!Array.isArray(active) || active.length !== interestIds.length) {
      throw new HttpError(400, "One or more selected interests are no longer active.");
    }
  }
  const deleteQuery = new URLSearchParams({ listing_id: `eq.${listingId}` });
  await supabaseRequest(config, `connect_listing_interests?${deleteQuery}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
  if (interestIds.length) {
    await supabaseRequest(config, "connect_listing_interests", {
      method: "POST",
      body: interestIds.map((interestId) => ({ listing_id: listingId, interest_id: interestId })),
      prefer: "return=minimal"
    });
  }
}

function normalizeInternationalWhatsappNumber(value) {
  if (typeof value !== "string") throw new HttpError(400, "Enter a WhatsApp number in international format.");
  const number = value.trim().replace(/[\s()+-]/g, "");
  if (number && !/^[1-9]\d{7,14}$/.test(number)) {
    throw new HttpError(400, "Enter a valid WhatsApp number in international format.");
  }
  return number;
}

async function connectAdminWhatsappNumber(config) {
  const settings = await supabaseRequest(
    config,
    "connect_site_settings?id=eq.1&select=admin_whatsapp_number&limit=1"
  );
  const number = settings && settings[0]
    ? normalizeInternationalWhatsappNumber(settings[0].admin_whatsapp_number)
    : "";
  if (!number) {
    throw new HttpError(503, "The admin WhatsApp number is not configured. Please try again later.");
  }
  return number;
}

async function setConnectProfileInterests(config, userId, interestIds) {
  if (!Array.isArray(interestIds) || interestIds.length > 30) {
    throw new HttpError(400, "Choose up to 30 available kinks.");
  }
  const ids = interestIds.map((id) => validConnectUuid(id));
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "Each kink can only be selected once.");
  if (ids.length) {
    const activeQuery = new URLSearchParams({
      id: `in.(${ids.join(",")})`,
      is_active: "eq.true",
      select: "id"
    });
    const active = await supabaseRequest(config, `connect_interests?${activeQuery}`);
    if (!Array.isArray(active) || active.length !== ids.length) {
      throw new HttpError(400, "One or more selected kinks are no longer available.");
    }
  }
  await supabaseRequest(config, `connect_profile_interests?user_id=eq.${userId}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
  if (ids.length) {
    await supabaseRequest(config, "connect_profile_interests", {
      method: "POST",
      body: ids.map((interestId) => ({ user_id: userId, interest_id: interestId })),
      prefer: "return=minimal"
    });
  }
  return ids;
}

async function loadPublicLadyProfiles(config) {
  const members = await supabaseRequest(
    config,
    "connect_members?member_type=eq.lady&status=eq.approved&age_verified=eq.true&select=user_id&limit=200"
  );
  if (!members || !members.length) return { profiles: [], kinks: [] };
  const ids = `in.(${members.map((member) => member.user_id).join(",")})`;
  const [profiles, profileKinks, kinkOptions] = await Promise.all([
    supabaseRequest(
      config,
      `connect_profiles?user_id=${encodeURIComponent(ids)}&moderation_status=eq.approved&is_visible=eq.true&consent_confirmed=eq.true&select=user_id,display_name,location,biography,fixed_charge_ngn,is_featured,updated_at&order=is_featured.desc,updated_at.desc&limit=100`
    ),
    supabaseRequest(
      config,
      `connect_profile_interests?user_id=${encodeURIComponent(ids)}&select=user_id,connect_interests!inner(name,is_active)&connect_interests.is_active=eq.true`
    ),
    supabaseRequest(
      config,
      "connect_interests?is_active=eq.true&select=id,name,sort_order&order=sort_order.asc,name.asc"
    )
  ]);
  const kinksByUser = new Map();
  for (const row of profileKinks || []) {
    if (!row.connect_interests || !row.connect_interests.is_active) continue;
    const kinks = kinksByUser.get(row.user_id) || [];
    kinks.push(row.connect_interests.name);
    kinksByUser.set(row.user_id, kinks);
  }
  const publicProfiles = (profiles || []).map((profile) => {
    return {
      id: profile.user_id,
      alias: profile.display_name,
      location: profile.location || "",
      adventure_story: profile.biography,
      fixed_charge_ngn: profile.fixed_charge_ngn,
      kinks: kinksByUser.get(profile.user_id) || [],
      is_featured: profile.is_featured,
      can_message: true
    };
  });
  return { profiles: publicProfiles, kinks: kinkOptions || [] };
}

async function connectProfileIsPublic(config, userId) {
  const [members, profiles] = await Promise.all([
    supabaseRequest(
      config,
      `connect_members?user_id=eq.${userId}&member_type=eq.lady&status=eq.approved&age_verified=eq.true&select=user_id&limit=1`
    ),
    supabaseRequest(
      config,
      `connect_profiles?user_id=eq.${userId}&moderation_status=eq.approved&is_visible=eq.true&consent_confirmed=eq.true&select=user_id&limit=1`
    )
  ]);
  return Boolean(members && members.length && profiles && profiles.length);
}

async function connectUserAliases(config, userIds) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return new Map();
  const query = new URLSearchParams({
    user_id: `in.(${ids.join(",")})`,
    select: "user_id,display_name"
  });
  const profiles = await supabaseRequest(config, `connect_profiles?${query}`);
  return new Map((profiles || []).map((profile) => [
    profile.user_id,
    profile.display_name || "Member"
  ]));
}

async function handlePublicConnectApi(request, response, requestUrl) {
  const { pathname } = requestUrl;
  const config = getAdminConfig();
  if (!config.configured) {
    throw new HttpError(503, "Ladies Connect is not configured. Please contact the site administrator.");
  }

  if (pathname === "/api/connect/contact/initialize") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      throw new HttpError(405, "Method not allowed.");
    }
    if (!isSameOrigin(request)) throw new HttpError(403, "This payment request was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 before requesting an introduction.");
    }
    const paymentConfig = getPaymentConfig();
    if (!paymentConfig.paymentsConfigured) {
      throw new HttpError(503, "Paystack checkout is not configured. Please contact the site administrator.");
    }
    const body = await readJsonBody(request, 4096);
    const profileId = validConnectUuid(body.profile_id);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, "Enter a valid email address for your Paystack receipt.");
    }
    if (!await connectProfileIsPublic(paymentConfig, profileId)) {
      throw new HttpError(404, "This profile is not available.");
    }
    await connectAdminWhatsappNumber(paymentConfig);
    const profiles = await supabaseRequest(
      paymentConfig,
      `connect_profiles?user_id=eq.${profileId}&select=display_name&limit=1`
    );
    if (!profiles || !profiles.length || typeof profiles[0].display_name !== "string") {
      throw new HttpError(404, "This profile is not available.");
    }

    const requestToken = crypto.randomBytes(32).toString("base64url");
    const origin = new URL(request.headers.origin);
    const checkout = await paystackRequest(paymentConfig, "transaction/initialize", {
      method: "POST",
      body: {
        email,
        amount: String(profileIntroductionFeeNgn * 100),
        currency: "NGN",
        callback_url: new URL("/ladies-connect.html?introduction=complete", origin).href,
        metadata: {
          purpose: "profile_introduction",
          profile_id: profileId,
          request_token: requestToken
        }
      }
    });

    let authorizationUrl;
    try {
      authorizationUrl = new URL(checkout.authorization_url);
    } catch {
      throw new HttpError(502, "Paystack did not return a valid checkout link.");
    }
    if (authorizationUrl.protocol !== "https:" || authorizationUrl.hostname !== "checkout.paystack.com") {
      throw new HttpError(502, "Paystack did not return a valid checkout link.");
    }
    if (typeof checkout.reference !== "string"
      || !/^[A-Za-z0-9._=-]{1,100}$/.test(checkout.reference)) {
      throw new HttpError(502, "Paystack did not return a valid payment reference.");
    }

    const created = await supabaseRequest(
      paymentConfig,
      "connect_contact_requests?select=id",
      {
        method: "POST",
        body: {
          payment_reference: checkout.reference,
          profile_id: profileId,
          profile_alias: profiles[0].display_name,
          request_token_hash: crypto.createHash("sha256").update(requestToken).digest("hex"),
          amount: profileIntroductionFeeNgn,
          currency: "NGN",
          status: "pending"
        },
        prefer: "return=representation"
      }
    );
    if (!created || !created.length) {
      throw new HttpError(502, "Your introduction request could not be saved. Please retry checkout.");
    }
    sendJson(response, 200, { authorization_url: authorizationUrl.href });
    return;
  }

  if (pathname === "/api/connect/contact/verify") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      throw new HttpError(405, "Method not allowed.");
    }
    if (!isSameOrigin(request)) throw new HttpError(403, "This payment verification was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 to continue.");
    }
    const paymentConfig = getPaymentConfig();
    if (!paymentConfig.paymentsConfigured) {
      throw new HttpError(503, "Paystack checkout is not configured. Please contact the site administrator.");
    }
    const body = await readJsonBody(request, 4096);
    const reference = typeof body.reference === "string" ? body.reference.trim() : "";
    if (!/^[A-Za-z0-9._=-]{1,100}$/.test(reference)) {
      throw new HttpError(400, "A valid Paystack payment reference is required.");
    }
    const requestQuery = new URLSearchParams({
      payment_reference: `eq.${reference}`,
      select: "id,payment_reference,profile_id,profile_alias,request_token_hash,amount,currency,status",
      limit: "1"
    });
    const requests = await supabaseRequest(
      paymentConfig,
      `connect_contact_requests?${requestQuery}`
    );
    const contactRequest = requests && requests[0];
    if (!contactRequest) throw new HttpError(404, "This introduction payment could not be found.");

    const transaction = await paystackRequest(
      paymentConfig,
      `transaction/verify/${encodeURIComponent(reference)}`
    );
    if (transaction.status !== "success") {
      sendJson(response, 200, { verified: false });
      return;
    }

    const metadata = paymentMetadata(transaction);
    const token = metadata && typeof metadata.request_token === "string"
      ? metadata.request_token
      : "";
    const tokenHash = /^[A-Za-z0-9_-]{43}$/.test(token)
      ? crypto.createHash("sha256").update(token).digest("hex")
      : "";
    if (transaction.reference !== reference
      || transaction.currency !== "NGN"
      || transaction.amount !== contactRequest.amount * 100
      || ![5000, profileIntroductionFeeNgn].includes(contactRequest.amount)
      || contactRequest.currency !== "NGN"
      || !metadata
      || metadata.purpose !== "profile_introduction"
      || metadata.profile_id !== contactRequest.profile_id
      || !timingSafeEqualStrings(tokenHash, contactRequest.request_token_hash)) {
      throw new HttpError(409, "The payment details do not match this introduction request.");
    }

    const adminNumber = await connectAdminWhatsappNumber(paymentConfig);
    if (contactRequest.status === "pending") {
      const updateQuery = new URLSearchParams({
        payment_reference: `eq.${reference}`,
        status: "eq.pending",
        select: "id"
      });
      const updated = await supabaseRequest(
        paymentConfig,
        `connect_contact_requests?${updateQuery}`,
        {
          method: "PATCH",
          body: { status: "paid", paid_at: new Date().toISOString() },
          prefer: "return=representation"
        }
      );
      if (!updated || !updated.length) {
        const latest = await supabaseRequest(
          paymentConfig,
          `connect_contact_requests?${requestQuery}`
        );
        if (!latest || !latest.length || latest[0].status !== "paid") {
          throw new HttpError(409, "This introduction payment has already been used.");
        }
      }
    } else if (contactRequest.status !== "paid") {
      throw new HttpError(409, "This introduction payment has already been used.");
    }

    const origin = new URL(request.headers.origin);
    const whatsappUrl = new URL(`https://wa.me/${adminNumber}`);
    const paidAmount = `₦${new Intl.NumberFormat("en-NG").format(contactRequest.amount)}`;
    whatsappUrl.searchParams.set(
      "text",
      `I paid ${paidAmount} for an introduction to ${contactRequest.profile_alias} on House of Sin. Profile ID: ${contactRequest.profile_id}. Paystack reference: ${reference}. Please connect me with this profile on WhatsApp. ${new URL("/ladies-connect.html#discover", origin).href}`
    );
    sendJson(response, 200, { verified: true, whatsapp_url: whatsappUrl.href });
    return;
  }

  if (pathname === "/api/connect/auth/session" && request.method === "GET") {
    const account = await connectSessionAccount(request, response, config);
    if (!account) {
      sendJson(response, 200, { authenticated: false });
      return;
    }
    sendJson(response, 200, {
      authenticated: true,
      email_confirmed: Boolean(account.user.email_confirmed_at || account.user.confirmed_at),
      member: {
        user_id: account.member.user_id,
        member_type: account.member.member_type,
        status: account.member.status,
        age_verified: account.member.age_verified,
        profile: account.profile
      }
    });
    return;
  }

  if (pathname === "/api/connect/auth/complete" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This sign-in request was rejected.");
    const body = await readJsonBody(request, 8192);
    const refreshToken = body && typeof body.refresh_token === "string" ? body.refresh_token.trim() : "";
    if (!refreshToken || refreshToken.length > 4096) {
      throw new HttpError(400, "The email confirmation link is invalid.");
    }
    let session;
    try {
      session = await connectAuthRequest(config, "token?grant_type=refresh_token", {
        body: { refresh_token: refreshToken }
      });
    } catch (error) {
      if (error instanceof HttpError && [400, 401].includes(error.status)) {
        throw new HttpError(401, "This email confirmation link is invalid or expired. Request a new confirmation email.");
      }
      throw error;
    }
    if (!session.access_token || !session.refresh_token || !session.user) {
      throw new HttpError(502, "Email confirmation returned an incomplete session.");
    }
    if (!session.user.email_confirmed_at && !session.user.confirmed_at) {
      throw new HttpError(403, "Confirm your email before signing in.");
    }
    setConnectSessionCookies(request, response, session);
    sendJson(response, 200, { authenticated: true });
    return;
  }

  if (pathname === "/api/connect/auth/resend-confirmation" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This confirmation request was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 before requesting a confirmation email.");
    }
    const { state } = getConfirmationResendAttemptState(request);
    if (state.count >= maxConfirmationResendAttempts) {
      const retryAfter = Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000));
      throw new HttpError(429, `Too many confirmation requests. Try again in ${retryAfter} seconds.`);
    }
    const body = await readJsonBody(request, 8192);
    const email = body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, "Enter a valid email address.");
    }
    state.count += 1;
    try {
      await connectAuthRequest(config, "resend", {
        redirectTo: connectEmailRedirectUrl(),
        body: { type: "signup", email }
      });
    } catch (error) {
      if (!(error instanceof HttpError) || ![400, 401].includes(error.status)) throw error;
    }
    sendJson(response, 200, {
      sent: true,
      message: "If this email needs confirmation, a new link has been sent. Check your inbox and spam folder."
    });
    return;
  }

  if (pathname === "/api/connect/auth/recover" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This password recovery request was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 before requesting a password reset.");
    }
    const { state } = getPasswordRecoveryAttemptState(request);
    if (state.count >= maxPasswordRecoveryAttempts) {
      const retryAfter = Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000));
      throw new HttpError(429, `Too many password reset requests. Try again in ${retryAfter} seconds.`);
    }
    const body = await readJsonBody(request, 8192);
    const email = body && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, "Enter a valid email address.");
    }
    state.count += 1;
    try {
      await connectAuthRequest(config, "recover", {
        redirectTo: connectEmailRedirectUrl(),
        body: { email }
      });
    } catch (error) {
      if (!(error instanceof HttpError) || ![400, 401].includes(error.status)) throw error;
    }
    sendJson(response, 200, {
      message: "If an account exists for that email, password reset instructions will be sent."
    });
    return;
  }

  if (pathname === "/api/connect/auth/update-password" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This password update was rejected.");
    const account = await connectSessionAccount(request, response, config);
    if (!account) throw new HttpError(401, "Your password reset session has expired. Request a new reset email.");
    const body = await readJsonBody(request, 8192);
    const password = body && typeof body.password === "string" ? body.password : "";
    if (password.length < 12 || password.length > 128) {
      throw new HttpError(400, "Your new password must be between 12 and 128 characters.");
    }
    await connectAuthRequest(config, "user", {
      method: "PUT",
      accessToken: account.accessToken,
      body: { password }
    });
    sendJson(response, 200, { updated: true });
    return;
  }

  if (pathname === "/api/connect/auth/signup" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This registration request was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 before registering.");
    }
    const body = await readJsonBody(request, 8192);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const alias = typeof body.alias === "string" ? body.alias.trim() : "";
    const memberType = body.member_type;
    const inviteCode = typeof body.invite_code === "string" ? body.invite_code.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || password.length < 12 || password.length > 128
      || alias.length < 2 || alias.length > 80
      || !["lady", "guest"].includes(memberType)
      || body.adult_confirmed !== true
      || !isAdultDateOfBirth(body.date_of_birth)
      || (memberType === "lady" && !/^[A-Za-z0-9_-]{32}$/.test(inviteCode))) {
      throw new HttpError(400, "Enter a valid email, 12-character password, public alias, adult date of birth and 18+ confirmation.");
    }
    let inviteCodeHash = "";
    if (memberType === "lady") {
      inviteCodeHash = crypto.createHash("sha256").update(inviteCode).digest("hex");
      const codeQuery = new URLSearchParams({
        code_hash: `eq.${inviteCodeHash}`,
        used_at: "is.null",
        select: "code_hash",
        limit: "1"
      });
      const availableCodes = await supabaseRequest(config, `connect_signup_codes?${codeQuery}`);
      if (!availableCodes || !availableCodes.length) {
        throw new HttpError(
          400,
          "This one-time code is invalid or already used. If you already submitted signup, confirm the email we sent and log in; otherwise ask the admin for a fresh code."
        );
      }
    }
    const created = await connectAuthRequest(config, "signup", {
      redirectTo: connectEmailRedirectUrl(),
      body: {
        email,
        password,
        data: {
          connect_member_type: memberType,
          connect_date_of_birth: body.date_of_birth,
          connect_display_name: alias,
          connect_adult_confirmed: true,
          ...(memberType === "lady" ? { connect_signup_code_hash: inviteCodeHash } : {})
        }
      }
    });
    if (created.access_token && created.refresh_token && created.user) {
      setConnectSessionCookies(request, response, created);
      sendJson(response, 201, { authenticated: true, needs_email_confirmation: false });
      return;
    }
    sendJson(response, 201, { authenticated: false, needs_email_confirmation: true });
    return;
  }

  if (pathname === "/api/connect/auth/login" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This sign-in request was rejected.");
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 before signing in.");
    }
    const { key, state } = getLoginAttemptState(request);
    if (state.count >= maxLoginAttempts) {
      const retryAfter = Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000));
      throw new HttpError(429, `Too many sign-in attempts. Try again in ${retryAfter} seconds.`);
    }
    const body = await readJsonBody(request, 8192);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 1 || password.length > 128) {
      state.count += 1;
      throw new HttpError(400, "Enter your registered email and password.");
    }
    let session;
    try {
      session = await connectAuthRequest(config, "token?grant_type=password", {
        body: { email, password }
      });
    } catch (error) {
      if (error instanceof HttpError && [400, 401].includes(error.status)) {
        state.count += 1;
        throw new HttpError(401, "Email or password is incorrect, or your email address is not confirmed.");
      }
      throw error;
    }
    if (!session.access_token || !session.refresh_token || !session.user) {
      throw new HttpError(502, "Member sign-in returned an incomplete session.");
    }
    loginAttempts.delete(key);
    setConnectSessionCookies(request, response, session);
    sendJson(response, 200, { authenticated: true });
    return;
  }

  if (pathname === "/api/connect/auth/logout" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This sign-out request was rejected.");
    clearConnectSessionCookies(request, response);
    sendJson(response, 200, { authenticated: false });
    return;
  }

  if (pathname === "/api/connect/age-gate/status" && request.method === "GET") {
    sendJson(response, 200, { confirmed: hasConfirmedConnectAge(request, config) });
    return;
  }

  if (pathname === "/api/connect/age-gate/confirm" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This age confirmation was rejected.");
    const body = await readJsonBody(request, 4096);
    if (!body || body.confirm !== true) {
      throw new HttpError(400, "Confirm that you are at least 18 years old to continue.");
    }
    setConnectAgeGateCookie(
      request,
      response,
      connectAgeGateCookieValue(config),
      connectAgeGateLifetimeSeconds
    );
    sendJson(response, 200, { confirmed: true });
    return;
  }

  if (pathname === "/api/connect/age-gate/leave" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This age confirmation was rejected.");
    setConnectAgeGateCookie(request, response, "", 0);
    sendJson(response, 200, { confirmed: false });
    return;
  }

  if (pathname === "/api/connect/me" && request.method === "GET") {
    const account = await requireConnectAccount(request, response, config);
    const { member, profile } = account;
    const [profileInterests, media] = await Promise.all([
      supabaseRequest(
        config,
        `connect_profile_interests?user_id=eq.${member.user_id}&select=interest_id`
      ),
      supabaseRequest(
        config,
        `connect_media?user_id=eq.${member.user_id}&select=id,media_type,moderation_status,object_path,created_at&order=created_at.desc`
      )
    ]);
    const profileMedia = await Promise.all((media || []).map(async (item) => ({
      id: item.id,
      media_type: item.media_type,
      moderation_status: item.moderation_status,
      created_at: item.created_at,
      signed_url: await signedConnectMediaUrl(config, item.object_path)
    })));
    sendJson(response, 200, {
      member: {
        user_id: member.user_id,
        member_type: member.member_type,
        status: member.status,
        profile
      },
      interest_ids: (profileInterests || []).map((item) => item.interest_id),
      media: profileMedia
    });
    return;
  }

  if (pathname === "/api/connect/me/profile" && request.method === "PATCH") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This profile update was rejected.");
    const account = await requireConnectAccount(request, response, config, { lady: true });
    const body = await readJsonBody(request, 16384);
    const alias = typeof body.alias === "string" ? body.alias.trim() : "";
    const location = typeof body.location === "string" ? body.location.trim() : "";
    const story = typeof body.adventure_story === "string" ? body.adventure_story.trim() : "";
    const fixedChargeNgn = body.fixed_charge_ngn;
    const hasFixedCharge = fixedChargeNgn !== null && fixedChargeNgn !== undefined;
    if (alias.length < 2 || alias.length > 80 || location.length > 120 || story.length > 1000
      || body.consent_confirmed !== true || typeof body.is_visible !== "boolean"
      || (hasFixedCharge && (!Number.isSafeInteger(fixedChargeNgn) || fixedChargeNgn < 1 || fixedChargeNgn > 100000000))
      || !Array.isArray(body.kink_ids) || body.kink_ids.length > 30) {
      throw new HttpError(400, "Enter a public alias, a city and state/region, an optional fixed charge between ₦1 and ₦100,000,000, a story up to 1,000 characters, confirm consent, and choose up to 30 kinks.");
    }
    const updated = await supabaseRequest(
      config,
      `connect_profiles?user_id=eq.${account.member.user_id}&select=user_id`,
      {
        method: "PATCH",
        body: {
          display_name: alias,
          location,
          biography: story,
          fixed_charge_ngn: fixedChargeNgn,
          moderation_status: "approved",
          is_visible: body.is_visible,
          consent_confirmed: true,
          is_featured: Boolean(account.profile && account.profile.is_featured)
        },
        prefer: "return=representation"
      }
    );
    if (!updated || !updated.length) throw new HttpError(404, "Your member profile could not be found.");
    try {
      await setConnectProfileInterests(config, account.member.user_id, body.kink_ids);
    } catch (error) {
      throw new HttpError(502, `Profile saved, but its kink selections could not be updated: ${error.message}`);
    }
    sendJson(response, 200, { updated: true });
    return;
  }

  if (pathname === "/api/connect/me/media" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This media upload was rejected.");
    const account = await requireConnectAccount(request, response, config, { lady: true });
    const mediaType = requestUrl.searchParams.get("type");
    let contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const mediaConfig = mediaType === "photo"
      ? {
        extensions: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" },
        maximumBytes: 10 * 1024 * 1024
      }
      : mediaType === "intro_video"
        ? { extensions: { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }, maximumBytes: 50 * 1024 * 1024 }
        : null;
    if (!mediaConfig) {
      throw new HttpError(415, "Upload a metadata-stripped JPEG, PNG or WebP photo, or a non-identifying MP4, WebM or MOV video.");
    }
    if (mediaType !== "photo" && !mediaConfig.extensions[contentType]) {
      throw new HttpError(415, "Upload a metadata-stripped JPEG, PNG or WebP photo, or a non-identifying MP4, WebM or MOV video.");
    }
    const mediaQuery = new URLSearchParams({
      user_id: `eq.${account.member.user_id}`,
      media_type: `eq.${mediaType}`,
      moderation_status: "neq.rejected",
      select: "id",
      limit: "10"
    });
    const existing = await supabaseRequest(config, `connect_media?${mediaQuery}`);
    const maximumCount = 5;
    if (existing && existing.length >= maximumCount) {
      throw new HttpError(409, mediaType === "photo"
        ? "A profile can have up to five photos."
        : "A profile can have up to five videos.");
    }
    const buffer = await readRequestBuffer(request, mediaConfig.maximumBytes);
    if (!buffer.length) throw new HttpError(400, "The selected media file is empty.");
    if (mediaType === "photo") {
      contentType = detectImageContentType(buffer);
      if (!contentType) {
        throw new HttpError(415, "The uploaded photo is not a valid JPEG, PNG or WebP image.");
      }
    }
    const objectPath = `${account.member.user_id}/${crypto.randomUUID()}.${mediaConfig.extensions[contentType]}`;
    await uploadStorageObject(config, objectPath, contentType, buffer, "ladies-connect-media");
    try {
      const created = await supabaseRequest(config, "connect_media?select=id,media_type,moderation_status,object_path,created_at", {
        method: "POST",
        body: {
          user_id: account.member.user_id,
          media_type: mediaType,
          object_path: objectPath,
          moderation_status: "approved"
        },
        prefer: "return=representation"
      });
      if (!created || !created.length) throw new HttpError(502, "Uploaded media could not be added to your profile.");
      sendJson(response, 201, {
        id: created[0].id,
        media_type: created[0].media_type,
        moderation_status: created[0].moderation_status,
        created_at: created[0].created_at
      });
    } catch (error) {
      await deleteStorageObjects(config, "ladies-connect-media", [objectPath]);
      throw error;
    }
    return;
  }

  const memberMediaMatch = pathname.match(/^\/api\/connect\/me\/media\/([^/]+)$/);
  if (memberMediaMatch && request.method === "DELETE") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This media removal was rejected.");
    const account = await requireConnectAccount(request, response, config, { lady: true });
    const mediaId = validConnectUuid(memberMediaMatch[1]);
    const media = await supabaseRequest(
      config,
      `connect_media?id=eq.${mediaId}&user_id=eq.${account.member.user_id}&select=id,object_path&limit=1`
    );
    if (!media || !media.length) throw new HttpError(404, "Your profile media was not found.");
    await deleteStorageObjects(config, "ladies-connect-media", [media[0].object_path]);
    await supabaseRequest(config, `connect_media?id=eq.${mediaId}&user_id=eq.${account.member.user_id}`, {
      method: "DELETE",
      prefer: "return=minimal"
    });
    sendJson(response, 200, { deleted: true });
    return;
  }

  const profileMediaMatch = pathname.match(/^\/api\/connect\/profiles\/([^/]+)\/media$/);
  if (request.method === "GET" && profileMediaMatch) {
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 to view profiles.");
    }
    const userId = validConnectUuid(profileMediaMatch[1]);
    if (!await connectProfileIsPublic(config, userId)) {
      throw new HttpError(404, "This profile is not available.");
    }
    const mediaQuery = new URLSearchParams({
      user_id: `eq.${userId}`,
      moderation_status: "eq.approved",
      select: "id,media_type,object_path",
      order: "created_at.asc"
    });
    const media = await supabaseRequest(config, `connect_media?${mediaQuery}`);
    const items = await Promise.all((media || []).map(async (item) => ({
      id: item.id,
      media_type: item.media_type,
      signed_url: await signedConnectMediaUrl(config, item.object_path)
    })));
    sendJson(response, 200, { media: items });
    return;
  }

  if (pathname === "/api/connect/profiles" && request.method === "GET") {
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 to view profiles.");
    }
    const result = await loadPublicLadyProfiles(config);
    sendJson(response, 200, result);
    return;
  }

  if (pathname === "/api/connect/posts" && request.method === "GET") {
    if (!hasConfirmedConnectAge(request, config)) {
      throw new HttpError(403, "Confirm that you are at least 18 to view the community.");
    }
    const candidatePosts = await supabaseRequest(
      config,
      "connect_posts?moderation_status=eq.approved&select=id,author_id,topic,body,created_at&order=created_at.desc&limit=50"
    );
    if (!candidatePosts || !candidatePosts.length) {
      sendJson(response, 200, { posts: [] });
      return;
    }
    const authorIds = `in.(${[...new Set(candidatePosts.map((post) => post.author_id))].join(",")})`;
    const activeAuthors = await supabaseRequest(
      config,
      `connect_members?user_id=${encodeURIComponent(authorIds)}&member_type=eq.lady&status=eq.approved&age_verified=eq.true&select=user_id`
    );
    const approvedAuthorIds = new Set((activeAuthors || []).map((member) => member.user_id));
    const posts = candidatePosts.filter((post) => approvedAuthorIds.has(post.author_id));
    if (!posts.length) {
      sendJson(response, 200, { posts: [] });
      return;
    }
    const postIds = `in.(${posts.map((post) => post.id).join(",")})`;
    const [postAuthors, candidateComments] = await Promise.all([
      connectUserAliases(config, posts.map((post) => post.author_id)),
      supabaseRequest(
        config,
        `connect_post_comments?post_id=${encodeURIComponent(postIds)}&moderation_status=eq.approved&select=id,post_id,author_id,body,created_at&order=created_at.asc&limit=500`
      )
    ]);
    const candidateCommentAuthors = [...new Set((candidateComments || []).map((comment) => comment.author_id))];
    const commentMembers = candidateCommentAuthors.length
      ? await supabaseRequest(
        config,
        `connect_members?user_id=${encodeURIComponent(`in.(${candidateCommentAuthors.join(",")})`)}&status=eq.approved&age_verified=eq.true&select=user_id`
      )
      : [];
    const approvedCommentAuthors = new Set((commentMembers || []).map((member) => member.user_id));
    const comments = (candidateComments || []).filter((comment) => approvedCommentAuthors.has(comment.author_id));
    const commentAuthors = await connectUserAliases(config, [...approvedCommentAuthors]);
    const commentsByPost = new Map();
    for (const comment of comments || []) {
      const current = commentsByPost.get(comment.post_id) || [];
      current.push({
        id: comment.id,
        author_id: comment.author_id,
        author_alias: commentAuthors.get(comment.author_id) || "Member",
        body: comment.body,
        created_at: comment.created_at
      });
      commentsByPost.set(comment.post_id, current);
    }
    sendJson(response, 200, {
      posts: posts.map((post) => ({
        id: post.id,
        author_id: post.author_id,
        author_alias: postAuthors.get(post.author_id) || "Member",
        topic: post.topic,
        body: post.body,
        created_at: post.created_at,
        comments: commentsByPost.get(post.id) || []
      }))
    });
    return;
  }

  if (pathname === "/api/connect/posts" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This community post was rejected.");
    const account = await requireConnectAccount(request, response, config, { lady: true });
    const body = await readJsonBody(request, 8192);
    const topic = typeof body.topic === "string" ? body.topic.trim() : "";
    const postBody = typeof body.body === "string" ? body.body.trim() : "";
    if (topic.length < 3 || topic.length > 120 || postBody.length < 1 || postBody.length > 5000) {
      throw new HttpError(400, "Add a topic (3–120 characters) and a post body (up to 5,000 characters).");
    }
    const created = await supabaseRequest(config, "connect_posts?select=id,topic,body,created_at", {
      method: "POST",
      body: {
        author_id: account.member.user_id,
        topic,
        body: postBody,
        moderation_status: "approved"
      },
      prefer: "return=representation"
    });
    if (!created || !created.length) throw new HttpError(502, "Your community post could not be submitted.");
    sendJson(response, 201, { post: created[0], moderation_status: "approved" });
    return;
  }

  const postCommentsMatch = pathname.match(/^\/api\/connect\/posts\/([^/]+)\/comments$/);
  if (postCommentsMatch && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This comment was rejected.");
    const account = await requireConnectAccount(request, response, config);
    const postId = validConnectUuid(postCommentsMatch[1]);
    const post = await supabaseRequest(
      config,
      `connect_posts?id=eq.${postId}&moderation_status=eq.approved&select=id&limit=1`
    );
    if (!post || !post.length) throw new HttpError(404, "This community topic is not available.");
    const body = await readJsonBody(request, 8192);
    const commentBody = typeof body.body === "string" ? body.body.trim() : "";
    if (!commentBody || commentBody.length > 2500) {
      throw new HttpError(400, "Write a comment up to 2,500 characters.");
    }
    const created = await supabaseRequest(config, "connect_post_comments?select=id,body,created_at", {
      method: "POST",
      body: {
        post_id: postId,
        author_id: account.member.user_id,
        body: commentBody,
        moderation_status: "approved"
      },
      prefer: "return=representation"
    });
    if (!created || !created.length) throw new HttpError(502, "Your comment could not be posted.");
    sendJson(response, 201, {
      comment: {
        ...created[0],
        author_id: account.member.user_id,
        author_alias: account.profile && account.profile.display_name || "Member"
      }
    });
    return;
  }

  throw new HttpError(404, "Ladies Connect endpoint not found.");
}

async function handleConnectAdminApi(pathname, request, response, config) {
  const allowedAdminPath = pathname === "/api/admin/connect/interests"
    || /^\/api\/admin\/connect\/interests\/[0-9a-f-]{36}$/i.test(pathname)
    || pathname === "/api/admin/connect/signup-codes"
    || pathname === "/api/admin/connect/settings"
    || pathname === "/api/admin/connect/members"
    || /^\/api\/admin\/connect\/profiles\/[0-9a-f-]{36}(?:\/visibility)?$/i.test(pathname);
  if (!allowedAdminPath) throw new HttpError(404, "Ladies Connect admin endpoint not found.");

  if (pathname === "/api/admin/connect/settings" && request.method === "GET") {
    const settings = await supabaseRequest(
      config,
      "connect_site_settings?id=eq.1&select=admin_whatsapp_number&limit=1"
    );
    sendJson(response, 200, {
      admin_whatsapp_number: settings && settings[0] ? settings[0].admin_whatsapp_number : ""
    });
    return true;
  }

  if (pathname === "/api/admin/connect/settings" && request.method === "PATCH") {
    const body = await readJsonBody(request, 4096);
    const adminWhatsappNumber = normalizeInternationalWhatsappNumber(body.admin_whatsapp_number);
    await supabaseRequest(config, "connect_site_settings?on_conflict=id", {
      method: "POST",
      body: {
        id: 1,
        admin_whatsapp_number: adminWhatsappNumber,
        updated_at: new Date().toISOString()
      },
      prefer: "resolution=merge-duplicates,return=minimal"
    });
    sendJson(response, 200, { saved: true, admin_whatsapp_number: adminWhatsappNumber });
    return true;
  }

  if (pathname === "/api/admin/connect/signup-codes" && request.method === "POST") {
    const code = crypto.randomBytes(24).toString("base64url");
    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    await supabaseRequest(config, "connect_signup_codes", {
      method: "POST",
      body: { code_hash: codeHash },
      prefer: "return=minimal"
    });
    sendJson(response, 201, { code });
    return true;
  }

  if (pathname === "/api/admin/connect/community" && request.method === "GET") {
    const [posts, comments, reports] = await Promise.all([
      supabaseRequest(
        config,
        "connect_posts?moderation_status=eq.pending&select=id,author_id,topic,body,created_at&order=created_at.asc&limit=100"
      ),
      supabaseRequest(
        config,
        "connect_post_comments?moderation_status=eq.pending&select=id,post_id,author_id,body,created_at&order=created_at.asc&limit=100"
      ),
      supabaseRequest(
        config,
        "connect_reports?status=eq.open&select=id,reporter_id,reported_id,reason,details,created_at&order=created_at.asc&limit=100"
      )
    ]);
    const aliases = await connectUserAliases(config, [
      ...(posts || []).map((post) => post.author_id),
      ...(comments || []).map((comment) => comment.author_id)
    ]);
    sendJson(response, 200, {
      posts: (posts || []).map((post) => ({
        ...post,
        author_alias: aliases.get(post.author_id) || "Member"
      })),
      comments: (comments || []).map((comment) => ({
        ...comment,
        author_alias: aliases.get(comment.author_id) || "Member"
      })),
      reports: reports || []
    });
    return true;
  }

  const communityModerationMatch = pathname.match(
    /^\/api\/admin\/connect\/community\/(posts|comments)\/([^/]+)$/
  );
  if (communityModerationMatch && request.method === "PATCH") {
    const recordId = validConnectUuid(communityModerationMatch[2]);
    const body = await readJsonBody(request, 4096);
    if (!["approved", "rejected"].includes(body.moderation_status)) {
      throw new HttpError(400, "Choose whether to approve or reject this community content.");
    }
    const table = communityModerationMatch[1] === "posts"
      ? "connect_posts"
      : "connect_post_comments";
    const updated = await supabaseRequest(
      config,
      `${table}?id=eq.${recordId}&select=id`,
      {
        method: "PATCH",
        body: { moderation_status: body.moderation_status },
        prefer: "return=representation"
      }
    );
    if (!updated || !updated.length) throw new HttpError(404, "Community content was not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }

  if (pathname === "/api/admin/connect/listings" && request.method === "GET") {
    const listings = await supabaseRequest(
      config,
      "connect_listings?select=id,display_name,age,biography,adult_verified,adult_verified_at,consent_confirmed,consent_confirmed_at,is_published,is_featured,created_at,updated_at&order=updated_at.desc&limit=100"
    );
    if (!listings || !listings.length) {
      sendJson(response, 200, []);
      return true;
    }
    const ids = `in.(${listings.map((item) => item.id).join(",")})`;
    const [media, listingInterests] = await Promise.all([
      supabaseRequest(config, `connect_listing_media?listing_id=${encodeURIComponent(ids)}&select=id,listing_id,media_type,object_path,moderation_status,created_at&order=created_at.desc`),
      supabaseRequest(config, `connect_listing_interests?listing_id=${encodeURIComponent(ids)}&select=listing_id,interest_id`)
    ]);
    const mediaByListing = new Map();
    for (const item of media || []) {
      const current = mediaByListing.get(item.listing_id) || [];
      current.push(item);
      mediaByListing.set(item.listing_id, current);
    }
    const interestsByListing = new Map();
    for (const item of listingInterests || []) {
      const current = interestsByListing.get(item.listing_id) || [];
      current.push(item.interest_id);
      interestsByListing.set(item.listing_id, current);
    }
    sendJson(response, 200, listings.map((listing) => ({
      ...listing,
      media: mediaByListing.get(listing.id) || [],
      interest_ids: interestsByListing.get(listing.id) || []
    })));
    return true;
  }

  if (pathname === "/api/admin/connect/listings" && request.method === "POST") {
    const body = await readJsonBody(request, 16384);
    const { listing, interestIds } = validateConnectListing(body);
    if (listing.is_published) {
      throw new HttpError(409, "Create a draft first, then approve profile media before publishing.");
    }
    const created = await supabaseRequest(config, "connect_listings?select=id", {
      method: "POST",
      body: listing,
      prefer: "return=representation"
    });
    if (!created || !created.length) throw new HttpError(502, "The profile could not be created.");
    const listingId = created[0].id;
    try {
      await setConnectListingInterests(config, listingId, interestIds);
    } catch (error) {
      throw new HttpError(502, `Profile created, but its interests could not be saved: ${error.message}`);
    }
    sendJson(response, 201, { id: listingId });
    return true;
  }

  const listingMatch = pathname.match(/^\/api\/admin\/connect\/listings\/([^/]+)$/);
  if (listingMatch && request.method === "PATCH") {
    const listingId = validConnectUuid(listingMatch[1]);
    const body = await readJsonBody(request, 16384);
    const { listing, interestIds } = validateConnectListing(body);
    if (listing.is_published) {
      const photoQuery = new URLSearchParams({
        listing_id: `eq.${listingId}`,
        media_type: "eq.photo",
        moderation_status: "eq.approved",
        select: "id",
        limit: "1"
      });
      const photos = await supabaseRequest(config, `connect_listing_media?${photoQuery}`);
      if (!photos || !photos.length) {
        throw new HttpError(409, "Approve at least one profile photo before publishing.");
      }
    }
    const updateQuery = new URLSearchParams({ id: `eq.${listingId}`, select: "id" });
    const updated = await supabaseRequest(config, `connect_listings?${updateQuery}`, {
      method: "PATCH",
      body: listing,
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Profile not found.");
    try {
      await setConnectListingInterests(config, listingId, interestIds);
    } catch (error) {
      throw new HttpError(502, `Profile saved, but its interests could not be updated: ${error.message}`);
    }
    sendJson(response, 200, { updated: true });
    return true;
  }

  if (listingMatch && request.method === "DELETE") {
    const listingId = validConnectUuid(listingMatch[1]);
    const media = await supabaseRequest(
      config,
      `connect_listing_media?listing_id=eq.${listingId}&select=object_path`
    );
    const objectPaths = (media || []).map((item) => item.object_path);
    if (objectPaths.length) await deleteStorageObjects(config, "ladies-connect-media", objectPaths);
    const deleted = await supabaseRequest(config, `connect_listings?id=eq.${listingId}&select=id`, {
      method: "DELETE",
      prefer: "return=representation"
    });
    if (!deleted || !deleted.length) throw new HttpError(404, "Profile not found.");
    sendJson(response, 200, { deleted: true });
    return true;
  }

  const listingMediaMatch = pathname.match(/^\/api\/admin\/connect\/listing-media\/([^/]+)$/);
  if (listingMediaMatch && request.method === "GET") {
    const mediaId = validConnectUuid(listingMediaMatch[1]);
    const media = await supabaseRequest(
      config,
      `connect_listing_media?id=eq.${mediaId}&select=id,object_path,moderation_status&limit=1`
    );
    if (!media || !media.length) throw new HttpError(404, "Profile media not found.");
    sendJson(response, 200, {
      signed_url: await signedConnectMediaUrl(config, media[0].object_path),
      moderation_status: media[0].moderation_status
    });
    return true;
  }

  if (listingMediaMatch && request.method === "PATCH") {
    const mediaId = validConnectUuid(listingMediaMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (!["approved", "rejected"].includes(body.moderation_status)) {
      throw new HttpError(400, "Choose whether to approve or reject the media.");
    }
    if (body.moderation_status === "approved" && body.identity_safe_confirmed !== true) {
      throw new HttpError(400, "Confirm that this media does not reveal the lady's identity before approving it.");
    }
    if (body.moderation_status === "approved" && body.identity_safe_confirmed !== true) {
      throw new HttpError(400, "Confirm that this media does not reveal the lady's identity before approving it.");
    }
    const updated = await supabaseRequest(
      config,
      `connect_listing_media?id=eq.${mediaId}&select=id`,
      {
        method: "PATCH",
        body: { moderation_status: body.moderation_status, reviewed_at: new Date().toISOString() },
        prefer: "return=representation"
      }
    );
    if (!updated || !updated.length) throw new HttpError(404, "Profile media not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }

  if (listingMediaMatch && request.method === "DELETE") {
    const mediaId = validConnectUuid(listingMediaMatch[1]);
    const media = await supabaseRequest(
      config,
      `connect_listing_media?id=eq.${mediaId}&select=id,object_path&limit=1`
    );
    if (!media || !media.length) throw new HttpError(404, "Profile media not found.");
    await deleteStorageObjects(config, "ladies-connect-media", [media[0].object_path]);
    await supabaseRequest(config, `connect_listing_media?id=eq.${mediaId}`, {
      method: "DELETE",
      prefer: "return=minimal"
    });
    sendJson(response, 200, { deleted: true });
    return true;
  }

  const listingUploadMatch = pathname.match(/^\/api\/admin\/connect\/listings\/([^/]+)\/media$/);
  if (listingUploadMatch && request.method === "POST") {
    const listingId = validConnectUuid(listingUploadMatch[1]);
    const mediaType = requestUrl.searchParams.get("type");
    const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const mediaConfig = mediaType === "photo"
      ? {
        extensions: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" },
        maximumBytes: 10 * 1024 * 1024
      }
      : mediaType === "intro_video"
        ? {
          extensions: { "video/mp4": "mp4", "video/webm": "webm" },
          maximumBytes: 50 * 1024 * 1024
        }
        : null;
    if (!mediaConfig || !mediaConfig.extensions[contentType]) {
      throw new HttpError(415, "Choose a JPEG, PNG or WebP photo, or an MP4 or WebM introduction video.");
    }
    const listingQuery = new URLSearchParams({
      id: `eq.${listingId}`,
      select: "id",
      limit: "1"
    });
    const listings = await supabaseRequest(config, `connect_listings?${listingQuery}`);
    if (!listings || !listings.length) throw new HttpError(404, "Profile not found.");
    const countQuery = new URLSearchParams({
      listing_id: `eq.${listingId}`,
      media_type: `eq.${mediaType}`,
      moderation_status: "neq.rejected",
      select: "id"
    });
    const existing = await supabaseRequest(config, `connect_listing_media?${countQuery}`);
    const maximumCount = mediaType === "photo" ? 5 : 1;
    if (existing && existing.length >= maximumCount) {
      throw new HttpError(409, mediaType === "photo"
        ? "A profile can have up to five photos, including photos awaiting review."
        : "A profile can have one introduction video.");
    }
    const buffer = await readRequestBuffer(request, mediaConfig.maximumBytes);
    if (!buffer.length) throw new HttpError(400, "The selected media file is empty.");
    const objectPath = `listings/${listingId}/${crypto.randomUUID()}.${mediaConfig.extensions[contentType]}`;
    await uploadStorageObject(config, objectPath, contentType, buffer, "ladies-connect-media");
    let saved;
    try {
      saved = await supabaseRequest(config, "connect_listing_media?select=id,listing_id,media_type,moderation_status", {
        method: "POST",
        body: {
          listing_id: listingId,
          media_type: mediaType,
          object_path: objectPath,
          moderation_status: "pending"
        },
        prefer: "return=representation"
      });
      if (!saved || !saved.length) {
        throw new HttpError(502, "The uploaded media could not be saved to the profile.");
      }
    } catch (error) {
      try {
        await deleteStorageObjects(config, "ladies-connect-media", [objectPath]);
      } catch (cleanupError) {
        throw new HttpError(502, `${error.message} The uploaded media could not be cleaned up: ${cleanupError.message}`);
      }
      throw error;
    }
    sendJson(response, 201, saved && saved[0]);
    return true;
  }

  if (pathname === "/api/admin/connect/members" && request.method === "GET") {
    const members = await supabaseRequest(config, "connect_members?member_type=eq.lady&select=user_id,status&order=created_at.desc&limit=100");
    if (!members || !members.length) {
      sendJson(response, 200, []);
      return true;
    }
    const memberIds = members.map((member) => member.user_id);
    const ids = `in.(${memberIds.join(",")})`;
    const profiles = await supabaseRequest(config, `connect_profiles?user_id=${encodeURIComponent(ids)}&select=user_id,display_name,moderation_status,is_visible,is_featured,consent_confirmed`);
    const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
    sendJson(response, 200, members.map((member) => ({
      ...member,
      profile: profileById.get(member.user_id) || null
    })));
    return true;
  }

  if (pathname === "/api/admin/connect/interests" && request.method === "GET") {
    const query = new URLSearchParams({
      select: "id,name,is_active,sort_order",
      order: "sort_order.asc,name.asc"
    });
    const interests = await supabaseRequest(config, `connect_interests?${query}`);
    sendJson(response, 200, interests || []);
    return true;
  }

  if (pathname === "/api/admin/connect/interests" && request.method === "POST") {
    const body = await readJsonBody(request, 4096);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 60) {
      throw new HttpError(400, "Interest names must be 2 to 60 characters.");
    }
    const query = new URLSearchParams({ select: "id,name,is_active,sort_order" });
    const current = await supabaseRequest(config, "connect_interests?select=id,name&limit=1000");
    const duplicate = Array.isArray(current)
      && current.some((interest) => interest.name.toLowerCase() === name.toLowerCase());
    if (duplicate) throw new HttpError(409, "That interest is already on the list.");
    const sortOrder = Array.isArray(current) ? current.length * 10 + 10 : 10;
    const saved = await supabaseRequest(config, `connect_interests?${query}`, {
      method: "POST",
      body: { name, is_active: true, sort_order: sortOrder },
      prefer: "return=representation"
    });
    sendJson(response, 201, saved && saved[0]);
    return true;
  }

  const interestMatch = pathname.match(/^\/api\/admin\/connect\/interests\/([^/]+)$/);
  if (interestMatch && request.method === "PATCH") {
    const interestId = validConnectUuid(interestMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (typeof body.is_active !== "boolean") {
      throw new HttpError(400, "Choose whether this interest is active.");
    }
    const query = new URLSearchParams({ id: `eq.${interestId}`, select: "id" });
    const updated = await supabaseRequest(config, `connect_interests?${query}`, {
      method: "PATCH",
      body: { is_active: body.is_active },
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Interest not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }

  const memberMatch = pathname.match(/^\/api\/admin\/connect\/members\/([^/]+)$/);
  if (memberMatch && request.method === "PATCH") {
    const userId = validConnectUuid(memberMatch[1]);
    const body = await readJsonBody(request, 4096);
    const allowedStatuses = ["approved", "rejected", "suspended"];
    if (!allowedStatuses.includes(body.status) || typeof body.age_verified !== "boolean") {
      throw new HttpError(400, "Choose a valid review outcome and adult-verification status.");
    }
    const memberQuery = new URLSearchParams({
      user_id: `eq.${userId}`,
      select: "user_id,member_type,date_of_birth"
    });
    const members = await supabaseRequest(config, `connect_members?${memberQuery}`);
    const member = members && members[0];
    if (!member) throw new HttpError(404, "Member not found.");
    if (body.status === "approved"
      && (!body.age_verified || !isAdultDateOfBirth(member.date_of_birth))) {
      throw new HttpError(409, "Verify that the member is at least 18 before approving the account.");
    }
    const ageVerified = body.status === "approved" || (body.status === "pending" && body.age_verified);
    const updateQuery = new URLSearchParams({ user_id: `eq.${userId}`, select: "user_id" });
    const updated = await supabaseRequest(config, `connect_members?${updateQuery}`, {
      method: "PATCH",
      body: {
        status: body.status,
        age_verified: ageVerified,
        reviewed_at: new Date().toISOString()
      },
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Member not found.");
    if (body.status !== "approved") {
      await supabaseRequest(config, `connect_profiles?user_id=eq.${userId}`, {
        method: "PATCH",
        body: { is_visible: false },
        prefer: "return=minimal"
      });
    }
    sendJson(response, 200, { updated: true });
    return true;
  }

  const profileMatch = pathname.match(/^\/api\/admin\/connect\/profiles\/([^/]+)$/);
  const visibilityMatch = pathname.match(/^\/api\/admin\/connect\/profiles\/([^/]+)\/visibility$/);
  if (visibilityMatch && request.method === "PATCH") {
    const userId = validConnectUuid(visibilityMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (typeof body.is_visible !== "boolean") {
      throw new HttpError(400, "Choose whether this sister profile should be visible.");
    }

    const memberQuery = new URLSearchParams({
      user_id: `eq.${userId}`,
      member_type: "eq.lady",
      select: "user_id,status,age_verified,date_of_birth",
      limit: "1"
    });
    const members = await supabaseRequest(config, `connect_members?${memberQuery}`);
    if (!members || !members.length) throw new HttpError(404, "Sister profile not found.");
    if (body.is_visible) {
      const member = members[0];
      if (member.status !== "approved" || member.age_verified !== true || !isAdultDateOfBirth(member.date_of_birth)) {
        throw new HttpError(409, "Only an approved, verified adult sister can have a visible profile.");
      }
      const profileQuery = new URLSearchParams({
        user_id: `eq.${userId}`,
        select: "moderation_status,consent_confirmed",
        limit: "1"
      });
      const profiles = await supabaseRequest(config, `connect_profiles?${profileQuery}`);
      if (!profiles || !profiles.length) throw new HttpError(404, "Sister profile not found.");
      if (profiles[0].moderation_status !== "approved" || profiles[0].consent_confirmed !== true) {
        throw new HttpError(409, "Approve the profile and confirm consent before making it visible.");
      }
    }

    const updated = await supabaseRequest(
      config,
      `connect_profiles?user_id=eq.${userId}&select=user_id`,
      {
        method: "PATCH",
        body: { is_visible: body.is_visible },
        prefer: "return=representation"
      }
    );
    if (!updated || !updated.length) throw new HttpError(404, "Sister profile not found.");
    sendJson(response, 200, { updated: true, is_visible: body.is_visible });
    return true;
  }

  if (profileMatch && request.method === "DELETE") {
    const userId = validConnectUuid(profileMatch[1]);
    const members = await supabaseRequest(
      config,
      `connect_members?user_id=eq.${userId}&member_type=eq.lady&select=user_id&limit=1`
    );
    if (!members || !members.length) throw new HttpError(404, "Sister profile not found.");
    const media = await supabaseRequest(
      config,
      `connect_media?user_id=eq.${userId}&select=object_path`
    );
    const objectPaths = (media || []).map((item) => item.object_path);
    if (objectPaths.some((path) => typeof path !== "string" || !path.startsWith(`${userId}/`))) {
      throw new HttpError(502, "The profile contains an invalid media path; the account was not deleted.");
    }

    await deleteConnectAuthUser(config, userId);
    let cleanupError = "";
    if (objectPaths.length) {
      try {
        await deleteStorageObjects(config, "ladies-connect-media", objectPaths);
      } catch (error) {
        cleanupError = error.message;
      }
    }
    sendJson(response, 200, { deleted: true, cleanupError });
    return true;
  }

  if (profileMatch && request.method === "PATCH") {
    const userId = validConnectUuid(profileMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (typeof body.is_featured !== "boolean"
      || typeof body.is_visible !== "boolean"
      || typeof body.consent_confirmed !== "boolean"
      || !["approved", "rejected"].includes(body.moderation_status)) {
      throw new HttpError(400, "Choose valid profile visibility and feature settings.");
    }
    if (body.moderation_status === "approved" && !body.consent_confirmed) {
      throw new HttpError(409, "Confirm that the lady consented to this profile before approving it.");
    }
    if (body.moderation_status !== "approved" && (body.is_visible || body.is_featured)) {
      throw new HttpError(409, "Approve the profile content before featuring it or making it visible.");
    }
    if (body.moderation_status === "approved" || body.is_visible || body.is_featured) {
      const memberQuery = new URLSearchParams({
        user_id: `eq.${userId}`,
        member_type: "eq.lady",
        status: "eq.approved",
        age_verified: "eq.true",
        select: "date_of_birth",
        limit: "1"
      });
      const members = await supabaseRequest(config, `connect_members?${memberQuery}`);
      if (!members || !members.length || !isAdultDateOfBirth(members[0].date_of_birth)) {
        throw new HttpError(409, "Only an approved, verified adult lady profile can be approved, featured or made visible.");
      }
    }
    const query = new URLSearchParams({ user_id: `eq.${userId}`, select: "user_id" });
    const updated = await supabaseRequest(config, `connect_profiles?${query}`, {
      method: "PATCH",
      body: {
        moderation_status: body.moderation_status,
        is_featured: body.is_featured,
        is_visible: body.moderation_status === "approved" && body.is_visible,
        consent_confirmed: body.consent_confirmed
      },
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Profile not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }

  if (pathname === "/api/admin/connect/reports" && request.method === "GET") {
    const query = new URLSearchParams({
      select: "id,reporter_id,reported_id,reason,details,status,created_at",
      status: "eq.open",
      order: "created_at.desc",
      limit: "100"
    });
    const reports = await supabaseRequest(config, `connect_reports?${query}`);
    sendJson(response, 200, reports || []);
    return true;
  }

  const reportMatch = pathname.match(/^\/api\/admin\/connect\/reports\/([^/]+)$/);
  if (reportMatch && request.method === "PATCH") {
    const reportId = validConnectUuid(reportMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (!["resolved", "dismissed"].includes(body.status)) {
      throw new HttpError(400, "Choose a valid report outcome.");
    }
    const query = new URLSearchParams({ id: `eq.${reportId}`, select: "id" });
    const updated = await supabaseRequest(config, `connect_reports?${query}`, {
      method: "PATCH",
      body: { status: body.status, reviewed_at: new Date().toISOString() },
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Report not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }

  const mediaMatch = pathname.match(/^\/api\/admin\/connect\/media\/([^/]+)$/);
  if (mediaMatch && request.method === "GET") {
    const mediaId = validConnectUuid(mediaMatch[1]);
    const query = new URLSearchParams({ id: `eq.${mediaId}`, select: "id,object_path,moderation_status", limit: "1" });
    const media = await supabaseRequest(config, `connect_media?${query}`);
    if (!media || !media.length) throw new HttpError(404, "Profile media not found.");
    sendJson(response, 200, {
      signed_url: await signedConnectMediaUrl(config, media[0].object_path),
      moderation_status: media[0].moderation_status
    });
    return true;
  }
  if (mediaMatch && request.method === "PATCH") {
    const mediaId = validConnectUuid(mediaMatch[1]);
    const body = await readJsonBody(request, 4096);
    if (!["approved", "rejected"].includes(body.moderation_status)) {
      throw new HttpError(400, "Choose whether to approve or reject the media.");
    }
    const query = new URLSearchParams({ id: `eq.${mediaId}`, select: "id" });
    const updated = await supabaseRequest(config, `connect_media?${query}`, {
      method: "PATCH",
      body: {
        moderation_status: body.moderation_status,
        reviewed_at: new Date().toISOString()
      },
      prefer: "return=representation"
    });
    if (!updated || !updated.length) throw new HttpError(404, "Profile media not found.");
    sendJson(response, 200, { updated: true });
    return true;
  }
  return false;
}

function getPaymentConfig() {
  const adminConfig = getAdminConfig();
  const paystackSecretKey = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  return {
    ...adminConfig,
    paystackSecretKey,
    paymentsConfigured: adminConfig.configured
      && /^sk_(test|live)_[A-Za-z0-9]+$/.test(paystackSecretKey)
  };
}

async function paystackRequest(config, resource, options = {}) {
  let response;
  try {
    response = await fetch(`https://api.paystack.co/${resource}`, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${config.paystackSecretKey}`,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new HttpError(502, "Could not reach Paystack. Please try again.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(502, "Paystack returned an invalid response.");
  }
  if (!response.ok || result.status !== true || !result.data) {
    console.error(`Paystack request failed (${response.status}).`);
    throw new HttpError(502, "Paystack could not process the request. Please try again.");
  }
  return result.data;
}

async function getEventPackage(config, eventSlug, packageSlug, options = {}) {
  const eventQuery = new URLSearchParams({
    slug: `eq.${eventSlug}`,
    select: "id,slug,title",
    limit: "1"
  });
  if (options.requirePublished !== false) eventQuery.set("is_published", "eq.true");
  const events = await supabaseRequest(config, `events?${eventQuery}`);
  if (!events || !events.length) throw new HttpError(404, "This event is not available for booking.");
  const event = events[0];

  const packageQuery = new URLSearchParams({
    event_id: `eq.${event.id}`,
    slug: `eq.${packageSlug}`,
    is_active: "eq.true",
    select: "id,event_id,slug,name,price,booking_url",
    limit: "1"
  });
  const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
  if (!packages || !packages.length) throw new HttpError(404, "This package is not available.");
  const item = packages[0];
  if (!Number.isSafeInteger(item.price) || item.price < 1
    || !Number.isSafeInteger(item.price * 100)) {
    throw new HttpError(500, "This package has an invalid payment amount.");
  }
  return { event, item };
}

function requireTicketStaffSession(request) {
  const session = getTicketStaffSession(request);
  if (!session) throw new HttpError(401, "Enter the staff access code to continue.");
  return session;
}

async function createTicketResult(event, item, ticket, origin) {
  const ticketUrl = new URL("/ticket", origin);
  ticketUrl.searchParams.set("ticket", ticket.ticket_token);
  return {
    verified: true,
    event_title: event.title,
    package_name: item.name,
    amount: ticket.amount,
    payment_method: ticket.payment_method,
    ticket_status: ticket.status,
    ticket_code: ticket.ticket_token,
    qr_code: ticket.status === "paid" ? await QRCode.toDataURL(ticketUrl.href, {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 360
    }) : null
  };
}

async function releaseTicketPaymentReservation(config, ticket) {
  await supabaseRequest(config, "rpc/event_ticket_release_option", {
    method: "POST",
    body: { p_ticket_token: ticket.ticket_token }
  });
}

async function redeemEventTicket(config, ticketToken) {
  const ticketQuery = new URLSearchParams({
    ticket_token: `eq.${ticketToken}`,
    select: "id,event_id,package_id,status,amount,payment_method",
    limit: "1"
  });
  const tickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
  const ticket = tickets && tickets[0];
  if (!ticket) throw new HttpError(404, "Ticket not found.");
  if (ticket.status !== "paid") {
    throw new HttpError(
      409,
      ticket.status === "used" ? "This ticket has already been scanned." : "This ticket has not been paid."
    );
  }

  const eventQuery = new URLSearchParams({
    id: `eq.${ticket.event_id}`,
    select: "title",
    limit: "1"
  });
  const events = await supabaseRequest(config, `events?${eventQuery}`);
  const packageQuery = new URLSearchParams({
    id: `eq.${ticket.package_id}`,
    select: "name",
    limit: "1"
  });
  const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
  if (!events || !events.length || !packages || !packages.length) {
    throw new HttpError(502, "Could not load ticket details. Please scan again.");
  }

  const redeemQuery = new URLSearchParams({
    id: `eq.${ticket.id}`,
    status: "eq.paid",
    select: "id"
  });
  const redeemed = await supabaseRequest(config, `event_tickets?${redeemQuery}`, {
    method: "PATCH",
    body: { status: "used", redeemed_at: new Date().toISOString() },
    prefer: "return=representation"
  });
  if (!redeemed || !redeemed.length) {
    throw new HttpError(409, "This ticket has already been scanned.");
  }
  return {
    redeemed: true,
    event_title: events[0].title,
    package_name: packages[0].name,
    amount: ticket.amount,
    payment_method: ticket.payment_method
  };
}

function paymentMetadata(transaction) {
  if (transaction.metadata && typeof transaction.metadata === "object") {
    return transaction.metadata;
  }
  if (typeof transaction.metadata === "string") {
    try {
      const metadata = JSON.parse(transaction.metadata);
      return metadata && typeof metadata === "object" ? metadata : null;
    } catch {
      return null;
    }
  }
  return null;
}

async function handlePaymentApi(request, response, requestUrl) {
  const { pathname } = requestUrl;
  if (pathname !== "/api/payments/initialize" && pathname !== "/api/payments/verify") {
    throw new HttpError(404, "Payment endpoint not found.");
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    throw new HttpError(405, "Method not allowed.");
  }
  if (!isSameOrigin(request)) throw new HttpError(403, "This payment request was rejected.");

  const config = getPaymentConfig();
  if (!config.paymentsConfigured) {
    throw new HttpError(
      503,
      "Paystack checkout is not configured. Add PAYSTACK_SECRET_KEY to the Railway service variables."
    );
  }

  if (pathname === "/api/payments/initialize") {
    const body = await readJsonBody(request, 8192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Booking details are invalid.");
    }

    const eventSlug = typeof body.event_slug === "string" ? body.event_slug : "";
    const packageSlug = typeof body.package_slug === "string" ? body.package_slug : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const staffSale = body.staff_sale === true;
    if ((!staffSale && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(eventSlug)
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageSlug)))
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new HttpError(400, "Enter a valid email address and choose an available package.");
    }

    let event;
    let item;
    let ticketToken;
    let precreatedTicket = null;
    if (staffSale) {
      requireTicketStaffSession(request);
      ticketToken = typeof body.ticket_token === "string" ? body.ticket_token.trim() : "";
      if (!/^[A-Za-z0-9_-]{43}$/.test(ticketToken)) {
        throw new HttpError(400, "Scan a valid pre-generated ticket QR code.");
      }
      const ticketQuery = new URLSearchParams({
        ticket_token: `eq.${ticketToken}`,
        status: "eq.pending",
        select: "id,event_id,package_id,payment_reference,ticket_token,amount,payment_method",
        limit: "1"
      });
      const existingTickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
      precreatedTicket = existingTickets && existingTickets[0];
      if (!precreatedTicket) throw new HttpError(409, "This ticket is not available for sale.");
      if (precreatedTicket.payment_method) {
        throw new HttpError(409, "A Paystack checkout has already been started for this ticket.");
      }
      const eventQuery = new URLSearchParams({
        id: `eq.${precreatedTicket.event_id}`,
        is_published: "eq.true",
        select: "id,slug,title",
        limit: "1"
      });
      const events = await supabaseRequest(config, `events?${eventQuery}`);
      event = events && events[0];
      const packageQuery = new URLSearchParams({
        id: `eq.${precreatedTicket.package_id}`,
        event_id: `eq.${precreatedTicket.event_id}`,
        is_active: "eq.true",
        select: "id,event_id,slug,name,price",
        limit: "1"
      });
      const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
      item = packages && packages[0];
      if (!event || !item) throw new HttpError(404, "This ticket package is no longer available.");
      if (!Number.isSafeInteger(precreatedTicket.amount) || precreatedTicket.amount < 1) {
        throw new HttpError(500, "This ticket has an invalid payment amount.");
      }

      const reserved = await supabaseRequest(config, "rpc/event_ticket_reserve_option", {
        method: "POST",
        body: {
          p_ticket_token: ticketToken,
          p_buyer_email: email
        }
      });
      if (!reserved || !reserved.length) {
        throw new HttpError(409, "This ticket or another package QR on it has already been selected.");
      }
      precreatedTicket = reserved[0];
    } else {
      const result = await getEventPackage(config, eventSlug, packageSlug);
      event = result.event;
      item = result.item;
      if (item.booking_url) {
        throw new HttpError(409, "This package must be booked through its external booking link.");
      }
      ticketToken = crypto.randomBytes(32).toString("base64url");
    }

    const origin = new URL(request.headers.origin);
    const callbackUrl = new URL(staffSale ? "/ticket?sale=1" : "/ticket.html", origin);
    if (staffSale) callbackUrl.searchParams.set("ticket", ticketToken);
    let checkout;
    try {
      checkout = await paystackRequest(config, "transaction/initialize", {
        method: "POST",
        body: {
          email,
          amount: String((staffSale ? precreatedTicket.amount : item.price) * 100),
          currency: "NGN",
          callback_url: callbackUrl.href,
          metadata: {
            event_id: event.id,
            event_slug: event.slug,
            package_id: item.id,
            package_slug: item.slug,
            ticket_token: ticketToken
          }
        }
      });
    } catch (error) {
      if (staffSale) await releaseTicketPaymentReservation(config, precreatedTicket);
      throw error;
    }

    let authorizationUrl;
    try {
      authorizationUrl = new URL(checkout.authorization_url);
    } catch {
      if (staffSale) await releaseTicketPaymentReservation(config, precreatedTicket);
      throw new HttpError(502, "Paystack did not return a valid checkout link.");
    }
    if (authorizationUrl.protocol !== "https:" || authorizationUrl.hostname !== "checkout.paystack.com") {
      if (staffSale) await releaseTicketPaymentReservation(config, precreatedTicket);
      throw new HttpError(502, "Paystack did not return a valid checkout link.");
    }
    if (typeof checkout.reference !== "string"
      || !/^[A-Za-z0-9._=-]{1,100}$/.test(checkout.reference)) {
      if (staffSale) await releaseTicketPaymentReservation(config, precreatedTicket);
      throw new HttpError(502, "Paystack did not return a valid payment reference.");
    }

    if (staffSale) {
      const updateQuery = new URLSearchParams({
        id: `eq.${precreatedTicket.id}`,
        status: "eq.pending",
        payment_reference: `eq.${precreatedTicket.payment_reference}`,
        select: "id"
      });
      const updated = await supabaseRequest(config, `event_tickets?${updateQuery}`, {
        method: "PATCH",
        body: {
          payment_reference: checkout.reference,
          checkout_url: authorizationUrl.href
        },
        prefer: "return=representation"
      });
      if (!updated || !updated.length) {
        await releaseTicketPaymentReservation(config, precreatedTicket);
        throw new HttpError(409, "Could not assign the Paystack payment to this ticket. Do not retry the payment.");
      }
    } else {
      const ticketQuery = new URLSearchParams({ select: "id" });
      const tickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`, {
        method: "POST",
        body: {
          event_id: event.id,
          package_id: item.id,
          payment_reference: checkout.reference,
          ticket_token: ticketToken,
          buyer_email: email,
          amount: item.price,
          currency: "NGN",
          status: "pending",
          payment_method: "paystack"
        },
        prefer: "return=representation"
      });
      if (!tickets || !tickets.length) {
        throw new HttpError(502, "Could not save your ticket reservation. Please retry checkout.");
      }
    }
    sendJson(response, 200, { authorization_url: authorizationUrl.href });
    return;
  }

  const body = await readJsonBody(request, 4096);
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (!/^[A-Za-z0-9._=-]{1,100}$/.test(reference)) {
    throw new HttpError(400, "A valid Paystack payment reference is required.");
  }

  const transaction = await paystackRequest(
    config,
    `transaction/verify/${encodeURIComponent(reference)}`
  );
  if (transaction.status !== "success") {
    sendJson(response, 200, { verified: false });
    return;
  }

  const metadata = paymentMetadata(transaction);
  if (!metadata || !/^[0-9a-f-]{36}$/i.test(metadata.event_id || "")
    || !/^[0-9a-f-]{36}$/i.test(metadata.package_id || "")
    || !/^[A-Za-z0-9_-]{43}$/.test(metadata.ticket_token || "")) {
    throw new HttpError(409, "This payment could not be matched to a booking.");
  }

  const eventQuery = new URLSearchParams({
    id: `eq.${metadata.event_id}`,
    select: "id,slug,title",
    limit: "1"
  });
  const events = await supabaseRequest(config, `events?${eventQuery}`);
  const event = events && events[0];
  const packageQuery = new URLSearchParams({
    id: `eq.${metadata.package_id}`,
    event_id: `eq.${metadata.event_id}`,
    select: "id,slug,name,price",
    limit: "1"
  });
  const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
  const item = packages && packages[0];
  if (!event || !item
    || transaction.reference !== reference
    || transaction.currency !== "NGN") {
    throw new HttpError(409, "The payment details do not match this booking.");
  }

  const ticketQuery = new URLSearchParams({
    payment_reference: `eq.${reference}`,
    select: "id,event_id,package_id,payment_reference,ticket_token,buyer_email,amount,status,payment_method",
    limit: "1"
  });
  const tickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
  const ticket = tickets && tickets[0];
  if (!ticket
    || ticket.event_id !== event.id
    || ticket.package_id !== item.id
    || ticket.ticket_token !== metadata.ticket_token
    || transaction.amount !== ticket.amount * 100) {
    throw new HttpError(409, "A matching ticket reservation could not be found.");
  }

  if (ticket.status === "pending") {
    const updatedTickets = await supabaseRequest(config, "rpc/event_ticket_confirm_sale", {
      method: "POST",
      body: {
        p_ticket_token: ticket.ticket_token,
        p_payment_method: "paystack",
        p_payment_reference: reference,
        p_buyer_email: ticket.buyer_email
      }
    });
    if (updatedTickets && updatedTickets.length) ticket.status = "paid";
    else {
      const currentTickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
      ticket.status = currentTickets && currentTickets[0] ? currentTickets[0].status : "pending";
    }
  }
  if (!["paid", "used"].includes(ticket.status)) {
    throw new HttpError(409, "The paid ticket could not be recorded. Please contact the event organizer.");
  }

  sendJson(response, 200, await createTicketResult(
    event,
    item,
    ticket,
    new URL(request.headers.origin)
  ));
}

async function handleStaffTicketApi(request, response, requestUrl) {
  const { pathname, searchParams } = requestUrl;
  if (!pathname.startsWith("/api/tickets/staff/")) {
    throw new HttpError(404, "Ticket staff endpoint not found.");
  }

  if (pathname === "/api/tickets/staff/session" && request.method === "GET") {
    sendJson(response, 200, { authenticated: Boolean(getTicketStaffSession(request)) });
    return;
  }
  if (request.method !== "GET" && !isSameOrigin(request)) {
    throw new HttpError(403, "This ticket staff request was rejected.");
  }

  const config = getAdminConfig();
  if (!config.configured) throw new HttpError(503, "Ticket service is not configured.");

  if (pathname === "/api/tickets/staff/login" && request.method === "POST") {
    const { key, state } = getTicketStaffLoginAttemptState(request);
    if (state.count >= maxLoginAttempts) {
      const retryAfter = Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000));
      throw new HttpError(429, `Too many sign-in attempts. Try again in ${retryAfter} seconds.`);
    }

    const body = await readJsonBody(request, 4096);
    const code = typeof body.code === "string"
      ? body.code.replace(/[\s-]/g, "").toUpperCase()
      : "";
    if (!/^[0-9A-F]{18}$/.test(code)) {
      state.count += 1;
      throw new HttpError(401, "Invalid staff access code.");
    }
    const settingsQuery = new URLSearchParams({
      id: "eq.1",
      select: "staff_access_code_hash",
      limit: "1"
    });
    const settings = await supabaseRequest(config, `event_ticket_settings?${settingsQuery}`);
    const storedHash = settings && settings[0] && settings[0].staff_access_code_hash;
    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    if (!storedHash || !timingSafeEqualStrings(codeHash, storedHash)) {
      state.count += 1;
      throw new HttpError(401, "Invalid staff access code.");
    }

    ticketStaffLoginAttempts.delete(key);
    const now = Date.now();
    for (const [token, session] of ticketStaffSessions) {
      if (session.expiresAt <= now) ticketStaffSessions.delete(token);
    }
    const token = crypto.randomBytes(32).toString("base64url");
    ticketStaffSessions.set(token, { expiresAt: now + ticketStaffSessionLifetimeMs });
    setTicketStaffSessionCookie(
      request,
      response,
      token,
      Math.floor(ticketStaffSessionLifetimeMs / 1000)
    );
    sendJson(response, 200, { authenticated: true });
    return;
  }

  if (pathname === "/api/tickets/staff/logout" && request.method === "POST") {
    const session = getTicketStaffSession(request);
    if (session) ticketStaffSessions.delete(session.token);
    setTicketStaffSessionCookie(request, response, "", 0);
    sendJson(response, 200, { authenticated: false });
    return;
  }

  requireTicketStaffSession(request);
  if (pathname === "/api/tickets/staff/package" && request.method === "GET") {
    const eventSlug = searchParams.get("event") || "";
    const packageSlug = searchParams.get("package") || "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(eventSlug)
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageSlug)) {
      throw new HttpError(400, "Choose a valid event package.");
    }
    const { event, item } = await getEventPackage(config, eventSlug, packageSlug);
    sendJson(response, 200, {
      event_title: event.title,
      event_slug: event.slug,
      package_name: item.name,
      package_slug: item.slug,
      amount: item.price
    });
    return;
  }

  if (pathname === "/api/tickets/staff/ticket" && request.method === "GET") {
    const ticketToken = searchParams.get("token") || "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticketToken)) {
      throw new HttpError(400, "Scan a valid pre-generated ticket QR code.");
    }
    const ticketQuery = new URLSearchParams({
      ticket_token: `eq.${ticketToken}`,
      select: "id,event_id,package_id,ticket_token,amount,status,payment_method,checkout_url",
      limit: "1"
    });
    const tickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
    const ticket = tickets && tickets[0];
    if (!ticket) throw new HttpError(404, "Ticket not found.");
    if (ticket.status === "void") {
      throw new HttpError(409, "Another package was selected for this ticket. This QR is no longer valid.");
    }
    const eventQuery = new URLSearchParams({
      id: `eq.${ticket.event_id}`,
      select: "id,title",
      limit: "1"
    });
    const packageQuery = new URLSearchParams({
      id: `eq.${ticket.package_id}`,
      select: "id,name",
      limit: "1"
    });
    const events = await supabaseRequest(config, `events?${eventQuery}`);
    const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
    if (!events || !events.length || !packages || !packages.length) {
      throw new HttpError(502, "Could not load ticket details.");
    }
    const ticketResult = await createTicketResult(
      events[0],
      packages[0],
      ticket,
      getRequestOrigin(request)
    );
    sendJson(response, 200, {
      ...ticketResult,
      status: ticket.status,
      checkout_url: ticket.checkout_url
    });
    return;
  }

  const manualPaymentMethod = pathname === "/api/tickets/staff/cash"
    ? "cash"
    : pathname === "/api/tickets/staff/bank-transfer"
      ? "bank_transfer"
      : null;
  if (manualPaymentMethod && request.method === "POST") {
    const body = await readJsonBody(request, 4096);
    const ticketToken = typeof body.ticket_token === "string" ? body.ticket_token.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticketToken)) {
      throw new HttpError(400, "Scan a valid pre-generated ticket QR code.");
    }
    const ticketQuery = new URLSearchParams({
      ticket_token: `eq.${ticketToken}`,
      status: "eq.pending",
      select: "id,event_id,package_id,payment_reference,ticket_token,amount,payment_method",
      limit: "1"
    });
    const tickets = await supabaseRequest(config, `event_tickets?${ticketQuery}`);
    const ticket = tickets && tickets[0];
    if (!ticket || ticket.payment_method) {
      throw new HttpError(409, "This ticket is no longer available for a manual payment sale.");
    }
    const eventQuery = new URLSearchParams({
      id: `eq.${ticket.event_id}`,
      is_published: "eq.true",
      select: "id,slug,title",
      limit: "1"
    });
    const packageQuery = new URLSearchParams({
      id: `eq.${ticket.package_id}`,
      event_id: `eq.${ticket.event_id}`,
      is_active: "eq.true",
      select: "id,slug,name,price",
      limit: "1"
    });
    const events = await supabaseRequest(config, `events?${eventQuery}`);
    const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
    const event = events && events[0];
    const item = packages && packages[0];
    if (!event || !item) throw new HttpError(404, "This ticket package is no longer available.");
    const paidTickets = await supabaseRequest(config, "rpc/event_ticket_confirm_sale", {
      method: "POST",
      body: {
        p_ticket_token: ticketToken,
        p_payment_method: manualPaymentMethod
      }
    });
    if (!paidTickets || !paidTickets.length) {
      throw new HttpError(409, "This ticket has already been assigned to a sale.");
    }
    ticket.status = "paid";
    ticket.payment_method = manualPaymentMethod;
    sendJson(response, 200, await createTicketResult(
      event,
      item,
      ticket,
      new URL(request.headers.origin)
    ));
    return;
  }

  if (pathname === "/api/tickets/staff/redeem" && request.method === "POST") {
    const body = await readJsonBody(request, 4096);
    const ticketToken = typeof body.ticket_token === "string" ? body.ticket_token.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticketToken)) {
      throw new HttpError(400, "Scan a valid event ticket QR code.");
    }
    sendJson(response, 200, await redeemEventTicket(config, ticketToken));
    return;
  }

  throw new HttpError(404, "Ticket staff endpoint not found.");
}

async function handleAdminApi(request, response, requestUrl) {
  const { pathname, searchParams } = requestUrl;

  if (pathname === "/api/admin/session" && request.method === "GET") {
    const config = getAdminConfig();
    sendJson(response, 200, {
      configured: config.configured,
      authenticated: config.configured && Boolean(getSession(request))
    });
    return;
  }

  if (pathname === "/api/admin/login" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This sign-in request was rejected.");
    const config = getAdminConfig();
    if (!config.configured) throw new HttpError(503, "Admin login is not configured in Railway.");

    const { key, state } = getLoginAttemptState(request);
    if (state.count >= maxLoginAttempts) {
      const retryAfter = Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000));
      throw new HttpError(429, `Too many sign-in attempts. Try again in ${retryAfter} seconds.`);
    }

    const body = await readJsonBody(request, 4096);
    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";
    const usernameMatches = timingSafeEqualStrings(username, config.username);
    const passwordMatches = timingSafeEqualStrings(password, config.password);
    const validLogin = usernameMatches && passwordMatches;
    if (!validLogin) {
      state.count += 1;
      throw new HttpError(401, "Invalid username or password.");
    }

    loginAttempts.delete(key);
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (session.expiresAt <= now) sessions.delete(token);
    }
    const token = crypto.randomBytes(32).toString("base64url");
    sessions.set(token, { expiresAt: now + sessionLifetimeMs });
    setSessionCookie(request, response, token, Math.floor(sessionLifetimeMs / 1000));
    sendJson(response, 200, { authenticated: true });
    return;
  }

  if (pathname === "/api/admin/logout" && request.method === "POST") {
    if (!isSameOrigin(request)) throw new HttpError(403, "This sign-out request was rejected.");
    const session = getSession(request);
    if (session) sessions.delete(session.token);
    setSessionCookie(request, response, "", 0);
    sendJson(response, 200, { authenticated: false });
    return;
  }

  const session = getSession(request);
  if (!session) throw new HttpError(401, "Please sign in to manage site content.");
  if (request.method !== "GET" && !isSameOrigin(request)) {
    throw new HttpError(403, "This content update was rejected.");
  }
  const config = getAdminConfig();
  if (!config.configured) throw new HttpError(503, "Admin service is not configured in Railway.");

  if (pathname.startsWith("/api/admin/connect/")) {
    const handled = await handleConnectAdminApi(pathname, request, response, config);
    if (handled) return;
  }

  if (pathname === "/api/admin/tickets/summary" && request.method === "GET") {
    const [events, packages, ticketRows] = await Promise.all([
      supabaseRequest(config, "events?select=id,title"),
      supabaseRequest(config, "event_packages?select=id,event_id,name,booking_url"),
      getAllTicketRowsForSummary(config)
    ]);
    const eventTitles = new Map((events || []).map((event) => [event.id, event.title]));
    const rows = (packages || []).map((item) => ({
      event_id: item.event_id,
      event_title: eventTitles.get(item.event_id),
      package_id: item.id,
      package_name: item.name,
      external_booking: Boolean(item.booking_url),
      sold: 0,
      unsold: 0
    }));
    if (rows.some((row) => typeof row.event_title !== "string" || typeof row.package_name !== "string")) {
      throw new HttpError(502, "Could not load event package details for the ticket summary.");
    }
    const packageRows = new Map(rows.map((row) => [row.package_id, row]));
    const ticketGroups = new Map();
    for (const ticket of ticketRows) {
      const groupKey = ticket.ticket_group_id || ticket.id;
      if (!ticketGroups.has(groupKey)) ticketGroups.set(groupKey, []);
      ticketGroups.get(groupKey).push(ticket);
    }
    let totalSold = 0;
    let totalUnsold = 0;
    for (const group of ticketGroups.values()) {
      const soldTicket = group.find((ticket) => ticket.status === "paid" || ticket.status === "used");
      if (soldTicket) {
        totalSold += 1;
        const row = packageRows.get(soldTicket.package_id);
        if (row && row.event_id === soldTicket.event_id) row.sold += 1;
        continue;
      }
      if (!group.some((ticket) => ticket.status === "pending")) continue;
      totalUnsold += 1;
      for (const packageId of new Set(group.map((ticket) => ticket.package_id))) {
        const row = packageRows.get(packageId);
        if (row && row.event_id === group[0].event_id) row.unsold += 1;
      }
    }
    rows.sort((a, b) => a.event_title.localeCompare(b.event_title)
      || a.package_name.localeCompare(b.package_name));
    sendJson(response, 200, {
      total_sold: totalSold,
      total_unsold: totalUnsold,
      rows
    });
    return;
  }

  if (pathname === "/api/admin/tickets/staff-code" && request.method === "GET") {
    const settingsQuery = new URLSearchParams({
      id: "eq.1",
      select: "staff_access_code_hash,updated_at",
      limit: "1"
    });
    const settings = await supabaseRequest(config, `event_ticket_settings?${settingsQuery}`);
    sendJson(response, 200, {
      configured: Boolean(settings && settings[0] && settings[0].staff_access_code_hash),
      updated_at: settings && settings[0] ? settings[0].updated_at : null
    });
    return;
  }

  if (pathname === "/api/admin/tickets/staff-code" && request.method === "POST") {
    const code = crypto.randomBytes(9).toString("hex").toUpperCase();
    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    const settingsQuery = new URLSearchParams({ id: "eq.1", select: "id" });
    const settings = await supabaseRequest(config, `event_ticket_settings?${settingsQuery}`, {
      method: "PATCH",
      body: {
        staff_access_code_hash: codeHash,
        updated_at: new Date().toISOString()
      },
      prefer: "return=representation"
    });
    if (!settings || !settings.length) {
      throw new HttpError(503, "Run the latest event ticket migration before generating a staff code.");
    }
    ticketStaffSessions.clear();
    sendJson(response, 200, {
      code: `${code.slice(0, 6)}-${code.slice(6, 12)}-${code.slice(12)}`,
      updated_at: settings[0].updated_at
    });
    return;
  }

  if (pathname === "/api/admin/tickets/event-qr" && request.method === "POST") {
    const body = await readJsonBody(request, 4096);
    const eventSlug = typeof body.event_slug === "string" ? body.event_slug : "";
    const quantity = body.quantity;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(eventSlug)
      || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new HttpError(400, "Choose a valid event and ticket quantity.");
    }
    const eventQuery = new URLSearchParams({
      slug: `eq.${eventSlug}`,
      select: "id,slug,title",
      limit: "1"
    });
    const events = await supabaseRequest(config, `events?${eventQuery}`);
    const event = events && events[0];
    if (!event) throw new HttpError(404, "Event not found.");
    const packageQuery = new URLSearchParams({
      event_id: `eq.${event.id}`,
      is_active: "eq.true",
      select: "id,slug,name,price,booking_url",
      order: "sort_order.asc"
    });
    const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
    if (!packages || packages.length < 2) {
      throw new HttpError(400, "Add at least two active packages, such as Standard and Premium, before generating package QR tickets.");
    }
    if (packages.some((item) => !Number.isSafeInteger(item.price) || item.price < 1
      || !Number.isSafeInteger(item.price * 100))) {
      throw new HttpError(500, "An event package has an invalid payment amount.");
    }
    for (const item of packages) {
      if (item.booking_url) {
        let bookingUrl;
        try {
          bookingUrl = new URL(item.booking_url);
        } catch {
          throw new HttpError(500, `The ${item.name} package has an invalid booking URL.`);
        }
        if (bookingUrl.protocol !== "https:") {
          throw new HttpError(500, `The ${item.name} package booking URL must use HTTPS.`);
        }
      }
    }
    const origin = new URL(request.headers.origin);
    const localPackages = packages.filter((item) => !item.booking_url);
    const groupedTickets = Array.from({ length: quantity }, () => ({
      groupId: localPackages.length > 1 ? crypto.randomUUID() : null,
      options: localPackages.map((item) => ({
        event_id: event.id,
        package_id: item.id,
        payment_reference: `BATCH-${crypto.randomUUID()}`,
        ticket_token: crypto.randomBytes(32).toString("base64url"),
        ticket_group_id: null,
        buyer_email: null,
        amount: item.price,
        currency: "NGN",
        status: "pending",
        payment_method: null,
        item
      }))
    }));
    for (const group of groupedTickets) {
      for (const ticket of group.options) ticket.ticket_group_id = group.groupId;
    }
    const tickets = groupedTickets.flatMap((group) => group.options);
    const ticketQrCodes = await Promise.all(groupedTickets.map(async (group, index) => ({
      number: index + 1,
      ticket_group_id: group.groupId,
      options: await Promise.all(packages.map(async (item) => {
        if (item.booking_url) {
          const bookingRedirectUrl = new URL("/ticket/booking", origin);
          bookingRedirectUrl.searchParams.set("event", event.slug);
          bookingRedirectUrl.searchParams.set("package", item.slug);
          return {
            package_name: item.name,
            package_slug: item.slug,
            amount: item.price,
            booking_url: item.booking_url,
            qr_code: await QRCode.toDataURL(bookingRedirectUrl.href, {
              errorCorrectionLevel: "H",
              margin: 2,
              width: 240
            })
          };
        }
        const ticket = group.options.find((option) => option.package_id === item.id);
        const ticketUrl = new URL("/ticket", origin);
        ticketUrl.searchParams.set("ticket", ticket.ticket_token);
        return {
          package_name: item.name,
          package_slug: item.slug,
          amount: ticket.amount,
          booking_url: null,
          ticket_code: ticket.ticket_token,
          qr_code: await QRCode.toDataURL(ticketUrl.href, {
            errorCorrectionLevel: "H",
            margin: 2,
            width: 240
          })
        };
      }))
    })));
    for (const ticket of tickets) delete ticket.item;
    const savedTickets = tickets.length
      ? await supabaseRequest(
        config,
        "event_tickets?select=id",
        {
          method: "POST",
          body: tickets,
          prefer: "return=representation"
        }
      )
      : [];
    if (!savedTickets || savedTickets.length !== tickets.length) {
      throw new HttpError(502, "Could not save the complete ticket QR batch.");
    }
    sendJson(response, 200, {
      event_slug: event.slug,
      event_title: event.title,
      tickets: ticketQrCodes
    });
    return;
  }

  if (pathname === "/api/admin/tickets/redeem" && request.method === "POST") {
    const body = await readJsonBody(request, 4096);
    const ticketToken = typeof body.ticket_token === "string" ? body.ticket_token.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticketToken)) {
      throw new HttpError(400, "Scan a valid event ticket QR code.");
    }

    sendJson(response, 200, await redeemEventTicket(config, ticketToken));
    return;
  }

  if (pathname === "/api/admin/events" && request.method === "GET") {
    const query = new URLSearchParams({
      select: "*",
      order: "sort_order.asc,created_at.asc"
    });
    const events = await supabaseRequest(config, `events?${query}`);
    sendJson(response, 200, events || []);
    return;
  }

  const eventMatch = pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
  if (eventMatch && request.method === "GET") {
    const eventId = validateUuid(eventMatch[1]);
    const eventQuery = new URLSearchParams({ id: `eq.${eventId}`, select: "*", limit: "1" });
    const events = await supabaseRequest(config, `events?${eventQuery}`);
    if (!events || !events.length) throw new HttpError(404, "Event not found.");
    const packageQuery = new URLSearchParams({
      event_id: `eq.${eventId}`,
      is_active: "eq.true",
      select: "*",
      order: "sort_order.asc"
    });
    const packages = await supabaseRequest(config, `event_packages?${packageQuery}`);
    sendJson(response, 200, { event: events[0], packages: packages || [] });
    return;
  }

  if (pathname === "/api/admin/events" && request.method === "POST") {
    const input = validateEventInput(await readJsonBody(request));
    const eventQuery = new URLSearchParams({ select: "*" });
    if (input.id) eventQuery.set("id", `eq.${input.id}`);
    const savedEvents = await supabaseRequest(
      config,
      `events?${eventQuery}`,
      {
        method: input.id ? "PATCH" : "POST",
        body: input.event,
        prefer: "return=representation"
      }
    );
    if (!savedEvents || !savedEvents.length) throw new HttpError(404, "Event not found.");
    const savedEvent = savedEvents[0];

    if (input.packages.length) {
      const packageRows = input.packages.map((item) => ({
        ...item,
        event_id: savedEvent.id,
        is_active: true
      }));
      const upsertQuery = new URLSearchParams({ on_conflict: "event_id,slug" });
      await supabaseRequest(config, `event_packages?${upsertQuery}`, {
        method: "POST",
        body: packageRows,
        prefer: "resolution=merge-duplicates,return=minimal"
      });
    }
    const obsoletePackages = new URLSearchParams({ event_id: `eq.${savedEvent.id}` });
    if (input.packages.length) {
      obsoletePackages.set(
        "slug",
        `not.in.(${input.packages.map((item) => item.slug).join(",")})`
      );
    }
    await supabaseRequest(config, `event_packages?${obsoletePackages}`, {
      method: "PATCH",
      body: { is_active: false },
      prefer: "return=minimal"
    });
    sendJson(response, 200, { event: savedEvent });
    return;
  }

  if (pathname === "/api/admin/gallery" && request.method === "GET") {
    const query = new URLSearchParams({
      select: "*",
      order: "sort_order.asc,created_at.desc"
    });
    const images = await supabaseRequest(config, `gallery_images?${query}`);
    sendJson(response, 200, images || []);
    return;
  }

  if (pathname === "/api/admin/gallery" && request.method === "POST") {
    const body = await readJsonBody(request);
    const caption = typeof body.caption === "string" ? body.caption.trim() : "";
    const altText = typeof body.alt_text === "string" ? body.alt_text.trim() : "";
    const imagePath = typeof body.image_path === "string" ? body.image_path : "";
    if (!caption || caption.length > 160 || !altText || altText.length > 240) {
      throw new HttpError(400, "Enter a caption and accessibility description.");
    }
    if (!/^gallery\/[a-f0-9-]+\.(jpg|png|webp|gif)$/i.test(imagePath)
      || body.image_url !== storagePublicUrl(config, imagePath)) {
      throw new HttpError(400, "Upload a valid gallery image before saving.");
    }
    if (body.event_id && !/^[0-9a-f-]{36}$/i.test(body.event_id)) {
      throw new HttpError(400, "Choose a valid event.");
    }
    if (body.event_id) {
      const eventQuery = new URLSearchParams({ id: `eq.${body.event_id}`, select: "id", limit: "1" });
      const events = await supabaseRequest(config, `events?${eventQuery}`);
      if (!events || !events.length) throw new HttpError(400, "Choose a valid event.");

      const photoQuery = new URLSearchParams({
        event_id: `eq.${body.event_id}`,
        select: "id",
        limit: "5"
      });
      const eventPhotos = await supabaseRequest(config, `gallery_images?${photoQuery}`);
      if (eventPhotos && eventPhotos.length >= 5) {
        throw new HttpError(409, "An event can have no more than five slideshow photos.");
      }
    }
    if (!validSortOrder(body.sort_order) || typeof body.is_published !== "boolean") {
      throw new HttpError(400, "Gallery visibility or display order is invalid.");
    }
    const query = new URLSearchParams({ select: "*" });
    const rows = await supabaseRequest(config, `gallery_images?${query}`, {
      method: "POST",
      body: {
        caption,
        alt_text: altText,
        event_id: body.event_id || null,
        sort_order: body.sort_order,
        is_published: body.is_published,
        image_url: body.image_url,
        image_path: imagePath
      },
      prefer: "return=representation"
    });
    sendJson(response, 201, rows && rows[0]);
    return;
  }

  const galleryMatch = pathname.match(/^\/api\/admin\/gallery\/([^/]+)$/);
  if (galleryMatch && request.method === "PATCH") {
    const imageId = validateUuid(galleryMatch[1]);
    const body = await readJsonBody(request);
    if (typeof body.is_published !== "boolean") {
      throw new HttpError(400, "Gallery visibility is invalid.");
    }
    const query = new URLSearchParams({ id: `eq.${imageId}` });
    await supabaseRequest(config, `gallery_images?${query}`, {
      method: "PATCH",
      body: { is_published: body.is_published },
      prefer: "return=minimal"
    });
    sendJson(response, 200, { updated: true });
    return;
  }

  if (galleryMatch && request.method === "DELETE") {
    const imageId = validateUuid(galleryMatch[1]);
    const query = new URLSearchParams({ id: `eq.${imageId}`, select: "image_path", limit: "1" });
    const images = await supabaseRequest(config, `gallery_images?${query}`);
    if (!images || !images.length) throw new HttpError(404, "Gallery image not found.");
    const deleteQuery = new URLSearchParams({ id: `eq.${imageId}` });
    await supabaseRequest(config, `gallery_images?${deleteQuery}`, {
      method: "DELETE",
      prefer: "return=minimal"
    });
    let cleanupError = "";
    if (images[0].image_path) {
      if (!/^gallery\/[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(images[0].image_path)) {
        cleanupError = "The stored image path is invalid; the file was not removed.";
      } else {
        try {
          await deleteStorageObject(config, images[0].image_path);
        } catch (error) {
          cleanupError = error.message;
        }
      }
    }
    sendJson(response, 200, { deleted: true, cleanupError });
    return;
  }

  if (pathname === "/api/admin/upload" && request.method === "POST") {
    const folder = searchParams.get("folder");
    if (folder !== "events" && folder !== "gallery") {
      throw new HttpError(400, "Choose a valid image destination.");
    }
    const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const extensions = {
      "image/gif": "gif",
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp"
    };
    if (!extensions[contentType]) throw new HttpError(415, "Choose a JPEG, PNG, WebP or GIF image.");
    const buffer = await readRequestBuffer(request, maxUploadBytes);
    if (!buffer.length) throw new HttpError(400, "The image file is empty.");
    const objectPath = `${folder}/${crypto.randomUUID()}.${extensions[contentType]}`;
    await uploadStorageObject(config, objectPath, contentType, buffer);
    sendJson(response, 201, {
      image_path: objectPath,
      image_url: storagePublicUrl(config, objectPath)
    });
    return;
  }

  throw new HttpError(404, "Admin endpoint not found.");
}

async function handleRequest(request, response) {
  let requestUrl;
  try {
    requestUrl = new URL(request.url, "http://localhost");
  } catch {
    sendText(response, 400, "Invalid request path");
    return;
  }

  if (requestUrl.pathname === "/ticket/booking") {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.setHeader("Allow", "GET, HEAD");
        sendText(response, 405, "Method not allowed");
        return;
      }
      const eventSlug = requestUrl.searchParams.get("event") || "";
      const packageSlug = requestUrl.searchParams.get("package") || "";
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(eventSlug)
        || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageSlug)) {
        throw new HttpError(404, "This booking link is invalid.");
      }
      const config = getAdminConfig();
      if (!config.configured) throw new HttpError(503, "Ticket service is not configured.");
      const { item } = await getEventPackage(config, eventSlug, packageSlug);
      if (!item.booking_url) throw new HttpError(404, "This package does not use external booking.");
      let bookingUrl;
      try {
        bookingUrl = new URL(item.booking_url);
      } catch {
        throw new HttpError(502, "This package has an invalid booking link.");
      }
      if (bookingUrl.protocol !== "https:") {
        throw new HttpError(502, "This package has an invalid booking link.");
      }
      response.writeHead(302, {
        Location: bookingUrl.href,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      response.end();
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      if (!(error instanceof HttpError)) {
        console.error(`Ticket booking redirect failed: ${error.message}`);
      }
      if (!response.headersSent) sendText(response, status, error.message || "Could not open this booking link.");
      else response.destroy();
    }
    return;
  }

  if (requestUrl.pathname.startsWith("/api/payments/")) {
    try {
      await handlePaymentApi(request, response, requestUrl);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      if (!(error instanceof HttpError)) {
        console.error(`Payment request failed: ${error.message}`);
      }
      if (!response.headersSent) {
        sendJson(response, status, { error: error.message || "Payment request failed." });
      } else {
        response.destroy();
      }
    }
    return;
  }

  if (requestUrl.pathname.startsWith("/api/tickets/staff/")) {
    try {
      await handleStaffTicketApi(request, response, requestUrl);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      if (!(error instanceof HttpError)) {
        console.error(`Ticket staff request failed: ${error.message}`);
      }
      if (!response.headersSent) {
        sendJson(response, status, { error: error.message || "Ticket staff request failed." });
      } else {
        response.destroy();
      }
    }
    return;
  }

  if (requestUrl.pathname.startsWith("/api/connect/")) {
    try {
      await handlePublicConnectApi(request, response, requestUrl);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      if (!(error instanceof HttpError)) {
        console.error(`Ladies Connect request failed: ${error.message}`);
      }
      if (!response.headersSent) {
        sendJson(response, status, { error: error.message || "Ladies Connect request failed." });
      } else {
        response.destroy();
      }
    }
    return;
  }

  if (requestUrl.pathname.startsWith("/api/admin/")) {
    try {
      await handleAdminApi(request, response, requestUrl);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      if (!(error instanceof HttpError)) {
        console.error(`Admin request failed: ${error.message}`);
      }
      if (!response.headersSent) {
        sendJson(response, status, { error: error.message || "Admin request failed." });
      } else {
        response.destroy();
      }
    }
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    sendText(response, 400, "Invalid request path");
    return;
  }
  if (pathname === "/supabase-config.js") {
    serveSupabaseConfig(response);
    return;
  }

  const relativePath = pathname === "/"
    ? "index.html"
    : pathname === "/ticket"
      ? "staff-ticket.html"
      : pathname.replace(/^[/\\]+/, "");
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
      "Cache-Control": [".html", ".css", ".js"].includes(path.extname(filePath).toLowerCase())
        ? "no-cache"
        : "public, max-age=3600",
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
}

function createServer() {
  return http.createServer(handleRequest);
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a valid TCP port.");
    process.exitCode = 1;
  } else {
    createServer().listen(port, "0.0.0.0", () => {
      console.log(`House of Sin is listening on port ${port}.`);
    });
  }
}

module.exports = { createServer };
