const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { createServer } = require("./server");

const userId = "649b3446-d1e2-4467-90de-05553c0a184f";
const inviteCode = "A".repeat(32);
const inviteCodeHash = crypto.createHash("sha256").update(inviteCode).digest("hex");

test("Ladies Connect signup enforces age confirmation and keeps auth tokens in HttpOnly cookies", async () => {
  const realFetch = global.fetch;
  const envNames = [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_ANON_KEY",
    "CONNECT_EMAIL_REDIRECT_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPER_USER_NAME",
    "SUPER_USER_PASS_KEY"
  ];
  const savedEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    VITE_SUPABASE_ANON_KEY: "anon-key-for-connect-test",
    CONNECT_EMAIL_REDIRECT_URL: "https://sandrahouseofsin-production.up.railway.app/ladies-connect.html?auth=login",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-connect-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123"
  });
  let signupPayload;
  let signupRedirectTo;
  let resentSignupPayload;
  let resendRedirectTo;
  let passwordRecoveryPayload;
  let passwordRecoveryRedirectTo;
  let updatedPassword;
  let authRequests = 0;
  let inviteCodeUsed = false;
  let savedProfile;
  const uploadedMediaContentTypes = [];
  const savedMedia = [];
  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname !== "supabase.test") throw new Error(`Unexpected request: ${url.href}`);
    if (url.pathname.includes("/storage/v1/object/sign/ladies-connect-media/")) {
      const objectPath = url.pathname.split("/storage/v1/object/sign/ladies-connect-media/")[1];
      return Response.json({ signedURL: `/storage/v1/object/sign/ladies-connect-media/${objectPath}?token=temporary` });
    }
    if (url.pathname.includes("/storage/v1/object/ladies-connect-media/") && options.method === "POST") {
      uploadedMediaContentTypes.push({
        contentType: options.headers["Content-Type"],
        objectPath: url.pathname
      });
      return Response.json({ Key: url.pathname });
    }
    if (url.pathname === "/auth/v1/signup") {
      authRequests += 1;
      assert.equal(options.headers.apikey, "anon-key-for-connect-test");
      signupRedirectTo = url.searchParams.get("redirect_to");
      signupPayload = JSON.parse(options.body);
      inviteCodeUsed = true;
      return Response.json({
        access_token: "member-access-token",
        refresh_token: "member-refresh-token",
        expires_in: 3600,
        user: { id: userId, email: signupPayload.email }
      });
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      assert.deepEqual(JSON.parse(options.body), { refresh_token: "confirmation-refresh-token" });
      return Response.json({
        access_token: "confirmed-access-token",
        refresh_token: "rotated-confirmation-refresh-token",
        expires_in: 3600,
        user: { id: userId, email: "private@example.test", confirmed_at: "2026-01-01T00:00:00Z" }
      });
    }
    if (url.pathname === "/auth/v1/resend") {
      resentSignupPayload = JSON.parse(options.body);
      resendRedirectTo = url.searchParams.get("redirect_to");
      return Response.json({});
    }
    if (url.pathname === "/auth/v1/recover") {
      passwordRecoveryPayload = JSON.parse(options.body);
      passwordRecoveryRedirectTo = url.searchParams.get("redirect_to");
      return Response.json({});
    }
    if (url.pathname.endsWith("/connect_signup_codes")) {
      return Response.json(!inviteCodeUsed && url.searchParams.get("code_hash") === `eq.${inviteCodeHash}`
        ? [{ code_hash: inviteCodeHash }]
        : []);
    }
    if (url.pathname === "/auth/v1/user") {
      assert.equal(options.headers.Authorization, "Bearer member-access-token");
      if (options.method === "PUT") {
        updatedPassword = JSON.parse(options.body);
        return Response.json({ id: userId });
      }
      return Response.json({ id: userId, email: "private@example.test", confirmed_at: "2026-01-01T00:00:00Z" });
    }
    if (url.pathname.endsWith("/connect_members")) {
      return Response.json([{
        user_id: userId,
        member_type: "lady",
        status: "approved",
        age_verified: true,
        created_at: "2026-01-01T00:00:00Z"
      }]);
    }
    if (url.pathname.endsWith("/connect_profiles")) {
      if (options.method === "PATCH") {
        savedProfile = JSON.parse(options.body);
        return Response.json([{ user_id: userId }]);
      }
      return Response.json([{
        display_name: "Hidden Orchid",
        biography: null,
        fixed_charge_ngn: 50000,
        moderation_status: "pending",
        is_visible: false,
        is_featured: false,
        consent_confirmed: false,
        updated_at: "2026-01-01T00:00:00Z"
      }]);
    }
    if (url.pathname.endsWith("/connect_profile_interests")) return Response.json([]);
    if (url.pathname.endsWith("/connect_media")) {
      if (options.method === "POST") {
        const media = {
          id: `video-${savedMedia.length + 1}`,
          user_id: userId,
          media_type: JSON.parse(options.body).media_type,
          moderation_status: "approved",
          object_path: JSON.parse(options.body).object_path,
          created_at: "2026-01-01T00:00:00Z"
        };
        savedMedia.push(media);
        return Response.json([media]);
      }
      if (url.searchParams.get("select") === "id") {
        const mediaType = url.searchParams.get("media_type")?.slice(3);
        return Response.json(savedMedia
          .filter((media) => !mediaType || media.media_type === mediaType)
          .map(({ id }) => ({ id })));
      }
      return Response.json(savedMedia);
    }
    throw new Error(`Unexpected Supabase request: ${url.pathname}`);
  };
  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const signupBody = {
      email: "  private@example.test ",
      password: "a-long-test-password",
      alias: "Hidden Orchid",
      member_type: "lady",
      invite_code: inviteCode,
      date_of_birth: "1990-01-01",
      adult_confirmed: true
    };

    const unconfirmed = await fetch(`${origin}/api/connect/auth/signup`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(signupBody)
    });
    assert.equal(unconfirmed.status, 403);
    assert.equal(authRequests, 0);

    const ageConfirmation = await fetch(`${origin}/api/connect/age-gate/confirm`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    assert.equal(ageConfirmation.status, 200);
    const ageCookie = ageConfirmation.headers.get("set-cookie").split(";")[0];

    const invalidCode = await fetch(`${origin}/api/connect/auth/signup`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ ...signupBody, invite_code: "B".repeat(32) })
    });
    assert.equal(invalidCode.status, 400);
    assert.equal(authRequests, 0);

    const underage = await fetch(`${origin}/api/connect/auth/signup`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ ...signupBody, date_of_birth: "2015-01-01" })
    });
    assert.equal(underage.status, 400);
    assert.equal(authRequests, 0);

    const signup = await fetch(`${origin}/api/connect/auth/signup`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify(signupBody)
    });
    assert.equal(signup.status, 201);
    assert.deepEqual(await signup.json(), {
      authenticated: true,
      needs_email_confirmation: false
    });
    assert.equal(signupPayload.email, "private@example.test");
    assert.equal(
      signupRedirectTo,
      "https://sandrahouseofsin-production.up.railway.app/ladies-connect.html?auth=login"
    );
    assert.deepEqual(signupPayload.data, {
      connect_member_type: "lady",
      connect_date_of_birth: "1990-01-01",
      connect_display_name: "Hidden Orchid",
      connect_adult_confirmed: true,
      connect_signup_code_hash: inviteCodeHash
    });
    const reusedCode = await fetch(`${origin}/api/connect/auth/signup`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ ...signupBody, email: "second@example.test" })
    });
    assert.equal(reusedCode.status, 400);
    assert.equal(authRequests, 1);
    const sessionCookies = signup.headers.get("set-cookie");
    assert.match(sessionCookies, /connect_access=.*HttpOnly/);
    assert.match(sessionCookies, /connect_refresh=.*HttpOnly/);
    assert.doesNotMatch(sessionCookies, /Secure/);

    const sessionCookie = sessionCookies
      .split(",")
      .map((cookie) => cookie.split(";")[0])
      .join("; ");
    const session = await fetch(`${origin}/api/connect/auth/session`, {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(session.status, 200);
    const sessionBody = await session.json();
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.email_confirmed, true);
    assert.equal(sessionBody.member.member_type, "lady");
    assert.equal(sessionBody.member.status, "approved");
    assert.equal(sessionBody.member.profile.display_name, "Hidden Orchid");
    assert.equal(sessionBody.member.profile.fixed_charge_ngn, 50000);
    assert.equal(JSON.stringify(sessionBody).includes("private@example.test"), false);
    assert.equal(JSON.stringify(sessionBody).includes("1990-01-01"), false);

    const authCompletion = await fetch(`${origin}/api/connect/auth/complete`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: "confirmation-refresh-token" })
    });
    assert.equal(authCompletion.status, 200);
    assert.deepEqual(await authCompletion.json(), { authenticated: true });
    const confirmationCookies = authCompletion.headers.get("set-cookie");
    assert.match(confirmationCookies, /connect_access=confirmed-access-token;.*HttpOnly/);
    assert.match(confirmationCookies, /connect_refresh=rotated-confirmation-refresh-token;.*HttpOnly/);

    const resendConfirmation = await fetch(`${origin}/api/connect/auth/resend-confirmation`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ email: " PRIVATE@example.test " })
    });
    assert.equal(resendConfirmation.status, 200);
    assert.equal((await resendConfirmation.json()).sent, true);
    assert.deepEqual(resentSignupPayload, { type: "signup", email: "private@example.test" });
    assert.equal(
      resendRedirectTo,
      "https://sandrahouseofsin-production.up.railway.app/ladies-connect.html?auth=login"
    );

    const recoverPassword = await fetch(`${origin}/api/connect/auth/recover`, {
      method: "POST",
      headers: { Origin: origin, Cookie: ageCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ email: " PRIVATE@example.test " })
    });
    assert.equal(recoverPassword.status, 200);
    assert.match((await recoverPassword.json()).message, /If an account exists/);
    assert.deepEqual(passwordRecoveryPayload, { email: "private@example.test" });
    assert.equal(
      passwordRecoveryRedirectTo,
      "https://sandrahouseofsin-production.up.railway.app/ladies-connect.html?auth=login"
    );

    const updatePassword = await fetch(`${origin}/api/connect/auth/update-password`, {
      method: "POST",
      headers: { Origin: origin, Cookie: sessionCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ password: "a-different-long-password" })
    });
    assert.equal(updatePassword.status, 200);
    assert.deepEqual(await updatePassword.json(), { updated: true });
    assert.deepEqual(updatedPassword, { password: "a-different-long-password" });

    const shortPassword = await fetch(`${origin}/api/connect/auth/update-password`, {
      method: "POST",
      headers: { Origin: origin, Cookie: sessionCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ password: "too-short" })
    });
    assert.equal(shortPassword.status, 400);
    assert.deepEqual(updatedPassword, { password: "a-different-long-password" });

    const profileUpdate = await fetch(`${origin}/api/connect/me/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        alias: "New Orchid",
        location: "Lagos, Nigeria",
        fixed_charge_ngn: 50000,
        adventure_story: "A story written by its owner.",
        consent_confirmed: true,
        is_visible: true,
        kink_ids: []
      })
    });
    const updatedProfile = await profileUpdate.json();
    assert.equal(profileUpdate.status, 200, JSON.stringify(updatedProfile));
    assert.deepEqual(updatedProfile, { updated: true });
    assert.deepEqual(savedProfile, {
      display_name: "New Orchid",
      location: "Lagos, Nigeria",
      fixed_charge_ngn: 50000,
      biography: "A story written by its owner.",
      moderation_status: "approved",
      is_visible: true,
      consent_confirmed: true,
      is_featured: false
    });

    const invalidWhatsapp = await fetch(`${origin}/api/connect/me/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        alias: "Another Orchid",
        location: "x".repeat(121),
        fixed_charge_ngn: 50000,
        adventure_story: "",
        consent_confirmed: true,
        is_visible: true,
        kink_ids: []
      })
    });
    assert.equal(invalidWhatsapp.status, 400);
    assert.equal(savedProfile.display_name, "New Orchid");

    const invalidCharge = await fetch(`${origin}/api/connect/me/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        alias: "Another Orchid",
        location: "Lagos, Nigeria",
        fixed_charge_ngn: 0,
        adventure_story: "",
        consent_confirmed: true,
        is_visible: true,
        kink_ids: []
      })
    });
    assert.equal(invalidCharge.status, 400);
    assert.equal(savedProfile.display_name, "New Orchid");

    const clearedCharge = await fetch(`${origin}/api/connect/me/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        alias: "New Orchid",
        location: "Lagos, Nigeria",
        fixed_charge_ngn: null,
        adventure_story: "A story written by its owner.",
        consent_confirmed: true,
        is_visible: true,
        kink_ids: []
      })
    });
    assert.equal(clearedCharge.status, 200);
    assert.equal(savedProfile.fixed_charge_ngn, null);

    for (let index = 0; index < 5; index += 1) {
      const videoUpload = await fetch(`${origin}/api/connect/me/media?type=intro_video`, {
        method: "POST",
        headers: {
          Origin: origin,
          Cookie: `${ageCookie}; ${sessionCookie}`,
          "Content-Type": "video/quicktime"
        },
        body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
      });
      assert.equal(videoUpload.status, 201, await videoUpload.text());
    }
    assert.deepEqual(
      uploadedMediaContentTypes.map((media) => media.contentType),
      Array(5).fill("video/quicktime")
    );
    assert.equal(savedMedia.length, 5);
    assert.equal(savedMedia[0].media_type, "intro_video");
    assert.match(savedMedia[0].object_path, /\.mov$/);

    const sixthVideoUpload = await fetch(`${origin}/api/connect/me/media?type=intro_video`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "video/quicktime"
      },
      body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
    });
    assert.equal(sixthVideoUpload.status, 409);
    assert.match((await sixthVideoUpload.json()).error, /up to five videos/i);

    const jpegUpload = await fetch(`${origin}/api/connect/me/media?type=photo`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "image/webp"
      },
      body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    });
    assert.equal(jpegUpload.status, 201, await jpegUpload.text());
    const savedPhoto = savedMedia.find((media) => media.media_type === "photo");
    assert.ok(savedPhoto);
    assert.match(savedPhoto.object_path, /\.jpg$/);
    assert.equal(uploadedMediaContentTypes[5].contentType, "image/jpeg");

    const invalidPhotoType = await fetch(`${origin}/api/connect/me/media?type=photo`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: `${ageCookie}; ${sessionCookie}`,
        "Content-Type": "image/gif"
      },
      body: new Uint8Array([71, 73, 70])
    });
    assert.equal(invalidPhotoType.status, 415);

    const memberProfile = await fetch(`${origin}/api/connect/me`, {
      headers: { Cookie: `${ageCookie}; ${sessionCookie}` }
    });
    assert.equal(memberProfile.status, 200);
    const memberMedia = await memberProfile.json();
    assert.equal(memberMedia.media.length, 6);
    assert.equal(memberMedia.media[0].media_type, "intro_video");
    assert.match(memberMedia.media[0].signed_url, /storage\/v1\/object\/sign\/ladies-connect-media/);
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
