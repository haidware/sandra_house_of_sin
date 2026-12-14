const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { createServer } = require("./server");

const ladyId = "649b3446-d1e2-4467-90de-05553c0a184f";
const guestId = "e66281f8-89fb-4bfc-b859-7f28f443bb69";
const postId = "806629af-55ef-4135-9e69-58429f72bd9f";
const ladyInviteCode = "L".repeat(32);
const ladyInviteCodeHash = crypto.createHash("sha256").update(ladyInviteCode).digest("hex");

test("Ladies Connect ladies publish topics and only registered members can comment", async () => {
  const realFetch = global.fetch;
  const envNames = [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPER_USER_NAME",
    "SUPER_USER_PASS_KEY"
  ];
  const savedEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    VITE_SUPABASE_ANON_KEY: "anon-key-for-community-test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-community-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123"
  });
  let insertedPost;
  let insertedComment;
  const members = [
    { user_id: ladyId, member_type: "lady", status: "approved", age_verified: true },
    { user_id: guestId, member_type: "guest", status: "approved", age_verified: true }
  ];

  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname !== "supabase.test") throw new Error(`Unexpected request: ${url.href}`);
    if (url.pathname === "/auth/v1/signup") {
      const { email } = JSON.parse(options.body);
      const isLady = email.startsWith("lady");
      return Response.json({
        access_token: isLady ? "lady-access-token" : "guest-access-token",
        refresh_token: isLady ? "lady-refresh-token" : "guest-refresh-token",
        expires_in: 3600,
        user: { id: isLady ? ladyId : guestId, email }
      });
    }
    if (url.pathname.endsWith("/connect_signup_codes")) {
      return Response.json(url.searchParams.get("code_hash") === `eq.${ladyInviteCodeHash}`
        ? [{ code_hash: ladyInviteCodeHash }]
        : []);
    }
    if (url.pathname === "/auth/v1/user") {
      const isLady = options.headers.Authorization === "Bearer lady-access-token";
      return Response.json({
        id: isLady ? ladyId : guestId,
        email_confirmed_at: "2026-01-01T00:00:00Z"
      });
    }
    if (url.pathname.endsWith("/connect_members")) {
      const filter = url.searchParams.get("user_id") || "";
      if (filter.startsWith("in.")) return Response.json(members);
      const member = members.find((item) => filter === `eq.${item.user_id}`);
      if (url.searchParams.get("member_type") === "eq.lady") {
        return Response.json(member && member.member_type === "lady" ? [member] : []);
      }
      return Response.json(member ? [member] : []);
    }
    if (url.pathname.endsWith("/connect_profiles")) {
      const filter = url.searchParams.get("user_id") || "";
      const profileId = filter.startsWith("eq.") ? filter.slice(3) : ladyId;
      return Response.json([{
        user_id: profileId,
        display_name: profileId === ladyId ? "Hidden Orchid" : "Guest Fern",
        moderation_status: "approved",
        is_visible: true,
        consent_confirmed: true
      }]);
    }
    if (url.pathname.endsWith("/connect_posts")) {
      if (options.method === "POST") {
        insertedPost = JSON.parse(options.body);
        return Response.json([{ id: postId, ...insertedPost, created_at: "2026-12-14T08:00:00Z" }]);
      }
      return Response.json([{ id: postId }]);
    }
    if (url.pathname.endsWith("/connect_post_comments") && options.method === "POST") {
      insertedComment = JSON.parse(options.body);
      return Response.json([{
        id: "2a6516b5-1bc4-4c12-b471-44dc144e1e4c",
        body: insertedComment.body,
        created_at: "2026-12-14T08:01:00Z"
      }]);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname} ${options.method || "GET"}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ageResponse = await fetch(`${origin}/api/connect/age-gate/confirm`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    const ageCookie = ageResponse.headers.get("set-cookie").split(";")[0];
    const signup = async (email, memberType) => {
      const response = await fetch(`${origin}/api/connect/auth/signup`, {
        method: "POST",
        headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: "a-long-test-password",
          alias: memberType === "lady" ? "Hidden Orchid" : "Guest Fern",
          member_type: memberType,
          ...(memberType === "lady" ? { invite_code: ladyInviteCode } : {}),
          date_of_birth: "1990-01-01",
          adult_confirmed: true
        })
      });
      assert.equal(response.status, 201);
      return response.headers.get("set-cookie")
        .split(",")
        .map((cookie) => cookie.split(";")[0])
        .join("; ");
    };

    const anonymousPost = await fetch(`${origin}/api/connect/posts`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "An adult topic", body: "A post body." })
    });
    assert.equal(anonymousPost.status, 401);

    const ladyCookie = await signup("lady@example.test", "lady");
    const createPost = await fetch(`${origin}/api/connect/posts`, {
      method: "POST",
      headers: { Origin: origin, Cookie: `${ageCookie}; ${ladyCookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "How naughty is naughty to you?", body: "Share your thoughts." })
    });
    assert.equal(createPost.status, 201, await createPost.text());
    assert.equal(insertedPost.author_id, ladyId);
    assert.equal(insertedPost.moderation_status, "approved");

    const guestCookie = await signup("guest@example.test", "guest");
    const guestPost = await fetch(`${origin}/api/connect/posts`, {
      method: "POST",
      headers: { Origin: origin, Cookie: `${ageCookie}; ${guestCookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Guest topic", body: "Guests cannot create topics." })
    });
    assert.equal(guestPost.status, 403);

    const anonymousComment = await fetch(`${origin}/api/connect/posts/${postId}/comments`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ body: "An anonymous comment." })
    });
    assert.equal(anonymousComment.status, 401);

    const comment = await fetch(`${origin}/api/connect/posts/${postId}/comments`, {
      method: "POST",
      headers: { Origin: origin, Cookie: `${ageCookie}; ${guestCookie}`, "Content-Type": "application/json" },
      body: JSON.stringify({ body: "A registered member comment." })
    });
    assert.equal(comment.status, 201, await comment.text());
    assert.equal(insertedComment.author_id, guestId);
    assert.equal(insertedComment.moderation_status, "approved");

    const removedChat = await fetch(`${origin}/api/connect/chat?with=${ladyId}`, {
      headers: { Cookie: `${ageCookie}; ${guestCookie}` }
    });
    assert.equal(removedChat.status, 404);
  } finally {
    global.fetch = realFetch;
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
