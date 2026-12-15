const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("Ladies Connect admin manages introduction settings and can load sister profiles", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY
  };
  let supabaseCalls = 0;
  let savedSettings;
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
    supabaseCalls += 1;
    if (url.pathname.endsWith("/connect_interests")) {
      return Response.json([{ id: "interest-id", name: "Nightlife" }]);
    }
    if (url.pathname.endsWith("/connect_members")) return Response.json([]);
    if (url.pathname.endsWith("/connect_site_settings")) {
      if (options.method === "POST") savedSettings = JSON.parse(options.body);
      return Response.json([{ admin_whatsapp_number: "2348012345678" }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const unauthenticated = await fetch(`${origin}/api/admin/connect/members`);
    assert.equal(unauthenticated.status, 401);
    const unauthenticatedSettings = await fetch(`${origin}/api/admin/connect/settings`);
    assert.equal(unauthenticatedSettings.status, 401);

    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const headers = { Origin: origin, Cookie: cookie, "Content-Type": "application/json" };

    const members = await fetch(`${origin}/api/admin/connect/members`, { headers });
    assert.equal(members.status, 200);
    assert.deepEqual(await members.json(), []);
    assert.equal(supabaseCalls, 1);

    const settings = await fetch(`${origin}/api/admin/connect/settings`, { headers });
    assert.equal(settings.status, 200);
    assert.deepEqual(await settings.json(), { admin_whatsapp_number: "2348012345678" });
    const invalidSettings = await fetch(`${origin}/api/admin/connect/settings`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ admin_whatsapp_number: "not-a-number" })
    });
    assert.equal(invalidSettings.status, 400);
    const updatedSettings = await fetch(`${origin}/api/admin/connect/settings`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ admin_whatsapp_number: "+234 809 876 5432" })
    });
    assert.equal(updatedSettings.status, 200);
    assert.equal(savedSettings.id, 1);
    assert.equal(savedSettings.admin_whatsapp_number, "2348098765432");
    assert.equal(Number.isNaN(Date.parse(savedSettings.updated_at)), false);

    const duplicateInterest = await fetch(`${origin}/api/admin/connect/interests`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "nightlife" })
    });
    assert.equal(duplicateInterest.status, 409);
    assert.equal(supabaseCalls, 4);
  } finally {
    global.fetch = realFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Ladies Connect admin can hide a sister profile and permanently delete its account", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY
  };
  const userId = "11111111-2222-4333-8444-555555555555";
  const objectPath = `${userId}/photo.jpg`;
  const calls = [];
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
    calls.push({ pathname: url.pathname, method: options.method || "GET", body: options.body });
    if (url.pathname.endsWith("/rest/v1/connect_members")) {
      const member = {
        user_id: userId,
        member_type: "lady",
        status: "approved",
        age_verified: true,
        created_at: "2026-01-01T00:00:00Z"
      };
      if ((url.searchParams.get("select") || "").includes("date_of_birth")) {
        member.date_of_birth = "1990-01-01";
      }
      return Response.json([member]);
    }
    if (url.pathname.endsWith("/rest/v1/connect_profiles")) {
      if (options.method === "PATCH") return Response.json([{ user_id: userId }]);
      return Response.json([{
        user_id: userId,
        display_name: "Sister",
        moderation_status: "approved",
        is_visible: true,
        is_featured: false,
        consent_confirmed: true
      }]);
    }
    if (url.pathname.endsWith("/rest/v1/connect_media")) {
      return Response.json([{ object_path: objectPath }]);
    }
    if (url.pathname.endsWith("/rest/v1/connect_profile_interests")) return Response.json([]);
    if (url.pathname.endsWith(`/auth/v1/admin/users/${userId}`) && options.method === "DELETE") {
      return Response.json({ user: { id: userId } });
    }
    if (url.pathname.endsWith("/storage/v1/object/ladies-connect-media") && options.method === "DELETE") {
      return Response.json({});
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const unauthorizedDelete = await fetch(`${origin}/api/admin/connect/profiles/${userId}`, {
      method: "DELETE",
      headers: { Origin: origin }
    });
    assert.equal(unauthorizedDelete.status, 401);
    assert.equal(calls.length, 0);

    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const headers = { Origin: origin, Cookie: cookie, "Content-Type": "application/json" };

    const membersResponse = await fetch(`${origin}/api/admin/connect/members`, { headers });
    assert.equal(membersResponse.status, 200);
    const members = await membersResponse.json();
    assert.equal(members.length, 1);
    assert.equal(members[0].profile.display_name, "Sister");
    assert.equal(Object.hasOwn(members[0], "date_of_birth"), false);

    const hidden = await fetch(`${origin}/api/admin/connect/profiles/${userId}/visibility`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ is_visible: false })
    });
    assert.equal(hidden.status, 200);

    const shown = await fetch(`${origin}/api/admin/connect/profiles/${userId}/visibility`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ is_visible: true })
    });
    assert.equal(shown.status, 200);

    const deleted = await fetch(`${origin}/api/admin/connect/profiles/${userId}`, {
      method: "DELETE",
      headers
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { deleted: true, cleanupError: "" });
    assert.equal(calls.some((call) => call.pathname === `/auth/v1/admin/users/${userId}` && call.method === "DELETE"), true);
    assert.equal(calls.some((call) => call.pathname === "/storage/v1/object/ladies-connect-media" && call.method === "DELETE"), true);
  } finally {
    global.fetch = realFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
