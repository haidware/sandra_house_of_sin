const assert = require("node:assert/strict");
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

test("Ladies Connect requires an age confirmation and only returns approved, public profile data", async () => {
  const supabaseCalls = [];
  let publicSelect = "";
  await withServer(async (url, options) => {
    supabaseCalls.push(url.pathname);
    if (url.pathname.endsWith("/connect_listings")) {
      publicSelect = url.searchParams.get("select");
      return Response.json([{
        id: listingId,
        display_name: "Nova",
        age: 25,
        location: "Lagos",
        biography: "A bold adventure story.",
        is_featured: false,
        updated_at: "2026-01-01T00:00:00Z"
      }]);
    }
    if (url.pathname.endsWith("/connect_listing_media")) {
      return Response.json([{
        id: "media-id",
        listing_id: listingId,
        media_type: "photo",
        object_path: `listings/${listingId}/photo.jpg`
      }]);
    }
    if (url.pathname.endsWith("/connect_listing_interests")) {
      return Response.json([{ listing_id: listingId, connect_interests: { name: "Roleplay" } }]);
    }
    if (url.pathname.endsWith("/connect_interests")) {
      return Response.json([{ id: interestId, name: "Roleplay", sort_order: 10 }]);
    }
    if (url.pathname.endsWith("/connect_site_settings")) {
      return Response.json([{ admin_whatsapp_number: "+2348012345678" }]);
    }
    if (url.pathname.includes("/storage/v1/object/sign/")) {
      return Response.json({ signedURL: `/storage/v1/object/sign/${listingId}/photo.jpg?token=temporary` });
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
    assert.equal(result.profiles[0].adventure_story, "A bold adventure story.");
    assert.deepEqual(result.profiles[0].kinks, ["Roleplay"]);
    assert.match(result.profiles[0].thumbnail_url, /temporary/);
    assert.deepEqual(Object.keys(result.profiles[0]).sort(), [
      "adventure_story",
      "alias",
      "id",
      "is_featured",
      "kinks",
      "thumbnail_url"
    ]);
    for (const hiddenField of ["age", "location", "display_name", "biography", "real_name", "whatsapp_number"]) {
      assert.equal(Object.hasOwn(result.profiles[0], hiddenField), false);
    }
    assert.equal(publicSelect.includes("age"), false);
    assert.equal(publicSelect.includes("location"), false);
    assert.deepEqual(result.kinks, [{ id: interestId, name: "Roleplay", sort_order: 10 }]);
    assert.equal(result.admin_whatsapp_url, "https://wa.me/2348012345678");
  });
});

test("admin must attest that profile media is non-identifying before approval", async () => {
  let savedMediaUpdate;
  await withServer(async (url, options) => {
    if (url.pathname.endsWith("/connect_listing_media") && options.method === "PATCH") {
      savedMediaUpdate = JSON.parse(options.body);
      return Response.json([{ id: "media-id" }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname} ${options.method || "GET"}`);
  }, async (origin) => {
    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const url = `${origin}/api/admin/connect/listing-media/${interestId}`;
    const headers = { Origin: origin, Cookie: cookie, "Content-Type": "application/json" };

    const missingAttestation = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ moderation_status: "approved" })
    });
    assert.equal(missingAttestation.status, 400);
    assert.equal(savedMediaUpdate, undefined);

    const approval = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        moderation_status: "approved",
        identity_safe_confirmed: true
      })
    });
    assert.equal(approval.status, 200);
    assert.equal(savedMediaUpdate.moderation_status, "approved");
  });
});

test("Ladies Connect admin profiles must be drafts until an approved photo exists", async () => {
  let listingInsert;
  let listingUpdate;
  let hasApprovedPhoto = false;
  let supabaseCalls = 0;
  await withServer(async (url, options) => {
    supabaseCalls += 1;
    if (url.pathname.endsWith("/connect_listings") && options.method === "POST") {
      listingInsert = JSON.parse(options.body);
      return Response.json([{ id: listingId }]);
    }
    if (url.pathname.endsWith("/connect_listing_interests") && options.method === "DELETE") {
      return Response.json([]);
    }
    if (url.pathname.endsWith("/connect_listing_media")) {
      return Response.json(hasApprovedPhoto ? [{ id: "approved-photo" }] : []);
    }
    if (url.pathname.endsWith("/connect_listings") && options.method === "PATCH") {
      listingUpdate = JSON.parse(options.body);
      return Response.json([{ id: listingId }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname} ${options.method || "GET"}`);
  }, async (origin) => {
    const unauthorized = await fetch(`${origin}/api/admin/connect/listings`);
    assert.equal(unauthorized.status, 401);
    assert.equal(supabaseCalls, 0);

    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const headers = { Origin: origin, Cookie: cookie, "Content-Type": "application/json" };
    const profile = {
      display_name: "Mira",
      age: 25,
      location: "Lagos",
      biography: "",
      adult_verified: true,
      consent_confirmed: true,
      is_published: true,
      is_featured: false,
      interest_ids: []
    };

    const prematureCreate = await fetch(`${origin}/api/admin/connect/listings`, {
      method: "POST",
      headers,
      body: JSON.stringify(profile)
    });
    assert.equal(prematureCreate.status, 409);
    assert.equal(supabaseCalls, 0);

    const createDraft = await fetch(`${origin}/api/admin/connect/listings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...profile, is_published: false })
    });
    assert.equal(createDraft.status, 201);
    assert.equal(listingInsert.is_published, false);

    const publish = (hasPhoto) => fetch(`${origin}/api/admin/connect/listings/${listingId}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ ...profile, is_published: true })
    });
    const missingPhoto = await publish(false);
    assert.equal(missingPhoto.status, 409);
    assert.equal(listingUpdate, undefined);

    hasApprovedPhoto = true;
    const approved = await publish(true);
    assert.equal(approved.status, 200);
    assert.equal(listingUpdate.is_published, true);
  });
});
