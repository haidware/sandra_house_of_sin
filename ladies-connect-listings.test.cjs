const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { createServer } = require("./server");

const listingId = "649b3446-d1e2-4467-90de-05553c0a184f";
const interestId = "e66281f8-89fb-4bfc-b859-7f28f443bb69";

async function withServer(mockSupabase, run) {
  const realFetch = global.fetch;
  const envNames = [
    "VITE_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPER_USER_NAME",
    "SUPER_USER_PASS_KEY"
  ];
  const savedEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-connect-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123"
  });
  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname !== "supabase.test") throw new Error(`Unexpected request: ${url.href}`);
    return mockSupabase(url, options);
  };
  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    global.fetch = realFetch;
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Ladies Connect publishes city and region and does not message profile WhatsApp numbers directly", async () => {
  const supabaseCalls = [];
  let publicSelect = "";
  await withServer(async (url, options) => {
    supabaseCalls.push(url.pathname);
    if (url.pathname.endsWith("/connect_members")) {
      return Response.json([{ user_id: listingId }]);
    }
    if (url.pathname.endsWith("/connect_profiles")) {
      publicSelect = url.searchParams.get("select");
      return Response.json([{
        user_id: listingId,
        display_name: "Nova",
        location: "Lagos, Nigeria",
        biography: "A bold adventure story.",
        fixed_charge_ngn: 50000,
        is_featured: false,
        updated_at: "2026-01-01T00:00:00Z"
      }]);
    }
    if (url.pathname.endsWith("/connect_profile_interests")) {
      return Response.json([{ user_id: listingId, connect_interests: { name: "Roleplay", is_active: true } }]);
    }
    if (url.pathname.endsWith("/connect_interests")) {
      return Response.json([{ id: interestId, name: "Roleplay", sort_order: 10 }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  }, async (origin) => {
    const status = await fetch(`${origin}/api/connect/age-gate/status`);
    assert.deepEqual(await status.json(), { confirmed: false });

    const blocked = await fetch(`${origin}/api/connect/profiles`);
    assert.equal(blocked.status, 403);
    assert.equal(supabaseCalls.length, 0);

    const confirmation = await fetch(`${origin}/api/connect/age-gate/confirm`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    assert.equal(confirmation.status, 200);
    assert.match(confirmation.headers.get("set-cookie"), /HttpOnly/);
    const cookie = confirmation.headers.get("set-cookie").split(";")[0];

    const response = await fetch(`${origin}/api/connect/profiles`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.profiles.length, 1);
    assert.equal(result.profiles[0].alias, "Nova");
    assert.equal(result.profiles[0].location, "Lagos, Nigeria");
    assert.equal(result.profiles[0].adventure_story, "A bold adventure story.");
    assert.equal(result.profiles[0].fixed_charge_ngn, 50000);
    assert.deepEqual(result.profiles[0].kinks, ["Roleplay"]);
    assert.deepEqual(Object.keys(result.profiles[0]).sort(), [
      "adventure_story",
      "alias",
      "can_message",
      "fixed_charge_ngn",
      "id",
      "is_featured",
      "kinks",
      "location"
    ]);
    for (const hiddenField of ["age", "display_name", "biography", "real_name", "whatsapp_number"]) {
      assert.equal(Object.hasOwn(result.profiles[0], hiddenField), false);
    }
    assert.equal(result.profiles[0].can_message, true);
    assert.equal(publicSelect.includes("age"), false);
    assert.equal(publicSelect.includes("location"), true);
    assert.equal(supabaseCalls.some((path) => path.endsWith("/connect_media")), false);
    assert.deepEqual(result.kinks, [{ id: interestId, name: "Roleplay", sort_order: 10 }]);
    assert.equal(Object.hasOwn(result, "admin_whatsapp_url"), false);

    const directMessage = await fetch(`${origin}/api/connect/profiles/${listingId}/message`, {
      headers: { Cookie: cookie },
      redirect: "manual"
    });
    assert.equal(directMessage.status, 404);
  });
});

test("public profile media URLs include the Supabase storage API path", async () => {
  await withServer(async (url, options = {}) => {
    if (url.pathname.endsWith("/connect_members")) {
      return Response.json([{ user_id: listingId }]);
    }
    if (url.pathname.endsWith("/connect_profiles")) {
      return Response.json([{ user_id: listingId }]);
    }
    if (url.pathname.endsWith("/connect_media")) {
      assert.equal(url.searchParams.get("moderation_status"), "eq.approved");
      return Response.json([
        { id: "photo-id", media_type: "photo", object_path: `${listingId}/photo.webp` },
        { id: "video-id", media_type: "intro_video", object_path: `${listingId}/intro.mp4` }
      ]);
    }
    if (url.pathname.includes("/storage/v1/object/sign/")) {
      assert.equal(JSON.parse(options.body).expiresIn, 3600);
      const objectPath = url.pathname.split("/storage/v1/object/sign/ladies-connect-media/")[1];
      return Response.json({ signedURL: `/object/sign/ladies-connect-media/${objectPath}?token=temporary` });
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  }, async (origin) => {
    const confirmation = await fetch(`${origin}/api/connect/age-gate/confirm`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    const cookie = confirmation.headers.get("set-cookie").split(";")[0];
    const response = await fetch(`${origin}/api/connect/profiles/${listingId}/media`, {
      headers: { Cookie: cookie }
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.media.map(({ media_type, signed_url }) => [media_type, signed_url]), [
      ["photo", `https://supabase.test/storage/v1/object/sign/ladies-connect-media/${listingId}/photo.webp?token=temporary`],
      ["intro_video", `https://supabase.test/storage/v1/object/sign/ladies-connect-media/${listingId}/intro.mp4?token=temporary`]
    ]);
  });
});

test("admin generates single-use signup codes and can load sister profiles", async () => {
  let insertedCodeHash;
  let supabaseCalls = 0;
  await withServer(async (url, options) => {
    supabaseCalls += 1;
    if (url.pathname.endsWith("/connect_signup_codes") && options.method === "POST") {
      insertedCodeHash = JSON.parse(options.body).code_hash;
      return Response.json(null);
    }
    if (url.pathname.endsWith("/connect_members")) return Response.json([]);
    throw new Error(`Unexpected Supabase request: ${url.pathname} ${options.method || "GET"}`);
  }, async (origin) => {
    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const headers = { Origin: origin, Cookie: cookie, "Content-Type": "application/json" };
    const generated = await fetch(`${origin}/api/admin/connect/signup-codes`, {
      method: "POST",
      headers,
      body: JSON.stringify({})
    });
    assert.equal(generated.status, 201);
    const { code } = await generated.json();
    assert.match(code, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(insertedCodeHash, crypto.createHash("sha256").update(code).digest("hex"));

    const members = await fetch(`${origin}/api/admin/connect/members`, { headers });
    assert.equal(members.status, 200);
    assert.deepEqual(await members.json(), []);
    assert.equal(supabaseCalls, 2);
  });
});
