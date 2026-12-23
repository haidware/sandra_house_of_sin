const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("direct Paystack checkout issues a verified single-use QR ticket", async () => {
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
  let savedTicket;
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
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname === "supabase.test") {
      if (url.pathname.endsWith("/rpc/event_ticket_confirm_sale")) {
        const { p_ticket_token, p_payment_method, p_payment_reference } = JSON.parse(options.body);
        if (savedTicket && savedTicket.ticket_token === p_ticket_token
          && savedTicket.status === "pending"
          && savedTicket.payment_method === p_payment_method
          && savedTicket.payment_reference === p_payment_reference) {
          savedTicket = { ...savedTicket, status: "paid", paid_at: new Date().toISOString() };
          return Response.json([savedTicket]);
        }
        return Response.json([]);
      }
      if (url.pathname.endsWith("/events")) return Response.json([event]);
      if (url.pathname.endsWith("/event_packages")) return Response.json([item]);
      if (url.pathname.endsWith("/event_tickets")) {
        if (options.method === "POST") {
          savedTicket = { id: "ticket-row-id", ...JSON.parse(options.body) };
          return Response.json([savedTicket]);
        }
        if (options.method === "PATCH") {
          const query = new URLSearchParams(url.search);
          const expectedStatus = query.get("status").slice(3);
          if (savedTicket && savedTicket.status === expectedStatus) {
            savedTicket = { ...savedTicket, ...JSON.parse(options.body) };
            return Response.json([{ id: savedTicket.id }]);
          }
          return Response.json([]);
        }
        const query = new URLSearchParams(url.search);
        const matchesReference = query.get("payment_reference") === `eq.${savedTicket?.payment_reference}`;
        const matchesToken = query.get("ticket_token") === `eq.${savedTicket?.ticket_token}`;
        return Response.json(savedTicket && (matchesReference || matchesToken) ? [savedTicket] : []);
      }
      throw new Error(`Unexpected Supabase request: ${url.pathname}`);
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/initialize") {
      initialized = JSON.parse(options.body);
      return Response.json({
        status: true,
        data: {
          reference: "ref-123",
          authorization_url: "https://checkout.paystack.com/test-access"
        }
      });
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/verify/ref-123") {
      return Response.json({
        status: true,
        data: {
          reference: "ref-123",
          status: "success",
          currency: "NGN",
          amount: 6000000,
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
    const init = await fetch(`${origin}/api/payments/initialize`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        event_slug: event.slug,
        package_slug: item.slug,
        email: "guest@example.com",
        amount: 1
      })
    });
    const checkout = await init.json();
    assert.equal(init.status, 200, JSON.stringify(checkout));
    assert.equal(checkout.authorization_url, "https://checkout.paystack.com/test-access");
    assert.equal(initialized.email, "guest@example.com");
    assert.equal(initialized.amount, "6000000", "client amount must not override saved price");
    assert.equal(initialized.callback_url, `${origin}/ticket.html`);
    assert.match(initialized.metadata.ticket_token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(savedTicket.status, "pending");

    const verify = await fetch(`${origin}/api/payments/verify`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ reference: "ref-123" })
    });
    const ticket = await verify.json();
    assert.equal(verify.status, 200);
    assert.equal(ticket.verified, true);
    assert.equal(ticket.ticket_status, "paid");
    assert.equal(ticket.event_title, event.title);
    assert.equal(ticket.package_name, item.name);
    assert.equal(ticket.ticket_code, savedTicket.ticket_token);
    assert.match(ticket.qr_code, /^data:image\/png;base64,/);
    assert.equal(savedTicket.status, "paid");

    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const redeem = () => fetch(`${origin}/api/admin/tickets/redeem`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_token: savedTicket.ticket_token })
    });
    const checkedIn = await redeem();
    assert.deepEqual(await checkedIn.json(), {
      redeemed: true,
      event_title: event.title,
      package_name: item.name,
      amount: item.price,
      payment_method: "paystack"
    });
    assert.equal(savedTicket.status, "used");
    const duplicateScan = await redeem();
    assert.equal(duplicateScan.status, 409);

    delete process.env.PAYSTACK_SECRET_KEY;
    const unconfigured = await fetch(`${origin}/api/payments/initialize`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ event_slug: event.slug, package_slug: item.slug, email: "guest@example.com" })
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
