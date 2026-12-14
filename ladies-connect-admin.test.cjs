const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("Ladies Connect admin endpoints require a session and enforce profile approval", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY
  };
  const userId = "649b3446-d1e2-4467-90de-05553c0a184f";
  let memberDateOfBirth = "1990-01-01";
  let profileUpdate;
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
    if (url.pathname.endsWith("/connect_members")) {
      return Response.json([{ date_of_birth: memberDateOfBirth }]);
    }
    if (url.pathname.endsWith("/connect_profiles") && options.method === "PATCH") {
      profileUpdate = JSON.parse(options.body);
      return Response.json([{ user_id: userId }]);
    }
    if (url.pathname.endsWith("/connect_interests")) {
      return Response.json([{ id: "interest-id", name: "Nightlife" }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const unauthenticated = await fetch(`${origin}/api/admin/connect/members`);
    assert.equal(unauthenticated.status, 401);

    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const updateProfile = (body) => fetch(`${origin}/api/admin/connect/profiles/${userId}`, {
      method: "PATCH",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const settings = {
      moderation_status: "approved",
      is_visible: true,
      is_featured: false,
      consent_confirmed: true
    };

    memberDateOfBirth = "2010-01-01";
    const underage = await updateProfile(settings);
    assert.equal(underage.status, 409);
    assert.equal(profileUpdate, undefined);

    memberDateOfBirth = "1990-01-01";
    const approved = await updateProfile(settings);
    assert.equal(approved.status, 200);
    assert.deepEqual(profileUpdate, settings);

    const rejectedAndFeatured = await updateProfile({
      moderation_status: "rejected",
      is_visible: false,
      is_featured: true,
      consent_confirmed: true
    });
    assert.equal(rejectedAndFeatured.status, 409);
    assert.deepEqual(profileUpdate, settings);

    const duplicateInterest = await fetch(`${origin}/api/admin/connect/interests`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "nightlife" })
    });
    assert.equal(duplicateInterest.status, 409);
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
