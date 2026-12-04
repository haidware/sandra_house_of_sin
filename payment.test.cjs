const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("initializes Paystack with the saved package price and verifies the payment", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY,
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY
  };
  const event = {
    id: "649b3446-d1e2-4467-90de-05553c0a184f",
    slug: "night-with-sandra-and-friends-dec-19",
    title: "Night With Sandra"
  };
  const item = {
    id: "d7e9b937-d17b-485b-af72-f771d9a60d04",
    event_id: event.id,
    slug: "standard",
    name: "Standard",
    price: 60000
  };
  let initialized;
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-payment-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123",
    PAYSTACK_SECRET_KEY: "sk_test_fixture"
  });

  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "supabase.test") {
      if (url.pathname.endsWith("/events")) return Response.json([event]);
      if (url.pathname.endsWith("/event_packages")) return Response.json([item]);
      throw new Error(`Unexpected Supabase request: ${url.pathname}`);
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/initialize") {
      initialized = JSON.parse(options.body);
      return Response.json({
        status: true,
        data: { authorization_url: "https://checkout.paystack.com/test-access" }
      });
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/verify/reference-123") {
      return Response.json({
        status: true,
        data: {
          status: "success",
          currency: "NGN",
          amount: 6000000,
          metadata: initialized.metadata
        }
      });
    }
    return realFetch(input, options);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const init = await fetch(`${origin}/api/payments/initialize`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        event_slug: event.slug,
        package_slug: item.slug,
        name: "Guest Example",
        email: "guest@example.com",
        phone: "+2348000000000",
        preferred_date: "2026-12-19",
        amount: 1
      })
    });
    const checkout = await init.json();
    assert.equal(init.status, 200, JSON.stringify(checkout));
    assert.equal(checkout.authorization_url, "https://checkout.paystack.com/test-access");
    assert.equal(initialized.amount, "6000000");
    assert.match(initialized.callback_url, /payment=verify/);
    assert.match(initialized.callback_url, /package=standard/);

    const verify = await fetch(`${origin}/api/payments/verify`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ reference: "reference-123" })
    });
    assert.deepEqual(await verify.json(), {
      verified: true,
      event_title: event.title,
      package_name: item.name,
      amount: 60000
    });

    delete process.env.PAYSTACK_SECRET_KEY;
    const unconfigured = await fetch(`${origin}/api/payments/initialize`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        event_slug: event.slug,
        package_slug: item.slug,
        name: "Guest Example",
        email: "guest@example.com",
        phone: "+2348000000000",
        preferred_date: "2026-12-19"
      })
    });
    assert.equal(unconfigured.status, 503);
    assert.match((await unconfigured.json()).error, /PAYSTACK_SECRET_KEY/);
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
