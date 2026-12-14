const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("Ladies Connect admin manages the introduction number without gaining member moderation access", async () => {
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

    const profileModeration = await fetch(`${origin}/api/admin/connect/members`, { headers });
    assert.equal(profileModeration.status, 404);
    assert.equal(supabaseCalls, 0);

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
    assert.equal(supabaseCalls, 3);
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
