const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { createServer } = require("./server");

const profileId = "649b3446-d1e2-4467-90de-05553c0a184f";

test("profile introductions require a verified ₦10,000 payment bound to a public profile", async () => {
  const realFetch = global.fetch;
  const envNames = [
    "VITE_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPER_USER_NAME",
    "SUPER_USER_PASS_KEY",
    "PAYSTACK_SECRET_KEY"
  ];
  const savedEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-connect-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123",
    PAYSTACK_SECRET_KEY: "sk_test_fixture"
  });

  let adminWhatsappNumber = "2348012345678";
  let contactRequest;
  let initialized;
  let verifiedAmount = 499900;
  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname === "supabase.test") {
      if (url.pathname.endsWith("/connect_members")) {
        return Response.json([{ user_id: profileId }]);
      }
      if (url.pathname.endsWith("/connect_profiles")) {
        if (url.searchParams.get("select") === "display_name") {
          return Response.json([{ display_name: "Nova" }]);
        }
        assert.equal(url.searchParams.get("moderation_status"), "eq.approved");
        assert.equal(url.searchParams.get("is_visible"), "eq.true");
        return Response.json([{ user_id: profileId }]);
      }
      if (url.pathname.endsWith("/connect_site_settings")) {
        return Response.json([{ admin_whatsapp_number: adminWhatsappNumber }]);
      }
      if (url.pathname.endsWith("/connect_contact_requests")) {
        if (options.method === "POST") {
          contactRequest = { id: "request-id", ...JSON.parse(options.body) };
          return Response.json([contactRequest]);
        }
        if (options.method === "PATCH") {
          const expectedStatus = url.searchParams.get("status").slice(3);
          if (contactRequest && contactRequest.status === expectedStatus) {
            contactRequest = { ...contactRequest, ...JSON.parse(options.body) };
            return Response.json([{ id: contactRequest.id }]);
          }
          return Response.json([]);
        }
        return Response.json(contactRequest
          && url.searchParams.get("payment_reference") === `eq.${contactRequest.payment_reference}`
          ? [contactRequest]
          : []);
      }
      throw new Error(`Unexpected Supabase request: ${url.pathname}`);
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/initialize") {
      initialized = JSON.parse(options.body);
      return Response.json({
        status: true,
        data: {
          reference: "ref-intro-123",
          authorization_url: "https://checkout.paystack.com/intro-access"
        }
      });
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/verify/ref-intro-123") {
      return Response.json({
        status: true,
        data: {
          reference: "ref-intro-123",
          status: "success",
          currency: "NGN",
          amount: verifiedAmount,
          metadata: initialized.metadata
        }
      });
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const ageConfirmation = await fetch(`${origin}/api/connect/age-gate/confirm`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true })
    });
    const ageCookie = ageConfirmation.headers.get("set-cookie").split(";")[0];
    const headers = {
      Origin: origin,
      Cookie: ageCookie,
      "Content-Type": "application/json"
    };

    const checkoutResponse = await fetch(`${origin}/api/connect/contact/initialize`, {
      method: "POST",
      headers,
      body: JSON.stringify({ profile_id: profileId, email: "guest@example.com" })
    });
    const checkout = await checkoutResponse.json();
    assert.equal(checkoutResponse.status, 200, JSON.stringify(checkout));
    assert.equal(checkout.authorization_url, "https://checkout.paystack.com/intro-access");
    assert.equal(initialized.email, "guest@example.com");
    assert.equal(initialized.amount, "1000000");
    assert.equal(initialized.currency, "NGN");
    assert.equal(initialized.callback_url, `${origin}/ladies-connect.html?introduction=complete`);
    assert.equal(initialized.metadata.purpose, "profile_introduction");
    assert.equal(initialized.metadata.profile_id, profileId);
    assert.match(initialized.metadata.request_token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(contactRequest.profile_alias, "Nova");
    assert.equal(contactRequest.amount, 10000);
    assert.equal(
      contactRequest.request_token_hash,
      crypto.createHash("sha256").update(initialized.metadata.request_token).digest("hex")
    );
    assert.equal(contactRequest.status, "pending");

    const verify = () => fetch(`${origin}/api/connect/contact/verify`, {
      method: "POST",
      headers,
      body: JSON.stringify({ reference: "ref-intro-123" })
    });
    const wrongAmount = await verify();
    assert.equal(wrongAmount.status, 409);
    assert.equal(contactRequest.status, "pending");

    verifiedAmount = 1000000;
    const paid = await verify();
    const result = await paid.json();
    assert.equal(paid.status, 200, JSON.stringify(result));
    assert.equal(result.verified, true);
    assert.equal(contactRequest.status, "paid");
    const whatsappUrl = new URL(result.whatsapp_url);
    assert.equal(whatsappUrl.hostname, "wa.me");
    assert.equal(whatsappUrl.pathname, "/2348012345678");
    assert.match(whatsappUrl.searchParams.get("text"), /Nova/);
    assert.match(whatsappUrl.searchParams.get("text"), /₦10,000/);
    assert.match(whatsappUrl.searchParams.get("text"), /ref-intro-123/);
    assert.match(whatsappUrl.searchParams.get("text"), /Profile ID:/);

    const replay = await verify();
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).whatsapp_url, result.whatsapp_url);

    contactRequest = { ...contactRequest, amount: 5000, status: "pending" };
    verifiedAmount = 500000;
    const legacyPayment = await verify();
    assert.equal(legacyPayment.status, 200);
    assert.match(
      new URL((await legacyPayment.json()).whatsapp_url).searchParams.get("text"),
      /₦5,000/
    );

    adminWhatsappNumber = "";
    const noAdminNumber = await fetch(`${origin}/api/connect/contact/initialize`, {
      method: "POST",
      headers,
      body: JSON.stringify({ profile_id: profileId, email: "guest@example.com" })
    });
    assert.equal(noAdminNumber.status, 503);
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
